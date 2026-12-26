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

// One shape of a Congruent run; no two shapes of a run have the same cells
export interface CoverShapeRequest {
    // Tracked ids, ascending, all in rows 0-22
    cells: number[];
    // Groups it stands for: bit 0 a shape as given, bit 1 the mirror of one (Include)
    groups: number;
}

export type CongruentCount =
    // Every buildable setup was listed
    | { kind: 'exact'; count: number }
    // The listing stopped at its search or memory budget; the `found` setups listed until then are rated
    | { kind: 'partial'; found: number };

export type CongruentOutcome = 'ok' | 'untileable' | 'unbuildable' | 'conditionUnreachable';

export interface CongruentPreparedSetup {
    placements: CoverPlacement[];
    // Index in the request's shapes of the shape it fills
    shape: number;
    // The groups of that shape
    groups: number;
    // The earlier setup this one mirrors (Include)
    mirrorOf: number | null;
    // Shown with the Mirror mark
    mirror: boolean;
}

export interface CongruentPrepared {
    // The best of the shapes' outcomes: `ok` when some shape is
    outcome: CongruentOutcome;
    // Per shape
    shapeOutcomes: CongruentOutcome[];
    count: CongruentCount;
    // Every setup listed, in the order of the prepared arrays
    setups: CongruentPreparedSetup[];
    // States of each shape graph
    shapeStates: number[];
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
    // A Congruent run: the setups come from the shapes, and `setups` and `groups` are empty
    shapes?: CoverShapeRequest[];
    // A Congruent run asked for its union rate alone: no setup is listed or rated, which is most of the work
    unionOnly?: boolean;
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
    // A Congruent run: queues some setup of the shape builds, per shape, and the same without the condition
    shapeSuccess?: number[];
    shapePlainSuccess?: number[];
    newFailQueues: string[];
    newRepresentatives: CoverRepresentative[];
    // A Congruent run that listed no setup: the first queue some group builds with the condition, sent once
    // (`setup` is -1)
    newUnionRepresentative?: CoverRepresentative;
}

// The fewest setups that build every queue some setup builds; `optimal` false when the search ran out
export interface CoverMinimal {
    setups: number[];
    optimal: boolean;
}

export type CoverResponse =
    // conditionReachable: some order of the setup meets the condition, whatever the queue
    | {
        type: 'prepared'; runId: number; states: number[]; buildable: boolean[]; conditionReachable: boolean[];
        congruent?: CongruentPrepared;
    }
    | ({ type: 'progress'; runId: number } & CoverDelta)
    | ({ type: 'done'; runId: number; minimal?: CoverMinimal } & CoverDelta)
    | ({ type: 'stopped'; runId: number; reason: 'time' | 'memory' } & CoverDelta)
    | { type: 'error'; runId: number; message: string };

export const COVER_MAX_PIECES = 12;
// The setups drawn on the pages, or the shapes of a Congruent run
export const COVER_MAX_SETUPS = 100;
// Congruent: memo namespace of the first shape graph's walker; the setups' walkers use 0, 1, 2, ... below it.
// A namespace must stay below 2^24, so there is room for exactly the most shapes a run can have
export const COVER_SHAPE_NAMESPACE = (1 << 24) - COVER_MAX_SETUPS;
// Congruent: shares of the preparation's memory the listed setups, then their graphs may fill; the rest is
// left to the walkers. Every shape gets an equal part of them, plus what the shapes before it left. Past its
// part the listing of a shape stops and the setups listed so far are rated
export const COVER_LISTING_SHARE = 0.5;
export const COVER_SETUP_GRAPH_SHARE = 0.75;
// Congruent: units of memory the preparation may keep (states, edges and memo entries of every graph; a unit
// is about 100 bytes), at most 3/8 of the memo limit
export const COVER_PREPARE_LIMIT = 3000000;
// Congruent: search nodes and graph steps of listing the setups of one shape
export const COVER_ENUMERATION_BUDGET = 20000000;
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
