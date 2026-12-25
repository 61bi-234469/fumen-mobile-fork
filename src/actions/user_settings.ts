import { action, actions } from '../actions';
import { NextState, sequence } from './commons';
import {
    EditShortcuts, InitialScreenSetting, normalizePageRotationLimit, PaletteShortcuts, PieceShortcuts, RotationSystem,
    State, UserSettingsTab,
} from '../states';
import { localStorageWrapper } from '../memento';
import { Piece } from '../lib/enums';
import { normalizeGifFrameDelayMs } from '../lib/gif_export';
import { i18n } from '../locales/keys';
import { showToast } from '../lib/toast';
import { BoardRateConditionChoice, toggleBoardRateCondition } from '../lib/board_rate/conditions';
import type { BoardCoverRateSource } from '../lib/board_rate/cover_source';
import type { BoardRateKind } from '../lib/board_rate/types';
import type { SpawnRotationMode } from '../lib/spawn_rotation';

export interface UserSettingsActions {
    copyUserSettingsToTemporary: () => action;
    commitUserSettings: () => action;
    dismissUserSettingsModal: () => action;
    keepGhostVisible: (data: { visible: boolean }) => action;
    keepDeleteSpawnMinoOnPaintDrag: (data: { enable: boolean }) => action;
    keepPaintPaletteMinoDesign: (data: { enable: boolean }) => action;
    keepKeepGrayOnPaintDrag: (data: { enable: boolean }) => action;
    keepFlagsHidden: (data: { hidden: boolean }) => action;
    keepBoardInfoVisible: (data: { visible: boolean }) => action;
    keepBoardPcRateVisible: (data: { visible: boolean }) => action;
    keepBoardCoverRateVisible: (data: { visible: boolean }) => action;
    keepBoardCoverRateSource: (data: { source: BoardCoverRateSource }) => action;
    toggleBoardRateCondition: (data: { kind: BoardRateKind, condition: BoardRateConditionChoice }) => action;
    keepInitialScreen: (data: { initialScreen: InitialScreenSetting }) => action;
    keepOpenTreeScreenOnTreeData: (data: { enable: boolean }) => action;
    keepLoop: (data: { enable: boolean }) => action;
    keepShortcutLabelVisible: (data: { visible: boolean }) => action;
    keepGradient: (data: { gradient: string }) => action;
    keepPaletteShortcut: (data: { palette: keyof PaletteShortcuts, code: string }) => action;
    keepEditShortcut: (data: { shortcut: keyof EditShortcuts, code: string }) => action;
    keepPieceShortcut: (data: { shortcut: keyof PieceShortcuts, code: string }) => action;
    keepPieceShortcutDas: (data: { dasFrames: number }) => action;
    keepPieceShortcutArr: (data: { arrFrames: number }) => action;
    keepPieceShortcutDasCut: (data: { dasCutFrames: number }) => action;
    keepPieceShortcutSdf: (data: { sdf: number }) => action;
    keepPieceShortcutSoftDropPriority: (data: { enable: boolean }) => action;
    keepPieceSpawnRotation: (data: { mode: SpawnRotationMode }) => action;
    setGifFrameDelay: (data: { delayMs: number }) => action;
    setSevenBagGrayEnabled: (data: { enable: boolean }) => action;
    setUtilsMenuPinned: (data: { enable: boolean }) => action;
    keepRotationSystem: (data: { rotationSystem: RotationSystem }) => action;
    keepSevenBagGrayEnabled: (data: { enable: boolean }) => action;
    keepPageRotationLimit: (data: { limit: number }) => action;
    keepGrayAfterLineClear: (data: { enable: boolean }) => action;
    setUserSettingsTab: (data: { tab: UserSettingsTab }) => action;
}

// モーダル表示中のみ temporary.userSettings を部分更新する
const keepTemporary = (partial: Partial<State['temporary']['userSettings']>) =>
    (state: Readonly<State>): NextState => {
        if (!state.modal.userSettings) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                userSettings: {
                    ...state.temporary.userSettings,
                    ...partial,
                },
            },
        };
    };

