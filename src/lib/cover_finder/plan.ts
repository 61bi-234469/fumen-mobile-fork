// Checks the modal's input against the document and prepares the Cover request.
// Pure: the modal calls it to show what would run, and the start action to actually run it.
import { Piece } from '../enums';
import { Page } from '../fumen/types';
import { findNode } from '../fumen/tree_utils';
import {
    countPcFinderPattern, ParsedPcFinderInput, parsePcFinderFixedInput, parsePcFinderInput, patternDrawLength,
    resolvePcFinderLength,
} from '../pc_finder/pattern';
import { pcFinderConditionOf, PcFinderTreeRef, resolvePcFinderNodeId } from '../pc_finder/plan';
import { PcFinderInputKind } from '../pc_finder/state';
import {
    PC_FINDER_QUEUE_LIMIT, PC_FINDER_QUEUE_WARNING, PcFinderCondition, PcFinderQueues, PcFinderRotationSystem,
    pcFinderPieceLetter, pcFinderQueueText,
} from '../pc_finder/types';
import { solverPlanQueueOf } from '../solver_queue';
import {
    CoverFinderInput, CoverFinderOptions, CoverRunOrigin, CoverRunTarget, CoverTargetSelection,
} from './state';
import {
    coverFieldRows, CoverSource, CoverTargetError, CoverTargets, resolveCoverAutoSource, resolveCoverTargets,
} from './targets';
import { COVER_FULL_ROW, COVER_HEIGHT, COVER_WIDTH, CoverPlacement, CoverRequest } from './types';

export type CoverPlanError =
    | CoverTargetError
    | { code: 'classic' }
    | { code: 'needQueue' }
    | { code: 'syntax'; position: number }
    | { code: 'short'; required: number; available: number }
    | { code: 'tooMany'; total: number }
    | { code: 'conditionUnreachable'; condition: 'tspin' | 'quad' };

export interface CoverPlanInput {
    pages: Page[];
    pageIndex: number;
    tree: PcFinderTreeRef;
    rotationSystem: 'classic' | 'srs' | 'srsPlus';
    options: CoverFinderOptions;
    input: CoverFinderInput;
}

export interface CoverPlan {
    selection: CoverTargetSelection;
    // The source was picked from the page rather than by the user
    autoSource: boolean;
    // What Auto picks on this page, shown in the Auto choice even while another source is chosen
    autoResolved: CoverSource;
    targets: CoverTargets;
    nodeId: string | null;
    inputKind: PcFinderInputKind | null;
    hold: Piece | null;
    holdFromInput: boolean;
    // Most placements in one setup: the draws needed come from it (FR-IN-12)
    maxPieces: number;
    available: number | null;
    required: number | null;
    total: number | null;
    error: CoverPlanError | null;
    warning: boolean;
    queues: PcFinderQueues | null;
    queueLabel: string;
    // Setups that cannot meet the chosen condition in any order (no T / I, or too few cleared lines)
    conditionUnreachable: number;
}

// Necessary for the setup to meet a T-spin or Quad condition in some order: the piece is in the setup and its
// placements complete enough rows (a T-spin clears 1-3, a Quad 4, at once). B2B holds for a setup that clears
// nothing, so it always can apply; the exact verdict per order is the engine's
export const coverConditionCanApply = (
    baseRows: number[], placements: CoverPlacement[], condition: PcFinderCondition,
): boolean => {
    if (condition.kind !== 'tspin' && condition.kind !== 'quad') {
        return true;
    }
    const piece = condition.kind === 'tspin' ? Piece.T : Piece.I;
    if (placements.every(placement => placement.piece !== piece)) {
        return false;
    }
    const added: { [row: number]: number } = {};
    for (const placement of placements) {
        for (const cell of placement.cells) {
            const row = Math.floor(cell / COVER_WIDTH);
            added[row] = (added[row] || 0) | (1 << (cell % COVER_WIDTH));
        }
    }
    const cleared = Object.keys(added).filter((key) => {
        const row = Number(key);
        return ((row < COVER_HEIGHT ? baseRows[row] : 0) | added[row]) === COVER_FULL_ROW;
    }).length;
    const needed = condition.kind === 'quad' ? 4 : Math.max(1, condition.lines);
    return needed <= cleared;
};

