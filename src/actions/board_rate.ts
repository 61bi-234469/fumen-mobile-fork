import { action, actions, main } from '../actions';
import { NextState, sequence } from './commons';
import { resources, State } from '../states';
import { BoardRateCondition, withBoardRateCondition } from '../lib/board_rate/conditions';
import { BoardCoverRateKind, boardCoverRateSources } from '../lib/board_rate/cover_source';
import { boardRateSourceOf, resolveBoardRateKeys } from '../lib/board_rate/key';
import { planCoverRate, planPcRate } from '../lib/board_rate/plan';
import { BoardRateScheduler, createBoardRateScheduler } from '../lib/board_rate/scheduler';
import { boardRateInputOf } from '../lib/board_rate/settings';
import { BoardRateEntry, BoardRateKeys, BoardRateKind, BoardRateLine } from '../lib/board_rate/types';
import { defaultCoverUiState } from '../lib/cover_finder/state';
import type { CoverFinderWorkerWrapper } from '../lib/cover_finder/CoverFinderWorkerWrapper';
import type { PcFinderWorkerWrapper } from '../lib/pc_finder/PcFinderWorkerWrapper';
import { resolvePcFinderBoard, resolvePcFinderOriginKind } from '../lib/pc_finder/start';
import { defaultPcFinderUiState } from '../lib/pc_finder/state';
import { PcFinderRateRequest, PcFinderRateResponse } from '../lib/pc_finder/types';

export interface BoardRateActions {
    // Called by the badge on every render, with the keys it shows
    syncBoardRate: (data: { keys: BoardRateKeys }) => action;
    stopBoardRate: () => action;
    applyBoardRate: (data: { line: BoardRateLine; entry: BoardRateEntry }) => action;
    // Opens SOLVE with the settings of a rate on the board and starts the search
    solveBoardRate: (data: BoardRateTarget) => action;
}

export interface BoardRateTarget {
    kind: BoardRateKind;
    condition: BoardRateCondition;
    // The line count of a PC rate; null when it has none, which leaves the one of SOLVE
    lines: number | null;
}

type PcRateWorker = PcFinderWorkerWrapper<PcFinderRateRequest, PcFinderRateResponse>;

// Not the workers of SOLVE: starting one there would end the other. Loaded on first use like those, because the
// wrappers use import.meta, which only the bundler understands
let pcWorker: PcRateWorker | null = null;
const getPcWorker = (): PcRateWorker => {
    if (pcWorker === null) {
        const { PcFinderWorkerWrapper: wrapperClass } = require('../lib/pc_finder/PcFinderWorkerWrapper');
        pcWorker = new wrapperClass() as PcRateWorker;
    }
    return pcWorker;
};
const coverWorkers: { [kind in BoardCoverRateKind]?: CoverFinderWorkerWrapper } = {};
const getCoverWorker = (kind: BoardCoverRateKind): CoverFinderWorkerWrapper => {
    const known = coverWorkers[kind];
    if (known !== undefined) {
        return known;
    }
    const { CoverFinderWorkerWrapper: wrapperClass } = require('../lib/cover_finder/CoverFinderWorkerWrapper');
    const worker = new wrapperClass() as CoverFinderWorkerWrapper;
    coverWorkers[kind] = worker;
    return worker;
};

export const isBoardCommentPending = (state: Readonly<State>): boolean => (
    resources.comment !== undefined && resources.comment.pageIndex === state.fumen.currentIndex
);

// Another calculation needs the processor, or a modal covers the board
const isPaused = (state: Readonly<State>): boolean => (
    state.pcFinder.run.status === 'running'
    || state.coverFinder.run.status === 'running'
    || state.coldClear.isRunning
    || state.coldClear.inputGuide.status === 'thinking'
    || state.replay.analysis.status === 'running'
    || Object.values(state.modal).some(Boolean)
);

// The state of the last render; the scheduler only runs after one
let latest: Readonly<State>;

const latestKeys = (): BoardRateKeys => {
    const { pages, currentIndex } = latest.fumen;
    if (pages[currentIndex] === undefined) {
        return {};
    }
    return resolveBoardRateKeys(
        latest, resolvePcFinderBoard(pages, currentIndex), isBoardCommentPending(latest),
    );
};

const scheduler: BoardRateScheduler = createBoardRateScheduler({
    delay: (callback, ms) => {
        const id = setTimeout(callback, ms);
        return () => clearTimeout(id);
    },
    keys: latestKeys,
    planPc: (part, condition, runId) => planPcRate(boardRateSourceOf(latest), part, condition, runId),
    planCover: (kind, condition, runId) => planCoverRate(boardRateSourceOf(latest), kind, condition, runId),
    pcWorker: getPcWorker,
    coverWorker: getCoverWorker,
    apply: (line, entry) => main.applyBoardRate({ line, entry }),
});

export const boardRateActions: Readonly<BoardRateActions> = {
    // Changes no state: it runs after every render, and a change here would render forever
    syncBoardRate: ({ keys }) => (state): NextState => {
        latest = state;
        scheduler.sync(isPaused(state) ? {} : keys, state.boardRate);
        return undefined;
    },
    stopBoardRate: () => (): NextState => {
        scheduler.stop();
        return undefined;
    },
    applyBoardRate: ({ line, entry }) => (state): NextState => ({
        boardRate: { ...state.boardRate, [line]: entry },
    }),
    // A search already running in the tool is only shown: its settings cannot be changed. When the board or the queue
    // allows no search, SOLVE says why in its settings, which an earlier result may have folded
    solveBoardRate: ({ kind, condition, lines }) => (state): NextState => {
        const { pages, currentIndex } = state.fumen;
        if (pages[currentIndex] === undefined) {
            return undefined;
        }
        const { queueBefore, queueAfter } = resolvePcFinderOriginKind(pages, currentIndex);
        if (kind === 'pc') {
            const { options, input, ui = defaultPcFinderUiState, run } = state.pcFinder;
            if (run.status === 'running') {
                return sequence(state, [actions.openPcFinderModal()]);
            }
            // A leftover queue has no rate either: the user has to see it before a search uses it
            const hasQueue = boardRateInputOf(input, ui, currentIndex, queueAfter) !== null;
            return sequence(state, [
                actions.openPcFinderModal(),
                actions.setPcFinderOptions(withBoardRateCondition(
                    { ...options, lines: lines ?? options.lines }, condition,
                )),
                actions.setPcFinderUi({ setupCollapsed: false }),
                hasQueue ? actions.startPcFinderSearch() : undefined,
            ]);
        }
        const { options, input, ui = defaultCoverUiState, run } = state.coverFinder;
        if (run.status === 'running') {
            return sequence(state, [actions.openCoverFinderModal()]);
        }
        const hasQueue = boardRateInputOf(input, ui, currentIndex, queueBefore) !== null;
        return sequence(state, [
            actions.openCoverFinderModal(),
            actions.setCoverFinderOptions(withBoardRateCondition(options, condition)),
            // Each line of the badge has a source of its own, whatever SOLVE was set to
            actions.setCoverFinderInput({ source: boardCoverRateSources[kind] }),
            actions.setCoverFinderUi({ setupCollapsed: false }),
            hasQueue ? actions.startCoverFinderSearch() : undefined,
        ]);
    },
};
