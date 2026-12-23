import { block, Color, datatest, emptyPagesFumen, mino, Piece, Rotation, visit } from '../support/common';
import { operations } from '../support/operations';

// 右レールの全幅セルのラベル。ボタンの overflow: hidden で切れるので、ラベル自身ではなく
// ボタンの内容領域（左右の余白2pxずつを除く）に収まっているかで確かめる。
const RAIL_LABEL_SELECTORS = ['btn-insert-new-page', 'btn-insert-from-clipboard', 'btn-copy-to-clipboard',
    'btn-cut-page', 'btn-piece-mode', 'btn-select-mode', 'btn-paint-mode'];
const RAIL_LABEL_TEXTS = ['ADD', 'INSERT', 'COPY', 'CUT', 'UTILS', 'PIECE', 'SELECT', 'PAINT'];

const assertRailLabelFits = (selector) => {
    cy.get(datatest(selector)).then(([cell]) => {
        const label = cell.querySelector('[data-rail-label]');
        expect(label, `${selector} label`).not.to.equal(null);
        const button = cell.getBoundingClientRect();
        const rect = label.getBoundingClientRect();
        expect(rect.left, `${selector} label left`).to.be.at.least(button.left + 2 - .5);
        expect(rect.right, `${selector} label right`).to.be.at.most(button.right - 2 + .5);
        expect(cell.scrollWidth, `${selector} scrollWidth`).to.be.at.most(cell.clientWidth);
        const icon = cell.querySelector('.material-icons');
        expect(parseFloat(getComputedStyle(icon).fontSize)).to.be.at.most(18);
    });
};

// フォント次第（CIのLinuxは幅の広い代替フォント）でラベルを隠す場合がある。
// 隠れているときは、本当に9px・太さ600でも入らない幅であることを実測で確かめる。
const assertRailLabelsFitOrHidden = (selectors = RAIL_LABEL_SELECTORS, texts = RAIL_LABEL_TEXTS) => {
    cy.get(datatest(selectors[0])).then(([cell]) => {
        if (cell.querySelector('[data-rail-label]') !== null) {
            selectors.forEach(assertRailLabelFits);
            return;
        }
        const context = cell.ownerDocument.createElement('canvas').getContext('2d');
        context.font = `600 9px ${getComputedStyle(cell).fontFamily}`;
        const widest = Math.max(...texts.map(text => context.measureText(text).width));
        const budget = cell.clientWidth - 4 - 18 - 2;
        expect(widest, 'labels are hidden only when they cannot fit at 9px').to.be.greaterThan(budget);
        selectors.forEach(selector => {
            cy.get(datatest(selector)).should('have.attr', 'aria-label').and('not.be.empty');
        });
    });
};

// UTILS｜FLAGSの2分割セル。名前を出すときは両方に出し、出さないときは両方アイコンだけにする
const assertPairedLabelsOrIcons = () => {
    cy.get(`${datatest('btn-utils-mode')},${datatest('btn-flags-mode')}`).then((cells) => {
        const utils = cells.filter(datatest('btn-utils-mode'))[0];
        const flags = cells.filter(datatest('btn-flags-mode'))[0];
        const labeled = utils.textContent.includes('UTILS');
        expect(flags.textContent.includes('FLAGS'), 'UTILS and FLAGS share the label state').to.equal(labeled);
        if (!labeled) {
            const context = utils.ownerDocument.createElement('canvas').getContext('2d');
            context.font = `600 9px ${getComputedStyle(utils).fontFamily}`;
            const widest = Math.max(context.measureText('UTILS').width, context.measureText('FLAGS').width);
            expect(widest, 'paired labels are hidden only when they cannot fit').to.be.greaterThan(utils.clientWidth - 4);
        }
        [utils, flags].forEach((cell) => {
            expect(cell.getAttribute('aria-label')).not.to.be.empty;
            const content = cell.firstElementChild.getBoundingClientRect();
            const button = cell.getBoundingClientRect();
            expect(content.width).to.be.at.most(button.width);
            expect(content.height).to.be.at.most(button.height);
            expect(cell.scrollWidth).to.be.at.most(cell.clientWidth);
        });
    });
};

const trayLabelOf = button => button.querySelector('[data-tray-label]');

// 下部トレイのラベルは自身が ellipsis なので、ラベル自身の scrollWidth で「…」切れを確かめる
const assertTrayLabelShown = (selector) => {
    cy.get(datatest(selector)).should(([button]) => {
        const label = trayLabelOf(button);
        expect(getComputedStyle(label).display, `${selector} label display`).to.equal('block');
        expect(label.getBoundingClientRect().width).to.be.greaterThan(0);
        expect(label.scrollWidth, `${selector} label is not ellipsized`).to.be.at.most(label.clientWidth);
        expect(parseFloat(getComputedStyle(button.querySelector('.material-icons')).fontSize)).to.equal(18);
    });
};

const assertTrayLabelHidden = (selector) => {
    cy.get(datatest(selector)).should(([button]) => {
        expect(getComputedStyle(trayLabelOf(button)).display, `${selector} label display`).to.equal('none');
        expect(button.getAttribute('aria-label')).not.to.be.empty;
        expect(button.getAttribute('title')).to.equal(button.getAttribute('aria-label'));
    });
};

// 表示中のラベルがすべて切れておらず、トレイに横スクロールがない
const assertTrayFits = () => {
    cy.get(datatest('tray-context')).should(([tray]) => {
        expect(tray.scrollWidth, 'tray has no horizontal scroll').to.be.at.most(tray.clientWidth);
        tray.querySelectorAll('[data-tray-label]').forEach((label) => {
            if (getComputedStyle(label).display !== 'none') {
                expect(label.scrollWidth, label.textContent).to.be.at.most(label.clientWidth);
            }
        });
    });
};

const visibleTrayLabelCount = tray => Array.from(tray.querySelectorAll('[data-tray-label]'))
    .filter(label => getComputedStyle(label).display !== 'none').length;

// SPAWNミノを置き、トグルを「ブロック化 → ミノ化 → やめる」と進めながら、各状態でトレイが収まることを確かめる。
// 「やめる」の状態では open() がツール切替で選択待ちを解除するため、click() だけを使う
const assertTrayFitsThroughToggleStates = ({ toggleLabelShown = false } = {}) => {
    operations.mode.piece.open();
    operations.mode.piece.spawn.T();
    operations.mode.spawnMinoToggle.open();
    ['to-paint', 'to-mino', 'pick'].forEach((direction, index) => {
        if (index > 0) {
            operations.mode.spawnMinoToggle.click();
        }
        operations.mode.spawnMinoToggle.expectDirection(direction);
        assertTrayFits();
        if (toggleLabelShown) {
            assertTrayLabelShown('tray-spawn-mino-toggle');
        }
    });
    operations.mode.spawnMinoToggle.click();
};

const assertRailOrder = () => {
    const selectors = [
        'btn-editor-import',
        'btn-editor-export',
        'btn-insert-new-page',
        'btn-utils-mode',
        'btn-piece-mode',
        'btn-piece-i',
    ];
    cy.get(selectors.map(datatest).join(',')).then(elements => {
        const tops = selectors.map(selector => elements
            .filter(`[datatest="${selector}"]`)[0].getBoundingClientRect().top);
        expect(tops).to.deep.equal([...tops].sort((left, right) => left - right));
    });
};

const assertRailArrangement = () => {
    const selectors = ['btn-utils-mode', 'btn-piece-mode', 'btn-piece-layout', 'btn-cold-clear',
        'btn-select-mode', 'btn-paint-mode'];
    cy.get(selectors.map(datatest).join(',')).then(elements => {
        const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
        const utilities = rect('btn-utils-mode');
        const piece = rect('btn-piece-mode');
        const play = rect('btn-piece-layout');
        const ai = rect('btn-cold-clear');
        const select = rect('btn-select-mode');
        const paint = rect('btn-paint-mode');
        // UTILSの直下に [PLAY|AI]、その下にPIECE・SELECT・PAINTの縦並びが続く
        expect(play.top - utilities.bottom).to.be.greaterThan(0);
        expect(play.top - utilities.bottom).to.be.lessThan(10);
        expect(Math.abs(play.top - ai.top)).to.be.lessThan(1);
        expect(play.left).to.be.lessThan(ai.left);
        expect(piece.top - play.bottom).to.be.greaterThan(0);
        expect(piece.top - play.bottom).to.be.lessThan(10);
        expect(piece.top).to.be.lessThan(select.top);
        expect(select.top).to.be.lessThan(paint.top);
        // PIECEはSELECT/PAINTと同じ全幅セル
        expect(piece.left).to.be.closeTo(select.left, 1);
        expect(piece.right).to.be.closeTo(select.right, 1);
    });
};

