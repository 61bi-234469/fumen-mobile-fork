import { block, Color, datatest, emptyPagesFumen, visit } from '../support/common';
import { operations } from '../support/operations';

// エディットモード左サイドパネル（リスト/ツリー）
// デフォルトの viewport はモバイル相当 (375x667) のため、PC 相当に広げてから検証する。
describe('Editor side panel', () => {
    it('refreshes list thumbnails after editing the current page', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I' });
        operations.editorPanel.enable();

        cy.get(datatest('list-view-item-0')).find('img').invoke('attr', 'src').then((before) => {
            operations.mode.piece.open();
            operations.mode.piece.resetPiece();
            cy.get(datatest('list-view-item-0')).find('img').should(($thumbnail) => {
                expect($thumbnail.attr('src')).not.to.equal(before);
            });
        });
    });

    it('restores list thumbnails on undo', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I' });
        operations.editorPanel.enable();

        cy.get(datatest('list-view-item-0')).find('img').invoke('attr', 'src').then((before) => {
            operations.mode.piece.open();
            operations.mode.piece.resetPiece();
            cy.get(datatest('list-view-item-0')).find('img').should(($thumbnail) => {
                expect($thumbnail.attr('src')).not.to.equal(before);
            });

            operations.mode.tools.undo();
            cy.get(datatest('list-view-item-0')).find('img').should(($thumbnail) => {
                expect($thumbnail.attr('src')).to.equal(before);
            });
        });
    });

    it('resizes from the divider, persists the width, and resets to automatic width', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false });
        operations.editorPanel.enable();

        cy.get(datatest('editor-side-panel')).then(($panel) => {
            const automaticWidth = $panel[0].getBoundingClientRect().width;
            const dividerX = $panel[0].getBoundingClientRect().right;
            const resizedWidth = automaticWidth - 180;

            cy.get(datatest('editor-side-panel-resize-handle'))
                .trigger('mousedown', { button: 0, clientX: dividerX, force: true });
            cy.document().trigger('mousemove', { clientX: dividerX - 180, force: true });
            cy.document().trigger('mouseup', { clientX: dividerX - 180, force: true });

            cy.get(datatest('editor-side-panel')).should(($resizedPanel) => {
                expect($resizedPanel[0].getBoundingClientRect().width).to.be.closeTo(resizedWidth, 1);
            });

            visit({ mode: 'edit', mobile: false, reload: true });
            cy.get(datatest('editor-side-panel')).should(($persistedPanel) => {
                expect($persistedPanel[0].getBoundingClientRect().width).to.be.closeTo(resizedWidth, 1);
            });

            cy.get(datatest('editor-side-panel-resize-handle')).dblclick({ force: true });
            cy.get(datatest('editor-side-panel')).should(($resetPanel) => {
                expect($resetPanel[0].getBoundingClientRect().width).to.be.closeTo(automaticWidth, 1);
            });
        });
    });

    it('is hidden by default, toggles via user settings, persists, and auto-hides on narrow widths', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false });

        // デフォルト OFF: パネルは存在しない
        cy.get(datatest('editor-side-panel')).should('not.exist');

        // ナビゲータ上部の切替で ON にするとパネルが表示される
        operations.editorPanel.enable();
        cy.get(datatest('editor-side-panel')).should('be.visible');
        cy.get(datatest('editor-panel-tab-list')).should('be.visible');
        cy.get(datatest('editor-panel-tab-tree')).should('be.visible');

        // リロード後も ON が維持される (localStorage)
        visit({ mode: 'edit', mobile: false, reload: true });
        cy.get(datatest('editor-side-panel')).should('be.visible');

        // 幅が閾値 (1024px) 未満になると自動非表示、戻すと再表示
        cy.viewport(900, 700);
        cy.get(datatest('editor-side-panel')).should('not.exist');
        cy.viewport(1280, 800);
        cy.get(datatest('editor-side-panel')).should('be.visible');

        // OFF に戻すとパネルが消える
        operations.editorPanel.disable();
        cy.get(datatest('editor-side-panel')).should('not.exist');
    });

    it('keeps the board beside the panel and the pinned UTILS window right of the rail', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, lng: 'en' });
        operations.editorPanel.enable();

        cy.get(datatest('editor-side-panel')).then(($panel) => {
            const automaticWidth = $panel[0].getBoundingClientRect().width;

            operations.mode.utils.open();
            cy.get(datatest('btn-utils-pin')).click();
            cy.get(datatest('overlay-backdrop-pinned')).should('exist');

            // ピン留め中の窓の列を空けるため、自動幅のパネルが縮む
            cy.get(datatest('editor-side-panel')).should(($narrowed) => {
                expect($narrowed[0].getBoundingClientRect().width).to.be.lessThan(automaticWidth - 150);
            });
        });

        cy.get(datatest('editor-side-panel')).then(($panel) => {
            const panelRight = $panel[0].getBoundingClientRect().right;
            cy.get(datatest('editor-field-frame')).should(($field) => {
                // 盤面はパネルのすぐ右に寄る（中央寄せの空白を作らない）
                expect($field[0].getBoundingClientRect().left - panelRight).to.be.closeTo(16, 2);
            });
        });
        // 下部の undo〜＋ の群は盤面の中心の下にそろう
        cy.get(datatest('editor-field-frame')).then(($field) => {
            const field = $field[0].getBoundingClientRect();
            cy.get(datatest('btn-undo')).then(($undo) => {
                cy.get(datatest('btn-insert-page')).should(($add) => {
                    const groupCenter = ($undo[0].getBoundingClientRect().left
                        + $add[0].getBoundingClientRect().right) / 2;
                    expect(groupCenter).to.be.closeTo(field.left + field.width / 2, 1);
                });
            });
        });
        cy.get(datatest('editor-rail')).then(($rail) => {
            const railRight = $rail[0].getBoundingClientRect().right;
            cy.get(datatest('overlay-utils')).should(($overlay) => {
                const rect = $overlay[0].getBoundingClientRect();
                expect(rect.left).to.be.greaterThan(railRight);
                expect(rect.right).to.be.at.most(1280);
            });
        });

        // ピンを外すと列の確保をやめ、パネルは自動幅に戻る
        cy.get(datatest('btn-utils-pin')).click();
        cy.get(datatest('btn-inspector-close')).click({ force: true });
        cy.get(datatest('overlay-utils')).should('not.exist');
    });

    it('narrows the panel so the INPUT layout keeps its NEXT column on screen', () => {
        cy.viewport(1024, 768);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, lng: 'en' });
        operations.editorPanel.enable();

        cy.get(datatest('editor-field-frame')).then(($paintField) => {
            const paintFieldWidth = $paintField[0].getBoundingClientRect().width;
            operations.mode.piece.openWithQueues();

            cy.get(datatest('piece-queue-next')).should(($next) => {
                expect($next[0].getBoundingClientRect().right).to.be.at.most(1024);
            });
            // 列の分だけパネルが縮み、盤面の大きさは PAINT と変わらない
            cy.get(datatest('editor-field-frame')).should(($field) => {
                expect($field[0].getBoundingClientRect().width).to.be.closeTo(paintFieldWidth, 1);
            });
        });
    });

    it('hides the top control on mobile', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();

        visit({ mode: 'edit', mobile: true, lng: 'en' });
        cy.get(datatest('navigator-side-panel-toggle')).should('not.exist');
    });

    it('toggles the side panel from the top control in the editor', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();

        visit({ mode: 'edit', mobile: false, lng: 'en' });
        cy.get(datatest('navigator-side-panel-toggle')).should('have.text', 'Show side panel').click();
        cy.get(datatest('editor-side-panel')).should('be.visible');
        cy.get(datatest('navigator-side-panel-toggle')).should('have.text', 'Hide side panel').click();
        cy.get(datatest('editor-side-panel')).should('not.exist');
    });

    it('enters the editor with the side panel from the reader', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();

        visit({ mobile: false, lng: 'en' });
        cy.get(datatest('navigator-side-panel-toggle')).should('have.text', 'Show side panel').click();
        cy.get(datatest('editor-side-panel')).should('be.visible');
    });

    it('closes view settings when switching between the editor and full-screen list', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, lng: 'en' });
        operations.editorPanel.enable();

        cy.get(datatest('btn-view-settings')).click();
        cy.get(datatest('btn-view-zoom-reset')).should('be.visible');
        cy.get('body')
            .trigger('keydown', { code: 'Tab', key: 'Tab' })
            .trigger('keyup', { code: 'Tab', key: 'Tab' });

        cy.get(datatest('list-view-tools')).should('be.visible');
        cy.get(datatest('btn-view-zoom-reset')).should('not.exist');

        cy.get(datatest('btn-view-settings')).click();
        cy.get(datatest('btn-view-zoom-reset')).should('be.visible');
        cy.get('body')
            .trigger('keydown', { code: 'KeyH', key: 'h' })
            .trigger('keyup', { code: 'KeyH', key: 'h' });

        cy.get(datatest('editor-side-panel')).should('be.visible');
        cy.get(datatest('btn-view-zoom-reset')).should('not.exist');
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('tray-piece-grid')).should('be.visible');
    });

    it('list tab: jumps to the clicked page, syncs comment edits, and reorders by drag & drop', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I' });

        operations.editorPanel.enable();
        cy.get(datatest('editor-side-panel')).should('be.visible');

        // パネルが広いときも通常のリストビューと同じ最大160pxのカードを
        // 折り返して並べ、2列へ引き伸ばさない。
        cy.get(datatest('list-view-item-0')).then(($first) => {
            const firstRect = $first[0].getBoundingClientRect();
            expect(firstRect.width).to.be.closeTo(160, 1);
            cy.get(datatest('list-view-item-2')).should(($third) => {
                expect($third[0].getBoundingClientRect().top).to.be.closeTo(firstRect.top, 1);
            });
        });

        // 現在ページのハイライトが表示される (初期は 1 ページ目)
        cy.get(datatest('list-view-item-0'))
            .should('have.css', 'border-top-color', 'rgb(37, 99, 235)');

        // ページ番号クリックで盤面がジャンプする（画面遷移しない）
        cy.get(datatest('list-view-item-2')).contains('#3').click();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '3 / 6');
        cy.get(datatest('editor-side-panel')).should('be.visible');
        cy.get(datatest('list-view-item-2'))
            .should('have.css', 'border-top-color', 'rgb(37, 99, 235)');

        // 現在ページのコメント編集がエディタ下部のコメント欄に反映される
        operations.mode.comment.open();
        cy.get(datatest('list-view-item-2')).find('textarea').type('hello', { force: true });
        cy.get(datatest('text-comment')).should('have.value', 'hello');

        // D&D 並べ替え: 1 ページ目を 3 ページ目の後ろへ移動
        // (各 trigger 後は再レンダリング済みの UI を should で待ってから次へ進める)
        const dataTransfer = new DataTransfer();
        cy.get(datatest('list-view-item-0')).trigger('dragstart', { dataTransfer, force: true });
        cy.get(datatest('list-view-item-0')).should('have.css', 'opacity', '0.5');
        cy.get(datatest('list-view-item-2')).trigger('dragover', 'right', { dataTransfer, force: true });
        cy.get(datatest('list-view-item-3')).find(datatest('drop-indicator-left')).should('exist');
        cy.get(datatest('list-view-item-2')).trigger('drop', { dataTransfer, force: true });
        cy.get(datatest('list-view-item-0')).trigger('dragend', { force: true });

        // 移動先 (index 2) が現在ページになる
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '3 / 6');
        // 元の 1 ページ目 (コメントなし) が 3 番目に移動し、'hello' は 2 番目に繰り上がる
        cy.get(datatest('list-view-item-1')).find('textarea').should('have.value', 'hello');
        cy.get(datatest('list-view-item-2')).find('textarea').should('have.value', '');
    });

    it('tree tab: enables tree mode, inserts/deletes nodes with undo toast, and jumps by node click', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhAAgH' });

        operations.editorPanel.enable();
        operations.editorPanel.selectTab('tree');

        // ツリー管理が OFF のときは案内と ON ボタンが表示される
        operations.tree.enableFromIntro();
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
        // サイドパネルの表示設定にもツリー管理のスイッチがある
        operations.tree.expectEnabled(true);

        cy.get(datatest('btn-tree-scope-chip'))
            .should('have.text', 'Move/Delete: Node only ▼')
            .and('not.contain', 'Target:')
            .click();
        cy.get(datatest('tree-scope-popover-title')).should('have.text', 'Move/Delete');
        cy.get(datatest('tree-scope-option-node')).click();

        // INSERT ボタンでノードを 2 つ追加
        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '3 / 3');

        // ノード本体の選択はアクティブ状態だけでなく、エディタのページと盤面も切り替える。
        cy.get('[datatest^="tree-node-"]').first().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 3');

        // エディタ側でページを送ると、対応するツリーノードもアクティブになる。
        cy.get(datatest('btn-next-page')).click();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '2 / 3');
        cy.get('[datatest^="tree-node-"]').eq(1).find('rect[fill="#EFF6FF"]').should('exist');

        // ノードのページ番号クリックで盤面がジャンプする（画面遷移しない）
        cy.get('[datatest^="tree-page-link-"]').first().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 3');
        cy.get(datatest('editor-side-panel')).should('be.visible');

        // 削除 + Undo トースト
        cy.get('[datatest^="btn-tree-node-delete-"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('[datatest="btn-tree-delete-undo"]').click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // 表示設定ポップオーバーのズームスライダーで拡縮でき、100%付近でスナップする
        cy.get(datatest('btn-view-settings')).click();
        cy.get(datatest('btn-view-zoom-reset')).should('have.text', '100%');
        cy.get(datatest('range-view-zoom'))
            .invoke('val', 150).trigger('input');
        cy.get(datatest('btn-view-zoom-reset')).should('have.text', '150%');
        cy.get(datatest('range-view-zoom'))
            .invoke('val', 105).trigger('input');
        cy.get(datatest('btn-view-zoom-reset')).should('have.text', '100%');
        cy.get(datatest('btn-view-zoom-reset')).click();
        cy.get(datatest('btn-view-zoom-reset')).should('have.text', '100%');
        cy.get(datatest('btn-view-settings')).click();

        // リストタブへ戻ると、ツリーモード中は並べ替え不可のままリストが表示される
        operations.editorPanel.selectTab('list');
        cy.get(datatest('list-view-item-0')).should('exist');
    });

    it('settles a completed COMP before tree page creation and page navigation', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhAAgH' });

        operations.editorPanel.enable();
        operations.editorPanel.selectTab('tree');
        operations.tree.enableFromIntro();

        operations.mode.block.open();
        operations.mode.block.Completion();
        [5, 6, 7, 8].forEach(y => operations.mode.block.click(4, y));

        [5, 6, 7, 8].forEach(y => {
            cy.get(block(4, y)).should('have.attr', 'color', Color.I.Highlight2);
        });
        [0, 1, 2, 3].forEach(y => {
            cy.get(block(4, y)).should('have.attr', 'color', Color.Empty.Normal);
        });

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '2 / 2');
        [5, 6, 7, 8].forEach(y => {
            cy.get(block(4, y)).should('have.attr', 'color', Color.I.Normal);
        });

        cy.get('[datatest^="tree-node-"]').first().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 2');
        [5, 6, 7, 8].forEach(y => {
            cy.get(block(4, y)).should('have.attr', 'color', Color.I.Normal);
        });
    });

    it('settles a moved SELECT range before tree page creation', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhAAgH' });

        operations.editorPanel.enable();
        operations.editorPanel.selectTab('tree');
        operations.tree.enableFromIntro();

        operations.mode.block.T();
        operations.mode.block.click(1, 1);
        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 4, y: 5 });
        cy.get(block(4, 5)).should('have.attr', 'color', Color.T.Normal);

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '2 / 2');
        cy.get(block(1, 1)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(block(4, 5)).should('have.attr', 'color', Color.T.Normal);
    });

    it('settles a dragged SELECT part before tree page creation', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: 'v115@vhAAgH' });

        operations.editorPanel.enable();
        operations.editorPanel.selectTab('tree');
        operations.tree.enableFromIntro();

        operations.mode.block.T();
        operations.mode.block.click(1, 1);
        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-i')).click();
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);
        operations.mode.block.drag({ x: 4, y: 3 }, { x: 6, y: 5 });
        cy.get(block(6, 5)).should('have.attr', 'color', Color.T.Normal);

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '2 / 2');
        cy.get(block(1, 1)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(6, 5)).should('have.attr', 'color', Color.T.Normal);
    });
});

