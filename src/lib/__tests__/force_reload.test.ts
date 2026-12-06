import { clearAppCaches, forceReload, refreshDocumentHttpCache } from '../force_reload';

describe('force_reload', () => {
    const globalAny = global as any;
    const originalCaches = globalAny.caches;
    const originalNavigator = globalAny.navigator;
    const originalFetch = globalAny.fetch;
    const originalWindow = globalAny.window;
    let consoleError: jest.SpyInstance;

    const setServiceWorker = (value: any) => {
        globalAny.navigator = { serviceWorker: value };
    };

    beforeEach(() => {
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleError.mockRestore();
        globalAny.navigator = originalNavigator;
        globalAny.caches = originalCaches;
        globalAny.fetch = originalFetch;
        globalAny.window = originalWindow;
    });

    test('unregisters every service worker and deletes every cache', async () => {
        const unregister = jest.fn().mockResolvedValue(true);
        setServiceWorker({ getRegistrations: jest.fn().mockResolvedValue([{ unregister }, { unregister }]) });
        const deleteCache = jest.fn().mockResolvedValue(true);
        globalAny.caches = { keys: jest.fn().mockResolvedValue(['a', 'b']), delete: deleteCache };

        await clearAppCaches();

        expect(unregister).toHaveBeenCalledTimes(2);
        expect(deleteCache.mock.calls.map(call => call[0])).toEqual(['a', 'b']);
    });

    test('keeps cleaning and resolves when one of the two fails', async () => {
        setServiceWorker({ getRegistrations: jest.fn().mockRejectedValue(new Error('unavailable')) });
        const deleteCache = jest.fn().mockResolvedValue(true);
        globalAny.caches = { keys: jest.fn().mockResolvedValue(['a']), delete: deleteCache };

        await clearAppCaches();

        expect(deleteCache).toHaveBeenCalledWith('a');
        expect(consoleError).toHaveBeenCalled();
    });

    test('does nothing when neither API exists', async () => {
        setServiceWorker(undefined);
        globalAny.caches = undefined;

        await clearAppCaches();

        expect(consoleError).not.toHaveBeenCalled();
    });

    test('revalidates the document HTTP cache with cache: reload', async () => {
        const fetchMock = jest.fn().mockResolvedValue({ ok: true });
        globalAny.fetch = fetchMock;
        globalAny.window = { location: { href: 'https://example.test/app/' } };

        await refreshDocumentHttpCache();

        expect(fetchMock).toHaveBeenCalledWith(
            'https://example.test/app/',
            expect.objectContaining({ cache: 'reload', credentials: 'same-origin' }),
        );
    });

    test('still reloads when HTTP cache revalidation fails', async () => {
        const reload = jest.fn();
        setServiceWorker({ getRegistrations: jest.fn().mockResolvedValue([]) });
        globalAny.caches = { keys: jest.fn().mockResolvedValue([]), delete: jest.fn() };
        globalAny.fetch = jest.fn().mockRejectedValue(new Error('offline'));
        globalAny.window = { location: { reload, href: 'https://example.test/app/' } };

        await forceReload();

        expect(reload).toHaveBeenCalledTimes(1);
    });
});