const assertPieceRailTwoColumns = () => {
    const rowPairs = [
        ['btn-piece-layout', 'btn-cold-clear'],
        ['btn-piece-i', 'btn-piece-l'],
        ['btn-piece-o', 'btn-piece-z'],
        ['btn-piece-t', 'btn-piece-j'],
        ['btn-piece-s', 'btn-piece-empty'],
        ['btn-piece-gray', 'btn-piece-palette-spacer'],
    ];
    const selectors = rowPairs.reduce((all, pair) => all.concat(pair), []);
    cy.get([datatest('editor-rail'), datatest('btn-piece-mode'), ...selectors.map(datatest)].join(','))
        .then(elements => {
            const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
            const rail = rect('editor-rail');
            expect(rect('btn-piece-mode').top).to.be.at.least(rail.top - 1);
            rowPairs.forEach(([leftSelector, rightSelector]) => {
                const left = rect(leftSelector);
                const right = rect(rightSelector);
                expect(Math.abs(left.top - right.top)).to.be.lessThan(1);
                expect(left.right).to.be.at.most(right.left);
            });
            selectors.map(rect).forEach(cell => {
                expect(cell.left).to.be.at.least(rail.left);
                expect(cell.right).to.be.at.most(rail.right);
                expect(cell.width).to.be.at.least(28);
                expect(cell.height).to.be.at.least(18);
            });
        });
    cy.get(`${datatest('editor-rail')},${datatest('btn-piece-palette-spacer')}`).then(elements => {
        const rail = elements.filter(datatest('editor-rail'))[0].getBoundingClientRect();
        const lastCell = elements.filter(datatest('btn-piece-palette-spacer'))[0].getBoundingClientRect();
        expect(rail.bottom - lastCell.bottom).to.be.at.least(0);
    });
};

const assertPieceNormalModeRows = () => {
    cy.get([datatest('editor-rail'), datatest('btn-piece-mode'), datatest('btn-select-mode'),
        datatest('btn-paint-mode')].join(','))
        .then(elements => {
            const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
            const rail = rect('editor-rail');
            const piece = rect('btn-piece-mode');
            const select = rect('btn-select-mode');
            const paint = rect('btn-paint-mode');
            // 編集モード3種はPIECE→SELECT→PAINTの縦並び
            expect(piece.top).to.be.lessThan(select.top);
            expect(select.top).to.be.lessThan(paint.top);
            [piece, select, paint].forEach(cell => {
                expect(cell.left).to.be.closeTo(rail.left, 1);
                expect(cell.right).to.be.closeTo(rail.right, 1);
            });
        });
};

const assertPlayRailArrangement = () => {
    const selectors = ['editor-rail', 'btn-cold-clear',
        'btn-piece-save-state', 'btn-piece-reset', 'btn-back-to-edit'];
    // INPUTではPIECE/PAINT/SELECTを並べず、EDITへ戻るボタン1つにまとめる。
    // INPUTにいることは画面が示すので、INPUTセルも置かない
    ['btn-piece-mode', 'btn-paint-mode', 'btn-select-mode', 'btn-piece-layout'].forEach((selector) => {
        cy.get(datatest(selector)).should('not.exist');
    });
    cy.get(selectors.map(datatest).join(',')).then(elements => {
        const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
        const rail = rect('editor-rail');
        const ai = rect('btn-cold-clear');
        const save = rect('btn-piece-save-state');
        const reset = rect('btn-piece-reset');
        const back = rect('btn-back-to-edit');
        // AIが最上段で1行を占める
        expect(ai.left).to.be.closeTo(rail.left, 1);
        expect(ai.right).to.be.closeTo(rail.right, 1);
        // 控えめなピン保存ボタンとRESETを横並びにする
        expect(save.top).to.be.greaterThan(ai.bottom);
        expect(save.top).to.be.closeTo(reset.top, 1);
        expect(save.left).to.be.closeTo(rail.left, 1);
        expect(save.left).to.be.lessThan(reset.left);
        expect(save.width).to.be.lessThan(reset.width);
        expect(reset.right).to.be.closeTo(rail.right, 1);
        // 最下段はRESETの下に全幅のEDITへ戻るボタン。画面移動なので盤面操作より広く離す
        expect(back.top).to.be.greaterThan(reset.bottom);
        expect(back.top - reset.bottom).to.be.greaterThan(save.top - ai.bottom + 4);
        expect(back.left).to.be.closeTo(rail.left, 1);
        expect(back.right).to.be.closeTo(rail.right, 1);
        expect(back.bottom).to.be.at.most(rail.bottom + 1);
    });
    cy.get(datatest('btn-piece-reset')).should('contain.text', 'RESET');
    cy.get(datatest('btn-back-to-edit')).should('contain.text', 'Back to Edit').then(([cell]) => {
        // 狭いレールでも表示名がボタンからはみ出さない
        const button = cell.getBoundingClientRect();
        const content = cell.firstElementChild.getBoundingClientRect();
        expect(content.left).to.be.at.least(button.left - 0.5);
        expect(content.right).to.be.at.most(button.right + 0.5);
        expect(content.bottom).to.be.at.most(button.bottom + 0.5);
        expect(cell.querySelector('.material-icons').textContent).to.equal('edit');
    });
    // AIは全幅セルなので、名前が収まるときはアイコンの右に出す。はみ出さない
    cy.get(datatest('btn-cold-clear')).then(([cell]) => {
        const button = cell.getBoundingClientRect();
        [...cell.children].forEach((child) => {
            const content = child.getBoundingClientRect();
            expect(content.left).to.be.at.least(button.left - 0.5);
            expect(content.right).to.be.at.most(button.right + 0.5);
        });
        if (cell.querySelector('[data-rail-label]') !== null) {
            expect(cell.textContent).to.contain('SOLVE');
        }
    });
    // EDITへ戻るは盤面を操作するセルと地色を変えて、画面移動だと見分けられるようにする
    cy.get(datatest('btn-piece-reset')).then(([reset]) => {
        cy.get(datatest('btn-back-to-edit')).should(([back]) => {
            expect(getComputedStyle(back).backgroundColor)
                .to.not.equal(getComputedStyle(reset).backgroundColor);
        });
    });
};

const assertPieceRailSingleColumn = () => {
    const selectors = [
        'btn-piece-i',
        'btn-piece-l',
        'btn-piece-o',
        'btn-piece-z',
        'btn-piece-t',
        'btn-piece-j',
        'btn-piece-s',
        'btn-piece-empty',
        'btn-piece-gray',
        'btn-piece-palette-spacer',
    ];
    cy.get([datatest('editor-rail'), datatest('btn-piece-mode'), ...selectors.map(datatest)].join(','))
        .then(elements => {
            const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
            const rail = rect('editor-rail');
            expect(rect('btn-piece-mode').top).to.be.at.least(rail.top - 1);
            const cells = selectors.map(rect);
            cells.forEach((cell, index) => {
                expect(cell.left).to.be.closeTo(cells[0].left, 1);
                expect(cell.width).to.be.closeTo(cells[0].width, 1);
                expect(cell.left).to.be.at.least(rail.left);
                expect(cell.right).to.be.at.most(rail.right);
                // PIECE通常はPAINT/SELECTと同じ10セル配置で、セル高も揃える
                expect(cell.height).to.be.at.least(20);
                if (index > 0) {
                    expect(cell.top).to.be.greaterThan(cells[index - 1].top);
                }
            });
            expect(cells[cells.length - 1].bottom).to.be.at.most(rail.bottom);
        });
};

const assertInfiniteToggleFits = () => {
    cy.get(datatest('piece-queue-infinite')).then(toggle => {
        const toggleRect = toggle[0].getBoundingClientRect();
        const checkboxRect = toggle.find(datatest('piece-queue-infinite-checkbox'))[0].getBoundingClientRect();
        const textRect = toggle.find(datatest('piece-queue-infinite-text'))[0].getBoundingClientRect();
        expect(checkboxRect.left).to.be.at.least(toggleRect.left);
        expect(textRect.right).to.be.at.most(toggleRect.right);
        expect(toggle[0].scrollWidth).to.be.at.most(Math.ceil(toggleRect.width));
    });
};

