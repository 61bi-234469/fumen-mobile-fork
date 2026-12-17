import { restoreViewSettings } from '../restore_view_settings';

const createActions = () => ({
    setListViewTrimTopBlank: jest.fn(),
    setListViewShortenUrls: jest.fn(),
    setExportShowPageNumbers: jest.fn(),
    setExportShowComments: jest.fn(),
    setExportImageOptionsOpen: jest.fn(),
    setExportOtherSitesOpen: jest.fn(),
    setImagePreviewOptionsOpen: jest.fn(),
    setEditorSidePanelEnabled: jest.fn(),
    setEditorSidePanelTab: jest.fn(),
    setEditorSidePanelWidth: jest.fn(),
    changePieceLayout: jest.fn(),
    setQueueInputMode: jest.fn(),
    setSolverTool: jest.fn(),
    setColdClearTopBranchCount: jest.fn(),
    setColdClearHoldAllowed: jest.fn(),
    setColdClearSpeculate: jest.fn(),
    setColdClearNextLimit: jest.fn(),
    setColdClearWeightsPreset: jest.fn(),
    setColdClearThinkMs: jest.fn(),
    setInputAiGuideEnabled: jest.fn(),
    setAiEngine: jest.fn(),
    setSoldSlearBudget: jest.fn(),
    setReplayShowOpponent: jest.fn(),
    setReplayAnalysisThinkMs: jest.fn(),
    setReplaySoldSlearBudget: jest.fn(),
    setTreeState: jest.fn(),
    setPcFinderOptions: jest.fn(),
    setCoverFinderOptions: jest.fn(),
});

