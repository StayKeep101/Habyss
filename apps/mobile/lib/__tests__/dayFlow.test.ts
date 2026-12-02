import { flowDay, flowInputs, mealAround, lengthLabel, upNext, whenLabel, type FlowInput } from '../dayFlow';

const day = { wake: 480, sleep: 1410 };
const meal = (id: string, start: number, minutes: number): FlowInput => ({ id, kind: 'meal', title: id, start, minutes, done: false, fixed: true });
const task = (id: string, extra: Partial<FlowInput> = {}): FlowInput => ({ id, kind: 'task', title: id, start: null, minutes: 30, done: false, ...extra });
const habit = (id: string, extra: Partial<FlowInput> = {}): FlowInput => ({ id, kind: 'habit', title: id, start: null, minutes: 60, done: false, ...extra });
const slot = (items: FlowInput[], id: string, now: number | null = null) => {
    const row = flowDay(items, now, day).timeline.find(entry => entry.id === id)!;
    return [row.start, row.end];
};

describe('rule 1: meals and events do not move', () => {
    it('keeps them at their time, whatever else is on the day', () => {
        const items = [meal('breakfast', 480, 60), meal('lunch', 750, 30), task('a', { minutes: 300 })];
        expect(slot(items, 'breakfast')).toEqual([480, 540]);
        expect(slot(items, 'lunch')).toEqual([750, 780]);
    });
});

describe('a plain calendar: nothing is moved for you (Auto-reschedule retired 2026-12-02)', () => {
    it('every habit and task with a time sits at that time, for its whole length', () => {
        const items = [task('report', { start: 600, minutes: 90 }), habit('run', { start: 540, minutes: 45 }), meal('lunch', 720, 30)];
        expect(slot(items, 'report')).toEqual([600, 690]);
        expect(slot(items, 'run')).toEqual([540, 585]);
        expect(flowDay(items, null, day).timeline.map(row => row.id)).toEqual(['run', 'report', 'lunch']);
    });
    it('what has no time waits in Anytime, by name, off the line', () => {
        const flow = flowDay([task('zebra'), habit('apple'), task('timed', { start: 600 })], null, day);
        expect(flow.anytime.map(item => item.id)).toEqual(['apple', 'zebra']);
        expect(flow.timeline.map(row => row.id)).toEqual(['timed']);
    });
    it('things that overlap both stay where they were put: nothing is pushed aside', () => {
        const items = [task('a', { start: 600, minutes: 60 }), task('b', { start: 630, minutes: 60 })];
        expect([slot(items, 'a'), slot(items, 'b')]).toEqual([[600, 660], [630, 690]]);
    });
    it('a tick, an early finish or a reschedule moves nothing', () => {
        const items = [task('report', { start: 600, minutes: 60, done: true, doneAt: 610, rescheduledAt: 605 }), task('call', { start: 660, minutes: 30 })];
        expect([slot(items, 'report', 700), slot(items, 'call', 700)]).toEqual([[600, 660], [660, 690]]);
    });
    it('nothing is cut at bedtime or left out: a late thing stays late', () => {
        const items = [task('late', { start: 1380, minutes: 120 })];
        expect(slot(items, 'late')).toEqual([1380, 1500]);
        expect(flowDay(items, null, day).unfit).toEqual([]);
    });
    it('nothing needs a lock to stay put: none is shown', () => {
        const flow = flowDay([task('exact', { start: 600, locked: true }), meal('lunch', 720, 30)], null, day);
        expect(flow.timeline.map(row => [row.id, !!row.locked])).toEqual([['exact', false], ['lunch', false]]);
    });
    it('a length of nothing still takes its kind\'s default: a task 90 minutes, a habit 30', () => {
        expect(slot([task('t', { start: 600, minutes: 0 })], 't')).toEqual([600, 690]);
        expect(slot([habit('h', { start: 600, minutes: 0 })], 'h')).toEqual([600, 630]);
    });
    it('the clock only says what is on now and what is next', () => {
        const items = [task('a', { start: 600, minutes: 60 }), task('b', { start: 700, minutes: 30 }), task('c', { start: 800, minutes: 30 })];
        const flow = flowDay(items, 630, day);
        expect(flow.timeline.map(row => [row.id, row.state])).toEqual([['a', 'now'], ['b', 'next'], ['c', 'later']]);
        expect(flow.current?.id).toBe('a');
        // Another day: nothing is on now.
        const other = flowDay(items, null, day);
        expect([other.current, other.timeline.every(row => row.state === 'later')]).toEqual([null, true]);
    });
});