describe('Editor UI final concept', () => {
    beforeEach(() => cy.clearLocalStorage());

    [
        [320, 568, '1'],
        [375, 667, '1'],
        [390, 844, '1'],
        [844, 390, '2'],
    ].forEach(([width, height, railColumns]) => {
        it(`keeps the rail usable at ${width}x${height}`, () => {
            cy.viewport(width, height);
            visit({ mode: 'edit' });

            cy.get(datatest('editor-rail'))
                .should('be.visible')
                .and('have.attr', 'data-columns', railColumns);
            cy.get(`${datatest('editor-field-frame')},${datatest('editor-rail')}`).then(elements => {
                const field = elements.filter(datatest('editor-field-frame'))[0].getBoundingClientRect();
                const rail = elements.filter(datatest('editor-rail'))[0].getBoundingClientRect();
                expect(Math.abs(field.top - rail.top)).to.be.lessThan(1);
                expect(Math.abs(field.bottom - rail.bottom)).to.be.lessThan(1);
            });
            assertRailOrder();
            assertRailArrangement();
            if (width === 390 && height === 844) {
                cy.get(datatest('tray-context')).should('not.have.class', 'editor-context-tray--compact');
            }
            ['btn-paint-mode', 'btn-piece-mode', 'btn-select-mode'].forEach(selector => {
                cy.get(datatest(selector)).should('have.attr', 'aria-label').and('not.be.empty');
            });
            cy.get(datatest('btn-editor-import')).find('.material-icons').should('contain.text', 'file_download');
            cy.get(datatest('btn-editor-export')).find('.material-icons').should('contain.text', 'file_upload');
            // 左端はボタンひとつになるので、320px でも歯車が入る
            assertBottomBar('tools', 'btn-editor-user-settings');
            ['i', 'l', 'o', 'z', 't', 'j', 's', 'empty', 'gray', 'inference'].forEach(piece => {
                cy.get(datatest(`btn-piece-${piece}`)).should('be.visible');
            });
        });
    });

    [
        // 幅, 高さ, mobile, トレイ最小高, レール列数, NEXTミノ最小高, パレットにラベルが出るか
        [320, 568, true, 78, '1', 20, false],
        [375, 667, true, 78, '1', 20, true],
        [390, 844, true, 78, '1', 40, true],
        [844, 390, true, 44, '2', 20, false],
        [1024, 768, false, 66, '1', 40, true],
        [1920, 1080, false, 78, '1', 40, true],
    ].forEach(([width, height, mobile, minimumTrayHeight, paletteColumns, minimumNextMinoHeight]) => {
        it(`keeps the PIECE tray above the bottom bar at ${width}x${height}`, () => {
            cy.viewport(width, height);
            visit({ mode: 'edit', mobile });
            cy.get(datatest('btn-piece-mode')).click();

            // 選択重視（初期レイアウト）はPAINT/SELECTと同じボタン群を並べる
            cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'select');
            cy.get(datatest('editor-rail')).should('have.attr', 'data-columns', paletteColumns);
            if (paletteColumns === '1') {
                assertPieceRailSingleColumn();
                cy.get(datatest('btn-piece-gray')).should('contain.text', 'RESPAWN');
                cy.get(datatest('btn-piece-palette-spacer')).should('be.visible');
            } else {
                assertPieceRailTwoColumns();
            }
            assertPieceNormalModeRows();
            ['btn-editor-import', 'btn-editor-export', 'btn-insert-new-page', 'btn-utils-mode',
                'btn-cold-clear', 'btn-piece-layout'].forEach(selector => {
                cy.get(datatest(selector)).should('be.visible');
            });
            ['btn-piece-inference', 'btn-piece-reset'].forEach(selector => {
                cy.get(datatest(selector)).should('not.exist');
            });
            ['piece-queue-hold', 'piece-queue-next', 'piece-queue-infinite'].forEach(selector => {
                cy.get(datatest(selector)).should('not.exist');
            });

            // 操作重視はキュー枠を出し、ミノパレットを畳む
            operations.mode.piece.layout('play');
            cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
            cy.get(datatest('piece-queue-infinite-checkbox')).should('be.visible');
            assertInfiniteToggleFits();
            assertPlayRailArrangement();
            ['btn-insert-new-page', 'btn-insert-from-clipboard', 'btn-copy-to-clipboard', 'btn-cut-page',
                'btn-editor-import', 'btn-editor-export', 'btn-utils-mode', 'btn-flags-mode',
                'btn-piece-inference', 'btn-piece-i', 'btn-piece-t',
                'btn-piece-empty', 'btn-piece-gray'].forEach(selector => {
                cy.get(datatest(selector)).should('not.exist');
            });
            cy.get(datatest('btn-editor-user-settings')).should('be.visible');
            cy.get([
                datatest('piece-queue-hold'),
                datatest('piece-queue-next'),
                datatest('editor-field-frame'),
                datatest('editor-rail'),
            ].join(',')).each(element => {
                const rect = element[0].getBoundingClientRect();
                expect(rect.left).to.be.at.least(0);
                expect(rect.right).to.be.at.most(width);
            });
            cy.get(`${datatest('editor-field-frame')},${datatest('piece-queue-hold')},`
                + `${datatest('piece-queue-next')}`).then(elements => {
                const field = elements.filter(datatest('editor-field-frame'))[0].getBoundingClientRect();
                [datatest('piece-queue-hold'), datatest('piece-queue-next')].forEach(selector => {
                    const column = elements.filter(selector)[0].getBoundingClientRect();
                    expect(column.width).to.be.at.least(66);
                    expect(column.width / field.width).to.be.at.least(0.28);
                });
            });
            cy.get(datatest('piece-queue-next-0')).then(nextRow => {
                expect(nextRow[0].getBoundingClientRect().height).to.be.at.least(minimumNextMinoHeight);
            });
            cy.get(datatest('tray-context')).then(tray => {
                expect(tray[0].getBoundingClientRect().height).to.be.at.least(minimumTrayHeight);
                cy.get(datatest('tools')).then(tools => {
                    expect(tray[0].getBoundingClientRect().bottom)
                        .to.be.at.most(tools[0].getBoundingClientRect().top);
                });
            });
            cy.get(`${datatest('editor-rail')},${datatest('tools')}`).then(elements => {
                const rail = elements.filter(datatest('editor-rail'))[0].getBoundingClientRect();
                const tools = elements.filter(datatest('tools'))[0].getBoundingClientRect();
                expect(rail.bottom).to.be.at.most(tools.top + 1);
            });
        });
    });

    it('aligns HOLD and NEXT with the 20-row ceiling', () => {
        cy.viewport(1024, 768);
        visit({ mode: 'edit', mobile: false });
        operations.mode.piece.openWithQueues();

        cy.get(datatest('btn-open-replay-input')).should('not.exist');
        cy.get([
            datatest('editor-field-frame'),
            datatest('piece-queue-hold'),
            datatest('piece-queue-next'),
            datatest('btn-input-ai-guide'),
        ].join(',')).then(elements => {
            const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
            const field = rect('editor-field-frame');
            const hold = rect('piece-queue-hold');
            const next = rect('piece-queue-next');
            const aiGuide = rect('btn-input-ai-guide');
            const ceiling = field.top + ((field.height - 4.4) / 23.5) * 2.5 + 1;
            expect(hold.top).to.be.closeTo(ceiling, 2);
            expect(next.top).to.be.closeTo(ceiling, 2);
            expect(hold.top).to.be.closeTo(next.top, 1);
            expect(aiGuide.bottom).to.be.at.most(hold.top + 1);
        });
    });

    it('keeps the field size stable across primary tools on a height-constrained desktop viewport', () => {
        cy.viewport(1024, 768);
        visit({ mode: 'edit', mobile: false });

        cy.get(datatest('editor-field-frame')).then(paintField => {
            const paint = paintField[0].getBoundingClientRect();
            cy.get(datatest('btn-piece-mode')).click();
            cy.get(datatest('editor-field-frame')).then(pieceField => {
                const piece = pieceField[0].getBoundingClientRect();
                ['width', 'height', 'top'].forEach(dimension => {
                    expect(piece[dimension]).to.be.closeTo(paint[dimension], 1);
                });
                cy.get(datatest('btn-select-mode')).click();
                cy.get(datatest('editor-field-frame')).then(selectField => {
                    const select = selectField[0].getBoundingClientRect();
                    ['width', 'height', 'top'].forEach(dimension => {
                        expect(select[dimension]).to.be.closeTo(paint[dimension], 1);
                    });
                });
            });
        });
    });

    it('keeps the production field size and text labels on a phone display', () => {
        cy.viewport(412, 844);
        visit({ mode: 'edit', flagsHidden: false });

        cy.get(datatest('editor-field-frame')).then(field => {
            expect(field[0].getBoundingClientRect().width).to.be.closeTo(307.66, 1);
        });
        [
            ['btn-insert-new-page', 'ADD', 'Add'],
            ['btn-insert-from-clipboard', 'INSERT', 'Insert'],
            ['btn-copy-to-clipboard', 'COPY', 'Copy'],
            ['btn-cut-page', 'CUT', 'Cut'],
            ['btn-piece-mode', 'PIECE', 'PIECE'],
            ['btn-select-mode', 'SELECT', 'SELECT'],
            ['btn-paint-mode', 'PAINT', 'PAINT'],
        ].forEach(([selector, label, ariaLabel]) => {
            cy.get(datatest(selector)).should('have.attr', 'aria-label', ariaLabel);
            cy.get(datatest(selector)).then(([cell]) => {
                if (cell.querySelector('[data-rail-label]') !== null) {
                    expect(cell.textContent).to.contain(label);
                }
            });
        });
        assertRailLabelsFitOrHidden();
        [
            ['btn-piece-layout', 'INPUT'],
            ['btn-cold-clear', 'SOLVE'],
        ].forEach(([selector, label]) => {
            cy.get(datatest(selector)).should('contain.text', label);
        });
        // UTILS｜FLAGSは INPUT｜AI と同じくアイコンの下に名前を積む。入らないフォントではアイコンだけ
        assertPairedLabelsOrIcons();
        // INPUTはキーボードアイコンとラベルを縦に積み、分割セルからはみ出さない
        cy.get(`${datatest('btn-piece-layout')} .material-icons`).should('have.text', 'keyboard');
        cy.get(datatest('btn-piece-layout')).then(([cell]) => {
            const content = cell.firstElementChild.getBoundingClientRect();
            const button = cell.getBoundingClientRect();
            expect(content.height).to.be.at.most(button.height);
            expect(content.width).to.be.at.most(button.width);
        });
    });

    it('shows SELECT and keeps spawn actions from appearing selected', () => {
        cy.viewport(1000, 800);
        visit({ mode: 'edit' });

        cy.get(datatest('btn-select-mode')).should('contain.text', 'SELECT');
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-piece-gray'))
            .should('have.attr', 'aria-label', 'RESPAWN')
            .and('have.attr', 'data-active', 'false');
        cy.get(datatest('btn-piece-empty')).should('have.attr', 'data-active', 'false');

        cy.get(datatest('btn-piece-gray')).click().should('have.attr', 'data-active', 'false');
        cy.get(datatest('btn-piece-empty')).click().should('have.attr', 'data-active', 'false');
    });

    it('links the active mode to its palette and marks empty part slots', () => {
        visit({ mode: 'edit' });

        const paletteFrames = `${datatest('editor-rail')} [datatest^="btn-piece-"]`
            + `:not(${datatest('btn-piece-mode')}):not(${datatest('btn-piece-layout')})`;
        cy.get(paletteFrames).should('have.length', 10);

        const assertPalette = (mode, heading) => {
            cy.get(datatest(`btn-${mode}-mode`)).should('have.attr', 'aria-pressed', 'true');
            cy.get(datatest(`btn-${mode}-mode`)).parent().within(() => {
                cy.get('[datatest$="-mode"][aria-pressed="true"]').should('have.length', 1);
                cy.get('[role="heading"]').should('be.visible').and('have.text', heading);
                cy.get(datatest('btn-piece-i')).should('be.visible');
            });
        };
        assertPalette('paint', 'COLORS');
        cy.get(datatest('btn-paint-mode'))
            .should('have.css', 'background-color', 'rgb(21, 101, 192)')
            .and('have.css', 'color', 'rgb(255, 255, 255)');
        cy.get(datatest('btn-piece-i'))
            .find('[data-palette-swatch="mino-image"]')
            .should('have.attr', 'alt', 'I');
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('not.exist');
        cy.get(datatest('btn-piece-empty'))
            .find('[data-palette-swatch="empty"]')
            .should('have.text', '');
        cy.get(datatest('btn-piece-gray'))
            .find('[data-palette-swatch="gray"]')
            .should('have.text', '');
        cy.get(datatest('btn-piece-inference'))
            .find('[data-palette-swatch="comp"]')
            .should('contain', 'COMP');
        cy.get(datatest('btn-piece-inference'))
            .should('have.attr', 'aria-pressed', 'true')
            .and('have.css', 'box-shadow')
            .and('include', 'rgb(25, 118, 210)');

        cy.get(datatest('btn-piece-mode')).click();
        assertPalette('piece', 'MINOS');
        // PIECE通常は9機能セル＋空きセルの10個
        cy.get(paletteFrames).should('have.length', 10);
        cy.get(datatest('btn-piece-inference')).should('not.exist');
        cy.get(datatest('btn-piece-reset')).should('not.exist');
        cy.get(datatest('btn-piece-palette-spacer'))
            .should('be.visible')
            .and('have.attr', 'aria-hidden', 'true')
            .click({ force: true });
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('btn-piece-i')).find('img').should('exist');

        cy.get(datatest('btn-select-mode')).click();
        assertPalette('select', 'PARTS');
        cy.get('[data-empty-part-slot]').should('have.length', 9).first().should('have.css', 'border-style', 'dashed');
        cy.get(datatest('btn-piece-i')).find('img').should('not.exist');
        cy.get(datatest('btn-piece-i'))
            .find('[data-palette-swatch]')
            .should('not.exist');

        cy.get(datatest('btn-piece-i')).click()
            .should('have.css', 'background-color', 'rgb(244, 248, 253)')
            .and('have.css', 'color', 'rgb(51, 51, 51)');
    });

    it('replaces only the PAINT mino swatches when the mino design is enabled', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });
        operations.menu.setPaintPaletteMinoDesign(true);

        const minos = ['i', 'l', 'o', 'z', 't', 'j', 's'];
        minos.forEach((name) => {
            cy.get(datatest(`btn-piece-${name}`))
                .find('[data-palette-swatch="mino-image"]')
                .should('have.attr', 'alt', name.toUpperCase());
        });
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino"]').should('not.exist');

        // Non-mino cells keep their current design.
        cy.get(datatest('btn-piece-empty')).find('[data-palette-swatch="empty"]').should('exist');
        cy.get(datatest('btn-piece-gray')).find('[data-palette-swatch="gray"]').should('exist');
        cy.get(datatest('btn-piece-inference')).find('[data-palette-swatch="comp"]').should('contain', 'COMP');

        // The image stays inside its cell.
        cy.get(datatest('btn-piece-i')).then((cell) => {
            const cellRect = cell[0].getBoundingClientRect();
            cy.get(datatest('btn-piece-i')).find('img').then((image) => {
                const imageRect = image[0].getBoundingClientRect();
                expect(imageRect.width).to.be.lessThan(cellRect.width + 1);
                expect(imageRect.height).to.be.lessThan(cellRect.height + 1);
            });
        });

        // Behaviour is unchanged: the cell still selects the I piece and draws it.
        cy.get(datatest('btn-piece-i')).click().should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('btn-piece-i')).should('have.attr', 'aria-label', 'I');
        operations.mode.block.click(1, 1);
        cy.get(block(1, 1)).should('have.attr', 'color', Color.I.Normal);

        // SELECT and PIECE palettes are untouched by the setting.
        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch]').should('not.exist');
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-piece-i')).find('img').should('exist');
        cy.get(datatest('btn-piece-i')).find('[data-palette-swatch="mino-image"]').should('not.exist');
    });

    it('fits the PAINT mino images inside a two-column rail', () => {
        cy.viewport(844, 390);
        cy.clearLocalStorage();
        visit({ mode: 'edit' });
        operations.menu.setPaintPaletteMinoDesign(true);

        cy.get(datatest('editor-rail')).should('have.attr', 'data-columns', '2');
        cy.get(datatest('btn-piece-i')).then((cell) => {
            const cellRect = cell[0].getBoundingClientRect();
            cy.get(datatest('btn-piece-i')).find('img').then((image) => {
                const imageRect = image[0].getBoundingClientRect();
                expect(imageRect.width).to.be.greaterThan(0);
                expect(imageRect.width).to.be.lessThan(cellRect.width + 1);
                expect(imageRect.height).to.be.lessThan(cellRect.height + 1);
            });
        });
    });

    it('opens the PIECE tray instead of settings on a phone tap', () => {
        cy.viewport(375, 667);
        visit({ mode: 'edit' });

        cy.get(datatest('btn-piece-mode')).click();

        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-piece-grid')).should('be.visible');
        cy.get(datatest('mdl-user-settings')).should('not.exist');
    });

    it('keeps the PAINT tray hidden when selecting another palette entry', () => {
        visit({ mode: 'edit' });

        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('tray-context')).should('not.exist');
        cy.get(datatest('btn-piece-t')).click();
        cy.get(datatest('tray-context')).should('not.exist');
    });

    it('keeps transformed select previews at normal brightness', () => {
        visit({ mode: 'edit' });

        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);
        operations.mode.block.click(2, 1);
        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 2, y: 1 });

        cy.get(datatest('tray-select-rotate-left')).click();
        cy.get(block(1, 1)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(1, 2)).should('have.attr', 'color', Color.T.Normal);

        cy.get(datatest('tray-select-mirror')).click();
        cy.get(block(1, 1)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(1, 2)).should('have.attr', 'color', Color.T.Normal);
    });

    it('removes the bottom-bar home button while keeping the paint entry point', () => {
        visit({ mode: 'edit' });

        cy.get(datatest('btn-drawing-tool')).should('not.exist');
        cy.get(datatest('btn-paint-mode')).should('be.visible');
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('tray-paint-pen')).should('be.visible');
    });

    it('preserves the active tool while opening and closing inspectors', () => {
        visit({ mode: 'edit', flagsHidden: false });
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');

        cy.get(datatest('btn-utils-mode')).click();
        cy.get(datatest('overlay-utils')).should('be.visible');
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('btn-inspector-close')).click();
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('btn-utils-mode')).should('be.focused');

        cy.get(datatest('btn-flags-mode')).click();
        cy.get(datatest('overlay-flags')).should('be.visible');
        cy.get('body').type('{esc}');
        cy.get(datatest('overlay-flags')).should('not.exist');
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
    });

    it('drags inspectors by their heading and shows flag checkboxes', () => {
        visit({ mode: 'edit', flagsHidden: false });

        cy.get(datatest('btn-utils-mode')).click();
        let beforeLeft;
        cy.get(datatest('overlay-utils')).then($overlay => {
            beforeLeft = $overlay[0].getBoundingClientRect().left;
            cy.get(datatest('overlay-heading')).then($heading => {
                const rect = $heading[0].getBoundingClientRect();
                const startX = rect.left + 20;
                const startY = rect.top + rect.height / 2;
                cy.get(datatest('overlay-heading')).trigger('pointerdown', {
                    button: 0, clientX: startX, clientY: startY, pointerId: 1, pointerType: 'mouse',
                });
                cy.document().trigger('pointermove', {
                    clientX: startX - 40, clientY: startY + 20, pointerId: 1, pointerType: 'mouse',
                });
                cy.document().trigger('pointerup', { clientX: startX - 40, clientY: startY + 20, pointerId: 1 });
            });
        });
        cy.get(datatest('overlay-utils')).then($overlay => {
            expect($overlay[0].getBoundingClientRect().left).to.be.lessThan(beforeLeft);
        });

        cy.get(datatest('overlay-utils')).find(datatest('btn-inspector-close')).click();
        cy.get(datatest('btn-flags-mode')).click();
        cy.get(datatest('overlay-flags')).find('button').not(datatest('btn-inspector-close')).each($button => {
            cy.wrap($button).find('[datatest$="-checkbox"]').should('have.length', 1);
        });
    });

    it('toggles the PAINT tray and keeps PIECE as a direct mode entry', () => {
        cy.viewport(320, 568);
        visit({ mode: 'edit' });

        // Default: paint mode active, context tray and the independent comment row are visible.
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-context')).should('be.visible');
        cy.get(datatest('tray-context')).should('have.class', 'editor-context-tray--compact');
        cy.get(datatest('text-comment')).should('be.visible');
        cy.get(datatest('field-bottom-tray')).then(tray => {
            const trayRect = tray[0].getBoundingClientRect();
            cy.get(datatest('editor-field-frame')).then(field => {
                const fieldRect = field[0].getBoundingClientRect();
                expect(Math.abs(fieldRect.bottom - trayRect.bottom)).to.be.at.most(3);
            });
        });

        // Pressing the already-active mode button again hides the tray (the rising row is shown instead).
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('tray-context')).should('not.exist');
        cy.get(datatest('text-comment')).should('be.visible');

        // Selecting a different tool brings the tray back.
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('tray-context')).should('be.visible');

        // PIECE is a direct entry: selecting it again keeps the normal PIECE layout open.
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-context')).should('be.visible');

        // PAINT is the explicit exit from PIECE/Play.
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-context')).should('be.visible');
    });

    it('keeps PAINT and SELECT at one tray layout without covering COMP', () => {
        cy.viewport(320, 568);
        visit({ mode: 'edit' });

        const readGeometry = () => cy.get(`${datatest('editor-field-frame')},${datatest('editor-rail')}`)
            .then(elements => {
                const rect = selector => elements.filter(datatest(selector))[0].getBoundingClientRect();
                const copyRect = value => ({ bottom: value.bottom, height: value.height,
                    left: value.left, right: value.right, top: value.top, width: value.width });
                return { field: copyRect(rect('editor-field-frame')), rail: copyRect(rect('editor-rail')) };
            });
        const assertSameGeometry = (expected, actual) => {
            ['field', 'rail'].forEach(area => {
                ['bottom', 'height', 'left', 'right', 'top', 'width'].forEach(property => {
                    expect(actual[area][property]).to.be.closeTo(expected[area][property], 0.5);
                });
            });
        };
        const assertCommentDoesNotCoverComp = () => cy.get(`${datatest('text-comment')},${datatest('btn-piece-inference')}`)
            .then(elements => {
                const comment = elements.filter(datatest('text-comment'))[0].getBoundingClientRect();
                const compElement = elements.filter(datatest('btn-piece-inference'))[0];
                const comp = compElement.getBoundingClientRect();
                expect(comp.bottom).to.be.at.most(comment.top);
                // Cypress runs the spec in a separate document from the app under test.
                // Hit-test the AUT document so this checks the actual COMP button layer.
                const hit = compElement.ownerDocument.elementFromPoint(
                    comp.left + comp.width / 2, comp.bottom - 1,
                );
                expect(hit === compElement || compElement.contains(hit)).to.equal(true);
            });
        const assertCommentIsBelowTray = () => cy.get(`${datatest('text-comment')},${datatest('field-bottom-tray')}`)
            .then(elements => {
                const comment = elements.filter(datatest('text-comment'))[0].getBoundingClientRect();
                const tray = elements.filter(datatest('field-bottom-tray'))[0].getBoundingClientRect();
                expect(comment.top).to.be.at.least(tray.bottom - 1);
            });

        let trayGeometry;
        readGeometry().then(geometry => {
            trayGeometry = geometry;
        });
        cy.get(datatest('text-comment')).should('be.visible');
        assertCommentDoesNotCoverComp();
        assertCommentIsBelowTray();
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('text-comment')).should('be.visible');
        readGeometry().then(geometry => {
            assertSameGeometry(trayGeometry, geometry);
        });
        assertCommentDoesNotCoverComp();

        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('tray-context')).should('be.visible');
        cy.get(datatest('text-comment')).should('be.visible');
        readGeometry().then(geometry => {
            assertSameGeometry(trayGeometry, geometry);
        });
        assertCommentDoesNotCoverComp();
        assertCommentIsBelowTray();
        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('text-comment')).should('be.visible');
        readGeometry().then(geometry => {
            assertSameGeometry(trayGeometry, geometry);
        });
        assertCommentDoesNotCoverComp();
    });

    it('spawns from PIECE palette clicks and keeps PIECE active for reset/delete', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-piece-t')).find('img').should('exist');
        cy.get(datatest('btn-piece-empty')).find('img').should('not.exist');
        cy.get(datatest('btn-piece-t')).click();
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });

        cy.get(datatest('btn-piece-empty')).click();
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('tray-piece-harddrop')).should('be.disabled');
        cy.get(datatest('btn-piece-gray')).click();
        cy.get(datatest('tray-piece-harddrop')).should('not.be.disabled');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('drags the spawn mino from PAINT without painting over it', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.tools.home();
        operations.mode.block.I();

        operations.mode.block.click(4, 20);

        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');
        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('restores the previous PAINT color after switching from eraser to pen', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-i')).click();
        cy.get(datatest('tray-paint-erase')).click();
        cy.get(datatest('tray-paint-pen')).click();

        cy.get(datatest('btn-piece-i')).should('have.attr', 'aria-pressed', 'true');
    });

    it('deletes the spawn mino when PAINT eraser is used on it', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.tools.home();
        cy.get(datatest('btn-piece-empty')).click();
        cy.get(datatest('tray-paint-erase')).should('have.attr', 'aria-pressed', 'true');

        operations.mode.block.click(4, 20);

        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('not.have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('deletes the spawn mino when PAINT eraser drag reaches it', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.tools.home();
        cy.get(datatest('btn-piece-empty')).click();

        operations.mode.block.drag({ x: 0, y: 0 }, { x: 4, y: 20 });

        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('not.have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('deletes the spawn mino when empty fill drag reaches it', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.fill.open();
        cy.get(datatest('btn-piece-empty')).click();

        operations.mode.block.drag({ x: 0, y: 0 }, { x: 4, y: 20 });

        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('not.have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('selects, copies, and spawns a rectangular part from a paint slot', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);
        operations.mode.block.click(2, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 2, y: 1 });
        cy.get(datatest('tray-selection-summary')).should('contain', '2×1');
        cy.get(datatest('tray-select-copy')).click();
        cy.get('[datatest^="tray-part-"]').should('not.exist');
        cy.get(datatest('btn-piece-i-pin'))
            .should('have.css', 'color', 'rgb(117, 117, 117)')
            .and('have.css', 'opacity', '0.45')
            .and('have.css', 'border-top-width', '0px');
        cy.get(datatest('btn-piece-i-pin')).click();
        cy.get(datatest('btn-piece-gray-pin')).should('have.attr', 'aria-label', 'Unpin');
        cy.get(datatest('tray-select-part-pin')).should('not.exist');
        cy.get(datatest('tray-select-rotate-left')).should('be.visible');
        cy.get(datatest('tray-select-rotate-right')).should('be.visible');
        cy.get(datatest('btn-piece-inference')).click();
        cy.get(datatest('btn-piece-inference')).should('have.attr', 'aria-pressed', 'false');
        cy.get(datatest('btn-piece-gray')).click();
        // 占有列(x=4..5)は空なので、着地面 y=0 の3マス上に出る。
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);
        cy.get(datatest('btn-piece-gray')).click();
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);
        // プレビュー内から掴んで運ぶ。掴んだセルとパーツのセルの相対位置は保たれる。
        operations.mode.block.drag({ x: 4, y: 3 }, { x: 5, y: 5 });
        cy.get(block(5, 5)).should('have.attr', 'color', Color.T.Normal);
        // 移動したプレビューは「外側クリック」で初めてフィールドへ確定される仕様のため、
        // 範囲外をクリックしてコミットしてから undo で取り消せることを確認する。
        operations.mode.block.click(0, 10);
        cy.get('[datatest^="tray-part-"]').should('not.exist');
        cy.get(block(5, 5)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(6, 5)).should('have.attr', 'color', Color.T.Normal);
        cy.get(datatest('btn-undo')).click();
        cy.get(block(5, 5)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(block(6, 5)).should('not.have.attr', 'color', Color.T.Normal);
    });

    it('keeps the grabbed cell of a SELECT part under the pointer', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);
        cy.get(datatest('btn-piece-l')).click();
        operations.mode.block.click(2, 1);
        cy.get(datatest('btn-piece-i')).click();
        operations.mode.block.click(1, 2);
        cy.get(datatest('btn-piece-z')).click();
        operations.mode.block.click(2, 2);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 2, y: 2 });
        cy.get(datatest('tray-selection-summary')).should('contain', '2×2');
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-i')).click();
        // 2×2 のパーツは占有列(x=4..5)の着地面 y=0 の3マス上、x=4..5, y=3..4 に表示される。
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(5, 4)).should('have.attr', 'color', Color.Z.Normal);

        // 画面上の右上セル（配列では x=5, y=4）を掴んで運ぶ。
        operations.mode.block.drag({ x: 5, y: 4 }, { x: 7, y: 10 });

        cy.get(block(6, 9)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(7, 9)).should('have.attr', 'color', Color.L.Normal);
        cy.get(block(6, 10)).should('have.attr', 'color', Color.I.Normal);
        cy.get(block(7, 10)).should('have.attr', 'color', Color.Z.Normal);
        // 旧実装では掴んだセルが左下へ寄り、パーツはここに現れていた。
        cy.get(block(8, 11)).should('not.have.attr', 'color', Color.Z.Normal);
        cy.get(block(7, 11)).should('not.have.attr', 'color', Color.T.Normal);

        operations.mode.block.click(0, 0);
        cy.get(block(6, 9)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(7, 10)).should('have.attr', 'color', Color.Z.Normal);
    });

    it('keeps the SPAWN mino visible under a SELECT part preview', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('btn-piece-i')).click();
        operations.mode.block.click(1, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-i')).click();
        operations.mode.block.drag({ x: 4, y: 3 }, { x: 4, y: 20 });

        mino(Piece.T, Rotation.Spawn)(4, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('settles a SELECT part in place when the first tap starts outside the preview', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-i')).click();
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);

        // プレビュー外の初回タップは現在位置で確定し、同じタッチで矩形選択を始める。
        operations.mode.block.drag({ x: 3, y: 5 }, { x: 5, y: 7 });

        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(3, 5)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(datatest('tray-selection-summary')).should('contain', '3×3');

        cy.get(datatest('btn-undo')).click();
        cy.get(block(4, 3)).should('not.have.attr', 'color', Color.T.Normal);
    });

    it('commits a moved SELECT range when switching to PAINT or PIECE', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 4, y: 5 });
        cy.get(block(4, 5)).should('have.attr', 'color', Color.T.Normal);

        // PAINT へ遷移すると移動先が確定し、元の位置には戻らない。
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(block(1, 1)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(block(4, 5)).should('have.attr', 'color', Color.T.Normal);

        // 確定した移動は Undo で元に戻せる。
        cy.get(datatest('btn-undo')).click();
        cy.get(block(1, 1)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(4, 5)).should('not.have.attr', 'color', Color.T.Normal);

        // PIECE へ遷移したときも同様に確定する。
        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 6, y: 3 });
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(block(1, 1)).should('not.have.attr', 'color', Color.T.Normal);
        cy.get(block(6, 3)).should('have.attr', 'color', Color.T.Normal);
    });

    it('spawns a SELECT part three rows above the landing surface', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-i')).click();
        // 1×1 のパーツの占有列は x=4。空なので着地面 y=0 の3マス上に出る。
        cy.get(block(4, 3)).should('have.attr', 'color', Color.T.Normal);

        // 占有列に3段、占有列の外(x=0)にはより高い地形を作る。
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('btn-piece-gray')).click();
        operations.mode.block.dragToUp(4, { from: 0, to: 2 });
        operations.mode.block.dragToUp(0, { from: 0, to: 8 });

        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('btn-piece-i')).click();
        // 着地面 y=3 の3マス上。占有列の外の高さは影響しない。
        cy.get(block(4, 6)).should('have.attr', 'color', Color.T.Normal);
        cy.get(block(4, 2)).should('have.attr', 'color', Color.Gray.Normal);

        // 天井付近では従来と同じ最上段に収まる。
        cy.get(datatest('btn-paint-mode')).click();
        cy.get(datatest('btn-piece-gray')).click();
        operations.mode.block.dragToUp(4, { from: 3, to: 21 });

        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('btn-piece-i')).click();
        cy.get(block(4, 22)).should('have.attr', 'color', Color.T.Normal);
    });

    it('uses SELECT stock long press to toggle clipping without changing transparency', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);

        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 1, y: 1 });
        cy.get(datatest('tray-select-copy')).click();
        cy.get(datatest('btn-piece-inference')).should('have.attr', 'data-active', 'true');
        cy.get(datatest('btn-piece-i-pin')).should('have.attr', 'aria-label', 'Pin');

        cy.get(datatest('btn-piece-i')).trigger('pointerdown', { pointerId: 1, button: 0 });
        cy.wait(600);
        cy.get(datatest('btn-piece-i')).trigger('pointerup', { pointerId: 1, button: 0 });

        cy.get(datatest('btn-piece-gray-pin')).should('have.attr', 'aria-label', 'Unpin');
        cy.get(datatest('btn-piece-inference')).should('have.attr', 'data-active', 'true');
        cy.get(datatest('btn-select-mode')).should('have.attr', 'data-active', 'true');
    });

    it('opens PIECE instead of the saved INPUT layout on a PAINT mino long press', () => {
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-layout')).click();
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
        cy.get(datatest('btn-back-to-edit')).click();
        cy.get(datatest('btn-paint-mode')).should('have.attr', 'aria-pressed', 'true');

        cy.get(datatest('btn-piece-i')).trigger('pointerdown', { pointerId: 1, button: 0 });
        cy.wait(600);
        cy.get(datatest('btn-piece-i')).trigger('pointerup', { pointerId: 1, button: 0 });

        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'select');
    });

    it('returns from INPUT to the editing screen it was entered from with EDIT', () => {
        visit({ mode: 'edit' });
        [
            ['btn-paint-mode', 'none'],
            ['btn-select-mode', 'none'],
            ['btn-piece-mode', 'select'],
        ].forEach(([origin, pieceLayout]) => {
            cy.get(datatest(origin)).click();
            cy.get(datatest('btn-piece-layout')).click();
            cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', 'play');
            cy.get(datatest('btn-back-to-edit')).should('have.attr', 'aria-label', 'Back to Edit').click();
            cy.get(datatest('editor-rail')).should('have.attr', 'data-piece-layout', pieceLayout);
            cy.get(datatest(origin)).should('have.attr', 'aria-pressed', 'true');
        });
    });

    it('uses the configured DAS for PIECE tray end movement', () => {
        visit({ mode: 'edit' });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.moveToRightEndByTrayLongPress();

        mino(Piece.T, Rotation.Spawn)(8, 20).forEach(selector => {
            cy.get(selector).should('have.attr', 'color', Color.T.Highlight2);
        });
    });

    it('keeps the context tray in the bottom slot on wide PC layouts', () => {
        cy.viewport(1024, 768);
        visit({ mode: 'edit', mobile: false });
        cy.get(datatest('editor-context-inspector')).should('not.exist');

        cy.viewport(1920, 1080);
        cy.reload();
        cy.get(datatest('editor-context-inspector')).should('not.exist');
        cy.get(datatest('tray-context')).should('be.visible');
        cy.get(datatest('tray-context')).should('have.class', 'editor-context-tray');
        cy.get(datatest('tray-context')).then(tray => {
            cy.get(datatest('tools')).then(tools => {
                expect(tray[0].getBoundingClientRect().bottom)
                    .to.be.at.most(tools[0].getBoundingClientRect().top);
            });
        });
        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('tray-select-copy')).should('be.visible');
        cy.get(datatest('tray-select-part-pin')).should('not.exist');
    });
});

