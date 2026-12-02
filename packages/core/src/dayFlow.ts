import type { Habit } from './types';
import type { Subtask, Task } from './types';
import { habitMinutes, toMinutes } from './dayPlan';
import { travelOf, type Travel } from './eventTravel';

/**
 * The day as one line: a plain calendar (docs/timeline-rules.md).
 *
 *   1. Meals and calendar events sit at their times (a meal a class covers
 *      goes to the nearest free time around it, see mealAround).
 *   2. Every habit and task with a time sits at that time, for its whole
 *      length, ticked or not. Nothing is moved for you: not by the clock, a
 *      tick, a reschedule, a link to a meal or event, or bedtime.
 *   3. What has no time waits in Anytime, by name, off the line.
 *
 * Until 2026-12-02 the line could also move things for you (Auto-reschedule:
 * packing, splitting, laying out again after a tick, cutting at bedtime). It
 * was retired: changes the app made on its own were hard to follow.
 */

export interface FlowInput {
    id: string;
    kind: 'habit' | 'task' | 'meal' | 'event';
    title: string;
    /** When it is, in minutes from midnight; null: no time (it waits in Anytime). */
    start: number | null;
    minutes: number;
    done: boolean;
    icon?: string;
    color?: string;
    /** Repeats (a habit), for the little repeat mark. */
    repeats?: boolean;
    /** A meal or a calendar event: rule 1, it does not move. */
    fixed?: boolean;
    /** 1 urgent, 2 normal, 3 not urgent. */
    priority?: 1 | 2 | 3;
    /** 1 easy, 2 medium, 3 hard. */
    difficulty?: 1 | 2 | 3;
    /** A task's deadline for ordering: its "due by" day, else the day it is planned for. */
    due?: string;
    /** A task's "due by" day, shown on its row. */
    deadline?: string;
    /** When it was ticked, in minutes from midnight on the day shown. */
    doneAt?: number;
    /** The exact moment it was ticked (ms): orders ticks made in the same minute. */
    doneStamp?: number;
    /** Today, its time ran out unfinished (kept for older memory; the calendar no longer moves it). */
    lapsed?: boolean;
    /** Made today at this minute: a new thing is never placed before it (lib/dayFlow.ts layoutToday). */
    notBefore?: number;
    /** Unticked today after it was done: fitted in from now, like something new. */
    fresh?: boolean;
    /** A task's subtasks, shown under it on the timeline. */
    subtasks?: Subtask[];
    /** Rule 3: at its exact time, it stays there (with a lock). */
    locked?: boolean;
    /** Kept for older callers: links to a meal or event no longer place anything. */
    anchoredTo?: string;
    /** Rule 5: rescheduled at this minute, by a swipe. */
    rescheduledAt?: number;
    /** The trip to an event: a heads-up this many minutes before it is time to leave. */
    warn?: number;
    /** Kept for older callers; the line no longer uses these, except `kept` (today: where it was last shown) and `planned`. */
    flex?: boolean;
    auto?: boolean;
    moved?: boolean;
    urgency?: number;
    kept?: { start: number; end: number };
    planned?: { start: number; end: number };
}

export interface FlowItem extends FlowInput {
    /** Where it sits on the line, in minutes from midnight. */
    start: number;
    end: number;
    /** The same as start: nothing is shifted from a plan any more. */
    plannedStart: number;
    shift: number;
    state: 'done' | 'now' | 'next' | 'later';
    /** Rule 7: cut short to end at bedtime; the length it was meant to have, in minutes. */
    cutFrom?: number;
    /** Rule 4: one part of something split around a meal, an event or an exact-time thing. */
    part?: { index: number; of: number };
}

export interface DayFlow {
    timeline: FlowItem[];
    /** Habits and tasks with no time, not placed on the line, by name. */
    anytime: FlowInput[];
    /** Kept for older callers: always empty (nothing is cut or left out at bedtime any more). */
    unfit: FlowInput[];
    /** The habit or task on now, if any. */
    current: FlowItem | null;
}

export interface DayWindowMinutes {
    wake: number;
    sleep: number;
    /** Kept for older callers; the line does not use them. */
    peak?: { start: number; end: number } | null;
    active?: string | null;
}

/**
 * How long something with no length is given: a task is real work (90
 * minutes), a habit a regular slot (30). New tasks and habits start at these
 * too, so what is planned and what the line shows agree.
 */
