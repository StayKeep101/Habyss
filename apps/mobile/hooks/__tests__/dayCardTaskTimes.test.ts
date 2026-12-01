import { finishedBy } from '../useDayCardPublisher';

jest.mock('@/lib/habitsSQLite', () => ({}));
jest.mock('@/lib/feedService', () => ({}));
jest.mock('@/lib/friendsService', () => ({}));

/** Audit #2: a task finished in the evening is on that day (local time), not on the next UTC day. */
describe('a finished task’s day on the day card', () => {
    it('is its local day, also in the evening', () => {
        const evening = new Date(2026, 10, 29, 21, 0).toISOString();
        expect(finishedBy(evening, '2026-11-29')).toBe(true);
        expect(finishedBy(evening, '2026-11-28')).toBe(false);
    });
    it('keeps earlier days (on or before the card’s day)', () => {
        expect(finishedBy(new Date(2026, 10, 20, 10, 0).toISOString(), '2026-11-29')).toBe(true);
    });
});