// The same test for a shape, whatever pieces split it: enough rows complete. Whether some split has the piece
// and meets the condition is the worker's to find
const coverShapeConditionCanApply = (
    baseRows: number[], cells: number[], condition: PcFinderCondition,
): boolean => {
    if (condition.kind !== 'tspin' && condition.kind !== 'quad') return true;
    const rows = baseRows.slice();
    for (const cell of cells) rows[Math.floor(cell / COVER_WIDTH)] |= 1 << (cell % COVER_WIDTH);
    const cleared = rows.filter(row => row === COVER_FULL_ROW).length;
    const needed = condition.kind === 'quad' ? 4 : Math.max(1, condition.lines);
    return needed <= cleared;
};

const formatQueue = (hold: Piece | null, text: string): string => (
    hold !== null ? `[${pcFinderPieceLetter(hold)}] ${text}` : text
);

export const resolveCoverSelection = (
    pages: Page[], pageIndex: number, tree: PcFinderTreeRef, input: CoverFinderInput, options: CoverFinderOptions,
): { selection: CoverTargetSelection; autoSource: boolean; autoResolved: CoverSource } => {
    const autoSource = input.source === null;
    const autoResolved = resolveCoverAutoSource(pages, pageIndex, tree);
    const source: CoverSource = input.source !== null ? input.source : autoResolved;
    return {
        autoSource,
        autoResolved,
        selection: {
            source,
            pagesEnd: input.pagesEnd,
            rangeAll: input.rangeAll,
            rangeStart: input.rangeStart,
            rangeEnd: input.rangeEnd,
            mirror: options.mirror,
        },
    };
};

const targetsOf = (
    pages: Page[], pageIndex: number, tree: PcFinderTreeRef, selection: CoverTargetSelection,
): CoverTargets => resolveCoverTargets({ pages, pageIndex, tree, ...selection });

export const resolveCoverPlan = (input: CoverPlanInput): CoverPlan => {
    const { options, pages, pageIndex, tree } = input;
    const { selection, autoSource, autoResolved } = resolveCoverSelection(
        pages, pageIndex, tree, input.input, options,
    );
    const targets = targetsOf(pages, pageIndex, tree, selection);
    const queue = solverPlanQueueOf(input.input);
    const parsed: ParsedPcFinderInput = queue.queueFormat === 'fixed'
        ? parsePcFinderFixedInput(queue.queueText) : parsePcFinderInput(queue.queueText);
    const pageHold = targets.pageQueue !== null ? targets.pageQueue.hold : null;
    const maxPieces = targets.shape !== null ? targets.shape.pieceCount
        : targets.targets.reduce((max, target) => Math.max(max, target.placements.length), 0);
    const plan: CoverPlan = {
        selection,
        autoSource,
        autoResolved,
        targets,
        maxPieces,
        nodeId: resolvePcFinderNodeId(tree, pageIndex),
        inputKind: null,
        hold: queue.holdTouched ? queue.holdPiece : pageHold,
        holdFromInput: false,
        available: null,
        required: null,
        total: null,
        error: null,
        warning: false,
        queues: null,
        queueLabel: '',
        conditionUnreachable: 0,
    };
    const fail = (error: CoverPlanError): CoverPlan => ({ ...plan, error });

    if (parsed.kind === 'error') {
        return fail({ code: 'syntax', position: parsed.position });
    }
    plan.inputKind = parsed.kind;
    if (parsed.kind === 'fixed' && parsed.holdFromInput) {
        plan.hold = parsed.hold;
        plan.holdFromInput = true;
    }
    if (input.rotationSystem === 'classic') {
        return fail({ code: 'classic' });
    }
    if (targets.error !== null) {
        return fail(targets.error);
    }
    const condition = pcFinderConditionOf(options);
    if (targets.shape !== null && !coverShapeConditionCanApply(targets.baseRows, targets.shape.cells, condition)) {
        return fail({ code: 'conditionUnreachable', condition: condition.kind as 'tspin' | 'quad' });
    }
    plan.conditionUnreachable = targets.targets
        .filter(target => !coverConditionCanApply(targets.baseRows, target.placements, condition)).length;
    if ((condition.kind === 'tspin' || condition.kind === 'quad') && targets.targets.length > 0
        && plan.conditionUnreachable === targets.targets.length) {
        return fail({ code: 'conditionUnreachable', condition: condition.kind });
    }
    if (parsed.kind === 'page' && targets.pageQueue === null) {
        return fail({ code: 'needQueue' });
    }

    const { required, length } = resolvePcFinderLength({
        hasHold: plan.hold !== null, pieceCount: maxPieces, useHold: options.useHold,
    });
    plan.required = required;
    if (parsed.kind === 'pattern') {
        plan.available = patternDrawLength(parsed.elements);
        plan.queueLabel = formatQueue(options.useHold ? plan.hold : null, parsed.pattern);
        if (plan.available < required) {
            return fail({ required, code: 'short', available: plan.available });
        }
        plan.total = countPcFinderPattern(parsed.elements, length);
        if (plan.total > PC_FINDER_QUEUE_LIMIT) {
            return fail({ code: 'tooMany', total: plan.total });
        }
        plan.warning = plan.total > PC_FINDER_QUEUE_WARNING;
        plan.queues = { length, kind: 'pattern', pattern: parsed.pattern };
        return plan;
    }

    const draws = parsed.kind === 'fixed' ? parsed.draws : targets.pageQueue!.draws;
    plan.available = draws.length;
    plan.queueLabel = formatQueue(options.useHold ? plan.hold : null, pcFinderQueueText(draws));
    if (draws.length < required) {
        return fail({ required, code: 'short', available: draws.length });
    }
    plan.total = 1;
    plan.queues = { kind: 'fixed', draws: draws.slice(0, length) };
    return plan;
};

