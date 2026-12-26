import { buildCoverOrigin, buildCoverRequest, CoverPlanInput, resolveCoverPlan } from '../cover_finder/plan';
import { defaultCoverUiState } from '../cover_finder/state';
import { COVER_HEIGHT, COVER_MAX_PIECES, COVER_WIDTH, CoverRequest } from '../cover_finder/types';
import { isMinoPiece } from '../enums';
import {
    buildPcFinderOrigin, buildPcFinderRequest, PcFinderPlanInput, PcFinderTreeRef, resolvePcFinderPlan,
} from '../pc_finder/plan';
import {
    PcFinderOriginKindResult, resolvePcFinderBoard, resolvePcFinderOriginKind, resolvePcFinderPageQueues,
} from '../pc_finder/start';
import { defaultPcFinderUiState } from '../pc_finder/state';
import {
    PC_FINDER_MEMO_LIMIT_SMALL, PC_FINDER_RATE_MAX_PIECES, PC_FINDER_RATE_QUEUE_LIMIT, PcFinderRateRequest,
} from '../pc_finder/types';
import { solverPlanQueueOf } from '../solver_queue';
import { BoardRateCondition, withBoardRateCondition } from './conditions';
import { BoardCoverRateKind, boardCoverRateSources } from './cover_source';
import { boardRateInputOf, pcRateLinesOf } from './settings';
import { BoardRateResult, BoardRateSource, PcRatePart } from './types';

export const BOARD_RATE_TIME_LIMIT_MS = 10000;

// Either a calculation to run, or an outcome that needs none
export type BoardRatePlan<TRequest> = { request: TRequest } | { result: BoardRateResult };

const NONE: { result: BoardRateResult } = { result: { status: 'none' } };
// The tree node only identifies where a SOLVE result came from
const NO_TREE: PcFinderTreeRef = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

const resultOfError = (error: { code: string } | { code: 'short'; required: number }): { result: BoardRateResult } => (
    'required' in error ? { result: { status: 'need', required: error.required } } : NONE
);

export const planPcRate = (
    source: BoardRateSource, part: PcRatePart, condition: BoardRateCondition, runId: number,
): BoardRatePlan<PcFinderRateRequest> => {
    const { pages, pageIndex, rotationSystem } = source;
    const { options, ui = defaultPcFinderUiState } = source.pcFinder;
    const board = resolvePcFinderBoard(pages, pageIndex);
    const [aim, fewest]: (number | undefined)[] = pcRateLinesOf(board, options.lines);
    const lines = part === 'pc' ? aim : fewest;
    const { queueAfter } = resolvePcFinderPageQueues(pages, pageIndex, board);
    const input = boardRateInputOf(source.pcFinder.input, ui, pageIndex, queueAfter);
    if (lines === undefined || input === null) {
        return NONE;
    }
    const planInput: PcFinderPlanInput = {
        pages, pageIndex, rotationSystem, nodeId: null,
        options: { ...withBoardRateCondition(options, condition), lines }, ...solverPlanQueueOf(input),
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

export const planCoverRate = (
    source: BoardRateSource, kind: BoardCoverRateKind, condition: BoardRateCondition, runId: number,
): BoardRatePlan<CoverRequest> => {
    const { pages, pageIndex, rotationSystem } = source;
    const { options, ui = defaultCoverUiState } = source.coverFinder;
    const page = resolvePcFinderOriginKind(pages, pageIndex);
    // Cover reads the queue as the page shows it
    const input = boardRateInputOf(source.coverFinder.input, ui, pageIndex, page.queueBefore);
    if (input === null || hasTooManyColoredCells(page)) {
        return NONE;
    }
    const planInput: CoverPlanInput = {
        pages, pageIndex, rotationSystem, options: withBoardRateCondition(options, condition), tree: NO_TREE,
        input: { ...input, source: boardCoverRateSources[kind] },
    };
    const plan = resolveCoverPlan(planInput);
    if (plan.error !== null) {
        return resultOfError(plan.error);
    }
    const origin = buildCoverOrigin(plan, planInput);
    const request = origin !== null ? buildCoverRequest(plan, origin, runId, PC_FINDER_MEMO_LIMIT_SMALL) : null;
    if (request === null) {
        return NONE;
    }
    const rateRequest: CoverRequest = { ...request, timeLimitMs: BOARD_RATE_TIME_LIMIT_MS };
    return { request: kind === 'congruent' ? { ...rateRequest, unionOnly: true } : rateRequest };
};
