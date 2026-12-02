# Habyss architecture (audit, 2026-11-30)

Written for the principal-engineer audit (branch `audit/principal`). Scope: the phone app (`apps/mobile`, ~95k lines of
TS/TSX + 5.8k Swift), the Mac app (`apps/desktop`, 6.5k TS + 4.8k Rust), the shared packages (`packages/`, 3.4k), and the
server (`supabase/`: 106 migrations, 3 edge functions; `cloudflare/mcp-gateway`).

**How this was read.** The data layer, sync, the tick path, startup and the server entry points were read in full; screens
and components were mapped (imports, hooks, data sources) and sampled. Where a statement rests on mapping rather than a
full read it says "mapped". Nothing here is a guess presented as fact; open questions are in §7.

---

## 1. Stack, and how to run things

| | Phone (`apps/mobile`) | Mac (`apps/desktop`) | Shared |
|---|---|---|---|
| Framework | Expo SDK 57 (bare, committed `ios/`), React Native 0.86.3, React 19.2.3, expo-router 57 | Tauri 2.12 (React 19.3 + Vite 7 in a WebView; Rust for tracking/sync); SwiftUI widgets (`native/widgets`) | `packages/core` (logic), `packages/design` (look values), `packages/schema` (sync contract) |
| State | Hand-written module stores with `useSyncExternalStore`-style subscriptions: `lib/dataStore.ts` (tasks + check-in history), `lib/habitsSQLite.ts` (`cachedHabits` + listeners), `lib/dayMemory.ts`, per-feature stores (meals, travel, reschedule, endedEarly, …). React contexts for theme, accent, settings, AI personality, focus timer (`context/`). No Redux/Zustand/React Query. | `today/CloudProvider.tsx` (one cloud snapshot via Tauri commands), component state | — |
| Storage | `expo-sqlite` (`lib/database.ts`, schema v27: `habits`, `completions`, `habit_measurements`, `tasks`, `sync_queue`, `schema_version`, `milestones`*) + AsyncStorage (≈146 keys) | SQLite via rusqlite (`src-tauri/migrations`, `storage.rs`, cloud mirror `cloud/mirror.rs`), Keychain for the refresh token | — |
| Backend | Supabase (Postgres + RLS, Auth, Realtime, Storage, Edge Functions on Deno) | same | `supabase/` |
| Sync | `lib/cloudSync.ts` (tables), `lib/dayInputsSync.ts` (day settings + live channel), `lib/personalBackup.ts` (whole-document backup of ~45 stores), `lib/brainDumpSync.ts`, `lib/profileSync.ts`, sharing (`sharedGate`, `friendsService`, feed) | `cloud/sync.rs`, `cloud/runner.rs`, `cloud/realtime.rs`, `cloud/day_inputs.rs` | `docs/SYNC.md`, `packages/schema` |
| AI | `supabase/functions/echo-voice` (Anthropic Haiku), on-device (`lib/onDeviceAI.ts`, `@react-native-ai/llama`), MCP connector (`supabase/functions/mcp`, `cloudflare/mcp-gateway`) | — | — |
| Errors | `lib/crashReport.ts` (AsyncStorage + `feedback` table; Sentry when `EXPO_PUBLIC_SENTRY_DSN` set) | `eprintln!` logs | — |

*`milestones` is still created by the base schema although goals/milestones were removed (finding candidate).

**Commands.** From the repo top: `npm run check` (both apps), `npm run mobile`, `npm run desktop`.
Phone (`apps/mobile`): `npm run type-check`, `npm run test:ci` (Jest, jest-expo), `npm run test:stress` (real SQLite,
10 years × 200 habits × 50 000 tasks: `lib/__tests__/longevity.stress.test.ts`), `npm run lint` (expo lint / ESLint 9),
`npm run check:ui`; publish `npx eas-cli update --channel preview …`. Profiling on device: Xcode Instruments (Time Profiler,
Allocations, Core Animation FPS) against the dev client; React DevTools Profiler for render counts.
Mac (`apps/desktop`): `bun run check` (tsc + eslint), `npx vitest run`, `cargo test --manifest-path src-tauri/Cargo.toml`,
`bun run tauri dev`. Server: `node scripts/apply-migration.mjs`, `node scripts/sql.mjs "<sql>"`, `node scripts/pull-schema.mjs`.

## 2. Data flow per entity