describe('restoreViewSettings', () => {
    test('restores every setting without writing it back during startup', () => {
        const actions = createActions();

        restoreViewSettings(actions, {
            trimTopBlank: true,
            shortenUrls: true,
            exportShowPageNumbers: false,
            exportShowComments: false,
            exportImageOptionsOpen: true,
            exportOtherSitesOpen: true,
            imagePreviewOptionsOpen: true,
            treeOperationScope: 'descendants',
            grayAfterLineClear: true,
            editorSidePanel: true,
            editorSidePanelTab: 'tree',
            editorSidePanelWidth: 320,
            pieceLayout: 'play',
            queueInputMode: 'quiz',
            solverTool: 'pc',
            coldClearTopBranchCount: 7,
            coldClearHoldAllowed: false,
            coldClearSpeculate: false,
            coldClearNextLimit: 3,
            coldClearWeightsPreset: 1,
            coldClearThinkMs: 500,
            coldClearInputGuideEnabled: true,
            aiEngine: 'soldSlear',
            soldSlearBudget: 't1000',
            replayShowOpponent: false,
            replayAnalysisThinkMs: 200,
            replaySoldSlearBudget: 't100',
            pcFinderLines: 5,
            pcFinderUseHold: false,
            pcFinderUse180: false,
            pcFinderDropMode: 'hard',
            pcFinderSolutionLimit: 100,
            pcFinderFindMinimal: true,
            pcFinderTimeLimitSec: 300,
            pcFinderCondition: 'tspin',
            pcFinderTspinLines: 3,
            pcFinderTspinMini: false,
            pcFinderConditionTimeLimitSec: 120,
        });

        expect(actions.setListViewTrimTopBlank).toHaveBeenCalledWith({ enabled: true, persist: false });
        expect(actions.setListViewShortenUrls).toHaveBeenCalledWith({ enabled: true, persist: false });
        expect(actions.setExportShowPageNumbers).toHaveBeenCalledWith({ enabled: false, persist: false });
        expect(actions.setExportShowComments).toHaveBeenCalledWith({ enabled: false, persist: false });
        expect(actions.setExportImageOptionsOpen).toHaveBeenCalledWith({ open: true, persist: false });
        expect(actions.setExportOtherSitesOpen).toHaveBeenCalledWith({ open: true, persist: false });
        expect(actions.setImagePreviewOptionsOpen).toHaveBeenCalledWith({ open: true, persist: false });
        expect(actions.setEditorSidePanelEnabled).toHaveBeenCalledWith({ enabled: true, persist: false });
        expect(actions.setEditorSidePanelTab).toHaveBeenCalledWith({ tab: 'tree', persist: false });
        expect(actions.setEditorSidePanelWidth).toHaveBeenCalledWith({ width: 320, persist: false });
        expect(actions.changePieceLayout).toHaveBeenCalledWith({ layout: 'play', persist: false });
        expect(actions.setQueueInputMode).toHaveBeenCalledWith({ mode: 'quiz', persist: false });
        expect(actions.setSolverTool).toHaveBeenCalledWith({ tool: 'pc', persist: false });
        expect(actions.setColdClearTopBranchCount).toHaveBeenCalledWith({ count: 7, persist: false });
        expect(actions.setColdClearHoldAllowed).toHaveBeenCalledWith({ holdAllowed: false, persist: false });
        expect(actions.setColdClearSpeculate).toHaveBeenCalledWith({ speculate: false, persist: false });
        expect(actions.setColdClearNextLimit).toHaveBeenCalledWith({ nextLimit: 3, persist: false });
        expect(actions.setColdClearWeightsPreset).toHaveBeenCalledWith({ weightsPreset: 1, persist: false });
        expect(actions.setColdClearThinkMs).toHaveBeenCalledWith({ thinkMs: 500, persist: false });
        expect(actions.setInputAiGuideEnabled).toHaveBeenCalledWith({ enabled: true, persist: false });
        expect(actions.setReplayShowOpponent).toHaveBeenCalledWith({ showOpponent: false, persist: false });
        expect(actions.setReplayAnalysisThinkMs).toHaveBeenCalledWith({ thinkMs: 200, persist: false });
        expect(actions.setAiEngine).toHaveBeenCalledWith({ engine: 'soldSlear', persist: false });
        expect(actions.setSoldSlearBudget).toHaveBeenCalledWith({ budget: 't1000', persist: false });
        expect(actions.setReplaySoldSlearBudget).toHaveBeenCalledWith({ budget: 't100', persist: false });
        expect(actions.setTreeState).toHaveBeenCalledWith({
            operationScope: 'descendants',
            grayAfterLineClear: true,
        });
        expect(actions.setPcFinderOptions).toHaveBeenCalledWith({
            lines: 5,
            useHold: false,
            use180: false,
            dropMode: 'hard',
            solutionLimit: 100,
            findMinimal: true,
            timeLimitSec: 300,
            condition: 'tspin',
            tspinLines: 3,
            tspinMini: false,
            conditionTimeLimitSec: 120,
            persist: false,
        });
    });

    test('restores only the PC finder options that were saved', () => {
        const actions = createActions();

        restoreViewSettings(actions, { pcFinderLines: 3 });

        expect(actions.setPcFinderOptions).toHaveBeenCalledWith({ lines: 3, persist: false });
    });

    test('restores the Cover finder options apart from the PC finder ones', () => {
        const actions = createActions();

        restoreViewSettings(actions, {
            solverTool: 'cover',
            coverFinderUseHold: false,
            coverFinderUse180: false,
            coverFinderDropMode: 'hard',
            coverFinderMirror: 'include',
            coverFinderTimeLimitSec: 30,
            coverFinderCondition: 'quad',
            coverFinderTspinLines: 1,
            coverFinderTspinMini: false,
        });

        expect(actions.setSolverTool).toHaveBeenCalledWith({ tool: 'cover', persist: false });
        expect(actions.setCoverFinderOptions).toHaveBeenCalledWith({
            useHold: false, use180: false, dropMode: 'hard', mirror: 'include', timeLimitSec: 30,
            condition: 'quad', tspinLines: 1, tspinMini: false, persist: false,
        });
        expect(actions.setPcFinderOptions).not.toHaveBeenCalled();
    });

    test('does not dispatch actions for missing settings', () => {
        const actions = createActions();

        restoreViewSettings(actions, {});

        Object.values(actions).forEach(action => expect(action).not.toHaveBeenCalled());
    });
});
