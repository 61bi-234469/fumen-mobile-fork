/** @jest-environment jsdom */

import * as fs from 'fs';
import * as path from 'path';
import {
    finishAppUpdating,
    markAppReloading,
    markAppUpdating,
    saveScreenSnapshot,
    UPDATE_SCREEN_ID,
    UPDATE_SCREEN_KEY,
    UPDATE_SCREEN_SNAPSHOT_KEY,
} from '../update_screen';

jest.mock('../../locales/keys', () => ({
    i18n: {
        AppUpdate: {
            Title: () => 'title',
            Detail: () => 'detail',
            Reloading: () => 'reloading',
            Slow: () => 'slow',
            Failed: () => 'failed',
            Retry: () => 'retry',
        },
    },
}));

// The script in index.html cannot import the module, so run the real one against the real marker.
const html = fs.readFileSync(path.resolve(__dirname, '../../../resources/index.html'), 'utf8');
const [, inlineScript] = html.match(/<script id="app-update-script">([\s\S]*?)<\/script>/)!;
const loadPage = () => {
    // tslint:disable-next-line:no-eval
    window.eval(inlineScript);
};
const updateScreen = () => document.getElementById(UPDATE_SCREEN_ID);

const failScript = (src: string) => {
    const script = document.createElement('script');
    script.type = 'text/plain';
    script.src = src;
    document.body.appendChild(script);
    script.dispatchEvent(new Event('error'));
};