describe('reading habits and tasks in', () => {
    it('takes a task\'s deadline, else its planned day, for ordering', () => {
        const items = flowInputs({
            habits: [], done: {},
            tasks: [
                { id: 't1', title: 'A', status: 'todo', priority: 2, dueDate: '2026-10-28', deadline: '2026-10-30' } as never,
                { id: 't2', title: 'B', status: 'todo', priority: 1, dueDate: '2026-10-28' } as never,
            ],
        });
        expect(items.find(item => item.id === 't1')).toMatchObject({ due: '2026-10-30', priority: 2 });
        expect(items.find(item => item.id === 't2')).toMatchObject({ due: '2026-10-28', priority: 1 });
    });
});

describe('labels', () => {
    it('labels lengths plainly', () => {
        expect(lengthLabel(30)).toBe('30 min');
        expect(lengthLabel(60)).toBe('1 hr');
        expect(lengthLabel(90)).toBe('1 hr 30 min');
    });
    it('reads a slot', () => {
        expect(whenLabel({ start: 1170, end: 1170, state: 'done' })).toBe('7:30 PM–7:30 PM');
        expect(whenLabel({ start: 1045, end: 1165, state: 'later' })).toBe('5:25 PM–7:25 PM (2 hr)');
    });
});

describe('what comes next after a focus', () => {
    it('is the next open thing on the line', () => {
        const items = [task('report'), task('call'), habit('workout')];
        expect(upNext(flowDay(items, 490, day), 'report')?.id).toBe('call');
        expect(upNext(flowDay(items.map(item => item.id === 'call' ? { ...item, done: true } : item), 490, day), 'report')?.id).toBe('workout');
        expect(upNext(flowDay([items[0]], 490, day), 'report')).toBeNull();
    });
});

describe('travel either side of an event', () => {
    it('is told apart from the event itself', () => {
        const { isTravel } = require('../dayFlow') as typeof import('../dayFlow');
        expect(isTravel('event:abc:to')).toBe(true);
        expect(isTravel('event:abc:back')).toBe(true);
        expect(isTravel('event:abc')).toBe(false);
        expect(isTravel('task:to')).toBe(false);
    });
    const school = { id: 'ev1', title: 'School', start: 690, minutes: 80 };
    it('puts the trip there and back on the line, fixed, and plans nothing in them', () => {
        const travel = { school: { before: 60, after: 45 } };
        const items = flowInputs({ habits: [], tasks: [], done: {}, day: '2026-11-12', events: [school], travel });
        expect(items.find(i => i.id === 'event:ev1:to')).toMatchObject({ start: 630, minutes: 60, fixed: true });
        expect(items.find(i => i.id === 'event:ev1:back')).toMatchObject({ start: 770, minutes: 45, fixed: true });
        const flow = flowDay([...items, task('essay', { minutes: 120 })], 480, day);
        const essay = flow.timeline.filter(row => row.id === 'essay');
        for (const part of essay) expect(part.end <= 630 || part.start >= 815).toBe(true);
    });
    it('set for this day only, wins over the one for its name, even when it is none', () => {
        const travel = { school: { before: 60, after: 45 }, '#2026-11-12#ev1': { before: 0, after: 0 } };
        const today = flowInputs({ habits: [], tasks: [], done: {}, day: '2026-11-12', events: [school], travel });
        const tomorrow = flowInputs({ habits: [], tasks: [], done: {}, day: '2026-11-13', events: [school], travel });
        expect(today.some(i => i.id.endsWith(':to'))).toBe(false);
        expect(tomorrow.some(i => i.id.endsWith(':to'))).toBe(true);
    });
    it('the way back leaves when the event was ended early, and carries the heads-up on the way there', () => {
        const travel = { school: { before: 30, after: 20, warn: 10 } };
        const items = flowInputs({ habits: [], tasks: [], done: {}, day: '2026-11-12', events: [school], travel, ended: { 'event:ev1': 720 } });
        expect(items.find(i => i.id === 'event:ev1:back')!.start).toBe(720);
        expect(items.find(i => i.id === 'event:ev1:to')!.warn).toBe(10);
    });
});

