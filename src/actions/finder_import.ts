// The part of a finder's import that does not depend on what was found: where the pages go, keeping every
// existing page's board and comment, the tree, the limits, and applying the result as one undo step.
// The PC finder and the Cover finder build their own pages and pass them here.
import { actions } from '../actions';
import { NextState, sequence } from './commons';
import { RotationSystem, State } from '../states';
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
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { encode } from '../lib/fumen/fumen';
import { buildShareUrl } from '../lib/share_url';
import { i18n } from '../locales/keys';
import { embedInputSnapshotsInPages } from '../lib/input_snapshot';
import { HistoryTreeState, toPrimitivePage, toSnapshotTask } from '../history_task';
import { normalizeTreeAndPages } from './tree_operations';

export type FinderImportFailure =
    'changed' | 'virtualRoot' | 'invalid' | 'treeLimit' | 'pageLimit' | 'inputSnapshot';

export interface FinderImportCandidate {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
}

export type FinderImportResult =
    | { ok: true; candidate: FinderImportCandidate }
    | { ok: false; reason: FinderImportFailure };

export interface FinderImportInput {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
    rotationSystem: RotationSystem;
    // 0 or less: no limit
    pageRotationLimit: number;
    // The pages of each result, in import order; called once the origin node is known to be usable.
    // Without the tree the chains follow the origin one after another; every chain starts with its own board
    buildChains: () => Page[][] | null;
    // Imported with the tree: the results follow each other on one lane instead of branching from the origin
    linearLane: boolean;
    // The origin page loses its piece (a locked piece that is not placed)
    removesOriginPiece: boolean;
}

export const finderImportFail = (reason: FinderImportFailure): FinderImportResult => ({ reason, ok: false });

// The condition as a result comment names it, e.g. ' (TSD)'; document text, so the same in every language
export const finderConditionTag = (options: { condition: string; tspinLines: number }): string => {
    switch (options.condition) {
    case 'tspin': return ` (${['T-Spin', 'TSS', 'TSD', 'TST'][options.tspinLines]})`;
    case 'quad': return ' (Quad)';
    case 'b2b': return ' (B2B)';
    default: return '';
    }
};

// The first page of a shared result: the board the search started from, with a short result comment
export const finderSharePage = (field: Field, colorize: boolean, comment: string): Page => ({
    index: 0,
    field: { obj: field.copy() },
    comment: { text: comment },
    flags: { colorize, lock: true, mirror: false, rise: false, quiz: Quiz.isQuizComment(comment) },
});

export interface FinderShareInput {
    basePage: Page;
    // The pages of each result, in import order
    chains: Page[][] | null;
    // With the tree the results hang under the first page as an import would place them; without it they
    // follow it one after another
    treeEnabled: boolean;
    linearLane: boolean;
    rotationSystem: RotationSystem;
}

// A new document holding only the first page and the results, for a new tab or a share URL
export const buildFinderShare = (input: FinderShareInput): FinderImportResult => {
    const chains = input.chains;
    if (chains === null || chains.length === 0 || chains.some(chain => chain.length === 0)) {
        return finderImportFail('invalid');
    }
    const basePage = { ...input.basePage, index: 0 };
    if (!input.treeEnabled) {
        const pages = [basePage].concat(...chains).map((page, index) => ({ ...page, index }));
        return {
            ok: true,
            candidate: {
                pages,
                currentIndex: 0,
                tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null },
            },
        };
    }
    return buildFinderImport({
        pages: [basePage],
        currentIndex: 0,
        tree: { enabled: true, nodes: [], rootId: null, activeNodeId: null },
        rotationSystem: input.rotationSystem,
        pageRotationLimit: 0,
        buildChains: () => chains,
        linearLane: input.linearLane,
        removesOriginPiece: false,
    });
};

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

