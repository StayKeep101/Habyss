/**
 * Audit #1: the first sync of an account on a device (the one-time full upload) completes. It used to re-upload the
 * `milestones` table, which the goal removal dropped (schema v27), so it threw `no such table: milestones` and never
 * finished: a new phone or a reinstall never backed up.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mockDir = mkdtempSync(join(tmpdir(), 'habyss-first-sync-'));
const mockPath = join(mockDir, 'first.db');
const mockStore: Record<string, string> = {};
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
    // A server with nothing on it: every read answers empty, every write succeeds.
    const query = (label: string): any => {
        const builder: any = new Proxy({}, {
            get: (_t, prop: string) => (prop === 'then'
                ? (resolve: (v: unknown) => void) => resolve({ data: label === 'rpc:sync_pull' ? { habits: [], tasks: [], habit_completions: [], day_inputs: [] } : [], error: null, count: 0 })
                : () => builder),
        });
        return builder;
    };
    const channel: any = { on: () => channel, subscribe: () => channel, send: async () => 'ok' };
    const sb = {
        from: (table: string) => query(table), rpc: (name: string) => query(`rpc:${name}`),
        channel: () => channel, removeChannel: async () => undefined,
        auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    };
    return { getSupabase: () => sb, supabase: sb };
});

afterAll(() => rmSync(mockDir, { recursive: true, force: true }));

it('completes the first sync of an account on this device, and records that the full upload is done', async () => {
    const { syncNow } = require('../cloudSync') as typeof import('../cloudSync');
    const report = await syncNow();
    expect(report.error).toBeUndefined();
    expect(report.ok).toBe(true);
    expect(mockStore['cloud_full_push_u1']).toBe('1');
});