describe('free time', () => {
    it('is the waking day less what is planned, overlaps counted once', () => {
        const { freeTime: free } = require('../dayFlow') as typeof import('../dayFlow');
        const flow = { timeline: [{ start: 480, end: 540 }, { start: 520, end: 600 }, { start: 1380, end: 1500 }] as never[] };
        // 8:00–23:30 awake (930 min); busy 8:00–10:00 (120) and 23:00–23:30 (30).
        expect(free(flow, day)).toMatchObject({ free: 780, awake: 930 });
    });
});

describe('a meal or event that finished early', () => {
    it('an exact-time habit ticked before its time stays at its time, whole', () => {
        const gym = { id: 'gym', kind: 'habit' as const, title: 'Gym', start: 840, minutes: 60, done: true, doneAt: 610, locked: true };
        expect(flowDay([gym, task('work', { minutes: 90 })], 610, day).timeline.find(row => row.id === 'gym')).toMatchObject({ start: 840, end: 900, state: 'done' });
    });
    it('is read from what was ended early', () => {
        const { flowInputs } = require('../dayFlow') as typeof import('../dayFlow');
        const items = flowInputs({ habits: [], tasks: [], done: {}, meals: [{ id: 'supper', name: 'Supper', start: 1110, minutes: 45 }], ended: { 'meal:supper': 1130 } });
        expect(items[0]).toMatchObject({ done: true, doneAt: 1130 });
    });
});

describe('meals around classes', () => {
    const lunch = { id: 'lunch', name: 'Lunch', start: 12 * 60, minutes: 30 };
    const startOf = (input: Parameters<typeof flowInputs>[0]) => flowInputs(input).find(item => item.id === 'meal:lunch')?.start;
    const base = { habits: [], tasks: [], done: {}, day: '2026-11-10', meals: [lunch] };

    it('keeps lunch at its time when no class covers it', () => {
        expect(mealAround(720, 30, [{ start: 600, end: 700 }])).toBe(720);
    });
    it('moves lunch to the nearest free time when a class covers it', () => {
        // Class 11:30–12:50: lunch right after it, at 12:50.
        expect(startOf({ ...base, events: [{ id: 'c', title: 'Class', start: 690, minutes: 80 }] })).toBe(770);
        // Class 12:00–14:00 with a free hour before it: lunch just before, at 11:30.
        expect(mealAround(720, 30, [{ start: 720, end: 840 }])).toBe(690);
    });
    it('counts the walk to and from class as busy too', () => {
        const travel = { class: { before: 20, after: 20 } };
        // Class 12:00–13:00, 20 min each way: 11:40–13:20 is taken; lunch at 11:10 (nearest).
        expect(startOf({ ...base, travel, events: [{ id: 'c', title: 'Class', start: 720, minutes: 60 }] })).toBe(670);
    });
    it('leaves lunch out for the day when classes fill every gap around it', () => {
        const events = [
            { id: 'a', title: 'A', start: 540, minutes: 170 }, // 9:00–11:50
            { id: 'b', title: 'B', start: 710, minutes: 30 }, // 11:50–12:20
            { id: 'c', title: 'C', start: 740, minutes: 200 }, // 12:20–15:40
        ];
        expect(startOf({ ...base, events })).toBeUndefined();
    });
});
