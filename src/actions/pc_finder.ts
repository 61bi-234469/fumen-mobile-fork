import { action, actions, main } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { SolverTool, State } from '../states';
import { i18n } from '../locales/keys';
import { Piece } from '../lib/enums';
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { showToast } from '../lib/toast';
import { startFinderClock } from '../lib/finder_clock';
import {
    buildPcFinderOrigin, buildPcFinderRequest, findValidPcFinderLines, PcFinderOriginStatus, PcFinderPlan,
    PcFinderPlanInput, resolvePcFinderNodeId, resolvePcFinderOriginStatus, resolvePcFinderPlan,
} from '../lib/pc_finder/plan';
import {
    currentPcFinderPreset, PC_FINDER_PRESET_LIMIT, pcFinderPresetId, restorePcFinderPresets,
} from '../lib/pc_finder/presets';
import { resolvePcFinderOriginKind } from '../lib/pc_finder/start';
import { clearPcFinderThumbnailPages } from '../lib/pc_finder/solution_pages';
import {
    applyPcFinderResponse, cancelPcFinderRun, defaultPcFinderUiState, FinderSelectMode, normalizePcFinderOptions,
    PC_FINDER_ELAPSED_ID, PC_FINDER_PAGE_SIZE,
    PcFinderOptions, PcFinderPreset, pcFinderRuntime, PcFinderState, PcFinderUiState, startPcFinderRun,
} from '../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MEMO_LIMIT_LARGE, PC_FINDER_MEMO_LIMIT_SMALL, PcFinderResponse,
} from '../lib/pc_finder/types';
import type { PcFinderWorkerWrapper } from '../lib/pc_finder/PcFinderWorkerWrapper';
import {
    activeQueueTextOf, initialSolverQueueInput, normalizeSolverQueueFormat, queueFormatOf,
    SolverQueueFormat, solverPlanQueueOf, withActiveQueueText, withCommentQueueOnOpen, withSolverInputOrigin,
} from '../lib/solver_queue';
import { localStorageWrapper } from '../memento';
import { persistViewSettings } from './view_settings';

export interface PcFinderActions {
    openPcFinderModal: () => action;
    closePcFinderModal: () => action;
    setPcFinderOptions: (data: Partial<PcFinderOptions> & { persist?: boolean }) => action;
    setPcFinderQueueText: (data: { text: string }) => action;
    setPcFinderQueueFormat: (data: { format: SolverQueueFormat }) => action;
    setPcFinderHoldPiece: (data: { piece: Piece | null }) => action;
    resetPcFinderHoldPiece: () => action;
    resetPcFinderInput: () => action;
    // Conditions saved on this device
    savePcFinderPreset: () => action;
    applyPcFinderPreset: (data: { id: string }) => action;
    deletePcFinderPreset: (data: { id: string }) => action;
    setPcFinderUi: (data: Partial<PcFinderUiState>) => action;
    startPcFinderSearch: (data?: { confirmed?: boolean }) => action;
    cancelPcFinderWarning: () => action;
    stopPcFinderSearch: () => action;
    onPcFinderMessage: (data: { response: PcFinderResponse }) => action;
    togglePcFinderSolution: (data: { id: string }) => action;
    // Both modes start with nothing picked
    setPcFinderSelectMode: (data: { mode: FinderSelectMode }) => action;
    clearPcFinderSelection: () => action;
    previewPcFinderSolution: (data: { id: string | null }) => action;
    showMorePcFinderSolutions: () => action;
    copyPcFinderFailQueues: () => action;
    returnToPcFinderOrigin: () => action;
}

// The wrapper uses import.meta, which only the bundler understands; loading it on first use keeps
// every module that merely imports these actions loadable elsewhere
let worker: PcFinderWorkerWrapper | null = null;
const getWorker = (): PcFinderWorkerWrapper => {
    if (worker === null) {
        const { PcFinderWorkerWrapper: wrapperClass } = require('../lib/pc_finder/PcFinderWorkerWrapper');
        worker = new wrapperClass() as PcFinderWorkerWrapper;
    }
    return worker;
};

// The elapsed time comes from the page's own clock, so it keeps moving while one queue takes long
let stopClock: (() => void) | null = null;

const stopRuntime = (): void => {
    if (worker !== null) {
        worker.terminate();
    }
    if (stopClock !== null) {
        stopClock();
        stopClock = null;
    }
};
pcFinderRuntime.stop = stopRuntime;

const resolveMemoLimit = (): number => {
    const memory = typeof navigator !== 'undefined' ? (navigator as any).deviceMemory : undefined;
    return typeof memory === 'number' && memory >= 8 ? PC_FINDER_MEMO_LIMIT_LARGE : PC_FINDER_MEMO_LIMIT_SMALL;
};

