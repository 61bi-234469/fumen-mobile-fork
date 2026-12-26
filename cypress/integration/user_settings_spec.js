import { Color, datatest, leftTap, mino, Piece, rightTap, Rotation, visit } from '../support/common';
import { operations } from '../support/operations';

const initialScreenRadio = (value) => datatest(`radio-initial-screen-${value}`);
const pieceShortcutInput = (shortcut) => datatest(`input-piece-shortcut-${shortcut}`);

describe('User settings', () => {
    it('separates soft and hard drop shortcuts and configures DAS/ARR in frames', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-input')).click();
        cy.get(datatest('panel-user-settings-input')).then(panel => {
            const expectedOrder = [
                'input-piece-shortcut-Hold',
                'input-piece-shortcut-Reset',
                'switch-ghost-visible',
                'heading-piece-handling',
                'input-piece-arr',
                'input-piece-das',
                'input-piece-dcd',
                'input-piece-sdf',
                'segment-piece-softdrop-priority-horizontal',
                'segment-piece-softdrop-priority-softdrop',
            ];
            const datatests = Array.from(panel[0].querySelectorAll('[datatest]'));
            const indexes = expectedOrder.map(value => datatests.findIndex(element =>
                element.getAttribute('datatest') === value));
            expect(indexes).to.deep.equal([...indexes].sort((left, right) => left - right));
        });
        cy.get(datatest('input-piece-shortcut-SoftDrop')).should('have.value', '↓');
        cy.get(datatest('input-piece-shortcut-HardDrop')).should('have.value', 'Space');
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', 'C');
        cy.get(datatest('input-piece-shortcut-Reset')).prev().should('have.text', 'RESET');
        cy.get(datatest('input-piece-das')).should('have.value', '10').clear().type('5.5').blur();
        // 0 のときだけ欄の横に補足を出す
        cy.get(datatest('note-piece-arr-zero')).should('not.exist');
        cy.get(datatest('input-piece-arr')).should('have.value', '1').clear().type('0').blur();
        cy.get(datatest('note-piece-arr-zero')).should('have.text', '0 = instant');
        cy.get(datatest('input-piece-arr')).clear().type('1.5').blur();
        cy.get(datatest('note-piece-arr-zero')).should('not.exist');
        cy.get(datatest('input-piece-dcd')).invoke('val').then((dcd) => {
            cy.get(datatest('input-piece-dcd')).clear().type('0').blur();
            cy.get(datatest('note-piece-dcd-zero')).should('have.text', '0 = off');
            cy.get(datatest('input-piece-dcd')).clear().type(dcd === '0' ? '1' : dcd).blur();
            cy.get(datatest('note-piece-dcd-zero')).should('not.exist');
        });
        cy.get(datatest('unit-piece-das')).should('have.text', 'F');
        cy.get(datatest('unit-piece-arr')).should('have.text', 'F');
        cy.get(datatest('unit-piece-dcd')).should('have.text', 'F');
        cy.get(datatest('unit-piece-sdf')).should('have.text', '×');
        cy.get(datatest('label-piece-das')).should('have.text', 'DAS');
        cy.get(datatest('label-piece-arr')).should('have.text', 'ARR');
        cy.get(datatest('label-piece-sdf')).should('have.text', 'SDF');
        // Must stay a visible native select: Materialize FormSelect rewrites the DOM
        // and breaks Hyperapp patching (settings modal fails to close).
        cy.get(datatest('input-piece-sdf')).should('be.visible')
            .and('have.value', 'Infinity').select('10');
        // 同時押しの優先は2択のセグメント。既定は左右(横移動)優先
        cy.get(datatest('label-piece-softdrop-priority')).should('have.text', 'Priority on simultaneous press');
        cy.get(datatest('segment-piece-softdrop-priority-horizontal'))
            .should('have.text', 'Left/Right').and('have.attr', 'aria-checked', 'true');
        cy.get(datatest('segment-piece-softdrop-priority-softdrop'))
            .should('have.text', 'Soft drop').and('have.attr', 'aria-checked', 'false').click();
        cy.get(datatest('segment-piece-softdrop-priority-softdrop')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('segment-piece-softdrop-priority-horizontal')).should('have.attr', 'aria-checked', 'false');
        cy.get(datatest('btn-save')).click();

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-input')).click();
        cy.get(datatest('input-piece-das')).should('have.value', '5.5');
        cy.get(datatest('input-piece-arr')).should('have.value', '1.5');
        cy.get(datatest('input-piece-sdf')).should('have.value', '10');
        cy.get(datatest('segment-piece-softdrop-priority-softdrop')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('btn-save')).click();

        cy.get('body').trigger('keydown', { code: 'Space', key: ' ' });
        cy.get('body').trigger('keyup', { code: 'Space', key: ' ' });
        cy.get(datatest('text-pages')).should('contain', '2 / 2');

        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        operations.mode.piece.harddrop();
        cy.get(datatest('text-pages')).should('contain', '3 / 3');
    });

    it('collapses gradient options by default and expands them on demand', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('details-user-settings-gradient')).should('not.have.attr', 'open');
        cy.get(datatest('gradient-piece-options')).should('not.be.visible');
        cy.get(datatest('summary-user-settings-gradient')).click();
        cy.get(datatest('details-user-settings-gradient')).should('have.attr', 'open');
        // The expanded panel can extend below the fixed modal viewport at the
        // default mobile size. Its display state is the behavior under test;
        // force the radio interaction after that structural assertion.
        cy.get(datatest('gradient-piece-options')).should('have.css', 'display', 'block')
            .find('input[type="radio"]').eq(1).check({ force: true }).should('be.checked');
        cy.get(datatest('btn-cancel')).click();
    });

    it('Ghost visible', () => {
        cy.clearLocalStorage();

        visit({});

        // visible -> hidden
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('input');
        cy.get(datatest('switch-ghost-visible')).should('be.checked');
        cy.get(datatest('switch-ghost-visible')).uncheck({ force: true });
        cy.get(datatest('btn-save')).click();

        // cancel
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('input');
        cy.get(datatest('switch-ghost-visible')).should('not.be.checked');
        cy.get(datatest('switch-ghost-visible')).check({ force: true });
        cy.get(datatest('btn-cancel')).click();

        // reload
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('input');
        cy.get(datatest('switch-ghost-visible')).should('not.be.checked');
        cy.get(datatest('switch-ghost-visible')).check({ force: true });

        visit({ reload: true });

        // hidden -> visible
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('input');
        cy.get(datatest('switch-ghost-visible')).should('not.be.checked');
        cy.get(datatest('switch-ghost-visible')).check({ force: true });
        cy.get(datatest('btn-save')).click();

        // verify
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('input');
        cy.get(datatest('switch-ghost-visible')).should('be.checked');
    });

    it('Spawn mino deletion while paint dragging', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        operations.menu.openUserSettings();
        cy.get(datatest('switch-delete-spawn-mino-on-paint-drag')).should('be.checked');
        cy.get(datatest('switch-delete-spawn-mino-on-paint-drag')).uncheck({ force: true });
        cy.get(datatest('btn-save')).click();

        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.tools.home();
        cy.get(datatest('btn-piece-empty')).click();
        operations.mode.block.drag({ x: 0, y: 0 }, { x: 4, y: 20 });

        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });

        operations.menu.openUserSettings();
        cy.get(datatest('switch-delete-spawn-mino-on-paint-drag')).should('not.be.checked');
    });

    it('Loop: reader', () => {
        cy.clearLocalStorage();

        visit({ fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I' });

        // 移動しないことの確認
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');
        leftTap();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');
        operations.menu.lastPage();
        rightTap();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '6 / 6');

        // disable -> enable
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(datatest('switch-loop')).parents('.switch').should('not.contain', '[Reader]');
        cy.get(datatest('switch-loop')).should('not.be.checked');
        cy.get(datatest('switch-loop')).check({ force: true });
        cy.get(datatest('btn-save')).click();

        // cancel
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(datatest('switch-loop')).should('be.checked');
        cy.get(datatest('switch-loop')).uncheck({ force: true });
        cy.get(datatest('btn-cancel')).click();

        // reload
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(datatest('switch-loop')).should('be.checked');
        cy.get(datatest('switch-loop')).uncheck({ force: true });

        visit({ reload: true });

        // 再読み込み前に開いていたページへ戻る。そこから移動することの確認
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '6 / 6');
        rightTap();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');
        leftTap();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '6 / 6');
        rightTap();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');

        // enable -> disable
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(datatest('switch-loop')).should('be.checked');
        cy.get(datatest('switch-loop')).uncheck({ force: true });
        cy.get(datatest('btn-save')).click();

        // verify
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(datatest('switch-loop')).should('not.be.checked');
    });

    it('Loop: editor', () => {
        cy.clearLocalStorage();

        visit({ fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I', mode: 'edit' });

        // ループ無効時は端で停止
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');
        cy.get(datatest('btn-back-page')).click();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');

        operations.menu.loopOn();

        // ループ有効時はボタンとショートカットの両方で端から端へ移動
        cy.get(datatest('btn-back-page')).click();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '6 / 6');
        cy.get(datatest('btn-next-page')).click();
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');

        cy.get('body').trigger('keydown', { code: 'Digit1', key: '1' });
        cy.get('body').trigger('keyup', { code: 'Digit1', key: '1' });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '6 / 6');
        cy.get('body').trigger('keydown', { code: 'Digit2', key: '2' });
        cy.get('body').trigger('keyup', { code: 'Digit2', key: '2' });
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 6');
    });

    it('Open settings directly from editor and list view', () => {
        cy.clearLocalStorage();

        visit({ mode: 'edit' });

        // エディタのツール列から直接開く(フィールドタブが初期表示)
        // パネルは縦に長くCypressの可視判定が中心点基準で誤るため、displayスタイルで判定する
        cy.get(datatest('editor-rail')).find(datatest('btn-editor-user-settings')).should('not.exist');
        cy.get(datatest('tools')).find(datatest('btn-editor-user-settings')).should('be.visible');
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('mdl-user-settings')).should('be.visible');
        cy.get(datatest('switch-delete-spawn-mino-on-paint-drag')).should('be.checked');
        cy.get(datatest('panel-user-settings-edit')).should('have.css', 'display', 'block');
        cy.get(datatest('panel-user-settings-input')).should('have.css', 'display', 'none');

        // タブ切替
        cy.get(datatest('tab-user-settings-input')).click();
        cy.get(datatest('panel-user-settings-input')).should('have.css', 'display', 'block');
        cy.get(datatest('panel-user-settings-edit')).should('have.css', 'display', 'none');

        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');

        // エディタの書き出しボタンからImport/Exportモーダルを直接開く
        cy.get(datatest('btn-editor-export')).click();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('mdl-list-view-menu')).should('have.attr', 'data-menu', 'export');
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');

        // リストビューの右上から開く(List/Tree の表示設定は右下のポップオーバーにあるので全般タブが初期表示)
        operations.editView.select('list');
        cy.get(datatest('btn-list-view-user-settings')).click();
        cy.get(datatest('mdl-user-settings')).should('be.visible');
        cy.get(datatest('panel-user-settings-general')).should('have.css', 'display', 'block');
        cy.get(datatest('panel-user-settings-edit')).should('have.css', 'display', 'none');
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');
    });

    it('Initial screen: setting persists and controls startup screen', () => {
        cy.clearLocalStorage();

        // デフォルトはReader画面。譜面がURLにも保存データにもなければEdit画面で開く
        visit({});
        cy.get(datatest('btn-editor-user-settings')).should('be.visible');

        // 空のテト譜の自動保存は保存データに数えない
        cy.window().its('localStorage').invoke('getItem', 'data@1').should('eq', 'v115@vhAAgH');
        visit({ reload: true });
        cy.get(datatest('btn-editor-user-settings')).should('be.visible');

        visit({ reload: true, fumen: 'v115@vhBAgHAAA' });
        cy.get(datatest('btn-writable-in-reader')).should('be.visible');

        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(initialScreenRadio('reader')).should('be.checked');
        cy.get(datatest('note-initial-screen-reader')).should('be.visible');
        cy.get(initialScreenRadio('editor')).check({ force: true });
        cy.get(datatest('btn-save')).click();

        visit({ reload: true });

        // Editor画面で起動する
        cy.get(datatest('btn-editor-user-settings')).should('be.visible');

        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('general');
        cy.get(initialScreenRadio('editor')).should('be.checked');
        cy.get(initialScreenRadio('list')).check({ force: true });
        cy.get(datatest('btn-save')).click();

        // List/Tree画面起動時はKonvaキャンバスを描画しないため、block-0-0を待つ共通visit()は使えない
        cy.reload();

        // List画面で起動する
        cy.get(datatest('list-view-tools')).should('be.visible');
    });

    it('Gray after line clear: lives on the Edit tab only and the setting persists', () => {
        cy.clearLocalStorage();

        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('panel-user-settings-edit')).find(datatest('switch-gray-after-line-clear'))
            .should('not.be.checked');
        cy.get(datatest('switch-gray-after-line-clear')).should('have.length', 1).check({ force: true });
        cy.get(datatest('btn-save')).click();

        // 保存後に開き直しても有効のまま
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-gray-after-line-clear')).should('be.checked');

        // キャンセルで閉じても保存値は変わらない
        cy.get(datatest('switch-gray-after-line-clear')).uncheck({ force: true });
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-gray-after-line-clear')).should('be.checked');
        cy.get(datatest('btn-cancel')).click();
    });

    it('shows FLAGS setting defaults off and persists the field setting', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-flags-mode')).should('not.exist');
        cy.get(datatest('btn-utils-mode'))
            .should('contain.text', 'UTILS')
            .and('have.attr', 'aria-label', 'UTILS');

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-flags-hidden')).should('not.be.checked').check({ force: true });
        cy.get(datatest('btn-save')).click();

        cy.get(datatest('btn-flags-mode')).should('be.visible');
        // 2分割セルは名前を上下に積む。入らないフォントでは両方アイコンだけになる
        cy.get(`${datatest('btn-utils-mode')},${datatest('btn-flags-mode')}`).should((cells) => {
            const utils = cells.filter(datatest('btn-utils-mode'))[0];
            const flags = cells.filter(datatest('btn-flags-mode'))[0];
            expect(flags.textContent.includes('FLAGS')).to.equal(utils.textContent.includes('UTILS'));
            expect(utils.getAttribute('aria-label')).to.equal('Utilities');
            expect(flags.getAttribute('aria-label')).to.equal('Flags');
        });

        // Cancel does not roll back a previously saved value or change the rail.
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-flags-hidden')).should('be.checked').uncheck({ force: true });
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('btn-flags-mode')).should('be.visible');

        // Reload restores the saved visible state.
        visit({ mode: 'edit', reload: true });
        cy.get(datatest('btn-flags-mode')).should('be.visible');

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-flags-hidden')).should('be.checked').uncheck({ force: true });
        cy.get(datatest('btn-save')).click();
        cy.get(datatest('btn-flags-mode')).should('not.exist');
    });

    it('shows the PAINT mino design setting defaults on and persists it', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino-image"]').should('exist');
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('not.exist');

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-paint-palette-mino-design')).should('be.checked').uncheck({ force: true });
        cy.get(datatest('btn-save')).click();

        cy.get(datatest('btn-piece-i')).find('img').should('not.exist');
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('have.text', 'I');

        // Cancel does not roll back a previously saved value or change the palette.
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-paint-palette-mino-design')).should('not.be.checked').check({ force: true });
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('have.text', 'I');

        // Reload restores the saved flat design instead of the new default.
        visit({ mode: 'edit', reload: true });
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('have.text', 'I');

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-paint-palette-mino-design')).should('not.be.checked').check({ force: true });
        cy.get(datatest('btn-save')).click();
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino-image"]').should('exist');
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('not.exist');
    });

    it('shows the board info badge only when it is turned on and keeps it up to date', () => {
        const badge = () => cy.get(datatest('board-info-badge'));
        cy.clearLocalStorage();
        visit({ mode: 'edit' });
        badge().should('not.exist');

        // The overlays are folded together by default; Cancel leaves it off
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('switch-board-info')).parents('.settings-switch-row').should('not.be.visible');
        operations.menu.expandBoardOverlaySettings();
        ['info', 'pc-rate', 'cover-rate', 'congruent-rate'].forEach((name) => {
            cy.get(datatest(`switch-board-${name}`)).parents('.settings-switch-row').scrollIntoView()
                .should('be.visible');
        });
        cy.get(datatest('switch-board-info')).should('not.be.checked').check({ force: true });
        cy.get(datatest('btn-cancel')).click();
        badge().should('not.exist');

        operations.menu.setBoardInfoVisible(true);
        badge().should('contain.text', 'MIN 2L')
            .and('have.attr', 'data-height', '0').and('have.attr', 'data-blocks', '0');

        // Drawing goes through to the field and moves the numbers
        operations.mode.block.open();
        operations.mode.block.Gray();
        operations.mode.block.click(0, 1);
        operations.mode.block.click(1, 1);
        badge().should('have.attr', 'data-height', '2').and('have.attr', 'data-blocks', '2')
            .and('have.attr', 'data-empty', '18').and('have.attr', 'data-pc-lines', '3');
        badge().should('contain.text', '(4n+2)').and('contain.text', 'MIN 3L');

        // A COMP mino counts once its four cells are in the page
        operations.mode.block.Completion();
        operations.mode.block.click(4, 0);
        badge().should('not.exist');
        operations.mode.block.click(5, 0);
        operations.mode.block.click(4, 1);
        operations.mode.block.click(5, 1);
        operations.mode.tools.nextPage();
        badge().should('have.attr', 'data-blocks', '6');

        visit({ mode: 'edit', reload: true });
        badge().should('exist');

        operations.menu.setBoardInfoVisible(false);
        badge().should('not.exist');
        visit({ mode: 'edit', reload: true });
        cy.get(datatest('editor-field-frame')).should('exist');
        badge().should('not.exist');
    });

    it('shows the PC and COVER success rates of the board with their settings on, the same as SOLVE', () => {
        const pcRate = () => cy.get(datatest('board-info-pc-rate'));
        const coverRate = () => cy.get(datatest('board-info-cover-rate'));
        const fewestRate = () => cy.get(datatest('board-info-pc-fewest-rate'));
        const pcSettings = () => cy.get(datatest('board-info-pc-settings'));
        cy.clearLocalStorage();
        // Gray from x = 3 on the bottom four rows
        visit({ mode: 'edit', fumen: 'v115@AhG8CeG8CeG8CeG8JeAgH' });
        cy.get(datatest('editor-field-frame')).should('exist');
        cy.get(datatest('board-info-badge')).should('not.exist');

        // Cancel leaves them off
        cy.get(datatest('btn-editor-user-settings')).click();
        operations.menu.expandBoardOverlaySettings();
        cy.get(datatest('switch-board-pc-rate')).should('not.be.checked').check({ force: true });
        cy.get(datatest('switch-board-cover-rate')).should('not.be.checked').check({ force: true });
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('board-info-badge')).should('not.exist');

        operations.menu.setBoardRateVisible({ pc: true, cover: true });
        pcRate().should('have.attr', 'data-status', 'done')
            .and('have.attr', 'data-success', '352').and('have.attr', 'data-total', '840')
            .and('have.text', 'PC 4L 41.90%');
        // Four lines are the fewest too
        fewestRate().should('not.exist');
        pcSettings().should('have.text', '*p7');
        // No coloured mino to build
        coverRate().should('have.attr', 'data-status', 'none').and('have.text', 'COVER —');

        operations.mode.block.open();
        operations.mode.block.O();
        operations.mode.block.click(1, 0);
        operations.mode.block.click(2, 0);
        operations.mode.block.click(1, 1);
        operations.mode.block.click(2, 1);
        pcRate().should('have.attr', 'data-status', 'done')
            .and('have.attr', 'data-success', '50').and('have.attr', 'data-total', '210')
            .and('have.text', 'PC 4L 23.81%');
        coverRate().should('have.attr', 'data-status', 'done')
            .and('have.attr', 'data-success', '12').and('have.attr', 'data-total', '42')
            .and('have.text', 'COVER 28.57%');

        operations.mode.utils.openPcFinder();
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('contain.text', '50 / 210');
        operations.pcFinder.close();
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('contain.text', '12 / 42');
        operations.coverFinder.close();

        // A tap on a rate searches the same in SOLVE at once
        pcRate().click();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('contain.text', '50 / 210');
        operations.pcFinder.close();
        coverRate().click();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('contain.text', '12 / 42');
        operations.coverFinder.close();

        // The last two of four lines, with six gray columns
        visit({ mode: 'edit', fumen: 'v115@VhF8DeF8JeAgH' });
        pcRate().should('have.attr', 'data-status', 'done').and('have.text', 'PC 4L 19.05%');
        fewestRate().should('have.attr', 'data-status', 'done').and('have.text', ' · 2L 0.00%');
        // Each line count is searched as such, and becomes the setting of SOLVE
        fewestRate().click();
        operations.pcFinder.waitDone();
        cy.get(datatest('btn-pc-finder-toggle-setup')).click();
        cy.get(datatest('select-pc-finder-lines')).should('have.value', '2');
        operations.pcFinder.close();
        fewestRate().should('not.exist');
        pcRate().should('have.text', 'PC 2L 0.00%');
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setLines(4);
        operations.pcFinder.close();
        fewestRate().should('have.attr', 'data-status', 'done');
        // Five lines cannot be cleared from here, so four stay; the settings say what was asked for
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setLines(5);
        operations.pcFinder.setQueue('*p6');
        operations.pcFinder.close();
        // Six pieces are too few for four lines, so only the two lines are rated
        pcRate().should('have.attr', 'data-status', 'done').and('have.text', 'PC 2L 0.00%');
        fewestRate().should('not.exist');
        pcSettings().should('have.text', 'LINES 5 · *p6');
        // Too few for the two lines as well
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('*p1');
        operations.pcFinder.close();
        pcRate().should('have.attr', 'data-status', 'need').and('have.text', 'PC 2L NEED 2');
        fewestRate().should('not.exist');

        visit({ mode: 'edit', reload: true });
        pcRate().should('exist');
        coverRate().should('exist');

        operations.menu.setBoardRateVisible({ pc: false, cover: true });
        pcRate().should('not.exist');
        coverRate().should('exist');
        operations.menu.setBoardRateVisible({ pc: false, cover: false });
        cy.get(datatest('board-info-badge')).should('not.exist');
    });

    it('shows a success rate for every condition picked in the settings, the same as SOLVE', () => {
        const pcRate = () => cy.get(datatest('board-info-pc-rate'));
        const coverRate = () => cy.get(datatest('board-info-cover-rate'));
        const pcRow = condition => cy.get(`${datatest('board-info-pc-row')}[data-condition="${condition}"]`)
            .find(datatest('board-info-pc-rate'));
        cy.clearLocalStorage();
        // Gray from x = 4 on the bottom four rows
        visit({ mode: 'edit', fumen: 'v115@BhF8DeF8DeF8DeF8JeAgH' });
        cy.get(datatest('btn-editor-user-settings')).click();
        operations.menu.expandBoardOverlaySettings();
        // The conditions belong to the switch above them
        cy.get(datatest('group-board-rate-conditions-pc')).should('not.exist');
        cy.get(datatest('switch-board-pc-rate')).check({ force: true });
        cy.get(datatest('group-board-rate-conditions-cover')).should('not.exist');
        cy.get(datatest('btn-board-rate-condition-pc-solve')).should('have.attr', 'aria-pressed', 'true').click()
            .should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('note-board-rate-conditions-pc')).should('be.visible');
        cy.get(datatest('btn-board-rate-condition-pc-none')).click();
        cy.get(datatest('note-board-rate-conditions-pc')).should('not.exist');
        cy.get(datatest('btn-board-rate-condition-pc-b2b')).click();
        cy.get(datatest('btn-save')).click();

        pcRate().should('have.length', 2);
        pcRow('none').should('have.attr', 'data-status', 'done').and('have.text', 'PC 4L 70.48%');
        pcRow('b2b').should('have.attr', 'data-status', 'done').and('have.attr', 'data-success', '252')
            .and('have.attr', 'data-total', '2520').and('have.text', 'PC 4L B2B 10.00%');
        // The queue is written once
        cy.get(datatest('board-info-pc-settings')).should('have.length', 1);
        coverRate().should('not.exist');

        // The condition of SOLVE does not move the rates of fixed conditions
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setCondition('b2b');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('contain.text', '252 / 2,520');
        operations.pcFinder.close();
        pcRate().should('have.length', 2);

        // A tap sets the condition of its line in SOLVE
        pcRow('none').should('have.attr', 'data-status', 'done').click();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('contain.text', '70.48%');
        operations.pcFinder.close();
        pcRow('b2b').click();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('contain.text', '252 / 2,520');
        operations.pcFinder.close();

        // Kept after a reload, and another condition can be added
        visit({ mode: 'edit', reload: true });
        pcRate().should('have.length', 2);
        operations.menu.toggleBoardRateConditions({ pc: ['none', 'solve', 'tsd'] });
        // SOLVE stands for B2B now, which is picked already
        pcRate().should('have.length', 2);
        pcRow('tsd').should('contain.text', 'PC 4L TSD ');
        operations.menu.setBoardRateVisible({ pc: false, cover: false });
        cy.get(datatest('board-info-badge')).should('not.exist');
    });

    it('rates the coloured minos as drawn and as a Congruent shape, each with settings of its own', () => {
        const coverRate = () => cy.get(datatest('board-info-cover-rate'));
        const congruentRate = () => cy.get(datatest('board-info-congruent-rate'));
        const pressed = (kind, name) => cy.get(datatest(`btn-board-rate-condition-${kind}-${name}`))
            .should('have.attr', 'aria-pressed', 'true');
        cy.clearLocalStorage();
        // A coloured 4x4 square of I cells, which splits into I pieces in two ways
        visit({ mode: 'edit', fumen: 'v115@9gzhFezhFezhFezhPeAgl' });
        cy.get(datatest('btn-editor-user-settings')).click();
        operations.menu.expandBoardOverlaySettings();
        cy.get(datatest('switch-board-congruent-rate')).should('not.be.checked').check({ force: true });
        // Neither the switch nor the conditions of COVER are touched
        cy.get(datatest('switch-board-cover-rate')).should('not.be.checked');
        cy.get(datatest('group-board-rate-conditions-cover')).should('not.exist');
        pressed('congruent', 'solve');
        cy.get(datatest('btn-save')).click();
        coverRate().should('not.exist');
        congruentRate().should('have.attr', 'data-status', 'done').and('contain.text', 'CONGRUENT ');

        // Both lines at once, each with its own conditions
        operations.menu.setBoardRateVisible({ cover: true, congruent: true });
        operations.menu.toggleBoardRateConditions({ cover: ['b2b'] });
        coverRate().should('have.length', 2);
        coverRate().first().should('have.attr', 'data-status', 'none').and('have.text', 'COVER —');
        congruentRate().should('have.length', 1);

        // A tap searches the shape in SOLVE, with the same outcome
        congruentRate().should('have.attr', 'data-status', 'done').then(($rate) => {
            const [success, total] = ['data-success', 'data-total'].map(name => Number($rate.attr(name)));
            expect(success).to.be.within(1, total - 1);
            congruentRate().click();
            operations.coverFinder.waitDone();
            cy.get(datatest('cover-finder-rate')).should('contain.text', 'Congruent')
                .and('contain.text', `(${success.toLocaleString('en-US')} / ${total.toLocaleString('en-US')})`);
        });
        operations.coverFinder.close();

        // The source of SOLVE does not move the lines of the board
        operations.mode.utils.openCoverFinder();
        cy.get(datatest('btn-cover-finder-toggle-setup')).click();
        operations.coverFinder.setSource('colored');
        operations.coverFinder.close();
        congruentRate().should('have.attr', 'data-status', 'done').and('contain.text', 'CONGRUENT ');

        // Kept after a reload, and each can be turned off alone
        visit({ mode: 'edit', reload: true });
        coverRate().should('have.length', 2);
        congruentRate().should('have.length', 1);
        operations.menu.setBoardRateVisible({ cover: true });
        congruentRate().should('not.exist');
        coverRate().should('have.length', 2);
        operations.menu.setBoardRateVisible({});
        cy.get(datatest('board-info-badge')).should('not.exist');
    });

    it('defaults page rotation to no limit and persists the page count', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-general')).click();
        // 「最大ページ数」→ページ数の順に並べ、トグルは持たない
        cy.get(datatest('panel-user-settings-general')).then(panel => {
            const order = ['label-page-rotation-limit', 'input-page-rotation-limit'];
            const datatests = Array.from(panel[0].querySelectorAll('[datatest]'));
            const indexes = order.map(value => datatests.findIndex(element =>
                element.getAttribute('datatest') === value));
            expect(indexes.every(index => index >= 0)).to.equal(true);
            expect(indexes).to.deep.equal([...indexes].sort((left, right) => left - right));
            expect(panel[0].querySelectorAll('input[type="checkbox"][datatest*="page-rotation"]')).to.have.length(0);
        });
        cy.get(datatest('input-page-rotation-limit')).should('have.value', '0');
        cy.get(datatest('unit-page-rotation-limit')).should('not.be.empty');
        cy.get(datatest('label-page-rotation-limit')).should('have.text', 'Max pages');
        // 0 のときだけ「無制限」を横に出す
        cy.get(datatest('note-page-rotation-limit-unlimited')).should('have.text', 'Unlimited');

        // 上限を超える値は保持可能な最大値まで引き下げる
        cy.get(datatest('input-page-rotation-limit')).clear().type('5000').blur();
        cy.get(datatest('note-page-rotation-limit-unlimited')).should('not.exist');
        cy.get(datatest('btn-save')).click();

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-general')).click();
        cy.get(datatest('input-page-rotation-limit')).should('have.value', '999').clear().type('25').blur();
        cy.get(datatest('btn-save')).click();

        // Reload restores the saved value.
        visit({ mode: 'edit', reload: true });
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-general')).click();
        cy.get(datatest('input-page-rotation-limit')).should('have.value', '25');

        // Cancel does not roll back a previously saved value.
        cy.get(datatest('input-page-rotation-limit')).clear().type('7').blur();
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-general')).click();
        cy.get(datatest('input-page-rotation-limit')).should('have.value', '25');
        cy.get(datatest('btn-cancel')).click();
    });
});

