// Boards, rules and queues for the tests of the tilings and of the rate, which share their cases
import { Piece } from '../../../enums';
import { PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine, PcFinderRules } from '../../engine';
import { expandPcFinderPattern, parsePcFinderPattern, resolvePcFinderLength } from '../../pattern';
import { PcFinderCondition, pcFinderPieceOf } from '../../types';

// Rows are lowest first; bit x is column x, 1 for a filled cell
export const NONE: PcFinderCondition = { kind: 'none' };
export const TSPIN: PcFinderCondition = { kind: 'tspin', lines: 0, mini: true };
export const FULL_TSPIN: PcFinderCondition = { kind: 'tspin', lines: 0, mini: false };
export const TSS: PcFinderCondition = { kind: 'tspin', lines: 1, mini: true };
export const TSD: PcFinderCondition = { kind: 'tspin', lines: 2, mini: false };
export const TST: PcFinderCondition = { kind: 'tspin', lines: 3, mini: false };
export const QUAD: PcFinderCondition = { kind: 'quad' };
export const B2B: PcFinderCondition = { kind: 'b2b' };

export const SRS = { rotationSystem: 'srs' as const, use180: false };
export const PLUS = { rotationSystem: 'srsPlus' as const, use180: true };
export const PLUS_90 = { rotationSystem: 'srsPlus' as const, use180: false };

export const rulesOf = (rules: Partial<PcFinderRules>): PcFinderRules => (
    { ...SRS, softdrop: true, hold: true, condition: NONE, ...rules }
);

export const engineOf = (rules: Partial<PcFinderRules>) => new PcFinderEngine(rulesOf(rules), {
    memoLimit: 2000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT,
});

export const piecesOf = (letters: string): Piece[] => letters.split('').map(letter => pcFinderPieceOf(letter)!);

export const emptyCells = (rows: number[]): number => rows.reduce(
    (sum, row) => sum + Array.from({ length: 10 }, (_, x) => 1 - ((row >> x) & 1)).reduce((a, b) => a + b, 0), 0,
);

export const lengthOf = (rows: number[], hold: number, useHold: boolean): number => resolvePcFinderLength({
    useHold, hasHold: hold !== 0, pieceCount: emptyCells(rows) / 4,
}).length;

export const queuesOf = (pattern: string, rows: number[], hold: number, useHold: boolean): Piece[][] => {
    const elements = parsePcFinderPattern(pattern);
    if (!Array.isArray(elements)) {
        throw new Error('bad pattern');
    }
    return expandPcFinderPattern(elements, lengthOf(rows, hold, useHold));
};

// Six pieces: every queue of `*p7` draws the same set
export const OPEN_LEFT = [960, 960, 960, 960];
export const HARD = { softdrop: false };
export const NO_HOLD = { hold: false };