const currentUserSettings = (state: Readonly<State>): State['temporary']['userSettings'] => ({
    ghostVisible: state.mode.ghostVisible,
    deleteSpawnMinoOnPaintDrag: state.mode.deleteSpawnMinoOnPaintDrag,
    paintPaletteMinoDesign: state.mode.paintPaletteMinoDesign,
    keepGrayOnPaintDrag: state.mode.keepGrayOnPaintDrag,
    flagsHidden: state.mode.flagsHidden,
    boardInfoVisible: state.mode.boardInfoVisible,
    boardPcRateVisible: state.mode.boardPcRateVisible,
    boardCoverRateVisible: state.mode.boardCoverRateVisible,
    boardCoverRateSource: state.mode.boardCoverRateSource,
    boardRateConditions: state.mode.boardRateConditions,
    initialScreen: state.mode.initialScreen,
    openTreeScreenOnTreeData: state.mode.openTreeScreenOnTreeData,
    utilsMenuPinned: state.mode.utilsMenuPinned,
    loop: state.mode.loop,
    shortcutLabelVisible: state.mode.shortcutLabelVisible,
    gradient: gradientToStr(state.mode.gradient),
    paletteShortcuts: { ...state.mode.paletteShortcuts },
    editShortcuts: { ...state.mode.editShortcuts },
    pieceShortcuts: { ...state.mode.pieceShortcuts },
    pieceShortcutDasFrames: state.mode.pieceShortcutDasFrames,
    pieceShortcutArrFrames: state.mode.pieceShortcutArrFrames,
    pieceShortcutDasCutFrames: state.mode.pieceShortcutDasCutFrames,
    pieceShortcutSdf: state.mode.pieceShortcutSdf,
    pieceShortcutSoftDropPriority: state.mode.pieceShortcutSoftDropPriority,
    pieceSpawnRotation: state.mode.pieceSpawnRotation,
    rotationSystem: state.mode.rotationSystem,
    sevenBagGrayEnabled: state.mode.sevenBagGrayEnabled,
    pageRotationLimit: state.mode.pageRotationLimit,
    grayAfterLineClear: state.tree.grayAfterLineClear,
});

