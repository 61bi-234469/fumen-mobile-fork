import { View } from 'hyperapp';
import { div, span } from '@hyperapp/html';
import { Actions } from './actions';
import { State } from './states';
import { Screens } from './lib/enums';
import { i18n } from './locales/keys';
import { px, style } from './lib/types';
import { view as readerView } from './views/reader';
import { view as editorView } from './views/editor/editor';
import { view as listView } from './views/list_view';
import { view as replayView } from './views/replay';
import { MenuModal } from './components/modals/menu';
import { UserSettingsModal } from './components/modals/user_settings';
import { ListViewReplaceModal } from './components/modals/list_view_replace';
import { ListViewMenuModal } from './components/modals/list_view_menu';
import { ImagePreviewModal } from './components/modals/image_preview';
import { ImageImportModal } from './components/modals/image_import';
import { TreeDisableConfirmModal } from './components/modals/tree_disable_confirm';
import { TreeEnableConfirmModal } from './components/modals/tree_enable_confirm';
import { InputWindowModal } from './components/modals/input_window';
import { PcFinderModal } from './components/modals/pc_finder';
import {
    resolveCurrentPcFinderOriginStatus, resolveCurrentPcFinderPlan, resolveCurrentPcFinderValidLines,
} from './actions/pc_finder';
import { pcFinderImportBlock } from './actions/pc_finder_import';
import { CoverFinderModal } from './components/modals/cover_finder';
import { resolveCurrentCoverOriginStatus, resolveCurrentCoverPlan } from './actions/cover_finder';
import { coverImportBlock } from './actions/cover_finder_import';
import { describeInputState, resolveInputShareContext } from './lib/input_snapshot';
import { resolveInputRulesPreset } from './lib/input_stats';
import { ColdClearMenuModal } from './components/modals/cold_clear_menu';
import { getPathToNode } from './lib/fumen/tree_utils';
import {
    coldClearModeError,
    resolveCurrentColdClearMenuQueueState,
    canClearCommentForColdClearQueue,
    resolveColdClearSearchSetupNeeds,
} from './actions/cold_clear';
import { aiEngineRotationMismatch, availableAiEngines, resolveAiEngine } from './lib/ai_engine';
import { SOLVER_DEFAULT_PATTERN } from './lib/solver_queue';
import { getCurrentPageThumbnailPages } from './lib/thumbnail';
import { isReaderBrowsing } from './lib/reader_browse';

