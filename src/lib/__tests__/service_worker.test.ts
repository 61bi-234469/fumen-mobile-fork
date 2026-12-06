import { registerServiceWorker, showAppUpdateAvailableToast } from '../service_worker';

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
