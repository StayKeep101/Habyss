import AsyncStorage from '@react-native-async-storage/async-storage';
import { syncDayInputs } from '../dayInputsSync';

jest.mock('../cloudSync', () => ({ syncNow: jest.fn(), isApplyingRemote: () => false }));

type Row = { user_id: string; key: string; value: unknown; updated_at: string; deleted_at: string | null };
const ME = 'user-1';

/** Postgres jsonb keeps an object's keys shorter first, then by bytes: a value comes back from the account reordered. */
export function asJsonb(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(asJsonb);
    if (!value || typeof value !== 'object') return value;
    const keys = Object.keys(value).sort((x, y) => x.length - y.length || (x < y ? -1 : x > y ? 1 : 0));
    return Object.fromEntries(keys.map(key => [key, asJsonb((value as Record<string, unknown>)[key])]));
}

/** Just enough of the Supabase client for day_inputs: select/upsert/update with the filters used. */
function fakeServer(rows: Row[] = [], opts: { offline?: boolean } = {}) {
    let clock = 1000;
    const stamp = () => new Date(Date.UTC(2026, 10, 26, 0, 0, clock++)).toISOString();
    const builder = (op: 'select' | 'update' | 'upsert', payload?: any) => {
        const filters: ((row: Row) => boolean)[] = [];
        let limit = Infinity;
        const run = async () => {
            if (opts.offline) return { data: null, error: { message: 'Network request failed' } };
            if (op === 'upsert') {
                for (const item of payload) {
                    const at = rows.findIndex(row => row.key === item.key && row.user_id === item.user_id);
                    const row = { ...(at >= 0 ? rows[at] : {}), ...item, value: asJsonb(item.value), updated_at: stamp() } as Row;
                    if (at >= 0) rows[at] = row; else rows.push(row);
                }
                return { data: null, error: null };
            }
            const hit = rows.filter(row => filters.every(test => test(row)));
            if (op === 'update') { hit.forEach(row => Object.assign(row, payload, { updated_at: stamp() })); return { data: hit, error: null }; }
            return { data: [...hit].sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, limit).map(row => ({ ...row })), error: null };
        };
        const chain: any = {
            eq: (c: keyof Row, v: any) => { filters.push(r => r[c] === v); return chain; },
            gt: (c: keyof Row, v: any) => { filters.push(r => String(r[c]) > v); return chain; },
            in: (c: keyof Row, v: any[]) => { filters.push(r => v.includes(r[c])); return chain; },
            is: (c: keyof Row, v: null) => { filters.push(r => r[c] === v); return chain; },
            order: () => chain,
            limit: (n: number) => { limit = n; return chain; },
            then: (resolve: any, reject: any) => run().then(resolve, reject),
        };
        return chain;
    };
    const sb = { from: () => ({ select: () => builder('select'), update: (p: any) => builder('update', p), upsert: (p: any) => builder('upsert', p) }) };
    return { sb, rows, setOffline: (v: boolean) => { opts.offline = v; } };
}
const row = (key: string, value: unknown, at = '2026-11-25T10:00:00.000Z'): Row => ({ user_id: ME, key, value, updated_at: at, deleted_at: null });
const meals = (time: string) => ({ breakfast: { id: 'breakfast', on: true, time, minutes: 20 }, lunch: { id: 'lunch', on: false, time: '12:30', minutes: 45 }, supper: { id: 'supper', on: false, time: '18:30', minutes: 45 } });
const stored = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');

