// The PC finder's part of the app state and the pure transitions on it.
// Kept free of the worker wrapper so that widely imported action modules can use it.
import { Piece } from '../enums';
import { Field } from '../fumen/field';
import {
    hasManualQueueInput, initialSolverQueueInput, queueFormatOf, SolverQueueInput, SolverQueueSlot,
} from '../solver_queue';
import { PcFinderMinimal } from './minimal';
import { PcFinderOriginKind } from './start';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MAX_LINES, pcFinderPieceLetter, PcFinderResponse, PcFinderRotationSystem,
    PcFinderSolution,
} from './types';

export type PcFinderDropMode = 'soft' | 'hard';
export type PcFinderInputKind = 'page' | 'fixed' | 'pattern';
export type PcFinderConditionKind = 'none' | 'tspin' | 'quad' | 'b2b';
export type PcFinderTspinLines = 0 | 1 | 2 | 3;

export interface PcFinderOptions {
    lines: number;
    useHold: boolean;
    use180: boolean;
    dropMode: PcFinderDropMode;
    solutionLimit: number;
    findMinimal: boolean;
    timeLimitSec: number;
    condition: PcFinderConditionKind;
    // 0 accepts any T-spin clear
    tspinLines: PcFinderTspinLines;
    tspinMini: boolean;
    // A conditional search is much slower, so it has its own limit
    conditionTimeLimitSec: number;
}

export const PC_FINDER_SOLUTION_LIMITS = [100, 500, 2000];
export const PC_FINDER_TIME_LIMITS = [30, 60, 120, 180, 300, 600];
export const PC_FINDER_CONDITIONS: PcFinderConditionKind[] = ['none', 'tspin', 'quad', 'b2b'];
export const PC_FINDER_PAGE_SIZE = 50;
// The element the running clock writes the elapsed time into
export const PC_FINDER_ELAPSED_ID = 'pc-finder-elapsed';

export const defaultPcFinderOptions: PcFinderOptions = {
    lines: 4,
    useHold: true,
    use180: true,
    dropMode: 'soft',
    solutionLimit: 500,
    findMinimal: false,
    timeLimitSec: 60,
    condition: 'none',
    tspinLines: 0,
    tspinMini: true,
    conditionTimeLimitSec: 180,
};

const nearest = (value: number, choices: number[], fallback: number): number => (
    choices.indexOf(value) !== -1 ? value : fallback
);

export const normalizePcFinderOptions = (options: Partial<PcFinderOptions>): PcFinderOptions => {
    const base = defaultPcFinderOptions;
    const lines = typeof options.lines === 'number' && Number.isFinite(options.lines)
        ? Math.min(PC_FINDER_MAX_LINES, Math.max(1, Math.floor(options.lines))) : base.lines;
    return {
        lines,
        useHold: typeof options.useHold === 'boolean' ? options.useHold : base.useHold,
        use180: typeof options.use180 === 'boolean' ? options.use180 : base.use180,
        dropMode: options.dropMode === 'hard' ? 'hard' : 'soft',
        solutionLimit: nearest(options.solutionLimit as number, PC_FINDER_SOLUTION_LIMITS, base.solutionLimit),
        findMinimal: options.findMinimal === true,
        timeLimitSec: nearest(options.timeLimitSec as number, PC_FINDER_TIME_LIMITS, base.timeLimitSec),
        condition: PC_FINDER_CONDITIONS.indexOf(options.condition as PcFinderConditionKind) !== -1
            ? options.condition as PcFinderConditionKind : base.condition,
        tspinLines: nearest(options.tspinLines as number, [0, 1, 2, 3], base.tspinLines) as PcFinderTspinLines,
        tspinMini: typeof options.tspinMini === 'boolean' ? options.tspinMini : base.tspinMini,
        conditionTimeLimitSec: nearest(
            options.conditionTimeLimitSec as number, PC_FINDER_TIME_LIMITS, base.conditionTimeLimitSec,
        ),
    };
};

export interface PcFinderPresetQueue {
    // Pattern text; empty means the page queue
    text: string;
    // Left out: follows the page's hold
    hold?: Piece | null;
}

