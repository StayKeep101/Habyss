import React from 'react';
import { act, render } from '@testing-library/react-native';
import { nextDayFor, type Task } from '@/lib/tasks';

/**
 * What each card offers on either side of its swipe. The gesture cannot run here (see SwipeRow.test.tsx), so SwipeRow
 * is replaced by one that keeps what it was given.
 */
const given: { left?: any; right?: any[] }[] = [];
jest.mock('@/components/ui/SwipeRow', () => ({
    SwipeRow: ({ left, right, children }: any) => { given.push({ left, right }); return children; },
}));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/context/AccentContext', () => ({ useAccent: () => ({ accent: '#6B8AF5', primary: '#6B8AF5' }), useAccentGradient: () => ({ primary: '#6B8AF5', foreground: '#6B8AF5', buttonColors: ['#6B8AF5', '#6B8AF5'] }) }));
jest.mock('@/context/AppSettingsContext', () => ({ useAutoReschedule: () => true }));
jest.mock('@/hooks/useHaptics', () => ({ useHaptics: () => new Proxy({}, { get: () => jest.fn() }) }));

const lefts = () => { const left = given[given.length - 1]?.left; return left ? (Array.isArray(left) ? left : [left]) : []; };
const rights = () => given[given.length - 1]?.right ?? [];
const labels = (actions: any[]) => actions.map(action => action.label);

const task = (patch: Partial<Task> = {}): Task => ({ id: 't1', title: 'Call the bank', priority: 2, status: 'open', dueDate: '2026-12-01', ...patch } as Task);

describe('a task card, pulled either way', () => {
    const { TaskItem } = require('@/components/Roadmap/TaskItem') as typeof import('@/components/Roadmap/TaskItem');
    const base = { today: '2026-12-01', onToggle: jest.fn(), onPress: jest.fn(), onEdit: jest.fn(), onDelete: jest.fn(), onTomorrow: jest.fn() };
    beforeEach(() => { given.length = 0; jest.clearAllMocks(); });

    it('right finishes an open task, with the same tick as its box', () => {
        jest.useFakeTimers();
        try {
            render(<TaskItem {...base} task={task()} />);
            expect(labels(lefts())).toEqual(['Done']);
            // The box ticks at once and saves a frame later (hooks/useInstantToggle).
            act(() => { lefts()[0].onPress(); jest.runOnlyPendingTimers(); jest.runOnlyPendingTimers(); });
            expect(base.onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
        } finally { jest.useRealTimers(); }
    });

    it('left moves it to tomorrow first, then edit and delete', () => {
        render(<TaskItem {...base} task={task()} />);
        expect(labels(rights())).toEqual(['Tomorrow', 'Edit', 'Delete']);
        rights()[0].onPress();
        expect(base.onTomorrow).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
    });

    it('a task planned for a later day moves to the day after it, and says so', () => {
        render(<TaskItem {...base} task={task({ dueDate: '2026-12-05' })} />);
        expect(labels(rights())[0]).toBe('Next day');
    });

    it('a done task: right undoes it, and nothing is moved to tomorrow', () => {
        render(<TaskItem {...base} task={task({ status: 'done' })} />);
        expect(labels(lefts())).toEqual(['Undo']);
        expect(labels(rights())).toEqual(['Edit', 'Delete']);
    });

    it('the reschedule list keeps its own swipes', () => {
        render(<TaskItem {...base} task={task()} actions="reschedule" onMove={jest.fn()} />);
        expect(labels(lefts())).toEqual(['Sooner']);
        expect(labels(rights())).toEqual(['Later', 'Next week']);
    });
});

describe('where "not today" sends a task', () => {
    it('to tomorrow from today, an overdue day or no day', () => {
        expect(nextDayFor({ dueDate: '2026-12-01' }, '2026-12-01')).toBe('2026-12-02');
        expect(nextDayFor({ dueDate: '2026-11-20' }, '2026-12-01')).toBe('2026-12-02');
        expect(nextDayFor({}, '2026-12-01')).toBe('2026-12-02');
    });

    it('to the day after its own when it is already later, across a month and a year', () => {
        expect(nextDayFor({ dueDate: '2026-12-31' }, '2026-12-01')).toBe('2027-01-01');
        expect(nextDayFor({ dueDate: '2026-11-30' }, '2026-11-29')).toBe('2026-12-01');
    });
});

describe('a habit card, pulled right', () => {
    const { SwipeableHabitItem } = require('@/components/Home/SwipeableHabitItem') as typeof import('@/components/Home/SwipeableHabitItem');
    const habit = { id: 'h1', name: 'Read', icon: 'book', color: '#6B8AF5', category: 'mind', taskDays: [], startDate: '2026-11-01' } as any;
    const base = { habit, size: 'standard' as const, onPress: jest.fn(), onToggle: jest.fn(), onEdit: jest.fn(), onDelete: jest.fn(), onSkip: jest.fn(), onStop: jest.fn() };
    beforeEach(() => { given.length = 0; jest.clearAllMocks(); });

    it('skips today, nearest the card, or stops the habit', () => {
        render(<SwipeableHabitItem {...base} />);
        expect(labels(lefts())).toEqual(['Skip', 'Stop']);
        lefts()[0].onPress();
        lefts()[1].onPress();
        expect(base.onSkip).toHaveBeenCalledWith(habit);
        expect(base.onStop).toHaveBeenCalledWith(habit);
    });

    it('a skipped day offers its undo, and stop stays', () => {
        render(<SwipeableHabitItem {...base} skipped />);
        expect(labels(lefts())).toEqual(['Undo', 'Stop']);
    });

    it('left still edits and deletes', () => {
        render(<SwipeableHabitItem {...base} />);
        expect(labels(rights())).toEqual(['Edit', 'Delete']);
    });
});