describe('day inputs sync', () => {
    beforeEach(() => AsyncStorage.clear());

    it('sends a changed setting as its own key', async () => {
        const server = fakeServer();
        await syncDayInputs(server.sb, ME);
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('08:00')));
        const report = await syncDayInputs(server.sb, ME);
        expect(report.sent).toBe(1);
        expect(server.rows.map(r => r.key)).toEqual(['meals']);
    });

    it('brings another device\'s change into the store and the module that holds it', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_day_window', JSON.stringify({ wake: '07:00', sleep: '23:00' }));
        await syncDayInputs(server.sb, ME);
        server.rows.push(row('day_window', { wake: '08:00', sleep: '23:30' }, '2026-11-27T00:00:00.000Z'));
        const { getDayWindow } = require('../echo') as typeof import('../echo');
        await getDayWindow();
        await syncDayInputs(server.sb, ME);
        expect(await stored('habyss_day_window')).toEqual({ wake: '08:00', sleep: '23:30' });
        expect(await getDayWindow()).toEqual({ wake: '08:00', sleep: '23:30' });
    });

    it('keeps a setting changed here that was not sent yet, and sends it next', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('08:00')));
        await syncDayInputs(server.sb, ME);
        server.setOffline(true);
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('09:00')));
        await syncDayInputs(server.sb, ME);
        server.setOffline(false);
        server.rows[0] = row('meals', meals('07:00'), '2026-11-27T00:00:00.000Z');
        await syncDayInputs(server.sb, ME);
        expect((await stored('habyss_meals')).breakfast.time).toBe('09:00');
        expect((server.rows[0].value as any).breakfast.time).toBe('09:00');
    });

    it('on a first sync takes what the account has and sends only what it lacks', async () => {
        const server = fakeServer([row('meals', meals('07:15'))]);
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('10:00')));
        await AsyncStorage.setItem('habyss_meals_flexible', 'true');
        await syncDayInputs(server.sb, ME);
        expect((await stored('habyss_meals')).breakfast.time).toBe('07:15');
        expect(server.rows.find(r => r.key === 'meals')!.value).toEqual(meals('07:15'));
        expect(server.rows.find(r => r.key === 'meals_flexible')!.value).toBe(true);
    });

    it('keeps two devices\' changes to different settings', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_meals_flexible', 'false');
        await syncDayInputs(server.sb, ME);
        await AsyncStorage.setItem('habyss_meals_flexible', 'true');
        server.rows.push(row('travel:school', { before: 45, after: 45 }, '2026-11-27T00:00:00.000Z'));
        await syncDayInputs(server.sb, ME);
        expect(await stored('habyss_event_travel')).toEqual({ school: { before: 45, after: 45 } });
        expect(server.rows.find(r => r.key === 'meals_flexible')!.value).toBe(true);
    });

    it('removes a travel time removed here, and one removed elsewhere', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_event_travel', JSON.stringify({ school: { before: 30, after: 30 }, gym: { before: 10, after: 10 } }));
        await syncDayInputs(server.sb, ME);
        await AsyncStorage.setItem('habyss_event_travel', JSON.stringify({ gym: { before: 10, after: 10 } }));
        await syncDayInputs(server.sb, ME);
        expect(server.rows.find(r => r.key === 'travel:school')!.deleted_at).not.toBeNull();
        Object.assign(server.rows.find(r => r.key === 'travel:gym')!, { deleted_at: '2026-11-27T01:00:00.000Z', updated_at: '2026-11-27T01:00:00.000Z' });
        await syncDayInputs(server.sb, ME);
        expect(await stored('habyss_event_travel')).toEqual({});
    });

    it('never throws when offline or before the table exists', async () => {
        await AsyncStorage.setItem('habyss_meals_flexible', 'true');
        expect(await syncDayInputs(fakeServer([], { offline: true }).sb, ME)).toEqual({ sent: 0, received: 0 });
    });

    it('never sends a day older than two weeks, so old early ends do not loop', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_ended_early', JSON.stringify({ day: '2026-10-01', at: { 'meal:lunch': 760 } }));
        await syncDayInputs(server.sb, ME);
        const second = await syncDayInputs(server.sb, ME);
        const third = await syncDayInputs(server.sb, ME);
        expect([second.sent, third.sent]).toEqual([0, 0]);
        expect(server.rows.filter(r => r.key === 'ended:2026-10-01' && r.deleted_at === null)).toEqual([]);
    });

    it('uses the changes already fetched with every other table instead of asking again (audit #3)', async () => {
        const server = fakeServer();
        let selects = 0;
        const from = server.sb.from;
        server.sb.from = () => { const t = from(); return { ...t, select: () => { selects++; return t.select(); } }; };
        const report = await syncDayInputs(server.sb, ME, [row('meals', meals('07:15'))]);
        expect(selects).toBe(0);
        expect(report.received).toBe(1);
        expect((await stored('habyss_meals')).breakfast.time).toBe('07:15');
    });
});

/** Audit round 2 (R2): each personal store (settings, Echo, check-ins, focus…) syncs as its own `store:<name>` row. */
describe('the account reorders keys (jsonb)', () => {
    beforeEach(() => AsyncStorage.clear());

    it('an unchanged setting is not sent again once its own copy comes back reordered (round 2, R4: a 3 s upload loop)', async () => {
        const server = fakeServer();
        const memory = { day: '2026-12-01', slots: { a: { start: 540, end: 600 } }, done: {}, moved: {}, planned: {}, lapsed: {}, why: {} };
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('08:00')));
        await AsyncStorage.setItem('habyss_day_memory', JSON.stringify(memory));
        await syncDayInputs(server.sb, ME);
        const keysAfterFirst = server.rows.map(r => `${r.key}@${r.updated_at}`);
        const memoryHere = await AsyncStorage.getItem('habyss_day_memory');
        const second = await syncDayInputs(server.sb, ME);
        const third = await syncDayInputs(server.sb, ME);
        expect([second.sent, third.sent]).toEqual([0, 0]);
        expect([second.received, third.received]).toEqual([0, 0]);
        expect(server.rows.map(r => `${r.key}@${r.updated_at}`)).toEqual(keysAfterFirst);
        expect(await AsyncStorage.getItem('habyss_day_memory')).toBe(memoryHere);
    });

    it('a real change made elsewhere still comes down, whatever the key order', async () => {
        const server = fakeServer();
        await AsyncStorage.setItem('habyss_meals', JSON.stringify(meals('08:00')));
        await syncDayInputs(server.sb, ME);
        server.rows[0] = row('meals', asJsonb(meals('09:15')), '2026-11-27T00:00:00.000Z');
        const report = await syncDayInputs(server.sb, ME);
        expect(report.received).toBe(1);
        expect((await stored('habyss_meals')).breakfast.time).toBe('09:15');
    });
});

