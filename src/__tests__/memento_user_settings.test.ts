/** @jest-environment jsdom */

import { localStorageWrapper } from '../memento';
import { DEFAULT_SPAWN_ROTATION } from '../lib/spawn_rotation';

describe('user settings initial screen migration', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('migrates the legacy skipReaderMode true to editor', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ skipReaderMode: true }));

        expect(localStorageWrapper.loadUserSettings().initialScreen).toBe('editor');
    });

    test('falls back to reader when skipReaderMode is false', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ skipReaderMode: false }));

        expect(localStorageWrapper.loadUserSettings().initialScreen).toBe('reader');
    });

    test('prefers a valid initialScreen over the legacy key', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ initialScreen: 'tree', skipReaderMode: true }));

        expect(localStorageWrapper.loadUserSettings().initialScreen).toBe('tree');
    });

    test('rejects an invalid initialScreen and applies the legacy fallback', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ initialScreen: 'invalid', skipReaderMode: true }));

        expect(localStorageWrapper.loadUserSettings().initialScreen).toBe('editor');
    });
});

describe('user settings FLAGS visibility', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads a boolean flagsHidden value', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ flagsHidden: false }));

        expect(localStorageWrapper.loadUserSettings().flagsHidden).toBe(false);
    });

    test('rejects a missing or invalid flagsHidden value', () => {
        expect(localStorageWrapper.loadUserSettings().flagsHidden).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ flagsHidden: 'false' }));
        expect(localStorageWrapper.loadUserSettings().flagsHidden).toBeUndefined();
    });
});

describe('user settings board info', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test.each<'boardInfoVisible' | 'boardPcRateVisible' | 'boardCoverRateVisible' | 'boardCongruentRateVisible'>([
        'boardInfoVisible', 'boardPcRateVisible', 'boardCoverRateVisible', 'boardCongruentRateVisible',
    ])('loads a boolean and rejects anything else: %s', (name) => {
        expect(localStorageWrapper.loadUserSettings()[name]).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ [name]: true }));
        expect(localStorageWrapper.loadUserSettings()[name]).toBe(true);

        localStorage.setItem('user-settings@1', JSON.stringify({ [name]: 'true' }));
        expect(localStorageWrapper.loadUserSettings()[name]).toBeUndefined();
    });
});

describe('user settings board rate conditions', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test.each<[string, any, any]>([
        ['nothing', undefined, undefined],
        ['another type', 'solve', undefined],
        ['the conditions, in order and each once', { pc: ['b2b', 'none', 'none'], cover: [], congruent: ['tsd'] }, {
            pc: ['none', 'b2b'], cover: [], congruent: ['tsd'],
        }],
        ['unknown conditions and missing kinds', { pc: ['tsd', 'x', 1] }, {
            pc: ['tsd'], cover: ['solve'], congruent: ['solve'],
        }],
        ['the conditions COVER and Congruent used to share', { pc: ['solve'], cover: ['tsd', 'b2b'] }, {
            pc: ['solve'], cover: ['tsd', 'b2b'], congruent: ['tsd', 'b2b'],
        }],
    ])('loads %s', (_, stored, expected) => {
        localStorage.setItem('user-settings@1', JSON.stringify({ boardRateConditions: stored }));
        expect(localStorageWrapper.loadUserSettings().boardRateConditions).toEqual(expected);
    });
});

describe('user settings with the former source of the COVER rate', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    // Visibility of the COVER line, then of the Congruent line
    test.each<[any, (boolean | undefined)[]]>([
        [{ boardCoverRateVisible: true, boardCoverRateSource: 'congruent' }, [false, true]],
        [{ boardCoverRateVisible: false, boardCoverRateSource: 'congruent' }, [false, false]],
        [{ boardCoverRateVisible: true, boardCoverRateSource: 'colored' }, [true, undefined]],
        // Once saved with a line of its own, the source counts no more
        [
            { boardCoverRateVisible: true, boardCongruentRateVisible: false, boardCoverRateSource: 'congruent' },
            [true, false],
        ],
    ])('loads %j as %j', (stored, expected) => {
        localStorage.setItem('user-settings@1', JSON.stringify(stored));
        const settings = localStorageWrapper.loadUserSettings();
        expect([settings.boardCoverRateVisible, settings.boardCongruentRateVisible]).toEqual(expected);
        expect(settings).not.toHaveProperty('boardCoverRateSource');
    });
});

