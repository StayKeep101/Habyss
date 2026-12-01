/**
 * Audit round 2 (R1): a sync with nothing to send or receive is one request. The shared lists and the brain dump come
 * with sync_pull (supabase/migrations/20261201000100_sync_pull_in_one.sql) when the server has it, and are read on
 * their own, as before, when it does not.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mockDir = mkdtempSync(join(tmpdir(), 'habyss-in-one-'));
const mockPath = join(mockDir, 'one.db');
const mockCalls: string[] = [];
const mockStore: Record<string, string> = {};
const mockServer = { inOne: true, sharedHabits: [] as string[], args: [] as any[] };
jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn(async (k: string) => mockStore[k] ?? null), setItem: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockStore[k]; }), getAllKeys: jest.fn(async () => Object.keys(mockStore)),
    multiGet: jest.fn(async (keys: string[]) => keys.map(k => [k, mockStore[k] ?? null])), multiSet: jest.fn(async (pairs: [string, string][]) => { for (const [k, v] of pairs) mockStore[k] = v; }), multiRemove: jest.fn(async (keys: string[]) => { for (const k of keys) delete mockStore[k]; }),
}));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => require('./support/realSQLite').sqliteAdapter(mockPath) }));
jest.mock('../localUser', () => ({ getLocalUserId: async () => 'u1' }));
jest.mock('../HealthKitService', () => ({ HealthKitService: {} }));
jest.mock('@/components/ui/VoidCard', () => ({ VoidCard: () => null }));
jest.mock('../notificationService', () => ({ NotificationService: { refreshReminders: async () => undefined, refreshHabitReminders: async () => undefined } }));
jest.mock('../SharedDefaults', () => ({ __esModule: true, default: { set: async () => undefined, reloadTimelines: async () => undefined } }));
jest.mock('../siriService', () => ({ SiriService: { syncProgressForSiri: async () => undefined } }));
jest.mock('../supabase', () => {
    const query = (label: string, args?: any): any => {
        let verb = 'select';
        const builder: any = new Proxy({}, {
            get: (_t, prop: string) => {
                if (prop === 'then') return (resolve: (v: unknown) => void) => {
                    mockCalls.push(`${verb} ${label}`);
                    if (label === 'rpc:sync_pull') {
                        mockServer.args.push(args);
                        const out: any = { habits: [], tasks: [], habit_completions: [], day_inputs: [] };
                        if (mockServer.inOne && args?.p_since && 'brain_dump' in args.p_since) out.brain_dump = [];
                        if (mockServer.inOne && args?.p_since && 'shared' in args.p_since) out.shared = { habit_ids: mockServer.sharedHabits, task_ids: [] };
                        return resolve({ data: out, error: null });
                    }
                    resolve({ data: verb === 'select' ? [] : null, error: null, count: 0 });
                };
                if (['insert', 'upsert', 'update', 'delete'].includes(prop)) verb = prop;
                return () => builder;
            },
        });
        return builder;
    };
    const channel: any = { on: () => channel, subscribe: () => channel, send: async () => 'ok' };
    const sb = {
        from: (table: string) => query(table), rpc: (name: string, args: any) => query(`rpc:${name}`, args),
        channel: () => channel, removeChannel: async () => undefined,
        auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    };
    return { getSupabase: () => sb, supabase: sb };
});

afterAll(() => rmSync(mockDir, { recursive: true, force: true }));

async function idleSync(): Promise<string[]> {
    const { syncNow } = require('../cloudSync') as typeof import('../cloudSync');
    mockStore['cloud_full_push_u1'] = '1';
    await syncNow();
    await syncNow(); // the personal document's first upload
    mockCalls.length = 0;
    mockServer.args.length = 0;
    const report = await syncNow();
    expect(report.error).toBeUndefined();
    return [...mockCalls];
}

it('makes one request when nothing changed', async () => {
    expect(await idleSync()).toEqual(['select rpc:sync_pull']);
    // It asks for the shared lists and the brain dump, from the brain dump's own cursor.
    expect(Object.keys(mockServer.args[0].p_since)).toEqual(expect.arrayContaining(['brain_dump', 'shared']));
});

it('reads the shared habits it is told about, and only those', async () => {
    mockServer.sharedHabits = ['11111111-1111-4111-8111-111111111111'];
    const calls = await idleSync();
    mockServer.sharedHabits = [];
    expect(calls).toEqual(['select rpc:sync_pull', 'select habits']);
});

it('reads them one by one, as before, from a server without them', async () => {
    jest.resetModules();
    mockServer.inOne = false;
    const calls = await idleSync();
    mockServer.inOne = true;
    expect(calls.sort()).toEqual(['select brain_dump', 'select rpc:sync_pull', 'select shared_habits', 'select shared_tasks']);
});
