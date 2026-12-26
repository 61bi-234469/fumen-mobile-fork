import { MAX_RELEASE_NOTES, releaseNotes } from '../release_notes';

const KIND_ORDER = ['added', 'improved', 'fixed'];

describe('release notes', () => {
    test('has at least one entry and stays within the limit', () => {
        expect(releaseNotes.length).toBeGreaterThan(0);
        expect(releaseNotes.length).toBeLessThanOrEqual(MAX_RELEASE_NOTES);
    });

    test('lists real dates from the newest without repeating one', () => {
        const dates = releaseNotes.map(note => note.date);
        dates.forEach((date) => {
            expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
        });
        expect(dates).toEqual(Array.from(new Set(dates)).sort().reverse());
    });

    test.each(releaseNotes.map(note => [note.date, note] as const))('%s is complete', (_, note) => {
        expect(Number.isInteger(note.revision)).toBe(true);
        expect(note.revision).toBeGreaterThanOrEqual(1);
        expect(note.items.length).toBeGreaterThan(0);
        note.items.forEach((item) => {
            expect(item.ja.trim()).not.toBe('');
            expect(item.en.trim()).not.toBe('');
            // 日英を取り違えていないこと
            expect(item.ja).toMatch(/[ぁ-んァ-ヶ一-龠]/);
            expect(item.en).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
        });
    });

    test.each(releaseNotes.map(note => [note.date, note] as const))('%s groups its items by kind', (_, note) => {
        const order = note.items.map(item => KIND_ORDER.indexOf(item.kind));
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });
});
