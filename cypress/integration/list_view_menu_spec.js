import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

describe('Unified import/export menu', () => {
    const screens = [
        { name: 'Editor', mode: 'edit' },
        { name: 'Reader', mode: 'readonly' },
    ];

    screens.forEach(({ name, mode }) => {
        describe(`from ${name} menu`, () => {
            beforeEach(() => {
                visit({ mode, fumen: 'v115@vhAAgH' });
                cy.wait(300);
            });

            it('shows split Import and Export buttons and no legacy combined button', () => {
                operations.menu.open();
                // The File section sits below SOLVE, under the fold of the mobile sheet
                cy.get(datatest('btn-list-menu-import')).scrollIntoView().should('be.visible')
                    .find('.material-icons').should('contain.text', 'file_download');
                cy.get(datatest('btn-list-menu-export')).scrollIntoView().should('be.visible')
                    .find('.material-icons').should('contain.text', 'file_upload');
                cy.get(datatest('btn-list-menu')).should('not.exist');
                cy.get(datatest('btn-external-site')).should('not.exist');
            });

            it('opens the matching window directly from the Menu buttons', () => {
                operations.menu.import();
                cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'import');
                cy.get(datatest('btn-cancel')).click();

                operations.menu.export();
                cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'export');
                cy.get(datatest('btn-cancel')).click();
            });

            it('opens the unified modal and closes/destroys via Cancel', () => {
                operations.menu.importExport();
                cy.get(datatest('mdl-list-view-menu')).should('be.visible');
                cy.get(datatest('mdl-list-view-menu')).within(() => {
                    cy.get(datatest('btn-cancel')).click();
                });
                cy.get(datatest('mdl-list-view-menu')).should('not.exist');
            });

            it('closes the unified modal via ESC', () => {
                operations.menu.importExport();
                cy.get(datatest('mdl-list-view-menu')).should('be.visible');
                cy.get('body').type('{esc}');
                cy.get(datatest('mdl-list-view-menu')).should('not.exist');
            });
        });
    });

    it('opens fumen.zui.jp (LIST) from the unified modal', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.menu.importExport();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-external-site')).click();

        cy.get('@windowOpen').should('have.been.called');
        cy.get('@windowOpen').then((windowOpen) => {
            const url = windowOpen.getCall(0).args[0];
            expect(url).to.include('https://fumen.zui.jp/?D115@');
        });
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
    });

    it('opens fumen.zui.jp with a v115 payload from the unified modal', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.menu.importExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-fumen-zui')).click();

        cy.get('@windowOpen').then((windowOpen) => {
            const url = windowOpen.getCall(0).args[0];
            expect(url).to.include('https://fumen.zui.jp/?v115@');
        });
    });

    it('opens Fumen for mobile with a v115 payload from the unified modal', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.menu.importExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-fumen-for-mobile')).click();

        cy.get('@windowOpen').then((windowOpen) => {
            const url = windowOpen.getCall(0).args[0];
            expect(url).to.include('https://knewjade.github.io/fumen-for-mobile/#?d=v115@');
        });
    });

    it('opens Hard Drop with a v115 payload from the unified modal', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.menu.importExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-harddrop')).click();

        cy.get('@windowOpen').then((windowOpen) => {
            const url = windowOpen.getCall(0).args[0];
            expect(url).to.include('https://harddrop.com/fumen/?v115@');
        });
    });

    it('opens tetgram with a percent-encoded v115 payload', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.window().then((win) => {
            cy.stub(win, 'open').as('windowOpen');
        });

        operations.menu.importExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-tetgram-url')).click();

        cy.get('@windowOpen').then((windowOpen) => {
            const url = windowOpen.getCall(0).args[0];
            expect(url).to.include('https://tetristemplate.info/tetgram/?d=v115%40');
        });
    });

    it('opens the matching window directly from split import/export buttons', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        cy.get(datatest('btn-editor-import')).click();
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'import');
        cy.get(datatest('btn-import')).should('be.visible');
        cy.get(datatest('btn-cancel')).click();

        cy.get(datatest('btn-editor-export')).click();
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'export');
        cy.get(datatest('btn-export-image')).should('be.visible');
        cy.get(datatest('btn-cancel')).click();

        operations.editView.select('list');
        operations.listView.openImport();
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'import');
        cy.get(datatest('btn-import')).should('be.visible');
    });

    it('copies tetgram RawData with the page shape and layout fields', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);

        operations.menu.importExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-tetgram')).click();
        cy.get(datatest('copied-tetgram-raw')).should('have.attr', 'data').then((data) => {
            const raw = JSON.parse(data);
            expect(raw.pages).to.have.length(1);
            expect(raw.pages[0]).to.have.length(22);
            expect(raw.pages[0][0]).to.have.length(10);
            expect(raw.listLayout).to.deep.equal({ perPage: {}, cols: 5 });
        });
    });

    it('shows export and import as separate windows without tabs', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        cy.wait(300);

        operations.menu.export();
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'export');
        cy.get(datatest('mdl-list-view-menu')).find('[role="tab"]').should('not.exist');
        cy.get(datatest('list-view-menu-title')).should('have.text', '書き出し');
        // ツリーが無効なときは範囲を選べないので、題名の右にページ数だけを出す
        cy.get(datatest('scope-summary-all')).should('have.text', '全1ページ');
        cy.get(datatest('export-scope')).should('not.exist');
        cy.get(datatest('btn-import')).should('not.exist');

        // 共有・画像・他のサイトの順。塗りボタンは「URLをコピー」だけ
        cy.get(datatest('section-export')).should('contain.text', '共有');
        cy.get(datatest('btn-copy-url')).should('contain.text', 'URLをコピー').and('have.class', 'btn');
        cy.get(datatest('btn-export-fumen')).should('contain.text', 'テト譜をコピー').and('not.have.class', 'btn');
        cy.get(datatest('section-image')).should('contain.text', '画像');
        ['btn-export-image', 'btn-export-gif'].forEach((button) => {
            cy.get(datatest(button)).should('be.visible').and('not.have.class', 'btn');
        });
        cy.get(datatest('mdl-list-view-menu')).find('.btn.red').should('have.length', 1);

        // 細かい設定とほかのサイトは折りたたみで、初めは閉じている
        cy.get(datatest('image-display-options')).should('not.have.attr', 'open');
        cy.get(datatest('toggle-export-page-numbers')).should('not.be.visible');
        cy.get(datatest('section-external')).should('not.have.attr', 'open');
        cy.get(datatest('btn-export-fumen-zui')).should('not.be.visible');
        cy.get(datatest('other-sites-summary')).should('have.text', '他のサイトで開く');

        operations.listView.expandImageOptions();
        cy.get(datatest('toggle-export-page-numbers')).should('be.checked')
            .next('span').should('contain.text', 'ページ番号を表示');
        cy.get(datatest('toggle-export-comments')).should('be.checked')
            .next('span').should('contain.text', 'コメントを表示');
        cy.get(datatest('input-gif-frame-delay')).should('have.value', '500')
            .parent().should('contain.text', 'GIFの間隔').and('contain.text', 'ms/ページ');

        operations.listView.expandOtherSites();
        [
            ['btn-export-url', '共有URL', 'link'],
            ['btn-export-fumen-zui', '連続テト譜エディタ', 'open_in_new'],
            ['btn-export-external-site', '連続テト譜エディタ (LIST)', 'open_in_new'],
            ['btn-export-fumen-for-mobile', 'Fumen for mobile', 'open_in_new'],
            ['btn-export-harddrop', 'Hard Drop', 'open_in_new'],
            ['btn-export-tetgram-url', 'tetgram', 'open_in_new'],
        ].forEach(([button, label, icon]) => {
            cy.get(datatest(button)).scrollIntoView().should('be.visible').and('contain.text', label);
            cy.get(datatest(button)).find('.material-icons').should('contain.text', icon);
        });
        // tetgram の raw コピーは tetgram の行に並ぶ
        cy.get(datatest('btn-export-tetgram-url')).parent().find(datatest('btn-export-tetgram'))
            .should('contain.text', 'rawをコピー');
        cy.get(datatest('hint-tetgram-url')).should('not.exist');
        cy.get(datatest('badge-tetgram-raw-tree')).should('not.exist');
        cy.get(datatest('switch-shorten-urls')).should('not.be.checked')
            .next('span').should('contain.text', 'TinyURLで短縮する');

        cy.get(datatest('mdl-list-view-menu')).then(($modal) => {
            const ids = Array.from($modal[0].querySelectorAll('[datatest]'))
                .map(element => element.getAttribute('datatest'));
            expect(ids.indexOf('section-export')).to.be.lessThan(ids.indexOf('section-image'));
            expect(ids.indexOf('section-image')).to.be.lessThan(ids.indexOf('section-external'));
            expect(ids.indexOf('btn-export-fumen-for-mobile')).to.be.lessThan(ids.indexOf('btn-export-harddrop'));
            expect(ids.indexOf('btn-export-harddrop')).to.be.lessThan(ids.indexOf('btn-export-tetgram-url'));
            expect(ids.indexOf('btn-export-tetgram-url')).to.be.lessThan(ids.indexOf('btn-export-tetgram'));
            expect(ids.indexOf('btn-export-tetgram')).to.be.lessThan(ids.indexOf('switch-shorten-urls'));
        });

        // 折りたたみの開閉は次に開いたときも保つ。
        // cy.reload() だと URL の lng が落ちてブラウザの言語に戻るので、言語を指定して開き直す
        cy.get(datatest('btn-cancel')).click();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja', reload: true });
        operations.menu.export();
        cy.get(datatest('image-display-options')).should('have.attr', 'open');
        cy.get(datatest('section-external')).should('have.attr', 'open');
        cy.get(datatest('btn-cancel')).click();

        operations.menu.import();
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'import');
        cy.get(datatest('list-view-menu-title')).should('have.text', '取り込み');
        cy.get(datatest('btn-export-image')).should('not.exist');
        cy.get(datatest('scope-summary-all')).should('not.exist');
        cy.get(datatest('import-mode')).should('be.visible');
        cy.get(datatest('btn-import-mode-replace'))
            .should('contain.text', '置き換え')
            .and('have.attr', 'aria-checked', 'true');
        cy.get(datatest('btn-import-mode-add'))
            .should('contain.text', '末尾に追加')
            .and('have.attr', 'aria-checked', 'false');
        cy.get(datatest('section-read')).should('contain.text', 'クリップボードから');
        cy.get(datatest('btn-import'))
            .should('contain.text', 'クリップボードから置き換え')
            .and('have.class', 'btn')
            .find('.material-icons').should('contain.text', 'move_to_inbox');
        cy.get(datatest('section-import-image')).should('contain.text', '画像を確認して取り込む');
        cy.get(datatest('btn-import-image-confirm')).should('be.visible');
        cy.get(datatest('btn-import-image-file')).should('be.visible');
        cy.get(datatest('section-import-text')).should('contain.text', 'テキストから');
        cy.get(datatest('input-import-text')).should('be.visible').and('have.value', '');
        cy.get(datatest('btn-import-text'))
            .should('contain.text', 'テキストで置き換え')
            .and('have.class', 'disabled');
        cy.get(datatest('btn-import-mode-add')).click();
        cy.get(datatest('btn-import')).should('contain.text', 'クリップボードから末尾に追加');
        cy.get(datatest('btn-import-text')).should('contain.text', 'テキストを末尾に追加');
    });

    it('persists image metadata visibility and exposes it in tree export', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        operations.menu.export();
        operations.listView.setExportMetadata({ pageNumbers: false, comments: false });
        cy.get(datatest('btn-cancel')).click();

        // 再読み込み後は Reader に開く
        cy.reload();
        operations.menu.listScreen();
        operations.tree.enable();
        operations.listView.openExport();

        operations.listView.expandImageOptions();
        cy.get(datatest('toggle-export-page-numbers')).should('not.be.checked');
        cy.get(datatest('toggle-export-comments')).should('not.be.checked');
    });

    it('shows accurate page counts for the tree export scope', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        operations.editView.select('list');
        operations.tree.enable();

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        operations.listView.openExport();
        // ツリー有効時は題名の右に小さな範囲の切り替えを出し、ページ数は各選択肢に含める。
        // 下の操作ボタンと見分けられるよう、横いっぱいには広げない
        cy.get(datatest('scope-summary-all')).should('not.exist');
        cy.get(datatest('export-scope')).should('have.attr', 'aria-label', '書き出すページ')
            .and('have.attr', 'role', 'radiogroup');
        cy.get(datatest('list-view-menu-title')).then(($title) => {
            const title = $title[0].getBoundingClientRect();
            cy.get(datatest('export-scope')).should(($scope) => {
                const scope = $scope[0].getBoundingClientRect();
                expect(scope.left).to.be.greaterThan(title.right);
                expect(scope.top).to.be.lessThan(title.bottom);
            });
        });
        cy.get(datatest('export-scope')).then(($scope) => {
            cy.get(datatest('btn-copy-url')).parent().should(($row) => {
                expect($scope[0].getBoundingClientRect().width).to.be.lessThan($row[0].getBoundingClientRect().width);
            });
        });
        cy.get(datatest('btn-scope-all')).should('contain.text', 'すべて（3）');
        cy.get(datatest('btn-scope-left'))
            .should('contain.text', '選択まで（3）')
            .click();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('btn-scope-left')).should('have.attr', 'aria-checked', 'true')
            .and('have.css', 'background-color', 'rgb(255, 255, 255)');
        cy.get(datatest('btn-scope-all')).should('have.attr', 'aria-checked', 'false');
    });

    it('shows the tree notes on the tetgram buttons only while tree mode is enabled', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        operations.editView.select('list');
        operations.tree.enable();

        operations.listView.openExport();
        operations.listView.expandOtherSites();
        cy.get(datatest('btn-export-tetgram'))
            .find(datatest('badge-tetgram-raw-tree'))
            .should('contain.text', 'ツリー構造を含む');
        cy.get(datatest('hint-tetgram-url')).scrollIntoView()
            .should('be.visible')
            .and('contain.text', 'ツリー構造は含まれません');
    });

    it('imports tetgram RawData through the existing clipboard button', () => {
        const emptyPage = () => Array.from({ length: 22 }, () => Array(10).fill(0));
        const rawData = JSON.stringify({
            pages: [emptyPage()],
            comments: ['imported from tetgram'],
            actions: [null],
            listLayout: { perPage: { 0: { row: 'A', col: '1' } }, cols: 1 },
        });

        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.wait(300);
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: { readText: () => Promise.resolve(rawData) },
            });
        });

        operations.menu.import();
        cy.get(datatest('btn-import')).click();
        operations.tree.expectEnabled(true);
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
    });

    it('uses the modal tetgram RawData flows for short and long Ctrl+V', () => {
        const emptyPage = () => Array.from({ length: 22 }, () => Array(10).fill(0));
        const rawData = JSON.stringify({
            pages: [emptyPage()],
            comments: ['imported by shortcut'],
            actions: [null],
            listLayout: { perPage: {}, cols: 5 },
        });

        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: { readText: () => Promise.resolve(rawData) },
            });
        });

        cy.get('body')
            .trigger('keydown', { code: 'KeyV', ctrlKey: true, key: 'v' })
            .trigger('keyup', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.get(datatest('text-pages')).should('have.text', '2 / 2');

        cy.get('body').trigger('keydown', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.wait(550);
        cy.get('body').trigger('keyup', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.get(datatest('text-pages')).should('have.text', '1 / 1');
    });

    it('keeps the editor usable when a tetgram URL contains out-of-range field diffs', () => {
        const tetgramUrl = 'https://tetristemplate.info/tetgram/?d=v115%40A8uhAglA8uhAgl';

        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: { readText: () => Promise.resolve(tetgramUrl) },
            });
        });

        operations.menu.import();
        cy.get(datatest('btn-import')).click();
        cy.get(datatest('text-pages')).should('have.text', '1 / 2');
        cy.get(datatest('btn-next-page')).click();
        cy.get(datatest('text-pages')).should('have.text', '2 / 2');

        operations.mode.block.Gray();
        operations.mode.block.click(0, 0);
        operations.editView.select('list');
        cy.get(datatest('btn-list-view-export')).should('be.visible');
    });

    it('imports and appends directly from pasted text even when clipboard read is blocked', () => {
        const twoPageUrl = 'https://example.com/fumen/#?d=v115%40vhBzKJCsB';
        const onePageFumen = 'v115@vhAAgH';

        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: {
                    readText: () => Promise.reject(new Error('Permission denied')),
                },
            });
        });

        operations.menu.import();
        cy.get(datatest('btn-import-mode-replace')).click();
        cy.get(datatest('btn-import-text')).should('have.class', 'disabled');

        cy.get(datatest('input-import-text')).type(twoPageUrl, { delay: 0 });
        cy.get(datatest('btn-import-text')).should('not.have.class', 'disabled').click();
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        cy.get(datatest('text-pages')).should('have.text', '1 / 2');

        // Reopening starts with a clean textarea and allows appending without clipboard access.
        operations.menu.import();
        cy.get(datatest('input-import-text')).should('have.value', '');
        cy.get(datatest('btn-import-mode-add')).click();
        cy.get(datatest('input-import-text')).type(onePageFumen, { delay: 0 });
        cy.get(datatest('btn-import-text')).should('not.have.class', 'disabled').click();
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        cy.get(datatest('text-pages')).should('have.text', '3 / 3');
    });

    it('handles global paste on editor and populates the import textarea when the import modal is open', () => {
        const dispatchPaste = (win, text) => {
            const event = new win.Event('paste', { bubbles: true, cancelable: true });
            Object.defineProperty(event, 'clipboardData', {
                value: {
                    files: [],
                    items: [],
                    getData: format => (format === 'text' ? text : ''),
                },
            });
            win.document.dispatchEvent(event);
        };

        visit({ mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: {
                    readText: () => Promise.reject(new Error('Permission denied')),
                },
            });
        });

        // Real browser Ctrl+V fires keydown -> paste -> keyup; short press appends, long press replaces.
        cy.get('body').trigger('keydown', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.window().then((win) => {
            dispatchPaste(win, 'https://example.com/fumen/#?d=v115%40vhBzKJCsB');
        });
        cy.get('body').trigger('keyup', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.get(datatest('text-pages')).should('have.text', '2 / 3');

        cy.get('body').trigger('keydown', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.window().then((win) => {
            dispatchPaste(win, 'v115@vhAAgH');
        });
        cy.wait(550);
        cy.get('body').trigger('keyup', { code: 'KeyV', ctrlKey: true, key: 'v' });
        cy.get(datatest('text-pages')).should('have.text', '1 / 1');

        operations.menu.import();
        cy.window().then((win) => {
            dispatchPaste(win, 'https://example.com/fumen/#?d=v115%40vhBzKJCsB');
        });
        cy.get(datatest('input-import-text')).should('have.value', 'https://example.com/fumen/#?d=v115%40vhBzKJCsB');
        cy.get(datatest('btn-import-text')).should('not.have.class', 'disabled').click();
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        cy.get(datatest('text-pages')).should('have.text', '1 / 2');
    });

    it('previews PNG/GIF exports, adjusts options live, copies PNG, and downloads without closing', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });

        let copiedItems = [];
        const downloaded = [];
        cy.window().then((win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: {
                    write: cy.stub().callsFake((items) => {
                        copiedItems = items;
                        return Promise.resolve();
                    }).as('clipboardWrite'),
                },
            });
            if (typeof win.ClipboardItem !== 'function') {
                win.ClipboardItem = class {
                    constructor(items) {
                        this.items = items;
                        this.types = Object.keys(items);
                    }
                };
            }
            const origClick = win.HTMLAnchorElement.prototype.click;
            cy.stub(win.HTMLAnchorElement.prototype, 'click').callsFake(function stubbedClick() {
                if (this.download) {
                    downloaded.push({ download: this.download, href: this.href });
                    return;
                }
                origClick.call(this);
            });
        });

        operations.menu.export();
        cy.get(datatest('btn-export-image')).click();

        cy.get(datatest('mdl-image-preview')).should('be.visible');
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        cy.get(datatest('img-export-preview'))
            .should('be.visible')
            .and('have.attr', 'data-format', 'png')
            .and('have.attr', 'src')
            .and('match', /^data:image\/png;base64,/);

        // プレビューのオプションはデフォルト折りたたみ
        cy.get(datatest('image-preview-controls')).should('not.have.attr', 'open');
        cy.get(datatest('toggle-preview-page-numbers')).should('not.be.visible');

        // ズーム切替（ボタンと画像タップ）
        cy.get(datatest('image-preview-stage')).should('have.attr', 'data-zoom', 'fit');
        cy.get(datatest('btn-image-preview-zoom')).should('contain.text', '等倍表示').click();
        cy.get(datatest('image-preview-stage')).should('have.attr', 'data-zoom', 'actual');
        cy.get(datatest('btn-image-preview-zoom')).should('contain.text', '画面に収める');
        cy.get(datatest('img-export-preview')).click();
        cy.get(datatest('image-preview-stage')).should('have.attr', 'data-zoom', 'fit');

        // PNG コピーとダウンロードはモーダルを開いたまま維持する
        cy.get(datatest('btn-image-preview-copy')).should('not.be.disabled').click();
        cy.get('@clipboardWrite').should('have.been.calledOnce').then(() => {
            expect(copiedItems).to.have.length(1);
            expect(copiedItems[0].types).to.include('image/png');
        });
        cy.get(datatest('mdl-image-preview')).should('be.visible');

        cy.get(datatest('btn-image-preview-download')).click().then(() => {
            expect(downloaded).to.have.length(1);
            expect(downloaded[0].download).to.match(/^fumen_list_.*\.png$/);
        });
        cy.get(datatest('mdl-image-preview')).should('be.visible');

        // 折りたたみを展開してライブ設定変更（ページ番号・コメント）と GIF 切替
        cy.get(datatest('image-preview-controls-summary')).click();
        cy.get(datatest('image-preview-controls')).should('have.attr', 'open');
        cy.get(datatest('img-export-preview')).invoke('attr', 'data-revision').then((revBefore) => {
            cy.get(datatest('toggle-preview-page-numbers')).uncheck({ force: true });
            cy.get(datatest('img-export-preview')).should('not.have.attr', 'data-revision', revBefore);
        });

        cy.get(datatest('btn-preview-format-gif')).click();
        cy.get(datatest('img-export-preview'))
            .should('have.attr', 'data-format', 'gif')
            .and('have.attr', 'src')
            .and('match', /^blob:/);
        cy.get(datatest('btn-image-preview-copy')).should('be.disabled');
        cy.get(datatest('image-preview-gif-copy-hint')).should('be.visible');
        cy.get(datatest('input-preview-gif-delay')).should('be.visible').and('have.value', '500');

        cy.get(datatest('btn-image-preview-download')).click().then(() => {
            expect(downloaded).to.have.length(2);
            expect(downloaded[1].download).to.match(/^fumen_gif_.*\.gif$/);
        });

        // 書き出しに戻る: プレビューで変えた設定が書き出しモーダル側にも反映されている
        cy.get(datatest('btn-image-preview-back')).click();
        cy.get(datatest('mdl-image-preview')).should('not.exist');
        cy.get(datatest('mdl-list-view-menu')).should('be.visible').and('have.attr', 'data-menu', 'export');
        operations.listView.expandImageOptions();
        cy.get(datatest('toggle-export-page-numbers')).should('not.be.checked');

        // 展開状態は開き直し・リロード後も維持される
        cy.get(datatest('btn-cancel')).click();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja', reload: true });
        operations.menu.export();
        cy.get(datatest('btn-export-image')).click();
        cy.get(datatest('image-preview-controls')).should('have.attr', 'open');
        cy.get(datatest('btn-image-preview-close')).click();
        cy.get('.modal-overlay').should('not.exist');
    });

    it('switches Tree/List layout and scope live inside the image preview when tree mode is enabled', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        operations.editView.select('list');
        operations.tree.enable();

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);

        operations.listView.openExport();
        cy.get(datatest('btn-export-image')).click();

        cy.get(datatest('mdl-image-preview')).should('be.visible');
        cy.get(datatest('image-preview-controls')).should('not.have.attr', 'open');
        cy.get(datatest('image-preview-controls-summary')).click();
        cy.get(datatest('image-preview-controls')).should('have.attr', 'open');
        cy.get(datatest('image-preview-layout')).should('be.visible');
        cy.get(datatest('btn-preview-layout-tree')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-layout', 'tree');

        cy.get(datatest('btn-preview-layout-list')).click();
        cy.get(datatest('btn-preview-layout-list')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-layout', 'list');

        cy.get(datatest('btn-preview-layout-tree')).click();
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-layout', 'tree');

        // 選択まで に切り替えると Tree/List 切替は隠れ、すべて に戻すと Tree 選択が維持される
        cy.get(datatest('btn-preview-scope-left')).click();
        cy.get(datatest('image-preview-layout')).should('not.exist');
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-layout', 'list');

        cy.get(datatest('btn-preview-scope-all')).click();
        cy.get(datatest('image-preview-layout')).should('be.visible');
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-layout', 'tree');

        cy.get(datatest('btn-image-preview-close')).click();
        cy.get(datatest('mdl-image-preview')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
    });

    it('opens export image preview from Menu Image and allows selecting current page in options', () => {
        visit({ mode: 'edit', fumen: 'v115@vhBzKJCsB', lng: 'ja' });

        const downloaded = [];
        cy.window().then((win) => {
            const origClick = win.HTMLAnchorElement.prototype.click;
            cy.stub(win.HTMLAnchorElement.prototype, 'click').callsFake(function stubbedClick() {
                if (this.download) {
                    downloaded.push({ download: this.download, href: this.href });
                    return;
                }
                origClick.call(this);
            });
        });

        operations.menu.open();
        cy.get(datatest('btn-image-preview')).scrollIntoView().click();

        cy.get(datatest('mdl-image-preview')).should('be.visible');
        cy.get(datatest('btn-image-preview-back')).should('be.visible');
        cy.get(datatest('img-export-preview'))
            .should('be.visible')
            .and('have.attr', 'data-scope', 'all')
            .and('have.attr', 'src')
            .and('match', /^data:image\/png;base64,/);

        // オプション内で「現在のページ」を選択できる
        cy.get(datatest('image-preview-controls-summary')).click();
        cy.get(datatest('image-preview-scope')).should('be.visible');
        cy.get(datatest('btn-preview-scope-current')).should('contain.text', '現在のページ').click();
        cy.get(datatest('btn-preview-scope-current')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('img-export-preview')).should('have.attr', 'data-scope', 'current');

        cy.get(datatest('btn-image-preview-download')).click().then(() => {
            expect(downloaded).to.have.length(1);
            expect(downloaded[0].download).to.match(/^fumen_page_.*\.png$/);
        });

        cy.get(datatest('btn-image-preview-close')).click();
        cy.get(datatest('mdl-image-preview')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
    });

    it('imports a field image via file selection through the confirm/crop modal (append and replace)', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });

        operations.menu.import();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('input-import-image-file')).selectFile('cypress/fixtures/sample_field.png', { force: true });

        cy.get(datatest('mdl-image-import')).should('be.visible');
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        cy.get(datatest('image-import-status')).should('contain.text', '自動検出（5行）');
        cy.get(datatest('canvas-image-import-crop')).should('be.visible');
        cy.get(datatest('canvas-image-import-preview'))
            .should('be.visible')
            .and('have.attr', 'data-rows', '5')
            .invoke('attr', 'data-non-empty')
            .then((val) => {
                expect(Number(val)).to.be.greaterThan(15);
            });

        // Adjust row count down and reset back to Auto
        cy.get(datatest('btn-image-import-rows-dec')).click();
        cy.get(datatest('image-import-rows-value')).should('have.text', '4');
        cy.get(datatest('btn-image-import-auto')).click();
        cy.get(datatest('image-import-rows-value')).should('have.text', '5');

        // Confirm Append -> page count grows from 1 / 1 to 2 / 2
        cy.get(datatest('btn-image-import-append')).click();
        cy.get(datatest('mdl-image-import')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
        cy.get(datatest('text-pages')).should('have.text', '2 / 2');

        // Reopen via file selection and confirm Replace -> page count becomes 1 / 1
        operations.menu.import();
        cy.get(datatest('input-import-image-file')).selectFile('cypress/fixtures/sample_field.png', { force: true });
        cy.get(datatest('mdl-image-import')).should('be.visible');
        cy.get(datatest('btn-image-import-replace')).click();
        cy.get(datatest('mdl-image-import')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
        cy.get(datatest('text-pages')).should('have.text', '1 / 1');
    });
});