export const view: View<State, Actions> = (state, actions) => {
    const pageCount = state.fumen.pages.length;
    const needsSelectedPathCount = state.modal.listViewMenu
        || (state.modal.imagePreview && state.temporary.imagePreview !== null);
    const selectedPathPageCount = (() => {
        if (!needsSelectedPathCount) {
            return pageCount;
        }
        if (state.tree.activeNodeId === null) {
            return pageCount;
        }
        const realTreeNodeIds = new Set(state.tree.nodes.filter(node => node.pageIndex >= 0).map(node => node.id));
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        return getPathToNode(tree, state.tree.activeNodeId)
            .filter(nodeId => realTreeNodeIds.has(nodeId))
            .length;
    })();
    const needsQueueState = state.modal.inputWindow || state.modal.coldClearMenu;
    const currentQueueState = needsQueueState ? resolveCurrentColdClearMenuQueueState(state) : null;
    const canClearComment = needsQueueState ? canClearCommentForColdClearQueue(state) : false;

    const selectView = () => {
        const screens = state.mode.screen;
        switch (screens) {
        case Screens.Reader:
            return readerView(state, actions);
        case Screens.Editor:
            return editorView(state, actions);
        case Screens.ListView:
            return listView(state, actions);
        case Screens.Replay:
            return replayView(state, actions);
        default:
            return div(['Unexpected mode']);
        }
    };

    return div([
        selectView(),

        state.modal.menu ? MenuModal({
            actions,
            version: state.version,
            screen: state.mode.screen,
            isInputMode: state.mode.screen === Screens.Editor
                && state.editorUi.primaryTool === 'piece'
                && state.editorUi.pieceLayout === 'play',
            replayLoaded: state.replay.ir !== undefined,
            maxPage: state.fumen.maxPage,
            pageStripAvailable: 1 < state.fumen.maxPage && !isReaderBrowsing(state),
            treeEnabled: state.tree.enabled,
            treeViewMode: state.tree.viewMode,
        }) : undefined as any,

        state.modal.userSettings ? UserSettingsModal({
            actions,
            ghostVisible: state.temporary.userSettings.ghostVisible,
            deleteSpawnMinoOnPaintDrag: state.temporary.userSettings.deleteSpawnMinoOnPaintDrag,
            paintPaletteMinoDesign: state.temporary.userSettings.paintPaletteMinoDesign,
            keepGrayOnPaintDrag: state.temporary.userSettings.keepGrayOnPaintDrag,
            flagsHidden: state.temporary.userSettings.flagsHidden,
            initialScreen: state.temporary.userSettings.initialScreen,
            openTreeScreenOnTreeData: state.temporary.userSettings.openTreeScreenOnTreeData,
            confirmTreeEnable: state.temporary.userSettings.confirmTreeEnable,
            loop: state.temporary.userSettings.loop,
            shortcutLabelVisible: state.temporary.userSettings.shortcutLabelVisible,
            gradient: state.temporary.userSettings.gradient,
            paletteShortcuts: state.temporary.userSettings.paletteShortcuts,
            editShortcuts: state.temporary.userSettings.editShortcuts,
            pieceShortcuts: state.temporary.userSettings.pieceShortcuts,
            pieceShortcutDasFrames: state.temporary.userSettings.pieceShortcutDasFrames,
            pieceShortcutArrFrames: state.temporary.userSettings.pieceShortcutArrFrames,
            pieceShortcutDasCutFrames: state.temporary.userSettings.pieceShortcutDasCutFrames,
            pieceShortcutSdf: state.temporary.userSettings.pieceShortcutSdf,
            pieceShortcutSoftDropPriority: state.temporary.userSettings.pieceShortcutSoftDropPriority,
            pieceSpawnRotation: state.temporary.userSettings.pieceSpawnRotation,
            rotationSystem: state.temporary.userSettings.rotationSystem,
            pageRotationLimit: state.temporary.userSettings.pageRotationLimit,
            grayAfterLineClear: state.temporary.userSettings.grayAfterLineClear,
            currentTab: state.temporary.userSettingsTab,
        }) : undefined as any,

        state.modal.listViewReplace ? ListViewReplaceModal({
            actions,
        }) : undefined as any,

        state.modal.listViewMenu ? ListViewMenuModal({
            actions,
            pageCount,
            selectedPathPageCount,
            treeEnabled: state.tree.enabled,
            exportScope: state.listView.exportScope,
            importMode: state.listView.importMode,
            menuTab: state.listView.menuTab,
            importText: state.temporary.listViewImportText,
            gifFrameDelayMs: state.mode.gifFrameDelayMs,
            shortenUrls: state.listView.shortenUrls,
            exportShowPageNumbers: state.listView.exportShowPageNumbers,
            exportShowComments: state.listView.exportShowComments,
            imageOptionsOpen: state.listView.exportImageOptionsOpen,
            otherSitesOpen: state.listView.exportOtherSitesOpen,
            replayLoaded: state.replay.ir !== undefined,
        }) : undefined as any,

        state.modal.imagePreview && state.temporary.imagePreview ? ImagePreviewModal({
            actions,
            pageCount,
            selectedPathPageCount,
            preview: state.temporary.imagePreview,
            treeEnabled: state.tree.enabled,
            exportShowPageNumbers: state.listView.exportShowPageNumbers,
            exportShowComments: state.listView.exportShowComments,
            gifFrameDelayMs: state.mode.gifFrameDelayMs,
            optionsOpen: state.listView.imagePreviewOptionsOpen,
        }) : undefined as any,

        state.modal.imageImport && state.temporary.imageImport ? ImageImportModal({
            actions,
            session: state.temporary.imageImport,
            guideLineColor: state.fumen.guideLineColor,
            preferredMode: state.listView.importMode,
        }) : undefined as any,

        state.modal.treeDisableConfirm ? TreeDisableConfirmModal({
            actions,
        }) : undefined as any,

        state.modal.treeEnableConfirm ? TreeEnableConfirmModal({
            actions,
            intent: state.temporary.treeEnableIntent,
        }) : undefined as any,

        state.modal.inputWindow ? (() => {
            // The State tab shows exactly what the share URL carries (same context resolution as the share action).
            const context = resolveInputShareContext(state.fumen.pages, state.fumen.currentIndex, {
                rotationSystem: state.mode.rotationSystem,
                tree: state.tree.enabled && state.tree.rootId !== null
                    ? { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 2 } : undefined,
                seed: 1,
            });
            return InputWindowModal({
                actions,
                currentQueueState,
                canClearComment,
                tab: state.temporary.inputWindowTab,
                description: context === undefined ? undefined : describeInputState(context),
                preset: resolveInputRulesPreset(state.mode.rotationSystem),
                rotationSystem: state.mode.rotationSystem,
                garbageSegments: state.temporary.inputGarbageSegments,
                pieceQueueFocus: state.temporary.pieceQueueFocus,
                queueInputMode: state.editorUi.queueInputMode,
            });
        })() : undefined as any,

        state.modal.pcFinder ? PcFinderModal({
            actions,
            pcFinder: state.pcFinder,
            plan: resolveCurrentPcFinderPlan(state),
            validLines: resolveCurrentPcFinderValidLines(state),
            originStatus: resolveCurrentPcFinderOriginStatus(state),
            pageIndex: state.fumen.currentIndex,
            currentPages: getCurrentPageThumbnailPages(state.fumen.pages, state.fumen.currentIndex),
            rotationSystem: state.mode.rotationSystem,
            treeEnabled: state.tree.enabled,
            importBlock: pcFinderImportBlock(state),
            guideLineColor: state.fumen.guideLineColor,
            displayWidth: state.display.width,
            isEditorScreen: state.mode.screen === Screens.Editor,
            aiRunning: state.coldClear.isRunning,
            coverRunning: state.coverFinder.run.status === 'running',
        }) : state.modal.coverFinder ? (() => {
            // Solved once per render: the origin status and the import check reuse it
            const plan = resolveCurrentCoverPlan(state);
            const originStatus = resolveCurrentCoverOriginStatus(state, plan);
            return CoverFinderModal({
                actions,
                plan,
                originStatus,
                coverFinder: state.coverFinder,
                pageIndex: state.fumen.currentIndex,
                currentPages: getCurrentPageThumbnailPages(state.fumen.pages, state.fumen.currentIndex),
                pageCount: state.fumen.pages.length,
                rotationSystem: state.mode.rotationSystem,
                treeEnabled: state.tree.enabled,
                importBlock: coverImportBlock(state, originStatus.kind === 'match'),
                guideLineColor: state.fumen.guideLineColor,
                displayWidth: state.display.width,
                isEditorScreen: state.mode.screen === Screens.Editor,
                aiRunning: state.coldClear.isRunning,
                pcRunning: state.pcFinder.run.status === 'running',
            });
        })() : state.modal.coldClearMenu ? (() => {
            const setupNeeds = resolveColdClearSearchSetupNeeds(state);
            return ColdClearMenuModal({
                actions,
                currentQueueState,
                setupNeeds,
                mode: state.coldClear.runType,
                displayWidth: state.display.width,
                modeError: state.coldClear.isRunning ? undefined : coldClearModeError(state),
                result: state.coldClear.result,
                resultSetupOpen: state.coldClear.resultSetupOpen === true,
                currentPages: getCurrentPageThumbnailPages(state.fumen.pages, state.fumen.currentIndex),
                pageIndex: state.fumen.currentIndex,
                rotationSystem: state.mode.rotationSystem,
                guideLineColor: state.fumen.guideLineColor,
                queueFormat: state.coldClear.queueFormat ?? 'slots',
                patternText: state.coldClear.patternText ?? SOLVER_DEFAULT_PATTERN,
                engine: resolveAiEngine(state.coldClear.engine),
                engines: availableAiEngines(),
                analyzing: state.replay.analysis.status === 'running',
                soldSlearBudget: state.coldClear.soldSlearBudget,
                rotationSystemMismatch: aiEngineRotationMismatch(
                    resolveAiEngine(state.coldClear.engine), state.mode.rotationSystem,
                ),
                isRunning: state.coldClear.isRunning,
                pcRunning: state.pcFinder.run.status === 'running',
                coverRunning: state.coverFinder.run.status === 'running',
                progress: state.coldClear.progress,
                topBranchCount: state.coldClear.topBranchCount,
                holdAllowed: state.coldClear.holdAllowed,
                speculate: state.coldClear.speculate,
                nextLimit: state.coldClear.nextLimit,
                weightsPreset: state.coldClear.weightsPreset,
                thinkMs: state.coldClear.thinkMs,
            });
        })() : undefined as any,

        state.temporary.reloading ? div({
            key: 'reloading-overlay',
            datatest: 'reloading-overlay',
            role: 'status',
            'aria-live': 'polite',
            style: style({
                position: 'fixed',
                inset: '0',
                zIndex: 10000,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(12),
                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                color: '#ffffff',
                fontSize: px(15),
                fontWeight: 500,
            }),
        }, [
            div({ className: 'preloader-wrapper small active' }, [
                div({ className: 'spinner-layer spinner-blue-only' }, [
                    div({ className: 'circle-clipper left' }, [div({ className: 'circle' })]),
                    div({ className: 'gap-patch' }, [div({ className: 'circle' })]),
                    div({ className: 'circle-clipper right' }, [div({ className: 'circle' })]),
                ]),
            ]),
            span([i18n.Toast.Reloading()]),
        ]) : undefined as any,

        div({ key: 'view-end' }),
    ]);
};