// Search conditions saved on this device (see presets.ts)
export interface PcFinderPreset {
    // Only the options that have an effect together
    options: Partial<PcFinderOptions>;
    // Left out: the queue stays as it is
    queue?: PcFinderPresetQueue;
}

// The time limit the search runs with under these options
export const pcFinderTimeLimitSec = (options: PcFinderOptions): number => (
    options.condition === 'none' ? options.timeLimitSec : options.conditionTimeLimitSec
);

// What the search started from; the result is only valid for this origin
export interface PcFinderRunOrigin {
    signature: string;
    // Whether the signature covers the page queue (false when the user typed queue and hold)
    includesPageQueue: boolean;
    pageIndex: number;
    nodeId: string | null;
    kind: PcFinderOriginKind;
    removesOriginPiece: boolean;
    inputKind: PcFinderInputKind;
    hold: Piece | null;
    // The queue or pattern as shown to the user
    queueLabel: string;
    options: PcFinderOptions;
    rotationSystem: PcFinderRotationSystem;
    field: Field;
}

export type PcFinderRunStatus = 'idle' | 'running' | 'done' | 'stopped' | 'failed';
// 'all': every listed result is imported (up to the import limit); 'individual': only the ones ticked
export type FinderSelectMode = 'all' | 'individual';

export type PcFinderListStatus = 'pending' | 'running' | 'complete' | 'limit' | 'time' | 'memory' | 'stopped';

export interface PcFinderRun {
    status: PcFinderRunStatus;
    runId: number;
    stopReason?: 'cancel' | 'time' | 'memory';
    phase: 'rate' | 'enumerate';
    // Every queue has its verdict: the rate and the fail list no longer change
    rateFinal: boolean;
    origin?: PcFinderRunOrigin;
    startedAt: number;
    elapsedMs: number;
    total: number;
    success: number;
    fail: number;
    // Without a condition these equal success and fail
    pcSuccess: number;
    pcFail: number;
    failQueues: string[];
    solutions: PcFinderSolution[];
    enumeration: PcFinderListStatus;
    queueCounts?: { [solutionId: string]: number };
    // The fewest solutions that clear every successful queue; only after a complete enumeration
    minimal?: PcFinderMinimal;
    selectMode: FinderSelectMode;
    // Picked in the individual mode, in the order they were picked
    selectedIds: string[];
    shownCount: number;
    errorMessage?: string;
}

export interface PcFinderUiState {
    setupCollapsed: boolean;
    advancedOpen: boolean;
    helpOpen: boolean;
    failsOpen: boolean;
    previewId: string | null;
    // -1 shows the combined solution overview; 0..steps.length - 1 previews that step
    stepIndex: number;
    hideEarlyPc: boolean;
    pieceFilter: Piece[];
    // Lists only the minimal solution set; the other filters are off while it is on
    minimalOnly: boolean;
    openTreeAfterImport: boolean;
    importIncludeSteps: boolean;
    // Off: the results follow each other on one lane; on: each branches from the origin
    importAsBranches: boolean;
    // Whether the import options are unfolded under the result
    importOptionsOpen?: boolean;
    // Page index where the manual pattern / hold was last edited; null when following the current page
    inputOriginPageIndex: number | null;
    // The same for the slots / quiz queue, which keeps its own text
    quizInputOriginPageIndex?: number | null;
    // Slots / quiz queue last loaded from the page comment on opening
    commentQueueText?: string | null;
    // Slot the piece buttons fill in the Slots notation; 'next' when unset
    queueSlotFocus?: SolverQueueSlot;
    // The saved presets are being deleted instead of applied
    presetsEditing?: boolean;
}

export const defaultPcFinderUiState: PcFinderUiState = {
    setupCollapsed: false,
    advancedOpen: false,
    helpOpen: false,
    failsOpen: false,
    previewId: null,
    stepIndex: -1,
    hideEarlyPc: false,
    pieceFilter: [],
    minimalOnly: false,
    openTreeAfterImport: false,
    importIncludeSteps: false,
    importAsBranches: false,
    importOptionsOpen: false,
    inputOriginPageIndex: null,
    quizInputOriginPageIndex: null,
};