export const DEFAULT_LENGTH = { task: 90, habit: 30 } as const;
/** The length the line gives an item: its own, or its kind's default (anything else: a habit's). */
export const lengthOf = (item: { kind: string; minutes: number }): number =>
    item.minutes > 0 ? item.minutes : item.kind === 'task' ? DEFAULT_LENGTH.task : DEFAULT_LENGTH.habit;
/** How long past its end something can run before the "still going?" alert. */
export const GRACE = 10;

/**
 * Lays the day out: a plain calendar. `now` is minutes from midnight on the day
 * shown, or null for another day; it only decides what is on now and next,
 * never where anything goes.
 *
 * Every habit and task with a time sits at that time for its whole length,
 * ticked or not; meals and events at theirs. Nothing is ever moved for you
 * (Auto-reschedule was retired 2026-12-02: the app moving things on its own
 * made the day hard to follow). What has no time waits in `anytime`, by name.
 */
export function flowDay(items: FlowInput[], now: number | null, _window: DayWindowMinutes = { wake: 7 * 60, sleep: 23 * 60 }): DayFlow {
    const at = (item: FlowInput): FlowItem => ({ ...item, start: item.start as number, end: (item.start as number) + Math.max(1, lengthOf(item)), plannedStart: item.start as number, shift: 0, state: 'later' });
    // Nothing moves, so nothing needs a lock to say it will not: only meals and events keep theirs (`fixed`).
    const held = items.filter(item => item.start !== null).map(at).map(row => (row.fixed ? row : { ...row, locked: false }));
    const anytime = items.filter(item => item.start === null).sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
    // Ticks in the same minute keep the order they were made in.
    const timeline = held.sort((a, b) => a.start - b.start || a.end - b.end || (a.doneStamp ?? 0) - (b.doneStamp ?? 0) || a.id.localeCompare(b.id));

    // The clock: what is on now and what is next. Nothing moves for it.
    let current: FlowItem | null = null;
    let nextGiven = false;
    for (let i = 0; i < timeline.length; i++) {
        const item = timeline[i];
        let state: FlowItem['state'] = 'later';
        if (item.done) state = 'done';
        else if (now !== null && item.fixed) state = now >= item.end ? 'done' : now >= item.start ? 'now' : 'later';
        else if (now !== null && now >= item.start && now < item.end && !current) state = 'now';
        else if (now !== null && !nextGiven && item.start >= now && item.id !== current?.id) { state = 'next'; nextGiven = true; }
        timeline[i] = { ...item, state };
        if (state === 'now' && !item.fixed && !current) current = timeline[i];
    }
    return { timeline, anytime, unfit: [], current };
}

/** Getting to or back from a calendar event (the travel either side of it, lib/eventTravel.ts). */
export const isTravel = (id: string): boolean => /^event:.+:(to|back)$/.test(id);

/** How far a meal may move to get out of a class's way, either side: two and a half hours. */
export const MEAL_REACH = 150;
/**
 * Where a meal goes when classes are on: its own time when nothing covers it,
 * else the nearest start (earlier or later, within MEAL_REACH) where the
 * whole meal fits between them; null when there is none. Pure.
 */
export function mealAround(start: number, minutes: number, busy: { start: number; end: number }[]): number | null {
    const clear = (at: number) => at >= 0 && at + minutes <= 24 * 60 && busy.every(block => at + minutes <= block.start || at >= block.end);
    if (clear(start)) return start;
    // The edges of what is busy are the only places a meal can start or end against.
    const candidates = busy.flatMap(block => [block.end, block.start - minutes])
        .filter(at => Math.abs(at - start) <= MEAL_REACH && clear(at))
        .sort((a, b) => Math.abs(a - start) - Math.abs(b - start) || a - b);
    return candidates[0] ?? null;
}

