// The Cover finder's part of the app state and the pure transitions on it.
// Kept free of the worker wrapper so that widely imported action modules can use it.
import { Piece } from '../enums';
import { Field } from '../fumen/field';
import { PcFinderDropMode, PcFinderInputKind, PC_FINDER_TIME_LIMITS } from '../pc_finder/state';
import { PcFinderRotationSystem } from '../pc_finder/types';
import { CoverMirror, CoverSource, CoverTargetLabel } from './targets';
import { CoverRepresentative, CoverResponse } from './types';

export interface CoverFinderOptions {
    useHold: boolean;
    use180: boolean;
    dropMode: PcFinderDropMode;
    mirror: CoverMirror;
    timeLimitSec: number;
}

export const COVER_MIRRORS: CoverMirror[] = ['off', 'include', 'only'];
export const COVER_SOURCES: CoverSource[] = ['colored', 'pages', 'multiPage', 'tree'];
export const COVER_FAIL_PREVIEW = 200;

export const defaultCoverFinderOptions: CoverFinderOptions = {
    useHold: true,
    use180: true,
    dropMode: 'soft',
    mirror: 'off',
    timeLimitSec: 60,
};

export const normalizeCoverFinderOptions = (options: Partial<CoverFinderOptions>): CoverFinderOptions => {
    const base = defaultCoverFinderOptions;
    return {
        useHold: typeof options.useHold === 'boolean' ? options.useHold : base.useHold,
        use180: typeof options.use180 === 'boolean' ? options.use180 : base.use180,
        dropMode: options.dropMode === 'hard' ? 'hard' : 'soft',
        mirror: COVER_MIRRORS.indexOf(options.mirror as CoverMirror) !== -1
            ? options.mirror as CoverMirror : base.mirror,
        timeLimitSec: PC_FINDER_TIME_LIMITS.indexOf(options.timeLimitSec as number) !== -1
            ? options.timeLimitSec as number : base.timeLimitSec,
    };
};

export interface CoverFinderInput {
    // null: picked from the current page
    source: CoverSource | null;
    // Last page of the page sequence; null for its default end
    pagesEnd: number | null;
    rangeAll: boolean;
    // Page indices of the multi-page range
    rangeStart: number;
    rangeEnd: number;
    // Empty means: use the page queue
    queueText: string;
    holdPiece: Piece | null;
    holdTouched: boolean;
}

export const initialCoverFinderInput: CoverFinderInput = {
    source: null,
    pagesEnd: null,
    rangeAll: true,
    rangeStart: 0,
    rangeEnd: 0,
    queueText: '',
    holdPiece: null,
    holdTouched: false,
};

// The parts of the input that choose the setups; the result is only valid for these
export interface CoverTargetSelection {
    source: CoverSource;
    pagesEnd: number | null;
    rangeAll: boolean;
    rangeStart: number;
    rangeEnd: number;
    mirror: CoverMirror;
}

export interface CoverRunTarget {
    label: CoverTargetLabel;
    preview: Field;
    canDrawDiagram: boolean;
    pieceCount: number;
    // Letters of the pieces, sorted
    pieces: string;
    mirrorOf: number | null;
}

export interface CoverRunOrigin {
    signature: string;
    includesPageQueue: boolean;
    selection: CoverTargetSelection;
    pageIndex: number;
    nodeId: string | null;
    baseField: Field;
    targets: CoverRunTarget[];
    inputKind: PcFinderInputKind;
    hold: Piece | null;
    queueLabel: string;
    options: CoverFinderOptions;
    rotationSystem: PcFinderRotationSystem;
}

export interface CoverRunSetup {
    success: number;
    buildable?: boolean;
    states?: number;
    representative?: CoverRepresentative;
}

export type CoverRunStatus = 'idle' | 'running' | 'done' | 'stopped' | 'failed';

export interface CoverRun {
    status: CoverRunStatus;
    runId: number;
    stopReason?: 'cancel' | 'time' | 'memory';
    origin?: CoverRunOrigin;
    startedAt: number;
    elapsedMs: number;
    total: number;
    processed: number;
    unionSuccess: number;
    unionFail: number;
    groupSuccess: number[];
    setups: CoverRunSetup[];
    failQueues: string[];
    // Setup indices to import, in the order they were picked
    selected: number[];
    errorMessage?: string;
}

export type CoverSort = 'rate' | 'input';

export interface CoverUiState {
    setupCollapsed: boolean;
    helpOpen: boolean;
    failsOpen: boolean;
    previewSetup: number | null;
    // -1 shows the completed setup; 0..steps.length - 1 previews that step
    stepIndex: number;
    sort: CoverSort;
    openTreeAfterImport: boolean;
    importIncludeSteps: boolean;
    importLinearLane: boolean;
    // Page the manual queue / hold was typed on; it is kept when moving to another page
    inputOriginPageIndex: number | null;
}

export const defaultCoverUiState: CoverUiState = {
    setupCollapsed: false,
    helpOpen: false,
    failsOpen: false,
    previewSetup: null,
    stepIndex: -1,
    sort: 'rate',
    openTreeAfterImport: false,
    importIncludeSteps: true,
    importLinearLane: false,
    inputOriginPageIndex: null,
};

