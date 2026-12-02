import { describe, it, expect } from 'vitest';
import { flowDay, flowInputs } from '../dayFlow';
import { anchoredStart, anchorLabel, anchorMatches, parseAnchor, storeAnchor } from '../habitAnchor';
import type { Habit } from '../habitsSQLite';

const study = (extra: Partial<Habit> = {}): Habit => ({
    id: 'study', name: 'Study Accounting', durationMinutes: 60, anchor: { to: 'Accounting', side: 'before', gap: 0 }, ...extra,
} as Habit);
const window = { wake: 7 * 60, sleep: 23 * 60 };
const placed = (habits: Habit[], events: { id: string; title: string; start: number; minutes: number }[], extra: Record<string, unknown> = {}) =>
    flowDay(flowInputs({ habits, tasks: [], done: {}, events, ...extra }), null, window).timeline.find(item => item.id === 'study');

describe('a habit linked to a class, now that nothing moves (Auto-reschedule retired)', () => {
    it('stays at its own time, whatever it is linked to', () => {
        const row = placed([study({ startTime: '09:00' })], [{ id: 'm', title: 'Accounting', start: 14 * 60, minutes: 90 }]);
        expect([row?.start, row?.end, row?.anchoredTo]).toEqual([9 * 60, 10 * 60, undefined]);
    });
    it('with no time of its own, it waits in Anytime, never pulled next to the class', () => {
        const events = [{ id: 'm', title: 'Accounting', start: 14 * 60, minutes: 90 }];
        expect(placed([study()], events)).toBeUndefined();
        expect(flowDay(flowInputs({ habits: [study()], tasks: [], done: {}, events }), null, window).anytime.map(item => item.id)).toEqual(['study']);
    });
});

describe('where a link would put it (lib/habitAnchor.ts, kept for older data)', () => {
    it('two classes in a day: before the first', () => {
        expect(anchoredStart({ to: 'Accounting', side: 'before', gap: 0 }, 30, [
            { title: 'Accounting tutorial', start: 16 * 60, minutes: 60 }, { title: 'Accounting', start: 10 * 60, minutes: 60 },
        ])).toBe(9 * 60 + 30);
    });
});

describe('stored and named', () => {
    it('round-trips, and anything broken is none', () => {
        expect(parseAnchor(storeAnchor({ to: ' Accounting ', side: 'after', gap: 15 }))).toEqual({ to: 'Accounting', side: 'after', gap: 15 });
        expect(parseAnchor('{oops')).toBeUndefined();
        expect(parseAnchor({ to: '' })).toBeUndefined();
        expect(storeAnchor(null)).toBeNull();
    });
    it('matches by name, any case and spacing', () => {
        expect(anchorMatches('ACCT  2010 accounting LECTURE', { to: 'Accounting', side: 'before', gap: 0 })).toBe(true);
        expect(anchorMatches('Marketing', { to: 'Accounting', side: 'before', gap: 0 })).toBe(false);
    });
    it('says it plainly', () => {
        expect(anchorLabel({ to: 'Lunch', side: 'after', gap: 30 })).toBe('30 min after Lunch');
        expect(anchorLabel({ to: 'Gym', side: 'before', gap: 60 })).toBe('1 hr before Gym');
    });
});
