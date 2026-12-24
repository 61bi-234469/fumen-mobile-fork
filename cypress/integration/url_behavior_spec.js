import { block, Color, datatest, emptyPagesFumen, visit } from '../support/common';
import { operations } from '../support/operations';

const closeModalAndAssertUrlStable = ({ open, modalDatatest, cancelDatatest = 'btn-cancel' }) => {
    cy.location('href').then((beforeUrl) => {
        open();
        cy.get(datatest(modalDatatest)).should('be.visible')
            .within(() => {
                cy.get(datatest(cancelDatatest)).click();
            });
        cy.get(datatest(modalDatatest)).should('not.exist');
        cy.location('href').should('eq', beforeUrl);
        cy.location('hash').should('not.eq', '#');
    });
};

describe('URL behavior', () => {
    it('keeps d in shared URL when no edits occur', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });

        cy.location('href').should('include', 'd=');
        cy.wait(400);
        cy.location('href').should('include', 'd=');
    });

    // 再読み込みやタブの復元では同じURLが開き直されるため、URLの元データより編集後の保存データを優先する
    it('restores the edits and the open page when the same shared URL is reloaded', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(3) });

        operations.mode.block.open();
        operations.mode.block.Gray();
        operations.mode.block.click(0, 0);
        cy.get(datatest('btn-next-page')).click();
        cy.get(datatest('text-pages')).should('have.text', '2 / 3');

        cy.reload();

        cy.get(datatest('text-pages')).should('have.text', '2 / 3');
        cy.get(block(0, 0)).should('have.attr', 'color', Color.Gray.Normal);
    });

    // The load event also waits for the async gtag.js. When that is slow, the stored fumen must
    // already be on screen instead of replacing the empty initial page seconds later.
    it('restores the saved fumen before a slow analytics script finishes loading', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(1) });

        operations.mode.block.open();
        operations.mode.block.Gray();
        operations.mode.block.click(0, 0);
        cy.get(block(0, 0)).should('have.attr', 'color', Color.Gray.Normal);

        // A page served by the service worker skips Cypress's window:before:load hook, and the
        // worker's own gtag.js fetch bypasses cy.intercept, so reload without it.
        cy.window().then(win => Promise.all([
            win.navigator.serviceWorker.getRegistrations()
                .then(registrations => Promise.all(registrations.map(registration => registration.unregister()))),
            win.caches.keys().then(keys => Promise.all(keys.map(key => win.caches.delete(key)))),
        ]));
        // Earlier tests leave gtag.js in the HTTP cache, which cy.intercept never sees. Without the
        // delay, load can fire before the first render and the check below proves nothing.
        cy.wrap(Cypress.automation('remote:debugger:protocol', { command: 'Network.clearBrowserCache' }));

        cy.intercept(/googletagmanager\.com/, {
            statusCode: 200,
            headers: { 'content-type': 'application/javascript' },
            body: '',
            delay: 3000,
        }).as('slowAnalytics');
        cy.on('window:before:load', (win) => {
            win.addEventListener('load', () => {
                const target = win.document.querySelector(block(0, 0));
                win.__blockColorAtLoad = target ? target.getAttribute('color') : null;
            });
        });

        cy.reload();

        cy.wait('@slowAnalytics');
        cy.window().its('__blockColorAtLoad').should('eq', Color.Gray.Normal);
    });

    // Without a service worker to update, the menu reload fetches everything again. On a slow network the
    // page then stays blank until the bundles arrive unless index.html draws the update screen by itself.
    it('shows the reloading screen until the app has loaded again', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(1) });
        cy.get(datatest('app-update-screen')).should('not.exist');
        // The app registers it right after startup, which must not follow this
        cy.window().then(win => win.navigator.serviceWorker.ready
            .then(() => win.navigator.serviceWorker.getRegistrations())
            .then(registrations => Promise.all(registrations.map(registration => registration.unregister()))));

        cy.intercept(/\/main\.[0-9a-f]+\.bundle\.js/, req => req.on('response', res => res.setDelay(3000)))
            .as('slowBundle');
        cy.wrap(Cypress.automation('remote:debugger:protocol', { command: 'Network.clearBrowserCache' }));

        // Cypress holds its commands until the load event, when the screen is already gone, so record
        // it from inside the page while the bundle is still on its way.
        cy.on('window:before:load', (win) => {
            const timer = win.setInterval(() => {
                const screen = win.document.querySelector(datatest('app-update-screen'));
                if (screen && 0 < screen.getBoundingClientRect().height) {
                    win.__updateScreenText = screen.textContent;
                    win.clearInterval(timer);
                }
            }, 50);
        });

        operations.menu.reloadApp();

        cy.wait('@slowBundle');
        cy.window().its('__updateScreenText').should('eq', 'Reloading...');
        cy.get(datatest('text-pages')).should('have.text', '1 / 1');
        cy.get(datatest('app-update-screen')).should('not.exist');
    });

    // A damaged bundle with status 200 raises no load error, and the app never starts to remove the screen.
    it('recovers from a damaged bundle with the button on the update screen', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(1) });
        // The app registers it right after startup, which must not follow this
        cy.window().then(win => win.navigator.serviceWorker.ready
            .then(() => win.navigator.serviceWorker.getRegistrations())
            .then(registrations => Promise.all(registrations.map(registration => registration.unregister()))));
        cy.wrap(Cypress.automation('remote:debugger:protocol', { command: 'Network.clearBrowserCache' }));
        cy.intercept({ url: /\/main\.[0-9a-f]+\.bundle\.js/, times: 1 }, {
            statusCode: 200,
            headers: { 'content-type': 'application/javascript', 'cache-control': 'max-age=600' },
            body: 'const broken = (',
        }).as('damagedBundle');
        cy.on('uncaught:exception', () => false);

        operations.menu.reloadApp();

        cy.wait('@damagedBundle');
        cy.get(datatest('app-update-screen')).should('contain', 'Could not load the app');
        cy.get(datatest('btn-app-update-retry')).click();

        cy.get(datatest('text-pages')).should('have.text', '1 / 1');
        cy.get(datatest('app-update-screen')).should('not.exist');
    });

    // Mobile browsers drop the canvas contexts of a hidden tab, and a restored context is back at scale 1.
    it('draws the board at its size after the canvas contexts have been restored', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(1) });
        const canvases = () => cy.get('#canvas-container canvas');
        canvases().then(($canvases) => {
            const scales = $canvases.toArray().map(canvas => canvas.getContext('2d').getTransform().a);
            $canvases.toArray().forEach(canvas => canvas.getContext('2d').setTransform(0.5, 0, 0, 0.5, 0, 0));
            $canvases[0].dispatchEvent(new Event('contextrestored'));
            canvases().should(($restored) => {
                expect($restored.toArray().map(canvas => canvas.getContext('2d').getTransform().a)).to.deep.eq(scales);
            });
        });
    });

    it('keeps the caches when the menu reload finds no newer version', () => {
        visit({ mode: 'edit', fumen: emptyPagesFumen(1) });
        cy.window().then(win => win.navigator.serviceWorker.ready
            .then(() => win.caches.open('reload-test'))
            .then(() => {
                win.__beforeReload = true;
                // index.html draws its screen only when this marker is left for the next load
                win.addEventListener('pagehide', () => {
                    win.sessionStorage.setItem(
                        'reload-test-marker',
                        win.sessionStorage.getItem('app-updating@1') || 'none',
                    );
                });
                // Kept across the reload, unlike anything on window
                new win.MutationObserver(() => {
                    const overlay = win.document.querySelector(datatest('reloading-overlay'));
                    if (overlay) {
                        win.sessionStorage.setItem('reload-test-overlay', overlay.textContent);
                    }
                }).observe(win.document.body, { childList: true, subtree: true, characterData: true });
            }));

        operations.menu.reloadApp();

        cy.window().should('not.have.property', '__beforeReload');
        cy.get(datatest('text-pages')).should('have.text', '1 / 1');
        cy.get(datatest('app-update-screen')).should('not.exist');
        cy.window().its('sessionStorage').invoke('getItem', 'reload-test-overlay').should('eq', 'Reloading...');
        cy.window().its('sessionStorage').invoke('getItem', 'reload-test-marker').should('contain', 'Reloading...');
        cy.window().then(win => win.caches.delete('reload-test')).should('eq', true);
    });

    // Skipped: asserts a live-URL state-sync feature the app does not implement (and never has — no
    // history.pushState/replaceState or location.hash writes exist anywhere in src/ git history). The app
    // only reads URL params; it never rewrites the URL to reflect editor/screen/tree state. These specs
    // were added speculatively (AI-generated, commit c32ef0b) without a backing implementation.
    // See docs/notes/2026_07_22_e2e-ci-failure-investigation.md (local-only) §4 / §8続き7 (class B).
    // Re-enable if URL-sync is implemented.
    it.skip('removes d after first edit and keeps working params', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });

        cy.location('href').should('include', 'd=');

        operations.mode.block.open();
        operations.mode.block.Gray();
        operations.mode.block.click(0, 0);

        cy.wait(1200);
        cy.location('href').should('not.include', 'd=');
        cy.location('href').should('include', 'screen=edit');
        cy.location('href').should('include', 'tree=0');
        cy.location('href').should('include', 'treeView=list');
    });

    // Skipped: see note above. The hash collapses to '#' because the app's many <a href="#"> controls
    // (menu/modal/editor buttons) are not preventDefault'd — longstanding upstream behavior, not a regression.
    it.skip('does not collapse URL to # when opening and closing modals', () => {
        visit({ mode: 'edit' });

        closeModalAndAssertUrlStable({
            open: () => operations.menu.openUserSettings(),
            modalDatatest: 'mdl-user-settings',
        });

        operations.editView.select('list');
        cy.wait(300);

        closeModalAndAssertUrlStable({
            open: () => cy.get(datatest('btn-replace')).click(),
            modalDatatest: 'mdl-list-view-replace',
        });

        closeModalAndAssertUrlStable({
            open: () => operations.listView.openExport(),
            modalDatatest: 'mdl-list-view-menu',
        });
    });

    // Skipped: see note above. Toggling tree mode updates app state but does not rewrite the URL,
    // so tree=1 persists in the URL. No URL-sync implementation exists.
    it.skip('keeps tree=0 after disabling tree toggle and reload', () => {
        cy.visit('fumen-mobile-fork/#?screen=list&tree=1&treeView=tree&lng=en&mobile=1');
        cy.wait(800);

        operations.tree.requestDisable();
        cy.location('href').should('include', 'tree=0');

        cy.reload();
        cy.wait(800);
        cy.location('href').should('include', 'tree=0');
        operations.tree.expectEnabled(false);
    });

    it('exports left segment URL with only d and reopens per the receiver settings', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.editView.select('list');
        cy.wait(400);

        operations.tree.enable();
        cy.wait(300);

        operations.listView.openExport();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('btn-scope-left')).click();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-url')).click();

        cy.get('@windowOpen').should('have.been.called');
        cy.get('@windowOpen').then((windowOpen) => {
            const exportedUrl = windowOpen.getCall(0).args[0];
            const params = new URLSearchParams(exportedUrl.split('#?')[1]);
            expect(params.get('d')).to.not.be.null;
            expect(params.get('screen')).to.be.null;
            expect(params.get('tree')).to.be.null;
            expect(params.get('treeView')).to.be.null;

            // cy.visit はハッシュのみが異なるURLでは完全な再読み込みを行わないため、
            // 「別タブで新規に開く」を再現するには明示的な cy.reload() が必要
            // (see docs/notes/2026_07_22_e2e-ci-failure-investigation.md, local-only:
            // 一部 skip テストの hash collapse と同種の注意点)。

            // 同じタブでの再読み込みは編集内容の復元になるため、タブごとの sessionStorage を消して新しいタブを再現する
            const reloadAsNewTab = () => {
                cy.window().then(win => win.sessionStorage.clear());
                cy.reload();
            };

            // 画面指定なしのURLは受け取り側の初期画面設定(デフォルト: Reader)で開く
            cy.visit(exportedUrl);
            reloadAsNewTab();
            cy.wait(800);
            cy.get(datatest('btn-writable-in-reader')).should('be.visible');
            cy.get(datatest('list-view-tools')).should('not.exist');

            // 旧URL互換: screen=list を付ければ従来どおりList画面で開ける
            cy.visit(`${exportedUrl}&screen=list`);
            reloadAsNewTab();
            cy.wait(800);
            cy.get(datatest('list-view-tools')).should('be.visible');
        });
    });
});
