/**
 * Audit #5: the shared store moves to the new day at midnight while the app stays open, the way it already does when
 * the app comes back to the foreground (characterized below), so views reading `today` (day card, Marks, Echo
 * check-ins) never stay on yesterday.
 */
const mockHistory = jest.fn(async (days: number) => Array.from({ length: days }, () => ({ date: '2000-01-01', completedIds: [], skippedIds: [] })));
const mockTasks = jest.fn(async () => []);
let mockAppState: ((state: string) => void) | null = null;
jest.mock('../habitsSQLite', () => ({
    getHabits: async () => [{ id: 'read', name: 'Read', startDate: '2026-11-01', createdAt: '2026-11-01' }],
    getLastNDaysCompletions: (days: number) => mockHistory(days),
}));
jest.mock('../tasks', () => ({ getTasks: () => mockTasks() }));

beforeEach(() => { jest.resetModules(); jest.clearAllMocks(); mockAppState = null; jest.useFakeTimers(); });
afterEach(() => jest.useRealTimers());

const load = async () => {
    const { AppState } = require('react-native') as typeof import('react-native');
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, listener: (state: string) => void) => { mockAppState = listener; return { remove: () => undefined }; }) as never);
    const store = require('../dataStore') as typeof import('../dataStore');
    await store.ensureData();
    return store;
};

describe('the shared store’s day', () => {
    it('moves on when the app comes back to the foreground on a new day (as before)', async () => {
        jest.setSystemTime(new Date(2026, 10, 29, 23, 59, 0));
        const store = await load();
        expect(store.getData().today).toBe('2026-11-29');
        jest.setSystemTime(new Date(2026, 10, 30, 8, 0, 0));
        mockAppState?.('active');
        expect(store.getData().today).toBe('2026-11-30');
    });

    it('moves on at midnight while the app stays open', async () => {
        jest.setSystemTime(new Date(2026, 10, 29, 23, 59, 0));
        const store = await load();
        expect(store.getData().today).toBe('2026-11-29');
        const loadsBefore = mockHistory.mock.calls.length;
        await jest.advanceTimersByTimeAsync(2 * 60 * 1000);
        expect(store.getData().today).toBe('2026-11-30');
        expect(mockHistory.mock.calls.length).toBeGreaterThan(loadsBefore);
    });
});