export const userSettingsActions: Readonly<UserSettingsActions> = {
    copyUserSettingsToTemporary: () => (state): NextState => {
        return {
            temporary: {
                ...state.temporary,
                userSettings: currentUserSettings(state),
            },
        };
    },
    // 枠外のタップや Esc で閉じるとき。変更が残っていれば閉じずに知らせる
    dismissUserSettingsModal: () => (state): NextState => {
        if (JSON.stringify(state.temporary.userSettings) !== JSON.stringify(currentUserSettings(state))) {
            showToast(i18n.UserSettings.Unsaved(), 3000);
            return undefined;
        }
        return actions.closeUserSettingsModal()(state);
    },
    commitUserSettings: () => (state): NextState => {
        return sequence(state, [
            actions.changeGhostVisible({ visible: state.temporary.userSettings.ghostVisible }),
            actions.changeDeleteSpawnMinoOnPaintDrag({
                enable: state.temporary.userSettings.deleteSpawnMinoOnPaintDrag,
            }),
            actions.changePaintPaletteMinoDesign({
                enable: state.temporary.userSettings.paintPaletteMinoDesign,
            }),
            actions.changeKeepGrayOnPaintDrag({
                enable: state.temporary.userSettings.keepGrayOnPaintDrag,
            }),
            actions.changeFlagsHidden({ hidden: state.temporary.userSettings.flagsHidden }),
            actions.changeBoardInfoVisible({ visible: state.temporary.userSettings.boardInfoVisible }),
            actions.changeBoardPcRateVisible({ visible: state.temporary.userSettings.boardPcRateVisible }),
            actions.changeBoardCoverRateVisible({ visible: state.temporary.userSettings.boardCoverRateVisible }),
            actions.changeBoardCoverRateSource({ source: state.temporary.userSettings.boardCoverRateSource }),
            actions.changeBoardRateConditions({ conditions: state.temporary.userSettings.boardRateConditions }),
            actions.changeInitialScreen({ initialScreen: state.temporary.userSettings.initialScreen }),
            actions.changeOpenTreeScreenOnTreeData({
                enable: state.temporary.userSettings.openTreeScreenOnTreeData,
            }),
            actions.changeUtilsMenuPinned({ enable: state.temporary.userSettings.utilsMenuPinned }),
            actions.changeLoop({ enable: state.temporary.userSettings.loop }),
            actions.changeShortcutLabelVisible({ visible: state.temporary.userSettings.shortcutLabelVisible }),
            actions.changeGradient({ gradientStr: state.temporary.userSettings.gradient }),
            actions.changePaletteShortcuts({
                paletteShortcuts: state.temporary.userSettings.paletteShortcuts,
            }),
            actions.changeEditShortcuts({
                editShortcuts: state.temporary.userSettings.editShortcuts,
            }),
            actions.changePieceShortcuts({
                pieceShortcuts: state.temporary.userSettings.pieceShortcuts,
            }),
            actions.changePieceShortcutDas({
                dasFrames: state.temporary.userSettings.pieceShortcutDasFrames,
            }),
            actions.changePieceShortcutArr({
                arrFrames: state.temporary.userSettings.pieceShortcutArrFrames,
            }),
            actions.changePieceShortcutDasCut({
                dasCutFrames: state.temporary.userSettings.pieceShortcutDasCutFrames,
            }),
            actions.changePieceShortcutSdf({ sdf: state.temporary.userSettings.pieceShortcutSdf }),
            actions.changePieceShortcutSoftDropPriority({
                enable: state.temporary.userSettings.pieceShortcutSoftDropPriority,
            }),
            actions.changePieceSpawnRotation({
                mode: state.temporary.userSettings.pieceSpawnRotation,
            }),
            actions.changeRotationSystem({
                rotationSystem: state.temporary.userSettings.rotationSystem,
            }),
            // The autosave holds the first page's colorize flag and the INPUT state's rotation system.
            // Startup applies the saved setting through changeRotationSystem too, before the fumen is
            // restored, so only this confirmed change saves.
            state.mode.rotationSystem !== state.temporary.userSettings.rotationSystem
                ? newState => require('./memento').saveToMemento(newState)
                : undefined,
            actions.changeSevenBagGrayEnabled({
                enable: state.temporary.userSettings.sevenBagGrayEnabled,
            }),
            actions.changePageRotationLimit({
                limit: state.temporary.userSettings.pageRotationLimit,
            }),
            // viewSettings系（グレー化）はsetTreeStateがpersistViewSettingsで永続化する。
            // 上部空白省略とサイドパネルは専用UIだけで切り替える
            actions.setTreeState({
                grayAfterLineClear: state.temporary.userSettings.grayAfterLineClear,
            }),
            saveUserSettingsFromState,
            actions.reopenCurrentPage(),
        ]);
    },
    keepGhostVisible: ({ visible }) => keepTemporary({ ghostVisible: visible }),
    keepDeleteSpawnMinoOnPaintDrag: ({ enable }) => keepTemporary({ deleteSpawnMinoOnPaintDrag: enable }),
    keepPaintPaletteMinoDesign: ({ enable }) => keepTemporary({ paintPaletteMinoDesign: enable }),
    keepKeepGrayOnPaintDrag: ({ enable }) => keepTemporary({ keepGrayOnPaintDrag: enable }),
    keepFlagsHidden: ({ hidden }) => keepTemporary({ flagsHidden: hidden }),
    keepBoardInfoVisible: ({ visible }) => keepTemporary({ boardInfoVisible: visible }),
    keepBoardPcRateVisible: ({ visible }) => keepTemporary({ boardPcRateVisible: visible }),
    keepBoardCoverRateVisible: ({ visible }) => keepTemporary({ boardCoverRateVisible: visible }),
    keepBoardCoverRateSource: ({ source }) => keepTemporary({ boardCoverRateSource: source }),
    toggleBoardRateCondition: ({ kind, condition }) => (state): NextState => {
        const { boardRateConditions } = state.temporary.userSettings;
        return keepTemporary({
            boardRateConditions: {
                ...boardRateConditions, [kind]: toggleBoardRateCondition(boardRateConditions[kind], condition),
            },
        })(state);
    },
    keepInitialScreen: ({ initialScreen }) => keepTemporary({ initialScreen }),
    keepOpenTreeScreenOnTreeData: ({ enable }) => keepTemporary({ openTreeScreenOnTreeData: enable }),
    keepLoop: ({ enable }) => keepTemporary({ loop: enable }),
    keepShortcutLabelVisible: ({ visible }) => keepTemporary({ shortcutLabelVisible: visible }),
    keepGradient: ({ gradient }) => keepTemporary({ gradient }),
    keepPaletteShortcut: ({ palette, code }) => (state): NextState => {
        if (!state.modal.userSettings) {
            return undefined;
        }

        // Deduplicate palette and edit shortcuts; piece shortcuts are independent.
        const newPaletteShortcuts = { ...state.temporary.userSettings.paletteShortcuts };
        const newEditShortcuts = { ...state.temporary.userSettings.editShortcuts };

        if (code) {
            // Clear from Palette (except current)
            for (const key of Object.keys(newPaletteShortcuts) as (keyof PaletteShortcuts)[]) {
                if (newPaletteShortcuts[key] === code && key !== palette) {
                    newPaletteShortcuts[key] = '';
                }
            }
            // Clear from Edit
            for (const key of Object.keys(newEditShortcuts) as (keyof EditShortcuts)[]) {
                if (newEditShortcuts[key] === code) {
                    newEditShortcuts[key] = '';
                }
            }
        }
        newPaletteShortcuts[palette] = code;

        return {
            temporary: {
                ...state.temporary,
                userSettings: {
                    ...state.temporary.userSettings,
                    paletteShortcuts: newPaletteShortcuts,
                    editShortcuts: newEditShortcuts,
                },
            },
        };
    },
    keepEditShortcut: ({ shortcut, code }) => (state): NextState => {
        if (!state.modal.userSettings) {
            return undefined;
        }

        // Deduplicate palette and edit shortcuts; piece shortcuts are independent.
        const newPaletteShortcuts = { ...state.temporary.userSettings.paletteShortcuts };
        const newEditShortcuts = { ...state.temporary.userSettings.editShortcuts };

        if (code) {
            // Clear from Palette
            for (const key of Object.keys(newPaletteShortcuts) as (keyof PaletteShortcuts)[]) {
                if (newPaletteShortcuts[key] === code) {
                    newPaletteShortcuts[key] = '';
                }
            }
            // Clear from Edit (except current)
            for (const key of Object.keys(newEditShortcuts) as (keyof EditShortcuts)[]) {
                if (newEditShortcuts[key] === code && key !== shortcut) {
                    newEditShortcuts[key] = '';
                }
            }
        }
        newEditShortcuts[shortcut] = code;

        return {
            temporary: {
                ...state.temporary,
                userSettings: {
                    ...state.temporary.userSettings,
                    paletteShortcuts: newPaletteShortcuts,
                    editShortcuts: newEditShortcuts,
                },
            },
        };
    },
    keepPieceShortcut: ({ shortcut, code }) => (state): NextState => {
        if (!state.modal.userSettings) {
            return undefined;
        }

        // Piece shortcuts are independent from palette and edit shortcuts.
        const newPieceShortcuts = { ...state.temporary.userSettings.pieceShortcuts };

        if (code) {
            // Clear from Piece (except current)
            for (const key of Object.keys(newPieceShortcuts) as (keyof PieceShortcuts)[]) {
                if (newPieceShortcuts[key] === code && key !== shortcut) {
                    newPieceShortcuts[key] = '';
                }
            }
        }
        newPieceShortcuts[shortcut] = code;

        return {
            temporary: {
                ...state.temporary,
                userSettings: {
                    ...state.temporary.userSettings,
                    pieceShortcuts: newPieceShortcuts,
                },
            },
        };
    },
    keepPieceShortcutDas: ({ dasFrames }) => keepTemporary({ pieceShortcutDasFrames: dasFrames }),
    keepPieceShortcutArr: ({ arrFrames }) => keepTemporary({ pieceShortcutArrFrames: arrFrames }),
    keepPieceShortcutDasCut: ({ dasCutFrames }) => keepTemporary({ pieceShortcutDasCutFrames: dasCutFrames }),
    keepPieceShortcutSdf: ({ sdf }) => keepTemporary({ pieceShortcutSdf: sdf }),
    keepPieceShortcutSoftDropPriority: ({ enable }) => keepTemporary({ pieceShortcutSoftDropPriority: enable }),
    keepPieceSpawnRotation: ({ mode }) => keepTemporary({ pieceSpawnRotation: mode }),
    setGifFrameDelay: ({ delayMs }) => (state): NextState => sequence(state, [
        actions.changeGifFrameDelay({ delayMs: normalizeGifFrameDelayMs(delayMs) }),
        saveUserSettingsFromState,
    ]),
    setSevenBagGrayEnabled: ({ enable }) => (state): NextState => sequence(state, [
        actions.changeSevenBagGrayEnabled({ enable }),
        saveUserSettingsFromState,
    ]),
    // UTILSの窓のピンから切り替え、設定モーダルを経ずにすぐ保存する
    setUtilsMenuPinned: ({ enable }) => (state): NextState => sequence(state, [
        actions.changeUtilsMenuPinned({ enable }),
        saveUserSettingsFromState,
    ]),
    keepRotationSystem: ({ rotationSystem }) => keepTemporary({ rotationSystem }),
    keepGrayAfterLineClear: ({ enable }) => keepTemporary({ grayAfterLineClear: enable }),
    keepSevenBagGrayEnabled: ({ enable }) => keepTemporary({ sevenBagGrayEnabled: enable }),
    keepPageRotationLimit: ({ limit }) => keepTemporary({ pageRotationLimit: normalizePageRotationLimit(limit) }),
    setUserSettingsTab: ({ tab }) => (state): NextState => {
        if (state.temporary.userSettingsTab === tab) {
            return undefined;
        }

        return {
            temporary: {
                ...state.temporary,
                userSettingsTab: tab,
            },
        };
    },
};

