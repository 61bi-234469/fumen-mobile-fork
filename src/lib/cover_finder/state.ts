// The Cover finder's part of the app state and the pure transitions on it.
// Kept free of the worker wrapper so that widely imported action modules can use it.
import { Piece } from '../enums';
import { Field } from '../fumen/field';
import {
    FinderSelectMode, PC_FINDER_CONDITIONS, PC_FINDER_TIME_LIMITS, PcFinderConditionKind, PcFinderDropMode,
    PcFinderInputKind, PcFinderTspinLines,
} from '../pc_finder/state';
import { PC_FINDER_IMPORT_LIMIT, pcFinderPieceLetter, PcFinderRotationSystem } from '../pc_finder/types';
import type { SolverPreset } from '../solver_presets';
import { SOLVER_DEFAULT_PATTERN, SolverQueueInput, SolverQueueSlot } from '../solver_queue';
import { CoverMirror, CoverSource, CoverTargetLabel, isCongruentSource, isMultiPageSource } from './targets';
import {
    CongruentCount, CongruentOutcome, CoverDelta, CoverMinimal, CoverRepresentative, CoverResponse,
} from './types';

export interface CoverFinderOptions {
    useHold: boolean;
    use180: boolean;
    dropMode: PcFinderDropMode;
    mirror: CoverMirror;
    timeLimitSec: number;
    // The PC finder's condition, met by the setup's own placements
    condition: PcFinderConditionKind;
    // 0 accepts any T-spin clear
    tspinLines: PcFinderTspinLines;
    tspinMini: boolean;
}

export const COVER_MIRRORS: CoverMirror[] = ['off', 'include'];
// The sources the modal offers: the current page or a range of pages, as drawn or by the shape alone
export const COVER_SOURCES: CoverSource[] = ['colored', 'multiPage', 'congruent', 'congruentMultiPage'];
export const COVER_FAIL_PREVIEW = 200;

export const defaultCoverFinderOptions: CoverFinderOptions = {
    useHold: true,
    use180: true,
    dropMode: 'soft',
    mirror: 'off',
    timeLimitSec: 60,
    condition: 'none',
    tspinLines: 0,
    tspinMini: true,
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
        condition: PC_FINDER_CONDITIONS.indexOf(options.condition as PcFinderConditionKind) !== -1
            ? options.condition as PcFinderConditionKind : base.condition,
        tspinLines: [0, 1, 2, 3].indexOf(options.tspinLines as number) !== -1
            ? options.tspinLines as PcFinderTspinLines : base.tspinLines,
        tspinMini: typeof options.tspinMini === 'boolean' ? options.tspinMini : base.tspinMini,
    };
};

// Search conditions saved on this device (see presets.ts)
export type CoverFinderPreset = SolverPreset<CoverFinderOptions>;

export interface CoverFinderInput extends SolverQueueInput {
    // null: the current page ('colored')
    source: CoverSource | null;
    // Last page of the page sequence; null for its default end
    pagesEnd: number | null;
    rangeAll: boolean;
    // Page indices of the multi-page range
    rangeStart: number;
    rangeEnd: number;
}

