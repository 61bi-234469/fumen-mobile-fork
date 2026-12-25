import { NextState, sequence } from './commons';
import { action, actions, main } from '../actions';
import { gradientPatternFrom, ModeTypes, Screens, TouchTypes } from '../lib/enums';
import { TreeViewMode } from '../lib/fumen/tree_types';
import { createTreeFromPages, findNodeByPageIndex } from '../lib/fumen/tree_utils';
import {
    EditShortcuts, InitialScreenSetting, normalizePageRotationLimit, PaletteShortcuts, PieceShortcuts, resources,
    RotationSystem, State,
} from '../states';
import { animationActions } from './animation';
import { gradientPieces } from './user_settings';
import { clearThumbnailCache } from '../lib/thumbnail';
import { guideLineColorFromRotationSystem, synchronizeFirstPageColorize } from '../lib/rotation_system';
import { inspectorAfterToolChange } from '../lib/editor_interaction';
import { Page } from '../lib/fumen/types';
import type { BoardRateConditionChoices } from '../lib/board_rate/conditions';
import type { BoardCoverRateSource } from '../lib/board_rate/cover_source';
import type { SpawnRotationMode } from '../lib/spawn_rotation';
import { readerViewFromEditing, resetReaderState } from '../lib/reader_browse';

const focusCommentInput = () => {
    if (typeof document === 'undefined') {
        return;
    }
    setTimeout(() => {
        const element = document.querySelector('[datatest="text-comment"]') as HTMLInputElement | null;
        element?.focus();
    }, 0);
};

const clearSevenBagGrayWorkingData = (page: Page): Page => {
    const {
        sevenBagGrayProgress: _progress,
        sevenBagGrayDisplay: _display,
        sevenBagGrayWorkspace: _workspace,
        ...internal
    } = page.internal ?? {};
    if (Object.keys(internal).length === 0) {
        return page.internal === undefined ? page : { ...page, internal: undefined };
    }
    return { ...page, internal };
};

export interface ScreenActions {
    changeToReaderScreen: () => action;
    changeToDrawerScreen: (data: { refresh?: boolean }) => action;
    changeToInputScreen: () => action;
    changeToListViewScreen: () => action;
    changeToTreeViewScreen: () => action;
    changeToDrawingToolMode: () => action;
    changeToShiftMode: () => action;
    changeToCommentMode: () => action;
    changeScreen: (data: { screen: Screens }) => action;
    changeGhostVisible: (data: { visible: boolean }) => action;
    changeDeleteSpawnMinoOnPaintDrag: (data: { enable: boolean }) => action;
    changePaintPaletteMinoDesign: (data: { enable: boolean }) => action;
    changeBoardInfoVisible: (data: { visible: boolean }) => action;
    changeBoardPcRateVisible: (data: { visible: boolean }) => action;
    changeBoardCoverRateVisible: (data: { visible: boolean }) => action;
    changeBoardCoverRateSource: (data: { source: BoardCoverRateSource }) => action;
    changeBoardRateConditions: (data: { conditions: BoardRateConditionChoices }) => action;
    changeKeepGrayOnPaintDrag: (data: { enable: boolean }) => action;
    changeFlagsHidden: (data: { hidden: boolean }) => action;
    changeInitialScreen: (data: { initialScreen: InitialScreenSetting }) => action;
    changeOpenTreeScreenOnTreeData: (data: { enable: boolean }) => action;
    changeUtilsMenuPinned: (data: { enable: boolean }) => action;
    changeLoop: (data: { enable: boolean }) => action;
    changeShortcutLabelVisible: (data: { visible: boolean }) => action;
    changeGradient: (data: { gradientStr: string }) => action;
    changeRotationSystem: (data: { rotationSystem: RotationSystem }) => action;
    changeSevenBagGrayEnabled: (data: { enable: boolean }) => action;
    changePageRotationLimit: (data: { limit: number }) => action;
    changePaletteShortcuts: (data: { paletteShortcuts: PaletteShortcuts }) => action;
    changeEditShortcuts: (data: { editShortcuts: EditShortcuts }) => action;
    changePieceShortcuts: (data: { pieceShortcuts: PieceShortcuts }) => action;
    changePieceShortcutDas: (data: { dasFrames: number }) => action;
    changePieceShortcutArr: (data: { arrFrames: number }) => action;
    changePieceShortcutDasCut: (data: { dasCutFrames: number }) => action;
    changePieceShortcutSdf: (data: { sdf: number }) => action;
    changePieceShortcutSoftDropPriority: (data: { enable: boolean }) => action;
    changePieceSpawnRotation: (data: { mode: SpawnRotationMode }) => action;
    changeGifFrameDelay: (data: { delayMs: number }) => action;
}