export interface CoverFinderState {
    options: CoverFinderOptions;
    input: CoverFinderInput;
    // Number of queues waiting for the user to confirm a large search
    warning: number | null;
    run: CoverRun;
    ui: CoverUiState;
}

export const idleCoverRun = (runId: number): CoverRun => ({
    runId,
    status: 'idle',
    startedAt: 0,
    elapsedMs: 0,
    total: 0,
    processed: 0,
    unionSuccess: 0,
    unionFail: 0,
    groupSuccess: [],
    setups: [],
    failQueues: [],
    selected: [],
});

export const initialCoverFinderState: CoverFinderState = {
    options: defaultCoverFinderOptions,
    input: initialCoverFinderInput,
    warning: null,
    run: idleCoverRun(0),
    ui: defaultCoverUiState,
};

export const startCoverRun = (runId: number, origin: CoverRunOrigin, total: number, now: number): CoverRun => ({
    ...idleCoverRun(runId),
    origin,
    total,
    status: 'running',
    startedAt: now,
    setups: origin.targets.map(() => ({ success: 0 })),
});

// Applies one worker message. The caller has already checked that the run is running and the id matches
export const applyCoverResponse = (run: CoverRun, response: CoverResponse, now: number): CoverRun => {
    const elapsedMs = now - run.startedAt;
    if (response.type === 'error') {
        return { ...run, elapsedMs, status: 'failed', errorMessage: response.message };
    }
    if (response.type === 'prepared') {
        return {
            ...run,
            elapsedMs,
            setups: run.setups.map((setup, index) => ({
                ...setup, buildable: response.buildable[index], states: response.states[index],
            })),
        };
    }
    let setups = run.setups.map((setup, index) => (
        setup.success === response.setupSuccess[index] ? setup : { ...setup, success: response.setupSuccess[index] }
    ));
    if (response.newRepresentatives.length > 0) {
        setups = setups.slice();
        for (const representative of response.newRepresentatives) {
            const setup = setups[representative.setup];
            if (setup !== undefined) setups[representative.setup] = { ...setup, representative };
        }
    }
    const next: CoverRun = {
        ...run,
        elapsedMs,
        setups,
        total: response.total,
        processed: response.processed,
        unionSuccess: response.unionSuccess,
        unionFail: response.unionFail,
        groupSuccess: response.groupSuccess,
        failQueues: response.newFailQueues.length > 0 ? run.failQueues.concat(response.newFailQueues) : run.failQueues,
    };
    switch (response.type) {
    case 'progress': return next;
    case 'stopped': return { ...next, status: 'stopped', stopReason: response.reason };
    default: return { ...next, status: 'done' };
    }
};

export const cancelCoverRun = (run: CoverRun, now: number): CoverRun => {
    if (run.status !== 'running') {
        return run;
    }
    return { ...run, elapsedMs: now - run.startedAt, status: 'stopped', stopReason: 'cancel' };
};

// The order of the result list: highest rate first (ties in input order), or input order
export const sortCoverSetups = (run: CoverRun, sort: CoverSort): number[] => {
    const indices = run.setups.map((_, index) => index);
    if (sort === 'input') return indices;
    return indices.sort((a, b) => run.setups[b].success - run.setups[a].success || a - b);
};

// The side effects of a run (the worker and the clock) live in the action module; it registers how to
// stop them here so that code replacing the whole document can stop a search without importing it
export const coverFinderRuntime: { stop: () => void; clearCaches: () => void } = {
    stop: () => undefined,
    clearCaches: () => undefined,
};

// The document was replaced: a result computed for the old one must not be importable into the new one,
// and the input names pages of the old one
export const resetCoverFinderForNewDocument = (coverFinder: CoverFinderState): CoverFinderState => {
    coverFinderRuntime.stop();
    coverFinderRuntime.clearCaches();
    const unchangedInput = coverFinder.input === initialCoverFinderInput;
    if (coverFinder.run.status === 'idle' && coverFinder.warning === null && unchangedInput) {
        return coverFinder;
    }
    const baseUi = coverFinder.ui ?? defaultCoverUiState;
    // A new run id makes any message still in flight from the stopped worker stale
    return {
        ...coverFinder,
        warning: null,
        input: initialCoverFinderInput,
        run: idleCoverRun(coverFinder.run.runId + 1),
        ui: {
            ...baseUi, setupCollapsed: false, failsOpen: false, previewSetup: null, stepIndex: -1,
            inputOriginPageIndex: null,
        },
    };
};

export const resetCoverFinderStateForNewDocument = (
    state: { coverFinder?: CoverFinderState },
): { coverFinder: CoverFinderState } | undefined => {
    if (state.coverFinder === undefined) {
        return undefined;
    }
    const coverFinder = resetCoverFinderForNewDocument(state.coverFinder);
    return coverFinder === state.coverFinder ? undefined : { coverFinder };
};