describe('personal stores, one row each', () => {
    beforeEach(() => AsyncStorage.clear());
    const keys = (server: { rows: Row[] }) => server.rows.map(r => r.key).filter(k => k.startsWith('store:')).sort();

    it('sends each store as its own row; app_settings without autoReschedule, which has its own row', async () => {
        const server = fakeServer();
        await AsyncStorage.multiSet([
            ['habyss_check_ins', '[{"day":"2026-11-30"}]'], ['app_settings', '{"theme":"x","autoReschedule":true}'],
            ['focus_session_1764000000000', '{"minutes":25}'],
            ['habyss_brain_dump', '[]'], ['habyss_personal_backup_owner', ME], ['day_inputs_cursor_x', 'device only'],
        ]);
        await syncDayInputs(server.sb, ME);
        expect(keys(server)).toEqual(['store:app_settings', 'store:focus_session_1764000000000', 'store:habyss_check_ins']);
        expect(server.rows.find(r => r.key === 'store:app_settings')?.value).toBe('{"theme":"x"}');
        expect(server.rows.find(r => r.key === 'store:habyss_check_ins')?.value).toBe('[{"day":"2026-11-30"}]');
        expect(server.rows.find(r => r.key === 'auto_reschedule')?.value).toBe(true);
    });

    it('a change to one store sends only that row', async () => {
        const server = fakeServer();
        await AsyncStorage.multiSet([['habyss_check_ins', '[]'], ['habyss_sleep_log', '[]']]);
        await syncDayInputs(server.sb, ME);
        await AsyncStorage.setItem('habyss_sleep_log', '[{"hours":8}]');
        const report = await syncDayInputs(server.sb, ME);
        expect(report.sent).toBe(1);
        expect(server.rows.find(r => r.key === 'store:habyss_sleep_log')?.value).toBe('[{"hours":8}]');
    });

    it('brings another device’s stores down; app_settings keeps the autoReschedule of its own row', async () => {
        const server = fakeServer();
        await AsyncStorage.multiSet([['habyss_sleep_log', '[]'], ['app_settings', '{"theme":"x","autoReschedule":false}']]);
        await syncDayInputs(server.sb, ME);
        server.rows.push(row('store:habyss_sleep_log', '[{"hours":7}]', '2026-11-27T00:00:00.000Z'));
        server.rows.push(row('store:app_settings', '{"theme":"y"}', '2026-11-27T00:00:01.000Z'));
        const report = await syncDayInputs(server.sb, ME);
        expect(report.received).toBe(2);
        expect(await AsyncStorage.getItem('habyss_sleep_log')).toBe('[{"hours":7}]');
        expect(await stored('app_settings')).toEqual({ theme: 'y', autoReschedule: false });
    });

    it('a device whose stores never synced takes the account’s, never its own defaults over them', async () => {
        const server = fakeServer([row('store:habyss_echo_config', '{"voice":"account"}')]);
        await AsyncStorage.setItem('day_inputs_sent_' + ME, '{}'); // synced day settings before stores synced
        await AsyncStorage.multiSet([['habyss_echo_config', '{"voice":"default"}'], ['habyss_check_ins', '[1]']]);
        await syncDayInputs(server.sb, ME);
        expect(await AsyncStorage.getItem('habyss_echo_config')).toBe('{"voice":"account"}');
        expect(server.rows.find(r => r.key === 'store:habyss_echo_config')?.value).toBe('{"voice":"account"}');
        // What the account does not have yet goes up.
        expect(keys(server)).toEqual(['store:habyss_check_ins', 'store:habyss_echo_config']);
    });

    it('a store too big for one row is left to the backup document', async () => {
        const server = fakeServer();
        await AsyncStorage.multiSet([['habyss_echo_memory', 'x'.repeat(250_000)], ['habyss_check_ins', '[]']]);
        await syncDayInputs(server.sb, ME);
        expect(keys(server)).toEqual(['store:habyss_check_ins']);
    });
});
