import AsyncStorage from '@react-native-async-storage/async-storage';
import { DAY_STORES, rowsFromStores, staleKeys, storesFromRows, type DayInputRows } from './dayInputs';
import { STORE_PREFIX, applyStoreRows, readPersonalStores, storeRows } from './personalStores';

/**
 * The day's settings between this phone and the account (`day_inputs`, owner
 * only, one row per setting), so the desktop builds the same day.
 *
 * Each sync:
 *  1. what changed in the account comes down. A setting changed here and not
 *     sent yet stays as it is here (it goes up in step 2). On the first sync
 *     for an account, the account's settings win, so a new device never sends
 *     its defaults over yours;
 *  2. what differs here from what the account last had goes up, one row per
 *     setting; a travel time removed here is removed there;
 *  3. dated rows older than two weeks are removed from the account.
 *
 * "What the account last had" is kept per key (`sent`), so a change is noticed
 * whichever screen made it, and an edit made offline is sent once back online.
 */

type Remote = { key: string; value: unknown; updated_at: string; deleted_at: string | null };
type Stores = Partial<Record<string, string>>;

const PAGE = 500;
const sentKey = (userId: string) => `day_inputs_sent_${userId}`;
const cursorKey = (userId: string) => `day_inputs_cursor_${userId}`;
/** Where this device got to in the account's day settings (read by cloudSync to ask sync_pull for them too). */
export const dayInputsCursorKey = cursorKey;
/** Calendar slots this phone publishes for the desktop, by day (lib/calendarEvents.ts publishEvents). */
export const PUBLISHED_EVENTS_KEY = 'habyss_published_events';

