import { action, actions, main } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { SolverTool, State } from '../states';
import { i18n } from '../locales/keys';
import { Piece } from '../lib/enums';
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { showToast } from '../lib/toast';
import { startFinderClock } from '../lib/finder_clock';
import { PC_FINDER_IMPORT_LIMIT, PC_FINDER_MEMO_LIMIT_LARGE, PC_FINDER_MEMO_LIMIT_SMALL } from '../lib/pc_finder/types';
import {
    buildCoverOrigin, buildCoverRequest, CoverOriginStatus, CoverPlan, CoverPlanInput,
    resolveCoverOriginStatus, resolveCoverPlan,
} from '../lib/cover_finder/plan';
import { coverFinderPresetId, coverFinderPresetKind, currentCoverFinderPreset } from '../lib/cover_finder/presets';
import {
    applyCoverResponse, cancelCoverRun, COVER_FINDER_ELAPSED_ID, COVER_RESULT_UI, CoverFinderInput, CoverFinderOptions,
    CoverFinderPreset, coverFinderRuntime,
    CoverFinderState, CoverUiState, defaultCoverUiState, normalizeCoverFinderOptions, startCoverRun,
} from '../lib/cover_finder/state';
import { FinderSelectMode } from '../lib/pc_finder/state';
import { clearCoverCongruentCache } from '../lib/cover_finder/targets';
import { clearCoverThumbnailPages } from '../lib/cover_finder/thumbnails';
import { CoverResponse } from '../lib/cover_finder/types';
import type { CoverFinderWorkerWrapper } from '../lib/cover_finder/CoverFinderWorkerWrapper';
import {
    initialSolverQueueInput, isFixedQueueFormat, queueFormatOf, withCommentQueueOnOpen, withSolverInputOrigin,
} from '../lib/solver_queue';
import { resolvePcFinderOriginKind } from '../lib/pc_finder/start';
import { withPresetQueue } from '../lib/solver_presets';
import { localStorageWrapper } from '../memento';
import { addSolverPreset, loadSolverPresets, removeSolverPreset, SolverPresetStore } from './solver_presets';
import { persistViewSettings } from './view_settings';

export interface CoverFinderActions {
    openCoverFinderModal: () => action;
    closeCoverFinderModal: () => action;
    setCoverFinderOptions: (data: Partial<CoverFinderOptions> & { persist?: boolean }) => action;
    setCoverFinderInput: (data: Partial<CoverFinderInput>) => action;
    setCoverFinderQueueText: (data: { text: string }) => action;
    setCoverFinderHoldPiece: (data: { piece: Piece | null }) => action;
    resetCoverFinderHoldPiece: () => action;
    resetCoverFinderInput: () => action;
    // Conditions saved on this device
    saveCoverFinderPreset: () => action;
    applyCoverFinderPreset: (data: { id: string }) => action;
    deleteCoverFinderPreset: (data: { id: string }) => action;
    setCoverFinderUi: (data: Partial<CoverUiState>) => action;
    startCoverFinderSearch: (data?: { confirmed?: boolean }) => action;
    cancelCoverFinderWarning: () => action;
    stopCoverFinderSearch: () => action;
    onCoverFinderMessage: (data: { response: CoverResponse }) => action;
    toggleCoverFinderSetup: (data: { index: number }) => action;
    // Both modes start with nothing picked
    setCoverFinderSelectMode: (data: { mode: FinderSelectMode }) => action;
    clearCoverFinderSelection: () => action;
    selectCoverMinimal: () => action;
    previewCoverFinderSetup: (data: { index: number | null }) => action;
    copyCoverFinderFailQueues: () => action;
    returnToCoverFinderOrigin: () => action;
}

