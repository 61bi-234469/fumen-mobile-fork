import { Piece, Rotation } from '../enums';
import type { PcFinderMinimal } from './minimal';

export type PcFinderRotationSystem = 'srs' | 'srsPlus';

// At most one condition per search. tspin lines 0 accepts any T-spin clear
export type PcFinderCondition =
    | { kind: 'none' }
    | { kind: 'tspin'; lines: 0 | 1 | 2 | 3; mini: boolean }
    | { kind: 'quad' }
    | { kind: 'b2b' };

export const PC_FINDER_NO_CONDITION: PcFinderCondition = { kind: 'none' };

export type PcFinderSpin = 'none' | 'mini' | 'full';

// Same shape as the editor's inputRotation= evidence (comment_metadata.ts), kept here so the worker
// chunk does not pull in the comment helpers. kickIndex is left out for the sixth 180 candidate
export interface PcFinderEvidence {
    direction: 'cw' | 'ccw' | '180';
    kickIndex?: number;
}

// Fixed draws and patterns stay apart: a pattern cannot express an empty draw list, which is still one queue
export type PcFinderQueues =
    | { kind: 'fixed'; draws: Piece[] }
    | { kind: 'pattern'; pattern: string; length: number };

export interface PcFinderRequest {
    runId: number;
    // Bottom `lines` rows, lowest first; bit x is column x
    rows: number[];
    hold: Piece | 0;
    queues: PcFinderQueues;
    condition: PcFinderCondition;
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
    useHold: boolean;
    solutionLimit: number;
    findMinimal?: boolean;
    timeLimitMs: number;
    enumerateTimeLimitMs: number;
    memoLimit: number;
}

export type PcFinderHoldUse = 'none' | 'swap' | 'stock' | 'last';

export interface PcFinderStep {
    piece: Piece;
    rotation: Rotation;
    // Position on the board as it is when the piece is placed
    x: number;
    y: number;
    // Cells in tracked coordinates (row * 10 + column of the starting board)
    cells: number[];
    hold: PcFinderHoldUse;
    cleared: number;
    // The most favourable spin of the placement and the rotation that gives it (FR-SPIN-04)
    spin: PcFinderSpin;
    evidence?: PcFinderEvidence;
}

export interface PcFinderSolution {
    // The set of placements in tracked coordinates; equal ids are the same solution across queues
    id: string;
    pieces: string;
    // Representative queue: initial hold and draws as the search used them
    hold: Piece | 0;
    queue: string;
    steps: PcFinderStep[];
    // Some sequence of this solution empties the board before the last line is cleared
    hasEarlyPc: boolean;
}

// success and fail are running totals; the new* lists hold only what was not sent before
export interface PcFinderDelta {
    total: number;
    success: number;
    fail: number;
    // Queues that can or cannot clear at all; the same as success and fail without a condition
    pcSuccess: number;
    pcFail: number;
    newFailQueues: string[];
    newSolutions: PcFinderSolution[];
    newEarlyPcIds: string[];
}

export type PcFinderEnumeration = 'complete' | 'limit' | 'time' | 'memory';

export type PcFinderErrorResponse = { type: 'error'; runId: number; message: string };

export type PcFinderResponse =
    | ({ type: 'progress'; runId: number; phase: 'rate' | 'enumerate' } & PcFinderDelta)
    | ({ type: 'rateDone'; runId: number } & PcFinderDelta)
    | ({
        type: 'done';
        runId: number;
        enumeration: PcFinderEnumeration;
        queueCounts?: { [solutionId: string]: number };
        // Only with a complete enumeration
        minimal?: PcFinderMinimal;
    } & PcFinderDelta)
    | ({ type: 'stopped'; runId: number; reason: 'time' | 'memory' } & PcFinderDelta)
    | PcFinderErrorResponse;

// A run that only counts the queues that clear (rate.ts): no solutions, no fail list, no progress
export interface PcFinderRateRequest extends Pick<
    PcFinderRequest,
    'runId' | 'rows' | 'hold' | 'queues' | 'condition' | 'rotationSystem' | 'use180' | 'softdrop' | 'useHold'
    | 'timeLimitMs' | 'memoLimit'
> {
    rateOnly: true;
}

export type PcFinderRateResponse =
    | { type: 'rate'; runId: number; total: number; success: number }
    | { type: 'stopped'; runId: number; reason: 'time' | 'memory' }
    | PcFinderErrorResponse;

export const PC_FINDER_MAX_LINES = 10;
export const PC_FINDER_QUEUE_WARNING = 5040;
export const PC_FINDER_QUEUE_LIMIT = 50000;
// The badge rates no more queues than this, nor boards of more pieces, unless there is a single queue. `*p7,*p1` on
// eight pieces already works with a higher limit, but its time and memory are not measured on phones yet
export const PC_FINDER_RATE_QUEUE_LIMIT = 5040;
export const PC_FINDER_RATE_MAX_PIECES = 8;
export const PC_FINDER_ENUMERATE_TIME_LIMIT_MS = 30000;
export const PC_FINDER_MEMO_LIMIT_LARGE = 8000000;
export const PC_FINDER_MEMO_LIMIT_SMALL = 2000000;
// Result-only import adds 1 page per solution; 100 keeps #TREE= (~1.2 KB) well under the 4095-char limit
// even on existing documents while keeping Tree view and autosave responsive on mobile
export const PC_FINDER_IMPORT_LIMIT = 100;

const LETTERS: { [piece: number]: string } = {
    [Piece.I]: 'I', [Piece.L]: 'L', [Piece.O]: 'O', [Piece.Z]: 'Z', [Piece.T]: 'T', [Piece.J]: 'J', [Piece.S]: 'S',
};

export const pcFinderPieceLetter = (piece: Piece): string => LETTERS[piece] || '';

export const pcFinderPieceOf = (letter: string): Piece | undefined => {
    switch (letter.toUpperCase()) {
    case 'I': return Piece.I;
    case 'L': return Piece.L;
    case 'O': return Piece.O;
    case 'Z': return Piece.Z;
    case 'T': return Piece.T;
    case 'J': return Piece.J;
    case 'S': return Piece.S;
    default: return undefined;
    }
};

export const pcFinderQueueText = (draws: Piece[]): string => draws.map(pcFinderPieceLetter).join('');