export const toPcFinderPlanInput = (state: Readonly<State>): PcFinderPlanInput => ({
    pages: state.fumen.pages,
    pageIndex: state.fumen.currentIndex,
    nodeId: resolvePcFinderNodeId(state.tree, state.fumen.currentIndex),
    rotationSystem: state.mode.rotationSystem,
    options: state.pcFinder.options,
    ...solverPlanQueueOf(state.pcFinder.input),
});

// Resolved on every render of the modal. Not cached: pages are edited in place, so the same
// array can hold a different document the next time the modal opens.
export const resolveCurrentPcFinderPlan = (state: Readonly<State>): PcFinderPlan => (
    resolvePcFinderPlan(toPcFinderPlanInput(state))
);

export const resolveCurrentPcFinderValidLines = (state: Readonly<State>): number[] => (
    findValidPcFinderLines(state.fumen.pages, state.fumen.currentIndex)
);

export const resolveCurrentPcFinderOriginStatus = (state: Readonly<State>): PcFinderOriginStatus => (
    resolvePcFinderOriginStatus(
        {
            pages: state.fumen.pages,
            pageIndex: state.fumen.currentIndex,
            tree: state.tree,
            rotationSystem: state.mode.rotationSystem,
        },
        state.pcFinder.run.origin,
    )
);

const uiOf = (state: Readonly<State>): PcFinderUiState => state.pcFinder.ui ?? defaultPcFinderUiState;

const withPcFinder = (state: Readonly<State>, pcFinder: Partial<PcFinderState>): NextState => ({
    pcFinder: { ...state.pcFinder, ...pcFinder },
});

// Null when the storage cannot be read
const loadPresets = (): PcFinderPreset[] | null => {
    const stored = localStorageWrapper.loadPcFinderPresets();
    return stored === null ? null : restorePcFinderPresets(stored);
};

// Another tab may have changed the list, so a change always starts from the stored one. The state follows only
// what could be stored: a preset that is shown is also there next time
const changePresets = (
    state: Readonly<State>, change: (presets: PcFinderPreset[]) => PcFinderPreset[],
): NextState => {
    const stored = loadPresets();
    const presets = stored !== null ? change(stored) : null;
    if (stored === null || presets === null
        || (presets !== stored && !localStorageWrapper.savePcFinderPresets(presets))) {
        showToast(i18n.PcFinder.Preset.SaveFailed());
        return undefined;
    }
    const ui = uiOf(state);
    return withPcFinder(state, { presets, ui: presets.length === 0 ? { ...ui, presetsEditing: false } : ui });
};

const isRunning = (state: Readonly<State>): boolean => state.pcFinder.run.status === 'running';

