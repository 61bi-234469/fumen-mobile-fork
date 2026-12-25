// Checks the modal's input against the origin page and prepares the search request.
// Pure: the modal calls it to show what would run, and the start action to actually run it.
import { Piece } from '../enums';
import { Page } from '../fumen/types';
import { TreeNode } from '../fumen/tree_types';
import { findNode, findNodeByPageIndex } from '../fumen/tree_utils';
import {
    countPcFinderPattern, ParsedPcFinderInput, parsePcFinderFixedInput, parsePcFinderInput, patternDrawLength,
    resolvePcFinderLength,
} from './pattern';
import {
    buildPcFinderSignature, PcFinderBlockReason, pcFinderBlockReason, PcFinderBoard, PcFinderStart,
    resolvePcFinderBoard, resolvePcFinderStart,
} from './start';
import { PcFinderInputKind, PcFinderOptions, PcFinderRunOrigin, pcFinderTimeLimitSec } from './state';
import {
    PC_FINDER_ENUMERATE_TIME_LIMIT_MS, PC_FINDER_MAX_LINES, PC_FINDER_QUEUE_LIMIT, PC_FINDER_QUEUE_WARNING,
    PcFinderCondition, PcFinderQueues, PcFinderRequest, PcFinderRotationSystem, pcFinderPieceLetter, pcFinderQueueText,
} from './types';

export type PcFinderPlanError =
    | { code: 'classic' }
    | { code: 'blocked'; reason: PcFinderBlockReason }
    | { code: 'needQueue' }
    | { code: 'syntax'; position: number }
    | { code: 'short'; required: number; available: number }
    | { code: 'tooMany'; total: number }
    | { code: 'conditionNeedsSoftDrop' };

export interface PcFinderPlanInput {
    pages: Page[];
    pageIndex: number;
    nodeId: string | null;
    rotationSystem: 'classic' | 'srs' | 'srsPlus';
    options: PcFinderOptions;
    queueText: string;
    // 'fixed' reads queueText as one queue (slots / quiz); omitted, a pattern is accepted too
    queueFormat?: 'fixed' | 'pattern';
    holdPiece: Piece | null;
    holdTouched: boolean;
}

export interface PcFinderPlan {
    start: PcFinderStart;
    inputKind: PcFinderInputKind | null;
    // The hold piece the search would start with, before the hold option is applied
    hold: Piece | null;
    // The HOLD field is ignored because the queue text names the hold piece itself
    holdFromInput: boolean;
    // Draws the queue provides and the minimum the board needs; null until the input can be read
    available: number | null;
    required: number | null;
    // Number of queues the search would judge
    total: number | null;
    error: PcFinderPlanError | null;
    warning: boolean;
    queues: PcFinderQueues | null;
    queueLabel: string;
}

// The tree node the origin page belongs to; null while Tree mode is off or has no nodes yet.
// The search and the import must agree on it, because it is part of the origin's signature.
export interface PcFinderTreeRef {
    enabled: boolean;
    nodes: TreeNode[];
    rootId: string | null;
    activeNodeId: string | null;
}

export const resolvePcFinderNodeId = (tree: PcFinderTreeRef, pageIndex: number): string | null => {
    if (!tree.enabled || tree.rootId === null || tree.nodes.length === 0) {
        return null;
    }
    const serialized = { nodes: tree.nodes, rootId: tree.rootId, version: 1 as const };
    const active = tree.activeNodeId !== null ? findNode(serialized, tree.activeNodeId) : undefined;
    const node = active !== undefined && active.pageIndex === pageIndex
        ? active : findNodeByPageIndex(serialized, pageIndex);
    return node !== undefined ? node.id : null;
};

// Why the chosen condition cannot run with these settings, or null. Saved options can conflict with a
// later change of the rotation system, so the plan checks this rather than rewriting the option
export const pcFinderConditionBlock = (options: PcFinderOptions): PcFinderPlanError | null => {
    // Hard drop only cannot end on a rotation inside the cleared rows (FR-MOVE-05a)
    if (options.condition === 'tspin' && options.dropMode === 'hard') {
        return { code: 'conditionNeedsSoftDrop' };
    }
    return null;
};