// Any change that would make stored results stale changes this string: the origin page and node, the rules,
// the origin board, every setup (their ids follow the pages they come from) or the shape, and the page queue
// when used
export const buildCoverSignature = (
    targets: CoverTargets, context: {
        selection: CoverTargetSelection;
        nodeId: string | null;
        rotationSystem: string;
        includePageQueue: boolean;
    },
): string => JSON.stringify([
    context.selection,
    targets.originPageIndex,
    context.nodeId,
    context.rotationSystem,
    targets.baseRows.map(row => row.toString(32)).join('.'),
    targets.shape !== null ? targets.shape.id : targets.targets.map(target => target.id),
    context.includePageQueue
        ? (targets.pageQueue !== null ? [targets.pageQueue.hold, targets.pageQueue.draws] : 'unusable')
        : 'ignored',
]);

const usesPageQueue = (plan: CoverPlan, holdTouched: boolean): boolean => (
    plan.inputKind === 'page' || (!plan.holdFromInput && !holdTouched)
);

const runTargetsOf = (targets: CoverTargets): CoverRunTarget[] => targets.targets.map(target => ({
    label: target.label,
    preview: target.preview,
    canDrawDiagram: target.canDrawDiagram,
    pieceCount: target.placements.length,
    pieces: target.placements.map(p => pcFinderPieceLetter(p.piece)).sort().join(''),
    mirrorOf: target.mirrorOf,
}));

export const buildCoverOrigin = (plan: CoverPlan, input: CoverPlanInput): CoverRunOrigin | null => {
    if (plan.error !== null || plan.inputKind === null || input.rotationSystem === 'classic') {
        return null;
    }
    const rotationSystem: PcFinderRotationSystem = input.rotationSystem;
    const includesPageQueue = usesPageQueue(plan, solverPlanQueueOf(input.input).holdTouched);
    return {
        rotationSystem,
        includesPageQueue,
        signature: buildCoverSignature(plan.targets, {
            rotationSystem, selection: plan.selection, nodeId: plan.nodeId, includePageQueue: includesPageQueue,
        }),
        selection: plan.selection,
        pageIndex: input.pageIndex,
        nodeId: plan.nodeId,
        baseField: plan.targets.baseField,
        targets: runTargetsOf(plan.targets),
        inputKind: plan.inputKind,
        hold: input.options.useHold ? plan.hold : null,
        queueLabel: plan.queueLabel,
        options: input.options,
    };
};