export const modeActions: Readonly<ScreenActions> = {
    changeToReaderScreen: () => (state): NextState => {
        if (resources.konva.stage.isReady) {
            resources.konva.stage.reload((done) => {
                main.changeScreen({ screen: Screens.Reader });
                done();
            });
        } else {
            // Deferred so this dispatch always lands after the outer reducer's own return
            // value has been merged; dispatching synchronously here races with that merge
            // (a nested dispatch applies first, then the outer merge - built from a state
            // snapshot captured before this ran - can clobber mode.screen back).
            setTimeout(() => main.changeScreen({ screen: Screens.Reader }), 0);
        }
        return sequence(state, [
            actions.setListViewSettingsOpened({ opened: false }),
            actions.fixInferencePiece(),
            actions.resetInferencePiece(),
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
            actions.clearRectSelection !== undefined ? actions.clearRectSelection() : undefined,
            // Reader は「直前のページ移動でコメントが変わったか」とミノ化候補の強調も表示するので、消してから開く
            actions.cancelSpawnMinoPick(),
            actions.reopenCurrentPage(),
        ]);
    },
    changeToDrawerScreen: ({ refresh }) => (state): NextState => {
        if (resources.konva.stage.isReady) {
            resources.konva.stage.reload((done) => {
                main.changeScreen({ screen: Screens.Editor });
                done();
            });
        } else {
            // See changeToReaderScreen: deferred to avoid racing the outer reducer's own merge.
            setTimeout(() => main.changeScreen({ screen: Screens.Editor }), 0);
        }
        return sequence(state, [
            actions.setListViewSettingsOpened({ opened: false }),
            animationActions.pauseAnimation(),
            refresh ? actions.changeToDrawingToolMode() : undefined,
        ]);
    },
    changeToInputScreen: () => (state): NextState => {
        if (state.mode.screen === Screens.Editor) {
            return sequence(state, [
                actions.removeUnsettledItems(),
                actions.selectPieceLayout({ layout: 'play' }),
            ]);
        }
        return sequence(state, [
            actions.removeUnsettledItems(),
            actions.reopenCurrentPage(),
            actions.selectPieceLayout({ layout: 'play' }),
            actions.changeToDrawerScreen({ refresh: false }),
        ]);
    },
    changeToListViewScreen: () => (state): NextState => {
        const setTreeAutoFocus = () => {
            const shouldAutoFocus = state.tree.enabled && state.tree.viewMode === TreeViewMode.Tree;
            return {
                tree: {
                    ...state.tree,
                    autoFocusPending: shouldAutoFocus,
                },
            };
        };
        return sequence(state, [
            actions.setListViewSettingsOpened({ opened: false }),
            actions.fixInferencePiece(),
            actions.resetInferencePiece(),
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
            actions.clearRectSelection !== undefined ? actions.clearRectSelection() : undefined,
            actions.cancelSpawnMinoPick(),
            // 候補の強調を盤面に残したまま画面を移らない
            state.editorUi?.spawnMinoToggle?.pickArmed ? actions.reopenCurrentPage() : undefined,
            animationActions.pauseAnimation(),
            (currentState) => {
                clearThumbnailCache(currentState.fumen.pages);
                return undefined;
            },
            setTreeAutoFocus,
            actions.closePageStrip(),
            newState => ({
                mode: {
                    ...newState.mode,
                    screen: Screens.ListView,
                },
            }),
        ]);
    },
    changeToTreeViewScreen: () => (state): NextState => {
        const ensureTreeEnabled = state.tree.enabled ? undefined : actions.toggleTreeMode();
        const rebuildTree = state.tree.enabled && (state.tree.nodes.length === 0 || state.tree.rootId === null)
            ? (currentState: State): NextState => {
                const tree = createTreeFromPages(currentState.fumen.pages);
                const currentNode = findNodeByPageIndex(tree, currentState.fumen.currentIndex);
                return {
                    tree: {
                        ...currentState.tree,
                        enabled: true,
                        nodes: tree.nodes,
                        rootId: tree.rootId,
                        activeNodeId: currentNode?.id ?? null,
                    },
                };
            }
            : undefined;
        const ensureTreeViewMode = state.tree.viewMode === TreeViewMode.Tree
            ? undefined
            : actions.setTreeViewMode({ mode: TreeViewMode.Tree });

        return sequence(state, [
            ensureTreeEnabled,
            rebuildTree,
            ensureTreeViewMode,
            actions.changeToListViewScreen(),
        ]);
    },
    changeToDrawingToolMode: () => (state): NextState => {
        return actions.changePaintTool({ tool: 'pen' })(state);
    },
    changeToShiftMode: () => (state): NextState => {
        return sequence(state, [
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
            actions.clearRectSelection(),
            changeTouchType({ type: TouchTypes.Select, clear: true }),
            changeModeType({ type: ModeTypes.Slide }),
            newState => ({ editorUi: {
                ...newState.editorUi,
                primaryTool: 'paint',
                inspector: inspectorAfterToolChange(newState),
                bottomSlot: 'tray',
            } }),
            actions.beginWholeFieldMove(),
        ]);
    },
    changeToCommentMode: () => (state): NextState => {
        focusCommentInput();
        return sequence(state, [
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
            actions.clearRectSelection !== undefined ? actions.clearRectSelection() : undefined,
            changeTouchType({ type: TouchTypes.Drawing, clear: true }),
            changeModeType({ type: ModeTypes.Comment }),
            newState => ({
                editorUi: {
                    ...newState.editorUi,
                    primaryTool: 'paint',
                    inspector: inspectorAfterToolChange(newState),
                    bottomSlot: 'tray',
                },
                ...(newState.parts !== undefined ? { parts: { ...newState.parts, selectedId: null } } : {}),
            }),
        ]);
    },
    changeScreen: ({ screen }) => (state): NextState => {
        if (screen === state.mode.screen) {
            return {
                mode: {
                    ...state.mode,
                    screen,
                },
            };
        }
        // 画面が変わるとフィールドのタップ経路も変わるため、
        // SPAWNミノ⇄ペイントの対象選択待ちは持ち越さない。
        // ツールバーの並びも変わるので、サムネイルスライダーも閉じる。
        return sequence(state, [
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
            actions.clearRectSelection !== undefined ? actions.clearRectSelection() : undefined,
            actions.cancelSpawnMinoPick(),
            // 候補の強調を盤面に残したまま画面を移らない
            state.editorUi?.spawnMinoToggle?.pickArmed ? actions.reopenCurrentPage() : undefined,
            actions.closePageStrip(),
            // Reader の表示切替と一覧の倍率は、Reader に入るたび・出るたびに初期化する。
            // 編集用 List / Tree から入るときは、その表示のまま開く
            state.mode.screen === Screens.Reader || screen === Screens.Reader
                ? newState => ({
                    reader: resetReaderState(newState, screen === Screens.Reader ? readerViewFromEditing(state) : 'field'),
                })
                : undefined,
            newState => ({
                mode: {
                    ...newState.mode,
                    screen,
                },
            }),
        ]);
    },
    changeGhostVisible: ({ visible }) => (state): NextState => {
        if (state.mode.ghostVisible === visible) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                ghostVisible: visible,
            },
        };
    },
    changeDeleteSpawnMinoOnPaintDrag: ({ enable }) => (state): NextState => {
        if (state.mode.deleteSpawnMinoOnPaintDrag === enable) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                deleteSpawnMinoOnPaintDrag: enable,
            },
        };
    },
    changePaintPaletteMinoDesign: ({ enable }) => (state): NextState => {
        if (state.mode.paintPaletteMinoDesign === enable) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                paintPaletteMinoDesign: enable,
            },
        };
    },
    changeBoardInfoVisible: ({ visible }) => (state): NextState => {
        if (state.mode.boardInfoVisible === visible) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                boardInfoVisible: visible,
            },
        };
    },
    changeBoardPcRateVisible: ({ visible }) => (state): NextState => {
        if (state.mode.boardPcRateVisible === visible) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                boardPcRateVisible: visible,
            },
        };
    },
    changeBoardCoverRateVisible: ({ visible }) => (state): NextState => {
        if (state.mode.boardCoverRateVisible === visible) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                boardCoverRateVisible: visible,
            },
        };
    },
    changeBoardCoverRateSource: ({ source }) => (state): NextState => {
        if (state.mode.boardCoverRateSource === source) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                boardCoverRateSource: source,
            },
        };
    },
    changeBoardRateConditions: ({ conditions }) => (state): NextState => ({
        mode: {
            ...state.mode,
            boardRateConditions: conditions,
        },
    }),
    changeKeepGrayOnPaintDrag: ({ enable }) => (state): NextState => {
        if (state.mode.keepGrayOnPaintDrag === enable) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                keepGrayOnPaintDrag: enable,
            },
        };
    },
    changeFlagsHidden: ({ hidden }) => (state): NextState => {
        if (state.mode.flagsHidden === hidden && !(hidden && state.editorUi.inspector === 'flags')) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                flagsHidden: hidden,
            },
            ...(hidden && state.editorUi.inspector === 'flags' ? {
                editorUi: {
                    ...state.editorUi,
                    inspector: 'none',
                },
            } : {}),
        };
    },
    changeInitialScreen: ({ initialScreen }) => (state): NextState => {
        if (state.mode.initialScreen === initialScreen) {
            return undefined;
        }
        return { mode: { ...state.mode, initialScreen } };
    },
    changeOpenTreeScreenOnTreeData: ({ enable }) => (state): NextState => {
        if (state.mode.openTreeScreenOnTreeData === enable) {
            return undefined;
        }
        return { mode: { ...state.mode, openTreeScreenOnTreeData: enable } };
    },
    changeUtilsMenuPinned: ({ enable }) => (state): NextState => {
        if (state.mode.utilsMenuPinned === enable) {
            return undefined;
        }
        return { mode: { ...state.mode, utilsMenuPinned: enable } };
    },
    changeLoop: ({ enable }) => (state): NextState => {
        if (state.mode.loop === enable) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                loop: enable,
            },
        };
    },
    changeShortcutLabelVisible: ({ visible }) => (state): NextState => {
        if (state.mode.shortcutLabelVisible === visible) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                shortcutLabelVisible: visible,
            },
        };
    },
    changeGradient: ({ gradientStr }) => (state): NextState => {
        let str = gradientStr;
        const gradientObj: State['mode']['gradient'] = {};
        for (const piece of gradientPieces) {
            gradientObj[piece] = gradientPatternFrom(str[0] || '0');
            str = str.substring(1);
        }

        return {
            mode: {
                ...state.mode,
                gradient: gradientObj,
            },
        };
    },
    changeRotationSystem: ({ rotationSystem }) => (state): NextState => {
        const guideLineColor = guideLineColorFromRotationSystem(rotationSystem);
        const synchronized = synchronizeFirstPageColorize(state.fumen.pages, guideLineColor);
        const { pages, changed: colorizeChanged } = synchronized;

        if (state.mode.rotationSystem === rotationSystem
            && state.fumen.guideLineColor === guideLineColor
            && !colorizeChanged) {
            return undefined;
        }

        if (colorizeChanged) {
            clearThumbnailCache(state.fumen.pages);
        }

        return {
            mode: {
                ...state.mode,
                rotationSystem,
            },
            fumen: {
                ...state.fumen,
                pages,
                guideLineColor,
            },
        };
    },
    changeSevenBagGrayEnabled: ({ enable }) => (state): NextState => {
        if (state.mode.sevenBagGrayEnabled === enable) {
            return undefined;
        }
        const pages = state.fumen.pages.map(clearSevenBagGrayWorkingData);
        return {
            mode: {
                ...state.mode,
                sevenBagGrayEnabled: enable,
            },
            fumen: {
                ...state.fumen,
                pages,
            },
        };
    },
    changePageRotationLimit: ({ limit }) => (state): NextState => {
        const normalized = normalizePageRotationLimit(limit);
        if (state.mode.pageRotationLimit === normalized) {
            return undefined;
        }
        return {
            mode: {
                ...state.mode,
                pageRotationLimit: normalized,
            },
        };
    },
    changePaletteShortcuts: ({ paletteShortcuts }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                paletteShortcuts,
            },
        };
    },
    changeEditShortcuts: ({ editShortcuts }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                editShortcuts,
            },
        };
    },
    changePieceShortcuts: ({ pieceShortcuts }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                pieceShortcuts,
            },
        };
    },
    changePieceShortcutDas: ({ dasFrames }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                pieceShortcutDasFrames: dasFrames,
            },
        };
    },
    changePieceShortcutArr: ({ arrFrames }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                pieceShortcutArrFrames: arrFrames,
            },
        };
    },
    changePieceShortcutDasCut: ({ dasCutFrames }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                pieceShortcutDasCutFrames: dasCutFrames,
            },
        };
    },
    changePieceShortcutSdf: ({ sdf }) => (state): NextState => ({
        mode: { ...state.mode, pieceShortcutSdf: sdf },
    }),
    changePieceShortcutSoftDropPriority: ({ enable }) => (state): NextState => ({
        mode: { ...state.mode, pieceShortcutSoftDropPriority: enable },
    }),
    changePieceSpawnRotation: ({ mode }) => (state): NextState => ({
        mode: { ...state.mode, pieceSpawnRotation: mode },
    }),
    changeGifFrameDelay: ({ delayMs }) => (state): NextState => {
        return {
            mode: {
                ...state.mode,
                gifFrameDelayMs: delayMs,
            },
        };
    },
};

const changeTouchType = (
    { type, clear = false }: { type: TouchTypes, clear?: boolean },
) => (state: State): NextState => {
    if (state.mode.touch === type) {
        if (clear) {
            return actions.removeUnsettledItems()(state);
        }
        return undefined;
    }

    return sequence(state, [
        actions.removeUnsettledItems(),
        () => ({
            mode: {
                ...state.mode,
                touch: type,
            },
        }),
    ]);
};

const changeModeType = ({ type }: { type: ModeTypes }) => (state: State): NextState => {
    if (state.mode.type === type) {
        return undefined;
    }

    return {
        mode: {
            ...state.mode,
            type,
        },
    };
};