// Cover passes its own options, which carry the same three fields
export const pcFinderConditionOf = (
    options: Pick<PcFinderOptions, 'condition' | 'tspinLines' | 'tspinMini'>,
): PcFinderCondition => {
    switch (options.condition) {
    case 'tspin': return { kind: 'tspin', lines: options.tspinLines, mini: options.tspinMini };
    case 'quad': return { kind: 'quad' };
    case 'b2b': return { kind: 'b2b' };
    default: return { kind: 'none' };
    }
};

export const formatPcFinderQueue = (hold: Piece | null, text: string): string => (
    hold !== null ? `[${pcFinderPieceLetter(hold)}] ${text}` : text
);

export const resolvePcFinderPlan = (input: PcFinderPlanInput): PcFinderPlan => {
    const { options } = input;
    const start = resolvePcFinderStart(input.pages, input.pageIndex, options.lines);
    const parsed: ParsedPcFinderInput = input.queueFormat === 'fixed'
        ? parsePcFinderFixedInput(input.queueText) : parsePcFinderInput(input.queueText);
    const pageHold = start.pageQueue !== null ? start.pageQueue.hold : null;
    const fieldHold = input.holdTouched ? input.holdPiece : pageHold;
    const plan: PcFinderPlan = {
        start,
        inputKind: null,
        hold: fieldHold,
        holdFromInput: false,
        available: null,
        required: null,
        total: null,
        error: null,
        warning: false,
        queues: null,
        queueLabel: '',
    };
    const fail = (error: PcFinderPlanError): PcFinderPlan => ({ ...plan, error });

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
    if (start.blockReason !== null) {
        return fail({ code: 'blocked', reason: start.blockReason });
    }
    const conditionBlock = pcFinderConditionBlock(options);
    if (conditionBlock !== null) {
        return fail(conditionBlock);
    }
    if (parsed.kind === 'page' && start.pageQueue === null) {
        return fail({ code: 'needQueue' });
    }

    const hasHold = plan.hold !== null;
    const { required, length } = resolvePcFinderLength({
        hasHold, pieceCount: start.pieceCount, useHold: options.useHold,
    });
    plan.required = required;
    if (parsed.kind === 'pattern') {
        plan.available = patternDrawLength(parsed.elements);
        plan.queueLabel = formatPcFinderQueue(options.useHold ? plan.hold : null, parsed.pattern);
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

    const draws = parsed.kind === 'fixed' ? parsed.draws : start.pageQueue!.draws;
    plan.available = draws.length;
    plan.queueLabel = formatPcFinderQueue(options.useHold ? plan.hold : null, pcFinderQueueText(draws));
    if (draws.length < required) {
        return fail({ required, code: 'short', available: draws.length });
    }
    plan.total = 1;
    // Draws beyond the influential length cannot change the result
    plan.queues = { kind: 'fixed', draws: draws.slice(0, length) };
    return plan;
};

// The signature covers the page queue whenever any part of the search input came from it
const usesPageQueue = (plan: PcFinderPlan, holdTouched: boolean): boolean => (
    plan.inputKind === 'page' || (!plan.holdFromInput && !holdTouched)
);

export const buildPcFinderOrigin = (plan: PcFinderPlan, input: PcFinderPlanInput): PcFinderRunOrigin | null => {
    if (plan.error !== null || plan.inputKind === null || input.rotationSystem === 'classic') {
        return null;
    }
    const rotationSystem: PcFinderRotationSystem = input.rotationSystem;
    const includesPageQueue = usesPageQueue(plan, input.holdTouched);
    return {
        rotationSystem,
        includesPageQueue,
        signature: buildPcFinderSignature(plan.start, {
            rotationSystem, nodeId: input.nodeId, includePageQueue: includesPageQueue,
        }),
        pageIndex: input.pageIndex,
        nodeId: input.nodeId,
        kind: plan.start.kind,
        removesOriginPiece: plan.start.removesOriginPiece,
        inputKind: plan.inputKind,
        hold: input.options.useHold ? plan.hold : null,
        queueLabel: plan.queueLabel,
        options: input.options,
        field: plan.start.field,
    };
};

export const buildPcFinderRequest = (
    plan: PcFinderPlan, origin: PcFinderRunOrigin, runId: number, memoLimit: number,
): PcFinderRequest | null => {
    if (plan.queues === null) {
        return null;
    }
    const { options } = origin;
    return {
        runId,
        memoLimit,
        rows: plan.start.rows,
        hold: plan.hold !== null ? plan.hold : 0,
        queues: plan.queues,
        condition: pcFinderConditionOf(options),
        rotationSystem: origin.rotationSystem,
        use180: origin.rotationSystem === 'srsPlus' && options.use180,
        softdrop: options.dropMode === 'soft',
        useHold: options.useHold,
        solutionLimit: options.solutionLimit,
        findMinimal: options.findMinimal && plan.queues.kind === 'pattern',
        timeLimitMs: pcFinderTimeLimitSec(options) * 1000,
        enumerateTimeLimitMs: PC_FINDER_ENUMERATE_TIME_LIMIT_MS,
    };
};

// Line counts (1..PC_FINDER_MAX_LINES) that pass the board checks
export const validPcFinderLinesOf = (board: PcFinderBoard): number[] => {
    const valid: number[] = [];
    for (let lines = 1; lines <= PC_FINDER_MAX_LINES; lines += 1) {
        if (pcFinderBlockReason(board, lines) === null) {
            valid.push(lines);
        }
    }
    return valid;
};

export const findValidPcFinderLines = (pages: Page[], pageIndex: number): number[] => (
    pages[pageIndex] === undefined ? [] : validPcFinderLinesOf(resolvePcFinderBoard(pages, pageIndex))
);

export type PcFinderOriginStatus =
    | { kind: 'match' }
    | { kind: 'moved'; pageIndex: number; nodeId: string | null }
    | { kind: 'changed' };

// Checks whether a previous search result still applies to the current page, or whether jumping back
// to its origin page/node restores a matching state
export const resolvePcFinderOriginStatus = (
    input: {
        pages: Page[];
        pageIndex: number;
        tree: PcFinderTreeRef;
        rotationSystem: 'classic' | 'srs' | 'srsPlus';
    },
    origin: PcFinderRunOrigin | undefined,
): PcFinderOriginStatus => {
    if (origin === undefined) {
        return { kind: 'match' };
    }
    const matchesAt = (pageIndex: number, nodeId: string | null): boolean => {
        if (pageIndex < 0 || pageIndex >= input.pages.length) {
            return false;
        }
        const start = resolvePcFinderStart(input.pages, pageIndex, origin.options.lines);
        const sig = buildPcFinderSignature(start, {
            nodeId,
            rotationSystem: input.rotationSystem,
            includePageQueue: origin.includesPageQueue,
        });
        return sig === origin.signature;
    };

    const currentNodeId = resolvePcFinderNodeId(input.tree, input.pageIndex);
    if (matchesAt(input.pageIndex, currentNodeId)) {
        return { kind: 'match' };
    }

    if (input.tree.enabled && origin.nodeId !== null && input.tree.rootId !== null && 0 < input.tree.nodes.length) {
        const serialized = { nodes: input.tree.nodes, rootId: input.tree.rootId, version: 1 as const };
        const node = findNode(serialized, origin.nodeId);
        if (node !== undefined && 0 <= node.pageIndex && matchesAt(node.pageIndex, node.id)) {
            return { kind: 'moved', pageIndex: node.pageIndex, nodeId: node.id };
        }
    } else if (!input.tree.enabled && origin.nodeId === null && matchesAt(origin.pageIndex, null)) {
        return { kind: 'moved', pageIndex: origin.pageIndex, nodeId: null };
    }
    return { kind: 'changed' };
};
