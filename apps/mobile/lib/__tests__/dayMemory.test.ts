import { emptyMemory, remember, seen } from '../dayMemory';
import { flowDay, type DayFlow, type FlowInput, type FlowItem } from '../dayFlow';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) }));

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

describe('the timeline and its memory never loop forever', () => {
    it('stops telling screens after a few changes at once, and tells them again later', async () => {
        jest.useFakeTimers();
        const memory = require('../dayMemory') as typeof import('../dayMemory');
        await memory.loadMemory();
        let told = 0;
        const stop = memory.subscribeMemory(() => { told += 1; });
        // Two timelines that disagree, saved back and forth like a screen that redraws from them.
        for (let i = 0; i < 60; i++) memory.rememberFlow(DAY, flowOf([row('a', i % 2 ? 600 : 700, i % 2 ? 630 : 730)]), 500);
        expect(told).toBe(memory.MAX_CHANGES_AT_ONCE);
        jest.runAllTimers();
        memory.rememberFlow(DAY, flowOf([row('a', 800, 830)]), 500);
        expect(told).toBe(memory.MAX_CHANGES_AT_ONCE + 1);
        stop();
        jest.useRealTimers();
    });
});

describe('what the loop report names', () => {
    it('names the items and fields that keep flipping, ids and minutes only', () => {
        const { memoryDiff, emptyMemory: empty } = require('../dayMemory') as typeof import('../dayMemory');
        const a = { ...empty(DAY), slots: { 'aaaaaaaa-1': { start: 600, end: 630 }, 'same': { start: 1, end: 2 } }, moved: {} };
        const b = { ...empty(DAY), slots: { 'aaaaaaaa-1': { start: 615, end: 645 }, 'same': { start: 1, end: 2 } }, moved: { 'bbbbbbbb-2': true as const } };
        expect(memoryDiff(a, b)).toBe('slots[aaaaaaaa:600-630>615-645] moved[bbbbbbbb]');
    });
});