describe('Editor rail and tray label fit', () => {
    it('keeps uppercase rail labels and Japanese accessible names', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit', lng: 'ja', flagsHidden: true });

        // 言語が切り替わったことを読み上げ名で確かめてから、表示名を確認する
        cy.get(datatest('btn-insert-new-page')).should('have.attr', 'aria-label', '追加');
        [
            ['btn-insert-new-page', 'ADD', '追加'],
            ['btn-insert-from-clipboard', 'INSERT', '挿入'],
            ['btn-copy-to-clipboard', 'COPY', 'コピー'],
            ['btn-cut-page', 'CUT', '切り取り'],
        ].forEach(([selector, label, ariaLabel]) => {
            cy.get(datatest(selector)).should('have.attr', 'aria-label', ariaLabel)
                .and('have.attr', 'title', ariaLabel);
            cy.get(datatest(selector)).then(([cell]) => {
                if (cell.querySelector('[data-rail-label]') !== null) {
                    expect(cell.querySelector('[data-rail-label]').textContent).to.equal(label);
                }
            });
        });
        assertRailLabelsFitOrHidden([...RAIL_LABEL_SELECTORS, 'btn-utils-mode']);
    });

    it('keeps rail labels inside their cells on a 375px phone, including selected cells', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit', flagsHidden: true });

        assertRailLabelsFitOrHidden([...RAIL_LABEL_SELECTORS, 'btn-utils-mode']);
        cy.get(datatest('btn-select-mode')).click();
        cy.get(datatest('btn-select-mode')).should('have.attr', 'aria-pressed', 'true')
            .and('have.css', 'font-weight', '600');
        assertRailLabelsFitOrHidden([...RAIL_LABEL_SELECTORS, 'btn-utils-mode']);
        cy.get(datatest('btn-piece-mode')).click();
        cy.get(datatest('btn-piece-mode')).should('have.attr', 'aria-pressed', 'true');
        assertRailLabelsFitOrHidden([...RAIL_LABEL_SELECTORS, 'btn-utils-mode']);
    });

    it('keeps the paired UTILS and FLAGS labels inside their cells when opened', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit', flagsHidden: false });

        assertPairedLabelsOrIcons();
        [['btn-utils-mode', 'overlay-utils'], ['btn-flags-mode', 'overlay-flags']].forEach(([selector, overlay]) => {
            cy.get(datatest(selector)).click();
            cy.get(datatest(selector)).should('have.css', 'font-weight', '600');
            assertPairedLabelsOrIcons();
            cy.get(datatest(overlay)).find(datatest('btn-inspector-close')).click();
        });
    });

    it('hides rail labels on a short phone but keeps accessible names', () => {
        cy.viewport(320, 568);
        visit({ mode: 'edit', flagsHidden: true });

        cy.get('[data-rail-label]').should('not.exist');
        RAIL_LABEL_SELECTORS.forEach((selector) => {
            cy.get(datatest(selector)).should('have.attr', 'aria-label').and('not.be.empty');
        });
    });

    it('labels the active paint tool and the spawn toggle on a 375px phone', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit' });

        // 3つの状態それぞれで、トグルの名前が切れずに出る
        assertTrayFitsThroughToggleStates({ toggleLabelShown: true });
        assertTrayLabelShown('tray-paint-pen');
        ['tray-paint-erase', 'tray-paint-fill', 'tray-paint-fill-row'].forEach(assertTrayLabelHidden);

        // 選択中のツールが変わると、名前の表示もそのボタンへ移る
        cy.get(datatest('tray-paint-erase')).click();
        assertTrayLabelShown('tray-paint-erase');
        assertTrayLabelHidden('tray-paint-pen');
        assertTrayFits();
    });

    it('keeps the English paint tray labels in the Japanese locale on a 375px phone', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit', lng: 'ja' });

        // エディタ画面のボタン名は日本語ロケールでも英語に揃える（AGENTS.md の UI 用語方針）
        cy.get(datatest('tray-paint-pen')).should('have.attr', 'aria-label', 'Pen');
        assertTrayFits();
        assertTrayLabelShown('tray-paint-pen');
        assertTrayLabelHidden('tray-paint-erase');
        assertTrayFitsThroughToggleStates();
    });

    it('keeps the paint tray without horizontal scroll on a 320px phone', () => {
        cy.viewport(320, 812);
        visit({ mode: 'edit' });

        // どの候補が選ばれるかはフォント次第なので、候補ごとの期待値は Jest で確かめる
        assertTrayFits();
        cy.get(datatest('tray-context')).should(([tray]) => {
            expect(visibleTrayLabelCount(tray)).to.be.greaterThan(0);
        });
        cy.get(datatest('tray-paint-fill')).click();
        assertTrayFits();
        cy.get(datatest('tray-paint-pen')).click();
        assertTrayFitsThroughToggleStates();
    });

    it('shows the selection summary and icon-only select tools on a 375px phone', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit' });
        cy.get(datatest('btn-piece-t')).click();
        operations.mode.block.click(1, 1);
        operations.mode.block.click(2, 1);
        cy.get(datatest('btn-select-mode')).click();
        operations.mode.block.drag({ x: 1, y: 1 }, { x: 2, y: 1 });

        cy.get(datatest('tray-selection-summary')).should('contain', '2×1');
        assertTrayFits();
        ['tray-select-copy', 'tray-select-cut', 'tray-select-rotate-left', 'tray-select-rotate-right',
            'tray-select-mirror'].forEach(assertTrayLabelHidden);
    });

    it('keeps the slide and comment trays without horizontal scroll', () => {
        cy.viewport(375, 812);
        visit({ mode: 'edit' });

        operations.mode.slide.open();
        cy.get(datatest('tray-slide-done')).should('be.visible');
        assertTrayFits();
        cy.get(datatest('tray-slide-done')).click();

        operations.mode.comment.open();
        cy.get(datatest('tray-comment-done')).should('be.visible');
        assertTrayFits();
    });

    it('labels every tray button on a desktop and adapts after the window narrows', () => {
        cy.viewport(1920, 1080);
        visit({ mode: 'edit', mobile: false });

        cy.get(datatest('tray-context')).should('be.visible');
        ['tray-paint-pen', 'tray-paint-erase', 'tray-paint-fill', 'tray-paint-fill-row', 'tray-spawn-mino-toggle']
            .forEach(assertTrayLabelShown);
        assertTrayFits();

        // サイドパネルで盤面が狭くなっても、幅に合わせてラベルの出し方が切り替わる
        cy.viewport(1280, 800);
        operations.editorPanel.enable();
        cy.get(datatest('tray-context')).should('be.visible');
        assertTrayFits();
        cy.get(datatest('tray-context')).should(([tray]) => {
            expect(visibleTrayLabelCount(tray)).to.be.greaterThan(0);
        });
        operations.editorPanel.disable();

        cy.viewport(375, 812);
        assertTrayFits();
        assertTrayLabelShown('tray-paint-pen');
    });
});

