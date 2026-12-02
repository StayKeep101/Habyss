// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Today, TodayItem } from '../today/today';
import { makeAxis } from './axis';
import { PlannedTimeline } from './PlannedTimeline';

const item = (id: string, over: Partial<TodayItem> = {}): TodayItem => ({ id, kind: 'habit', title: id, done: false, skipped: false, start: 540, end: 570, state: 'later', locked: false, ...over });
const day = (items: TodayItem[]): Today => ({ day: '2026-11-26', items, anytime: [], current: null, next: null, done: 0, total: 0, tasksDone: 0, tasksTotal: 0, listedDone: 0, listedTotal: 0, streak: 0, signedIn: true, window: { wake: 480, sleep: 1410 } });
const axis = makeAxis(480, 1410);
afterEach(cleanup);

describe('PlannedTimeline', () => {
  it('makes an item as tall as it is long, on the shared axis', () => {
    render(<PlannedTimeline day={day([item('Study', { kind: 'task', start: 600, end: 690 })])} axis={axis} now={null} amountFor={() => null} onToggle={() => {}} />);
    const row = screen.getByRole('listitem', { name: /Study/ });
    expect(row.style.height).toBe('144px');
    expect(row.style.top).toBe(`${axis.y(600)}px`);
  });

  it('puts what has no time above the line, in Anytime, ticked from its box; none of it at a minute read off the line', () => {
    const onToggle = vi.fn();
    const someday = item('Stretch', { start: 0, end: 30, anytime: true });
    render(<PlannedTimeline day={{ ...day([item('Study', { start: 600, end: 690 })]), anytime: [someday] }} axis={axis} now={null} amountFor={() => null} onToggle={onToggle} />);
    expect(screen.getByRole('region', { name: 'Anytime' }).textContent).toContain('Stretch');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark Stretch done' }));
    expect(onToggle).toHaveBeenCalledWith(someday, true, 1);
    cleanup();
    render(<PlannedTimeline day={{ ...day([item('Study', { start: 600, end: 690 })]), anytime: [someday] }} axis={axis} now={null} at={620} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.queryByRole('region', { name: 'Anytime' })).toBeNull();
  });

  it('shows Urgent and Hard as the phone does', () => {
    render(<PlannedTimeline day={day([item('Send 50 Applications', { kind: 'task', priority: 1, difficulty: 3 })])} axis={axis} now={null} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.getByText('Urgent')).toBeTruthy();
    expect(screen.getByText('Hard')).toBeTruthy();
  });

  it('asks how much for an amount habit, and saves it', () => {
    const onToggle = vi.fn();
    render(<PlannedTimeline day={day([item('Read')])} axis={axis} now={null} amountFor={i => (i.id === 'Read' ? { unit: 'pages', target: 30 } : null)} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark Read done' }));
    const field = screen.getByRole('spinbutton', { name: 'Pages of Read' });
    fireEvent.change(field, { target: { value: '12' } });
    fireEvent.submit(field.closest('form')!);
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 'Read' }), true, 12);
  });

  it('ticks a yes/no item at once, and has no check for meals and events', () => {
    const onToggle = vi.fn();
    render(<PlannedTimeline day={day([item('Run'), item('meal:lunch', { kind: 'meal', title: 'Lunch', fixed: true, start: 720, end: 750 })])} axis={axis} now={null} amountFor={() => null} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark Run done' }));
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 'Run' }), true, 1);
    expect(screen.queryByRole('button', { name: 'Mark Lunch done' })).toBeNull();
  });

  it('strikes a done item through, and offers to undo it', () => {
    render(<PlannedTimeline day={day([item('Ship', { kind: 'task', done: true, state: 'done' })])} axis={axis} now={null} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.getByText('Ship').style.textDecoration).toBe('line-through');
    expect(screen.getByRole('button', { name: 'Mark Ship not done' })).toBeTruthy();
  });

  it('shows the live clock on the item that is on now', () => {
    const now = new Date('2026-11-26T09:05:09').getTime();
    render(<PlannedTimeline day={day([item('Shower', { state: 'now' })])} axis={axis} now={now} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.getByText('09:05:09')).toBeTruthy();
    expect(screen.getByText('Now')).toBeTruthy();
  });

  it('names free time between items, and marks waking and bedtime', () => {
    render(<PlannedTimeline day={day([item('Run', { start: 540, end: 570 }), item('Read', { start: 630, end: 660 })])} axis={axis} now={null} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.getByText('Free · 1 h')).toBeTruthy();
    expect(screen.getByRole('listitem', { name: /Wake up/ })).toBeTruthy();
    expect(screen.getByRole('listitem', { name: /Bedtime/ })).toBeTruthy();
  });

  it('fills a pill as its time goes, and the line to the next as the free time goes', () => {
    const now = new Date('2026-11-26T09:15:00').getTime();
    const { container } = render(<PlannedTimeline day={day([item('Run', { start: 540, end: 570, state: 'now' }), item('Read', { start: 600, end: 630 })])} axis={axis} now={now} amountFor={() => null} onToggle={() => {}} />);
    expect((container.querySelector('.mp-fill') as HTMLElement).style.height).toBe('50%');
    expect((container.querySelector('.mp-link-line i') as HTMLElement).style.height).toBe('0%');
  });

  it('pointing along the day line shows only what is set then, or says nothing is', () => {
    const { rerender } = render(<PlannedTimeline day={day([item('Run', { start: 540, end: 570 }), item('Read', { start: 630, end: 660 })])} axis={axis} now={null} at={550} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.queryByRole('listitem', { name: 'Read' })).toBeNull();
    expect(screen.getByRole('listitem', { name: 'Run' })).toBeTruthy();
    rerender(<PlannedTimeline day={day([item('Run', { start: 540, end: 570 })])} axis={axis} now={null} at={600} amountFor={() => null} onToggle={() => {}} />);
    expect(screen.getByText('Nothing on at this time.')).toBeTruthy();
  });
});
