/** @jest-environment jsdom */

import { localStorageWrapper } from '../memento';

describe('release notes storage', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('keeps the seen entry of each scope apart', () => {
        expect(localStorageWrapper.saveSeenReleaseNote('/app/preview/', '2026-12-26.1')).toBe(true);

        expect(localStorageWrapper.loadSeenReleaseNote('/app/preview/')).toBe('2026-12-26.1');
        expect(localStorageWrapper.loadSeenReleaseNote('/app/')).toBeUndefined();
    });

    test.each(['data@1', 'user-settings@1', 'view-settings@1'])('%s marks an existing user', (key) => {
        expect(localStorageWrapper.hasStoredData()).toBe(false);
        localStorage.setItem(key, '{}');
        expect(localStorageWrapper.hasStoredData()).toBe(true);
    });

    test('the seen entry itself does not mark an existing user', () => {
        localStorageWrapper.saveSeenReleaseNote('/app/', '2026-12-26.1');
        expect(localStorageWrapper.hasStoredData()).toBe(false);
    });

    test('does not throw while storage is blocked', () => {
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });

        expect(localStorageWrapper.saveSeenReleaseNote('/app/', '2026-12-26.1')).toBe(false);
        expect(localStorageWrapper.loadSeenReleaseNote('/app/')).toBeUndefined();
        expect(localStorageWrapper.hasStoredData()).toBe(false);
    });
});