describe('User settings layout', () => {
    it('shows a placeholder for unassigned shortcuts and clears assigned ones with the x button', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-keys')).click();
        // 説明文の代わりに、欄そのものが操作を示す
        cy.get(datatest('panel-user-settings-keys')).should('not.contain.text', 'Backspace');

        cy.get(datatest('details-user-settings-piece-controls')).find('summary').click();
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', 'C')
            .and('have.attr', 'placeholder', 'Press a key');
        cy.get(datatest('btn-clear-piece-shortcut-Hold')).click();
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', '');
        cy.get(datatest('btn-clear-piece-shortcut-Hold')).should('not.exist');

        // キー入力で割り当てると×が現れ、Backspaceでも消せる
        cy.get(datatest('input-piece-shortcut-Hold')).trigger('keydown', { code: 'KeyV', key: 'v' });
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', 'V');
        cy.get(datatest('btn-clear-piece-shortcut-Hold')).should('exist');
        cy.get(datatest('input-piece-shortcut-Hold')).trigger('keydown', { code: 'Backspace', key: 'Backspace' });
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', '');
        cy.get(datatest('btn-clear-piece-shortcut-Hold')).should('not.exist');

        cy.get(datatest('details-user-settings-palette-shortcuts')).find('summary').click();
        cy.get(datatest('input-palette-shortcut-I')).should('have.value', 'Q');
        cy.get(datatest('btn-clear-palette-shortcut-I')).click();
        cy.get(datatest('input-palette-shortcut-I')).should('have.value', '')
            .and('have.attr', 'placeholder', 'Press a key');

        cy.get(datatest('details-user-settings-edit-shortcuts')).find('summary').click();
        cy.get(datatest('input-edit-shortcut-Undo')).invoke('val').should('not.be.empty');
        cy.get(datatest('btn-clear-edit-shortcut-Undo')).click();
        cy.get(datatest('input-edit-shortcut-Undo')).should('have.value', '');

        // 割り当ては保存で確定する。キャンセルすると元に戻る
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-keys')).click();
        cy.get(datatest('details-user-settings-piece-controls')).find('summary').click();
        cy.get(datatest('input-piece-shortcut-Hold')).should('have.value', 'C');
        cy.get(datatest('btn-cancel')).click();
    });

    it('shows the open-in-Tree option as an indented child of the initial screen without a note', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-general')).click();
        cy.get(datatest('group-initial-screen')).within(() => {
            cy.get(datatest('group-initial-screen-exception')).should('have.css', 'padding-left', '12px')
                .find(datatest('switch-open-tree-screen-on-tree-data')).should('exist');
        });
        cy.get(datatest('switch-open-tree-screen-on-tree-data')).parents('.switch')
            .should('not.contain.text', 'priority');
        cy.get(datatest('btn-cancel')).click();
    });

    it('has no List/Tree tab: those settings live in the view settings popover', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', lng: 'en' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get('[datatest^="tab-user-settings-"]').then(($tabs) => {
            expect([...$tabs].map(tab => tab.getAttribute('datatest'))).to.deep.equal([
                'tab-user-settings-edit', 'tab-user-settings-input', 'tab-user-settings-keys',
                'tab-user-settings-general',
            ]);
        });
        cy.get(datatest('mdl-user-settings')).should('not.contain', 'Trim top blank')
            .and('not.contain', 'Show side panel');
        cy.get(datatest('btn-cancel')).click();

        // The popover keeps the List/Tree settings and no longer links to the modal
        operations.editView.select('list');
        cy.get(datatest('btn-view-settings')).click();
        cy.get(datatest('range-view-zoom')).should('be.visible');
        cy.get(datatest('view-settings-popover')).should('contain', 'Trim top blank')
            .and('not.contain', 'All settings');
    });

    it('keeps the kick table above the tabs, explains it, and persists the choice', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', lng: 'en' });

        cy.get(datatest('btn-editor-user-settings')).click();
        // Visible whichever tab is open
        cy.get(datatest('group-rotation-system')).should('be.visible');
        cy.get(datatest('segment-rotation-system-srs')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('txt-rotation-system-effects')).should('have.attr', 'data-value', 'srs')
            .and('contain', 'SRS');
        cy.get(datatest('tab-user-settings-general')).click();
        // Switching tabs may scroll the modal; the header is still the one element above every panel
        cy.get(datatest('group-rotation-system')).scrollIntoView().should('be.visible');
        cy.get(datatest('panel-user-settings-input')).find(datatest('segment-rotation-system-srs'))
            .should('not.exist');

        cy.get(datatest('segment-rotation-system-srsPlus')).click();
        cy.get(datatest('segment-rotation-system-srsPlus')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('txt-rotation-system-effects')).should('have.attr', 'data-value', 'srsPlus')
            .and('contain', '180');
        cy.get(datatest('btn-save')).click();

        visit({ mode: 'edit', lng: 'en', reload: true });
        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('segment-rotation-system-srsPlus')).should('have.attr', 'aria-checked', 'true');
        cy.get(datatest('btn-cancel')).click();
    });

    it('greys out the Rotate 180 key unless SRS+ is selected, before saving', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', lng: 'en' });

        cy.get(datatest('btn-editor-user-settings')).click();
        cy.get(datatest('tab-user-settings-keys')).click();
        cy.get(datatest('details-user-settings-piece-controls')).find('summary').click();
        // Default SRS: the row keeps its key but cannot be edited, and says why
        cy.get(pieceShortcutInput('Rotate180')).should('be.disabled').and('have.value', 'A');
        cy.get(datatest('badge-piece-shortcut-rotate180')).should('have.text', 'SRS+');
        cy.get(pieceShortcutInput('RotateLeft')).should('not.be.disabled');

        // The header is read before Save
        cy.get(datatest('segment-rotation-system-srsPlus')).click();
        cy.get(pieceShortcutInput('Rotate180')).should('not.be.disabled');
        cy.get(datatest('badge-piece-shortcut-rotate180')).should('not.exist');
        cy.get(datatest('segment-rotation-system-classic')).click();
        cy.get(pieceShortcutInput('Rotate180')).should('be.disabled');
        cy.get(datatest('btn-cancel')).click();
    });
});

