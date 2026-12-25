import { Page } from '../fumen/types';
import { CoverFinderState } from '../cover_finder/state';
import { PcFinderState } from '../pc_finder/state';

// The success rates under the board info: what SOLVE would find on the current page, without opening it
export type BoardRateKind = 'pc' | 'cover';
export const BOARD_RATE_KINDS: BoardRateKind[] = ['pc', 'cover'];

// What is calculated for them. A perfect clear can have two line counts (see pcRateLinesOf): `pcMin` is the smaller
export type PcRateLine = 'pc' | 'pcMin';
export type BoardRateLine = PcRateLine | 'cover';
// In the order of calculation: fewer lines take less time
export const BOARD_RATE_LINES: BoardRateLine[] = ['pcMin', 'pc', 'cover'];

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

export type BoardRateState = { [line in BoardRateLine]: BoardRateEntry | null };

export const initialBoardRateState: BoardRateState = { pc: null, pcMin: null, cover: null };

// No property: there is nothing to calculate. null: there is, but not yet
export type BoardRateKeys = { [line in BoardRateLine]?: string | null };

// What a rate depends on
export interface BoardRateSource {
    pages: Page[];
    pageIndex: number;
    rotationSystem: 'classic' | 'srs' | 'srsPlus';
    pcFinder: Pick<PcFinderState, 'options' | 'input' | 'ui'>;
    coverFinder: Pick<CoverFinderState, 'options' | 'input' | 'ui'>;
}
