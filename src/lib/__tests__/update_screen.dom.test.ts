/** @jest-environment jsdom */

import * as fs from 'fs';
import * as path from 'path';
import { finishAppUpdating, markAppUpdating, UPDATE_SCREEN_ID, UPDATE_SCREEN_KEY } from '../update_screen';

jest.mock('../../locales/keys', () => ({
    i18n: {
        AppUpdate: {
            Title: () => 'title',
            Detail: () => 'detail',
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

    test('ignores the marker of another deployment on the same origin and a broken one', () => {
        sessionStorage.setItem(UPDATE_SCREEN_KEY, JSON.stringify({ path: '/preview/', title: 'title' }));
        loadPage();
        expect(updateScreen()).toBeNull();

        sessionStorage.setItem(UPDATE_SCREEN_KEY, '{');
        loadPage();
        expect(updateScreen()).toBeNull();
    });

    test('offers a retry when an app script cannot be loaded, but not for a third-party one', () => {
        markAppUpdating();
        loadPage();

        failScript('https://third-party.test/gtag.js');
        expect(updateScreen()!.textContent).toBe('titledetail');

        failScript('/vendor.bundle.js');
        failScript('/main.bundle.js');
        expect(updateScreen()!.textContent).toBe('failedretry');
        // The next load is still an update
        expect(sessionStorage.getItem(UPDATE_SCREEN_KEY)).not.toBeNull();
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
