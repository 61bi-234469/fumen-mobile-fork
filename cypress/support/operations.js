import { datatest } from './common';

const fieldPoint = (canvasElement, x, y) => {
    const rect = canvasElement.getBoundingClientRect();
    const pitch = (rect.width - 1) / 10;
    const blockSize = pitch - 1;
    // 盤面サイズは develop 時点の計算式と完全に一致（トレイ/せり上がり部は
    // 盤面下部の枠に重ねて表示するだけで、盤面自体の縦位置には影響しない）。
    const fieldHeight = pitch * 23.5 + 4.4;
    const fieldTop = (rect.height - fieldHeight) / 2;
    const yField = 22 - y;
    const blockTop = fieldTop + Math.max(0, yField - 0.5) * blockSize + yField + 1;
    return {
        x: x * pitch + 1 + blockSize / 2,
        y: blockTop + (yField === 0 ? blockSize / 4 : blockSize / 2),
    };
};
// せり上がり部(y<0)を操作する前に、下部枠がトレイ表示ならせり上がり部へ切り替える。
// せり上がり部⇔トレイは排他表示のため、トレイが出ているとせり上がり部を操作できない。
// 専用の切替ボタンは廃止されたため、選択中のモードボタンをもう一度押すトグル動作で閉じる。
const ensureSentLineVisible = () => {
    cy.get('body').then(($body) => {
        if ($body.find('[datatest="tray-context"]').length > 0) {
            const activeTool = '[datatest="btn-piece-mode"][aria-pressed="true"],'
                + '[datatest="btn-select-mode"][aria-pressed="true"],'
                + '[datatest="btn-paint-mode"][aria-pressed="true"]';
            if ($body.find('[datatest="btn-piece-mode"][aria-pressed="true"]').length > 0) {
                cy.get('[datatest="btn-piece-mode"]').click();
                cy.get(activeTool).click();
            } else {
                cy.get(activeTool).click();
            }
        }
    });
    cy.get('[datatest="tray-context"]').should('not.exist');
};
// インスペクタ（utils/flags）のバックドロップはエディタ全面を覆う（z-index 20）ため、開いたままだと
// モードボタンやレール操作のクリックが「covered by another element」で失敗する。トグル操作だけして
// 閉じずに次の操作へ進むスペック（例: flags.lockToOff 直後の home()）を許容するため、
// モード切替前に開いているインスペクタを明示的に閉じる。
const closeInspectorIfOpen = () => {
    cy.get('body').then(($body) => {
        const close = $body.find('[datatest="btn-inspector-close"]');
        if (close.length > 0) {
            cy.get(datatest('btn-inspector-close')).click();
            cy.get(datatest('btn-inspector-close')).should('not.exist');
        }
    });
};
// モードボタンは「選択中に再度押すとトレイを閉じる」トグル動作になったため、事前に「既に選択中か」を
// 判定して押下をスキップする方式は使わない（インスペクタ（utils/flags）がトレイの上に被さっている場合、
// トレイの DOM 自体は残っているため誤って「表示中」と判定してしまう）。必ず一度押し、
// その結果トレイが閉じてしまっていたら（インスペクタも必ず閉じているはずなので）もう一度押して開き直す。
// INPUTのレールにはPIECE/PAINT/SELECTが無く、EDITへ戻るボタンだけがある。モードを切り替える前に戻る。
const leaveInputLayout = () => {
    cy.get('body').then(($body) => {
        if ($body.find('[datatest="btn-back-to-edit"]').length > 0) {
            cy.get(datatest('btn-back-to-edit')).click();
            cy.get(datatest('btn-back-to-edit')).should('not.exist');
        }
    });
};
const ensureModeActive = (selector) => {
    closeInspectorIfOpen();
    leaveInputLayout();
    cy.get(datatest(selector)).click();
    cy.get('body').then(($body) => {
        const nowActive = $body.find(`[datatest="${selector}"][aria-pressed="true"]`).length > 0
            && $body.find('[datatest="tray-context"]').length > 0;
        if (!nowActive) {
            cy.get(datatest(selector)).click();
        }
    });
};
// PAINT はスライド/コメントモードでも primaryTool:'paint' のまま aria-pressed が true になるため、
// 汎用の ensureModeActive では区別できない。PAINT のペントレイが出ているかで直接判定する。
const ensurePaintPenHome = () => {
    closeInspectorIfOpen();
    leaveInputLayout();
    cy.get(datatest('btn-paint-mode')).click();
    cy.get('body').then(($body) => {
        if ($body.find('[datatest="tray-paint-pen"]').length === 0) {
            cy.get(datatest('btn-paint-mode')).click();
        }
    });
    cy.get(datatest('tray-paint-pen')).click();
};
const pressPieceShortcut = (code) => {
    cy.get('body').trigger('keydown', { code });
    cy.get('body').trigger('keyup', { code });
};
const pressPieceShortcutToEnd = (code) => {
    cy.get('body').trigger('keydown', { code });
    cy.wait(200);
    cy.get('body').trigger('keyup', { code });
};
const longPress = (selector) => {
    cy.get(datatest(selector)).trigger('pointerdown', { pointerId: 1, button: 0 });
    cy.wait(550);
    cy.get(datatest(selector)).trigger('pointerup', { pointerId: 1, button: 0 });
};
// PIECE状態のレイアウトを揃える。ミノパレット(btn-piece-i など)は通常レイアウトだけに、
// HOLD/NEXTキューはPlayレイアウトだけに存在する。PIECE状態でないときは何もしない。
// Playへは Play セルを押す。通常へは EDIT で戻り、戻り先がPIECE以外ならPIECEセルを押す。
const ensurePieceLayout = (layout) => {
    cy.get('body').then(($body) => {
        const rail = $body.find('[datatest="editor-rail"][data-piece-layout]');
        const current = rail.length > 0 ? rail.attr('data-piece-layout') : 'none';
        if (current === 'none' || current === layout) {
            return;
        }
        if (layout === 'play') {
            cy.get(datatest('btn-piece-layout')).click();
            return;
        }
        leaveInputLayout();
        cy.get(datatest('editor-rail')).then(($rail) => {
            if ($rail.attr('data-piece-layout') !== 'select') {
                cy.get(datatest('btn-piece-mode')).click();
            }
        });
    });
};

const spawnPieceForScenario = (selector) => {
    ensurePieceLayout('select');
    cy.get(datatest('tray-piece-harddrop')).then(dropButton => {
        if (!dropButton.prop('disabled')) {
            operations.mode.tools.nextPage();
        }
        longPress(selector);
    });
};

// PC Finder / Cover fold the import options under a toggle; unfold it before touching them
const openImportOptions = (selector) => {
    cy.get(datatest(selector)).then(($toggle) => {
        if ($toggle.attr('aria-expanded') !== 'true') {
            cy.wrap($toggle).click();
        }
    });
    cy.get(datatest(selector)).should('have.attr', 'aria-expanded', 'true');
};

// Field / List / Tree の切替。広い幅ではタブ、狭い幅ではボタンひとつ（押すと data-view の表示へ、
// 長押しで残りの表示へ）。編集用 List 画面の狭い幅は、Field の戻るボタンと List / Tree のタブ（どれもタブと同じ datatest）。
// どの形でも同じ手順で切り替えられるようにする
const selectView = (group, tabPrefix, view) => {
    cy.get(datatest(group)).then(($group) => {
        if ($group.find(datatest(`${tabPrefix}${view}`)).length > 0) {
            cy.get(datatest(`${tabPrefix}${view}`)).click();
            return;
        }
        const $single = $group.find(datatest(`${group}-single`));
        if ($single.attr('data-current') === view) {
            return;
        }
        if ($single.attr('data-view') === view) {
            cy.get(datatest(`${group}-single`)).click();
        } else {
            operations.editView.longPressSingle(group);
        }
    });
    expectViewSelected(group, tabPrefix, view);
};

const expectViewSelected = (group, tabPrefix, view) => {
    cy.get(datatest(group)).should(($group) => {
        const $tab = $group.find(datatest(`${tabPrefix}${view}`));
        if ($tab.length > 0) {
            expect($tab.attr('aria-checked')).to.equal('true');
        } else {
            expect($group.find(datatest(`${group}-single`)).attr('data-current')).to.equal(view);
        }
    });
};

