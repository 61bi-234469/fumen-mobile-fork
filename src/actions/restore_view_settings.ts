import { ViewSettings } from '../memento';
import { State } from '../states';
import type { PcFinderOptions } from '../lib/pc_finder/state';
import type { CoverFinderOptions } from '../lib/cover_finder/state';

interface ViewSettingsRestorationActions {
    setListViewTrimTopBlank: (data: { enabled: boolean; persist: false }) => void;
    setListViewShortenUrls: (data: { enabled: boolean; persist: false }) => void;
    setExportShowPageNumbers: (data: { enabled: boolean; persist: false }) => void;
    setExportShowComments: (data: { enabled: boolean; persist: false }) => void;
    setExportImageOptionsOpen: (data: { open: boolean; persist: false }) => void;
    setExportOtherSitesOpen: (data: { open: boolean; persist: false }) => void;
    setImagePreviewOptionsOpen: (data: { open: boolean; persist: false }) => void;
    setEditorSidePanelEnabled: (data: { enabled: boolean; persist: false }) => void;
    setEditorSidePanelTab: (data: { tab: ViewSettings['editorSidePanelTab']; persist: false }) => void;
    setEditorSidePanelWidth: (data: { width: number | null; persist: false }) => void;
    changePieceLayout: (data: { layout: ViewSettings['pieceLayout']; persist: false }) => void;
    setQueueInputMode: (data: { mode: ViewSettings['queueInputMode']; persist: false }) => void;
    setSolverTool: (data: { tool: ViewSettings['solverTool']; persist: false }) => void;
    setColdClearTopBranchCount: (data: { count: number; persist: false }) => void;
    setColdClearHoldAllowed: (data: { holdAllowed: boolean; persist: false }) => void;
    setColdClearSpeculate: (data: { speculate: boolean; persist: false }) => void;
    setColdClearNextLimit: (data: { nextLimit: number | null; persist: false }) => void;
    setColdClearWeightsPreset: (data: { weightsPreset: number; persist: false }) => void;
    setColdClearThinkMs: (data: { thinkMs: number; persist: false }) => void;
    setInputAiGuideEnabled: (data: { enabled: boolean; persist: false }) => void;
    setAiEngine: (data: { engine: string; persist: false }) => void;
    setSoldSlearBudget: (data: { budget: string; persist: false }) => void;
    setReplaySoldSlearBudget: (data: { budget: string; persist: false }) => void;
    setReplayShowOpponent: (data: { showOpponent: boolean; persist: false }) => void;
    setReplayAnalysisThinkMs: (data: { thinkMs: number; persist: false }) => void;
    setTreeState: (data: Partial<State['tree']>) => void;
    setPcFinderOptions: (data: Partial<PcFinderOptions> & { persist: false }) => void;
    setCoverFinderOptions: (data: Partial<CoverFinderOptions> & { persist: false }) => void;
}