// The wrapper uses import.meta, which only the bundler understands; loading it on first use keeps
// every module that merely imports these actions loadable elsewhere
let worker: CoverFinderWorkerWrapper | null = null;
const getWorker = (): CoverFinderWorkerWrapper => {
    if (worker === null) {
        const { CoverFinderWorkerWrapper: wrapperClass } = require('../lib/cover_finder/CoverFinderWorkerWrapper');
        worker = new wrapperClass() as CoverFinderWorkerWrapper;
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
coverFinderRuntime.stop = stopRuntime;
coverFinderRuntime.clearCaches = () => {
    clearCoverThumbnailPages();
    clearCoverCongruentCache();
};

const resolveMemoLimit = (): number => {
    const memory = typeof navigator !== 'undefined' ? (navigator as any).deviceMemory : undefined;
    return typeof memory === 'number' && memory >= 8 ? PC_FINDER_MEMO_LIMIT_LARGE : PC_FINDER_MEMO_LIMIT_SMALL;
};

export const toCoverPlanInput = (state: Readonly<State>): CoverPlanInput => ({
    pages: state.fumen.pages,
    pageIndex: state.fumen.currentIndex,
    tree: state.tree,
    rotationSystem: state.mode.rotationSystem,
    options: state.coverFinder.options,
    input: state.coverFinder.input,
});

// Resolved once per render of the modal and passed down. Not cached across renders: pages are edited in
// place, so the same array can hold a different document the next time
export const resolveCurrentCoverPlan = (state: Readonly<State>): CoverPlan => resolveCoverPlan(toCoverPlanInput(state));

export const resolveCurrentCoverOriginStatus = (state: Readonly<State>, plan?: CoverPlan): CoverOriginStatus => (
    resolveCoverOriginStatus(
        {
            pages: state.fumen.pages,
            pageIndex: state.fumen.currentIndex,
            tree: state.tree,
            rotationSystem: state.mode.rotationSystem,
        },
        state.coverFinder.run.origin,
        plan,
    )
);

const uiOf = (state: Readonly<State>): CoverUiState => state.coverFinder.ui ?? defaultCoverUiState;

const withCover = (state: Readonly<State>, coverFinder: Partial<CoverFinderState>): NextState => ({
    coverFinder: { ...state.coverFinder, ...coverFinder },
});

const presetStore: SolverPresetStore<CoverFinderOptions> = {
    kind: coverFinderPresetKind,
    load: () => localStorageWrapper.loadCoverFinderPresets(),
    save: presets => localStorageWrapper.saveCoverFinderPresets(presets),
};

const withPresets = (state: Readonly<State>, presets: CoverFinderPreset[] | null): NextState => {
    if (presets === null) {
        return undefined;
    }
    const ui = uiOf(state);
    return withCover(state, { presets, ui: presets.length === 0 ? { ...ui, presetsEditing: false } : ui });
};

const isRunning = (state: Readonly<State>): boolean => state.coverFinder.run.status === 'running';

export const coverFinderActions: Readonly<CoverFinderActions> = {
    openCoverFinderModal: () => (state): NextState => {
        if (state.editorUi !== undefined && state.editorUi.solverTool !== 'cover') {
            persistViewSettings(state, { solverTool: 'cover' });
        }
        let ui = uiOf(state);
        if (ui.presetsEditing) {
            ui = { ...ui, presetsEditing: false };
        }
        const presets = loadSolverPresets(presetStore) ?? state.coverFinder.presets ?? [];
        if (state.coverFinder.run.status === 'idle' && ui.setupCollapsed) {
            ui = { ...ui, setupCollapsed: false };
        }
        // Cover reads the queue as the page shows it, like resolveCoverTargets
        const { pages, currentIndex } = state.fumen;
        const loaded = isRunning(state) || pages[currentIndex] === undefined ? null : withCommentQueueOnOpen(
            state.coverFinder.input, ui, currentIndex, resolvePcFinderOriginKind(pages, currentIndex).queueBefore,
        );
        return {
            ...closePageStripState(state),
            modal: { ...state.modal, coldClearMenu: false, pcFinder: false, coverFinder: true },
            ...(state.editorUi !== undefined
                ? { editorUi: { ...state.editorUi, solverTool: 'cover' as SolverTool } }
                : {}),
            ...withCover(state, loaded !== null ? { ...loaded, presets, warning: null } : { ui, presets }),
        };
    },
    // Closing does not stop a running search; reopening shows its progress or its result
    closeCoverFinderModal: () => (state): NextState => ({
        modal: { ...state.modal, coverFinder: false },
        ...withCover(state, { warning: null }),
    }),
    setCoverFinderOptions: data => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        const { persist, ...changes } = data;
        const options = normalizeCoverFinderOptions({ ...state.coverFinder.options, ...changes });
        if (persist !== false) {
            persistViewSettings(state, { coverFinderOptions: options });
        }
        return withCover(state, { options, warning: null });
    },
    setCoverFinderInput: changes => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        const input = { ...state.coverFinder.input, ...changes };
        const before = state.coverFinder.input;
        const patternChanged = changes.queueText !== undefined && changes.queueText !== before.queueText;
        const quizChanged = changes.quizText !== undefined && changes.quizText !== before.quizText;
        // Each notation's text keeps the page it was typed on, whichever format is shown
        let ui = uiOf(state);
        if (patternChanged) {
            ui = withSolverInputOrigin(ui, { ...input, queueFormat: 'pattern' }, state.fumen.currentIndex);
        }
        if (quizChanged) {
            ui = withSolverInputOrigin(ui, { ...input, queueFormat: 'quiz' }, state.fumen.currentIndex);
        }
        return withCover(state, {
            input,
            warning: null,
            ...(patternChanged || quizChanged ? { ui } : {}),
        });
    },
    // Writes the text of the notation being edited (pattern, or slots / quiz)
    setCoverFinderQueueText: ({ text }) => (state): NextState => {
        const input = state.coverFinder.input;
        return coverFinderActions.setCoverFinderInput(
            isFixedQueueFormat(queueFormatOf(input)) ? { quizText: text } : { queueText: text },
        )(state);
    },
    setCoverFinderHoldPiece: ({ piece }) => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        return withCover(state, {
            input: { ...state.coverFinder.input, holdPiece: piece, holdTouched: true },
            ui: { ...uiOf(state), inputOriginPageIndex: state.fumen.currentIndex },
            warning: null,
        });
    },
    resetCoverFinderHoldPiece: () => (state): NextState => {
        if (isRunning(state) || !state.coverFinder.input.holdTouched) {
            return undefined;
        }
        const input = { ...state.coverFinder.input, holdPiece: null, holdTouched: false };
        return withCover(state, {
            input,
            // The HOLD option belongs to the pattern
            ui: withSolverInputOrigin(uiOf(state), { ...input, queueFormat: 'pattern' }, state.fumen.currentIndex),
            warning: null,
        });
    },
    resetCoverFinderInput: () => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        return withCover(state, {
            input: {
                ...state.coverFinder.input,
                queueText: initialSolverQueueInput.queueText, quizText: '', holdPiece: null, holdTouched: false,
            },
            ui: { ...uiOf(state), inputOriginPageIndex: null, quizInputOriginPageIndex: null },
            warning: null,
        });
    },
    saveCoverFinderPreset: () => (state): NextState => {
        const { options, input } = state.coverFinder;
        const preset = isRunning(state) ? null : currentCoverFinderPreset(options, input);
        return preset === null ? undefined : withPresets(state, addSolverPreset(presetStore, preset));
    },
    applyCoverFinderPreset: ({ id }) => (state): NextState => {
        const preset = (state.coverFinder.presets ?? []).find(item => coverFinderPresetId(item) === id);
        if (isRunning(state) || preset === undefined) {
            return undefined;
        }
        const options = normalizeCoverFinderOptions({ ...state.coverFinder.options, ...preset.options });
        persistViewSettings(state, { coverFinderOptions: options });
        if (preset.queue === undefined) {
            return withCover(state, { options, warning: null });
        }
        return withCover(state, {
            options,
            input: withPresetQueue(state.coverFinder.input, preset.queue),
            // Even the default pattern was chosen for this page: reopening must not load the comment queue over it
            ui: { ...uiOf(state), inputOriginPageIndex: state.fumen.currentIndex },
            warning: null,
        });
    },
    deleteCoverFinderPreset: ({ id }) => (state): NextState => (
        isRunning(state) ? undefined : withPresets(state, removeSolverPreset(presetStore, id))
    ),
    setCoverFinderUi: changes => (state): NextState => withCover(state, { ui: { ...uiOf(state), ...changes } }),
    startCoverFinderSearch: (data = {}) => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        const input = toCoverPlanInput(state);
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input);
        if (origin === null || plan.total === null) {
            return undefined;
        }
        if (plan.warning && data.confirmed !== true) {
            return withCover(state, { warning: plan.total });
        }
        const runId = state.coverFinder.run.runId + 1;
        const request = buildCoverRequest(plan, origin, runId, resolveMemoLimit());
        if (request === null) {
            return undefined;
        }
        stopRuntime();
        clearCoverThumbnailPages();
        const now = Date.now();
        const run = startCoverRun(runId, origin, plan.total, now);
        const nextUi: CoverUiState = {
            ...uiOf(state), ...COVER_RESULT_UI, setupCollapsed: true, failsOpen: false, previewSetup: null,
            stepIndex: -1,
        };
        const startError = getWorker().start(request, response => main.onCoverFinderMessage({ response }));
        if (startError !== null) {
            // The run never started: show it as failed instead of leaving it running with no worker
            stopRuntime();
            return withCover(state, {
                warning: null,
                ui: nextUi,
                run: applyCoverResponse(run, { runId, message: startError, type: 'error' }, now),
            });
        }
        stopClock = startFinderClock(COVER_FINDER_ELAPSED_ID, now, i18n.PcFinder.Progress.Elapsed);
        return withCover(state, { run, warning: null, ui: nextUi });
    },
    cancelCoverFinderWarning: () => (state): NextState => (
        state.coverFinder.warning === null ? undefined : withCover(state, { warning: null })
    ),
    stopCoverFinderSearch: () => (state): NextState => {
        if (!isRunning(state)) {
            return undefined;
        }
        stopRuntime();
        return withCover(state, { run: cancelCoverRun(state.coverFinder.run, Date.now()) });
    },
    onCoverFinderMessage: ({ response }) => (state): NextState => {
        const run = state.coverFinder.run;
        // Messages of an earlier run, or arriving after a stop, must never touch the current result
        if (run.status !== 'running' || response.runId !== run.runId) {
            return undefined;
        }
        const next = applyCoverResponse(run, response, Date.now());
        if (next.status !== 'running') {
            stopRuntime();
            if (!state.modal.coverFinder) {
                showToast(next.status === 'failed'
                    ? i18n.CoverFinder.Toast.Failed() : i18n.CoverFinder.Toast.Finished());
            }
        }
        return withCover(state, { run: next });
    },
    toggleCoverFinderSetup: ({ index }) => (state): NextState => {
        const run = state.coverFinder.run;
        const setup = run.setups[index];
        // A setup no queue built has no sequence to import
        if (setup === undefined || setup.representative === undefined) {
            return undefined;
        }
        let selected: number[];
        if (run.selected.indexOf(index) !== -1) {
            selected = run.selected.filter(value => value !== index);
        } else if (run.selected.length >= PC_FINDER_IMPORT_LIMIT) {
            showToast(i18n.CoverFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT));
            return undefined;
        } else {
            selected = run.selected.concat([index]);
        }
        return withCover(state, { run: { ...run, selected, selectMode: 'individual' } });
    },
    setCoverFinderSelectMode: ({ mode }) => (state): NextState => {
        const run = state.coverFinder.run;
        if (run.selectMode === mode) {
            return undefined;
        }
        return withCover(state, { run: { ...run, selected: [], selectMode: mode } });
    },
    clearCoverFinderSelection: () => (state): NextState => {
        const run = state.coverFinder.run;
        if (run.selected.length === 0) {
            return undefined;
        }
        return withCover(state, { run: { ...run, selected: [] } });
    },
    // The Minimal set of a Congruent run as the import selection; the import limit still applies
    selectCoverMinimal: () => (state): NextState => {
        const run = state.coverFinder.run;
        if (run.minimal === undefined) {
            return undefined;
        }
        const selectable = run.minimal.setups.filter(index => (
            run.setups[index] !== undefined && run.setups[index].representative !== undefined
        ));
        if (selectable.length === 0) {
            return undefined;
        }
        if (selectable.length > PC_FINDER_IMPORT_LIMIT) {
            showToast(i18n.CoverFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT));
            return undefined;
        }
        // The set reaches over every page, so a picked page would hide a part of the selection
        const ui = uiOf(state);
        return withCover(state, {
            run: { ...run, selected: selectable, selectMode: 'individual' },
            ...(typeof ui.shapeFilter === 'number' ? { ui: { ...ui, shapeFilter: null } } : {}),
        });
    },
    previewCoverFinderSetup: ({ index }) => (state): NextState => {
        if (index !== null && state.coverFinder.run.setups[index] === undefined) {
            return undefined;
        }
        return withCover(state, { ui: { ...uiOf(state), previewSetup: index, stepIndex: -1, previewExample: false } });
    },
    copyCoverFinderFailQueues: () => (state): NextState => {
        const fails = state.coverFinder.run.failQueues;
        if (fails.length === 0) {
            return undefined;
        }
        copyTextToClipboard(fails.join('\n')).then((copied) => {
            showToast(copied ? i18n.CoverFinder.Toast.FailsCopied(fails.length) : i18n.CoverFinder.Toast.CopyFailed());
        });
        return undefined;
    },
    returnToCoverFinderOrigin: () => (state): NextState => {
        const status = resolveCurrentCoverOriginStatus(state);
        if (status.kind !== 'moved') {
            return undefined;
        }
        if (status.nodeId !== null && state.tree.enabled) {
            return sequence(state, [actions.selectTreeNode({ nodeId: status.nodeId })]);
        }
        return sequence(state, [actions.openPage({ index: status.pageIndex })]);
    },
};