// List のグリッド：中央揃え、拡大時に左端が見えること、浮きボタンとの重なり、カードの見た目
describe('List grid', () => {
    // カード → グリッド → スクロールする入れ物
    const gridContainer = () => cy.get(datatest('list-view-item-0')).parent().parent();

    const setZoom = (percent) => {
        cy.get(datatest('btn-view-settings')).click();
        cy.get(datatest('range-view-zoom')).invoke('val', percent).trigger('input');
        cy.get(datatest('btn-view-zoom-reset')).should('have.text', `${percent}%`);
        cy.get(datatest('btn-view-settings')).click();
    };

    const assertCardsInside = ({ centered }) => {
        gridContainer().should(([container]) => {
            const rect = container.getBoundingClientRect();
            const innerLeft = rect.left + 10;
            const innerRight = rect.left + container.clientWidth - 10;
            const cards = Array.from(container.querySelectorAll('[datatest^="list-view-item-"]'))
                .map(card => card.getBoundingClientRect());
            const firstRow = cards.filter(card => Math.abs(card.top - cards[0].top) < 1);
            const left = Math.min(...firstRow.map(card => card.left));
            const right = Math.max(...firstRow.map(card => card.right));
            // 左端は必ず見える
            expect(left).to.be.at.least(innerLeft - .5);
            if (centered) {
                expect(right).to.be.at.most(innerRight + .5);
                expect(Math.abs((left - innerLeft) - (innerRight - right))).to.be.at.most(2);
            } else {
                // 内側の幅より広いカードは左揃えのまま、右側だけが切れる
                expect(cards[0].width).to.be.greaterThan(innerRight - innerLeft);
                expect(left).to.be.closeTo(innerLeft, .5);
            }
        });
    };

    it('centers the full-screen grid and keeps the last row above the undo button', () => {
        cy.viewport(375, 667);
        cy.clearLocalStorage();
        visit({ mode: 'edit', fumen: emptyPagesFumen(21) });
        operations.editView.select('list');
        cy.get(datatest('list-view-item-20')).should('exist');

        assertCardsInside({ centered: true });
        setZoom(50);
        assertCardsInside({ centered: true });
        setZoom(100);
        assertCardsInside({ centered: true });

        cy.get(datatest('list-view-item-0')).contains('#1').should(([badge]) => {
            expect(getComputedStyle(badge).textDecorationLine).to.equal('none');
            expect(getComputedStyle(badge).backgroundColor).to.equal('rgb(227, 232, 238)');
        });
        cy.get(datatest('list-view-item-0')).find('textarea')
            .should('have.css', 'resize', 'none')
            .and('have.attr', 'placeholder', 'Comment');

        gridContainer().scrollTo('bottom');
        cy.get(datatest('btn-undo')).parent().then(([pill]) => {
            cy.get(datatest('list-view-item-20')).should(([card]) => {
                expect(card.getBoundingClientRect().bottom).to.be.at.most(pill.getBoundingClientRect().top);
            });
        });
    });

    it('keeps the left edge of oversized cards visible in the side panel', () => {
        cy.viewport(1280, 800);
        cy.clearLocalStorage();
        visit({ mode: 'edit', mobile: false, fumen: emptyPagesFumen(30) });
        operations.editorPanel.enable();
        cy.get(datatest('list-view-item-0')).should('exist');
        assertCardsInside({ centered: true });

        setZoom(300);
        [280, 320].forEach((width) => {
            cy.get(datatest('editor-side-panel')).then(([panel]) => {
                const rect = panel.getBoundingClientRect();
                cy.get(datatest('editor-side-panel-resize-handle'))
                    .trigger('mousedown', { button: 0, clientX: rect.right, force: true });
                cy.document().trigger('mousemove', { clientX: rect.left + width, force: true });
                cy.document().trigger('mouseup', { clientX: rect.left + width, force: true });
            });
            cy.get(datatest('editor-side-panel')).should(([panel]) => {
                expect(panel.getBoundingClientRect().width).to.be.closeTo(width, 1);
            });
            gridContainer().should(([container]) => {
                expect(container.scrollHeight).to.be.greaterThan(container.clientHeight);
            });
            assertCardsInside({ centered: false });
        });
    });
});

