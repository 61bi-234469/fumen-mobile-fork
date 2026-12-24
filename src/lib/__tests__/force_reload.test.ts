import { updateServiceWorker } from '../service_worker';
import { markAppReloading, markAppUpdating, saveScreenSnapshot } from '../update_screen';
import { clearAppCaches, forceReload, isForceReloading, refreshDocumentHttpCache } from '../force_reload';

jest.mock('../service_worker', () => ({ updateServiceWorker: jest.fn() }));
jest.mock('../update_screen', () => ({
    markAppReloading: jest.fn(),
    markAppUpdating: jest.fn(),
    saveScreenSnapshot: jest.fn(),
}));

describe('force_reload', () => {
    const globalAny = global as any;
    const originalCaches = globalAny.caches;
    const originalNavigator = globalAny.navigator;
    const originalFetch = globalAny.fetch;
    const originalWindow = globalAny.window;
    const documentUrl = 'https://example.test/app/?screen=edit';
    const ownScope = 'https://example.test/app/';
    const ownCache = `fumen-precache-v2-${ownScope}`;
    let consoleError: jest.SpyInstance;

    const setServiceWorker = (value: any) => {
        globalAny.navigator = { serviceWorker: value };
    };

    beforeEach(() => {
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        globalAny.window = { location: { href: documentUrl } };
    });

    afterEach(() => {
        consoleError.mockRestore();
        globalAny.navigator = originalNavigator;
        globalAny.caches = originalCaches;
        globalAny.fetch = originalFetch;
        globalAny.window = originalWindow;
    });

    // Production and /preview/ share the origin, and one scope contains the other.
    test('removes only the registration and the precache of its own scope', async () => {
        const createRegistration = (scope: string) => ({ scope, unregister: jest.fn().mockResolvedValue(true) });
        const own = createRegistration(ownScope);
        const preview = createRegistration(`${ownScope}preview/`);
        const deleteCache = jest.fn().mockResolvedValue(true);
        setServiceWorker({ getRegistrations: jest.fn().mockResolvedValue([own, preview]) });
        globalAny.caches = {
            keys: jest.fn().mockResolvedValue([ownCache, `${ownCache}preview/`, 'fumen-wasm']),
            delete: deleteCache,
        };

        await clearAppCaches();
        expect(own.unregister).toHaveBeenCalledTimes(1);
        expect(preview.unregister).not.toHaveBeenCalled();
        expect(deleteCache.mock.calls).toEqual([[ownCache]]);

        globalAny.window = { location: { href: `${ownScope}preview/` } };
        await clearAppCaches();
        expect(own.unregister).toHaveBeenCalledTimes(1);
        expect(preview.unregister).toHaveBeenCalledTimes(1);
        expect(deleteCache.mock.calls).toEqual([[ownCache], [`${ownCache}preview/`]]);
    });

    test('keeps cleaning and resolves when one of the two fails', async () => {
        setServiceWorker({ getRegistrations: jest.fn().mockRejectedValue(new Error('unavailable')) });
        const deleteCache = jest.fn().mockResolvedValue(true);
        globalAny.caches = { keys: jest.fn().mockResolvedValue([ownCache]), delete: deleteCache };

        await clearAppCaches();

        expect(deleteCache).toHaveBeenCalledWith(ownCache);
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

    describe('forceReload', () => {
        const script = { ok: true, redirected: false, headers: { get: () => 'application/javascript; charset=utf-8' } };

        const setup = (update: string, fetchMock: jest.Mock) => {
            const reload = jest.fn();
            const deleteCache = jest.fn().mockResolvedValue(true);
            (updateServiceWorker as jest.Mock).mockResolvedValue(update);
            setServiceWorker({ getRegistrations: jest.fn().mockResolvedValue([]) });
            globalAny.caches = { keys: jest.fn().mockResolvedValue([ownCache]), delete: deleteCache };
            globalAny.fetch = fetchMock;
            globalAny.window = { location: { reload, href: documentUrl } };
            return { reload, deleteCache };
        };

        test.each([
            ['updated', 1, 0],
            ['reload', 0, 1],
            ['incomplete', 0, 1],
            ['unregistered', 0, 1],
            ['broken', 0, 1],
        ])('announces an update after the reload only when there was one: %s', async (update, updating, reloading) => {
            (markAppUpdating as jest.Mock).mockClear();
            (markAppReloading as jest.Mock).mockClear();
            setup(update, jest.fn().mockResolvedValue(script));

            await forceReload();

            expect(markAppUpdating).toHaveBeenCalledTimes(updating);
            expect(markAppReloading).toHaveBeenCalledTimes(reloading);
        });

        // Leaving the marker drops the picture of an earlier reload, so the new one has to come after it.
        test.each(['updated', 'reload'])('takes the picture between the marker and the reload: %s', async (update) => {
            const order: string[] = [];
            const { reload } = setup(update, jest.fn());
            [markAppUpdating, markAppReloading].forEach(mark => (
                (mark as jest.Mock).mockImplementationOnce(() => order.push('mark'))
            ));
            (saveScreenSnapshot as jest.Mock).mockImplementationOnce(() => order.push('snapshot'));
            reload.mockImplementation(() => order.push('reload'));

            await forceReload();

            expect(order).toEqual(['mark', 'snapshot', 'reload']);
            [markAppUpdating, markAppReloading].forEach(mark => (mark as jest.Mock).mockReset());
        });

        test('only reloads after the service worker has been updated', async () => {
            const fetchMock = jest.fn();
            const { reload, deleteCache } = setup('updated', fetchMock);

            const result = forceReload();
            expect(isForceReloading()).toBe(true);
            await result;

            expect(deleteCache).not.toHaveBeenCalled();
            expect(fetchMock).not.toHaveBeenCalled();
            expect(reload).toHaveBeenCalledTimes(1);
        });

        test('refreshes the document without dropping caches when the app has no registration', async () => {
            const fetchMock = jest.fn().mockResolvedValue(script);
            const { reload, deleteCache } = setup('unregistered', fetchMock);

            await forceReload();

            expect(deleteCache).not.toHaveBeenCalled();
            expect(fetchMock.mock.calls.map(call => call[0])).toEqual([documentUrl]);
            expect(reload).toHaveBeenCalledTimes(1);
        });

        test('drops the caches when the update is broken while the server still has the script', async () => {
            const { reload, deleteCache } = setup('broken', jest.fn().mockResolvedValue(script));

            await forceReload();

            expect(deleteCache).toHaveBeenCalledWith(ownCache);
            expect(reload).toHaveBeenCalledTimes(1);
        });

        test.each([
            ['offline', () => Promise.reject(new Error('offline'))],
            ['a server error', () => Promise.resolve({ ...script, ok: false })],
            ['a redirect to a login page', () => Promise.resolve({ ...script, redirected: true })],
            ['a login page', () => Promise.resolve({ ...script, headers: { get: () => 'text/html' } })],
            ['a response without a type', () => Promise.resolve({ ...script, headers: { get: () => null } })],
        ])('keeps the caches on %s', async (_name, respond) => {
            const { reload, deleteCache } = setup('broken', jest.fn(respond as any));

            await forceReload();

            expect(deleteCache).not.toHaveBeenCalled();
            expect(reload).toHaveBeenCalledTimes(1);
        });

        test('still reloads when HTTP cache revalidation fails', async () => {
            const { reload } = setup('broken', jest.fn((url: string) => (
                url === documentUrl ? Promise.reject(new Error('timeout')) : Promise.resolve(script)
            )));

            await forceReload();

            expect(reload).toHaveBeenCalledTimes(1);
        });
    });
});
