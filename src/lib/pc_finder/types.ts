import { Piece, Rotation } from '../enums';

export type PcFinderRotationSystem = 'srs' | 'srsPlus';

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
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
    useHold: boolean;
    solutionLimit: number;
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
    newFailQueues: string[];
    newSolutions: PcFinderSolution[];
    newEarlyPcIds: string[];
}

export type PcFinderEnumeration = 'complete' | 'limit' | 'time' | 'memory';

export type PcFinderResponse =
    | ({ type: 'progress'; runId: number; phase: 'rate' | 'enumerate' } & PcFinderDelta)
    | ({ type: 'rateDone'; runId: number } & PcFinderDelta)
    | ({
        type: 'done';
        runId: number;
        enumeration: PcFinderEnumeration;
        queueCounts?: { [solutionId: string]: number };
    } & PcFinderDelta)
    | ({ type: 'stopped'; runId: number; reason: 'time' | 'memory' } & PcFinderDelta)
    | { type: 'error'; runId: number; message: string };

export const PC_FINDER_WIDTH = 10;
export const PC_FINDER_MAX_LINES = 6;
export const PC_FINDER_QUEUE_WARNING = 5040;
export const PC_FINDER_QUEUE_LIMIT = 50000;
export const PC_FINDER_ENUMERATE_TIME_LIMIT_MS = 30000;
export const PC_FINDER_MEMO_LIMIT_LARGE = 8000000;
export const PC_FINDER_MEMO_LIMIT_SMALL = 2000000;
export const PC_FINDER_IMPORT_LIMIT = 20;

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
