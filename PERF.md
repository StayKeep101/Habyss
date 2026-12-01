# Habyss performance baseline (audit, 2026-11-30)

Every number says where it was measured. **Node** = the app's own data functions on real SQLite (`node:sqlite`) on the
development Mac (Apple silicon), via `apps/mobile/audit-tests/*.perf.ts`: good for before → after comparisons, not phone
timings (a phone is typically several times slower). **Export** = `expo export --platform ios` (what an update ships).
**Device** rows need the iPhone with Instruments and are not measured yet.

Run: `cd apps/mobile && npx jest --testMatch '**/audit-tests/**/*.perf.ts' --coverage=false --runInBand`

## Stress account

200 habits started 2.5 years ago (913 days), each done on ~70% of days → **128 757 check-ins**; 5 000 tasks (80% of past
ones done). Seeded directly into SQLite (`audit-tests/dataLayer.perf.ts`).

## Speed (Node, median of 5)

| Operation | When it runs | Time |
|---|---|---|
| `getHabits()` (read + parse 200 habits) | 36 call sites; every widget/Siri/notification refresh | **1 ms** |
| History load, 2.5 years (`getLastNDaysCompletions(913)`) | launch, restore, habit deleted, day change | **70 ms** |
| All tasks incl. done (`getTasks({includeDone:true})`, 5 000) | **every** task change (`tasks_changed` → `dataStore.tasksLoader`) | **16 ms** |
| Today's completions / tick times | per tick, per Roadmap refresh | < 1 ms |
| One habit's lifetime stats (`getHabitStats`) | habit page open | 4 ms |
| Tick round trip (`toggleCompletion` incl. transaction + read-back) | every check-off | ~1 ms |

## RAM (Node heap)

| | |
|---|---|
| History (2.5 years) + all 5 000 tasks held in memory | **≈ 9.7 MB** heap |

Device RAM (after launch, peak after every screen, after 10 min, after returning home): **not measured** (Instruments).

## Storage

| | |
|---|---|
| SQLite size, stress account | **34.2 MB** |
| Growth, stress account (200 habits) | **≈ 1.1 MB / month** |
| Growth, typical account (10 habits, extrapolated linearly) | ≈ 55 KB / month (estimate) |
| Update bundle (Export, 2026-11-26) | JS bytecode **14 MB**; assets **4.8 MB** (was 15 MB before WebP art + Ionicons-only) |
| Mac release binary | **9.6 MB** (was 15.4 MB before the release profile) |

Personal stores (round 2, R2; measured on the server's two backup documents, sizes only): the document is **62.7 KB**
(81 stores, 45 of them `focus_session_*`); median store **229 B**, largest 27.9 KB (`habyss_marks_kept`), none over the
200 KB row limit. Upload per personal change: **62.7 KB → median 229 B** (the store's own row); the document itself
goes up at most once a day (and on sign-out).

Never pruned: completions and tasks tombstones (`deleted = 1`), done tasks, `focus_session_*` AsyncStorage keys.

## Network (Node, real `syncNow` against a recording fake Supabase)

| | Requests |
|---|---|
| One idle sync, account already set up (nothing to send or receive) | **5**: `rpc sync_pull` 1, `shared_habits` 1, `shared_tasks` 1, `brain_dump` 1, `day_inputs` 1 |
| …after #3 | **4** (`day_inputs` comes in `sync_pull`, from its own cursor, so only changed settings travel) |
| …after round 2 R1 (server with `20261201000100_sync_pull_in_one`) | **1** (`rpc sync_pull`: brain dump and open shares come in it; Mac: shares too) |
| …R1 app on a server without that migration | 4 (falls back to the separate reads) |
| Before `sync_pull` exists on the server | 7 (3 per-table reads instead of 1) |
| First sync of an account on a device | **fails** (`no such table: milestones`, see audit #1), so it never completes |

When syncs run: after local edits (debounced), on every Realtime signal (including the device's own writes coming back),
on foreground (at most every 3 min), after sign-in/restore. An idle open app makes none.

## Rendering, smoothness, start-up (Device)

Not measured yet: cold/warm start, tap → UI update on device, dropped frames on scroll, render counts per screen
(React Profiler), layout shifts. Mapped risks for measurement: the Roadmap reads 13 data sources and recomputes the day
plan on each; launch awaits `NotificationService.init` and the data load (up to 1.5 s) before hiding the splash.

### Measured on the iPhone (round 2, R5; iPhone SE 3rd gen, iOS 27.2.1, release build 1.0.8 + preview update)

The installed build is not debuggable, so Instruments cannot attach (`App Launch` refuses: "must be debuggable and
signed with 'get-task-allow'"). Measured with a system-wide `Time Profiler` (`xctrace --all-processes`) instead:
process life-cycle phases and CPU samples per thread, no JS symbols.

| What | Before | After |
|---|---|---|
| Cold start: process start → first frame (splash) | 270 ms | — |
| Cold start: process start → foreground active | 470 ms | — |
| Cold start: CPU in the first 3 s (all threads) | 3.2 s (JS 1.8 s) | — |
| Idle on screen: Habyss CPU | 141 ms/s (4,381 ms over 31 s; JS thread 48 %) | not re-measured yet (phone locked) |
| Idle on screen: `day_inputs` writes to the account | 7 rows every ~3.1 s (≈1,160 upserts/h, each one a broadcast) | 0 (none in 52 s after launch) |
| Idle on screen: AsyncStorage rewrites | `habyss_day_memory` + manifest every ~3.1 s | — |

Cause of the idle loop (fixed in 94e85bba): jsonb gives objects back in its own key order; the raw-text comparison in
lib/dayInputsSync.ts took the phone's own reordered copy for a change → rewrote it → day memory saved again → sent again
→ the account's broadcast started the next sync (1.5 s settle + sync + 1.5 s ≈ 3.1 s).
