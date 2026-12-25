import { buildCoverOrigin, buildCoverRequest, CoverPlanInput, resolveCoverPlan } from '../cover_finder/plan';
import { defaultCoverUiState } from '../cover_finder/state';
import { COVER_HEIGHT, COVER_MAX_PIECES, COVER_WIDTH, CoverRequest } from '../cover_finder/types';
import { isMinoPiece } from '../enums';
import {
    buildPcFinderOrigin, buildPcFinderRequest, PcFinderPlanInput, PcFinderTreeRef, resolvePcFinderPlan,
} from '../pc_finder/plan';
import { PcFinderOriginKindResult, PcFinderPageQueue, resolvePcFinderOriginKind } from '../pc_finder/start';
import { defaultPcFinderUiState } from '../pc_finder/state';
import {
    PC_FINDER_MEMO_LIMIT_SMALL, PC_FINDER_RATE_MAX_PIECES, PC_FINDER_RATE_QUEUE_LIMIT, PcFinderRateRequest,
} from '../pc_finder/types';
import {
    activeQueueTextOf, isFixedQueueFormat, queueFormatOf, SolverCommentQueueUi, solverInputOriginOf,
    solverPlanQueueOf, SolverQueueInput, withCommentQueueOnOpen,
} from '../solver_queue';
import { BoardRateResult, BoardRateSource } from './types';

export const BOARD_RATE_TIME_LIMIT_MS = 10000;

// Either a calculation to run, or an outcome that needs none
export type BoardRatePlan<TRequest> = { request: TRequest } | { result: BoardRateResult };

const NONE: { result: BoardRateResult } = { result: { status: 'none' } };
// The tree node only identifies where a SOLVE result came from
const NO_TREE: PcFinderTreeRef = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

const resultOfError = (error: { code: string } | { code: 'short'; required: number }): { result: BoardRateResult } => (
    'required' in error ? { result: { status: 'need', required: error.required } } : NONE
);

// A fixed queue that is not this page's: typed on another page, or loaded from this page's comment, which has no
// queue left. SOLVE shows such a queue in its input, but the badge would show a rate for pieces nobody can see
const isLeftoverQueue = (
    input: SolverQueueInput, ui: SolverCommentQueueUi, pageIndex: number, pageQueue: PcFinderPageQueue | null,
): boolean => {
    if (!isFixedQueueFormat(queueFormatOf(input))) {
        return false;
    }
    const origin = solverInputOriginOf(ui, input);
    if (origin === null) {
        return false;
    }
    const queueIsEmpty = pageQueue === null || (pageQueue.hold === null && pageQueue.draws.length === 0);
    return origin !== pageIndex || (queueIsEmpty && activeQueueTextOf(input).trim() === ui.commentQueueText);
};

// The input SOLVE would show after opening on this page; null when it is a leftover
const inputOnOpen = <I extends SolverQueueInput>(
    input: I, ui: SolverCommentQueueUi, pageIndex: number, pageQueue: PcFinderPageQueue | null,
): I | null => {
    const opened = withCommentQueueOnOpen(input, ui, pageIndex, pageQueue) ?? { input, ui };
    return isLeftoverQueue(opened.input, opened.ui, pageIndex, pageQueue) ? null : opened.input;
};

export const planPcRate = (source: BoardRateSource, runId: number): BoardRatePlan<PcFinderRateRequest> => {
    const { pages, pageIndex, rotationSystem } = source;
    const { options, ui = defaultPcFinderUiState } = source.pcFinder;
    const { queueAfter } = resolvePcFinderOriginKind(pages, pageIndex);
    const input = inputOnOpen(source.pcFinder.input, ui, pageIndex, queueAfter);
    if (input === null) {
        return NONE;
    }
    const planInput: PcFinderPlanInput = {
        pages, pageIndex, rotationSystem, options, nodeId: null, ...solverPlanQueueOf(input),
    };
    const plan = resolvePcFinderPlan(planInput);
    if (plan.error !== null) {
        return resultOfError(plan.error);
    }
    const origin = buildPcFinderOrigin(plan, planInput);
    const request = origin !== null
        ? buildPcFinderRequest(plan, origin, runId, PC_FINDER_MEMO_LIMIT_SMALL) : null;
    if (request === null || plan.total === null) {
        return NONE;
    }
    if (plan.total !== 1
        && (PC_FINDER_RATE_QUEUE_LIMIT < plan.total || PC_FINDER_RATE_MAX_PIECES < plan.start.pieceCount)) {
        return NONE;
    }
    const { solutionLimit, findMinimal, enumerateTimeLimitMs, ...rateRequest } = request;
    return { request: { ...rateRequest, rateOnly: true, timeLimitMs: BOARD_RATE_TIME_LIMIT_MS } };
};

// Finding the minos in the colours can take seconds on a board full of one colour, and it runs on the main thread
// before the piece limit is checked
const hasTooManyColoredCells = ({ kind, commandField }: PcFinderOriginKindResult): boolean => {
    let count = kind === 'placed' ? 4 : 0;
    for (let y = 0; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) {
            if (isMinoPiece(commandField.get(x, y))) {
                count += 1;
            }
        }
    }
    return 4 * COVER_MAX_PIECES < count;
};

export const planCoverRate = (source: BoardRateSource, runId: number): BoardRatePlan<CoverRequest> => {
    const { pages, pageIndex, rotationSystem } = source;
    const { options, ui = defaultCoverUiState } = source.coverFinder;
    const page = resolvePcFinderOriginKind(pages, pageIndex);
    // Cover reads the queue as the page shows it
    const input = inputOnOpen(source.coverFinder.input, ui, pageIndex, page.queueBefore);
    if (input === null || hasTooManyColoredCells(page)) {
        return NONE;
    }
    const planInput: CoverPlanInput = {
        pages, pageIndex, rotationSystem, options, tree: NO_TREE, input: { ...input, source: 'colored' },
    };
    const plan = resolveCoverPlan(planInput);
    if (plan.error !== null) {
        return resultOfError(plan.error);
    }
    const origin = buildCoverOrigin(plan, planInput);
    const request = origin !== null ? buildCoverRequest(plan, origin, runId, PC_FINDER_MEMO_LIMIT_SMALL) : null;
    return request !== null ? { request: { ...request, timeLimitMs: BOARD_RATE_TIME_LIMIT_MS } } : NONE;
};