### Habit
created → `components/Create/HabitSheet.tsx` → `lib/habitsSQLite.ts addHabit` (validation inline: name, unit, schedule;
`withAutoTrack` links Health metrics) → SQLite `habits` (`synced = 0`) → `emit('habit_created')` → listeners:
`habitsSQLite` `habitsListeners` (screens via `subscribeToHabits`), `dataStore` (re-reads history only if the start date
predates the loaded window), `NotificationService` (reminders), app gate → **sync**: `cloudSync.runSync` → `upload`
(`habitToRemote`, `lib/cloudMapping.ts`) → Supabase `habits` upsert → statement trigger signals `sync:<user>`
(migration 20261126000400, *pending*) → other devices pull (`sync_pull` RPC, 20261126000300) → `habitToLocal` →
`writeLocal` (skips rows with unsent local edits) → `announceChanges()` → `reloadHabitsFromStorage` → listeners.
read → `getHabits()` (re-reads + re-parses every row from SQLite on **every call**; 36 call sites) / `subscribeToHabits`
(cached). derived → `packages/core` (`habitSchedule.isHabitScheduledForDate`, `habitStatus`, `habitMeasurement`,
`dayFlow`), `lib/habitSummary.ts`, `getHabitStats`. invalidated → `clearHabitsCache`, `reloadHabitsFromStorage` on
restore/sign-in. deleted → `removeHabitEverywhere` (soft delete `deleted = 1`, synced as `deleted_at`; completions kept).
Mac: mirror rows → `rowToHabit` (`src/shared/rows.ts`) → `buildDay`.

### Completion (check-in)
`toggleCompletion` / `setCompletionValue` / `saveHabitMeasurement` / `setSkipped` (`lib/habitsSQLite.ts`) → serialized
through `writeProgress` (one promise chain) → one SQLite transaction (`progressTransaction`): upsert `completions`
(`ON CONFLICT(habit_id, date)`; untick = tombstone `deleted = 1`; re-tick restamps `created_at` = tick time) and clear
`habit_measurements` → `progressSaved` → `emit('habit_completion_updated', {habitId, date, completed, skipped})` →
`dataStore.patchCheckIn` (in-memory history patch, no DB read) → screens. Side effects: `stampEvidence`,
`publishIfShared` (shared habits → `shared_completions`), reminders (NotificationService, debounced), widget/Siri sync.
Sync: `completionToRemote` (no id; conflict key `user_id,habit_id,date`). Tick time feeds the timeline via
`getCompletionTimes` → `hooks/useDoneTimes.ts`.

### Task
`components/Create/TaskFormModal.tsx` / quick add / voice / MCP → `lib/tasks.ts createTask/updateTask/setTaskStatus`
→ SQLite `tasks` → `emit('tasks_changed')` → `dataStore.tasksLoader` (re-reads **all** tasks incl. done, every change) →
screens via `useData`/`useTasks`. Rules (`tasksForDay`, `taskRank`, `topTasksForToday`) live in `packages/core/tasks`.
Sync like habits; shared tasks owned by a friend upload without `status/completed_at/amount` (`PERSONAL_TASK_FIELDS`).
MCP: `supabase/functions/mcp/server.ts` (`add_task`, `complete_task`, …) writes the server row; the phone pulls it.

### Goal
Removed (2026-11-25): code, local migration v27, server migration 20261125000200. Server rows `is_goal` are gone; the
phone and the Mac ignore any that reappear.

### Streak / stats
Derived only, never stored: `packages/core/dayComplete.streakFrom/bestStreakFrom/tallyDay` over `dataStore.history` +
tasks; `getHabitStats` (per habit, SQL); `lib/habitSummary.ts`, `progressMonth`, `taskStats`, Marks (`lib/marks.ts`,
`marksLedger`), Shards wallet (server ledger `shards_ledger`, RPC `my_wallet`). Streak freezes / time off feed
`setKeptDaysSource`.