describe('Menu sheet', () => {
    const sectionOrder = [
        'menu-section-mode', 'menu-section-solve', 'menu-section-file', 'menu-section-view', 'menu-section-other',
    ];
    const removedButtons = [
        'btn-copy-fumen',
        'btn-open-fumen',
        'btn-append-fumen',
        'btn-page-slider',
        'btn-show-comment',
        'btn-comment-writable',
        'btn-comment-readonly',
    ];

    const assertMenuSheet = ({ thumbnails, thumbnailsDisabled = false }) => {
        operations.menu.open();
        cy.get('.bottom-sheet').should('be.visible').within(() => {
            cy.get('.modal-content').children().first()
                .should('have.text', 'Menu')
                .and('not.contain.text', '[build');
            cy.get('.modal-content').children().last()
                .should('have.attr', 'datatest', 'menu-build')
                .and('contain.text', 'build')
                .and('have.css', 'font-size', '12px');
            cy.get('.modal-content').children('[datatest]').then((children) => {
                const sections = children.toArray().map(child => child.getAttribute('datatest'))
                    .filter(name => sectionOrder.includes(name));
                expect(sections).to.deep.equal(sectionOrder);
            });
            cy.get(datatest('menu-section-mode-heading')).should('have.text', 'Screens');
            cy.get(datatest('menu-section-mode')).find(datatest('btn-input-screen')).should('exist');
            cy.get(datatest('menu-section-mode')).find(datatest('btn-replay-screen')).should('exist');
            cy.get(datatest('menu-section-solve-heading')).should('have.text', 'SOLVE');
            ['btn-menu-solve-ai', 'btn-menu-solve-pc', 'btn-menu-solve-cover'].forEach((name) => {
                cy.get(datatest('menu-section-solve')).find(datatest(name)).should('exist');
            });
            cy.get(datatest('menu-section-file-heading')).should('have.text', 'File');
            ['btn-new-fumen', 'btn-list-menu-import', 'btn-list-menu-export'].forEach((name) => {
                cy.get(datatest('menu-section-file')).find(datatest(name)).should('exist');
            });
            cy.get(datatest('menu-section-other-heading')).should('have.text', 'Other');
            ['btn-user-settings', 'btn-force-reload', 'btn-help', 'btn-release-notes'].forEach((name) => {
                cy.get(datatest('menu-section-other')).find(datatest(name)).should('exist');
            });
            cy.get(datatest('menu-section-other')).find(datatest('btn-manual')).closest('a')
                .should('have.attr', 'href', './manual/en/');
            removedButtons.forEach((name) => {
                cy.get(datatest(name)).should('not.exist');
            });
            cy.get(datatest('menu-section-file')).find(datatest('btn-image-preview'))
                .should('exist')
                .find('.material-icons').should('contain.text', 'image');
            ['btn-first-page', 'btn-last-page'].forEach((name) => {
                cy.get(datatest('menu-section-view')).find(datatest(name)).should('exist');
            });
            if (thumbnails) {
                cy.get(datatest('menu-section-view')).find(datatest('btn-page-strip'))
                    .should('exist')
                    .and(thumbnailsDisabled ? 'have.class' : 'not.have.class', 'disabled')
                    .find('.material-icons').should('contain.text', 'view_carousel');
            } else {
                cy.get(datatest('menu-section-view')).find(datatest('btn-page-strip')).should('not.exist');
            }
            cy.get(datatest('btn-new-fumen')).should('not.have.class', 'z-depth-1')
                .and('have.css', 'border-top-left-radius', '4px');
        });
        cy.get('.modal-overlay').last().click({ force: true });
        cy.get('.bottom-sheet').should('not.exist');
    };

    it('groups the buttons into screen, solve, file, view and other sections on every screen', () => {
        visit({ reload: true, mode: 'edit', fumen: 'v115@vhAAgH' });
        assertMenuSheet({ thumbnails: true, thumbnailsDisabled: true });

        visit({ reload: true, fumen: 'v115@vhBzKJCsB' });
        assertMenuSheet({ thumbnails: true, thumbnailsDisabled: false });

        visit({ reload: true, mode: 'edit', fumen: 'v115@vhAAgH' });
        operations.editView.select('list');
        cy.get(datatest('list-view-tools')).should('be.visible');
        assertMenuSheet({ thumbnails: false });
    });

    it('switches to INPUT mode and Replay from the Menu sheet', () => {
        cy.viewport(1000, 760);
        visit({ reload: true, mode: 'edit', fumen: 'v115@vhAAgH' });
        operations.menu.open();
        cy.get(datatest('btn-input-screen')).click();
        cy.get(datatest('piece-queue-hold')).should('be.visible');

        // INPUT 中は Menu から Edit へ戻せ、INPUT 自身は隠れる
        operations.menu.open();
        cy.get(datatest('btn-input-screen')).should('not.exist');
        cy.get(datatest('btn-writable')).click();
        cy.get(datatest('piece-queue-hold')).should('not.exist');

        operations.menu.open();
        cy.get(datatest('btn-input-screen')).then(([input]) => {
            cy.get(datatest('btn-replay-screen')).should(([replay]) => {
                expect(replay.getBoundingClientRect().top).to.be.closeTo(input.getBoundingClientRect().top, 1);
            });
        });
        cy.get(datatest('btn-replay-screen')).closest('a')
            .should('contain.text', 'TETR.IO Replay');
        cy.get(datatest('btn-replay-screen')).click();
        cy.get(datatest('replay-screen')).should('exist');
    });

    it('opens each SOLVE tool from the Menu sheet, switching to Edit when needed', () => {
        visit({ reload: true, mode: 'edit', fumen: 'v115@vhAAgH' });
        operations.menu.open();
        cy.get(datatest('btn-menu-solve-pc')).click();
        cy.get(datatest('mdl-pc-finder')).should('be.visible');
        cy.get(datatest('tab-solver-pc')).should('have.attr', 'aria-selected', 'true');
        cy.get('.modal-overlay').last().click({ force: true });
        cy.get(datatest('mdl-pc-finder')).should('not.exist');

        // Reader から開くと Edit に切り替わってから SOLVE が開く
        visit({ reload: true, fumen: 'v115@vhAAgH' });
        operations.menu.open();
        cy.get(datatest('btn-menu-solve-cover')).click();
        cy.get(datatest('mdl-cover-finder')).should('be.visible');
        cy.get(datatest('tab-solver-cover')).should('have.attr', 'aria-selected', 'true');
        cy.get(datatest('tab-solver-ai')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
        cy.get('.modal-overlay').last().click({ force: true });
        cy.get(datatest('mdl-cold-clear-menu')).should('not.exist');
        cy.get(datatest('btn-cold-clear')).should('exist');
    });

    it('marks unread release notes until they are opened', () => {
        // 初めての利用者には知らせない
        visit({ mode: 'edit' });
        cy.get(datatest('btn-open-menu')).should('be.visible');
        cy.get(datatest('btn-open-menu-badge')).should('not.exist');

        // この機能が入る前からの利用者: 保存済みのデータがあり、既読の記録がない
        cy.window().then((win) => {
            win.localStorage.clear();
            win.localStorage.setItem('user-settings@1', '{}');
        });
        cy.reload();
        cy.get(datatest('btn-open-menu-badge')).should('be.visible');
        operations.menu.open();
        cy.get(datatest('btn-release-notes-badge')).scrollIntoView().should('be.visible');
        cy.get(datatest('btn-release-notes')).click();

        cy.get(datatest('mdl-release-notes')).should('be.visible').within(() => {
            cy.get(datatest('release-note')).should('have.length.within', 1, 10);
            cy.get(datatest('release-note-date')).first().should('be.visible')
                .invoke('text').should('match', /^\d{4}-\d{2}-\d{2}$/);
        });
        cy.get(datatest('link-release-notes-all')).should('have.attr', 'href')
            .and('match', /^\.\/release-notes\/(en\/)?$/);
        cy.get(datatest('btn-release-notes-close')).click();
        cy.get(datatest('mdl-release-notes')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
        cy.get(datatest('btn-open-menu-badge')).should('not.exist');

        // 読んだことは再読み込みしても残り、いつでも読み返せる
        cy.reload();
        cy.get(datatest('btn-open-menu')).should('be.visible');
        cy.get(datatest('btn-open-menu-badge')).should('not.exist');
        operations.menu.releaseNotes();
        cy.get('.modal-overlay').last().click({ force: true });
        cy.get(datatest('mdl-release-notes')).should('not.exist');
    });

    it('offers TETR.IO Replay (.ttrm) from the Import modal as well', () => {
        visit({ reload: true, mode: 'edit', fumen: 'v115@vhAAgH' });
        cy.get(datatest('btn-editor-import')).click();
        cy.get(datatest('section-import-replay')).should('be.visible')
            .and('contain.text', 'TETR.IO Replay');
        cy.get(datatest('btn-import-replay')).click();
        cy.get(datatest('replay-screen')).should('exist');
    });
});