export const pcFinderActions: Readonly<PcFinderActions> = {
    openPcFinderModal: () => (state): NextState => {
        if (state.editorUi !== undefined && state.editorUi.solverTool !== 'pc') {
            persistViewSettings(state, { solverTool: 'pc' });
        }
        let ui = uiOf(state);
        if (ui.presetsEditing) {
            ui = { ...ui, presetsEditing: false };
        }
        const presets = loadPresets() ?? state.pcFinder.presets ?? [];
        if (state.pcFinder.run.status === 'idle' && ui.setupCollapsed) {
            ui = { ...ui, setupCollapsed: false };
        }
        const { pages, currentIndex } = state.fumen;
        const loaded = isRunning(state) || pages[currentIndex] === undefined ? null : withCommentQueueOnOpen(
            state.pcFinder.input, ui, currentIndex, resolvePcFinderOriginKind(pages, currentIndex).queueAfter,
        );
        return {
            ...closePageStripState(state),
            modal: { ...state.modal, coldClearMenu: false, pcFinder: true, coverFinder: false },
            ...(state.editorUi !== undefined
                ? { editorUi: { ...state.editorUi, solverTool: 'pc' as SolverTool } }
                : {}),
            ...withPcFinder(state, loaded !== null ? { ...loaded, presets, warning: null } : { ui, presets }),
        };
    },
    // Closing does not stop a running search; reopening shows its progress or its result
    closePcFinderModal: () => (state): NextState => ({
        modal: { ...state.modal, pcFinder: false },
        ...withPcFinder(state, { warning: null }),
    }),
    setPcFinderOptions: data => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        const { persist, ...changes } = data;
        const options = normalizePcFinderOptions({ ...state.pcFinder.options, ...changes });
        if (persist !== false) {
            persistViewSettings(state, { pcFinderOptions: options });
        }
        return withPcFinder(state, { options, warning: null });
    },
    // Writes the text of the notation being edited (pattern, or slots / quiz)
    setPcFinderQueueText: ({ text }) => (state): NextState => {
        if (isRunning(state) || text === activeQueueTextOf(state.pcFinder.input)) {
            return undefined;
        }
        const input = withActiveQueueText(state.pcFinder.input, text);
        return withPcFinder(state, {
            input,
            ui: withSolverInputOrigin(uiOf(state), input, state.fumen.currentIndex),
            warning: null,
        });
    },
    setPcFinderQueueFormat: ({ format }) => (state): NextState => {
        const queueFormat = normalizeSolverQueueFormat(format, 'pattern');
        if (isRunning(state) || queueFormat === queueFormatOf(state.pcFinder.input)) {
            return undefined;
        }
        return withPcFinder(state, { input: { ...state.pcFinder.input, queueFormat }, warning: null });
    },
    setPcFinderHoldPiece: ({ piece }) => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        return withPcFinder(state, {
            input: { ...state.pcFinder.input, holdPiece: piece, holdTouched: true },
            ui: { ...uiOf(state), inputOriginPageIndex: state.fumen.currentIndex },
            warning: null,
        });
    },
    resetPcFinderHoldPiece: () => (state): NextState => {
        if (isRunning(state) || !state.pcFinder.input.holdTouched) {
            return undefined;
        }
        const input = { ...state.pcFinder.input, holdPiece: null, holdTouched: false };
        return withPcFinder(state, {
            input,
            // The HOLD option belongs to the pattern
            ui: withSolverInputOrigin(uiOf(state), { ...input, queueFormat: 'pattern' }, state.fumen.currentIndex),
            warning: null,
        });
    },
    resetPcFinderInput: () => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        return withPcFinder(state, {
            input: { ...initialSolverQueueInput, queueFormat: queueFormatOf(state.pcFinder.input) },
            ui: { ...uiOf(state), inputOriginPageIndex: null, quizInputOriginPageIndex: null },
            warning: null,
        });
    },
    savePcFinderPreset: () => (state): NextState => {
        const preset = isRunning(state) ? null : currentPcFinderPreset(state.pcFinder.options, state.pcFinder.input);
        if (preset === null) {
            return undefined;
        }
        const id = pcFinderPresetId(preset);
        return changePresets(state, (presets) => {
            if (presets.some(item => pcFinderPresetId(item) === id)) {
                return presets;
            }
            if (presets.length >= PC_FINDER_PRESET_LIMIT) {
                showToast(i18n.PcFinder.Preset.Full(PC_FINDER_PRESET_LIMIT));
                return presets;
            }
            return presets.concat([preset]);
        });
    },
    applyPcFinderPreset: ({ id }) => (state): NextState => {
        const preset = (state.pcFinder.presets ?? []).find(item => pcFinderPresetId(item) === id);
        if (isRunning(state) || preset === undefined) {
            return undefined;
        }
        const options = normalizePcFinderOptions({ ...state.pcFinder.options, ...preset.options });
        persistViewSettings(state, { pcFinderOptions: options });
        const { queue } = preset;
        if (queue === undefined) {
            return withPcFinder(state, { options, warning: null });
        }
        return withPcFinder(state, {
            options,
            input: {
                ...state.pcFinder.input,
                queueFormat: 'pattern',
                queueText: queue.text,
                holdPiece: queue.hold ?? null,
                holdTouched: queue.hold !== undefined,
            },
            // Even the default pattern was chosen for this page: reopening must not load the comment queue over it
            ui: { ...uiOf(state), inputOriginPageIndex: state.fumen.currentIndex },
            warning: null,
        });
    },
    deletePcFinderPreset: ({ id }) => (state): NextState => (
        isRunning(state) ? undefined : changePresets(state, (presets) => {
            const rest = presets.filter(item => pcFinderPresetId(item) !== id);
            return rest.length === presets.length ? presets : rest;
        })
    ),
    setPcFinderUi: changes => (state): NextState => (
        withPcFinder(state, { ui: { ...uiOf(state), ...changes } })
    ),
    startPcFinderSearch: (data = {}) => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        const input = toPcFinderPlanInput(state);
        const plan = resolvePcFinderPlan(input);
        const origin = buildPcFinderOrigin(plan, input);
        if (origin === null || plan.total === null) {
            return undefined;
        }
        if (plan.warning && data.confirmed !== true) {
            return withPcFinder(state, { warning: plan.total });
        }
        const runId = state.pcFinder.run.runId + 1;
        const request = buildPcFinderRequest(plan, origin, runId, resolveMemoLimit());
        if (request === null) {
            return undefined;
        }
        stopRuntime();
        clearPcFinderThumbnailPages();
        const now = Date.now();
        const run = startPcFinderRun(runId, origin, plan.total, now);
        const nextUi: PcFinderUiState = {
            ...uiOf(state),
            setupCollapsed: true,
            failsOpen: false,
            previewId: null,
            stepIndex: -1,
            hideEarlyPc: false,
            pieceFilter: [],
            // A search for the minimal set opens on it once the set is known
            minimalOnly: request.findMinimal === true,
        };
        const startError = getWorker().start(request, response => main.onPcFinderMessage({ response }));
        if (startError !== null) {
            // The run never started: show it as failed instead of leaving it running with no worker
            stopRuntime();
            return withPcFinder(state, {
                warning: null,
                ui: nextUi,
                run: applyPcFinderResponse(run, { runId, message: startError, type: 'error' }, now),
            });
        }
        stopClock = startFinderClock(PC_FINDER_ELAPSED_ID, now, i18n.PcFinder.Progress.Elapsed);
        return withPcFinder(state, { run, warning: null, ui: nextUi });
    },
    cancelPcFinderWarning: () => (state): NextState => (
        state.pcFinder.warning === null ? undefined : withPcFinder(state, { warning: null })
    ),
    stopPcFinderSearch: () => (state): NextState => {
        if (!isRunning(state)) {
            return undefined;
        }
        stopRuntime();
        return withPcFinder(state, { run: cancelPcFinderRun(state.pcFinder.run, Date.now()) });
    },
    onPcFinderMessage: ({ response }) => (state): NextState => {
        const run = state.pcFinder.run;
        // Messages of an earlier run, or arriving after a stop, must never touch the current result
        if (run.status !== 'running' || response.runId !== run.runId) {
            return undefined;
        }
        const next = applyPcFinderResponse(run, response, Date.now());
        if (next.status !== 'running') {
            stopRuntime();
            if (!state.modal.pcFinder) {
                showToast(next.status === 'failed' ? i18n.PcFinder.Toast.Failed() : i18n.PcFinder.Toast.Finished());
            }
        }
        return withPcFinder(state, { run: next });
    },
    togglePcFinderSolution: ({ id }) => (state): NextState => {
        const run = state.pcFinder.run;
        if (!run.solutions.some(solution => solution.id === id)) {
            return undefined;
        }
        let selectedIds: string[];
        if (run.selectedIds.indexOf(id) !== -1) {
            selectedIds = run.selectedIds.filter(selected => selected !== id);
        } else if (run.selectedIds.length >= PC_FINDER_IMPORT_LIMIT) {
            showToast(i18n.PcFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT));
            return undefined;
        } else {
            selectedIds = run.selectedIds.concat([id]);
        }
        return withPcFinder(state, {
            run: { ...run, selectedIds, selectMode: 'individual' },
        });
    },
    setPcFinderSelectMode: ({ mode }) => (state): NextState => {
        const run = state.pcFinder.run;
        if (run.selectMode === mode) {
            return undefined;
        }
        return withPcFinder(state, { run: { ...run, selectedIds: [], selectMode: mode } });
    },
    clearPcFinderSelection: () => (state): NextState => {
        const run = state.pcFinder.run;
        if (run.selectedIds.length === 0) {
            return undefined;
        }
        return withPcFinder(state, { run: { ...run, selectedIds: [] } });
    },
    previewPcFinderSolution: ({ id }) => (state): NextState => {
        if (id !== null && !state.pcFinder.run.solutions.some(solution => solution.id === id)) {
            return undefined;
        }
        return withPcFinder(state, { ui: { ...uiOf(state), previewId: id, stepIndex: -1 } });
    },
    showMorePcFinderSolutions: () => (state): NextState => {
        const run = state.pcFinder.run;
        return withPcFinder(state, { run: { ...run, shownCount: run.shownCount + PC_FINDER_PAGE_SIZE } });
    },
    copyPcFinderFailQueues: () => (state): NextState => {
        const fails = state.pcFinder.run.failQueues;
        if (fails.length === 0) {
            return undefined;
        }
        copyTextToClipboard(fails.join('\n')).then((copied) => {
            showToast(copied ? i18n.PcFinder.Toast.FailsCopied(fails.length) : i18n.PcFinder.Toast.CopyFailed());
        });
        return undefined;
    },
    returnToPcFinderOrigin: () => (state): NextState => {
        const originStatus = resolveCurrentPcFinderOriginStatus(state);
        if (originStatus.kind !== 'moved') {
            return undefined;
        }
        if (originStatus.nodeId !== null && state.tree.enabled) {
            return sequence(state, [actions.selectTreeNode({ nodeId: originStatus.nodeId })]);
        }
        return sequence(state, [actions.openPage({ index: originStatus.pageIndex })]);
    },
};
