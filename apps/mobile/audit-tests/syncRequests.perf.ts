/**
 * Network baseline for the audit (PERF.md): how many requests one phone sync makes when nothing changed, counted by
 * running the app's real syncNow against a recording fake Supabase client (every query answers "nothing").
 *
 *   npx jest --testMatch '**\/audit-tests/**\/*.perf.ts' --coverage=false --runInBand
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mockDir = mkdtempSync(join(tmpdir(), 'habyss-sync-'));
const mockPath = join(mockDir, 'sync.db');
const mockCalls: string[] = [];
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (k: string) => mockStore[k] ?? null), setItem: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockStore[k]; }), getAllKeys: jest.fn(async () => Object.keys(mockStore)),
    multiGet: jest.fn(async (keys: string[]) => keys.map(k => [k, mockStore[k] ?? null])), multiSet: jest.fn(async (pairs: [string, string][]) => { for (const [k, v] of pairs) mockStore[k] = v; }), multiRemove: jest.fn(async (keys: string[]) => { for (const k of keys) delete mockStore[k]; }),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => require('../lib/__tests__/support/realSQLite').sqliteAdapter(mockPath) }));
jest.mock('../lib/localUser', () => ({ getLocalUserId: async () => 'u1' }));
jest.mock('../lib/HealthKitService', () => ({ HealthKitService: {} }));
jest.mock('@/components/ui/VoidCard', () => ({ VoidCard: () => null }));
jest.mock('../lib/notificationService', () => ({ NotificationService: { refreshReminders: async () => undefined, refreshHabitReminders: async () => undefined } }));
jest.mock('../lib/SharedDefaults', () => ({ __esModule: true, default: { set: async () => undefined, reloadTimelines: async () => undefined } }));
jest.mock('../lib/siriService', () => ({ SiriService: { syncProgressForSiri: async () => undefined } }));
jest.mock('../lib/supabase', () => {
    // Every builder method returns the builder; awaiting it is one request, recorded by table and verb.
    const query = (label: string): any => {
        let verb = 'select';
        const builder: any = new Proxy({}, {
            get: (_t, prop: string) => {
                if (prop === 'then') return (resolve: (v: unknown) => void) => {
                    mockCalls.push(`${verb} ${label}`);
                    // A server with 20261201000100_sync_pull_in_one: the brain dump and shares come when asked for.
                    const pull = { habits: [], tasks: [], habit_completions: [], day_inputs: [], brain_dump: [], shared: { habit_ids: [], task_ids: [], owned_habit_ids: [], owned_task_ids: [] } };
                    resolve({ data: label === 'rpc:sync_pull' ? pull : verb === 'select' ? [] : null, error: null, count: 0 });
                };
                if (['insert', 'upsert', 'update', 'delete'].includes(prop)) verb = prop;
                return () => builder;
            },
        });
        return builder;
    };
    const channel: any = { on: () => channel, subscribe: () => channel, send: async () => 'ok' };
    const sb = {
        from: (table: string) => query(table),
        rpc: (name: string) => query(`rpc:${name}`),
        channel: () => channel, removeChannel: async () => undefined,
        auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), getUser: async () => ({ data: { user: { id: 'u1' } } }) },
        storage: { from: () => ({ upload: async () => ({ error: null }), download: async () => ({ data: null, error: null }) }) },
    };
    return { getSupabase: () => sb, supabase: sb };
});
jest.setTimeout(120000);

afterAll(() => rmSync(mockDir, { recursive: true, force: true }));

it('counts the requests of one sync with nothing to send or receive', async () => {
    // An account whose first full upload is done (a fresh one fails on the dropped milestones table: audit finding).
    mockStore['cloud_full_push_u1'] = '1';
    const { syncNow } = require('../lib/cloudSync') as typeof import('../lib/cloudSync');
    await syncNow();
    await syncNow(); // the first upload of the personal document happens once the account owns this phone's stores
    mockCalls.length = 0;
    const report = await syncNow();
    console.info(`PERF_SYNC_REPORT ${JSON.stringify(report)}`);
    const counts: Record<string, number> = {};
    for (const c of mockCalls) counts[c] = (counts[c] ?? 0) + 1;
    console.info(`PERF_SYNC ${JSON.stringify({ requests_per_idle_sync: mockCalls.length, by: counts })}`);
    expect(mockCalls.length).toBeGreaterThan(0);
});
