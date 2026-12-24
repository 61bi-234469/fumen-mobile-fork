import { registerServiceWorker, showAppUpdateAvailableToast, updateServiceWorker } from '../service_worker';

describe('service_worker', () => {
    const globalAny = global as any;
    const originalNavigator = globalAny.navigator;
    const originalM = globalAny.M;
    const originalWindow = globalAny.window;
    let consoleLog: jest.SpyInstance;
    let consoleError: jest.SpyInstance;

    beforeEach(() => {
        consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        consoleLog.mockRestore();
        consoleError.mockRestore();
        globalAny.navigator = originalNavigator;
        globalAny.M = originalM;
        globalAny.window = originalWindow;
    });

    test('does not notify on initial install when there was no prior controller', async () => {
        const listeners: Record<string, () => void> = {};
        const register = jest.fn().mockResolvedValue({});
        globalAny.navigator = {
            serviceWorker: {
                register,
                controller: null,
                addEventListener: (event: string, listener: () => void) => {
                    listeners[event] = listener;
                },
            },
        };
        const onUpdateReady = jest.fn();

        await registerServiceWorker({ onUpdateReady });
        listeners.controllerchange();

        expect(register).toHaveBeenCalledWith('./sw.js');
        expect(onUpdateReady).not.toHaveBeenCalled();
    });

    test('notifies once when an existing controller is replaced by a new worker', async () => {
        const listeners: Record<string, () => void> = {};
        const register = jest.fn().mockResolvedValue({});
        globalAny.window = { location: { href: 'https://example.test/app/?d=v115@vhAAgH' } };
        globalAny.navigator = {
            serviceWorker: {
                register,
                controller: { scriptURL: 'https://example.test/app/sw.js' },
                addEventListener: (event: string, listener: () => void) => {
                    listeners[event] = listener;
                },
            },
        };
        const onUpdateReady = jest.fn();

        await registerServiceWorker({ onUpdateReady });
        listeners.controllerchange();
        listeners.controllerchange();

        expect(onUpdateReady).toHaveBeenCalledTimes(1);
    });

    // /preview/ starts under the production worker, whose scope is the parent directory.
    test.each([
        ['no worker', null],
        ['another app\'s worker', { scriptURL: 'https://example.test/sw.js' }],
    ])('notifies of an update that follows the first install on a page opened with %s', async (_name, controller) => {
        const listeners: Record<string, () => void> = {};
        const serviceWorker: any = {
            controller,
            register: jest.fn().mockResolvedValue({}),
            addEventListener: (event: string, listener: () => void) => {
                listeners[event] = listener;
            },
        };
        globalAny.window = { location: { href: 'https://example.test/app/' } };
        globalAny.navigator = { serviceWorker };
        const onUpdateReady = jest.fn();

        await registerServiceWorker({ onUpdateReady });
        serviceWorker.controller = { scriptURL: 'https://example.test/app/sw.js' };
        listeners.controllerchange();
        expect(onUpdateReady).not.toHaveBeenCalled();

        serviceWorker.controller = { scriptURL: 'https://example.test/app/sw.js' };
        listeners.controllerchange();
        expect(onUpdateReady).toHaveBeenCalledTimes(1);
    });

    test('does not notify when the prior controller is another app\'s service worker', async () => {
        const listeners: Record<string, () => void> = {};
        const register = jest.fn().mockResolvedValue({});
        globalAny.window = { location: { href: 'https://example.test/app/preview/' } };
        globalAny.navigator = {
            serviceWorker: {
                register,
                controller: { scriptURL: 'https://example.test/app/sw.js' },
                addEventListener: (event: string, listener: () => void) => {
                    listeners[event] = listener;
                },
            },
        };
        const onUpdateReady = jest.fn();

        await registerServiceWorker({ onUpdateReady });
        listeners.controllerchange();

        expect(register).toHaveBeenCalledWith('./sw.js');
        expect(onUpdateReady).not.toHaveBeenCalled();
    });

    describe('updateServiceWorker', () => {
        const createWorker = (state: string, scriptURL = 'https://example.test/app/sw.js') => {
            const listeners = new Set<() => void>();
            return {
                state,
                scriptURL,
                addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
                removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
                changeState(next: string) {
                    this.state = next;
                    listeners.forEach(listener => listener());
                },
            };
        };

        const setRegistration = (registration: any) => {
            globalAny.window = { location: { href: 'https://example.test/app/' } };
            globalAny.navigator = {
                serviceWorker: { getRegistration: jest.fn().mockResolvedValue(registration) },
            };
        };

        // update() resolves once the new worker is installing, before its files have been fetched
        const createRegistration = (newWorker?: ReturnType<typeof createWorker>) => {
            const registration: any = { active: createWorker('activated'), waiting: null, installing: null };
            registration.update = jest.fn(async () => {
                registration.installing = newWorker ?? null;
            });
            return registration;
        };

        const flush = () => new Promise(resolve => setTimeout(resolve, 0));

        test('waits until the new worker is active', async () => {
            const newWorker = createWorker('installing');
            setRegistration(createRegistration(newWorker));
            const settled = jest.fn();
            const onUpdateFound = jest.fn();

            const result = updateServiceWorker({ onUpdateFound }).then(settled);
            await flush();
            expect(onUpdateFound).toHaveBeenCalledTimes(1);
            newWorker.changeState('installed');
            newWorker.changeState('activating');
            await flush();
            expect(settled).not.toHaveBeenCalled();

            newWorker.changeState('activated');
            await result;
            expect(settled).toHaveBeenCalledWith('updated');
        });

        test('announces an update that is already being fetched without waiting for the server', async () => {
            const registration = createRegistration();
            registration.installing = createWorker('installing');
            registration.update = jest.fn(() => new Promise(() => undefined));
            setRegistration(registration);
            const onUpdateFound = jest.fn();

            expect(await updateServiceWorker({ onUpdateFound, timeoutMs: 10 })).toBe('incomplete');
            expect(onUpdateFound).toHaveBeenCalledTimes(1);
        });

        test('does not take the first install for an update', async () => {
            const registration = createRegistration();
            registration.active = null;
            registration.installing = createWorker('activated');
            registration.update = jest.fn();
            setRegistration(registration);
            const onUpdateFound = jest.fn();

            expect(await updateServiceWorker({ onUpdateFound })).toBe('reload');
            expect(onUpdateFound).not.toHaveBeenCalled();
        });

        test('succeeds at once when the app is already the latest', async () => {
            const registration = createRegistration();
            setRegistration(registration);
            const onUpdateFound = jest.fn();

            expect(await updateServiceWorker({ onUpdateFound })).toBe('reload');
            expect(onUpdateFound).not.toHaveBeenCalled();
            expect(registration.update).toHaveBeenCalledTimes(1);
        });

        test('waits for an active worker that is still activating', async () => {
            const registration = createRegistration();
            registration.active = createWorker('activating');
            setRegistration(registration);
            const settled = jest.fn();

            const result = updateServiceWorker().then(settled);
            await flush();
            expect(settled).not.toHaveBeenCalled();

            registration.active.changeState('activated');
            await result;
            expect(settled).toHaveBeenCalledWith('reload');
        });

        test('keeps the running version when the new one cannot be fetched completely', async () => {
            setRegistration(createRegistration(createWorker('redundant')));

            expect(await updateServiceWorker()).toBe('incomplete');
        });

        test('reports a rejected update() as broken', async () => {
            const registration = createRegistration();
            registration.update.mockRejectedValue(new TypeError('offline'));
            setRegistration(registration);

            expect(await updateServiceWorker()).toBe('broken');
        });

        test('leaves another app\'s worker alone and reports a missing registration', async () => {
            const registration = createRegistration();
            registration.active = createWorker('activated', 'https://example.test/sw.js');
            setRegistration(registration);
            expect(await updateServiceWorker()).toBe('unregistered');
            expect(registration.update).not.toHaveBeenCalled();

            setRegistration(undefined);
            expect(await updateServiceWorker()).toBe('unregistered');
        });

        test('stops waiting for an install that takes too long and lets it go on', async () => {
            setRegistration(createRegistration(createWorker('installing')));

            expect(await updateServiceWorker({ timeoutMs: 10 })).toBe('incomplete');
        });
    });

    test('shows an update toast whose action button invokes onReload', () => {
        const messageElement = { textContent: '' };
        const clickHandlers: (() => void)[] = [];
        const reloadButton = {
            textContent: '',
            addEventListener: (_event: string, handler: () => void) => {
                clickHandlers.push(handler);
            },
            removeEventListener: jest.fn(),
        };
        const dismiss = jest.fn();
        const toastInstance = {
            dismiss,
            el: {
                querySelector: (selector: string) => {
                    if (selector === '.app-update-toast-message') {
                        return messageElement;
                    }
                    if (selector === '[datatest="btn-app-update-reload"]') {
                        return reloadButton;
                    }
                    return null;
                },
            },
            options: {} as { completeCallback?: () => void },
        };
        globalAny.M = { toast: jest.fn().mockReturnValue(toastInstance) };
        const onReload = jest.fn();

        showAppUpdateAvailableToast(onReload);
        expect(clickHandlers).toHaveLength(1);
        clickHandlers[0]();

        expect(dismiss).toHaveBeenCalledTimes(1);
        expect(onReload).toHaveBeenCalledTimes(1);
        expect(reloadButton.removeEventListener).toHaveBeenCalledTimes(1);
    });
});
