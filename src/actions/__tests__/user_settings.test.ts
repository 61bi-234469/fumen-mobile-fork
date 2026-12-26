/**
 * @jest-environment jsdom
 */

const mockActions: { [name: string]: jest.Mock } = {};

jest.mock('../../actions', () => ({
    actions: mockActions,
    main: {},
}));

const mockShowToast = jest.fn();
jest.mock('../../lib/toast', () => ({ showToast: (...args: any[]) => mockShowToast(...args) }));

const saveUserSettingsMock = jest.fn();
jest.mock('../../memento', () => ({
    localStorageWrapper: {
        saveUserSettings: (...args: any[]) => saveUserSettingsMock(...args),
        saveViewSettings: jest.fn(),
    },
}));

const mockSaveToMemento = jest.fn(() => undefined);
jest.mock('../memento', () => ({
    saveToMemento: (...args: any[]) => (mockSaveToMemento as any)(...args),
}));

jest.mock('../../states', () => ({
    normalizePageRotationLimit: (limit: number) => Math.min(999, Math.max(0, Math.round(limit))),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { userSettingsActions } = require('../user_settings');

const baseUserSettings = {
    ghostVisible: true,
    deleteSpawnMinoOnPaintDrag: true,
    paintPaletteMinoDesign: false,
    keepGrayOnPaintDrag: false,
    flagsHidden: true,
    boardInfoVisible: false,
    boardPcRateVisible: false,
    boardCoverRateVisible: false,
    boardCongruentRateVisible: false,
    boardRateConditions: { pc: ['solve'], cover: ['solve'], congruent: ['solve'] },
    initialScreen: 'reader',
    openTreeScreenOnTreeData: true,
    utilsMenuPinned: false,
    loop: false,
    shortcutLabelVisible: false,
    gradient: '0000000',
    paletteShortcuts: {},
    editShortcuts: {},
    pieceShortcuts: {},
    pieceShortcutDasFrames: 10,
    pieceShortcutArrFrames: 1,
    pieceShortcutDasCutFrames: 0,
    pieceShortcutSdf: Infinity,
    pieceShortcutSoftDropPriority: false,
    pieceSpawnRotation: 'off',
    rotationSystem: 'srs',
    sevenBagGrayEnabled: false,
    pageRotationLimit: 0,
    grayAfterLineClear: false,
};

const createState = (override: any = {}) => ({
    mode: {
        ghostVisible: true,
        deleteSpawnMinoOnPaintDrag: true,
        paintPaletteMinoDesign: false,
        keepGrayOnPaintDrag: false,
        flagsHidden: true,
        boardInfoVisible: false,
        boardPcRateVisible: false,
        boardCoverRateVisible: false,
        boardCongruentRateVisible: false,
        boardRateConditions: { pc: ['solve'], cover: ['solve'], congruent: ['solve'] },
        initialScreen: 'reader',
        openTreeScreenOnTreeData: true,
        utilsMenuPinned: false,
        loop: false,
        shortcutLabelVisible: false,
        gradient: {},
        paletteShortcuts: {},
        editShortcuts: {},
        pieceShortcuts: {},
        pieceShortcutDasFrames: 10,
        pieceShortcutArrFrames: 1,
        pieceShortcutDasCutFrames: 0,
        pieceShortcutSdf: Infinity,
        pieceShortcutSoftDropPriority: false,
        pieceSpawnRotation: 'off',
        gifFrameDelayMs: 500,
        rotationSystem: 'srs',
        sevenBagGrayEnabled: false,
        pageRotationLimit: 0,
    },
    tree: {
        grayAfterLineClear: true,
        operationScope: 'subtree',
    },
    listView: {
        trimTopBlank: true,
    },
    editorPanel: {
        enabled: true,
        tab: 'list',
    },
    modal: {
        userSettings: true,
    },
    temporary: {
        userSettings: { ...baseUserSettings },
        userSettingsTab: 'edit',
    },
    ...override,
});

describe('userSettingsActions', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('copyUserSettingsToTemporary', () => {
        test('copies the gray view setting into temporary and leaves List/Tree display settings alone', () => {
            const state = createState();
            const next = userSettingsActions.copyUserSettingsToTemporary()(state);

            expect(next.temporary.userSettings.grayAfterLineClear).toBe(true);
            // Trim and the side panel are switched from their own UI, not from the modal
            expect('trimTopBlank' in next.temporary.userSettings).toBe(false);
            expect('editorSidePanel' in next.temporary.userSettings).toBe(false);
        });

        test('preserves fractional DAS and ARR frame values', () => {
            const state = createState();
            state.mode.pieceShortcutDasFrames = 5.5;
            state.mode.pieceShortcutArrFrames = 1.5;

            const next = userSettingsActions.copyUserSettingsToTemporary()(state);

            expect(next.temporary.userSettings.pieceShortcutDasFrames).toBe(5.5);
            expect(next.temporary.userSettings.pieceShortcutArrFrames).toBe(1.5);
        });
    });

    describe('dismissUserSettingsModal', () => {
        const closed = { modal: { userSettings: false } };
        const opened = () => {
            const state = createState();
            return { ...state, ...userSettingsActions.copyUserSettingsToTemporary()(state) };
        };

        beforeEach(() => {
            mockActions.closeUserSettingsModal = jest.fn(() => () => closed);
        });

        test('closes when nothing was changed', () => {
            expect(userSettingsActions.dismissUserSettingsModal()(opened())).toBe(closed);
            expect(mockShowToast).not.toHaveBeenCalled();
        });

        test('stays open and says so while a change is unsaved', () => {
            const state = opened();
            const changed = { ...state, ...userSettingsActions.keepLoop({ enable: true })(state) };

            expect(userSettingsActions.dismissUserSettingsModal()(changed)).toBeUndefined();
            expect(mockActions.closeUserSettingsModal).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledTimes(1);

            const restored = { ...changed, ...userSettingsActions.keepLoop({ enable: false })(changed) };
            expect(userSettingsActions.dismissUserSettingsModal()(restored)).toBe(closed);
        });
    });

    describe('keepGrayAfterLineClear', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepGrayAfterLineClear({ enable: true })(state);

            expect(next.temporary.userSettings.grayAfterLineClear).toBe(true);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });
            const next = userSettingsActions.keepGrayAfterLineClear({ enable: true })(state);

            expect(next).toBeUndefined();
        });
    });

    describe('keepSevenBagGrayEnabled', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepSevenBagGrayEnabled({ enable: true })(state);

            expect(next.temporary.userSettings.sevenBagGrayEnabled).toBe(true);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepSevenBagGrayEnabled({ enable: true })(state)).toBeUndefined();
        });
    });

    describe('page rotation', () => {
        test('keepPageRotationLimit clamps the value into the allowed range', () => {
            const state = createState();

            expect(userSettingsActions.keepPageRotationLimit({ limit: -5 })(state)
                .temporary.userSettings.pageRotationLimit).toBe(0);
            expect(userSettingsActions.keepPageRotationLimit({ limit: 5000 })(state)
                .temporary.userSettings.pageRotationLimit).toBe(999);
            expect(userSettingsActions.keepPageRotationLimit({ limit: 30 })(state)
                .temporary.userSettings.pageRotationLimit).toBe(30);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepPageRotationLimit({ limit: 30 })(state)).toBeUndefined();
        });
    });

    describe('keepInitialScreen', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepInitialScreen({ initialScreen: 'tree' })(state);

            expect(next.temporary.userSettings.initialScreen).toBe('tree');
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepInitialScreen({ initialScreen: 'editor' })(state)).toBeUndefined();
        });
    });

    describe('keepOpenTreeScreenOnTreeData', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepOpenTreeScreenOnTreeData({ enable: false })(state);

            expect(next.temporary.userSettings.openTreeScreenOnTreeData).toBe(false);
        });
    });

    describe('keepDeleteSpawnMinoOnPaintDrag', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepDeleteSpawnMinoOnPaintDrag({ enable: false })(state);

            expect(next.temporary.userSettings.deleteSpawnMinoOnPaintDrag).toBe(false);
        });
    });

    describe('keepPaintPaletteMinoDesign', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepPaintPaletteMinoDesign({ enable: true })(state);

            expect(next.temporary.userSettings.paintPaletteMinoDesign).toBe(true);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepPaintPaletteMinoDesign({ enable: true })(state)).toBeUndefined();
        });
    });

    describe('keepKeepGrayOnPaintDrag', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepKeepGrayOnPaintDrag({ enable: true })(state);

            expect(next.temporary.userSettings.keepGrayOnPaintDrag).toBe(true);
        });
    });

    describe('keepFlagsHidden', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepFlagsHidden({ hidden: false })(state);

            expect(next.temporary.userSettings.flagsHidden).toBe(false);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepFlagsHidden({ hidden: false })(state)).toBeUndefined();
        });
    });

    describe('keepPieceShortcutArr', () => {
        test('updates temporary while the modal is open', () => {
            const state = createState();
            const next = userSettingsActions.keepPieceShortcutArr({ arrFrames: 2 })(state);

            expect(next.temporary.userSettings.pieceShortcutArrFrames).toBe(2);
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepPieceShortcutArr({ arrFrames: 2 })(state)).toBeUndefined();
        });
    });

    describe('keepPieceShortcutSoftDropPriority', () => {
        test('updates the temporary toggle value', () => {
            const state = createState();
            const next = userSettingsActions.keepPieceShortcutSoftDropPriority({ enable: true })(state);

            expect(next.temporary.userSettings.pieceShortcutSoftDropPriority).toBe(true);
        });
    });

    describe('keepPieceSpawnRotation', () => {
        test('updates the temporary mode', () => {
            const state = createState();
            const next = userSettingsActions.keepPieceSpawnRotation({ mode: 'hold' })(state);

            expect(next.temporary.userSettings.pieceSpawnRotation).toBe('hold');
        });

        test('does nothing when the modal is closed', () => {
            const state = createState({ modal: { userSettings: false } });

            expect(userSettingsActions.keepPieceSpawnRotation({ mode: 'hold' })(state)).toBeUndefined();
        });
    });

    describe('shared Space shortcut', () => {
        test('keeps page insertion when assigning Space to hard drop', () => {
            const state = createState();
            state.temporary.userSettings.editShortcuts = { InsertPage: 'Space' };
            state.temporary.userSettings.pieceShortcuts = { HardDrop: '' };

            const next = userSettingsActions.keepPieceShortcut({ shortcut: 'HardDrop', code: 'Space' })(state);

            expect(next.temporary.userSettings.editShortcuts.InsertPage).toBe('Space');
            expect(next.temporary.userSettings.pieceShortcuts.HardDrop).toBe('Space');
        });

        test('keeps hard drop when assigning Space to page insertion', () => {
            const state = createState();
            state.temporary.userSettings.editShortcuts = { InsertPage: '' };
            state.temporary.userSettings.pieceShortcuts = { HardDrop: 'Space' };

            const next = userSettingsActions.keepEditShortcut({ shortcut: 'InsertPage', code: 'Space' })(state);

            expect(next.temporary.userSettings.editShortcuts.InsertPage).toBe('Space');
            expect(next.temporary.userSettings.pieceShortcuts.HardDrop).toBe('Space');
        });
    });

    test('keeps palette and edit assignments when assigning a piece shortcut', () => {
        const state = createState();
        state.temporary.userSettings.paletteShortcuts = { Comp: 'KeyC' };
        state.temporary.userSettings.editShortcuts = { Add: 'KeyN' };
        state.temporary.userSettings.pieceShortcuts = { Hold: '' };

        const next = userSettingsActions.keepPieceShortcut({ shortcut: 'Hold', code: 'KeyC' })(state);

        expect(next.temporary.userSettings.paletteShortcuts).toEqual({ Comp: 'KeyC' });
        expect(next.temporary.userSettings.editShortcuts).toEqual({ Add: 'KeyN' });
        expect(next.temporary.userSettings.pieceShortcuts.Hold).toBe('KeyC');
    });

    describe('setUserSettingsTab', () => {
        test('switches the active tab', () => {
            const state = createState();
            const next = userSettingsActions.setUserSettingsTab({ tab: 'general' })(state);

            expect(next.temporary.userSettingsTab).toBe('general');
        });

        test('switches to the input tab', () => {
            const state = createState();
            const next = userSettingsActions.setUserSettingsTab({ tab: 'input' })(state);

            expect(next.temporary.userSettingsTab).toBe('input');
        });

        test('does nothing when the tab is unchanged', () => {
            const state = createState();
            const next = userSettingsActions.setUserSettingsTab({ tab: 'edit' })(state);

            expect(next).toBeUndefined();
        });
    });

    describe('setGifFrameDelay', () => {
        test('normalizes and persists the GIF delay immediately', () => {
            const state = createState();
            mockActions.changeGifFrameDelay = jest.fn(({ delayMs }) => (current: any) => ({
                mode: { ...current.mode, gifFrameDelayMs: delayMs },
            }));

            userSettingsActions.setGifFrameDelay({ delayMs: 10 })(state);

            expect(mockActions.changeGifFrameDelay).toHaveBeenCalledWith({ delayMs: 100 });
            expect(saveUserSettingsMock).toHaveBeenCalledWith(expect.objectContaining({ gifFrameDelayMs: 100 }));
        });
    });

    describe('setSevenBagGrayEnabled', () => {
        test('updates and persists the shared seven-bag gray setting immediately', () => {
            const state = createState();
            mockActions.changeSevenBagGrayEnabled = jest.fn(({ enable }) => (current: any) => ({
                mode: { ...current.mode, sevenBagGrayEnabled: enable },
            }));

            userSettingsActions.setSevenBagGrayEnabled({ enable: true })(state);

            expect(mockActions.changeSevenBagGrayEnabled).toHaveBeenCalledWith({ enable: true });
            expect(saveUserSettingsMock).toHaveBeenCalledWith(expect.objectContaining({
                sevenBagGrayEnabled: true,
            }));
        });
    });

    describe('setUtilsMenuPinned', () => {
        test('updates and persists the UTILS pin immediately', () => {
            const state = createState();
            mockActions.changeUtilsMenuPinned = jest.fn(({ enable }) => (current: any) => ({
                mode: { ...current.mode, utilsMenuPinned: enable },
            }));

            userSettingsActions.setUtilsMenuPinned({ enable: true })(state);

            expect(mockActions.changeUtilsMenuPinned).toHaveBeenCalledWith({ enable: true });
            expect(saveUserSettingsMock).toHaveBeenCalledWith(expect.objectContaining({
                utilsMenuPinned: true,
            }));
        });
    });

    describe('board rate lines', () => {
        const on = {
            boardPcRateVisible: true, boardCoverRateVisible: true, boardCongruentRateVisible: true,
            boardRateConditions: { pc: ['none', 'b2b'], cover: ['tsd'], congruent: ['quad'] },
        };

        test('are kept in the modal, each on its own', () => {
            const state = createState();
            const pc = userSettingsActions.keepBoardPcRateVisible({ visible: true })(state);
            expect(pc.temporary.userSettings).toEqual({ ...baseUserSettings, boardPcRateVisible: true });
            const cover = userSettingsActions.keepBoardCoverRateVisible({ visible: true })(state);
            expect(cover.temporary.userSettings).toEqual({ ...baseUserSettings, boardCoverRateVisible: true });
            const congruent = userSettingsActions.keepBoardCongruentRateVisible({ visible: true })(state);
            expect(congruent.temporary.userSettings).toEqual({ ...baseUserSettings, boardCongruentRateVisible: true });
        });

        test('toggle their conditions one by one, each kind on its own', () => {
            let state = createState();
            const toggle = (kind: string, condition: string) => {
                state = { ...state, ...userSettingsActions.toggleBoardRateCondition({ kind, condition })(state) };
                return state.temporary.userSettings.boardRateConditions;
            };
            expect(toggle('pc', 'b2b')).toEqual({ pc: ['solve', 'b2b'], cover: ['solve'], congruent: ['solve'] });
            expect(toggle('pc', 'none')).toEqual({
                pc: ['solve', 'none', 'b2b'], cover: ['solve'], congruent: ['solve'],
            });
            expect(toggle('cover', 'solve')).toEqual({ pc: ['solve', 'none', 'b2b'], cover: [], congruent: ['solve'] });
            expect(toggle('congruent', 'tsd')).toEqual({
                pc: ['solve', 'none', 'b2b'], cover: [], congruent: ['solve', 'tsd'],
            });
            expect(state.mode.boardRateConditions).toEqual({ pc: ['solve'], cover: ['solve'], congruent: ['solve'] });
        });

        test('open in the modal as they are', () => {
            const state = createState();
            Object.assign(state.mode, on);
            const next = userSettingsActions.copyUserSettingsToTemporary()(state);
            expect(next.temporary.userSettings).toMatchObject(on);
        });

        // Saving replaces the whole settings object
        test('stay on when another setting is saved', () => {
            const state = createState();
            Object.assign(state.mode, on);
            mockActions.changeUtilsMenuPinned = jest.fn(() => () => undefined);
            mockActions.changeGifFrameDelay = jest.fn(() => () => undefined);
            userSettingsActions.setUtilsMenuPinned({ enable: true })(state);
            userSettingsActions.setGifFrameDelay({ delayMs: 100 })(state);
            expect(saveUserSettingsMock).toHaveBeenCalledTimes(2);
            expect(saveUserSettingsMock).toHaveBeenNthCalledWith(1, expect.objectContaining(on));
            expect(saveUserSettingsMock).toHaveBeenNthCalledWith(2, expect.objectContaining(on));
        });
    });

    describe('commitUserSettings', () => {
        beforeEach(() => {
            const actionNames = [
                'changeGhostVisible', 'changeLoop', 'changeShortcutLabelVisible', 'changeGradient',
                'changeDeleteSpawnMinoOnPaintDrag', 'changePaintPaletteMinoDesign', 'changeKeepGrayOnPaintDrag',
                'changeFlagsHidden',
                'changeBoardInfoVisible', 'changeBoardPcRateVisible', 'changeBoardCoverRateVisible',
                'changeBoardCongruentRateVisible', 'changeBoardRateConditions',
                'changeInitialScreen',
                'changeOpenTreeScreenOnTreeData', 'changeUtilsMenuPinned',
                'changePaletteShortcuts', 'changeEditShortcuts', 'changePieceShortcuts',
                'changePieceShortcutDas', 'changePieceShortcutArr', 'changePieceShortcutDasCut',
                'changePieceShortcutSdf', 'changePieceShortcutSoftDropPriority', 'changePieceSpawnRotation',
                'changeRotationSystem',
                'changeSevenBagGrayEnabled', 'changePageRotationLimit',
                'setTreeState', 'reopenCurrentPage',
            ];
            for (const name of actionNames) {
                mockActions[name] = jest.fn(() => () => undefined);
            }
        });

        test('autosaves only when the rotation system changes', () => {
            userSettingsActions.commitUserSettings()(createState());
            expect(mockSaveToMemento).not.toHaveBeenCalled();

            const state = createState();
            state.temporary.userSettings = { ...baseUserSettings, rotationSystem: 'classic' };
            userSettingsActions.commitUserSettings()(state);
            expect(mockActions.changeRotationSystem).toHaveBeenCalledWith({ rotationSystem: 'classic' });
            expect(mockSaveToMemento).toHaveBeenCalledTimes(1);
        });

        test('applies temporary view settings through existing actions', () => {
            const state = createState();
            state.temporary.userSettings = {
                ...baseUserSettings,
                pieceShortcutDasFrames: 5.5,
                pieceShortcutArrFrames: 1.5,
                pieceShortcutDasCutFrames: 2.5,
                grayAfterLineClear: true,
                flagsHidden: false,
                boardInfoVisible: true,
                boardPcRateVisible: true,
                boardCoverRateVisible: true,
                boardCongruentRateVisible: true,
                boardRateConditions: { pc: ['none', 'tsd'], cover: [], congruent: ['b2b'] },
                paintPaletteMinoDesign: true,
                keepGrayOnPaintDrag: true,
                utilsMenuPinned: true,
            };

            userSettingsActions.commitUserSettings()(state);

            expect(mockActions.changePieceShortcutDas).toHaveBeenCalledWith({ dasFrames: 5.5 });
            expect(mockActions.changePieceShortcutArr).toHaveBeenCalledWith({ arrFrames: 1.5 });
            expect(mockActions.changePieceShortcutDasCut).toHaveBeenCalledWith({ dasCutFrames: 2.5 });
            expect(mockActions.changePieceShortcutSoftDropPriority).toHaveBeenCalledWith({ enable: false });
            expect(mockActions.changePieceSpawnRotation).toHaveBeenCalledWith({ mode: 'off' });
            expect(mockActions.setTreeState).toHaveBeenCalledWith({
                grayAfterLineClear: true,
            });
            // The modal no longer writes List/Tree display settings (their actions are not even mocked)
            expect(mockActions.setListViewTrimTopBlank).toBeUndefined();
            expect(mockActions.setEditorSidePanelEnabled).toBeUndefined();
            expect(saveUserSettingsMock).toHaveBeenCalled();
            expect(saveUserSettingsMock.mock.calls[0][0]).toEqual(expect.objectContaining({
                paintPaletteMinoDesign: false,
                flagsHidden: true,
                boardInfoVisible: false,
                boardPcRateVisible: false,
                boardCoverRateVisible: false,
                boardCongruentRateVisible: false,
                boardRateConditions: { pc: ['solve'], cover: ['solve'], congruent: ['solve'] },
            }));
            expect(mockActions.changeBoardInfoVisible).toHaveBeenCalledWith({ visible: true });
            expect(mockActions.changeBoardPcRateVisible).toHaveBeenCalledWith({ visible: true });
            expect(mockActions.changeBoardCoverRateVisible).toHaveBeenCalledWith({ visible: true });
            expect(mockActions.changeBoardCongruentRateVisible).toHaveBeenCalledWith({ visible: true });
            expect(mockActions.changeBoardRateConditions)
                .toHaveBeenCalledWith({ conditions: { pc: ['none', 'tsd'], cover: [], congruent: ['b2b'] } });
            expect(mockActions.changeFlagsHidden).toHaveBeenCalledWith({ hidden: false });
            expect(mockActions.changePaintPaletteMinoDesign).toHaveBeenCalledWith({ enable: true });
            expect(mockActions.changeKeepGrayOnPaintDrag).toHaveBeenCalledWith({ enable: true });
            expect(mockActions.changeUtilsMenuPinned).toHaveBeenCalledWith({ enable: true });
        });
    });
});