export const initialCoverFinderInput: CoverFinderInput = {
    source: null,
    pagesEnd: null,
    rangeAll: true,
    rangeStart: 0,
    rangeEnd: 0,
    queueText: SOLVER_DEFAULT_PATTERN,
    quizText: '',
    queueFormat: 'pattern',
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

// One shape of a Congruent run: a page, or its mirror
export interface CoverRunShapeTarget {
    page: number;
    mirror: boolean;
    pieceCount: number;
    preview: Field;
}

export interface CoverRunOrigin {
    signature: string;
    includesPageQueue: boolean;
    selection: CoverTargetSelection;
    pageIndex: number;
    nodeId: string | null;
    baseField: Field;
    targets: CoverRunTarget[];
    // Congruent sources only
    shapes: CoverRunShapeTarget[];
    inputKind: PcFinderInputKind;
    hold: Piece | null;
    queueLabel: string;
    options: CoverFinderOptions;
    rotationSystem: PcFinderRotationSystem;
}

export interface CoverRunSetup {
    success: number;
    // Queues that build the setup without the condition; equal to success when there is none
    plainSuccess: number;
    buildable?: boolean;
    // Some order of the setup meets the condition, whatever the queue
    conditionReachable?: boolean;
    states?: number;
    representative?: CoverRepresentative;
    // Congruent: index of the shape it fills
    shape?: number;
}

// What a Congruent run found for one of the origin's shapes: queues that build it in some way
export interface CoverRunShape {
    success: number;
    // The same without the condition
    plainSuccess: number;
    // Once the worker has prepared it
    outcome?: CongruentOutcome;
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
    // Queues some setup builds without the condition; equal to unionSuccess when there is none
    plainUnionSuccess: number;
    groupSuccess: number[];
    setups: CoverRunSetup[];
    // One for each of the origin's shapes
    shapes: CoverRunShape[];
    failQueues: string[];
    selectMode: FinderSelectMode;
    // Setup indices picked in the individual mode, in the order they were picked
    selected: number[];
    errorMessage?: string;
    // A Congruent run once the worker has prepared it; the setups and the origin's targets come with it
    congruent?: { outcome: CongruentOutcome; count: CongruentCount; shapeStates: number[] };
    // A Congruent run that listed no setup: one queue that builds the shape, and how
    unionRepresentative?: CoverRepresentative;
    minimal?: CoverMinimal;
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
    // Off: the results follow each other on one lane; on: each branches from the origin
    importAsBranches: boolean;
    // Whether the import options are unfolded under the result
    importOptionsOpen?: boolean;
    // Page the manual pattern / hold was typed on; it is kept when moving to another page
    inputOriginPageIndex: number | null;
    // The same for the slots / quiz queue, which keeps its own text
    quizInputOriginPageIndex?: number | null;
    // Slots / quiz queue last loaded from the page comment on opening
    commentQueueText?: string | null;
    // Slot the piece buttons fill in the Slots notation; 'next' when unset
    queueSlotFocus?: SolverQueueSlot;
    // The saved presets are being deleted instead of applied
    presetsEditing?: boolean;
    // Congruent results: setups drawn in the list, only the Minimal set, the example sequence open in the detail
    listLimit?: number;
    minimalOnly?: boolean;
    previewExample?: boolean;
    // Congruent over several pages: the shape whose setups are listed; null for those of every shape
    shapeFilter?: number | null;
}

export const COVER_LIST_STEP = 50;
// The element the running clock writes the elapsed time into
export const COVER_FINDER_ELAPSED_ID = 'cover-finder-elapsed';

// The parts of the UI state a new run starts from again
export const COVER_RESULT_UI: Pick<
    CoverUiState, 'listLimit' | 'minimalOnly' | 'previewExample' | 'shapeFilter'
> = {
    listLimit: COVER_LIST_STEP,
    minimalOnly: false,
    previewExample: false,
    shapeFilter: null,
};

export const defaultCoverUiState: CoverUiState = {
    setupCollapsed: false,
    helpOpen: false,
    failsOpen: false,
    previewSetup: null,
    stepIndex: -1,
    sort: 'rate',
    openTreeAfterImport: false,
    importIncludeSteps: false,
    importAsBranches: false,
    importOptionsOpen: false,
    inputOriginPageIndex: null,
    quizInputOriginPageIndex: null,
    ...COVER_RESULT_UI,
};

export interface CoverFinderState {
    options: CoverFinderOptions;
    input: CoverFinderInput;
    // Number of queues waiting for the user to confirm a large search
    warning: number | null;
    run: CoverRun;
    ui: CoverUiState;
    // As stored on this device; read whenever the modal opens
    presets?: CoverFinderPreset[];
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
    plainUnionSuccess: 0,
    groupSuccess: [],
    setups: [],
    shapes: [],
    failQueues: [],
    selectMode: 'all',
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
    setups: origin.targets.map(() => ({ success: 0, plainSuccess: 0 })),
    shapes: origin.shapes.map(() => ({ success: 0, plainSuccess: 0 })),
    // A Congruent run has its groups before any setup: a run stopped before the worker answers still has them
    groupSuccess: isCongruentSource(origin.selection.source)
        ? (origin.selection.mirror === 'include' ? [0, 0] : [0]) : [],
});

// The origin's targets and the run's setups of a prepared Congruent run, in one order
const congruentTargets = (
    run: CoverRun, response: Extract<CoverResponse, { type: 'prepared' }>,
): Pick<CoverRun, 'origin' | 'setups'> => {
    const origin = run.origin!;
    const setups = response.congruent!.setups;
    const multiPage = isMultiPageSource(origin.selection.source);
    const targets: CoverRunTarget[] = setups.map((setup, index) => {
        const preview = origin.baseField.copy();
        for (const placement of setup.placements) {
            for (const cell of placement.cells) preview.setToPlayField(cell, placement.piece);
        }
        return {
            preview,
            label: {
                index, kind: 'congruent', mirror: setup.mirror,
                page: multiPage ? origin.shapes[setup.shape].page : null,
            },
            canDrawDiagram: true,
            pieceCount: setup.placements.length,
            pieces: setup.placements.map(p => pcFinderPieceLetter(p.piece)).sort().join(''),
            mirrorOf: setup.mirrorOf,
        };
    });
    return {
        origin: { ...origin, targets },
        setups: setups.map(({ shape }, index) => ({
            shape,
            success: 0,
            plainSuccess: 0,
            buildable: response.buildable[index],
            states: response.states[index],
            conditionReachable: response.conditionReachable[index],
        })),
    };
};

const withShapeSuccess = (shapes: CoverRunShape[], delta: CoverDelta): CoverRunShape[] => {
    const { shapeSuccess, shapePlainSuccess } = delta;
    if (shapeSuccess === undefined || shapePlainSuccess === undefined) return shapes;
    return shapes.map((shape, index) => (
        { ...shape, success: shapeSuccess[index], plainSuccess: shapePlainSuccess[index] }
    ));
};

