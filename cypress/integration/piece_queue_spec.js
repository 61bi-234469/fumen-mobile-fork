import { block, Color, datatest, mino, Piece, Rotation, visit } from '../support/common';
import { operations } from '../support/operations';

describe('PIECE queues', () => {
    beforeEach(() => cy.clearLocalStorage());

    it('shows Hold and nearest-first NEXT only in the play layout', () => {
        cy.viewport(375, 667);
        visit({ mode: 'edit' });

        cy.get(datatest('piece-queue-hold')).should('not.exist');
        cy.get(datatest('piece-queue-next')).should('not.exist');
        cy.get(datatest('piece-queue-infinite')).should('not.exist');

        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('T:IOTLJ').blur();
        cy.get(datatest('btn-piece-mode')).click();

        // 初期レイアウトは通常（パレット表示）。キューはPlayを押すまで出ない。
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'select');
        cy.get(datatest('piece-queue-hold')).should('not.exist');
        operations.mode.piece.layout('play');
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');

        cy.get(datatest('piece-queue-hold'))
            .should('be.visible')
            .and('have.attr', 'data-piece', 'T');
        // キュー列は盤面幅に対して他クライアントと同等の比率を保つ
        cy.get(`${datatest('editor-field-frame')},${datatest('piece-queue-hold')},`
            + `${datatest('piece-queue-next')}`).then(elements => {
            const field = elements.filter(datatest('editor-field-frame'))[0].getBoundingClientRect();
            [datatest('piece-queue-hold'), datatest('piece-queue-next')].forEach(selector => {
                const column = elements.filter(selector)[0].getBoundingClientRect();
                expect(column.width).to.be.at.least(66);
                expect(column.width / field.width).to.be.at.least(0.28);
            });
        });
        cy.get(datatest('piece-queue-next-0')).then(row => {
            expect(row[0].getBoundingClientRect().height).to.be.at.least(40);
        });
        ['I', 'O', 'T', 'L', 'J'].forEach((piece, index) => {
            cy.get(datatest(`piece-queue-next-${index}`))
                .should('be.visible')
                .and('have.attr', 'data-piece', piece);
        });
        cy.get(datatest('piece-queue-infinite')).should('be.visible').and('contain.text', '∞ 7bag');
        cy.get(datatest('piece-queue-infinite-checkbox'))
            .should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox'))
            .should('be.disabled')
            .and('have.attr', 'aria-pressed', 'false')
            .and('contain.text', '7bag gray');
        cy.get(datatest('piece-queue-infinite')).then(toggle => {
            const toggleRect = toggle[0].getBoundingClientRect();
            const checkboxRect = toggle.find(datatest('piece-queue-infinite-checkbox'))[0].getBoundingClientRect();
            const textRect = toggle.find(datatest('piece-queue-infinite-text'))[0].getBoundingClientRect();
            expect(Math.abs((checkboxRect.top + checkboxRect.bottom) / 2
                - (textRect.top + textRect.bottom) / 2)).to.be.lessThan(2);
            expect(textRect.right).to.be.at.most(toggleRect.right);
            expect(toggle[0].scrollWidth).to.be.at.most(Math.ceil(toggleRect.width));
        });
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
        // 操作重視はミノ選択セルを持たず、盤面リセットだけを残す
        ['btn-piece-i', 'btn-piece-t', 'btn-piece-inference', 'btn-piece-empty', 'btn-piece-gray',
            'btn-insert-new-page', 'btn-insert-from-clipboard', 'btn-copy-to-clipboard', 'btn-cut-page',
            'btn-editor-import', 'btn-editor-export', 'btn-utils-mode', 'btn-flags-mode'].forEach(selector => {
            cy.get(datatest(selector)).should('not.exist');
        });
        cy.get(datatest('btn-piece-reset')).should('be.visible').and('contain.text', 'RESET');
        cy.get(datatest('btn-editor-user-settings')).should('be.visible');
    });

    it('shows the PAINT-like rail and keeps the board size in the select layout', () => {
        cy.viewport(375, 667);
        visit({ mode: 'edit' });

        cy.get(datatest('editor-field-frame')).then(paintField => {
            const paint = paintField[0].getBoundingClientRect();
            cy.get(datatest('btn-piece-mode')).click();

            cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'select');
            cy.get(datatest('editor-field-frame')).then(pieceField => {
                const piece = pieceField[0].getBoundingClientRect();
                ['width', 'height', 'top'].forEach(dimension => {
                    expect(piece[dimension]).to.be.closeTo(paint[dimension], 1);
                });
            });
        });

        ['piece-queue-hold', 'piece-queue-next', 'piece-queue-infinite'].forEach(selector => {
            cy.get(datatest(selector)).should('not.exist');
        });
        ['btn-editor-import', 'btn-editor-export', 'btn-insert-new-page', 'btn-insert-from-clipboard',
            'btn-copy-to-clipboard', 'btn-cut-page', 'btn-utils-mode',
            'btn-piece-i', 'btn-piece-t', 'btn-piece-empty', 'btn-piece-gray',
            'btn-piece-palette-spacer'].forEach(selector => {
            cy.get(datatest(selector)).should('be.visible');
        });
        ['btn-piece-inference', 'btn-piece-reset'].forEach(selector => {
            cy.get(datatest(selector)).should('not.exist');
        });
    });

    it('keeps the queue contents across a layout round trip', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T](I)OLJ').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');

        operations.mode.piece.layout('select');
        cy.get(datatest('piece-queue-next')).should('not.exist');
        operations.mode.piece.layout('play');
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[T](I)OLJ');

        // リロード後もINPUTセルはPAINTから直接操作重視へ入る
        cy.reload();
        cy.get(datatest('btn-piece-layout')).click();
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
        cy.get(datatest('piece-queue-next')).should('be.visible');

        // Play中のPIECEも通常PIECEへの対等な直接入口
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'select');
        cy.get(datatest('piece-queue-next')).should('not.exist');
        cy.get(datatest('btn-piece-t')).should('be.visible');
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('btn-piece-layout')).should('have.attr', 'aria-pressed', 'false');
    });

    it('enters the play layout from PAINT with a single tap', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('T:IO').blur();

        cy.get(datatest('btn-piece-layout')).click();

        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('btn-piece-layout')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('tray-piece-harddrop')).should('be.visible');
    });

    it('toggles infinite 7bag separately from the NEXT settings button', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
        operations.mode.piece.openWithQueues();

        operations.mode.piece.toggleInfiniteQueue();
        cy.get(datatest('piece-queue-infinite-checkbox'))
            .should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('mdl-input-window')).should('not.exist');

        operations.mode.piece.toggleInfiniteQueue();
        cy.get(datatest('piece-queue-infinite-checkbox'))
            .should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
    });

    it('toggles seven-bag gray only on the rail, keeps it while infinite 7bag is off, and persists it', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.openWithQueues();

        // ∞7bagがOFFの間は触れず、設定値(既定OFF)だけが表示される
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox'))
            .should('be.disabled')
            .and('have.attr', 'aria-pressed', 'false');

        operations.mode.piece.toggleInfiniteQueue();
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox')).should('not.be.disabled');
        operations.mode.piece.toggleSevenBagGray();
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox'))
            .should('have.attr', 'aria-pressed', 'true');

        // ∞7bagをOFFに戻しても設定値は残る
        operations.mode.piece.toggleInfiniteQueue();
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox'))
            .should('be.disabled')
            .and('have.attr', 'aria-pressed', 'true');

        // 保存されて再読み込み後も残る
        visit({ mode: 'edit', reload: true });
        operations.mode.piece.openWithQueues();
        cy.get(datatest('piece-queue-seven-bag-gray-checkbox'))
            .should('have.attr', 'aria-pressed', 'true');
    });

    it('keeps the field focused when toggling infinite 7bag', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        cy.get('#field-top').focus();

        operations.mode.piece.toggleInfiniteQueue();

        cy.get('#field-top').should('be.focused');
        cy.get('body').trigger('keydown', { code: 'ArrowLeft' });
        cy.get('body').trigger('keyup', { code: 'ArrowLeft' });
        mino(Piece.T, Rotation.Spawn)(3, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('hides the comment input while the context tray is shown and restores its value', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('kept comment').blur();
        cy.get(datatest('btn-piece-mode')).click();

        cy.get(datatest('tray-context')).should('be.visible');
        cy.get(datatest('text-comment')).should('not.exist');

        // PAINT is the explicit exit from the direct PIECE/Play entries.
        cy.get(datatest('btn-paint-mode')).click();
        // PAINTを再度押すと従来どおりトレイを閉じる。
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('tray-context')).should('not.exist');
        cy.get(datatest('text-comment')).should('have.value', 'kept comment');
    });

    it('opens the queue modal and commits edits to the page comment', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('T:IO').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');
        cy.get(datatest('btn-piece-queue-add-Z')).click();
        operations.inputWindow.close();

        // 閉じるときにカレントが空ならNEXT先頭 (I) を繰り上げるため、残るNEXTはO・Z。
        cy.get(datatest('piece-queue-next-1')).should('have.attr', 'data-piece', 'Z');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[T](I)OZ');
    });

    it('pulls the NEXT head into an empty current when the queue modal closes', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T]()SZ').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');
        operations.inputWindow.close();

        // 繰り上げたカレントは盤面にもスポーンされ、そのままINPUTを続けられる
        cy.get(datatest('img-rotation-spawn')).should('be.visible');
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'Z');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[T](S)Z');
    });

    it('keeps an empty current when the NEXT queue is also empty', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T]()').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');
        operations.inputWindow.close();

        cy.get(datatest('img-rotation-empty')).should('be.visible');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[T]()');
    });

    it('ignores a touch click retargeted to NEXT after a piece transition', () => {
        cy.viewport(375, 667);
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)I').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        cy.get(datatest('tray-piece-harddrop'))
            .trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 })
            .trigger('pointerup', { pointerId: 1, pointerType: 'touch', button: 0, force: true });
        cy.get(datatest('text-pages')).should('contain', '2 / 2');

        // Mobile browsers can retarget only the synthesized click after the
        // pointerdown action has replaced the page beneath the finger.
        cy.get(datatest('piece-queue-next'))
            .trigger('click', { detail: 1, pointerType: 'touch' });
        cy.get(datatest('mdl-input-window')).should('not.exist');

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');
    });

    it('focuses the modal section matching the tapped queue panel', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('T:IO').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-hold')).click();
        cy.get(datatest('input-piece-queue-hold')).should('be.focused');
        cy.get(datatest('pane-piece-queue-hold')).should('have.css', 'border-top-color', 'rgb(25, 118, 210)');
        operations.inputWindow.close();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('input-piece-queue-next')).should('be.focused');
        cy.get(datatest('pane-piece-queue-next')).should('have.css', 'border-top-color', 'rgb(25, 118, 210)');
        operations.inputWindow.close();
    });

    it('edits the current piece from the modal', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T]()IO').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');

        cy.get(datatest('pane-piece-queue-current')).click();
        cy.get(datatest('input-piece-queue-current')).should('be.focused');
        cy.get(datatest('btn-piece-queue-add-S')).click();
        operations.inputWindow.close();

        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[T](S)IO');
    });

    it('respawns the edited current piece and undoes queue and spawn together', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[Z](S)L').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.S();
        operations.mode.piece.layout('play');

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('pane-piece-queue-current')).click();
        cy.get(datatest('btn-piece-queue-add-O')).click();
        operations.inputWindow.close();
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[Z](O)L');

        operations.mode.tools.undo();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[Z](S)L');
        operations.mode.piece.open();
        operations.mode.piece.harddrop();
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[Z](L)');
    });

    it('rotates pages away from the front once the kept page count is exceeded', () => {
        visit({ mode: 'edit' });
        operations.menu.setPageRotationLimit(3);
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');

        // 上限を超えた分は先頭から消えるので、ページ番号は3止まりで進み続ける
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'S');
    });

    it('keeps the infinite queue boundary stable while seven bag gray is enabled', () => {
        visit({ mode: 'edit', userSettings: { sevenBagGrayEnabled: true } });
        cy.get(datatest('btn-paint-mode')).click();
        operations.mode.block.L();
        operations.mode.block.click(0, 0);
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');
        operations.mode.piece.toggleInfiniteQueue();

        operations.mode.piece.harddrop();
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');
        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '1 / 1');

        // キュー設定の表示・確定を挟んでも、sbgのbag位置を失わない。
        cy.get(datatest('piece-queue-next')).click();
        operations.inputWindow.close();

        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '1 / 1');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        // The active field for the next bag also uses gray for all previously settled terrain.
        cy.get(block(0, 0)).should('have.attr', 'color', Color.Gray.Normal);
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should($input => {
            expect($input.val()).to.match(/^#Q=/);
        });
        operations.mode.tools.backPage();
        cy.get(block(0, 0)).should('have.attr', 'color', Color.Gray.Normal);
        cy.get(block(4, 0)).should('have.attr', 'color', Color.T.Normal);

        cy.reload();
        cy.get(datatest('text-comment')).should($input => {
            expect($input.val()).to.match(/^#Q=/);
        });
    });

    it('starts a seven-bag gray workspace after RESET with later imported pages', () => {
        const suppliedFumen = [
            'v115@vhm2OJsEJC7IzMJpIJ3LJlKJfIJ02Iq1IZ/IzFJ++I?FMJkLJfIJT+IVBJSsHTJJc/IeNJpIJSMJFFJVsH0/',
            'IRPJTN?J+MJUDJ3FJyAJT1I32IcxIp5Ie5IlLJheQLHeSLGeiWdfwh?IewhAeAtAPBeQ4AeRpwhAtAeAthlR4wSglgWwh',
            'AtwhgWxwQ?4glQ4xwxhg0wwg0AeglQ4B8i0glg0BtQ4BtA8xhglg0A8Ct?g0QpAtA8QLAeglxwJeAgHHhQ4IeQ4AeAtCewhAexwTeTGJ',
        ].join('');

        visit({ mode: 'edit', userSettings: { sevenBagGrayEnabled: true } });
        operations.menu.importFromClipboard(suppliedFumen, 'import');
        cy.get(datatest('text-pages')).should('contain', '1 / 41');

        operations.mode.piece.open();
        operations.mode.piece.layout('play');
        operations.mode.piece.toggleInfiniteQueue();
        operations.mode.piece.resetBoard();

        for (let index = 0; index < 7; index += 1) {
            operations.mode.piece.harddrop();
        }

        // One detached workspace plus one page for the completed bag.
        cy.get(datatest('text-pages')).should('contain', '43 / 43');
        cy.get(`[datatest^="block-"][color="${Color.Gray.Normal}"]`).should('exist');
    });

    it('keeps all seven placements visible before line clears', () => {
        visit({ mode: 'edit', userSettings: { sevenBagGrayEnabled: true } });
        cy.get(datatest('btn-paint-mode')).click();
        operations.mode.block.L();
        [0, 1, 2, 7, 8, 9].forEach(x => operations.mode.block.click(x, 0));
        cy.get(datatest('text-comment')).clear().type('#Q=[](I)OTLJSZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.I();
        operations.mode.piece.layout('play');
        operations.mode.piece.toggleInfiniteQueue();

        for (let index = 0; index < 7; index += 1) {
            operations.mode.piece.harddrop();
        }

        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        operations.mode.tools.backPage();
        [0, 1, 2, 7, 8, 9].forEach((x) => {
            cy.get(block(x, 0)).should('have.attr', 'color', Color.Gray.Highlight1);
        });
        [3, 4, 5, 6].forEach((x) => {
            cy.get(block(x, 0)).should('have.attr', 'color', Color.I.Highlight1);
        });
    });

    it('applies the page rotation limit to ordinary page adds too', () => {
        visit({ mode: 'edit' });
        operations.menu.setPageRotationLimit(3);

        // INPUT以外のページ追加（ADDボタン）でも上限を超えた分は先頭から消える
        operations.mode.tools.addNewPage();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        operations.mode.tools.addNewPage();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
        operations.mode.tools.addNewPage();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
        operations.mode.tools.addNewPage();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
    });

    it('keeps every page while the page rotation limit is 0', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '5 / 5');
    });

    it('rewinds one queue piece per undo in the play layout', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.mode.piece.moveToLeft();
        operations.mode.piece.rotateToRight();
        operations.mode.piece.harddrop();

        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');
        mino(Piece.I, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.I.Highlight2);
        });

        // 1回の戻るで、移動・回転・ページ追加・キュー進行・スポーンをまとめて巻き戻す。
        // 一つ手前のキューミノ(T)がスポーン位置に戻る。
        operations.mode.tools.undo();

        cy.get(datatest('text-pages')).should('contain', '1 / 1');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });

        operations.mode.tools.redo();

        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');
        mino(Piece.I, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.I.Highlight2);
        });
    });

    it('rewinds past a hold swap to the previous queue piece', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');

        // HOLDは空なのでNEXT先頭(O)と入れ替わり、カレントがIからOになる。
        cy.get(datatest('tray-piece-hold')).click();
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'I');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'L');
        operations.mode.piece.moveToLeft();

        // HOLDは静止点にしない。戻るは同じキュー単位ごと巻き戻し、
        // 一つ手前のキューミノ(T)のスポーン直後まで戻る。
        operations.mode.tools.undo();

        cy.get(datatest('text-pages')).should('contain', '1 / 1');
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', '');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('rewinds by queue step right after the queue runs out', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        // 最後の1ミノを置くとキューが空になり、コメントも空になってカレントミノが出ない。
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', '');

        // この状態でもキュー単位で戻し、直前に置いたミノをスポーンし直す。
        operations.mode.tools.undo();

        cy.get(datatest('text-pages')).should('contain', '1 / 1');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('takes the HOLD piece out with Hold once NEXT has run out', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[O]()').blur();
        operations.mode.piece.open();
        operations.mode.piece.layout('play');

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'O');
        cy.get(datatest('tray-piece-harddrop')).should('be.disabled');
        cy.get(datatest('tray-piece-hold')).should('not.be.disabled').click();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', '');
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
    });

    it('opens the INPUT window on the tab of the tapped control and switches tabs', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.inputWindow.openState();
        cy.get(datatest('input-state-b2b')).should('be.visible');
        // The State tab names the kick table that scores the chains (SRS by default)
        cy.get(datatest('input-state-rules')).should('have.attr', 'data-value', 'srs');
        cy.get(datatest('input-state-rules-value')).should('have.text', 'SRS');
        cy.get(datatest('input-stats-rules')).should('have.attr', 'data-preset', 'ppt');
        // Typed chains reach the HOLD panel (COMBO shows chain - 1; SRS keeps B2B as a flag).
        cy.get(datatest('input-state-combo-input')).clear().type('3').blur();
        cy.get(datatest('input-state-combo')).should('have.attr', 'data-value', '3');
        cy.get(datatest('input-stats-combo')).should('have.attr', 'data-value', '2');
        cy.get(datatest('input-state-b2b-input')).clear().type('5').blur();
        cy.get(datatest('input-state-b2b')).should('have.attr', 'data-value', '1');
        cy.get(datatest('input-stats-b2b')).should('have.attr', 'data-active', 'true');
        cy.get(datatest('input-state-b2b-input')).should('have.value', '1');
        // Tabs read Piece queue, State, Garbage from the left.
        cy.get('[datatest^="tab-input-window-"]').then(($tabs) => {
            expect([...$tabs].map(tab => tab.getAttribute('datatest'))).to.deep.equal([
                'tab-input-window-queue', 'tab-input-window-state', 'tab-input-window-garbage',
            ]);
        });
        // The window keeps its size whichever tab is shown.
        cy.get(datatest('mdl-input-window')).invoke('outerHeight').then((height) => {
            operations.inputWindow.selectTab('garbage');
            cy.get(datatest('mdl-input-window')).invoke('outerHeight').should('equal', height);
        });
        cy.get(datatest('btn-input-garbage-add')).click();
        operations.inputWindow.selectTab('queue');
        cy.get(datatest('input-piece-queue-next')).should('be.focused');
        cy.get(datatest('btn-piece-queue-add-Z')).click();
        // Share sits in the shared header, so it is reachable from every tab.
        cy.get(datatest('btn-input-share-url')).should('be.visible');
        operations.inputWindow.close();

        // Both edits made in the one window are applied.
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '4');
        cy.get(datatest('piece-queue-next-3')).should('have.attr', 'data-piece', 'Z');

        cy.get(datatest('input-garbage-field-gauge')).click();
        cy.get(datatest('mdl-input-window')).should('have.attr', 'data-tab', 'garbage');
        cy.get(datatest('input-garbage-segment-0')).should('have.attr', 'data-amount', '4');
        operations.inputWindow.close();

        // The gauge belongs to INPUT only: PIECE (select layout) and PAINT hide it, INPUT brings it back.
        operations.mode.piece.layout('select');
        cy.get(datatest('input-garbage-field-gauge')).should('not.exist');
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('input-garbage-field-gauge')).should('not.exist');
        operations.mode.piece.open();
        operations.mode.piece.layout('play');
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '4');
    });

    it('opens the kick table settings from the INPUT State tab', () => {
        visit({ mode: 'edit', lng: 'en' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        operations.inputWindow.openState();
        cy.get(datatest('btn-input-state-open-rotation-settings')).click();
        // The window closes first, then the settings open on the kick table header
        cy.get(datatest('mdl-input-window')).should('not.exist');
        cy.get(datatest('mdl-user-settings')).should('be.visible');
        cy.get(datatest('group-rotation-system')).should('be.visible');
        cy.get(datatest('segment-rotation-system-classic')).click();
        cy.get(datatest('btn-save')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');

        // Classic has no chain scoring, which the panel now says
        cy.get(datatest('input-stats-rules')).should('have.attr', 'data-preset', 'none')
            .and('have.text', 'CLASSIC');
        operations.inputWindow.openState();
        cy.get(datatest('input-state-rules-value')).should('have.text', 'Classic');
        cy.get(datatest('input-state-b2b-input')).should('be.disabled');
        operations.inputWindow.close();
    });

    it('undoes a typed COMBO on its own instead of with the lock before it', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');

        operations.inputWindow.openState();
        cy.get(datatest('input-state-combo-input')).clear().type('3').blur();
        cy.get(datatest('input-stats-combo')).should('have.attr', 'data-value', '2');
        operations.inputWindow.close();

        operations.mode.tools.undo();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('input-stats-combo')).should('have.attr', 'data-value', '');
        cy.get(datatest('piece-queue-hold')).should('exist');
    });

    it('edits incoming garbage from the INPUT gauge and raises it on a no-clear lock', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '0');
        cy.get(datatest('input-garbage-field-gauge')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'garbage');
        cy.get(datatest('input-garbage-empty')).should('exist');
        cy.get(datatest('btn-input-garbage-add')).click();
        cy.get(datatest('btn-input-garbage-decrease-0')).click();
        cy.get(datatest('input-garbage-column-0')).select('0');
        cy.get(datatest('input-garbage-segment-0'))
            .should('have.attr', 'data-amount', '3')
            .and('have.attr', 'data-column', '0');
        cy.get(datatest('input-garbage-total')).should('have.attr', 'data-total', '3');
        // Closing the window applies the draft.
        operations.inputWindow.close();
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '3');

        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '0');
        [0, 1, 2].forEach((y) => {
            cy.get(block(0, y)).should('have.attr', 'color', Color.Empty.Normal);
            cy.get(block(9, y)).should('not.have.attr', 'color', Color.Empty.Normal);
        });
        cy.get(block(9, 3)).should('have.attr', 'color', Color.Empty.Normal);

        // Undo restores the queued garbage together with the page.
        operations.mode.tools.undo();
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '3');
    });

    it('shares the INPUT moment as a URL that reopens it in INPUT and survives a reload', () => {
        const holeColumnAt = (y) => cy.document().then((doc) => {
            const empty = Array.from({ length: 10 }, (_, x) => x)
                .filter(x => doc.querySelector(block(x, y)).getAttribute('color') === Color.Empty.Normal);
            expect(empty).to.have.length(1);
            return empty[0];
        });
        const stubClipboardWrite = () => cy.window().then((win) => {
            const writeText = cy.stub().as('writeText').resolves();
            Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: { writeText } });
        });

        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        // Two attacks: a fixed hole, then a random one that depends on the restored RNG.
        cy.get(datatest('input-garbage-field-gauge')).click();
        cy.get(datatest('btn-input-garbage-add')).click();
        cy.get(datatest('btn-input-garbage-add')).click();
        cy.get(datatest('input-garbage-column-0')).select('0');
        // Leaving the tab applies the draft.
        operations.inputWindow.selectTab('state');
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '8');
        operations.inputWindow.close();

        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '4');

        stubClipboardWrite();
        operations.inputWindow.openState();
        operations.inputWindow.share();
        cy.get('@writeText').should('have.been.calledOnce');

        cy.get('@writeText').then((writeText) => {
            const url = writeText.firstCall.args[0];
            expect(url).to.match(/\/fumen-mobile-fork\/#\?d=v115%40/);
            const fumen = url.slice(url.indexOf('d=') + 2);

            // The sender's next no-clear lock raises the random-hole attack.
            operations.mode.piece.harddrop();
            cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '0');
            holeColumnAt(0).then((senderColumn) => {
                visit({ fumen });
                cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
                cy.get(datatest('text-pages')).should('contain', '1 / 1');
                cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '4');
                cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');
                [0, 1, 2, 3].forEach((y) => {
                    cy.get(block(0, y)).should('have.attr', 'color', Color.Empty.Normal);
                });

                operations.mode.piece.harddrop();
                cy.get(datatest('replay-gauge-input')).should('have.attr', 'data-gauge', '0');
                holeColumnAt(0).should('equal', senderColumn);

                // Reloading the same tab restores the autosave (normal startup screen) with the INPUT state kept.
                cy.reload();
                cy.get(datatest('text-pages')).should('contain', '2 / 2');
                operations.screen.writable();
                cy.get(datatest('btn-piece-layout')).click();
                cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
                // Reloading restores the risen board while ATTACK / CANCEL / SENT stays hidden.
                holeColumnAt(0).should('equal', senderColumn);
                cy.get(datatest('input-garbage-damage')).should('not.exist');
            });
        });
    });

    it('never rewinds across a fumen load', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');

        // 別のテト譜を読み込む。ここから先は別のキューセッションになる。
        operations.menu.importFromClipboard('v115@vhAAgH', 'import');
        cy.get(datatest('text-pages')).should('contain', '1 / 1');

        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](S)ZL').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.S();
        operations.mode.piece.layout('play');
        operations.mode.piece.moveToLeft();

        // 読み込み前のキュー境界までは戻らない（1回の戻るで前のテト譜へ戻らない）。
        operations.mode.tools.undo();

        cy.get(datatest('text-pages')).should('contain', '1 / 1');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'Z');
        mino(Piece.S, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.S.Highlight2);
        });
    });

    it('keeps per-operation undo outside the play layout', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)IO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();

        operations.mode.piece.moveToLeft();
        operations.mode.piece.rotateToRight();

        // 通常レイアウトでは従来どおり1操作ずつ戻る（回転だけが取り消される）。
        operations.mode.tools.undo();

        mino(Piece.T, Rotation.Spawn)(3, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('toggles exclusively between slot and #Q= quiz inputs and persists the mode', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.openWithQueues();

        // Default is the 3-slot input mode.
        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'queue');
        cy.get(datatest('btn-piece-queue-mode-toggle'))
            .should('have.attr', 'data-mode', 'slots')
            .and('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('pane-piece-queue-hold')).should('be.visible');
        cy.get(datatest('pane-piece-queue-current')).should('be.visible');
        cy.get(datatest('pane-piece-queue-next')).should('be.visible');
        cy.get(datatest('pane-piece-queue-quiz')).should('not.exist');

        // Toggle to #Q= mode: hides the 3 slots and shows only the single #Q= input.
        cy.get(datatest('btn-piece-queue-mode-toggle')).click();
        cy.get(datatest('btn-piece-queue-mode-toggle'))
            .should('have.attr', 'data-mode', 'quiz')
            .and('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('pane-piece-queue-quiz')).should('be.visible');
        cy.get(datatest('pane-piece-queue-hold')).should('not.exist');
        cy.get(datatest('pane-piece-queue-current')).should('not.exist');
        cy.get(datatest('pane-piece-queue-next')).should('not.exist');

        cy.get(datatest('input-piece-queue-quiz')).clear().type('#Q=[T](J)IOLSTZ{enter}');
        operations.inputWindow.close();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        cy.get(datatest('piece-queue-next-4')).should('have.attr', 'data-piece', 'T');
        mino(Piece.J, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.J.Highlight2);
        });

        // Reloading preserves the #Q= input mode.
        visit({ mode: 'edit', reload: true });
        operations.mode.piece.openWithQueues();
        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('btn-piece-queue-mode-toggle'))
            .should('have.attr', 'data-mode', 'quiz')
            .and('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[T](J)IOLSTZ');

        // Toggle back to slots mode and verify smart paste into HOLD unpacks all 3 slots.
        cy.get(datatest('btn-piece-queue-mode-toggle')).click();
        cy.get(datatest('pane-piece-queue-hold')).should('be.visible');
        cy.get(datatest('pane-piece-queue-quiz')).should('not.exist');
        cy.get(datatest('input-piece-queue-hold')).then(($input) => {
            const event = new Event('paste', { bubbles: true, cancelable: true });
            event.clipboardData = { getData: () => '#Q=[S](O)LJIT' };
            $input[0].dispatchEvent(event);
        });
        cy.get(datatest('input-piece-queue-hold')).should('have.value', 'S');
        cy.get(datatest('input-piece-queue-current')).should('have.value', 'O');
        cy.get(datatest('input-piece-queue-next')).should('have.value', 'LJIT');
        operations.inputWindow.close();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'S');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'L');
    });

    it('keeps the pasted NEXT when the previous page advances to the same quiz', () => {
        // Page 1 locks O with #Q=[T](O)OSZTILJ. Page 2 has an empty comment.
        const fumen = 'v115@vhBTLYcAFLDmClcJSAVztSAVG88A4W88A52jFDU+TP?CAgWAA';
        visit({ mode: 'edit', fumen });
        operations.mode.tools.nextPage();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', '');
        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('btn-piece-queue-mode-toggle')).click();
        const paste = '#Q=[T](O)SZTILJ';
        cy.get(datatest('input-piece-queue-quiz')).then(($input) => {
            const event = new Event('paste', { bubbles: true, cancelable: true });
            event.clipboardData = { getData: () => paste };
            $input[0].dispatchEvent(event);
        });
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', paste);
        operations.inputWindow.close();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'S');
        mino(Piece.O, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.O.Highlight2);
        });
    });

    it('inserts piece buttons at the cursor position in #Q= quiz mode', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('btn-piece-queue-mode-toggle')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '');

        // Starting from empty fills CURRENT first, then appends into NEXT.
        cy.get(datatest('btn-piece-queue-add-T')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[](T)');
        cy.get(datatest('btn-piece-queue-add-I')).click();
        cy.get(datatest('btn-piece-queue-add-O')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[](T)IO');

        // Placing the cursor inside [...] sets and overwrites HOLD.
        cy.get(datatest('input-piece-queue-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(4, 4);
        });
        cy.get(datatest('btn-piece-queue-add-S')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[S](T)IO');
        cy.get(datatest('btn-piece-queue-add-Z')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[Z](T)IO');

        // Placing the cursor inside (...) sets CURRENT.
        cy.get(datatest('input-piece-queue-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(7, 7);
        });
        cy.get(datatest('btn-piece-queue-add-J')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[Z](J)IO');

        // Placing the cursor inside NEXT inserts sequentially at that position.
        cy.get(datatest('input-piece-queue-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(10, 10);
        });
        cy.get(datatest('btn-piece-queue-add-L')).click();
        cy.get(datatest('btn-piece-queue-add-S')).click();
        cy.get(datatest('input-piece-queue-quiz')).should('have.value', '#Q=[Z](J)ILSO');

        operations.inputWindow.close();
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'Z');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        cy.get(datatest('piece-queue-next-1')).should('have.attr', 'data-piece', 'L');
        cy.get(datatest('piece-queue-next-2')).should('have.attr', 'data-piece', 'S');
        cy.get(datatest('piece-queue-next-3')).should('have.attr', 'data-piece', 'O');
        mino(Piece.J, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.J.Highlight2);
        });
    });

    it('applies pasted #Q= directly on the editor screen without opening the modal', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.openWithQueues();

        cy.document().then((doc) => {
            const event = new Event('paste', { bubbles: true, cancelable: true });
            event.clipboardData = { getData: () => '#Q=[](J)IOLSTZ' };
            doc.dispatchEvent(event);
        });

        cy.get(datatest('mdl-input-window')).should('not.exist');
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', '');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        cy.get(datatest('piece-queue-next-1')).should('have.attr', 'data-piece', 'O');
        mino(Piece.J, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.J.Highlight2);
        });
    });

    it('clears the piece queue on RESET in INPUT mode when infinite 7bag is off', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T](J)IOLSTZ').blur();
        operations.mode.piece.openWithQueues();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');

        operations.mode.piece.resetBoard();

        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', '');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', '');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '');
    });

    it('saves state with the pin button, restores it on RESET, and clears it on long-press', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        operations.mode.block.T();
        operations.mode.block.click(0, 0);
        cy.get(datatest('text-comment')).clear().type('#Q=[S](J)IOLTZ').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.J();
        operations.mode.piece.layout('play');

        cy.get(datatest('btn-piece-save-state'))
            .should('be.visible')
            .and('have.attr', 'aria-pressed', 'false')
            .click();
        cy.get(datatest('btn-piece-save-state')).should('have.attr', 'aria-pressed', 'true');

        // Hard drop advances to page 2 and modifies board & queue.
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'O');

        // Plan B: RESET overwrites the current page with the saved state without deleting pages.
        operations.mode.piece.resetBoard();
        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        cy.get(block(0, 0)).should('have.attr', 'color', Color.T.Normal);
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'S');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'I');
        mino(Piece.J, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.J.Highlight2);
        });

        // Plan X: with infinite 7bag ON, RESET keeps the saved board and deals a fresh 7bag.
        operations.mode.piece.toggleInfiniteQueue();
        operations.mode.piece.resetBoard();
        cy.get(block(0, 0)).should('have.attr', 'color', Color.T.Normal);
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', '');
        cy.get(datatest('piece-queue-next-0')).invoke('attr', 'data-piece').should('match', /^[IOTLJSZ]$/);

        // Long-press on the pin button clears the saved state so RESET clears to blank again.
        operations.mode.piece.toggleInfiniteQueue();
        cy.get(datatest('btn-piece-save-state')).trigger('pointerdown', { button: 0 });
        cy.wait(550);
        cy.get(datatest('btn-piece-save-state')).trigger('pointerup', { button: 0 });
        cy.get(datatest('btn-piece-save-state')).should('have.attr', 'aria-pressed', 'false');

        operations.mode.piece.resetBoard();
        cy.get(block(0, 0)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', '');
    });

    it('spawns the current mino when entering INPUT with a quiz queue or pasting a hold-only-header queue', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[T](J)IOLSTZ').blur();

        // Entering INPUT spawns J from #Q=[T](J)IOLSTZ immediately so Hard Drop works right away.
        cy.get(datatest('btn-piece-layout')).click();
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        mino(Piece.J, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.J.Highlight2);
        });

        // Pasting T:OSZ into the queue modal promotes O to current and spawns it immediately.
        cy.get(datatest('piece-queue-next')).click();
        cy.get(datatest('input-piece-queue-next')).then(($input) => {
            const event = new Event('paste', { bubbles: true, cancelable: true });
            event.clipboardData = { getData: () => 'T:OSZ' };
            $input[0].dispatchEvent(event);
        });
        operations.inputWindow.close();
        mino(Piece.O, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.O.Highlight2);
        });
        cy.get(datatest('piece-queue-hold')).should('have.attr', 'data-piece', 'T');
        cy.get(datatest('piece-queue-next-0')).should('have.attr', 'data-piece', 'S');
    });

    it('shows ALL CLEAR only when a perfect clear is achieved in INPUT', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).clear().type('#Q=[](I)O').blur();
        operations.mode.block.Gray();
        [0, 1, 2, 3, 4, 5].forEach((x) => {
            operations.mode.block.click(x, 0);
        });

        cy.get(datatest('btn-piece-layout')).click();
        cy.get(datatest('input-stats-action')).should('have.text', '');
        cy.get(datatest('input-stats-all-clear')).should('not.exist');
        cy.get(datatest('input-garbage-damage')).should('not.exist');

        operations.mode.piece.moveToRight();
        operations.mode.piece.moveToRight();
        operations.mode.piece.moveToRight();
        operations.mode.piece.harddrop();
        cy.get(datatest('input-stats-action')).should('have.text', 'SINGLE');
        cy.get(datatest('input-stats-all-clear')).should('have.text', 'ALL CLEAR');

        operations.mode.piece.harddrop();
        cy.get(datatest('input-stats-action')).should('have.text', '');
        cy.get(datatest('input-stats-all-clear')).should('not.exist');
    });
});
