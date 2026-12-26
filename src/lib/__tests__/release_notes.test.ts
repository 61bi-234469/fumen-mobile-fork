import { getReleaseNotesScope, resolveReleaseNotesStatus, toReleaseNoteId } from '../release_notes';

const latest = { date: '2026-12-26', revision: 2 };

describe('toReleaseNoteId', () => {
    test('joins the date and the revision', () => {
        expect(toReleaseNoteId(latest)).toBe('2026-12-26.2');
    });
});

describe('resolveReleaseNotesStatus', () => {
    test.each([
        ['the same entry', '2026-12-26.2', 'read'],
        ['an older date', '2026-12-25.9', 'unread'],
        ['an older revision of the same day', '2026-12-26.1', 'unread'],
        ['a newer date, after going back to an older build', '2027-01-01.1', 'read'],
        ['a newer revision, compared as a number', '2026-12-26.10', 'read'],
    ])('%s', (_, seenId, expected) => {
        [true, false].forEach((hasStoredData) => {
            expect(resolveReleaseNotesStatus({ latest, seenId, hasStoredData })).toBe(expected);
        });
    });

    test('compares two-digit revisions as numbers', () => {
        expect(resolveReleaseNotesStatus({
            latest: { date: '2026-12-26', revision: 10 }, seenId: '2026-12-26.2', hasStoredData: true,
        })).toBe('unread');
    });

    test.each([undefined, '', 'broken', '2026-12-26', '2026-12-26.x'])(
        'without a usable record (%p) only users with stored data are told', (seenId) => {
            expect(resolveReleaseNotesStatus({ latest, seenId, hasStoredData: true })).toBe('unread');
            expect(resolveReleaseNotesStatus({ latest, seenId, hasStoredData: false })).toBe('firstVisit');
        },
    );
});

describe('getReleaseNotesScope', () => {
    test('tells production and the preview apart, whatever page or parameters are open', () => {
        const origin = 'https://example.test/fumen-mobile-fork/';
        expect(getReleaseNotesScope(`${origin}?d=v115@vhAAgH#/edit`)).toBe('/fumen-mobile-fork/');
        expect(getReleaseNotesScope(`${origin}index.html`)).toBe('/fumen-mobile-fork/');
        expect(getReleaseNotesScope(`${origin}preview/#/edit?lng=ja`)).toBe('/fumen-mobile-fork/preview/');
    });
});