// Applies one worker message. The caller has already checked that the run is running and the id matches
export const applyCoverResponse = (run: CoverRun, response: CoverResponse, now: number): CoverRun => {
    const elapsedMs = now - run.startedAt;
    if (response.type === 'error') {
        return { ...run, elapsedMs, status: 'failed', errorMessage: response.message };
    }
    if (response.type === 'prepared' && response.congruent !== undefined && run.origin !== undefined) {
        const { outcome, shapeOutcomes, count, shapeStates } = response.congruent;
        return {
            ...run, ...congruentTargets(run, response), elapsedMs, congruent: { outcome, count, shapeStates },
            shapes: run.shapes.map((shape, index) => ({ ...shape, outcome: shapeOutcomes[index] })),
        };
    }
    if (response.type === 'prepared') {
        return {
            ...run,
            elapsedMs,
            setups: run.setups.map((setup, index) => ({
                ...setup,
                buildable: response.buildable[index],
                states: response.states[index],
                conditionReachable: response.conditionReachable[index],
            })),
        };
    }
    let setups = run.setups.map((setup, index) => (
        setup.success === response.setupSuccess[index] && setup.plainSuccess === response.setupPlainSuccess[index]
            ? setup
            : { ...setup, success: response.setupSuccess[index], plainSuccess: response.setupPlainSuccess[index] }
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
        shapes: withShapeSuccess(run.shapes, response),
        total: response.total,
        processed: response.processed,
        unionSuccess: response.unionSuccess,
        unionFail: response.unionFail,
        plainUnionSuccess: response.plainUnionSuccess,
        groupSuccess: response.groupSuccess,
        failQueues: response.newFailQueues.length > 0 ? run.failQueues.concat(response.newFailQueues) : run.failQueues,
    };
    if (response.newUnionRepresentative !== undefined && run.unionRepresentative === undefined) {
        next.unionRepresentative = response.newUnionRepresentative;
    }
    switch (response.type) {
    case 'progress': return next;
    case 'stopped': return { ...next, status: 'stopped', stopReason: response.reason };
    default: return response.minimal !== undefined
        ? { ...next, status: 'done', minimal: response.minimal } : { ...next, status: 'done' };
    }
};

// Listed failures (queues no setup builds with the condition) that some setup builds without it
export const coverPlainBuildFails = (run: Pick<CoverRun, 'unionSuccess' | 'plainUnionSuccess'>): number => (
    run.plainUnionSuccess - run.unionSuccess
);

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

// The setups of a Congruent run drawn in the list: the sort order, without those the chips or the picked page hide,
// cut at the limit
export const coverListOf = (
    run: CoverRun, ui: CoverUiState, order: number[],
): { shown: number[]; matching: number[] } => {
    const congruent = run.origin !== undefined && isCongruentSource(run.origin.selection.source);
    if (!congruent) {
        return { shown: order, matching: order };
    }
    // A setup no queue builds only confuses, so a Congruent run never lists it
    const minimal = ui.minimalOnly === true && run.minimal !== undefined ? run.minimal.setups : null;
    const shape = ui.shapeFilter !== undefined ? ui.shapeFilter : null;
    const matching = order.filter(index => (
        (shape === null || run.setups[index].shape === shape)
        && (minimal !== null ? minimal.indexOf(index) !== -1 : run.setups[index].success > 0)
    ));
    const limit = ui.listLimit !== undefined ? ui.listLimit : COVER_LIST_STEP;
    return { matching, shown: matching.slice(0, limit) };
};

// Every listed setup with a sequence, in list order. Without the steps, the setups whose diagram cannot be
// drawn are left out
export const coverListedTargets = (run: CoverRun, ui: CoverUiState): number[] => {
    const origin = run.origin;
    return coverListOf(run, ui, sortCoverSetups(run, ui.sort)).matching.filter(index => (
        run.setups[index].representative !== undefined
        && (ui.importIncludeSteps || origin === undefined || origin.targets[index] === undefined
            || origin.targets[index].canDrawDiagram)
    ));
};

// The setups an import takes, in import order: every listed one up to the limit, or the ones picked
export const coverImportTargets = (run: CoverRun, ui: CoverUiState): number[] => (
    run.selectMode === 'individual' ? run.selected : coverListedTargets(run, ui).slice(0, PC_FINDER_IMPORT_LIMIT)
);

// The numbers a Congruent run shows: the listed setups counted in the order they were found, null for the
// setups it hides. Computed on each draw, so a setup that succeeds later moves the numbers after it
export const congruentDisplayNumbers = (run: CoverRun): (number | null)[] => {
    let listed = 0;
    return run.setups.map((setup) => {
        if (setup.success <= 0) {
            return null;
        }
        listed += 1;
        return listed;
    });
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
            inputOriginPageIndex: null, quizInputOriginPageIndex: null,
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