export const buildCoverRequest = (
    plan: CoverPlan, origin: CoverRunOrigin, runId: number, memoLimit: number,
): CoverRequest | null => {
    if (plan.queues === null) {
        return null;
    }
    const { options } = origin;
    return {
        runId,
        memoLimit,
        baseRows: coverFieldRows(plan.targets.baseField),
        setups: plan.targets.targets.map(target => ({ placements: target.placements })),
        groups: plan.targets.targets.map(target => target.groups),
        shape: plan.targets.shape !== null ? {
            cells: plan.targets.shape.cells,
            mirrorCells: plan.targets.shape.mirrorCells,
            symmetric: plan.targets.shape.symmetric,
            mirror: options.mirror,
        } : undefined,
        hold: plan.hold !== null ? plan.hold : 0,
        queues: plan.queues,
        condition: pcFinderConditionOf(options),
        rotationSystem: origin.rotationSystem,
        use180: origin.rotationSystem === 'srsPlus' && options.use180,
        softdrop: options.dropMode === 'soft',
        useHold: options.useHold,
        timeLimitMs: options.timeLimitSec * 1000,
    };
};

const sameSelection = (a: CoverTargetSelection, b: CoverTargetSelection): boolean => (
    a.source === b.source && a.pagesEnd === b.pagesEnd && a.rangeAll === b.rangeAll
    && a.rangeStart === b.rangeStart && a.rangeEnd === b.rangeEnd && a.mirror === b.mirror
);

export type CoverOriginStatus =
    | { kind: 'match' }
    | { kind: 'moved'; pageIndex: number; nodeId: string | null }
    | { kind: 'changed' };

// The signature the origin would have at this page now
export const coverSignatureAt = (
    input: { pages: Page[]; tree: PcFinderTreeRef; rotationSystem: string },
    origin: CoverRunOrigin, pageIndex: number, nodeId: string | null,
): string | null => {
    if (pageIndex < 0 || pageIndex >= input.pages.length) {
        return null;
    }
    const targets = targetsOf(input.pages, pageIndex, input.tree, origin.selection);
    return buildCoverSignature(targets, {
        nodeId,
        selection: origin.selection,
        rotationSystem: input.rotationSystem,
        includePageQueue: origin.includesPageQueue,
    });
};

// Whether a previous result still applies to the current page, or whether jumping back to its origin
// page or node restores a matching state
export const resolveCoverOriginStatus = (
    input: { pages: Page[]; pageIndex: number; tree: PcFinderTreeRef; rotationSystem: 'classic' | 'srs' | 'srsPlus' },
    origin: CoverRunOrigin | undefined,
    // The plan of the current page, when already resolved: its setups are reused if they were chosen alike
    plan?: CoverPlan,
): CoverOriginStatus => {
    if (origin === undefined) {
        return { kind: 'match' };
    }
    const currentNodeId = resolvePcFinderNodeId(input.tree, input.pageIndex);
    const current = plan !== undefined && sameSelection(plan.selection, origin.selection)
        && plan.targets.originPageIndex === input.pageIndex
        ? buildCoverSignature(plan.targets, {
            nodeId: currentNodeId,
            selection: origin.selection,
            rotationSystem: input.rotationSystem,
            includePageQueue: origin.includesPageQueue,
        })
        : coverSignatureAt(input, origin, input.pageIndex, currentNodeId);
    if (current === origin.signature) {
        return { kind: 'match' };
    }
    const { tree } = input;
    if (tree.enabled && origin.nodeId !== null && tree.rootId !== null && 0 < tree.nodes.length) {
        const node = findNode({ nodes: tree.nodes, rootId: tree.rootId, version: 1 }, origin.nodeId);
        if (node !== undefined && 0 <= node.pageIndex
            && coverSignatureAt(input, origin, node.pageIndex, node.id) === origin.signature) {
            return { kind: 'moved', pageIndex: node.pageIndex, nodeId: node.id };
        }
    } else if (!tree.enabled && origin.nodeId === null
        && coverSignatureAt(input, origin, origin.pageIndex, null) === origin.signature) {
        return { kind: 'moved', pageIndex: origin.pageIndex, nodeId: null };
    }
    return { kind: 'changed' };
};