/** Today's habits, tasks, meals and calendar events as flow input. */
export function flowInputs(input: {
    habits: Habit[]; tasks: Task[]; done: Record<string, boolean>;
    /** The day shown (today when left out), to read when things were ticked on it. */
    day?: string;
    /** When each habit was ticked on that day (ISO), from its completion. */
    doneTimes?: Record<string, string>;
    meals?: { id: string; name: string; start: number; minutes: number }[];
    events?: { id: string; title: string; start: number; minutes: number; color?: string; icon?: string }[];
    /** Travel to and from events, by event name or for one event on the day (lib/eventTravel.ts). */
    travel?: Record<string, Travel>;
    today?: string;
    /** Rule 5: when each habit or task was rescheduled today, in minutes from midnight (lib/reschedule.ts). */
    rescheduled?: Record<string, number>;
    /** Kept for older callers; not used. */
    flexibleMeals?: boolean;
    /** Where each habit and task was last on the line today (lib/dayMemory.ts slots). */
    kept?: Record<string, { start: number; end: number }>;
    /** Where each ticked one was just before it was ticked: it stays there. */
    planned?: Record<string, { start: number; end: number }>;
    /** Had their turn today and ran out unfinished (lib/dayMemory.ts): at the back of the line. */
    lapsed?: Record<string, true>;
    /** Done when the line was last seen (lib/dayMemory.ts done): one open now was just unticked. */
    wasDone?: Record<string, true>;
    /** Missed ones brought back into free time (lib/dayMemory.ts bringBack): fitted in from now. */
    again?: Record<string, true>;
    /** Meals and events finished early today, by flow id, at their minute (lib/endedEarly.ts). */
    ended?: Record<string, number>;
}): FlowInput[] {
    // A tick's time, in minutes from midnight, when it was made on the day shown.
    const day = input.day ?? input.today;
    const minuteOn = (iso?: string) => {
        if (!iso || !day) return undefined;
        const at = new Date(iso);
        if (!Number.isFinite(at.getTime())) return undefined;
        const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
        return key === day ? at.getHours() * 60 + at.getMinutes() : undefined;
    };
    const stampOf = (iso?: string) => { const at = iso ? Date.parse(iso) : NaN; return Number.isFinite(at) ? at : undefined; };
    const level = (value: number | undefined): 1 | 2 | 3 => (value === 1 || value === 3 ? value : 2);
    // Finished early (lib/endedEarly.ts): done at that minute.
    const ended = (id: string) => (input.ended?.[id] !== undefined ? { done: true, doneAt: input.ended[id] } : { done: false });
    // Unticked after it was done: it is fresh again, laid out from now like anything new,
    // never put back in the place it had (that time has gone).
    const unticked = (id: string, done: boolean) => !done && (!!input.wasDone?.[id] || !!input.again?.[id]);
    const keptOf = (id: string, done: boolean) => (done || unticked(id, done) ? undefined : input.kept?.[id]);
    const items: FlowInput[] = [];
    for (const event of input.events ?? []) {
        items.push({ id: `event:${event.id}`, kind: 'event', title: event.title, start: event.start, minutes: event.minutes, icon: event.icon ?? 'calendar', color: event.color, fixed: true, ...ended(`event:${event.id}`) });
        // Getting there and back: fixed like the event, so nothing is planned in it.
        const travel = travelOf(input.travel, event, input.day);
        if (travel?.before && event.start > 0) items.push({ id: `event:${event.id}:to`, kind: 'event', title: `To ${event.title}`, start: Math.max(0, event.start - travel.before), minutes: Math.min(travel.before, event.start), icon: 'car', color: event.color, fixed: true, ...(travel.warn ? { warn: travel.warn } : null), ...ended(`event:${event.id}:to`) });
        // The way back leaves when the event really ended: early, if it was ended early.
        const out = input.ended?.[`event:${event.id}`] ?? event.start + event.minutes;
        if (travel?.after) items.push({ id: `event:${event.id}:back`, kind: 'event', title: `Back from ${event.title}`, start: Math.min(out, event.start + event.minutes), minutes: travel.after, icon: 'car', color: event.color, fixed: true, ...ended(`event:${event.id}:back`) });
    }
    // Meals go around classes: one a class (or the walk to it) covers moves to the nearest free
    // time, and is left out for the day when there is none, instead of sitting on top of it.
    const busy = items.map(item => ({ start: item.start ?? 0, end: (item.start ?? 0) + item.minutes }));
    const meals: FlowInput[] = [];
    for (const meal of input.meals ?? []) {
        const finished = ended(`meal:${meal.id}`);
        const start = finished.done ? meal.start : mealAround(meal.start, meal.minutes, busy);
        if (start === null) continue;
        meals.push({ id: `meal:${meal.id}`, kind: 'meal' as const, title: meal.name, start, minutes: meal.minutes, icon: 'restaurant', fixed: true, ...finished });
    }
    items.unshift(...meals);
    for (const habit of input.habits) {
        // At its own time, always: nothing moves it, and a link to a class or meal no longer places it (Auto-reschedule retired).
        items.push({
            id: habit.id, kind: 'habit', title: habit.name,
            start: toMinutes(habit.startTime),
            rescheduledAt: input.rescheduled?.[habit.id],
            minutes: habitMinutes(habit), done: !!input.done[habit.id], icon: habit.icon, color: habit.color, repeats: true,
            priority: level(habit.priority), difficulty: habit.difficulty,
            doneAt: input.done[habit.id] ? minuteOn(input.doneTimes?.[habit.id]) : undefined,
            doneStamp: input.done[habit.id] ? stampOf(input.doneTimes?.[habit.id]) : undefined,
            planned: input.done[habit.id] ? (input.planned?.[habit.id] ?? input.kept?.[habit.id]) : undefined,
            kept: keptOf(habit.id, !!input.done[habit.id]), fresh: unticked(habit.id, !!input.done[habit.id]) || undefined,
            lapsed: !input.done[habit.id] && !unticked(habit.id, false) && !!input.lapsed?.[habit.id],
            notBefore: minuteOn(habit.createdAt),
        });
    }
    for (const task of input.tasks) {
        if (task.status === 'cancelled') continue;
        const minutes = task.measure === 'time' && task.target ? task.target : Number(task.estimatedMinutes) || 0;
        // Like a habit: at its own time, always.
        items.push({ id: task.id, kind: 'task', title: task.title, start: toMinutes(task.dueTime), minutes, done: task.status === 'done',
            rescheduledAt: input.rescheduled?.[task.id],
            priority: level(task.priority), difficulty: task.difficulty, due: task.deadline ?? task.dueDate, deadline: task.deadline,
            doneAt: task.status === 'done' ? minuteOn(task.completedAt) : undefined, subtasks: task.subtasks,
            doneStamp: task.status === 'done' ? stampOf(task.completedAt) : undefined,
            planned: task.status === 'done' ? (input.planned?.[task.id] ?? input.kept?.[task.id]) : undefined,
            kept: keptOf(task.id, task.status === 'done'), fresh: unticked(task.id, task.status === 'done') || undefined,
            lapsed: task.status !== 'done' && !unticked(task.id, false) && !!input.lapsed?.[task.id],
            notBefore: minuteOn(task.createdAt) });
    }
    return items;
}