// 保存は設定オブジェクト全体を置き換える
const saveUserSettingsFromState = (state: Readonly<State>): NextState => {
    localStorageWrapper.saveUserSettings({
        ghostVisible: state.mode.ghostVisible,
        deleteSpawnMinoOnPaintDrag: state.mode.deleteSpawnMinoOnPaintDrag,
        paintPaletteMinoDesign: state.mode.paintPaletteMinoDesign,
        keepGrayOnPaintDrag: state.mode.keepGrayOnPaintDrag,
        flagsHidden: state.mode.flagsHidden,
        boardInfoVisible: state.mode.boardInfoVisible,
        boardPcRateVisible: state.mode.boardPcRateVisible,
        boardCoverRateVisible: state.mode.boardCoverRateVisible,
        boardCoverRateSource: state.mode.boardCoverRateSource,
        boardRateConditions: state.mode.boardRateConditions,
        initialScreen: state.mode.initialScreen,
        openTreeScreenOnTreeData: state.mode.openTreeScreenOnTreeData,
        utilsMenuPinned: state.mode.utilsMenuPinned,
        loop: state.mode.loop,
        shortcutLabelVisible: state.mode.shortcutLabelVisible,
        gradient: gradientToStr(state.mode.gradient),
        paletteShortcuts: JSON.stringify(state.mode.paletteShortcuts),
        editShortcuts: JSON.stringify(state.mode.editShortcuts),
        pieceShortcuts: JSON.stringify(state.mode.pieceShortcuts),
        pieceShortcutDasFrames: state.mode.pieceShortcutDasFrames,
        pieceShortcutArrFrames: state.mode.pieceShortcutArrFrames,
        pieceShortcutDasCutFrames: state.mode.pieceShortcutDasCutFrames,
        pieceShortcutSdf: state.mode.pieceShortcutSdf === Infinity ? 'Infinity' : state.mode.pieceShortcutSdf,
        pieceShortcutSoftDropPriority: state.mode.pieceShortcutSoftDropPriority,
        pieceSpawnRotation: state.mode.pieceSpawnRotation,
        gifFrameDelayMs: state.mode.gifFrameDelayMs,
        rotationSystem: state.mode.rotationSystem,
        sevenBagGrayEnabled: state.mode.sevenBagGrayEnabled,
        pageRotationLimit: state.mode.pageRotationLimit,
    });
    return undefined;
};

export const gradientPieces = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];

const gradientToStr = (gradient: State['mode']['gradient']): string => {
    let str = '';
    for (const piece of gradientPieces) {
        str += (gradient[piece] || '0');
    }
    return str;
};
