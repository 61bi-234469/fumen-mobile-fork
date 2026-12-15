import { action, actions } from '../actions';
import { NextState, sequence } from './commons';
import { RotationSystem, State } from '../states';
import { i18n } from '../locales/keys';
import { Screens } from '../lib/enums';
import { Field } from '../lib/fumen/field';
import { Quiz } from '../lib/fumen/quiz';
import { Page } from '../lib/fumen/types';
import { SerializedTree, TreeNode, TreeNodeId } from '../lib/fumen/tree_types';
import {
    addBranchNode, createTreeFromPages, embedTreeInPages, ensureVirtualRoot, findNode, findNodeByPageIndex,
    insertPagesIntoTree, isTreeCommentOverLimit, isVirtualNode,
} from '../lib/fumen/tree_utils';
import { PageFieldOperation, Pages, recomputeQuizFlags, resolvePageCommentText } from '../lib/pages';
import { showToast } from '../lib/toast';
import { buildSolutionPages, buildSolutionResultPage } from '../lib/pc_finder/solution_pages';
import { buildPcFinderSignature, resolvePcFinderStart } from '../lib/pc_finder/start';
import { resolvePcFinderNodeId, resolvePcFinderOriginStatus } from '../lib/pc_finder/plan';
import { PcFinderRunOrigin } from '../lib/pc_finder/state';
import { PcFinderSolution } from '../lib/pc_finder/types';
import { embedInputSnapshotsInPages } from '../lib/input_snapshot';
import { HistoryTreeState, toPrimitivePage, toSnapshotTask } from '../history_task';
import { normalizeTreeAndPages } from './tree_operations';

export interface PcFinderImportActions {
    importPcFinderSolutions: () => action;
}

export type PcFinderImportFailure =
    'changed' | 'virtualRoot' | 'invalid' | 'treeLimit' | 'pageLimit' | 'inputSnapshot';

export interface PcFinderImportInput {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
    rotationSystem: RotationSystem;
    // 0 or less: no limit
    pageRotationLimit: number;
    origin: PcFinderRunOrigin;
    // In the order they are imported; the first one is opened
    solutions: PcFinderSolution[];
    // False (default): one completed-diagram page per solution; true: one page per placement step
    includeSteps?: boolean;
    // Applies only when tree is enabled and includeSteps is false.
    // 'branch' (default): each solution branches under origin; 'linear': chained to the right on the same lane
    treeLayout?: 'branch' | 'linear';
    // Present for completed pattern searches; used to annotate result-only pages with each solution's PC %
    queueCounts?: { [solutionId: string]: number };
    totalQueues?: number;
}

export interface PcFinderImportCandidate {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
}

export type PcFinderImportResult =
    | { ok: true; candidate: PcFinderImportCandidate }
    | { ok: false; reason: PcFinderImportFailure };

const fail = (reason: PcFinderImportFailure): PcFinderImportResult => ({ reason, ok: false });

const serialize = (tree: Pick<HistoryTreeState, 'nodes' | 'rootId'>): SerializedTree => ({
    nodes: tree.nodes, rootId: tree.rootId, version: 1,
});
const hasTreeData = (tree: HistoryTreeState): boolean => tree.rootId !== null && 0 < tree.nodes.length;

// Pages.insertPage and the steps below rewrite pages in place, so the document's own pages stay untouched
const clonePage = (page: Page): Page => ({
    ...page,
    field: { ...page.field },
    comment: { ...page.comment },
    flags: { ...page.flags },
});

const resolveOriginNode = (tree: SerializedTree, activeNodeId: TreeNodeId | null, pageIndex: number) => {
    const active = activeNodeId !== null ? findNode(tree, activeNodeId) : undefined;
    return active !== undefined && active.pageIndex === pageIndex ? active : findNodeByPageIndex(tree, pageIndex);
};

const ensureVirtualRootOf = (tree: HistoryTreeState, pages: Page[]): SerializedTree => (
    hasTreeData(tree) ? ensureVirtualRoot(serialize(tree)) : createTreeFromPages(pages)
);

