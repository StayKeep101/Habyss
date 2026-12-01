/**
 * Removals the account already has, cleared from this phone after 90 days (audit round 2, R3).
 *
 * Deleting a habit, a task or a check-off keeps its row with `deleted = 1` until the removal reaches the account
 * (`synced = 1`); every read skips those rows. Once the account has had the removal for 90 days, the row here only
 * takes space: the account keeps its own record, so another device still learns of the removal.
 */
const TABLES = ['habits', 'completions', 'tasks'] as const;
export const KEEP_REMOVALS_DAYS = 90;

/** Returns how many rows were removed. Never throws. */
export async function pruneTombstones(db: any, now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - KEEP_REMOVALS_DAYS * 86400000).toISOString();
    let removed = 0;
    for (const table of TABLES) {
        try {
            const result = await db.runAsync(`DELETE FROM ${table} WHERE deleted = 1 AND synced = 1 AND updated_at < ?`, cutoff);
            removed += result?.changes ?? 0;
        } catch { /* a table this database does not have yet */ }
    }
    return removed;
}

let lastDay = '';
/** At most once a day per app session, after a sync. */
export async function pruneTombstonesDaily(db: any, now = new Date()): Promise<number> {
    const day = now.toISOString().slice(0, 10);
    if (day === lastDay) return 0;
    lastDay = day;
    return pruneTombstones(db, now);
}