export interface PcFinderState {
    options: PcFinderOptions;
    input: SolverQueueInput;
    // Number of queues waiting for the user to confirm a large search
    warning: number | null;
    run: PcFinderRun;
    ui: PcFinderUiState;
    // As stored on this device; read whenever the modal opens
    presets?: PcFinderPreset[];
}

export const idlePcFinderRun = (runId: number): PcFinderRun => ({
    runId,
    status: 'idle',
    phase: 'rate',
    rateFinal: false,
    startedAt: 0,
    elapsedMs: 0,
    total: 0,
    success: 0,
    fail: 0,
    pcSuccess: 0,
    pcFail: 0,
    failQueues: [],
    solutions: [],
    enumeration: 'pending',
    selectMode: 'all',
    selectedIds: [],
    shownCount: PC_FINDER_PAGE_SIZE,
});

export const initialPcFinderState: PcFinderState = {
    options: defaultPcFinderOptions,
    input: initialSolverQueueInput,
    warning: null,
    run: idlePcFinderRun(0),
    ui: defaultPcFinderUiState,
};

export const startPcFinderRun = (
    runId: number, origin: PcFinderRunOrigin, total: number, now: number,
): PcFinderRun => ({
    ...idlePcFinderRun(runId),
    origin,
    total,
    status: 'running',
    startedAt: now,
});