// Pages whose INPUT state the autosave could store before the import but not after it. The autosave
// gives up a token whose comment would exceed the fumen limit, and a larger #TREE= on the first page
// can push its token out (toPagesForStorage).
const lostInputSnapshots = (
    before: { pages: Page[], tree: SerializedTree | null },
    after: { pages: Page[], tree: SerializedTree | null },
    toAfter: number[],
    rotationSystem: RotationSystem,
): boolean => {
    if (!before.pages.some(page => page.internal?.inputReplayContext !== undefined)) {
        return false;
    }
    const skippedOf = ({ pages, tree }: { pages: Page[], tree: SerializedTree | null }) => (
        new Set(embedInputSnapshotsInPages(pages, { rotationSystem, tree }).skipped)
    );
    const skippedBefore = skippedOf(before);
    const skippedAfter = skippedOf(after);
    return before.pages.some((page, index) => {
        const mapped = after.pages[toAfter[index]];
        return page.internal?.inputReplayContext !== undefined
            && !skippedBefore.has(index)
            && mapped !== undefined && mapped.internal?.inputReplayContext !== undefined
            && skippedAfter.has(toAfter[index]);
    });
};

interface Originals {
    fields: Field[];
    comments: string[];
}

// The board before each page's own operations and the comment each page shows
const recordOriginals = (pages: Page[]): Originals => ({
    fields: new Pages(pages).replayFields(0, pages.length, PageFieldOperation.None),
    comments: pages.map((_, index) => resolvePageCommentText(pages, index)),
});

// Gives every existing page whose board changed its original board. Changing one page's own board
// does not move another page's, except through unusual reference chains; those need another round.
const preserveFields = (candidate: Page[], originals: Originals, toCandidate: number[]): boolean => {
    for (let round = 0; round < 4; round += 1) {
        const fields = new Pages(candidate).replayFields(0, candidate.length, PageFieldOperation.None);
        let changed = false;
        toCandidate.forEach((index, oldIndex) => {
            if (!fields[index].equals(originals.fields[oldIndex])) {
                candidate[index] = { ...candidate[index], field: { obj: originals.fields[oldIndex].copy() } };
                changed = true;
            }
        });
        if (!changed) {
            return true;
        }
    }
    return false;
};

// Settles comments page by page, front to back: by the time a page is compared, every page before it
// has its final comment and quiz flag. The fumen format stores no reference target, so a page without
// its own comment may only inherit from the nearest earlier page that has one.
const preserveComments = (candidate: Page[], originals: Originals, toCandidate: number[]): void => {
    const toOriginal = new Map<number, number>();
    toCandidate.forEach((index, oldIndex) => toOriginal.set(index, oldIndex));

    let lastOwn = -1;
    for (let index = 0; index < candidate.length; index += 1) {
        const page = candidate[index];
        const setComment = (comment: Page['comment'], quiz: boolean): void => {
            candidate[index] = { ...page, comment, flags: { ...page.flags, quiz } };
        };
        if (page.comment.text !== undefined) {
            // The flag can be stale: editing a comment's text does not always update it
            setComment({ text: page.comment.text }, Quiz.isQuizComment(page.comment.text));
            lastOwn = index;
            continue;
        }

        const oldIndex = toOriginal.get(index);
        const originalText = oldIndex !== undefined ? originals.comments[oldIndex] : '';
        if (0 <= lastOwn) {
            const sourceText = candidate[lastOwn].comment.text || '';
            const inheritsQuiz = Quiz.isQuizComment(sourceText);
            setComment({ ref: lastOwn }, inheritsQuiz);
            const inherited = inheritsQuiz ? resolvePageCommentText(candidate, index) : sourceText;
            if (inherited === originalText) {
                continue;
            }
        }
        setComment({ text: originalText }, Quiz.isQuizComment(originalText));
        lastOwn = index;
    }
};

// Where each existing page ends up after the tree is put in DFS order
const mapThroughTree = (before: SerializedTree, after: SerializedTree, pageCount: number): number[] | null => {
    const afterById = new Map<TreeNodeId, TreeNode>();
    after.nodes.forEach(node => afterById.set(node.id, node));
    const mapping: number[] = [];
    for (const node of before.nodes) {
        const moved = afterById.get(node.id);
        if (0 <= node.pageIndex && node.pageIndex < pageCount && moved !== undefined) {
            mapping[node.pageIndex] = moved.pageIndex;
        }
    }
    for (let index = 0; index < pageCount; index += 1) {
        if (mapping[index] === undefined) {
            return null;
        }
    }
    return mapping;
};