async function readJson<T>(key: string, fallback: T): Promise<T> {
    try { const raw = await AsyncStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
async function readStores(): Promise<Stores> {
    const pairs = await AsyncStorage.multiGet([...DAY_STORES]);
    const out: Stores = {};
    for (const [key, value] of pairs) if (value != null) out[key] = value;
    return out;
}
const todayKey = (): string => (require('./habitSchedule') as typeof import('./habitSchedule')).localDateKey(new Date());
/** JSON with every object's keys sorted: the account (Postgres jsonb) gives objects back in its own key order. */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
/**
 * The same value, whatever the key order. Comparing the raw text made the account's reordered copy of a setting look
 * like a change: it was written here again, the day memory was saved again, sent again, and the account's signal of
 * that started the next sync, every ~3 s while the app was open (audit round 2, R4, measured on the phone).
 */
const same = (a: unknown, b: string | undefined) => {
    if (b === undefined) return false;
    const text = JSON.stringify(a);
    if (text === b) return true;
    try { return canonical(a) === canonical(JSON.parse(b)); } catch { return false; }
};
const missingTable = (error: any) => ['PGRST205', '42P01'].includes(String(error?.code)) || /could not find the table|does not exist/i.test(String(error?.message));

/** Each module keeps its own copy in memory; after the stores change underneath, they read again. */
async function reloadModules(changed: string[]): Promise<void> {
    const has = (key: string) => changed.includes(key);
    if (has('habyss_day_window')) (require('./echo') as typeof import('./echo')).forgetDayWindow();
    if (has('habyss_meals') || has('habyss_meals_flexible')) await (require('./meals') as typeof import('./meals')).reloadMeals();
    if (has('habyss_event_travel')) await (require('./eventTravel') as typeof import('./eventTravel')).reloadTravel();
    if (has('habyss_day_memory')) await (require('./dayMemory') as typeof import('./dayMemory')).reloadMemory();
    if (has('habyss_ended_early')) await (require('./endedEarly') as typeof import('./endedEarly')).reloadEndedEarly();
    if (has('habyss_reschedules')) await (require('./reschedule') as typeof import('./reschedule')).reloadReschedules();
    if (has('habyss_flow_peak')) (require('./todayFlow') as typeof import('./todayFlow')).forgetPeak();
}

let settle: ReturnType<typeof setTimeout> | null = null;
/** A day setting changed here: a sync follows shortly (bursts collapse into one). */
export function markDayInputsDirty(_store: string): void {
    if (settle) clearTimeout(settle);
    // Nobody waits on this timer, so nothing in it may throw: a sync that cannot start (no sync module, as in a test
    // that replaced it, or the app shutting down) is simply skipped; the next change or launch syncs anyway.
    settle = setTimeout(() => {
        settle = null;
        try {
            const sync = (require('./cloudSync') as Partial<typeof import('./cloudSync')>).syncNow;
            if (typeof sync === 'function') void sync().catch(() => undefined);
        } catch { /* skipped; see above */ }
    }, 1500);
}

/**
 * Returns how many settings went up and came down. Never throws: the day still works here.
 * `firstPage`: the changes already fetched with every other table in one request (cloudSync, sync_pull), used instead of
 * asking again; more pages are still read here.
 */
export async function syncDayInputs(sb: any, userId: string, firstPage: Remote[] | null = null): Promise<{ sent: number; received: number }> {
    try {
        // No record of what the account had: this device's first sync for the account.
        const first = (await AsyncStorage.getItem(sentKey(userId))) === null;
        const sent = await readJson<Record<string, string>>(sentKey(userId), {});
        // The personal stores (store:<name>, lib/personalStores.ts) have never synced from this device: like a first
        // sync, the account's win, so stores this device has held since before never overwrite newer ones.
        const storesFirst = first || !Object.keys(sent).some(key => key.startsWith(STORE_PREFIX));
        let cursor = await AsyncStorage.getItem(cursorKey(userId));
        const today = todayKey();

        // 1. Changed in the account.
        const before = await readStores();
        const local: DayInputRows = { ...rowsFromStores(before, await readJson(PUBLISHED_EVENTS_KEY, {})), ...storeRows(await readPersonalStores()) };
        const merged: DayInputRows = { ...local };
        const storesIn: Record<string, unknown> = {};
        let received = 0;
        for (;;) {
            let page = firstPage;
            firstPage = null;
            if (!page) {
                let query = sb.from('day_inputs').select('key, value, updated_at, deleted_at').eq('user_id', userId);
                if (cursor) query = query.gt('updated_at', cursor);
                const { data, error } = await query.order('updated_at', { ascending: true }).limit(PAGE);
                if (error) throw error;
                page = (data ?? []) as Remote[];
            }
            const data = page, error = null;
            if (error) throw error;
            const rows = (data ?? []) as Remote[];
            for (const row of rows) {
                // Changed here and not sent yet; a travel time the account has but this phone dropped counts too (a removal to send).
                const isStore = row.key.startsWith(STORE_PREFIX);
                const unsent = !(isStore ? storesFirst : first) && (row.key in local ? !same(local[row.key], sent[row.key]) : row.key.startsWith('travel:') && row.key in sent);
                if (row.deleted_at) {
                    delete sent[row.key];
                    if (!unsent && row.key.startsWith('travel:') && row.key in merged) { delete merged[row.key]; received++; }
                    continue;
                }
                if (unsent) continue;
                if (!same(merged[row.key], JSON.stringify(row.value))) { received++; if (isStore) storesIn[row.key] = row.value; }
                merged[row.key] = row.value;
                sent[row.key] = JSON.stringify(row.value);
            }
            if (rows.length) cursor = rows[rows.length - 1].updated_at;
            if (rows.length < PAGE) break;
        }
        if (received) {
            const next = storesFromRows(merged, today, before);
            // Travel is one store built from every travel row: all of them removed is an empty map, not "unknown".
            if (Object.keys(local).some(key => key.startsWith('travel:')) && next.habyss_event_travel === undefined) next.habyss_event_travel = '{}';
            const changed = Object.keys(next).filter(key => next[key] !== before[key]);
            if (changed.length) {
                await AsyncStorage.multiSet(changed.map(key => [key, next[key]!]));
                await reloadModules(changed);
            }
            // After the day settings, so app_settings keeps the autoReschedule its own row just wrote.
            if (Object.keys(storesIn).length) await applyStoreRows(storesIn);
        }

        // 2. Different here.
        const now: DayInputRows = { ...rowsFromStores(await readStores(), await readJson(PUBLISHED_EVENTS_KEY, {})), ...storeRows(await readPersonalStores()) };
        // A day older than two weeks is never sent (the one-day stores keep the last day used, often long past):
        // sending it, then removing it as stale, would repeat on every sync.
        const tooOld = new Set(staleKeys(Object.keys(now), today));
        const up = Object.keys(now).filter(key => !tooOld.has(key) && !same(now[key], sent[key]));
        if (up.length) {
            const { error } = await sb.from('day_inputs').upsert(up.map(key => ({ user_id: userId, key, value: now[key], deleted_at: null })), { onConflict: 'user_id,key' });
            if (error) throw error;
            for (const key of up) sent[key] = JSON.stringify(now[key]);
        }
        const gone = Object.keys(sent).filter(key => key.startsWith('travel:') && !(key in now));
        // 3. Old days.
        const old = staleKeys(Object.keys(sent), today);
        const remove = [...gone, ...old];
        if (remove.length) {
            const { error } = await sb.from('day_inputs').update({ deleted_at: new Date().toISOString() }).eq('user_id', userId).in('key', remove);
            if (error) throw error;
            for (const key of remove) delete sent[key];
        }

        await AsyncStorage.setItem(sentKey(userId), JSON.stringify(sent));
        if (cursor) await AsyncStorage.setItem(cursorKey(userId), cursor);
        return { sent: up.length + remove.length, received };
    } catch (error: any) {
        if (!missingTable(error)) console.warn('[Sync] day settings:', error?.message);
        return { sent: 0, received: 0 };
    }
}

/** The account's tables another device changes; each sends a signal when it does (migration 20261126000400_realtime_broadcast). */
export const LIVE_TABLES = ['day_inputs', 'habits', 'tasks', 'habit_completions'] as const;
/** The private channel the account's signals arrive on. Only this account may listen to it. */
export const syncTopic = (userId: string) => `sync:${userId}`;

/**
 * While the app is open, another device's change arrives within a second or two, the way Notion's does: the server
 * sends a tiny "this table changed" signal on the account's private Broadcast channel, and a sync then fetches only
 * what changed. A burst of signals is one sync. The Mac listens the same way (src-tauri/src/cloud/realtime.rs).
 * Broadcast rather than Postgres Changes, so it holds up at millions of accounts.
 */
export function watchAccount(sb: any, userId: string): () => void {
    const channel = sb.channel(syncTopic(userId), { config: { private: true } })
        .on('broadcast', { event: 'changed' }, () => markDayInputsDirty('remote'))
        .subscribe();
    return () => { void sb.removeChannel(channel); };
}
