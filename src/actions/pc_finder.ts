import { action, main } from '../actions';
import { closePageStripState, NextState } from './commons';
import { State } from '../states';
import { i18n } from '../locales/keys';
import { Piece } from '../lib/enums';
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { showToast } from '../lib/toast';
import {
    buildPcFinderOrigin, buildPcFinderRequest, PcFinderPlan, PcFinderPlanInput, resolvePcFinderNodeId,
    resolvePcFinderPlan,
} from '../lib/pc_finder/plan';
import { clearPcFinderThumbnailPages } from '../lib/pc_finder/solution_pages';
import {
    applyPcFinderResponse, cancelPcFinderRun, normalizePcFinderOptions, PC_FINDER_PAGE_SIZE, PcFinderOptions,
    pcFinderRuntime, PcFinderState, startPcFinderRun,
} from '../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MEMO_LIMIT_LARGE, PC_FINDER_MEMO_LIMIT_SMALL, PcFinderResponse,
} from '../lib/pc_finder/types';
import type { PcFinderWorkerWrapper } from '../lib/pc_finder/PcFinderWorkerWrapper';
import { persistViewSettings } from './view_settings';

export interface PcFinderActions {
    openPcFinderModal: () => action;
    closePcFinderModal: () => action;
    setPcFinderOptions: (data: Partial<PcFinderOptions> & { persist?: boolean }) => action;
    setPcFinderQueueText: (data: { text: string }) => action;
    setPcFinderHoldPiece: (data: { piece: Piece | null }) => action;
    startPcFinderSearch: (data?: { confirmed?: boolean }) => action;
    cancelPcFinderWarning: () => action;
    stopPcFinderSearch: () => action;
    onPcFinderMessage: (data: { response: PcFinderResponse }) => action;
    tickPcFinderClock: () => action;
    togglePcFinderSolution: (data: { id: string }) => action;
    showMorePcFinderSolutions: () => action;
    copyPcFinderFailQueues: () => action;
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

const CLOCK_INTERVAL_MS = 1000;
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
    queueText: state.pcFinder.input.queueText,
    holdPiece: state.pcFinder.input.holdPiece,
    holdTouched: state.pcFinder.input.holdTouched,
});

// Resolved on every render of the modal. Not cached: pages are edited in place, so the same
// array can hold a different document the next time the modal opens.
export const resolveCurrentPcFinderPlan = (state: Readonly<State>): PcFinderPlan => (
    resolvePcFinderPlan(toPcFinderPlanInput(state))
);

const withPcFinder = (state: Readonly<State>, pcFinder: Partial<PcFinderState>): NextState => ({
    pcFinder: { ...state.pcFinder, ...pcFinder },
});

const isRunning = (state: Readonly<State>): boolean => state.pcFinder.run.status === 'running';

export const pcFinderActions: Readonly<PcFinderActions> = {
    openPcFinderModal: () => (state): NextState => ({
        ...closePageStripState(state),
        modal: { ...state.modal, pcFinder: true },
    }),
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
    setPcFinderQueueText: ({ text }) => (state): NextState => {
        if (isRunning(state) || text === state.pcFinder.input.queueText) {
            return undefined;
        }
        return withPcFinder(state, { input: { ...state.pcFinder.input, queueText: text }, warning: null });
    },
    setPcFinderHoldPiece: ({ piece }) => (state): NextState => {
        if (isRunning(state)) {
            return undefined;
        }
        return withPcFinder(state, {
            input: { ...state.pcFinder.input, holdPiece: piece, holdTouched: true },
            warning: null,
        });
    },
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
        const startError = getWorker().start(request, response => main.onPcFinderMessage({ response }));
        if (startError !== null) {
            // The run never started: show it as failed instead of leaving it running with no worker
            stopRuntime();
            return withPcFinder(state, {
                warning: null,
                run: applyPcFinderResponse(run, { runId, message: startError, type: 'error' }, now),
            });
        }
        clock = setInterval(() => main.tickPcFinderClock(), CLOCK_INTERVAL_MS);
        return withPcFinder(state, { run, warning: null });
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
        return withPcFinder(state, { run: { ...run, selectedIds } });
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
};