// Builds the document as it would be after the import, without touching the given pages.
// Every existing page keeps the board and the comment it showed before.
export const buildFinderImport = (input: FinderImportInput): FinderImportResult => {
    const { pages } = input;
    const originIndex = input.currentIndex;
    if (pages[originIndex] === undefined) {
        return finderImportFail('invalid');
    }

    const treeEnabled = input.tree.enabled;
    const tree: SerializedTree | null = treeEnabled
        ? ensureVirtualRootOf(input.tree, pages)
        : (hasTreeData(input.tree) ? serialize(input.tree) : null);
    const originNode = treeEnabled && tree !== null
        ? resolveOriginNode(tree, input.tree.activeNodeId, originIndex) : undefined;
    if (treeEnabled && (originNode === undefined || isVirtualNode(originNode))) {
        return finderImportFail('virtualRoot');
    }

    const built = input.buildChains();
    if (built === null || built.length === 0 || built.some(chain => chain.length === 0)) {
        return finderImportFail('invalid');
    }
    const chains = built;

    const originals = recordOriginals(pages);
    let candidate = pages.map(clonePage);
    if (input.removesOriginPiece) {
        candidate[originIndex] = { ...candidate[originIndex], piece: undefined };
    }

    let nextTree = tree;
    let toCandidate: number[];
    let openIndex: number;
    let openNodeId: TreeNodeId | null = input.tree.activeNodeId;
    if (treeEnabled && tree !== null && originNode !== undefined) {
        let grown = tree;
        openIndex = candidate.length;
        const linearResultOnly = input.linearLane;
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
        const chain = ([] as Page[]).concat(...chains);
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
        return finderImportFail('invalid');
    }
    preserveComments(candidate, originals, toCandidate);

    let toFinal = toCandidate;
    if (treeEnabled && nextTree !== null) {
        // Normalising keeps the effective values of the pages it is given, so it runs after preserving them
        const normalized = normalizeTreeAndPages(nextTree, candidate, openIndex, openNodeId);
        const mapping = mapThroughTree(nextTree, normalized.tree, pages.length);
        if (mapping === null) {
            return finderImportFail('invalid');
        }
        toFinal = mapping;
        candidate = normalized.pages;
        openIndex = normalized.currentIndex;
        nextTree = normalized.tree;
    }
    if (!verify(candidate, originals, toFinal)) {
        return finderImportFail('invalid');
    }

    if (treeEnabled) {
        if (nextTree !== null && isTreeCommentOverLimit(embedTreeInPages(candidate, nextTree, true))) {
            return finderImportFail('treeLimit');
        }
    } else if (1 <= input.pageRotationLimit && input.pageRotationLimit < candidate.length) {
        return finderImportFail('pageLimit');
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
        return finderImportFail('inputSnapshot');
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

export const finderTreeStateOf = (state: Readonly<State>): HistoryTreeState => ({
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

export interface FinderImportApply {
    // How many results the toast reports
    imported: number;
    toast: (imported: number) => string;
    closeModal: (modal: State['modal']) => State['modal'];
    openTreeAfterImport: boolean;
}

// Applies a built import as one undo step, then leaves the finder for the imported page
export const applyFinderImport = (
    state: State, candidate: FinderImportCandidate, options: FinderImportApply,
): NextState => {
    const prevTree = finderTreeStateOf(state);
    const prevPages = state.fumen.pages;
    const prevIndex = state.fumen.currentIndex;
    const next = candidate;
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
    const imported = options.imported;

    const shouldOpenTree = next.tree.enabled && options.openTreeAfterImport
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
        newState => ({ modal: options.closeModal(newState.modal) }),
        shouldOpenTree ? actions.changeToTreeViewScreen() : undefined,
        () => {
            showToast(options.toast(imported));
            return undefined;
        },
    ]);
};

// Settles the edit in progress, then imports. Settling is a change of its own: it stays even when the import
// is refused, so that nothing the user was editing is dropped silently
export const runFinderImport = (state: State, importInto: (state: State) => NextState): NextState => {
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
};

export type FinderShareMode = 'open' | 'copy';

// The pages of the document after the import as the share URL encodes them, with the tree in #TREE=
const sharePagesOf = (candidate: FinderImportCandidate): Page[] => {
    const tree = candidate.tree;
    if (!tree.enabled) {
        return candidate.pages;
    }
    const serialized = hasTreeData(tree) ? serialize(tree) : createTreeFromPages(candidate.pages);
    return embedTreeInPages(candidate.pages, serialized);
};

// Shares the document as the import would leave it, without changing this one: opens it in a new tab, whose
// URL carries it, or copies that URL. The tab is opened right away, while the click still allows it
const shareFinderImport = (candidate: FinderImportCandidate, mode: FinderShareMode): void => {
    const tab = mode === 'open' ? window.open('', '_blank') : null;
    (async () => {
        let url: string;
        try {
            url = buildShareUrl(await encode(sharePagesOf(candidate)));
        } catch (error) {
            console.error(error);
            if (tab !== null) {
                tab.close();
            }
            showToast(`${i18n.Toast.FailedToExportUrl()}: ${error}`);
            return;
        }
        if (mode === 'copy') {
            showToast(await copyTextToClipboard(url) ? i18n.Toast.CopiedShareUrl() : i18n.Toast.FailedToCopy(), 1000);
            return;
        }
        if (tab !== null) {
            tab.location.href = url;
        } else if (window.open(url, '_blank') === null) {
            showToast(i18n.PcFinder.Toast.TabBlocked(), 5000);
        }
    })();
};

// Like runFinderImport, but the document stays as it is: only the edit in progress is settled
export const runFinderShare = (
    state: State, mode: FinderShareMode, build: (state: State) => FinderImportCandidate | null,
): NextState => {
    const settled = sequence(state, [
        actions.commitRectSelection(),
        actions.removeUnsettledItems(),
        actions.commitCommentText(),
    ]);
    const candidate = build({ ...state, ...settled });
    if (candidate !== null) {
        shareFinderImport(candidate, mode);
    }
    return Object.keys(settled).length === 0 ? undefined : settled;
};