// 下部バーの左・中央・右の区画の中身。入れ物（datatest なしで子が複数の div）は中のボタンに展開する
const bottomBarItems = (wrapper) => {
    const items = [];
    Array.from(wrapper.children).forEach((region) => {
        Array.from(region.children).forEach((item) => {
            if (item.tagName === 'DIV' && !item.hasAttribute('datatest') && item.children.length > 1) {
                items.push(...Array.from(item.children));
            } else {
                items.push(item);
            }
        });
    });
    return items;
};

const assertBottomBar = (toolsSelector, settingsSelector) => {
    cy.get(datatest(toolsSelector)).should(([tools]) => {
        const bar = tools.getBoundingClientRect();
        const items = bottomBarItems(tools.querySelector('.nav-wrapper'))
            .map(element => ({ element, rect: element.getBoundingClientRect() }));
        expect(items.length).to.be.greaterThan(3);
        items.forEach(({ element, rect }) => {
            const name = element.getAttribute('datatest') || element.tagName;
            expect(rect.left, `${name} left`).to.be.at.least(bar.left - .5);
            expect(rect.right, `${name} right`).to.be.at.most(bar.right + .5);
        });
        items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
            const overlap = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
            const names = [a, b].map(({ element }) => element.getAttribute('datatest') || element.tagName);
            expect(overlap, `overlap of ${names.join(' and ')}`).to.be.at.most(.5);
        }));

        const rectOf = name => tools.querySelector(`[datatest="${name}"]`).getBoundingClientRect();
        const menu = rectOf('btn-open-menu');
        const separator = rectOf('tools-cluster-separator');
        expect(menu.right).to.be.closeTo(bar.right - 3, 1);
        if (settingsSelector === null) {
            // Edit の最も狭い幅では歯車を出さない
            expect(tools.querySelector('[datatest$="-user-settings"]')).to.equal(null);
            expect(separator.right).to.be.at.most(menu.left + .5);
        } else {
            const settings = rectOf(settingsSelector);
            expect(settings.right).to.be.closeTo(menu.left, 1);
            expect(separator.right).to.be.at.most(settings.left + .5);
        }
        expect(tools.querySelector('[datatest="btn-open-menu"] i').textContent).to.equal('more_vert');
    });
};