/** "Due today", "Due tomorrow", "Due Fri 24", seen from `day`; "Overdue" once it has passed. */
export function dueLabel(deadline: string, day: string): string {
    const days = Math.round((Date.parse(`${deadline}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 86400000);
    if (days < 0) return 'Overdue';
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    const date = new Date(`${deadline}T12:00:00`);
    return `Due ${date.toLocaleDateString('en-US', { weekday: 'short' })} ${date.getDate()}`;
}

/** "8:30 AM", in the phone's own clock style. */
export function clockLabel(minutes: number): string {
    const date = new Date(2000, 0, 1, Math.floor(minutes / 60) % 24, minutes % 60);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "8:00–8:30 AM", in the phone's own clock style. */
/** "5:25 PM–7:25 PM (2 hr)"; one ticked before its time took none, so just "7:30 PM–7:30 PM". */
export function whenLabel(item: { start: number; end: number; state: string }): string {
    if (item.state === 'done' && item.end === item.start) return rangeLabel(item.start, item.end);
    return `${rangeLabel(item.start, item.end)} (${lengthLabel(item.end - item.start)})`;
}

export function rangeLabel(start: number, end: number): string {
    return `${clockLabel(start)}–${clockLabel(end)}`;
}

/** "30 min", "1 hr", "1 hr 30 min". */
/**
 * How much of the waking day is free: what no habit, task, meal or event
 * (or the travel to one) takes, between waking and bedtime, overlaps counted once.
 */
export function freeTime(flow: Pick<DayFlow, 'timeline'>, window: DayWindowMinutes): { free: number; awake: number; share: number } {
    const bed = window.sleep > window.wake ? window.sleep : window.sleep + 24 * 60;
    const awake = Math.max(1, bed - window.wake);
    const spans = flow.timeline
        .map(item => ({ start: Math.max(window.wake, item.start), end: Math.min(bed, item.end) }))
        .filter(span => span.end > span.start)
        .sort((a, b) => a.start - b.start);
    let busy = 0;
    let reach = window.wake;
    for (const span of spans) {
        const from = Math.max(reach, span.start);
        if (span.end > from) busy += span.end - from;
        reach = Math.max(reach, span.end);
    }
    const free = Math.max(0, awake - busy);
    return { free, awake, share: free / awake };
}

export function lengthLabel(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (!hours) return `${rest} min`;
    return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

/**
 * What comes after the thing just finished: the next open item on the
 * timeline, else the first open one with no time. `finishedId` is left out
 * even if the record has not caught up with it yet.
 */
export function upNext(flow: DayFlow, finishedId: string): FlowInput | null {
    const open = (item: FlowInput) => !item.done && !item.fixed && item.id !== finishedId;
    return flow.timeline.find(open) ?? flow.anytime.find(open) ?? null;
}
