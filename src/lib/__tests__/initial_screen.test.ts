import { startupScreenSettingFrom } from '../initial_screen';
import { encodeSync } from '../fumen/fumen';
import { Field } from '../fumen/field';

const blankFumen = (colorize: boolean) => `v115@${encodeSync([{
    index: 0,
    field: { obj: new Field({}) },
    comment: { text: '' },
    flags: { colorize, lock: true, mirror: false, rise: false, quiz: false },
}])}`;

describe('startupScreenSettingFrom', () => {
    const startup = (data: { settings?: any, urlFumen?: string, storedFumen?: string | null }) => (
        startupScreenSettingFrom({ settings: {}, urlFumen: undefined, storedFumen: undefined, ...data })
    );

    test('opens Edit instead of an empty Reader when there is no fumen', () => {
        expect(startup({})).toBe('editor');
        expect(startup({ storedFumen: null, settings: { initialScreen: 'reader' } })).toBe('editor');
    });

    test('does not count an autosaved blank fumen in either palette', () => {
        expect(startup({ storedFumen: blankFumen(true) })).toBe('editor');
        expect(startup({ storedFumen: blankFumen(false) })).toBe('editor');
    });

    test('keeps Reader when the URL or the storage has a fumen', () => {
        expect(startup({ urlFumen: 'v115@vhAAgH' })).toBe('reader');
        expect(startup({ storedFumen: 'v115@vhBAgHAAA' })).toBe('reader');
    });

    test('follows the other settings as they are', () => {
        expect(startup({ settings: { initialScreen: 'list' } })).toBe('list');
        expect(startup({ settings: { initialScreen: 'tree' } })).toBe('tree');
        expect(startup({ settings: { skipReaderMode: true }, urlFumen: 'v115@vhAAgH' })).toBe('editor');
    });
});