describe('user settings PAINT palette design', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads a boolean paintPaletteMinoDesign value', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ paintPaletteMinoDesign: true }));

        expect(localStorageWrapper.loadUserSettings().paintPaletteMinoDesign).toBe(true);
    });

    test('rejects a missing or invalid paintPaletteMinoDesign value', () => {
        expect(localStorageWrapper.loadUserSettings().paintPaletteMinoDesign).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ paintPaletteMinoDesign: 'true' }));
        expect(localStorageWrapper.loadUserSettings().paintPaletteMinoDesign).toBeUndefined();
    });

    test('loads a boolean keepGrayOnPaintDrag value and rejects invalid ones', () => {
        expect(localStorageWrapper.loadUserSettings().keepGrayOnPaintDrag).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ keepGrayOnPaintDrag: true }));
        expect(localStorageWrapper.loadUserSettings().keepGrayOnPaintDrag).toBe(true);

        localStorage.setItem('user-settings@1', JSON.stringify({ keepGrayOnPaintDrag: 'true' }));
        expect(localStorageWrapper.loadUserSettings().keepGrayOnPaintDrag).toBeUndefined();
    });
});

describe('user settings UTILS menu pinning', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads a boolean utilsMenuPinned value', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ utilsMenuPinned: true }));

        expect(localStorageWrapper.loadUserSettings().utilsMenuPinned).toBe(true);
    });

    test('keeps older settings undefined so the default (not pinned) applies', () => {
        expect(localStorageWrapper.loadUserSettings().utilsMenuPinned).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ utilsMenuPinned: 'true' }));
        expect(localStorageWrapper.loadUserSettings().utilsMenuPinned).toBeUndefined();
    });
});

describe('user settings soft-drop priority', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads a boolean soft-drop priority value', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ pieceShortcutSoftDropPriority: true }));

        expect(localStorageWrapper.loadUserSettings().pieceShortcutSoftDropPriority).toBe(true);
    });

    test('keeps the default path undefined for older settings', () => {
        expect(localStorageWrapper.loadUserSettings().pieceShortcutSoftDropPriority).toBeUndefined();
    });
});

describe('user settings page rotation', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads the stored page rotation limit', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ pageRotationLimit: 30 }));

        expect(localStorageWrapper.loadUserSettings().pageRotationLimit).toBe(30);
    });

    test('keeps older settings undefined so the default (no limit) applies', () => {
        expect(localStorageWrapper.loadUserSettings().pageRotationLimit).toBeUndefined();

        localStorage.setItem('user-settings@1', JSON.stringify({ pageRotationLimit: '30' }));
        expect(localStorageWrapper.loadUserSettings().pageRotationLimit).toBeUndefined();
    });
});

describe('user settings spawn rotation', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('loads off and hold', () => {
        localStorage.setItem('user-settings@1', JSON.stringify({ pieceSpawnRotation: 'hold' }));
        expect(localStorageWrapper.loadUserSettings().pieceSpawnRotation).toBe('hold');

        localStorage.setItem('user-settings@1', JSON.stringify({ pieceSpawnRotation: 'off' }));
        expect(localStorageWrapper.loadUserSettings().pieceSpawnRotation).toBe('off');
    });

    test('rejects unknown values so the default off is kept', () => {
        for (const value of ['tap', 'HOLD', true, 1, null]) {
            localStorage.setItem('user-settings@1', JSON.stringify({ pieceSpawnRotation: value }));
            expect(localStorageWrapper.loadUserSettings().pieceSpawnRotation).toBeUndefined();
        }
    });

    test('is undefined for older settings and defaults to off', () => {
        expect(localStorageWrapper.loadUserSettings().pieceSpawnRotation).toBeUndefined();
        expect(DEFAULT_SPAWN_ROTATION).toBe('off');
    });
});

describe('user settings storage failures', () => {
    beforeEach(() => {
        localStorage.clear();
        jest.restoreAllMocks();
    });

    test('returns defaults for corrupted JSON instead of throwing', () => {
        localStorage.setItem('user-settings@1', '{"ghostVisible":tr');

        expect(localStorageWrapper.loadUserSettings()).toEqual({});
    });

    test('returns defaults when stored JSON is not an object', () => {
        localStorage.setItem('user-settings@1', 'null');
        localStorage.setItem('view-settings@1', '42');

        expect(localStorageWrapper.loadUserSettings()).toEqual({});
        expect(localStorageWrapper.loadViewSettings()).toEqual({});
    });

    test('does not throw when storage access is blocked', () => {
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new DOMException('blocked', 'SecurityError');
        });
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota', 'QuotaExceededError');
        });
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);

        expect(localStorageWrapper.loadUserSettings()).toEqual({});
        expect(localStorageWrapper.loadFumen()).toBeUndefined();
        expect(() => localStorageWrapper.saveFumen('v115@vhAAgH')).not.toThrow();
    });
});