// Highest share of queues first; ties in id order, so a completed list is always in the same order
const sortByCount = (solutions: PcFinderSolution[], counts: { [id: string]: number }): PcFinderSolution[] => (
    solutions.slice().sort((a, b) => (
        (counts[b.id] || 0) - (counts[a.id] || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    ))
);

// Applies one worker message. The caller has already checked that the run is running and the id matches
export const applyPcFinderResponse = (run: PcFinderRun, response: PcFinderResponse, now: number): PcFinderRun => {
    const elapsedMs = now - run.startedAt;
    if (response.type === 'error') {
        return { ...run, elapsedMs, status: 'failed', enumeration: 'stopped', errorMessage: response.message };
    }
    const early = new Set(response.newEarlyPcIds);
    let solutions = run.solutions;
    if (early.size > 0) {
        solutions = solutions.map(solution => (early.has(solution.id) ? { ...solution, hasEarlyPc: true } : solution));
    }
    if (response.newSolutions.length > 0) {
        solutions = solutions.concat(response.newSolutions);
    }
    const next: PcFinderRun = {
        ...run,
        elapsedMs,
        solutions,
        total: response.total,
        success: response.success,
        fail: response.fail,
        pcSuccess: response.pcSuccess,
        pcFail: response.pcFail,
        failQueues: response.newFailQueues.length > 0 ? run.failQueues.concat(response.newFailQueues) : run.failQueues,
    };
    switch (response.type) {
    case 'progress':
        return { ...next, phase: response.phase };
    case 'rateDone':
        return { ...next, phase: 'enumerate', rateFinal: true, enumeration: 'running' };
    case 'stopped':
        return { ...next, status: 'stopped', stopReason: response.reason, enumeration: 'stopped' };
    default: {
        const counts = response.queueCounts;
        const sorted = response.enumeration === 'complete' && counts !== undefined;
        return {
            ...next,
            status: 'done',
            rateFinal: true,
            enumeration: response.enumeration,
            queueCounts: sorted ? counts : undefined,
            minimal: sorted ? response.minimal : undefined,
            solutions: sorted && counts !== undefined ? sortByCount(solutions, counts) : solutions,
        };
    }
    }
};

// The minimal set the list can be cut down to: only for a pattern search that found more than one solution
export const pcFinderMinimalOf = (run: PcFinderRun): PcFinderMinimal | undefined => (
    run.origin !== undefined && run.origin.inputKind === 'pattern' && run.minimal !== undefined
    && run.minimal.ids.length > 0 && run.solutions.length > 1 ? run.minimal : undefined
);

// The solutions the list shows under the filters (the minimal set, or early PC and the pieces used)
export const filterPcFinderSolutions = (run: PcFinderRun, ui: PcFinderUiState): PcFinderSolution[] => {
    const minimal = pcFinderMinimalOf(run);
    if (minimal !== undefined && ui.minimalOnly) {
        const ids = new Set(minimal.ids);
        return run.solutions.filter(solution => ids.has(solution.id));
    }
    const letters = ui.pieceFilter.map(pcFinderPieceLetter);
    return run.solutions.filter(solution => (
        !(ui.hideEarlyPc && solution.hasEarlyPc) && letters.every(letter => solution.pieces.indexOf(letter) !== -1)
    ));
};

// The solutions an import takes, in import order: every listed one up to the limit, or the ones picked
export const pcFinderImportTargets = (run: PcFinderRun, ui: PcFinderUiState): PcFinderSolution[] => {
    if (run.selectMode === 'all') {
        return filterPcFinderSolutions(run, ui).slice(0, PC_FINDER_IMPORT_LIMIT);
    }
    return run.selectedIds
        .map(id => run.solutions.find(solution => solution.id === id))
        .filter((solution): solution is PcFinderSolution => solution !== undefined);
};

// Listed failures that clear without the condition. A queue that does not clear at all fails the condition in
// the same step, while one cut short before its conditional verdict is in neither count
export const pcFinderPlainClearFails = (run: Pick<PcFinderRun, 'fail' | 'pcFail'>): number => run.fail - run.pcFail;

// The user stopped the search. A rate that was already final stays final; only the list is cut short
export const cancelPcFinderRun = (run: PcFinderRun, now: number): PcFinderRun => {
    if (run.status !== 'running') {
        return run;
    }
    return {
        ...run,
        elapsedMs: now - run.startedAt,
        status: run.rateFinal ? 'done' : 'stopped',
        stopReason: 'cancel',
        enumeration: 'stopped',
    };
};

// The side effects of a run (the worker and the clock) live in the action module; it registers how to
// stop them here so that code replacing the whole document can stop a search without importing it
export const pcFinderRuntime: { stop: () => void } = { stop: () => undefined };

// A preset may tie the default pattern to its page. In another document that page has its own comment queue
const releasePresetOrigin = (pcFinder: PcFinderState): PcFinderState => {
    const { input, ui } = pcFinder;
    if (ui === undefined || ui.inputOriginPageIndex === null
        || hasManualQueueInput({ ...input, queueFormat: 'pattern' })) {
        return pcFinder;
    }
    return {
        ...pcFinder,
        ui: {
            ...ui,
            inputOriginPageIndex: null,
            // Behind the pattern, a queue loaded in the old document would pass for one loaded in the new one
            ...(queueFormatOf(input) === 'pattern' ? { quizInputOriginPageIndex: null } : {}),
        },
    };
};

// The document was replaced: a result computed for the old one must not be importable into the new one
export const resetPcFinderForNewDocument = (current: PcFinderState): PcFinderState => {
    pcFinderRuntime.stop();
    const pcFinder = releasePresetOrigin(current);
    if (pcFinder.run.status === 'idle' && pcFinder.warning === null) {
        return pcFinder;
    }
    const baseUi = pcFinder.ui ?? defaultPcFinderUiState;
    // A new run id makes any message still in flight from the stopped worker stale
    return {
        ...pcFinder,
        warning: null,
        run: idlePcFinderRun(pcFinder.run.runId + 1),
        ui: {
            ...baseUi,
            setupCollapsed: false,
            failsOpen: false,
            previewId: null,
            stepIndex: -1,
            hideEarlyPc: false,
            pieceFilter: [],
            minimalOnly: false,
        },
    };
};

// The same as a step of an action sequence. A state without the search part (hand-built ones
// exist in tests of the load path) has nothing to reset.
export const resetPcFinderStateForNewDocument = (
    state: { pcFinder?: PcFinderState },
): { pcFinder: PcFinderState } | undefined => {
    if (state.pcFinder === undefined) {
        return undefined;
    }
    const pcFinder = resetPcFinderForNewDocument(state.pcFinder);
    return pcFinder === state.pcFinder ? undefined : { pcFinder };
};
