import { action, actions, main } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { SolverTool, State } from '../states';
import { i18n } from '../locales/keys';
import { Piece } from '../lib/enums';
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { showToast } from '../lib/toast';
import {
    buildPcFinderOrigin, buildPcFinderRequest, findValidPcFinderLines, PcFinderOriginStatus, PcFinderPlan,
    PcFinderPlanInput, resolvePcFinderNodeId, resolvePcFinderOriginStatus, resolvePcFinderPlan,
} from '../lib/pc_finder/plan';
import { buildPcFinderSignature, resolvePcFinderStart } from '../lib/pc_finder/start';
import { clearPcFinderThumbnailPages } from '../lib/pc_finder/solution_pages';
import {
    applyPcFinderResponse, cancelPcFinderRun, defaultPcFinderUiState, normalizePcFinderOptions, PC_FINDER_PAGE_SIZE,
    PcFinderOptions, pcFinderRuntime, PcFinderState, PcFinderUiState, startPcFinderRun,
} from '../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MEMO_LIMIT_LARGE, PC_FINDER_MEMO_LIMIT_SMALL, PcFinderResponse,
} from '../lib/pc_finder/types';
import type { PcFinderWorkerWrapper } from '../lib/pc_finder/PcFinderWorkerWrapper';
import {
    activeQueueTextOf, initialSolverQueueInput, normalizeSolverQueueFormat, queueFormatOf,
    SolverQueueFormat, solverPlanQueueOf, withActiveQueueText, withSolverInputOrigin,
} from '../lib/solver_queue';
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
    setPcFinderUi: (data: Partial<PcFinderUiState>) => action;
    startPcFinderSearch: (data?: { confirmed?: boolean }) => action;
    cancelPcFinderWarning: () => action;
    stopPcFinderSearch: () => action;
    onPcFinderMessage: (data: { response: PcFinderResponse }) => action;
    tickPcFinderClock: () => action;
    togglePcFinderSolution: (data: { id: string }) => action;
    selectAllPcFinderSolutions: (data: { ids: string[] }) => action;
    clearPcFinderSelection: () => action;
    previewPcFinderSolution: (data: { id: string | null }) => action;
    showMorePcFinderSolutions: () => action;
    copyPcFinderFailQueues: () => action;
    returnToPcFinderOrigin: () => action;
    enableTreeForPcFinder: () => action;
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

// Short enough that the hundredths of the shown elapsed time keep moving
const CLOCK_INTERVAL_MS = 50;
let clock: ReturnType<typeof setInterval> | null = null;

const stopRuntime = (): void => {
    if (worker !== null) {
        worker.terminate();
    }
    if (clock !== null) {
        clearInterval(clock);
        clock = null;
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

const isRunning = (state: Readonly<State>): boolean => state.pcFinder.run.status === 'running';

export const pcFinderActions: Readonly<PcFinderActions> = {
    openPcFinderModal: () => (state): NextState => {
        if (state.editorUi !== undefined && state.editorUi.solverTool !== 'pc') {
            persistViewSettings(state, { solverTool: 'pc' });
        }
        return {
            ...closePageStripState(state),
            modal: { ...state.modal, coldClearMenu: false, pcFinder: true, coverFinder: false },
            ...(state.editorUi !== undefined
                ? { editorUi: { ...state.editorUi, solverTool: 'pc' as SolverTool } }
                : {}),
            ...(state.pcFinder.run.status === 'idle' && uiOf(state).setupCollapsed
                ? withPcFinder(state, { ui: { ...uiOf(state), setupCollapsed: false } })
                : {}),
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
            minimalOnly: false,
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
        clock = setInterval(() => main.tickPcFinderClock(), CLOCK_INTERVAL_MS);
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
    // The elapsed time comes from the page's own clock, so it keeps moving while one queue takes long
    tickPcFinderClock: () => (state): NextState => {
        const run = state.pcFinder.run;
        if (run.status !== 'running') {
            return undefined;
        }
        return withPcFinder(state, { run: { ...run, elapsedMs: Date.now() - run.startedAt } });
    },
    togglePcFinderSolution: ({ id }) => (state): NextState => {
        const run = state.pcFinder.run;
        if (!run.solutions.some(solution => solution.id === id)) {
            return undefined;
        }
        let selectedIds: string[];
        if (run.selectedIds.indexOf(id) !== -1) {
            selectedIds = run.selectedIds.filter(selected => selected !== id);
        } else if (!state.tree.enabled) {
            // Without the tree only one solution can be imported
            selectedIds = [id];
        } else if (run.selectedIds.length >= PC_FINDER_IMPORT_LIMIT) {
            showToast(i18n.PcFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT));
            return undefined;
        } else {
            selectedIds = run.selectedIds.concat([id]);
        }
        return withPcFinder(state, {
            run: { ...run, selectedIds },
        });
    },
    selectAllPcFinderSolutions: ({ ids }) => (state): NextState => {
        if (!state.tree.enabled) {
            return undefined;
        }
        const run = state.pcFinder.run;
        const validSet = new Set(run.solutions.map(solution => solution.id));
        const seen = new Set<string>();
        const validIds: string[] = [];
        for (const id of ids) {
            if (validSet.has(id) && !seen.has(id)) {
                seen.add(id);
                validIds.push(id);
            }
        }
        if (validIds.length === 0) {
            return undefined;
        }
        const capped = validIds.length > PC_FINDER_IMPORT_LIMIT;
        const selectedIds = capped ? validIds.slice(0, PC_FINDER_IMPORT_LIMIT) : validIds;
        if (capped) {
            showToast(i18n.PcFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT));
        }
        const unchanged = selectedIds.length === run.selectedIds.length
            && selectedIds.every((id, index) => run.selectedIds[index] === id);
        if (unchanged) {
            return undefined;
        }
        return withPcFinder(state, { run: { ...run, selectedIds } });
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
    enableTreeForPcFinder: () => (state): NextState => {
        if (state.tree.enabled || isRunning(state)) {
            return undefined;
        }
        const origin = state.pcFinder.run.origin;
        const wasMatchingOrigin = origin !== undefined && resolveCurrentPcFinderOriginStatus(state).kind === 'match';
        return sequence(state, [
            actions.toggleTreeMode(),
            (nextState): NextState => {
                if (!wasMatchingOrigin || origin === undefined || !nextState.tree.enabled) {
                    return undefined;
                }
                const nodeId = resolvePcFinderNodeId(nextState.tree, nextState.fumen.currentIndex);
                const start = resolvePcFinderStart(
                    nextState.fumen.pages, nextState.fumen.currentIndex, origin.options.lines,
                );
                const signature = buildPcFinderSignature(start, {
                    nodeId,
                    rotationSystem: nextState.mode.rotationSystem,
                    includePageQueue: origin.includesPageQueue,
                });
                return {
                    pcFinder: {
                        ...nextState.pcFinder,
                        run: {
                            ...nextState.pcFinder.run,
                            origin: { ...origin, nodeId, signature },
                        },
                    },
                };
            },
        ]);
    },
};