const verify = (pages: Page[], originals: Originals, toFinal: number[]): boolean => {
    const recomputed = recomputeQuizFlags(pages);
    if (pages.some((page, index) => page.flags.quiz !== recomputed[index].flags.quiz)) {
        return false;
    }
    const fields = new Pages(pages).replayFields(0, pages.length, PageFieldOperation.None);
    return toFinal.every((index, oldIndex) => (
        0 <= index && index < pages.length
        && fields[index].equals(originals.fields[oldIndex])
        && resolvePageCommentText(pages, index) === originals.comments[oldIndex]
    ));
};

const resultCommentOf = (
    origin: PcFinderRunOrigin,
    solution: PcFinderSolution,
    queueCounts: { [solutionId: string]: number } | undefined,
    totalQueues: number | undefined,
): string => {
    if (origin.inputKind !== 'pattern' || queueCounts === undefined
        || totalQueues === undefined || totalQueues <= 0) {
        return '';
    }
    const percent = ((queueCounts[solution.id] || 0) / totalQueues * 100).toFixed(2);
    return `PC ${percent}%`;
};

// Builds the document as it would be after the import, without touching the given pages.
// Every existing page keeps the board and the comment it showed before.
export const buildPcFinderImport = (input: PcFinderImportInput): PcFinderImportResult => {
    const { pages, origin, solutions } = input;
    const originIndex = input.currentIndex;
    if (solutions.length === 0 || pages[originIndex] === undefined) {
        return fail('invalid');
    }

    const treeEnabled = input.tree.enabled;
    const tree: SerializedTree | null = treeEnabled
        ? ensureVirtualRootOf(input.tree, pages)
        : (hasTreeData(input.tree) ? serialize(input.tree) : null);
    const originNode = treeEnabled && tree !== null
        ? resolveOriginNode(tree, input.tree.activeNodeId, originIndex) : undefined;

    // The search result is only valid for the origin it was computed from
    const start = resolvePcFinderStart(pages, originIndex, origin.options.lines);
    const signature = buildPcFinderSignature(start, {
        nodeId: resolvePcFinderNodeId(input.tree, originIndex),
        rotationSystem: input.rotationSystem,
        includePageQueue: origin.includesPageQueue,
    });
    if (signature !== origin.signature) {
        return fail('changed');
    }
    if (treeEnabled && (originNode === undefined || isVirtualNode(originNode))) {
        return fail('virtualRoot');
    }

    const colorize = pages[0].flags.colorize;
    const includeSteps = input.includeSteps === true;
    const chains: Page[][] = [];
    for (const solution of treeEnabled ? solutions : solutions.slice(0, 1)) {
        const chain = includeSteps
            ? buildSolutionPages(start.field, solution, colorize)
            : buildSolutionResultPage(
                start.field,
                solution,
                colorize,
                resultCommentOf(origin, solution, input.queueCounts, input.totalQueues),
            );
        if (chain === null || chain.length === 0) {
            return fail('invalid');
        }
        chains.push(chain);
    }

    const originals = recordOriginals(pages);
    let candidate = pages.map(clonePage);
    if (start.removesOriginPiece) {
        candidate[originIndex] = { ...candidate[originIndex], piece: undefined };
    }

    let nextTree = tree;
    let toCandidate: number[];
    let openIndex: number;
    let openNodeId: TreeNodeId | null = input.tree.activeNodeId;
    if (treeEnabled && tree !== null && originNode !== undefined) {
        let grown = tree;
        openIndex = candidate.length;
        const linearResultOnly = !includeSteps && input.treeLayout === 'linear';
        let linearParentId = originNode.id;
        chains.forEach((chain, chainIndex) => {
            let parentId = linearResultOnly ? linearParentId : originNode.id;
            chain.forEach((page, step) => {
                const pageIndex = candidate.length;
                candidate.push({ ...page, index: pageIndex });
                const added = addBranchNode(grown, parentId, pageIndex);
                grown = added.tree;
                parentId = added.newNodeId;
                if (chainIndex === 0 && step === 0) {
                    openNodeId = added.newNodeId;
                }
            });
            if (linearResultOnly) {
                linearParentId = parentId;
            }
        });
        nextTree = grown;
        toCandidate = pages.map((_, index) => index);
    } else {
        const chain = chains[0];
        const accessor = new Pages(candidate);
        accessor.insertPage(originIndex + 1, chain);
        candidate = accessor.pages;
        openIndex = originIndex + 1;
        toCandidate = pages.map((_, index) => (index <= originIndex ? index : index + chain.length));
        if (tree !== null) {
            // Tree mode is off but its nodes remain: keep them matching the pages, as appendPages does
            nextTree = insertPagesIntoTree(tree, openIndex, chain.length, originIndex);
            const opened = findNodeByPageIndex(nextTree, openIndex);
            openNodeId = opened !== undefined ? opened.id : null;
        }
    }

    if (!preserveFields(candidate, originals, toCandidate)) {
        return fail('invalid');
    }
    preserveComments(candidate, originals, toCandidate);

    let toFinal = toCandidate;
    if (treeEnabled && nextTree !== null) {
        // Normalising keeps the effective values of the pages it is given, so it runs after preserving them
        const normalized = normalizeTreeAndPages(nextTree, candidate, openIndex, openNodeId);
        const mapping = mapThroughTree(nextTree, normalized.tree, pages.length);
        if (mapping === null) {
            return fail('invalid');
        }
        toFinal = mapping;
        candidate = normalized.pages;
        openIndex = normalized.currentIndex;
        nextTree = normalized.tree;
    }
    if (!verify(candidate, originals, toFinal)) {
        return fail('invalid');
    }

    if (treeEnabled) {
        if (nextTree !== null && isTreeCommentOverLimit(embedTreeInPages(candidate, nextTree, true))) {
            return fail('treeLimit');
        }
    } else if (1 <= input.pageRotationLimit && input.pageRotationLimit < candidate.length) {
        return fail('pageLimit');
    }
    const storedTree = (tree: HistoryTreeState | SerializedTree | null) => (
        treeEnabled && tree !== null && tree.rootId !== null && 0 < tree.nodes.length ? serialize(tree) : null
    );
    if (lostInputSnapshots(
        { pages, tree: storedTree(input.tree) },
        { pages: candidate, tree: storedTree(nextTree) },
        toFinal,
        input.rotationSystem,
    )) {
        return fail('inputSnapshot');
    }

    return {
        ok: true,
        candidate: {
            pages: candidate,
            currentIndex: openIndex,
            tree: {
                enabled: treeEnabled,
                nodes: nextTree !== null ? nextTree.nodes : input.tree.nodes,
                rootId: nextTree !== null ? nextTree.rootId : input.tree.rootId,
                activeNodeId: openNodeId,
            },
        },
    };
};

