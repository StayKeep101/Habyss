# Timeline rules

How `lib/dayFlow.ts` (packages/core) lays out a day: a plain calendar. These rules, nothing else, decide
where anything goes. Tests: `lib/__tests__/dayFlow.test.ts` (and the Mac's copy).

## The rules

1. **Meals and events sit at their times.** A meal a class (or the walk to it) covers goes to the nearest free
   time around it, within two and a half hours, or is left out for the day when there is none (`mealAround`).
2. **Every habit and task with a time sits at that time**, for its whole length, ticked or not.
3. **What has no time waits in Anytime**, above the line, by name (tap to tick, long press to open).
4. **Nothing is moved for you.** Not by the clock, a tick, finishing early, a reschedule, a link to a meal or
   an event, or bedtime. Two things at the same time both stay where they were put.
5. **Moving by hand.** Hold a habit or task on the timeline and drag it: let go and it takes that time.
   The forms set a time and a length; no time means Anytime.

## How the line is drawn

- The line starts when you wake.
- Something with no length takes 90 minutes for a task, 30 for a habit.
- The clock never moves anything. It only marks what is **now** (its slot contains this minute) and what is
  **next** (the first open thing after now).
- Every day is drawn the same way, today included.

## Retired: Auto-reschedule (2026-12-02)

Until then the line could move things for you: tasks before habits by deadline, urgency and difficulty;
things packed one after another from waking; split around meals ("1 of 2"); laid out again after an early tick
or a reschedule; cut at bedtime or left under the line ("No room before bedtime"); held to a class or a meal
(links); and a dot with "Moved back · …" on what moved. It was removed because changes the app made on its own
made the day hard to follow. Old data keeps its fields (`flexible`, `anchor`): they no longer place anything,
and saving a habit or task clears its link.
