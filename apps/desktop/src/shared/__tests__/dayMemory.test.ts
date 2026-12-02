// packages/core/src/dayMemory.ts, through the Mac's re-export (the phone's apps/mobile/lib/__tests__/dayMemory.test.ts covers its storage).
import { describe, it, expect } from 'vitest';
import { emptyMemory, remember, seen } from '../dayMemory';
import { type DayFlow, type FlowItem } from '../dayFlow';


const DAY = '2026-10-20';
const row = (id: string, start: number, end: number, extra: Partial<FlowItem> = {}): FlowItem =>
    ({ id, kind: 'task', title: id, start, end, minutes: end - start, done: false, plannedStart: start, shift: 0, state: 'later', ...extra });
const flowOf = (timeline: FlowItem[], unfit: FlowItem[] = []): DayFlow => ({ timeline, anytime: [], unfit, current: null });

describe('what the timeline remembers', () => {
    it('keeps a ticked thing exactly where the timeline shows it, and remembers its plan', () => {
        const before = remember(emptyMemory(DAY), DAY, flowOf([row('report', 600, 660)]), 590);
        const after = remember(before, DAY, flowOf([row('report', 600, 660, { done: true, state: 'done' })]), 620);
        expect(after.slots.report).toEqual({ start: 600, end: 660 });
        expect(after.planned?.report).toEqual({ start: 600, end: 660 });
        expect(remember(after, DAY, flowOf([row('report', 600, 660, { done: true, state: 'done' })]), 700).slots.report).toEqual({ start: 600, end: 660 });
    });

    it('done before its slot came: it does not move up to now', () => {
        const before = remember(emptyMemory(DAY), DAY, flowOf([row('call', 900, 930)]), 600);
        expect(remember(before, DAY, flowOf([row('call', 900, 930, { done: true })]), 610).slots.call).toEqual({ start: 900, end: 930 });
    });

    it('dots what moved until it is opened, and starts each day afresh', () => {
        const first = remember(emptyMemory(DAY), DAY, flowOf([row('a', 600, 630), row('b', 700, 730)]), 500);
        expect(first.moved).toEqual({});
        const moved = remember(first, DAY, flowOf([row('a', 660, 690), row('b', 704, 734)]), 520);
        expect(moved.moved).toEqual({ a: true });
        expect(seen(moved, 'a').moved).toEqual({});
        expect(remember(moved, '2026-10-21', flowOf([row('a', 660, 690)]), 500).moved).toEqual({});
    });

    it('dots something that no longer fits today', () => {
        const first = remember(emptyMemory(DAY), DAY, flowOf([row('a', 600, 630)]), 500);
        expect(remember(first, DAY, flowOf([], [row('a', 0, 30)]), 520).moved).toEqual({ a: true });
    });

    it('a timeline worked out without something does not forget where it was', () => {
        const first = remember(emptyMemory(DAY), DAY, flowOf([row('a', 600, 660), row('done', 540, 600, { done: true, state: 'done' })]), 610);
        const after = remember(first, DAY, flowOf([]), 611);
        expect(after.slots).toEqual(first.slots);
        expect(after.done).toEqual({ done: true });
    });
});

// The day moving on by itself, missed ones fitted back in and "why it moved" were the timeline laying
// things out for you (Auto-reschedule), retired 2026-12-02: their tests went with it.
