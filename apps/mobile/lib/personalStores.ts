import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * The personal stores (settings, Echo, check-ins, sleep, focus totals, …: lib/personalBackup.ts BACKED_UP_KEYS) as
 * synced rows of `day_inputs`, one per store: `store:<name>`, the stored string as its value. A change sends only that
 * store and reaches the account's other devices within seconds (lib/dayInputsSync.ts does the I/O); the same store
 * changed on two devices keeps the later write, as every other setting does.
 *
 * Not here: the brain dump (its own table, lib/brainDumpSync.ts) and device-only keys (cursors, ids, tokens). The
 * `autoReschedule` field of app_settings has its own row (`auto_reschedule`, lib/dayInputs.ts), so it is left out of
 * `store:app_settings` and kept from this device when that row arrives.
 */
export const STORE_PREFIX = 'store:';
/** Over this, a store stays in the backup document only (the server refuses rows over 256 KB). */
export const MAX_STORE_BYTES = 200_000;

const SKIP = new Set(['habyss_brain_dump']);
const isLive = (key: string): boolean =>
    !SKIP.has(key) && (require('./personalBackup') as typeof import('./personalBackup')).isBackedUp(key);

/** This device's personal stores, as stored. */
export async function readPersonalStores(): Promise<Record<string, string>> {
    const keys = (await AsyncStorage.getAllKeys()).filter(isLive);
    const out: Record<string, string> = {};
    if (!keys.length) return out;
    for (const [key, value] of await AsyncStorage.multiGet(keys)) if (typeof value === 'string') out[key] = value;
    return out;
}

function withoutAutoReschedule(raw: string): string {
    try {
        const settings = JSON.parse(raw);
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return raw;
        const { autoReschedule: _own, ...rest } = settings;
        return JSON.stringify(rest);
    } catch { return raw; }
}

function utf8Bytes(text: string): number {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c < 0x80) n += 1;
        else if (c < 0x800) n += 2;
        else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
        else n += 3;
    }
    return n;
}

/** The stores as rows (`store:<name>` → stored string). Too big to be one row: left out. */
export function storeRows(stores: Record<string, string>): Record<string, string> {
    const rows: Record<string, string> = {};
    for (const [key, raw] of Object.entries(stores)) {
        if (!isLive(key)) continue;
        const value = key === 'app_settings' ? withoutAutoReschedule(raw) : raw;
        if (value.length > MAX_STORE_BYTES / 3 && utf8Bytes(value) > MAX_STORE_BYTES) continue;
        rows[STORE_PREFIX + key] = value;
    }
    return rows;
}

/**
 * Stores another device changed, written here. `rows`: `store:<name>` → value. Returns the store names written.
 * app_settings keeps this device's autoReschedule (written from its own row just before).
 */
export async function applyStoreRows(rows: Record<string, unknown>): Promise<string[]> {
    const pairs: [string, string][] = [];
    for (const [rowKey, value] of Object.entries(rows)) {
        const key = rowKey.slice(STORE_PREFIX.length);
        if (typeof value !== 'string' || !isLive(key)) continue;
        if (key === 'app_settings') {
            try {
                const incoming = JSON.parse(value);
                const here = JSON.parse((await AsyncStorage.getItem('app_settings')) ?? '{}');
                if (incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
                    const own = here && typeof here === 'object' && typeof here.autoReschedule === 'boolean' ? { autoReschedule: here.autoReschedule } : {};
                    pairs.push([key, JSON.stringify({ ...incoming, ...own })]);
                    continue;
                }
            } catch { /* not JSON: kept as sent */ }
        }
        pairs.push([key, value]);
    }
    if (pairs.length) await AsyncStorage.multiSet(pairs);
    return pairs.map(([key]) => key);
}