export const restoreViewSettings = (
    actions: ViewSettingsRestorationActions,
    settings: Partial<ViewSettings>,
): void => {
    if (settings.trimTopBlank !== undefined) {
        actions.setListViewTrimTopBlank({ enabled: settings.trimTopBlank, persist: false });
    }
    if (settings.shortenUrls !== undefined) {
        actions.setListViewShortenUrls({ enabled: settings.shortenUrls, persist: false });
    }
    if (settings.exportShowPageNumbers !== undefined) {
        actions.setExportShowPageNumbers({ enabled: settings.exportShowPageNumbers, persist: false });
    }
    if (settings.exportShowComments !== undefined) {
        actions.setExportShowComments({ enabled: settings.exportShowComments, persist: false });
    }
    if (settings.exportImageOptionsOpen !== undefined) {
        actions.setExportImageOptionsOpen({ open: settings.exportImageOptionsOpen, persist: false });
    }
    if (settings.exportOtherSitesOpen !== undefined) {
        actions.setExportOtherSitesOpen({ open: settings.exportOtherSitesOpen, persist: false });
    }
    if (settings.imagePreviewOptionsOpen !== undefined) {
        actions.setImagePreviewOptionsOpen({ open: settings.imagePreviewOptionsOpen, persist: false });
    }
    if (settings.editorSidePanel !== undefined) {
        actions.setEditorSidePanelEnabled({ enabled: settings.editorSidePanel, persist: false });
    }
    if (settings.editorSidePanelTab !== undefined) {
        actions.setEditorSidePanelTab({ tab: settings.editorSidePanelTab, persist: false });
    }
    if (settings.editorSidePanelWidth !== undefined) {
        actions.setEditorSidePanelWidth({ width: settings.editorSidePanelWidth, persist: false });
    }
    if (settings.pieceLayout !== undefined) {
        actions.changePieceLayout({ layout: settings.pieceLayout, persist: false });
    }
    if (settings.queueInputMode !== undefined) {
        actions.setQueueInputMode({ mode: settings.queueInputMode, persist: false });
    }
    if (settings.solverTool !== undefined) {
        actions.setSolverTool({ tool: settings.solverTool, persist: false });
    }
    if (settings.coldClearTopBranchCount !== undefined) {
        actions.setColdClearTopBranchCount({ count: settings.coldClearTopBranchCount, persist: false });
    }
    if (settings.coldClearHoldAllowed !== undefined) {
        actions.setColdClearHoldAllowed({ holdAllowed: settings.coldClearHoldAllowed, persist: false });
    }
    if (settings.coldClearSpeculate !== undefined) {
        actions.setColdClearSpeculate({ speculate: settings.coldClearSpeculate, persist: false });
    }
    if (settings.coldClearNextLimit !== undefined) {
        actions.setColdClearNextLimit({ nextLimit: settings.coldClearNextLimit, persist: false });
    }
    if (settings.coldClearWeightsPreset !== undefined) {
        actions.setColdClearWeightsPreset({ weightsPreset: settings.coldClearWeightsPreset, persist: false });
    }
    if (settings.coldClearThinkMs !== undefined) {
        actions.setColdClearThinkMs({ thinkMs: settings.coldClearThinkMs, persist: false });
    }
    if (settings.coldClearInputGuideEnabled !== undefined) {
        actions.setInputAiGuideEnabled({ enabled: settings.coldClearInputGuideEnabled, persist: false });
    }
    if (settings.aiEngine !== undefined) {
        actions.setAiEngine({ engine: settings.aiEngine, persist: false });
    }
    if (settings.soldSlearBudget !== undefined) {
        actions.setSoldSlearBudget({ budget: settings.soldSlearBudget, persist: false });
    }
    if (settings.replayShowOpponent !== undefined) {
        actions.setReplayShowOpponent({ showOpponent: settings.replayShowOpponent, persist: false });
    }
    if (settings.replayAnalysisThinkMs !== undefined) {
        actions.setReplayAnalysisThinkMs({ thinkMs: settings.replayAnalysisThinkMs, persist: false });
    }
    if (settings.replaySoldSlearBudget !== undefined) {
        actions.setReplaySoldSlearBudget({ budget: settings.replaySoldSlearBudget, persist: false });
    }

    // The setter rounds every value into its range; fields that were never saved keep their defaults
    const pcFinder: Partial<PcFinderOptions> = {};
    if (settings.pcFinderLines !== undefined) {
        pcFinder.lines = settings.pcFinderLines;
    }
    if (settings.pcFinderUseHold !== undefined) {
        pcFinder.useHold = settings.pcFinderUseHold;
    }
    if (settings.pcFinderUse180 !== undefined) {
        pcFinder.use180 = settings.pcFinderUse180;
    }
    if (settings.pcFinderDropMode !== undefined) {
        pcFinder.dropMode = settings.pcFinderDropMode;
    }
    if (settings.pcFinderSolutionLimit !== undefined) {
        pcFinder.solutionLimit = settings.pcFinderSolutionLimit;
    }
    if (settings.pcFinderFindMinimal !== undefined) {
        pcFinder.findMinimal = settings.pcFinderFindMinimal;
    }
    if (settings.pcFinderTimeLimitSec !== undefined) {
        pcFinder.timeLimitSec = settings.pcFinderTimeLimitSec;
    }
    if (settings.pcFinderCondition !== undefined) {
        pcFinder.condition = settings.pcFinderCondition;
    }
    if (settings.pcFinderTspinLines !== undefined) {
        pcFinder.tspinLines = settings.pcFinderTspinLines as PcFinderOptions['tspinLines'];
    }
    if (settings.pcFinderTspinMini !== undefined) {
        pcFinder.tspinMini = settings.pcFinderTspinMini;
    }
    if (settings.pcFinderConditionTimeLimitSec !== undefined) {
        pcFinder.conditionTimeLimitSec = settings.pcFinderConditionTimeLimitSec;
    }
    if (Object.keys(pcFinder).length > 0) {
        actions.setPcFinderOptions({ ...pcFinder, persist: false });
    }

    const coverFinder: Partial<CoverFinderOptions> = {};
    if (settings.coverFinderUseHold !== undefined) {
        coverFinder.useHold = settings.coverFinderUseHold;
    }
    if (settings.coverFinderUse180 !== undefined) {
        coverFinder.use180 = settings.coverFinderUse180;
    }
    if (settings.coverFinderDropMode !== undefined) {
        coverFinder.dropMode = settings.coverFinderDropMode;
    }
    if (settings.coverFinderMirror !== undefined) {
        coverFinder.mirror = settings.coverFinderMirror;
    }
    if (settings.coverFinderTimeLimitSec !== undefined) {
        coverFinder.timeLimitSec = settings.coverFinderTimeLimitSec;
    }
    if (settings.coverFinderCondition !== undefined) {
        coverFinder.condition = settings.coverFinderCondition;
    }
    if (settings.coverFinderTspinLines !== undefined) {
        coverFinder.tspinLines = settings.coverFinderTspinLines as CoverFinderOptions['tspinLines'];
    }
    if (settings.coverFinderTspinMini !== undefined) {
        coverFinder.tspinMini = settings.coverFinderTspinMini;
    }
    if (Object.keys(coverFinder).length > 0) {
        actions.setCoverFinderOptions({ ...coverFinder, persist: false });
    }

    const tree: Partial<State['tree']> = {};
    if (settings.treeOperationScope !== undefined) {
        tree.operationScope = settings.treeOperationScope;
    }
    if (settings.grayAfterLineClear !== undefined) {
        tree.grayAfterLineClear = settings.grayAfterLineClear;
    }
    if (Object.keys(tree).length > 0) {
        actions.setTreeState(tree);
    }
};