const failureMessage = (reason: PcFinderImportFailure): string => {
    switch (reason) {
    case 'changed': return i18n.PcFinder.Toast.OriginChanged();
    case 'virtualRoot': return i18n.PcFinder.Toast.VirtualRoot();
    case 'treeLimit': return i18n.PcFinder.Toast.TreeLimit();
    case 'pageLimit': return i18n.PcFinder.Toast.PageLimit();
    case 'inputSnapshot': return i18n.PcFinder.Toast.InputStateLimit();
    default: return i18n.PcFinder.Toast.ImportFailed();
    }
};

const treeStateOf = (state: Readonly<State>): HistoryTreeState => ({
    enabled: state.tree.enabled,
    nodes: state.tree.nodes,
    rootId: state.tree.rootId,
    activeNodeId: state.tree.activeNodeId,
});

// The tree the undo restores. Tree mode switched on without nodes yet gets the tree the import itself
// starts from, so that the undo leaves a tree with a virtual root as the #TREE= snapshots used to
const undoTreeStateOf = (tree: HistoryTreeState, pages: Page[], index: number): HistoryTreeState => {
    if (!tree.enabled || hasTreeData(tree)) {
        return tree;
    }
    const built = ensureVirtualRootOf(tree, pages);
    const active = findNodeByPageIndex(built, index);
    return {
        enabled: true,
        nodes: built.nodes,
        rootId: built.rootId,
        activeNodeId: active !== undefined ? active.id : null,
    };
};

// Why the import cannot start now; null when it can
export const pcFinderImportBlock = (
    state: Readonly<State>,
): 'running' | 'ai' | 'originChanged' | 'noSelection' | null => {
    const run = state.pcFinder.run;
    if (run.status === 'running') {
        return 'running';
    }
    if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
        return 'ai';
    }
    if (run.origin !== undefined && resolvePcFinderOriginStatus(
        {
            pages: state.fumen.pages,
            pageIndex: state.fumen.currentIndex,
            tree: state.tree,
            rotationSystem: state.mode.rotationSystem,
        },
        run.origin,
    ).kind !== 'match') {
        return 'originChanged';
    }
    return run.origin === undefined || run.selectedIds.length === 0 ? 'noSelection' : null;
};

