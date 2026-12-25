import { Page } from '../fumen/types';
import { CoverFinderState } from '../cover_finder/state';
import { PcFinderState } from '../pc_finder/state';
import { BOARD_RATE_CONDITIONS, BoardRateCondition } from './conditions';
import type { BoardCoverRateSource } from './cover_source';

// The success rates under the board info: what SOLVE would find on the current page, without opening it
export type BoardRateKind = 'pc' | 'cover';
export const BOARD_RATE_KINDS: BoardRateKind[] = ['pc', 'cover'];

// What is calculated for them. A perfect clear can have two line counts (see pcRateLinesOf): `pcMin` is the smaller
export type PcRatePart = 'pc' | 'pcMin';
export type BoardRatePart = PcRatePart | 'cover';
// Fewer lines take less time
const BOARD_RATE_PARTS: BoardRatePart[] = ['pcMin', 'pc', 'cover'];

// Each of them is calculated for every condition shown
export type BoardRateLine = `${BoardRatePart}:${BoardRateCondition}`;
export const boardRateLineOf = (part: BoardRatePart, condition: BoardRateCondition): BoardRateLine => (
    `${part}:${condition}`
);

export interface BoardRateTask {
    line: BoardRateLine;
    part: BoardRatePart;
    condition: BoardRateCondition;
}

// In the order of calculation. COVER does not wait for every condition of PC, which can take seconds each
export const BOARD_RATE_TASKS: BoardRateTask[] = BOARD_RATE_CONDITIONS.flatMap(condition => (
    BOARD_RATE_PARTS.map(part => ({ part, condition, line: boardRateLineOf(part, condition) }))
));

// The conditions shown for each kind, none when it is off
export type BoardRateConditions = { [kind in BoardRateKind]: BoardRateCondition[] };

export type BoardRateResult =
    | { status: 'done'; success: number; total: number }
    // The queue is too short: `required` pieces are needed in all
    | { status: 'need'; required: number }
    // Not a board, queue or setting the badge can rate
    | { status: 'none' }
    | { status: 'time' }
    | { status: 'memory' }
    | { status: 'error' };

// A result only stands for the key it was calculated for
export interface BoardRateEntry {
    key: string;
    result: BoardRateResult;
}

export type BoardRateState = { [line in BoardRateLine]?: BoardRateEntry };

export const initialBoardRateState: BoardRateState = {};

// No property: there is nothing to calculate. null: there is, but not yet
export type BoardRateKeys = { [line in BoardRateLine]?: string | null };

// What a rate depends on
export interface BoardRateSource {
    pages: Page[];
    pageIndex: number;
    rotationSystem: 'classic' | 'srs' | 'srsPlus';
    pcFinder: Pick<PcFinderState, 'options' | 'input' | 'ui'>;
    coverFinder: Pick<CoverFinderState, 'options' | 'input' | 'ui'>;
    // Picked for the badge, whatever source SOLVE is set to
    coverSource: BoardCoverRateSource;
}
