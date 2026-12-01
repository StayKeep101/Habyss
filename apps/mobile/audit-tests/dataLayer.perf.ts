/**
 * Data-layer baseline for the audit (PERF.md): the app's own functions on real SQLite (node:sqlite), with a stress
 * account of 200 habits, 2.5 years of daily history (~70% done) and 5,000 tasks. Node on a Mac, not the phone: the
 * numbers compare before/after on the same machine, they are not device timings.
 *
 *   npx jest --testMatch '**\/audit-tests/**\/*.perf.ts' --coverage=false --runInBand
 */
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeDatabase, getDatabase } from '../lib/database';
import { getCompletions, getCompletionTimes, getHabitStats, getHabits, getLastNDaysCompletions, toggleCompletion } from '../lib/habitsSQLite';
import { getTasks } from '../lib/tasks';
import { addDays } from '../lib/habitSummary';

const mockDir = mkdtempSync(join(tmpdir(), 'habyss-perf-'));
const mockPath = join(mockDir, 'perf.db');
let mockAdapter: any;
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: async () => {
    mockAdapter = require('../lib/__tests__/support/realSQLite').sqliteAdapter(mockPath);
    return mockAdapter;
} }));
jest.mock('../lib/localUser', () => ({ getLocalUserId: async () => 'perf-user' }));
jest.mock('../lib/HealthKitService', () => ({ HealthKitService: {} }));
jest.mock('@/components/ui/VoidCard', () => ({ VoidCard: () => null }));
jest.mock('../lib/notificationService', () => ({ NotificationService: { refreshReminders: async () => undefined, refreshHabitReminders: async () => undefined, sendCompletionNotification: async () => undefined } }));
jest.mock('../lib/SharedDefaults', () => ({ __esModule: true, default: { set: async () => undefined, reloadTimelines: async () => undefined } }));
jest.mock('../lib/siriService', () => ({ SiriService: { syncProgressForSiri: async () => undefined } }));
jest.setTimeout(300000);

const TODAY = '2026-11-30', DAYS = 913, HABITS = 200, TASKS = 5000;
const START = addDays(TODAY, -(DAYS - 1));
const results: Record<string, number | string> = {};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
async function time(label: string, fn: () => Promise<unknown>, runs = 5) {
    const xs: number[] = [];
    for (let i = 0; i < runs; i++) { const t = performance.now(); await fn(); xs.push(performance.now() - t); }
    results[label] = Math.round(median(xs) * 10) / 10;
}

beforeAll(async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'hrtime', 'queueMicrotask'] });
    jest.setSystemTime(new Date(2026, 10, 30, 12));
    await getDatabase();
    const raw = mockAdapter.raw;
    raw.exec('BEGIN');
    const habit = raw.prepare("INSERT INTO habits (id,user_id,name,start_date,created_at,goal_value,unit,tracking_method,frequency,task_days,reminders,type,deleted) VALUES (?,'perf-user',?,?,?,1,'count','boolean','daily','[]','[]','build',0)");
    const completion = raw.prepare("INSERT INTO completions (id,user_id,habit_id,date,value,skipped,deleted,created_at,updated_at) VALUES (?,'perf-user',?,?,1,0,0,?,?)");
    let seed = 7;
    const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let h = 0; h < HABITS; h++) {
        habit.run(`h${h}`, `Habit number ${h} with a realistic name`, START, `${START}T09:00:00Z`);
        for (let d = 0; d < DAYS; d++) {
            if (rand() > 0.7) continue;
            const date = addDays(START, d);
            completion.run(`h${h}_${date}`, `h${h}`, date, `${date}T09:30:00Z`, `${date}T09:30:00Z`);
        }
    }
    const task = raw.prepare("INSERT INTO tasks (id,user_id,title,due_date,status,completed_at,priority,estimated_minutes,created_at,updated_at,deleted) VALUES (?,'perf-user',?,?,?,?,2,30,?,?,0)");
    for (let t = 0; t < TASKS; t++) {
        const due = addDays(START, Math.floor(rand() * DAYS));
        const done = due < TODAY && rand() < 0.8;
        task.run(`t${t}`, `Task ${t}`, due, done ? 'done' : 'open', done ? `${due}T17:00:00Z` : null, `${due}T08:00:00Z`, `${due}T08:00:00Z`);
    }
    raw.exec('COMMIT');
    results.completions = raw.prepare('SELECT COUNT(*) n FROM completions').get().n;
});

afterAll(async () => {
    await new Promise(resolve => setTimeout(resolve, 50));
    results.dbBytes = statSync(mockPath).size;
    results.dbBytesPerMonth = Math.round(statSync(mockPath).size / (DAYS / 30.4));
    console.info(`PERF ${JSON.stringify(results)}`);
    await closeDatabase();
    rmSync(mockDir, { recursive: true, force: true });
    jest.useRealTimers();
});

it('measures the data layer', async () => {
    await time('getHabits_ms', () => getHabits());
    await time('history_load_ms(2.5y)', () => getLastNDaysCompletions(DAYS));
    await time('tasks_load_all_ms', () => getTasks({ includeDone: true }));
    await time('completions_today_ms', () => getCompletions(TODAY));
    await time('completion_times_today_ms', () => getCompletionTimes(TODAY));
    await time('habit_stats_one_ms', () => getHabitStats('h0'));
    await time('tick_roundtrip_ms', () => toggleCompletion('h1', TODAY), 6);
    const before = process.memoryUsage().heapUsed;
    const rows = await getLastNDaysCompletions(DAYS);
    const tasks = await getTasks({ includeDone: true });
    results.heap_history_plus_tasks_MB = Math.round((process.memoryUsage().heapUsed - before) / 1048576 * 10) / 10;
    expect(rows.length).toBeGreaterThan(0);
    expect(tasks.length).toBe(TASKS);
});