### Sharing / friends
`friendships`, `shared_habits`, `shared_tasks`, `shared_completions`, `day_cards` (server tables, RLS). Phone:
`lib/friendsService.ts`, `sharedGate.ts` (who is on what; cached gate in AsyncStorage `habyss_shared_gate`),
`livePulse.ts` (Broadcast pulse to friends' channels `pulse:<friend>`), `cloudSync.pullShared` (shared rows),
`feedService`, `comments` (Realtime Postgres Changes on feed tables). Mac: `pull_shared` (sync.rs), read-only.

### AI messages (Echo)
On device: `lib/echo*.ts` builds facts and lines (`echoLines`, `echoInsights`, patterns, memory in AsyncStorage
`habyss_echo_*`); optional network voice via `echo-voice` edge function (Anthropic) with clipped inputs; on-device model
(`onDeviceAI`, prepared after launch). Lines are persisted locally (`habyss_echo_written_lines`, `echo_recent_lines`) and
backed up whole (`personalBackup`). Not synced live.

### Brain dump
`app/(root)/brain-dump.tsx` → `lib/brainDump*.ts` (thoughts in AsyncStorage `habyss_brain_dump`) → `brainDumpSync.ts`
(server table, 4 query sites per sync) → MCP can read/add → review notices (`brainDumpReview`).

### Day settings (timeline inputs)
Wake/sleep, meals, travel, day memory, ended early, reschedules, peak hours, published calendar events (`auto_reschedule`
is still sent, always false, for older Mac builds; it is no longer read):
AsyncStorage stores → `lib/dayInputs.ts rowsFromStores` → `day_inputs` table one row per key (latest write wins) →
`storesFromRows` on other devices. Mac reads the same keys (`buildDay.ts flowFor`).

## 3. Screen map (mapped; Roadmap and Home read in depth)

| Screen | Reads | Fetch / cache | Re-render triggers |
|---|---|---|---|
| Roadmap `app/(root)/(tabs)/roadmap.tsx` (1 365 lines) | `useData`, `useDayData`, `useHistory`, `useDayMemory`, `useMeals`, `useCalendarEvents`, `useEchoPatterns`, `useCheckIns`, `useFocusRecords`, `useSharedItems`, `useDoneTimes`, `useReschedules`, `useEndedEarly` | all from shared stores; done times read from SQLite on every completions change | any of 13 sources; `flowItems` → `flowDay` recomputed; clock ticks (`clock` state) |
| Home `(tabs)/home.tsx` | `useData`, stats hooks, hourglass art | shared stores | ticks, day change |
| Community `(tabs)/community.tsx` | feed, friends (server) | network on focus | feed Realtime |
| Habit detail | habits, `getHabitStats`, patterns, shared | SQL per open | ticks |
| Focus `focus.tsx` / focus-stats | `useTasks`, `getHabits()`, `FocusTimeContext` | — | 1 s timer |
| Brain dump | `useDayData`, thoughts store | — | edits |
| ~45 settings/info pages | AsyncStorage settings | read on mount | — |

Focus/background: `dataStore` re-loads on day change when the app becomes active; `_layout.tsx` runs on every
foreground: `syncBrainDumpReview`, `syncWeeklyReviewNotice`, `runDayReview` (learn), `syncGate`; background backup sync
at most every 3 min.

## 4. Background systems

- **Notifications** (`lib/notificationService.ts`): reminders rebuilt from habits/tasks (`refreshHabitReminders`, debounced
  after ticks), Echo nudges, plan alerts (`schedulePlanAlert` from the timeline), quick-add responses, social actions.
- **Widgets** (iOS WidgetKit, `ios/Widget`): fed through App Group by `SharedDefaults` (`widgetSync.ts`,
  `widgetDashboard.ts`, `widgetDay.ts`, `widgetRace.ts`); Live Activity (`modules/habyss-live-activity`).
- **Siri / App Intents** (`ios/Habyss/HabyssIntents.swift`, `lib/siriService.ts`, `siriAccess.ts`, `shortcutsInbox.ts`).
- **Watch** (`lib/watchSync.ts`).
- **Auto-tracking**: HealthKit (`HealthKitService`, `healthMetrics`, `autoTrack.ts`), location geofences
  (`LocationService.ts`, the only `TaskManager.defineTask`), Screen Time (`ScreenTimeService.ts`, app gate/blocking
  `appGate.ts`, `gateLock.ts`, `bedtimeLock.ts`).
- **MCP**: `supabase/functions/mcp` (hashed `hby_` keys or Supabase OAuth token; service-role client scoped by the
  resolved user), Cloudflare gateway for OAuth consent. **Deployed version is stale** (queries `habits.is_goal`).
- **Server jobs**: triggers (`stamp_server_time`, `set_updated_at`, `signal_sync`*), feedback-email (DB hook), community
  feed Realtime. No pg_cron found except the community migration.
- **Mac**: tracking engine (`engine.rs`, `platform.rs` + Swift collector), sync runner (nudges + timers), Realtime,
  menu-bar pill (`pill.rs`), widgets.

## 5. Resource profile (mapped; numbers in PERF.md)

- **Memory**: `dataStore.history` holds every check-in id since the earliest habit start (≥ 400 days); `cachedHabits`;
  all tasks including done (`getTasks({includeDone:true})`); per-module caches (`completionsCache` by date, unbounded by
  date), `historyWindow` cache by window size; Skia hourglass images; feed lists.
- **Disk**: SQLite (habits, completions forever, tasks forever, tombstones never purged), ~146 AsyncStorage keys incl.
  per-session `focus_session_*`, Echo lines/memory, crash records; image cache (`lib/imageCache.ts`).
- **Unbounded growth candidates**: completions/tasks tombstones (`deleted = 1` kept), `focus_session_*` keys,
  `completionsCache`, `day_inputs` dated keys (pruned after 14 days by `staleKeys`), feedback rows server-side.

## 6. Test coverage gaps (critical flows)

1 706 phone tests, 368 Mac TS tests, 203 Rust tests. Gaps found while mapping:
- No test drives a full sync round trip between two simulated devices (phone ⇄ Mac) end to end.
- Midnight rollover while the app is open (dataStore day change) is tested only at the store level.
- DST / time-zone travel for `localDateKey`, `minuteOn` (tick times) — few cases.
- Notification cold start (`getLastNotificationResponseAsync`) path — untested.
- `echo-voice` and `feedback-email` edge functions — no tests.
- Roadmap render behaviour (render count per tick) — not measured or tested.

## 7. Assumptions to confirm

1. A habit's check-ins are kept forever (no retention), and an untick keeps a tombstone forever.
2. `getHabits()` returning fresh rows on every call is intended as a consistency guarantee, not an oversight.
3. A day starts at local midnight (not at the user's wake time) for streaks and history.
4. The 3-minute background backup throttle and the foreground re-runs (day review, gate, weekly notice) are intended.
5. `echo-voice` is meant for signed-in users only (it currently accepts any holder of the public anon key).
6. The Mac is read-mostly for friends' data (no editing shared items there).