const importInto = (state: State): NextState => {
    const run = state.pcFinder.run;
    const origin = run.origin;
    if (origin === undefined) {
        return undefined;
    }
    const solutions = run.selectedIds
        .map(id => run.solutions.find(solution => solution.id === id))
        .filter((solution): solution is PcFinderSolution => solution !== undefined);
    const prevTree = treeStateOf(state);
    const prevPages = state.fumen.pages;
    const prevIndex = state.fumen.currentIndex;

    let result: PcFinderImportResult;
    try {
        result = buildPcFinderImport({
            origin,
            solutions,
            pages: prevPages,
            currentIndex: prevIndex,
            tree: prevTree,
            rotationSystem: state.mode.rotationSystem,
            pageRotationLimit: state.mode.pageRotationLimit,
            includeSteps: Boolean(state.pcFinder.ui?.importIncludeSteps),
            treeLayout: state.pcFinder.ui?.importLinearLane ? 'linear' : 'branch',
            queueCounts: run.queueCounts,
            totalQueues: run.total,
        });
    } catch (error) {
        console.error(error);
        result = fail('invalid');
    }
    if (!result.ok) {
        showToast(failureMessage(result.reason), 5000);
        return undefined;
    }

    const next = result.candidate;
    // One task holding the whole document and tree before and after: a single undo restores the pages,
    // their references and the removed origin piece however many pages had to be given their own values.
    // The tree is kept as it is rather than through #TREE=, which would trim the first comment.
    const task = toSnapshotTask(
        {
            pages: prevPages.map(toPrimitivePage),
            index: prevIndex,
            tree: undoTreeStateOf(prevTree, prevPages, prevIndex),
        },
        { pages: next.pages.map(toPrimitivePage), index: next.currentIndex, tree: next.tree },
    );
    const imported = next.tree.enabled ? solutions.length : 1;

    const shouldOpenTree = next.tree.enabled && Boolean(state.pcFinder.ui?.openTreeAfterImport)
        && state.mode.screen !== Screens.ListView;

    // Apply the result before registering the task: the autosave is scheduled from the state it receives
    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: next.pages,
                maxPage: next.pages.length,
                currentIndex: next.currentIndex,
            },
            tree: {
                ...state.tree,
                nodes: next.tree.nodes,
                rootId: next.tree.rootId,
                activeNodeId: next.tree.activeNodeId,
            },
            // The rotation evidence and the last INPUT placement belong to the piece on the origin page
            events: { ...state.events, lastInputPlacement: undefined, lastPieceManipulation: undefined },
        }),
        // A SPAWN mino pick belongs to the page it started on; the import moves away without leaving it
        actions.cancelSpawnMinoPick(),
        actions.registerHistoryTask({ task }),
        actions.reopenCurrentPage(),
        newState => ({ modal: { ...newState.modal, pcFinder: false } }),
        shouldOpenTree ? actions.changeToTreeViewScreen() : undefined,
        () => {
            showToast(i18n.PcFinder.Toast.Imported(imported));
            return undefined;
        },
    ]);
};

export const pcFinderImportActions: Readonly<PcFinderImportActions> = {
    importPcFinderSolutions: () => (state): NextState => {
        const block = pcFinderImportBlock(state);
        if (block !== null) {
            if (block === 'ai') {
                showToast(i18n.PcFinder.Toast.AiRunning(), 5000);
            } else if (block === 'originChanged') {
                showToast(i18n.PcFinder.Toast.OriginChanged(), 5000);
            }
            return undefined;
        }

        // Settling the edit in progress is a change of its own: it stays even when the import is refused,
        // so that nothing the user was editing is dropped silently
        const settled = sequence(state, [
            actions.commitRectSelection(),
            actions.removeUnsettledItems(),
            actions.commitCommentText(),
        ]);
        const result = importInto({ ...state, ...settled });
        if (result === undefined && Object.keys(settled).length === 0) {
            return undefined;
        }
        return { ...settled, ...result };
    },
};