// 同じテストの中で hash だけ違う URL を開いても再読み込みされないため、visit は reload: true で呼ぶ
const openListScreen = ({ tree }) => {
    operations.editView.select('list');
    cy.get(datatest('list-view-tools')).should('be.visible');
    if (tree) {
        operations.tree.enableInList();
        operations.tree.expectEnabled(true);
    }
};

const assertDisabledToolButton = (selector, disabled) => {
    cy.get(datatest(selector)).should('have.attr', 'aria-disabled', disabled ? 'true' : 'false')
        .find('i').should(([icon]) => {
            expect(icon.textContent.trim()).not.to.equal('');
            expect(getComputedStyle(icon).color).to.equal(disabled ? 'rgba(255, 255, 255, 0.4)' : 'rgb(255, 255, 255)');
        });
};

describe('Bottom bar', () => {
    beforeEach(() => cy.clearLocalStorage());

    [[420, 800], [375, 667], [320, 568]].forEach(([width, height]) => {
        it(`keeps the settings and more buttons at the right end of every screen at ${width}x${height}`, () => {
            cy.viewport(width, height);

            visit({ reload: true, fumen: 'v115@vhAAgH' });
            assertBottomBar('tools', 'btn-reader-user-settings');

            visit({ reload: true, mode: 'edit' });
            assertBottomBar('tools', 'btn-editor-user-settings');

            openListScreen({ tree: false });
            assertBottomBar('list-view-tools', 'btn-list-view-user-settings');
            cy.get(datatest('btn-list-view-import')).should('be.visible');

            visit({ reload: true, mode: 'edit' });
            openListScreen({ tree: true });
            assertBottomBar('list-view-tools', 'btn-list-view-user-settings');
            // ツリー管理のスイッチはツールバーにないので、ON でも 320px まで取り込み・書き出しが入る
            cy.get(datatest('btn-list-view-import')).should('be.visible');
            cy.get(datatest('btn-list-view-export')).should('be.visible');
        });
    });

    [[375, 667], [320, 568]].forEach(([width, height]) => {
        it(`keeps long page counts inside the bottom bar at ${width}x${height}`, () => {
            cy.viewport(width, height);

            visit({ reload: true, fumen: emptyPagesFumen(150) });
            cy.get(datatest('text-pages')).should('have.text', '1 / 150');
            assertBottomBar('tools', 'btn-reader-user-settings');

            visit({ reload: true, mode: 'edit', fumen: emptyPagesFumen(1826), sleepInMill: 1000 });
            cy.get(datatest('text-pages')).should('contain.text', '1');
            assertBottomBar('tools', 'btn-editor-user-settings');
            operations.menu.lastPage();
            cy.get(datatest('text-pages')).should('contain.text', '1826');
            // 左端のボタンはラベルをアイコンの下に置いて詰めるので、320px でも歯車を残したまま '1826' が入る。
            // 歯車を隠す最後の手段は 'opens import and export from the more sheet when the bar hides them' で確かめる
            assertBottomBar('tools', 'btn-editor-user-settings');

            visit({ reload: true, fumen: emptyPagesFumen(1826), sleepInMill: 1000 });
            operations.menu.lastPage();
            cy.get(datatest('text-pages')).should('contain.text', '1826');
            assertBottomBar('tools', 'btn-reader-user-settings');
        });
    });

    it('puts the page text at the center of the bar when both sides fit', () => {
        const expectCentered = () => {
            cy.get(datatest('tools')).should(([tools]) => {
                const bar = tools.getBoundingClientRect();
                const page = tools.querySelector('[datatest="text-pages"]').getBoundingClientRect();
                expect((page.left + page.right) / 2).to.be.closeTo((bar.left + bar.right) / 2, 1);
            });
        };
        cy.viewport(1024, 768);

        visit({ reload: true, fumen: emptyPagesFumen(8) });
        expectCentered();

        visit({ reload: true, mode: 'edit', fumen: emptyPagesFumen(8) });
        expectCentered();
    });

    [[1024, 768], [571, 865], [375, 667]].forEach(([width, height]) => {
        it(`keeps the same tab size and position on Reader, Edit, List and Tree at ${width}x${height}`, () => {
            const rects = [];
            // 狭い幅ではタブの代わりにボタンひとつ（data-view を持つ）になる。その大きさと位置も画面をまたいでそろう
            const recordTabs = (toolsSelector, groupSelector) => {
                cy.get(datatest(toolsSelector)).find(datatest(groupSelector)).find('[role="radio"], [data-view]').then(($tabs) => {
                    rects.push(Array.from($tabs).map((tab) => {
                        const rect = tab.getBoundingClientRect();
                        return [Math.round(rect.left), Math.round(rect.width)];
                    }));
                });
            };
            cy.viewport(width, height);

            visit({ reload: true, fumen: emptyPagesFumen(8) });
            recordTabs('tools', 'reader-view-tabs');
            operations.readerView.edit();
            recordTabs('tools', 'edit-view-tabs');
            operations.editView.select('list');
            recordTabs('list-view-tools', 'edit-view-tabs');
            operations.editView.select('tree');
            recordTabs('list-view-tools', 'edit-view-tabs');

            cy.then(() => {
                // Reader は Tree データがないので Tree タブがない。あるタブだけを比べる
                const [reader, edit, list, tree] = rects;
                expect(edit.slice(0, reader.length)).to.deep.equal(reader);
                expect(tree).to.deep.equal(list);
                if (width >= 1024) {
                    expect(list).to.deep.equal(edit);
                }
            });
            if (width < 1024) {
                // 狭い幅の List / Tree は、Field の戻るボタンを Edit のボタンひとつと同じ左端に置く
                cy.get(datatest('list-view-tools')).find(datatest('btn-edit-view-field')).should(($back) => {
                    expect(Math.round($back[0].getBoundingClientRect().left)).to.equal(rects[1][0][0]);
                });
            }
        });
    });

    it('keeps the bottom bar apart with shortcut labels', () => {
        cy.viewport(420, 800);
        visit({ reload: true, mode: 'edit' });
        operations.menu.openUserSettings();
        operations.menu.selectUserSettingsTab('keys');
        cy.get(datatest('switch-shortcut-label')).check({ force: true });
        cy.get(datatest('btn-save')).click();
        cy.get(datatest('mdl-user-settings')).should('not.exist');
        assertBottomBar('tools', 'btn-editor-user-settings');

        operations.editView.select('list');
        cy.get(datatest('list-view-tools')).should('be.visible');
        assertBottomBar('list-view-tools', 'btn-list-view-user-settings');
    });

    it('keeps the keyboard focus on the Field / List / Tree tabs across the editing screens', () => {
        cy.viewport(1024, 768);
        visit({ reload: true, mode: 'edit' });
        const arrow = (key, view) => {
            cy.focused().trigger('keydown', { key, code: key });
            cy.get(datatest(`btn-edit-view-${view}`)).should('have.attr', 'aria-checked', 'true');
            cy.focused().should('have.attr', 'datatest', `btn-edit-view-${view}`);
        };

        // Tab はフォーカス移動に使い、既定で Tab に割り当てた List のショートカットを動かさない
        cy.get(datatest('btn-edit-view-field')).focus().trigger('keydown', { key: 'Tab', code: 'Tab' });
        cy.get(datatest('tools')).should('be.visible');
        cy.get(datatest('list-view-tools')).should('not.exist');

        // 画面が変わってタブが描き直されても、選んだタブにフォーカスが残る
        arrow('ArrowRight', 'list');
        cy.get(datatest('list-view-tools')).should('be.visible');
        arrow('ArrowRight', 'tree');
        arrow('ArrowLeft', 'list');
        arrow('ArrowLeft', 'field');
        cy.get(datatest('tools')).should('be.visible');
    });

    it('opens import and export from the more sheet when the bar hides them', () => {
        // Edit が歯車を隠すのも、List が取り込み・書き出しを隠すのも、最小対応幅より狭いときだけ。
        // 最小対応幅より狭い幅で最後の手段を確かめる
        cy.viewport(250, 568);
        visit({ reload: true, mode: 'edit' });
        cy.get(datatest('tools')).find(datatest('btn-editor-user-settings')).should('not.exist');
        openListScreen({ tree: true });
        cy.get(datatest('btn-list-view-import')).should('not.exist');

        operations.listView.openImport();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('btn-import')).should('exist');
        cy.get(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-list-view-menu')).should('not.exist');

        operations.listView.openExport();
        cy.get(datatest('mdl-list-view-menu')).should('be.visible');
        cy.get(datatest('btn-export-url')).should('exist');
    });

    it('does not start a new fumen on a long press of the more button', () => {
        visit({
            mode: 'edit',
            fumen: 'v115@vhGyOY3AFLDmClcJSAVjiSAVG88AYS88AZPUABCowA?BR4K6Bl/UtClfJSASE7SAyltSATzarDMjzCATEJm/I3LJtK?JUBJAgH',
        });
        operations.mode.block.Gray();
        operations.mode.block.click(0, 0);
        cy.get(block(0, 0)).invoke('attr', 'color').then((color) => {
            cy.get(datatest('btn-open-menu')).trigger('pointerdown', { button: 0 });
            cy.wait(800);
            cy.get(datatest('btn-open-menu')).trigger('pointerup', { button: 0 });
            cy.wait(300);
            cy.get(datatest('text-pages')).should('have.text', '1 / 7');
            cy.get(block(0, 0)).should('have.attr', 'color', color);
        });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[O](L)J;#Q=[S](Z)T;hello');

        cy.get(datatest('btn-open-menu')).click();
        cy.get('.bottom-sheet').should('be.visible');
    });

    it('draws disabled navigation buttons as faded icons', () => {
        visit({ reload: true, mode: 'edit', fumen: emptyPagesFumen(3) });
        assertDisabledToolButton('btn-undo', true);
        assertDisabledToolButton('btn-back-page', true);
        assertDisabledToolButton('btn-next-page', false);

        visit({ reload: true, fumen: emptyPagesFumen(3) });
        assertDisabledToolButton('btn-back-page', true);
        assertDisabledToolButton('btn-next-page', false);
        operations.menu.lastPage();
        cy.get(datatest('text-pages')).should('have.text', '3 / 3');
        assertDisabledToolButton('btn-back-page', false);
        assertDisabledToolButton('btn-next-page', true);
    });

    it('opens both UTILS shortcuts directly', () => {
        visit({ mode: 'edit' });
        operations.mode.utils.open();
        cy.get(datatest('btn-pc-finder')).scrollIntoView().click();
        operations.pcFinder.close();
        operations.mode.utils.open();
        cy.get(datatest('btn-open-replay')).scrollIntoView().click();
        cy.get(datatest('replay-screen')).should('exist');
    });

    it('keeps one SOLVE dialog mounted and remembers the active tool', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit' });

        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible')
            .and('have.class', 'modal-fixed-footer');
        cy.get(datatest('tab-solver-ai')).should('have.attr', 'aria-selected', 'true');
        // 各タブは名前の下に一行の説明を持ち、別物の3ツールを見分けられるようにする
        cy.get(datatest('tab-solver-ai-caption')).should('be.visible').and('have.text', 'Suggest next moves');
        cy.get(datatest('tab-solver-pc-caption')).should('be.visible').and('have.text', 'Find perfect clears');
        cy.get(datatest('tab-solver-cover-caption')).should('be.visible').and('have.text', 'Setup success rate');
        cy.get(`${datatest('btn-cold-clear')} .material-icons`).should('have.text', 'tips_and_updates');
        cy.get(datatest('mdl-cold-clear-menu')).then(([aiEl]) => {
            const aiRect = aiEl.getBoundingClientRect();
            cy.get(datatest('tab-solver-pc')).click();
            cy.get(datatest('mdl-pc-finder')).should('be.visible')
                .and('have.class', 'modal-fixed-footer')
                .then(([pcEl]) => {
                    expect(pcEl).to.equal(aiEl);
                    const pcRect = pcEl.getBoundingClientRect();
                    expect(pcRect.height).to.be.closeTo(aiRect.height, 2);
                    expect(pcRect.width).to.be.closeTo(aiRect.width, 2);
                    expect(pcRect.top).to.be.closeTo(aiRect.top, 2);
                });
        });
        cy.get(datatest('tab-solver-pc')).should('have.attr', 'aria-selected', 'true');

        operations.pcFinder.close();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-pc-finder')).should('be.visible');

        cy.get(datatest('tab-solver-cover')).click();
        cy.get(datatest('mdl-cover-finder')).should('be.visible');
        cy.get(datatest('tab-solver-cover')).should('have.attr', 'aria-selected', 'true');
        operations.coverFinder.close();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cover-finder')).should('be.visible');

        cy.get(datatest('tab-solver-ai')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
        cy.get(datatest('btn-cold-clear-menu-close')).click();
    });
});