export const operations = {
    screen: {
        writable: () => {
            cy.get(datatest('btn-open-menu')).click();
            cy.get(datatest('btn-writable')).click();
            cy.wait(500);
        },
        readonly: () => {
            cy.get(datatest('btn-open-menu')).click();
            cy.get(datatest('btn-readonly')).click();
            cy.wait(500);
        },
    },
    mode: {
        block: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                }
                // home() enters the PAINT mode used by the drawing helpers.
            },
            Completion: () => {
                cy.get(datatest('btn-piece-inference')).click();
                cy.wait(100);
            },
            J: () => {
                cy.get(datatest('btn-piece-j')).click();
                cy.wait(100);
            },
            L: () => {
                cy.get(datatest('btn-piece-l')).click();
                cy.wait(100);
            },
            O: () => {
                cy.get(datatest('btn-piece-o')).click();
                cy.wait(100);
            },
            I: () => {
                cy.get(datatest('btn-piece-i')).click();
                cy.wait(100);
            },
            T: () => {
                cy.get(datatest('btn-piece-t')).click();
                cy.wait(100);
            },
            S: () => {
                cy.get(datatest('btn-piece-s')).click();
                cy.wait(100);
            },
            Z: () => {
                cy.get(datatest('btn-piece-z')).click();
                cy.wait(100);
            },
            Gray: () => {
                cy.get(datatest('btn-piece-gray')).click();
                cy.wait(100);
            },
            Empty: () => {
                cy.get(datatest('btn-piece-empty')).click();
                cy.wait(100);
            },
            click: (x, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const point = fieldPoint(canvas[0], x, y);
                    cy.get('#canvas-container .konvajs-content').click(point.x, point.y);
                });
            },
            drag: ({ x: fromX, y: fromY }, { x: toX, y: toY }) => {
                if (fromY < 0 || toY < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], fromX, fromY);
                    const end = fieldPoint(canvas[0], toX, toY);
                    let body = cy.get('#canvas-container .konvajs-content').trigger('mousedown', start.x, start.y);
                    const maxCount = 10;
                    for (let count = 0; count <= maxCount; count++) {
                        const ratio = count / maxCount;
                        body = body.trigger('mousemove',
                            start.x + (end.x - start.x) * ratio,
                            start.y + (end.y - start.y) * ratio);
                    }
                    body.trigger('mouseup', end.x, end.y);
                });
            },
            dragToRight: ({ from, to }, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], from, y);
                    const end = fieldPoint(canvas[0], to, y);
                    let body = cy.get('#canvas-container .konvajs-content').trigger('mousedown', start.x, start.y);
                    const maxCount = 10;
                    for (let count = 0; count <= maxCount; count++) {
                        const ratio = count / maxCount;
                        body = body.trigger('mousemove', start.x + (end.x - start.x) * ratio, start.y);
                    }
                    body.trigger('mouseup', end.x, end.y);
                });
            },
            // Start a piece drag and leave the pointer held at the destination.
            // This is used to verify behavior while the field drag is still active.
            dragHoldStart: ({ from, to }, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], from, y);
                    const end = fieldPoint(canvas[0], to, y);
                    const contentSelector = '#canvas-container .konvajs-content';
                    cy.get(contentSelector).trigger('mousedown', start.x, start.y);
                    const maxCount = 10;
                    for (let count = 0; count <= maxCount; count++) {
                        const ratio = count / maxCount;
                        cy.get(contentSelector).trigger(
                            'mousemove', start.x + (end.x - start.x) * ratio, start.y,
                        );
                    }
                });
            },
            dragHoldEnd: (x, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const point = fieldPoint(canvas[0], x, y);
                    cy.get('#canvas-container .konvajs-content').trigger('mouseup', point.x, point.y);
                });
            },
            dragToUp: (x, { from, to }) => {
                if (from < 0 || to < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], x, from);
                    const end = fieldPoint(canvas[0], x, to);
                    const contentSelector = '#canvas-container .konvajs-content';
                    cy.get(contentSelector).trigger('mousedown', start.x, start.y);
                    const maxCount = 10;
                    for (let count = 0; count <= maxCount; count++) {
                        const ratio = count / maxCount;
                        // Field actions reopen the current page and can replace the
                        // Konva content node. Re-query it for every event so a drag
                        // crossing the sent-line/field boundary is not truncated.
                        cy.get(contentSelector).trigger(
                            'mousemove', start.x, start.y + (end.y - start.y) * ratio,
                        );
                    }
                    cy.get(contentSelector).trigger('mouseup', end.x, end.y);
                });
            },
            // 高速ポインタの再現: 開始セルと終了セルのイベントだけを発火する。
            // 中間セルはアプリ側のストローク補間で埋まることを検証する用途。
            dragSparse: ({ from, to }, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], from, y);
                    const end = fieldPoint(canvas[0], to, y);
                    let body = cy.get('#canvas-container .konvajs-content').trigger('mousedown', start.x, start.y);
                    body = body.trigger('mousemove', end.x, end.y);
                    body.trigger('mouseup', end.x, end.y);
                });
            },
            // 右クリック（button: 2）は主ツールに関係なく消しゴムとして働くため、
            // PAINT / SELECT / PIECE のどのスペックからでも使う。
            rightClick: (x, y) => {
                if (y < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const point = fieldPoint(canvas[0], x, y);
                    const contentSelector = '#canvas-container .konvajs-content';
                    cy.get(contentSelector).trigger('mousedown', point.x, point.y, { button: 2 });
                    cy.get(contentSelector).trigger('mouseup', point.x, point.y, { button: 2 });
                });
            },
            rightDrag: ({ x: fromX, y: fromY }, { x: toX, y: toY }) => {
                if (fromY < 0 || toY < 0) {
                    ensureSentLineVisible();
                }
                cy.get('#canvas-container').then(canvas => {
                    const start = fieldPoint(canvas[0], fromX, fromY);
                    const end = fieldPoint(canvas[0], toX, toY);
                    // 盤面操作はページを開き直してKonvaのcontentノードを差し替えることがあるため、
                    // dragToUpと同様にイベントごとに引き直す。
                    const contentSelector = '#canvas-container .konvajs-content';
                    cy.get(contentSelector).trigger('mousedown', start.x, start.y, { button: 2 });
                    const maxCount = 10;
                    for (let count = 0; count <= maxCount; count++) {
                        const ratio = count / maxCount;
                        cy.get(contentSelector).trigger(
                            'mousemove',
                            start.x + (end.x - start.x) * ratio,
                            start.y + (end.y - start.y) * ratio,
                            { button: 2 },
                        );
                    }
                    cy.get(contentSelector).trigger('mouseup', end.x, end.y, { button: 2 });
                });
            },
        },
        fill: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                }
                cy.get(datatest('tray-paint-fill')).click();
            },
            J: () => {
                cy.get(datatest('btn-piece-j')).click();
                cy.wait(100);
            },
            L: () => {
                cy.get(datatest('btn-piece-l')).click();
                cy.wait(100);
            },
            O: () => {
                cy.get(datatest('btn-piece-o')).click();
                cy.wait(100);
            },
            I: () => {
                cy.get(datatest('btn-piece-i')).click();
                cy.wait(100);
            },
            T: () => {
                cy.get(datatest('btn-piece-t')).click();
                cy.wait(100);
            },
            S: () => {
                cy.get(datatest('btn-piece-s')).click();
                cy.wait(100);
            },
            Z: () => {
                cy.get(datatest('btn-piece-z')).click();
                cy.wait(100);
            },
            Gray: () => {
                cy.get(datatest('btn-piece-gray')).click();
                cy.wait(100);
            },
            Empty: () => {
                cy.get(datatest('btn-piece-empty')).click();
                cy.wait(100);
            },
        },
        utils: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                }
                cy.get(datatest('btn-utils-mode')).click();
                cy.get(datatest('overlay-utils')).should('be.visible');
            },
            // UTILSは項目を選ぶと自動で閉じる（「開いたままにする」設定が無効の既定時）。
            // 項目を選ばずに開いたままのケースだけ明示的に閉じたいので、残っているときだけ押す。
            close: () => {
                cy.get('body').then(($body) => {
                    if ($body.find('[datatest="overlay-utils"]').length > 0) {
                        cy.get(datatest('overlay-utils')).find(datatest('btn-inspector-close')).click();
                    }
                });
                cy.get(datatest('overlay-utils')).should('not.exist');
            },
            clearToEnd: () => {
                operations.mode.utils.open();
                cy.get(datatest('btn-clear-to-end')).click();
                cy.get(datatest('overlay-utils')).should('not.exist');
                cy.wait(100);
            },
            clearPast: () => {
                operations.mode.utils.open();
                cy.get(datatest('btn-clear-past')).click();
                cy.get(datatest('overlay-utils')).should('not.exist');
                cy.wait(100);
            },
            spawnMinoToggle: () => {
                operations.mode.utils.open();
                cy.get(datatest('btn-spawn-mino-toggle')).click();
                cy.get(datatest('overlay-utils')).should('not.exist');
                cy.wait(100);
            },
            // AI·PC ハブからパフェ探索を開く。PIECE で操作中のミノを残したいときは home: false
            openPcFinder: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                } else {
                    closeInspectorIfOpen();
                }
                cy.get(datatest('btn-cold-clear')).click();
                cy.get(datatest('tab-solver-pc')).should('be.visible').then(($tab) => {
                    if ($tab.attr('aria-selected') !== 'true') {
                        cy.wrap($tab).click();
                    }
                });
                cy.get(datatest('mdl-pc-finder')).should('be.visible');
            },
            openCoverFinder: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                } else {
                    closeInspectorIfOpen();
                }
                cy.get(datatest('btn-cold-clear')).click();
                cy.get(datatest('tab-solver-cover')).should('be.visible').then(($tab) => {
                    if ($tab.attr('aria-selected') !== 'true') {
                        cy.wrap($tab).click();
                    }
                });
                cy.get(datatest('mdl-cover-finder')).should('be.visible');
            },
        },
        // SPAWNミノ⇄ペイントの相互変換。方向はボタンの data-direction に出るので、
        // 押す前に「どちらへ変換されるか」をspec側から検証できる。
        spawnMinoToggle: {
            // PAINTのペントレイを出す。ツール切替は対象選択待ちを解除するため、
            // pick中のspecからは呼ばずに click だけを使う。
            open: () => {
                ensurePaintPenHome();
            },
            click: () => {
                cy.get(datatest('tray-spawn-mino-toggle')).click();
                cy.wait(100);
            },
            expectDirection: (direction) => {
                cy.get(datatest('tray-spawn-mino-toggle'))
                    .should('have.attr', 'data-direction', direction);
            },
            expectDisabled: () => {
                cy.get(datatest('tray-spawn-mino-toggle')).should('be.disabled');
            },
            shortcut: () => {
                cy.get('body').trigger('keydown', { code: 'KeyB' });
                cy.get('body').trigger('keyup', { code: 'KeyB' });
                cy.wait(100);
            },
        },
        flags: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                }
                cy.get(datatest('btn-flags-mode')).click();
                cy.get(datatest('overlay-flags')).should('be.visible');
            },
            close: () => {
                cy.get(datatest('overlay-flags')).find(datatest('btn-inspector-close')).click();
                cy.get(datatest('overlay-flags')).should('not.exist');
            },
            lockToOn: () => {
                cy.get(datatest('btn-lock-flag-off')).click();
            },
            lockToOff: () => {
                cy.get(datatest('btn-lock-flag-on')).click();
            },
            riseToOn: () => {
                cy.get(datatest('btn-rise-flag-off')).click();
            },
            riseToOff: () => {
                cy.get(datatest('btn-rise-flag-on')).click();
            },
            mirrorToOn: () => {
                cy.get(datatest('btn-mirror-flag-off')).click();
            },
            mirrorToOff: () => {
                cy.get(datatest('btn-mirror-flag-on')).click();
            },
        },
        piece: {
            open: () => {
                ensureModeActive('btn-piece-mode');
            },
            // HOLD/NEXTキューを使うシナリオ向け。PIECE状態に入ってから操作重視へ切り替える。
            openWithQueues: () => {
                ensureModeActive('btn-piece-mode');
                ensurePieceLayout('play');
            },
            layout: (layout) => {
                ensurePieceLayout(layout);
            },
            toggleInfiniteQueue: () => {
                // ∞7bagはPlayレイアウトのNEXT直下だけに表示する。
                ensurePieceLayout('play');
                cy.get(datatest('piece-queue-infinite-checkbox')).click();
                cy.wait(100);
            },
            toggleSevenBagGray: () => {
                ensurePieceLayout('play');
                cy.get(datatest('piece-queue-seven-bag-gray-checkbox')).click();
                cy.wait(100);
            },
            toggleAiGuide: () => {
                ensurePieceLayout('play');
                cy.get(datatest('btn-input-ai-guide')).click();
            },
            waitAiGuideReady: () => {
                cy.get(datatest('btn-input-ai-guide'), { timeout: 15000 })
                    .should('have.attr', 'data-status', 'ready');
            },
            // AI ガイド欄の下段。押すと Cold Clear / Sold Slear を切り替える
            switchAiEngineTo: (engine) => {
                ensurePieceLayout('play');
                cy.get(datatest('btn-input-ai-engine')).then(($button) => {
                    if ($button.attr('data-engine') !== engine) {
                        cy.wrap($button).click();
                    }
                });
                cy.get(datatest('btn-input-ai-engine')).should('have.attr', 'data-engine', engine);
            },
            resetBoard: () => {
                // 盤面RESETはPlayレイアウトの右下だけに表示する。
                ensurePieceLayout('play');
                cy.get(datatest('btn-piece-reset')).click();
                cy.wait(100);
            },
            resetPiece: () => {
                // リスポーンはPIECEの通常レイアウトだけに残っている。
                ensurePieceLayout('select');
                cy.get(datatest('btn-piece-gray')).click();
            },
            draw: () => {
                ensurePieceLayout('select');
                cy.get(datatest('btn-piece-t')).click();
            },
            rotateToRight: () => {
                cy.get(datatest('tray-piece-rotate-right')).click();
            },
            rotateToLeft: () => {
                cy.get(datatest('tray-piece-rotate-left')).click();
            },
            rotateTo180: () => {
                // Rotate180ショートカット(KeyA)は rotationSystem が SRS+ のときだけ有効
                // (src/actions/field_editor.ts rotateTo180)。デフォルト(SRS)では無反応になるため、
                // E2Eでは右回転2回で180回転相当を行う（スポーン直後の空中ではキック差は生じない）。
                operations.mode.piece.rotateToRight();
                operations.mode.piece.rotateToRight();
            },
            moveToRight: () => {
                pressPieceShortcut('ArrowRight');
            },
            moveToRightEnd: () => {
                pressPieceShortcutToEnd('ArrowRight');
            },
            moveToLeft: () => {
                pressPieceShortcut('ArrowLeft');
            },
            moveToLeftEnd: () => {
                pressPieceShortcutToEnd('ArrowLeft');
            },
            moveToRightEndByTrayLongPress: () => {
                longPress('tray-piece-move-right');
            },
            moveToLeftEndByTrayLongPress: () => {
                longPress('tray-piece-move-left');
            },
            softdrop: () => {
                cy.get(datatest('tray-piece-softdrop')).click();
            },
            harddrop: () => {
                cy.get(datatest('tray-piece-harddrop')).click();
            },
            place: (piece, rotation, x, y) => {
                operations.mode.piece.open();
                const pieceButton = {
                    '1': 'i',
                    '2': 'l',
                    '3': 'o',
                    '4': 'z',
                    '5': 't',
                    '6': 'j',
                    '7': 's',
                }[piece];
                spawnPieceForScenario(`btn-piece-${pieceButton}`);

                if (rotation === 'Left') {
                    operations.mode.piece.rotateToLeft();
                } else if (rotation === 'Right') {
                    operations.mode.piece.rotateToRight();
                } else if (rotation === 'Reverse') {
                    operations.mode.piece.rotateTo180();
                }

                // PIECE mode moves the current mino to the coordinate under the
                // pointer.  Start from the spawn area so the helper exercises
                // the same drag path as a user placing a piece on the field.
                operations.mode.block.drag({ x: 4, y: 20 }, { x, y });
            },
            spawn: {
                T: () => {
                    spawnPieceForScenario('btn-piece-t');
                },
                S: () => {
                    spawnPieceForScenario('btn-piece-s');
                },
                Z: () => {
                    spawnPieceForScenario('btn-piece-z');
                },
                O: () => {
                    spawnPieceForScenario('btn-piece-o');
                },
                I: () => {
                    spawnPieceForScenario('btn-piece-i');
                },
                L: () => {
                    spawnPieceForScenario('btn-piece-l');
                },
                J: () => {
                    spawnPieceForScenario('btn-piece-j');
                },
            },
        },
        comment: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                }
                cy.get(datatest('btn-comment-mode')).click();
                cy.get(datatest('text-comment')).should('be.visible');
            },
        },
        tools: {
            open: () => {
                ensurePaintPenHome();
            },
            duplicatePage: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home()
                }
                cy.get(datatest('btn-insert-page')).click();
            },
            removePage: () => {
                operations.mode.tools.home();
                cy.get(datatest('btn-cut-page')).click();
            },
            addNewPage: () => {
                cy.get(datatest('btn-insert-new-page')).click();
            },
            convertToGray: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                }
                cy.get(datatest('btn-convert-to-gray')).click();
            },
            clearField: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                }
                cy.get(datatest('btn-clear-field')).click();
            },
            mirror: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                }
                cy.get(datatest('btn-mirror')).click();
            },
            undo: () => {
                cy.get(datatest('btn-undo')).click();
            },
            redo: () => {
                cy.get(datatest('btn-redo')).click();
            },
            home: () => {
                ensurePaintPenHome();
            },
            nextPage: () => {
                // 新UXではページ送りボタン(btn-next-page)は末尾で新規ページを作らず、
                // ページ追加は別の「+」ボタン(btn-insert-page)に分離された。
                // 旧来の nextPageOrNewPage と同じ「末尾なら新規ページ作成、途中なら移動」を再現する。
                // リーダーには btn-insert-page が無いので、その場合は従来通り移動のみ。
                cy.get('body').then(($body) => {
                    const canInsert = $body.find('[datatest="btn-insert-page"]').length > 0;
                    if (!canInsert) {
                        cy.get(datatest('btn-next-page')).click();
                        return;
                    }
                    cy.get(datatest('text-pages')).invoke('text').then((text) => {
                        const [current, max] = text.split('/').map(value => parseInt(value.trim(), 10));
                        if (current >= max) {
                            cy.get(datatest('btn-insert-page')).click();
                        } else {
                            cy.get(datatest('btn-next-page')).click();
                        }
                    });
                });
            },
            backPage: () => {
                cy.get(datatest('btn-back-page')).click();
            },
            toRef: () => {
                // 新UXでは key/ref トグルが FLAGS モードに移動した。
                operations.mode.flags.open();
                cy.get(datatest('btn-key-page-on')).click();
            },
            toKey: () => {
                // 新UXでは key/ref トグルが FLAGS モードに移動した。
                operations.mode.flags.open();
                cy.get(datatest('btn-key-page-off')).click();
            },
            inheritComment: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                    cy.get(datatest('btn-comment-mode')).click();
                }
                cy.get(datatest('btn-comment-inherit')).click();
            },
            blankComment: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                    cy.get(datatest('btn-comment-mode')).click();
                }
                cy.get(datatest('btn-comment-blank')).click();
            },
        },
        slide: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.utils.open();
                }
                cy.get(datatest('btn-slide-mode')).click();
            },
            right: () => {
                cy.get(datatest('btn-slide-to-right')).click();
            },
            left: () => {
                cy.get(datatest('btn-slide-to-left')).click();
            },
            up: () => {
                cy.get(datatest('btn-slide-to-up')).click();
            },
            down: () => {
                cy.get(datatest('btn-slide-to-down')).click();
            },
        },
        fillRow: {
            open: ({ home = true } = {}) => {
                if (home) {
                    operations.mode.tools.home();
                }
                cy.get(datatest('tray-paint-fill-row')).click();
                cy.get(datatest('btn-piece-gray')).click();
            },
            J: () => {
                cy.get(datatest('btn-piece-j')).click();
                cy.wait(100);
            },
            L: () => {
                cy.get(datatest('btn-piece-l')).click();
                cy.wait(100);
            },
            O: () => {
                cy.get(datatest('btn-piece-o')).click();
                cy.wait(100);
            },
            I: () => {
                cy.get(datatest('btn-piece-i')).click();
                cy.wait(100);
            },
            T: () => {
                cy.get(datatest('btn-piece-t')).click();
                cy.wait(100);
            },
            S: () => {
                cy.get(datatest('btn-piece-s')).click();
                cy.wait(100);
            },
            Z: () => {
                cy.get(datatest('btn-piece-z')).click();
                cy.wait(100);
            },
            Gray: () => {
                cy.get(datatest('btn-piece-gray')).click();
                cy.wait(100);
            },
            Empty: () => {
                cy.get(datatest('btn-piece-empty')).click();
                cy.wait(100);
            },
        },
    },
    menu: {
        open: () => {
            cy.get(datatest('btn-open-menu')).click();
        },
        // 編集用の List 画面へ。Reader のツールバーには List ボタンがないので Menu から開く
        listScreen: () => {
            operations.menu.open();
            cy.get(datatest('btn-list-screen')).click();
            cy.get(datatest('list-view-tools')).should('be.visible');
        },
        releaseNotes: () => {
            operations.menu.open();
            cy.get(datatest('btn-release-notes')).click();
            cy.get(datatest('mdl-release-notes')).should('be.visible');
        },
        newPage: () => {
            operations.menu.open();
            cy.get(datatest('btn-new-fumen')).click();
        },
        import: () => {
            operations.menu.open();
            cy.get(datatest('btn-list-menu-import')).click();
        },
        export: () => {
            operations.menu.open();
            cy.get(datatest('btn-list-menu-export')).click();
        },
        importExport: () => {
            operations.menu.export();
        },
        importFromClipboard: (text, mode = 'import') => {
            cy.window().then((win) => {
                Object.defineProperty(win.navigator, 'clipboard', {
                    configurable: true,
                    value: {
                        readText: () => Promise.resolve(text),
                        read: () => Promise.resolve([{
                            types: ['text/plain'],
                            getType: () => Promise.resolve(new Blob([text], { type: 'text/plain' })),
                        }]),
                    },
                });
            });
            operations.menu.import();
            cy.get(datatest(mode === 'add' ? 'btn-import-mode-add' : 'btn-import-mode-replace')).click();
            cy.get(datatest('btn-import')).click();
            cy.get(datatest('mdl-list-view-menu')).should('not.exist');
        },
        copyToClipboard: () => {
            // Avoid treating a marker from an earlier copy in the same test as this copy's
            // completion signal.
            cy.get('body').invoke('removeAttr', 'datatest').invoke('removeAttr', 'data');
            operations.menu.export();
            cy.get(datatest('mdl-list-view-menu')).should('be.visible').then(($modal) => {
                if ($modal.find(datatest('btn-scope-all')).length > 0) {
                    cy.get(datatest('btn-scope-all')).click();
                }
            });
            cy.get(datatest('btn-export-fumen')).click();
            cy.get(datatest('mdl-list-view-menu')).should('not.exist');
            // The fumen data marker is the deterministic completion signal. The toast is
            // transient and can expire before Cypress observes it on a busy CI runner.
            cy.get(datatest('copied-fumen-data')).should('exist');
            // Dismiss the app toast before the next editor action. Materialize's timer can
            // be delayed by a busy CI browser, so waiting for its natural expiry is flaky.
            cy.window().then((win) => {
                if (win.M && win.M.Toast && typeof win.M.Toast.dismissAll === 'function') {
                    win.M.Toast.dismissAll();
                }
            });
            cy.get('.toast.top-toast').should('not.exist');
        },
        firstPage: () => {
            operations.menu.open();
            cy.get(datatest('btn-first-page')).click();
            cy.wait(100);
        },
        lastPage: () => {
            operations.menu.open();
            cy.get(datatest('btn-last-page')).click();
            cy.wait(100);
        },
        thumbnails: () => {
            operations.menu.open();
            cy.get(datatest('btn-page-strip')).click();
        },
        openUserSettings: () => {
            operations.menu.open();
            cy.get(datatest('btn-user-settings')).click();
        },
        reloadApp: () => {
            operations.menu.open();
            cy.get(datatest('btn-force-reload')).click();
        },
        // ユーザー設定モーダル内のタブを選択する
        selectUserSettingsTab: (tab) => {
            cy.get(datatest(`tab-user-settings-${tab}`)).click();
        },
        ghostOn: () => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('input');
            cy.get(datatest('switch-ghost-visible')).check({ force: true });
            cy.get(datatest('btn-save')).click();
        },
        ghostOff: () => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('input');
            cy.get(datatest('switch-ghost-visible')).uncheck({ force: true });
            cy.get(datatest('btn-save')).click();
        },
        loopOn: () => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('general');
            cy.get(datatest('switch-loop')).check({ force: true });
            cy.get(datatest('btn-save')).click();
        },
        // キックテーブルはタブの外（モーダル上部）のセグメントで選ぶ
        setRotationSystem: (value) => {
            operations.menu.openUserSettings();
            cy.get(datatest(`segment-rotation-system-${value}`)).click();
            cy.get(datatest('btn-save')).click();
        },
        // PAINTパレットのミノデザイン表示を切り替える (フィールドタブ)
        setPaintPaletteMinoDesign: (enabled) => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('edit');
            const target = cy.get(datatest('switch-paint-palette-mino-design'));
            if (enabled) {
                target.check({ force: true });
            } else {
                target.uncheck({ force: true });
            }
            cy.get(datatest('btn-save')).click();
        },
        // 盤面オーバーレイの折りたたみを開く（設定を開くたびに閉じた状態から始まる）
        expandBoardOverlaySettings: () => {
            cy.get(datatest('details-user-settings-board-overlays')).should('not.have.attr', 'open');
            cy.get(datatest('summary-user-settings-board-overlays')).click();
            cy.get(datatest('details-user-settings-board-overlays')).should('have.attr', 'open');
        },
        // Edit画面の盤面情報バッジを切り替える (フィールドタブ)
        setBoardInfoVisible: (visible) => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('edit');
            operations.menu.expandBoardOverlaySettings();
            const target = cy.get(datatest('switch-board-info'));
            if (visible) {
                target.check({ force: true });
            } else {
                target.uncheck({ force: true });
            }
            cy.get(datatest('btn-save')).click();
        },
        // Edit画面の盤面に重ねるPC / COVER成功率の行を切り替える (フィールドタブ)
        setBoardRateVisible: ({ pc, cover }) => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('edit');
            operations.menu.expandBoardOverlaySettings();
            const set = (name, visible) => {
                const target = cy.get(datatest(name));
                if (visible) {
                    target.check({ force: true });
                } else {
                    target.uncheck({ force: true });
                }
            };
            set('switch-board-pc-rate', pc);
            set('switch-board-cover-rate', cover);
            cy.get(datatest('btn-save')).click();
        },
        // COVER成功率の対象（colored / congruent）を選ぶ（スイッチがオンのときだけ選べる）
        setBoardCoverRateSource: (source) => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('edit');
            operations.menu.expandBoardOverlaySettings();
            cy.get(datatest(`segment-board-cover-rate-source-${source}`)).click()
                .should('have.attr', 'aria-checked', 'true');
            cy.get(datatest('btn-save')).click();
        },
        // 成功率を出す条件のうち、渡したものを1つずつ切り替える（スイッチがオンのときだけ選べる）
        toggleBoardRateConditions: ({ pc = [], cover = [] }) => {
            const toggle = (kind, name) => cy.get(datatest(`btn-board-rate-condition-${kind}-${name}`)).click();
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('edit');
            operations.menu.expandBoardOverlaySettings();
            pc.forEach(name => toggle('pc', name));
            cover.forEach(name => toggle('cover', name));
            cy.get(datatest('btn-save')).click();
        },
        // 0を渡すと上限なし。
        setPageRotationLimit: (limit) => {
            operations.menu.openUserSettings();
            operations.menu.selectUserSettingsTab('general');
            cy.get(datatest('input-page-rotation-limit')).clear().type(String(limit)).blur();
            cy.get(datatest('btn-save')).click();
        },
    },
    listView: {
        // 狭い画面では取り込み・書き出しがバーから外れ、⋮ のシートの「ページ」から開く
        openImport: () => {
            cy.get(datatest('list-view-tools')).then((tools) => {
                if (tools.find(datatest('btn-list-view-import')).length > 0) {
                    cy.get(datatest('btn-list-view-import')).click();
                } else {
                    operations.menu.import();
                }
            });
        },
        openExport: () => {
            cy.get(datatest('list-view-tools')).then((tools) => {
                if (tools.find(datatest('btn-list-view-export')).length > 0) {
                    cy.get(datatest('btn-list-view-export')).click();
                } else {
                    operations.menu.export();
                }
            });
        },
        // 書き出しの折りたたみ（画像のオプション・他のサイト）を開く。開いていれば何もしない
        expandImageOptions: () => {
            cy.get(datatest('image-display-options')).then(($details) => {
                if (!$details[0].open) {
                    cy.get(datatest('image-options-summary')).click();
                }
            });
            cy.get(datatest('image-display-options')).should('have.attr', 'open');
        },
        expandOtherSites: () => {
            cy.get(datatest('section-external')).then(($details) => {
                if (!$details[0].open) {
                    cy.get(datatest('other-sites-summary')).click();
                }
            });
            cy.get(datatest('section-external')).should('have.attr', 'open');
        },
        setExportMetadata: ({ pageNumbers, comments }) => {
            operations.listView.expandImageOptions();
            const pageNumbersToggle = cy.get(datatest('toggle-export-page-numbers'));
            const commentsToggle = cy.get(datatest('toggle-export-comments'));
            pageNumbers ? pageNumbersToggle.check({ force: true }) : pageNumbersToggle.uncheck({ force: true });
            comments ? commentsToggle.check({ force: true }) : commentsToggle.uncheck({ force: true });
        },
    },
    // ページ表示（text-pages）タップで開くサムネイルスライダー
    // Reader の表示切替（Field / List / Tree）。ツールバーの左端。狭い幅ではタブではなくボタンひとつ
    readerView: {
        select: (view) => {
            selectView('reader-view-tabs', 'btn-reader-view-', view);
        },
        expectSelected: (view) => {
            expectViewSelected('reader-view-tabs', 'btn-reader-view-', view);
        },
        // 表示中のもの（盤面 / List / Tree）を編集する画面へ移る。表示エリアの左下に浮いているボタン
        edit: () => {
            cy.get(datatest('btn-writable-in-reader')).click();
        },
    },
    // 編集側（Edit / List / Tree 画面）の Field / List / Tree 切替。Field は Edit 画面、List / Tree は List 画面。
    // 狭い幅では Edit はボタンひとつ、List / Tree は Field の戻るボタンと List / Tree のタブ
    editView: {
        select: (view) => {
            selectView('edit-view-tabs', 'btn-edit-view-', view);
        },
        expectSelected: (view) => {
            expectViewSelected('edit-view-tabs', 'btn-edit-view-', view);
        },
        // 狭い幅でタブの代わりに出るボタンを長押しする
        longPressSingle: (group = 'edit-view-tabs') => {
            cy.get(datatest(`${group}-single`)).trigger('pointerdown');
            // 長押しは 500ms
            cy.wait(600);
            // 長押しのあとの click は捨てられる。捨てたことで次の押下が普通に効く。
            // 移った先の画面にボタンひとつがない（編集用 List は戻るボタンとタブ）ときは、離す先もない
            cy.get('body').then(($body) => {
                const $single = $body.find(datatest(`${group}-single`));
                if ($single.length > 0) {
                    cy.wrap($single).trigger('pointerup').trigger('click');
                }
            });
        },
    },
    pageStrip: {
        open: () => {
            cy.get(datatest('text-pages')).click();
            cy.get(datatest('page-thumbnail-strip')).should('be.visible');
        },
        select: (pageNumber) => {
            cy.get(`${datatest('page-thumbnail-item')}[data-page="${pageNumber}"]`).click();
        },
        expectCurrent: (pageNumber) => {
            cy.get(`${datatest('page-thumbnail-item')}[aria-current="page"]`)
                .should('have.length', 1)
                .and('have.attr', 'data-page', `${pageNumber}`);
        },
    },
    tree: {
        setScope: (scope) => {
            cy.get(datatest('btn-tree-scope-chip')).click();
            cy.get(datatest(`tree-scope-option-${scope}`)).click();
        },
        // OFF のときの Tree 表示（List 画面・サイドパネル）に出る案内のボタンで ON にする
        enableFromIntro: () => {
            cy.get(datatest('tree-management-intro')).should('be.visible');
            cy.get(datatest('btn-enable-tree-management')).click();
            cy.get(datatest('tree-management-intro')).should('not.exist');
        },
        // List 画面で、OFF から ON にして Tree 表示を開く
        enable: () => {
            operations.tree.showTree();
            operations.tree.enableFromIntro();
            cy.get('[datatest^="tree-node-"]').should('exist');
        },
        // ON にしたあと List 表示に戻す（Tree が ON の List を確かめるとき）
        enableInList: () => {
            operations.tree.enable();
            operations.tree.showList();
        },
        showTree: () => {
            operations.editView.select('tree');
        },
        showList: () => {
            operations.editView.select('list');
        },
        // 表示設定（右下の tune ボタン）を開く。ツリー管理のスイッチはここにある
        openViewSettings: () => {
            cy.get(datatest('btn-view-settings')).click();
            cy.get(datatest('view-settings-popover')).should('be.visible');
        },
        closeViewSettings: () => {
            cy.get(datatest('btn-view-settings')).click();
            cy.get(datatest('view-settings-popover')).should('not.exist');
        },
        // 表示設定のスイッチを押す。ON のときは OFF 確認ダイアログが出る
        requestDisable: () => {
            operations.tree.openViewSettings();
            cy.get(datatest('switch-tree-management')).should('have.attr', 'aria-checked', 'true').click();
            cy.get(datatest('view-settings-popover')).should('not.exist');
        },
        expectEnabled: (enabled) => {
            operations.tree.openViewSettings();
            cy.get(datatest('switch-tree-management')).should('have.attr', 'aria-checked', `${enabled}`);
            operations.tree.closeViewSettings();
        },
    },
    // AI モーダル。見出しのエンジン名をタップすると Cold Clear / Sold Slear を切り替える
    aiMenu: {
        waitForResult: (kind) => {
            cy.get(datatest('ai-result-viewer'), { timeout: 30000 }).should('have.attr', 'data-kind', kind);
            cy.get(datatest('ai-result-board')).should('be.visible').and(($img) => {
                expect($img[0].naturalWidth).to.be.greaterThan(0);
            });
        },
        importResult: () => {
            cy.get(datatest('btn-ai-result-import')).should('be.enabled').click();
            cy.get(datatest('mdl-cold-clear-menu')).should('not.exist');
        },
        openAdvanced: () => {
            cy.get(datatest('btn-ai-advanced-toggle')).then(($toggle) => {
                if (!$toggle.parent().prop('open')) cy.wrap($toggle).click();
            });
        },
        switchEngineTo: (engine) => {
            operations.aiMenu.openAdvanced();
            cy.get(datatest('select-ai-engine')).select(engine).should('have.value', engine);
        },
    },
    editorPanel: {
        // ナビゲータ上部の切替でサイドパネル(PC)の表示を切り替える（設定モーダルには項目がない）。
        // 今の状態を見て必要なときだけ押すので、enable/disable は何度呼んでも同じ結果になる
        setEnabled: (enabled) => {
            cy.get('body').then(($body) => {
                const shown = $body.find(datatest('editor-side-panel')).length > 0;
                if (shown !== enabled) {
                    cy.get(datatest('navigator-side-panel-toggle')).click();
                }
            });
            if (enabled) {
                cy.get(datatest('editor-side-panel')).should('exist');
            } else {
                cy.get(datatest('editor-side-panel')).should('not.exist');
            }
        },
        enable: () => {
            operations.editorPanel.setEnabled(true);
        },
        disable: () => {
            operations.editorPanel.setEnabled(false);
        },
        // パネル内のタブ切替 ('list' | 'tree')
        selectTab: (tab) => {
            cy.get(datatest(`editor-panel-tab-${tab}`)).click();
        },
    },
    replay: {
        // Menu シートから Replay 画面を開く（どの画面からでも到達可能）
        open: () => {
            operations.menu.open();
            cy.get(datatest('btn-replay-screen')).click();
            cy.get(datatest('replay-screen')).should('exist');
        },
        // .ttrm ファイルの投入。fileOrOptions は selectFile() にそのまま渡す
        importFile: (fileOrOptions) => {
            cy.get(datatest('replay-file-input')).selectFile(fileOrOptions, { force: true });
        },
        // .ttrm をアプリ上へドロップする（どの画面からでも Replay 画面へ移って読み込む）
        dropFile: (fileOrOptions) => {
            cy.get('body').selectFile(fileOrOptions, { action: 'drag-drop', force: true });
        },
        // 取り込みが終わると選択画面を挟まず、そのまま再生画面になる
        waitForPlayback: () => {
            cy.get(datatest('replay-playing-phase')).should('exist');
        },
        selectSelfPlayer: (playerId) => {
            cy.get(datatest('replay-self-select')).select(playerId);
        },
        selectRound: (index) => {
            cy.get(datatest('replay-round-select')).select(String(index));
        },
        next: () => cy.get(datatest('btn-replay-next-lock')).click(),
        prev: () => cy.get(datatest('btn-replay-prev-lock')).click(),
        last: () => cy.get(datatest('btn-replay-last')).click(),
        // 頻度の低い操作はツールバーの ⋮ メニューにある
        openMenu: () => cy.get(datatest('btn-replay-menu')).click(),
        closeMenu: () => cy.get('body').trigger('keydown', { key: 'Escape', code: 'Escape' }),
        endpointLock: () => {
            cy.get(datatest('btn-replay-menu')).click();
            cy.get(datatest('btn-replay-endpoint-lock')).click();
        },
        pressLeft: () => cy.get('body').trigger('keydown', { code: 'ArrowLeft' }).trigger('keyup', { code: 'ArrowLeft' }),
        pressRight: () => cy.get('body').trigger('keydown', { code: 'ArrowRight' }).trigger('keyup', { code: 'ArrowRight' }),
        pressSpace: () => cy.get('body').trigger('keydown', { code: 'Space' }),
        openInEditor: () => cy.get(datatest('btn-replay-open-editor')).click(),
        // P2: 自陣盤面は replay-board-self に改名。相手側は replay-board-opponent。
        board: (side = 'self') => cy.get(datatest(`replay-board-${side}`)),
        active: (side = 'self') => cy.get(datatest(`replay-active-${side}`)),
        // 左側の PPS / APM / APP と、盤面右下の VS / AREA。
        stats: (side = 'self') => cy.get(datatest(
            side === 'self' ? 'replay-side-stats' : 'replay-opponent-side-stats')),
        fieldStats: (side = 'self') => cy.get(datatest(
            side === 'self' ? 'replay-field-stats' : 'replay-opponent-field-stats')),
        // 再生／一時停止（FR-23）
        playPause: () => cy.get(datatest('btn-replay-play-pause')).click(),
        setSpeed: (speed) => cy.get(datatest('replay-speed-select')).select(String(speed)),
        // 任意時刻へのシーク（FR-25）
        seek: (frame) => {
            cy.get(datatest('replay-timeline')).invoke('val', frame).trigger('input');
        },
        // 自陣／相手の入れ替え（FR-11）
        swapSides: () => cy.get(datatest('btn-replay-swap-sides')).click(),
        // 相手盤面の表示／非表示（FR-34）
        toggleOpponent: () => {
            cy.get(datatest('btn-replay-menu')).click();
            cy.get(datatest('btn-replay-toggle-opponent')).click();
        },
        // AI ゴースト（INPUT の AI ガイドと共通の ON/OFF）。ON の間は自陣の盤面に最善手を重ねる
        toggleAiGhost: () => cy.get(datatest('btn-replay-ai-guide')).click(),
        aiGhost: () => cy.get(datatest('replay-ai-guide')),
        // P3: ガベージ表示（FR-40〜45 / NFR-08）
        // ゲージバーはゲージ 0 でも枠を残すため、常に存在する。量は data-gauge で読む。
        gauge: (side = 'self') => cy.get(datatest(`replay-gauge-${side}`)),
        gaugeBar: (side = 'self') => cy.get(datatest(`replay-gauge-${side}-bar`)),
        gaugeSegments: (side = 'self') => cy.get(datatest(`replay-gauge-${side}-segment`)),
        // せり上がり予告行（FR-42/43）。保留が無い地点では存在しない。
        risePreview: (side = 'self') => cy.get(datatest(
            side === 'self' ? 'replay-rise-preview' : 'replay-rise-preview-opponent')),
        // 予告行の穴セル。列は data-column で読む
        riseHole: (side = 'self') => cy.get(datatest(
            side === 'self' ? 'replay-rise-hole' : 'replay-rise-hole-opponent')),
        // 死因バッジ（FR-45）とその地点へのジャンプ
        killer: () => cy.get(datatest('replay-killer')),
        killerSeek: () => cy.get(datatest('btn-replay-killer-seek')).click(),
        // 決着の結果行（勝敗・死因・次の試合）。決着前も空のまま高さを確保している
        resultRow: () => cy.get(datatest('replay-result-row')),
        outcome: () => cy.get(datatest('replay-result-outcome')),
        nextRound: () => cy.get(datatest('btn-replay-next-round')).click(),
        // Cold Clear による手評価解析
        analysis: {
            panel: () => cy.get(datatest('replay-analysis-panel')),
            setThinkMs: (ms) => cy.get(datatest('replay-analysis-think-select')).select(String(ms)),
            // エンジン選択はエディタの AI モーダルと共有
            switchEngineTo: (engine) => {
                cy.get(datatest('btn-replay-analysis-engine')).then(($button) => {
                    if ($button.attr('data-engine') !== engine) {
                        cy.wrap($button).click();
                    }
                });
                cy.get(datatest('btn-replay-analysis-engine')).should('have.attr', 'data-engine', engine);
            },
            setBudget: (budget) => cy.get(datatest('replay-analysis-budget-select')).select(budget),
            start: () => cy.get(datatest('btn-replay-analysis-start')).click(),
            abort: () => cy.get(datatest('btn-replay-analysis-abort')).click(),
            progress: (options = {}) => cy.get(datatest('replay-analysis-progress'), options),
            graph: () => cy.get(datatest('replay-analysis-graph')),
            // グラフ上を横にドラッグする。from / to はグラフ幅に対する割合
            dragGraph: (from, to) => {
                cy.get(datatest('replay-analysis-graph')).then(($graph) => {
                    const rect = $graph[0].getBoundingClientRect();
                    const y = rect.top + rect.height / 2;
                    const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true };
                    const at = ratio => ({ ...pointer, clientX: rect.left + rect.width * ratio, clientY: y });
                    cy.wrap($graph)
                        .trigger('pointerdown', at(from))
                        .trigger('pointermove', at((from + to) / 2))
                        .trigger('pointermove', at(to))
                        .trigger('pointerup', at(to));
                });
            },
            summary: () => cy.get(datatest('replay-analysis-summary')),
            current: () => cy.get(datatest('replay-analysis-current')),
            worst: (order = 0) => cy.get(datatest(`replay-analysis-worst-${order}`)),
            // 実 WASM 探索が全手ぶん走るため、既定より長い timeout で完了を待つ
            waitDone: (timeout = 180000) => {
                cy.get(datatest('replay-analysis-progress'), { timeout })
                    .should('have.attr', 'data-status', 'done');
            },
        },
    },
    // パフェ探索モーダル（UTILS → パフェ探索）。状態は data-status / data-rate に出る
    pcFinder: {
        // Types a pattern. Opening on a page whose comment has a queue shows Slots, so switch first
        setQueue: (text) => {
            cy.get(datatest('select-pc-finder-queue-format')).then(($select) => {
                if ($select.val() !== 'pattern') {
                    cy.wrap($select).select('pattern');
                }
            });
            const input = cy.get(datatest('input-pc-finder-queue')).clear();
            if (text !== '') {
                input.type(text, { parseSpecialCharSequences: false });
            }
            cy.get(datatest('input-pc-finder-queue')).should('have.value', text);
        },
        setLines: (lines) => {
            cy.get(datatest('select-pc-finder-lines')).select(`${lines}`);
        },
        // 条件の選択肢は設定で選べないとき disabled になる。選べる条件だけ渡す
        setCondition: (kind) => {
            cy.get(datatest('select-pc-finder-condition')).select(kind);
            cy.get(datatest('select-pc-finder-condition')).should('have.value', kind);
        },
        setHardDropOnly: (enabled) => {
            cy.get(datatest('btn-pc-finder-advanced-toggle')).then(($toggle) => {
                if ($toggle.attr('aria-expanded') !== 'true') cy.wrap($toggle).click();
            });
            const target = cy.get(datatest('switch-pc-finder-hard-drop-only'));
            if (enabled) {
                target.check({ force: true });
            } else {
                target.uncheck({ force: true });
            }
        },
        // 条件プリセット。index は保存した順
        savePreset: () => {
            cy.get(datatest('btn-pc-finder-preset-save')).should('not.be.disabled').click();
            cy.get(datatest('btn-pc-finder-preset-save')).should('not.exist');
        },
        applyPreset: (index) => {
            cy.get(datatest(`btn-pc-finder-saved-preset-${index}`)).click().should('have.attr', 'aria-pressed', 'true');
        },
        togglePresetEdit: () => {
            cy.get(datatest('btn-pc-finder-preset-edit')).click();
        },
        openImportOptions: () => {
            openImportOptions('btn-pc-finder-toggle-import-options');
        },
        setIncludeSteps: (enabled) => {
            openImportOptions('btn-pc-finder-toggle-import-options');
            const target = cy.get(datatest('checkbox-pc-finder-include-steps'));
            if (enabled) {
                target.check();
            } else {
                target.uncheck();
            }
        },
        // 結果だけの取り込みで、同じレーンに並べる（既定）か起点からの分岐にするか
        setAsBranches: (enabled) => {
            openImportOptions('btn-pc-finder-toggle-import-options');
            const target = cy.get(datatest('checkbox-pc-finder-as-branches'));
            if (enabled) {
                target.check();
            } else {
                target.uncheck();
            }
        },
        enableMinimal: () => {
            cy.get(datatest('switch-pc-finder-minimal')).check({ force: true }).should('be.checked');
        },
        toggleAdvanced: () => {
            cy.get(datatest('btn-pc-finder-advanced-toggle')).click();
        },
        toggleSetup: () => {
            cy.get(datatest('btn-pc-finder-toggle-setup')).click();
        },
        run: () => {
            cy.get(datatest('btn-pc-finder-run')).should('have.attr', 'aria-disabled', 'false').click();
        },
        // 探索は Worker で走るので、終わりの表示を待つ。打ち切りと中止は done 以外になる
        waitDone: ({ timeout = 60000 } = {}) => {
            cy.get(datatest('pc-finder-status'), { timeout }).should('have.attr', 'data-status', 'done');
        },
        stop: () => {
            cy.get(datatest('btn-pc-finder-stop')).click();
            cy.get(datatest('btn-pc-finder-stop')).should('not.exist');
        },
        previewSolution: (index) => {
            cy.get(datatest(`pc-finder-solution-${index}`)).scrollIntoView().click();
            cy.get(datatest(`pc-finder-solution-${index}`)).should('have.attr', 'data-previewed', 'true');
            cy.get(datatest('pc-finder-solution-detail')).should('be.visible');
        },
        // 取り込み対象: 既定は全件。個別選択にすると各カードに四角が出る（選択は空から）
        selectIndividually: () => {
            cy.get(datatest('btn-pc-finder-select-mode-individual')).then(($button) => {
                if ($button.attr('aria-pressed') !== 'true') cy.wrap($button).scrollIntoView().click();
            });
            cy.get(datatest('btn-pc-finder-select-mode-individual')).should('have.attr', 'aria-pressed', 'true');
        },
        selectAllMode: () => {
            cy.get(datatest('btn-pc-finder-select-mode-all')).scrollIntoView().click();
            cy.get(datatest('btn-pc-finder-select-mode-all')).should('have.attr', 'aria-pressed', 'true');
        },
        selectSolution: (index) => {
            operations.pcFinder.selectIndividually();
            cy.get(datatest(`checkbox-pc-finder-solution-${index}`)).scrollIntoView().click();
            cy.get(datatest(`pc-finder-solution-${index}`)).should('have.attr', 'data-selected', 'true');
        },
        importSelected: () => {
            cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'false').click();
            cy.get(datatest('mdl-pc-finder')).should('not.exist');
        },
        close: () => {
            cy.get(datatest('btn-pc-finder-close')).click();
            cy.get(datatest('mdl-pc-finder')).should('not.exist');
        },
    },
    // セットアップの成功率（解析ハブの Cover タブ）
    coverFinder: {
        setSource: (source) => {
            cy.get(datatest('select-cover-finder-source')).select(source);
            cy.get(datatest('select-cover-finder-source')).should('have.value', source);
        },
        // Types a pattern. Opening on a page whose comment has a queue shows Slots, so switch first
        setQueue: (text) => {
            cy.get(datatest('select-cover-finder-queue-format')).then(($select) => {
                if ($select.val() !== 'pattern') {
                    cy.wrap($select).select('pattern');
                }
            });
            const input = cy.get(datatest('input-cover-finder-queue')).clear();
            if (text !== '') {
                input.type(text, { parseSpecialCharSequences: false });
            }
            cy.get(datatest('input-cover-finder-queue')).should('have.value', text);
        },
        // 条件（PC Finder と同じ none / tspin / quad / b2b）
        setCondition: (condition) => {
            cy.get(datatest('select-cover-finder-condition')).select(condition);
            cy.get(datatest('select-cover-finder-condition')).should('have.value', condition);
        },
        // Hold は詳細設定（<details>）の中にある
        setHold: (enabled) => {
            cy.get(datatest('btn-cover-finder-advanced-toggle')).then(($toggle) => {
                if (!$toggle.parent().prop('open')) cy.wrap($toggle).click();
            });
            const target = cy.get(datatest('switch-cover-finder-hold'));
            if (enabled) {
                target.check({ force: true });
            } else {
                target.uncheck({ force: true });
            }
            cy.get(datatest('switch-cover-finder-hold')).should(enabled ? 'be.checked' : 'not.be.checked');
        },
        // Mirror は Off / On のスイッチ（起点盤面が左右非対称なら OFF のまま無効）
        setMirror: (enabled) => {
            const target = cy.get(datatest('switch-cover-finder-mirror'));
            if (enabled) {
                target.check({ force: true });
            } else {
                target.uncheck({ force: true });
            }
            cy.get(datatest('switch-cover-finder-mirror')).should(enabled ? 'be.checked' : 'not.be.checked');
        },
        // 条件プリセット。index は保存した順
        savePreset: () => {
            cy.get(datatest('btn-cover-finder-preset-save')).should('not.be.disabled').click();
            cy.get(datatest('btn-cover-finder-preset-save')).should('not.exist');
        },
        applyPreset: (index) => {
            cy.get(datatest(`btn-cover-finder-saved-preset-${index}`)).click()
                .should('have.attr', 'aria-pressed', 'true');
        },
        togglePresetEdit: () => {
            cy.get(datatest('btn-cover-finder-preset-edit')).click();
        },
        // 結果の並び順（rate / input）
        setSort: (sort) => {
            cy.get(datatest('select-cover-finder-sort')).select(sort);
            cy.get(datatest('select-cover-finder-sort')).should('have.value', sort);
        },
        // Congruent の一覧: Minimal のチップ・Minimal を選択・さらに表示
        toggleMinimal: () => {
            cy.get(datatest('btn-cover-finder-filter-minimal')).scrollIntoView().click();
        },
        selectMinimal: () => {
            cy.get(datatest('btn-cover-finder-select-minimal')).should('have.attr', 'aria-disabled', 'false')
                .scrollIntoView().click();
        },
        showMore: () => {
            cy.get(datatest('btn-cover-finder-show-more')).scrollIntoView().click();
        },
        // Congruent · Multi-page のページごとのカード: 押すとそのページの割り方だけの一覧になる
        pickShape: (index) => {
            cy.get(datatest(`cover-finder-shape-${index}`)).scrollIntoView().click();
            cy.get(datatest(`cover-finder-shape-${index}`)).should('have.attr', 'aria-pressed', 'true');
        },
        showAllShapes: () => {
            cy.get(datatest('btn-cover-finder-all-shapes')).scrollIntoView().click();
            cy.get(datatest('btn-cover-finder-all-shapes')).should('not.exist');
        },
        openImportOptions: () => {
            openImportOptions('btn-cover-finder-toggle-import-options');
        },
        setIncludeSteps: (enabled) => {
            openImportOptions('btn-cover-finder-toggle-import-options');
            const target = cy.get(datatest('checkbox-cover-finder-include-steps'));
            if (enabled) {
                target.check();
            } else {
                target.uncheck();
            }
        },
        run: () => {
            cy.get(datatest('btn-cover-finder-run')).should('have.attr', 'aria-disabled', 'false').click();
        },
        // 探索は Worker で走るので、終わりの表示を待つ
        waitDone: ({ timeout = 60000 } = {}) => {
            cy.get(datatest('cover-finder-status'), { timeout }).should('have.attr', 'data-status', 'done');
        },
        previewSetup: (index) => {
            cy.get(datatest(`cover-finder-setup-${index}`)).scrollIntoView().click();
            cy.get(datatest(`cover-finder-setup-${index}`)).should('have.attr', 'data-previewed', 'true');
            cy.get(datatest('cover-finder-setup-detail')).should('be.visible');
        },
        // 取り込み対象: 既定は全件。個別選択にすると各カードに四角が出る（選択は空から）
        selectIndividually: () => {
            cy.get(datatest('btn-cover-finder-select-mode-individual')).then(($button) => {
                if ($button.attr('aria-pressed') !== 'true') cy.wrap($button).scrollIntoView().click();
            });
            cy.get(datatest('btn-cover-finder-select-mode-individual')).should('have.attr', 'aria-pressed', 'true');
        },
        selectSetup: (index) => {
            operations.coverFinder.selectIndividually();
            cy.get(datatest(`checkbox-cover-finder-setup-${index}`)).scrollIntoView().click();
            cy.get(datatest(`cover-finder-setup-${index}`)).should('have.attr', 'data-selected', 'true');
        },
        // 取り込み後の文書を新しいタブで開く・共有リンクをコピー（この文書は変えない）
        openInNewTab: () => {
            cy.get(datatest('btn-cover-finder-open-new-tab')).should('have.attr', 'aria-disabled', 'false')
                .scrollIntoView().click();
        },
        copyShareLink: () => {
            cy.get(datatest('btn-cover-finder-copy-share-link')).should('have.attr', 'aria-disabled', 'false')
                .scrollIntoView().click();
        },
        importSelected: () => {
            cy.get(datatest('btn-cover-finder-import')).should('have.attr', 'aria-disabled', 'false').click();
            cy.get(datatest('mdl-cover-finder')).should('not.exist');
        },
        close: () => {
            cy.get(datatest('btn-cover-finder-close')).click();
            cy.get(datatest('mdl-cover-finder')).should('not.exist');
        },
    },
    // INPUT State シート（左枠ステータスから開く。共有URLのコピー）
    // INPUT State・せり上がり・ピースキューを切り替える INPUT ウィンドウ
    inputWindow: {
        openState: () => {
            cy.get(datatest('input-stats')).click();
            cy.get(datatest('mdl-input-window')).should('be.visible').and('have.attr', 'data-tab', 'state');
        },
        selectTab: (tab) => {
            cy.get(datatest(`tab-input-window-${tab}`)).click();
            cy.get(datatest('mdl-input-window')).should('have.attr', 'data-tab', tab);
        },
        close: () => {
            cy.get(datatest('btn-input-window-close')).click();
            cy.get(datatest('mdl-input-window')).should('not.exist');
        },
        share: () => {
            cy.get(datatest('btn-input-share-url')).click();
            cy.get(datatest('mdl-input-window')).should('not.exist');
        },
    },
    inputReplay: {
        openReplay: () => cy.get(datatest('btn-open-replay-input')).click(),
        fieldGauge: () => cy.get(datatest('replay-gauge-input')),
        fieldGaugeBar: () => cy.get(datatest('replay-gauge-input-bar')),
        fieldGaugeSegments: () => cy.get(datatest('replay-gauge-input-segment')),
        action: () => cy.get(datatest('input-stats-action')),
        allClear: () => cy.get(datatest('input-stats-all-clear')),
        b2b: () => cy.get(datatest('input-stats-b2b')),
        combo: () => cy.get(datatest('input-stats-combo')),
    },
};