describe('update screen', () => {
    beforeEach(() => {
        sessionStorage.clear();
        document.body.innerHTML = '<noscript></noscript>';
    });

    test('is not shown on an ordinary load', () => {
        loadPage();

        expect(updateScreen()).toBeNull();
    });

    test('is shown after the marker is left and removed with it once the app has rendered', () => {
        markAppUpdating();
        loadPage();

        expect(updateScreen()!.textContent).toBe('titledetail');
        // Hyperapp takes over the first child of <body>
        expect(document.body.children[0].tagName).toBe('NOSCRIPT');

        finishAppUpdating();
        expect(updateScreen()).toBeNull();
        expect(sessionStorage.getItem(UPDATE_SCREEN_KEY)).toBeNull();
    });

    test('does not mention an update when none was confirmed', () => {
        markAppReloading();
        loadPage();

        expect(updateScreen()!.textContent).toBe('reloading');
    });

    describe('snapshot', () => {
        const drawImage = jest.fn();
        let getContext: jest.SpyInstance;
        let toDataURL: jest.SpyInstance;

        beforeEach(() => {
            drawImage.mockClear();
            getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
                .mockReturnValue({ drawImage, fillRect: jest.fn() } as any);
            toDataURL = jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
                .mockReturnValue('data:image/jpeg;base64,AAAA');
        });

        afterEach(() => {
            getContext.mockRestore();
            toDataURL.mockRestore();
        });

        const addCanvas = (left: number, width: number) => {
            const canvas = document.body.appendChild(document.createElement('canvas'));
            canvas.getBoundingClientRect = () => ({ left, width, top: 10, height: 200 }) as any;
            return canvas;
        };

        test('shows the last board behind the text after the reload and is used only once', () => {
            const board = addCanvas(20, 100);
            addCanvas(20, 0);
            addCanvas(window.innerWidth, 100);
            const modal = document.body.appendChild(document.createElement('div'));
            modal.className = 'modal';
            modal.appendChild(addCanvas(20, 100));
            markAppReloading();
            saveScreenSnapshot();
            expect(drawImage.mock.calls).toEqual([[board, 20, 10, 100, 200]]);

            loadPage();
            expect(updateScreen()!.querySelector('img')!.src).toBe('data:image/jpeg;base64,AAAA');
            // The app may fail to start, and the next load may be of another fumen
            expect(sessionStorage.getItem(UPDATE_SCREEN_SNAPSHOT_KEY)).toBeNull();

            finishAppUpdating();
            expect(updateScreen()).toBeNull();
        });

        test('never shows the picture of an earlier reload', () => {
            sessionStorage.setItem(UPDATE_SCREEN_SNAPSHOT_KEY, 'data:image/jpeg;base64,OLD');
            markAppUpdating();
            expect(sessionStorage.getItem(UPDATE_SCREEN_SNAPSHOT_KEY)).toBeNull();

            sessionStorage.setItem(UPDATE_SCREEN_SNAPSHOT_KEY, 'data:image/jpeg;base64,OLD');
            toDataURL.mockImplementation(() => {
                throw new Error('tainted');
            });
            saveScreenSnapshot();
            expect(sessionStorage.getItem(UPDATE_SCREEN_SNAPSHOT_KEY)).toBeNull();
        });

        test('leaves the screen without a picture when the board cannot be read', () => {
            toDataURL.mockImplementation(() => {
                throw new Error('tainted');
            });
            markAppReloading();
            saveScreenSnapshot();
            loadPage();

            expect(updateScreen()!.querySelector('img')).toBeNull();
            expect(updateScreen()!.textContent).toBe('reloading');
        });
    });

    test('keeps announcing an update that is already waiting for the next load', () => {
        markAppUpdating();
        markAppReloading();
        loadPage();

        expect(updateScreen()!.textContent).toBe('titledetail');
    });

    test('ignores the marker of another deployment on the same origin and a broken one', () => {
        sessionStorage.setItem(UPDATE_SCREEN_KEY, JSON.stringify({ path: '/preview/', title: 'title' }));
        loadPage();
        expect(updateScreen()).toBeNull();

        sessionStorage.setItem(UPDATE_SCREEN_KEY, '{');
        loadPage();
        expect(updateScreen()).toBeNull();
    });

    const visibleText = () => Array.from(updateScreen()!.children)
        .filter(element => (element as HTMLElement).style.display !== 'none')
        .map(element => element.textContent)
        .join('|');

    test('offers a retry when an app script cannot be loaded, but not for a third-party one', () => {
        markAppUpdating();
        loadPage();

        failScript('https://third-party.test/gtag.js');
        expect(visibleText()).toBe('|title|detail');

        failScript('/vendor.bundle.js');
        failScript('/main.bundle.js');
        expect(visibleText()).toBe('failed|retry');
        // The next load is still an update
        expect(sessionStorage.getItem(UPDATE_SCREEN_KEY)).not.toBeNull();
    });

    // A damaged response with status 200 loads fine and then fails to run, so no script element reports it
    test('offers a retry when an app script stops with an error, but not for other code', () => {
        markAppUpdating();
        loadPage();

        window.dispatchEvent(new ErrorEvent('error', { filename: 'https://third-party.test/gtag.js' }));
        window.dispatchEvent(new ErrorEvent('error', { filename: `${window.location.origin}/` }));
        expect(visibleText()).toBe('|title|detail');

        window.dispatchEvent(new ErrorEvent('error', { filename: `${window.location.origin}/main.bundle.js` }));
        expect(visibleText()).toBe('failed|retry');
    });

    describe('with timers', () => {
        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        test('offers a reload while still loading when the app has not started for a while', () => {
            markAppUpdating();
            loadPage();

            jest.advanceTimersByTime(29000);
            expect(visibleText()).toBe('|title|detail');
            jest.advanceTimersByTime(2000);
            expect(visibleText()).toBe('|title|slow|retry');
        });

        test('leaves a started app alone', () => {
            markAppUpdating();
            loadPage();
            finishAppUpdating();

            jest.advanceTimersByTime(60000);
            window.dispatchEvent(new ErrorEvent('error', { filename: `${window.location.origin}/main.bundle.js` }));
            expect(updateScreen()).toBeNull();
        });
    });

    describe('retry', () => {
        const globalAny = window as any;
        const scope = `${window.location.origin}/`;
        const script = { ok: true, redirected: false, headers: { get: () => 'application/javascript' } };
        let own: { scope: string, unregister: jest.Mock };
        let preview: { scope: string, unregister: jest.Mock };
        let deleteCache: jest.Mock;
        let consoleError: jest.SpyInstance;

        const clickRetry = async (response: any) => {
            own = { scope, unregister: jest.fn().mockResolvedValue(true) };
            preview = { scope: `${scope}preview/`, unregister: jest.fn().mockResolvedValue(true) };
            deleteCache = jest.fn().mockResolvedValue(true);
            Object.defineProperty(window.navigator, 'serviceWorker', {
                configurable: true,
                value: { getRegistrations: () => Promise.resolve([own, preview]) },
            });
            globalAny.caches = {
                keys: () => Promise.resolve([`precache-${scope}`, `precache-${scope}preview/`, 'wasm']),
                delete: deleteCache,
            };
            globalAny.fetch = jest.fn().mockResolvedValue(response);

            markAppUpdating();
            loadPage();
            failScript('/main.bundle.js');
            updateScreen()!.querySelector('button')!.click();
            await new Promise(resolve => setTimeout(resolve, 20));
        };

        beforeEach(() => {
            // jsdom does not implement location.reload()
            consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        });

        afterEach(() => {
            consoleError.mockRestore();
            delete (window.navigator as any).serviceWorker;
            delete globalAny.caches;
            delete globalAny.fetch;
        });

        test('fetches the app again after dropping what its own scope has stored', async () => {
            await clickRetry(script);

            expect(own.unregister).toHaveBeenCalledTimes(1);
            expect(preview.unregister).not.toHaveBeenCalled();
            expect(deleteCache.mock.calls).toEqual([[`precache-${scope}`]]);
            expect(globalAny.fetch).toHaveBeenCalledWith(`${scope}main.bundle.js`, { cache: 'reload' });
            expect(globalAny.fetch).toHaveBeenCalledWith(window.location.href, { cache: 'reload' });
        });

        test.each([
            ['a server error', { ...script, ok: false }],
            ['a redirect', { ...script, redirected: true }],
            ['a login page', { ...script, headers: { get: () => 'text/html' } }],
        ])('keeps everything on %s', async (_name, response) => {
            await clickRetry(response);

            expect(own.unregister).not.toHaveBeenCalled();
            expect(deleteCache).not.toHaveBeenCalled();
        });
    });
});

describe('index.html', () => {
    test('puts the update screen before every script that delays the first paint', () => {
        const screenIndex = html.indexOf('<script id="app-update-script">');
        const blockingScripts = Array.from(html.match(/<script src="[^"]+"><\/script>/g)!);

        expect(blockingScripts).toEqual([
            '<script src="materialize/materialize.min.js"></script>',
            '<script src="vendor.bundle.js"></script>',
            '<script src="main.bundle.js"></script>',
        ]);
        blockingScripts.forEach(script => expect(html.indexOf(script)).toBeGreaterThan(screenIndex));
    });
});
