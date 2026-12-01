/**
 * Audit round 2 (R3): a row deleted on this phone over 90 days ago, that the account already has, is removed from the
 * phone. Anything newer, or not sent yet, stays exactly as it was.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pruneTombstones } from '../tombstones';

const dir = mkdtempSync(join(tmpdir(), 'habyss-tombstones-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const NOW = new Date('2026-12-01T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();

it('removes only old, sent removals from habits, check-ins and tasks', async () => {
    const db = require('./support/realSQLite').sqliteAdapter(join(dir, 't.db'));
    for (const table of ['habits', 'completions', 'tasks']) {
        await db.execAsync(`CREATE TABLE ${table} (id TEXT PRIMARY KEY, updated_at TEXT, deleted INTEGER DEFAULT 0, synced INTEGER DEFAULT 0)`);
        const rows: [string, string, number, number][] = [
            ['old-sent', daysAgo(91), 1, 1],   // goes
            ['old-unsent', daysAgo(200), 1, 0], // its removal has not reached the account: stays
            ['recent', daysAgo(30), 1, 1],      // stays
            ['live-old', daysAgo(400), 0, 1],   // not removed: stays
        ];
        for (const r of rows) await db.runAsync(`INSERT INTO ${table} (id, updated_at, deleted, synced) VALUES (?, ?, ?, ?)`, ...r);
    }
    expect(await pruneTombstones(db, NOW)).toBe(3);
    for (const table of ['habits', 'completions', 'tasks']) {
        const ids = (await db.getAllAsync(`SELECT id FROM ${table} ORDER BY id`)).map((r: any) => r.id);
        expect(ids).toEqual(['live-old', 'old-unsent', 'recent']);
    }
    expect(await pruneTombstones(db, NOW)).toBe(0);
});

it('never throws (a table missing on an old database is skipped)', async () => {
    const db = require('./support/realSQLite').sqliteAdapter(join(dir, 'empty.db'));
    await expect(pruneTombstones(db, NOW)).resolves.toBe(0);
});
