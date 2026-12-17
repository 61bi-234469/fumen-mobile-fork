import { Piece } from '../enums';
import { PcFinderCondition, PcFinderQueues, PcFinderRotationSystem, PcFinderStep } from '../pc_finder/types';

export const COVER_GROUP_NORMAL = 1;
export const COVER_GROUP_MIRROR = 2;

// One placement of a setup. cells: tracked row * 10 + column, sorted, four of them. Tracked rows 0-22 are the
// origin board's rows; rows filled in above it after a clear are numbered 23, 24, ... in the order they appear
export interface CoverPlacement {
    piece: Piece;
    cells: number[];
}

export interface CoverRequest {
    runId: number;
    // 23 rows, lowest first; bit x is column x
    baseRows: number[];
    setups: { placements: CoverPlacement[] }[];
    // Groups of each setup as bits (bit 0 the setups as given, bit 1 their mirrors); a union rate is kept
    // per group too
    groups: number[];
    hold: Piece | 0;
    queues: PcFinderQueues;
    // The PC finder's conditions, met by the setup's own placements; omitted means none
    condition?: PcFinderCondition;
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
    useHold: boolean;
    timeLimitMs: number;
    memoLimit: number;
}

export interface CoverRepresentative {
    setup: number;
    hold: Piece | 0;
    queue: string;
    steps: PcFinderStep[];
}

// Running totals; the new* lists hold only what was not sent before
export interface CoverDelta {
    total: number;
    // Queues judged against every setup
    processed: number;
    unionSuccess: number;
    unionFail: number;
    setupSuccess: number[];
    // The same counts without the condition; equal to unionSuccess and setupSuccess when there is none
    plainUnionSuccess: number;
    setupPlainSuccess: number[];
    // Queues some setup of the group builds, per group
    groupSuccess: number[];
    newFailQueues: string[];
    newRepresentatives: CoverRepresentative[];
}

export type CoverResponse =
    // conditionReachable: some order of the setup meets the condition, whatever the queue
    | { type: 'prepared'; runId: number; states: number[]; buildable: boolean[]; conditionReachable: boolean[] }
    | ({ type: 'progress'; runId: number } & CoverDelta)
    | ({ type: 'done'; runId: number } & CoverDelta)
    | ({ type: 'stopped'; runId: number; reason: 'time' | 'memory' } & CoverDelta)
    | { type: 'error'; runId: number; message: string };

export const COVER_MAX_PIECES = 12;
export const COVER_MAX_SETUPS = 100;
export const COVER_WIDTH = 10;
export const COVER_HEIGHT = 23;
export const COVER_FULL_ROW = (1 << COVER_WIDTH) - 1;

export const COVER_TIMEOUT = new Error('cover finder: time limit');
export const COVER_MEMORY = new Error('cover finder: memory limit');

// `${piece}:${c0}.${c1}.${c2}.${c3}` with the cells in decimal; equal ids are the same placement
export const coverPlacementId = (placement: CoverPlacement): string => (
    `${placement.piece}:${placement.cells.join('.')}`
);

export const coverSetupId = (placements: CoverPlacement[]): string => (
    placements.map(coverPlacementId).sort().join('|')
);