describe('User settings appearance', () => {
    const BLUE = 'rgb(25, 118, 210)';
    const pseudo = (element, name, property) => getComputedStyle(element, name).getPropertyValue(property);

    // :hover と :active は合成イベントでは付かないため、CDP で実際のマウスを動かす。
    // 座標はランナーの画面基準なので、AUT の iframe の位置と縮小率で変換する
    const dispatchMouse = (type, x, y) => Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchMouseEvent',
        params: {
            type,
            x,
            y,
            button: type === 'mouseMoved' ? 'none' : 'left',
            clickCount: type === 'mouseMoved' ? 0 : 1,
        },
    });

    // 押下の確認に失敗しても、左ボタンが押されたまま次のテストに残らないよう記録しておく
    let pressedAt = null;

    const realMouse = (selector, type) => cy.get(selector).scrollIntoView().then(([element]) => {
        const frame = window.top.document.querySelector('iframe.aut-iframe');
        const frameRect = frame.getBoundingClientRect();
        const scale = frameRect.width / frame.clientWidth;
        const rect = element.getBoundingClientRect();
        const x = frameRect.left + (rect.left + rect.width / 2) * scale;
        const y = frameRect.top + (rect.top + rect.height / 2) * scale;
        pressedAt = type === 'mousePressed' ? { x, y } : type === 'mouseReleased' ? null : pressedAt;
        return dispatchMouse(type, x, y);
    });

    afterEach(() => {
        if (pressedAt !== null) {
            const { x, y } = pressedAt;
            pressedAt = null;
            cy.wrap(dispatchMouse('mouseReleased', x, y));
        }
    });

    beforeEach(() => cy.clearLocalStorage());

    it('opens on the General tab from the Reader gear', () => {
        visit({ fumen: 'v115@vhAAgH' });
        cy.get(datatest('tools')).find(datatest('btn-reader-user-settings')).click();
        cy.get(datatest('mdl-user-settings')).should('be.visible');
        cy.get(datatest('panel-user-settings-general')).should('have.css', 'display', 'block');
        cy.get(datatest('panel-user-settings-edit')).should('have.css', 'display', 'none');
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');
    });

    it('keeps Save on screen and does not drop unsaved changes on an outside tap', () => {
        cy.viewport(375, 667);
        visit({ mode: 'edit' });
        const overlay = () => cy.get('.modal-overlay').last();
        const saveIsOnScreen = () => cy.get(datatest('btn-save')).should(([button]) => {
            const rect = button.getBoundingClientRect();
            const modal = button.closest('.modal').getBoundingClientRect();
            expect(rect.bottom).to.be.at.most(modal.bottom);
            expect(rect.top).to.be.at.least(modal.top);
        });

        cy.get(datatest('btn-editor-user-settings')).click();
        ['edit', 'input', 'keys', 'general'].forEach((tab) => {
            operations.menu.selectUserSettingsTab(tab);
            saveIsOnScreen();
        });

        // 変更があるうちは閉じない
        cy.get(datatest('segment-rotation-system-srsPlus')).click();
        overlay().click({ force: true });
        cy.get('.toast.top-toast').should('contain', 'You have unsaved changes');
        cy.get(datatest('mdl-user-settings')).should('be.visible');
        cy.get(datatest('txt-rotation-system-effects')).should('have.attr', 'data-value', 'srsPlus');

        // 元の値に戻せば閉じる
        cy.get(datatest('segment-rotation-system-srs')).click();
        overlay().click({ force: true });
        cy.get(datatest('mdl-user-settings')).should('not.exist');
        cy.get('.modal-overlay').should('not.exist');
    });

    it('lays out switches as single rows with one blue accent', () => {
        cy.viewport(375, 667);
        visit({ lng: 'ja', fumen: 'v115@vhAAgH' });
        cy.get(datatest('btn-reader-user-settings')).click();
        cy.get(datatest('mdl-user-settings')).should('be.visible');

        // タブ名が切れず、ヘッダーに横スクロールが出ない
        cy.get(datatest('tab-user-settings-keys')).should('have.text', 'キー設定')
            .parent().should(([header]) => {
                expect(header.scrollWidth).to.be.at.most(header.clientWidth);
            });

        // 見出しは小さく、キャッシュ削除の注意書きは出さない
        cy.get(datatest('mdl-user-settings')).find('.modal-content').should(([content]) => {
            expect(getComputedStyle(content.firstElementChild).fontSize).to.equal('20px');
            expect(content.textContent).not.to.contain('キャッシュ');
        });

        // 「無効／有効」などの名前は、どのスイッチにも出さない
        cy.get(datatest('mdl-user-settings')).find('.switch input[type=checkbox]').should('have.length.greaterThan', 3)
            .each(([input]) => {
                // 行全体が label なので、名前を含まないスイッチ部分（input と lever の親）だけを見る
                const text = input.parentElement.textContent.trim();
                expect(text, input.getAttribute('datatest')).to.equal('');
            });

        // 名前を押しても切り替わる
        cy.get(datatest('tab-user-settings-general')).click();
        cy.get(datatest('switch-loop')).should('not.be.checked');
        cy.get('label[for="user-settings-switch-loop"]').click();
        cy.get(datatest('switch-loop')).should('be.checked');

        // 強調色は青に揃え、チェックなし・無効のスイッチは Materialize の色のまま
        cy.get(datatest('switch-loop')).siblings('.lever').should(([lever]) => {
            expect(getComputedStyle(lever).backgroundColor).to.equal('rgb(144, 202, 249)');
            expect(pseudo(lever, '::after', 'background-color')).to.equal(BLUE);
        });
        cy.get(datatest('tab-user-settings-general')).should(([tab]) => {
            expect(getComputedStyle(tab).color).to.equal(BLUE);
            expect(getComputedStyle(tab).borderBottomColor).to.equal(BLUE);
        });
        cy.get(datatest('btn-save')).should('not.have.class', 'red')
            .and('have.css', 'background-color', BLUE);
        realMouse(datatest('btn-save'), 'mouseMoved');
        cy.get(datatest('btn-save')).should('have.css', 'background-color', 'rgb(21, 101, 192)');
        realMouse(datatest('tab-user-settings-general'), 'mouseMoved');
        cy.get(datatest('btn-save')).should('have.css', 'background-color', BLUE);
        cy.get(datatest('btn-save')).focus().should('have.css', 'background-color', 'rgb(21, 101, 192)');
        cy.get(datatest('btn-save')).blur();

        // 操作中（押している間）とキーボードでのフォーカス時の波紋も青
        realMouse(`${datatest('switch-loop')} ~ .lever`, 'mousePressed');
        cy.get(datatest('switch-loop')).siblings('.lever').should(([lever]) => {
            expect(pseudo(lever, '::before', 'background-color')).to.equal('rgba(25, 118, 210, 0.15)');
        });
        realMouse(`${datatest('switch-loop')} ~ .lever`, 'mouseReleased');
        cy.get(datatest('switch-loop')).check({ force: true });
        cy.get(datatest('switch-loop')).then(([input]) => {
            input.classList.add('tabbed');
            input.focus();
        });
        cy.get(datatest('switch-loop')).siblings('.lever').should(([lever]) => {
            expect(pseudo(lever, '::before', 'background-color')).to.equal('rgba(25, 118, 210, 0.15)');
        });
        cy.get(datatest('switch-loop')).blur();

        cy.get(datatest('switch-loop')).uncheck({ force: true });
        cy.get(datatest('switch-loop')).siblings('.lever').should(([lever]) => {
            expect(getComputedStyle(lever).backgroundColor).to.equal('rgba(0, 0, 0, 0.38)');
            expect(pseudo(lever, '::after', 'background-color')).to.equal('rgb(241, 241, 241)');
        });
        cy.get(datatest('switch-loop')).check({ force: true }).invoke('prop', 'disabled', true);
        cy.get(datatest('switch-loop')).siblings('.lever').should(([lever]) => {
            expect(getComputedStyle(lever).backgroundColor).to.equal('rgb(132, 199, 193)');
            expect(pseudo(lever, '::after', 'background-color')).to.equal('rgb(148, 148, 148)');
        });

        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');
    });
});
