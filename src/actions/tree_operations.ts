/**
 * Tree operation actions for managing fumen page tree structure
 */

import { State } from '../states';
import { action, actions, main } from '../actions';
import { NextState, sequence } from './commons';
import {
    AddMode,
    TreeViewMode,
    TreeNodeId,
    TreeNode,
    SerializedTree,
    TreeDragMode,
    TreeDragState,
    TreeDropTarget,
    TreeOperationScope,
    TREE_VIEW_SCALE_RANGE,
    initialTreeDragState,
} from '../lib/fumen/tree_types';
import {
    createTreeFromPages,
    findNode,
    findNodeByPageIndex,
    flattenTreeToPageIndices,
    getPathToNode,
    getDescendants,
    addBranchNode,
    insertNode,
    addSiblingNodeAfter,
    removeNode,
    removePageFromTree,
    moveNodeToParent,
    moveNodeToInsertPosition,
    moveSubtreeToInsertPosition,
    moveSubtreeToParent,
    moveDescendantsToParent,
    moveDescendantsToInsertPosition,
    moveChildToSlot,
    resolveLaneReorderUnit,
    canDeleteNode,
    canMoveScope,
    canMoveNode,
    isDescendant,
    validateTree,
    embedTreeInPages,
    ensureVirtualRoot,
    getDefaultActiveNodeId,
    getTreeOperationNodeIds,
    isVirtualNode,
    updateTreePageIndices,
    removeTreeFromComment,
} from '../lib/fumen/tree_utils';
import { OperationTask, toInsertPageTask, toPrimitivePage, toPage, PrimitivePage } from '../history_task';
import { generateKey } from '../lib/random';
import { Page } from '../lib/fumen/types';
import { Field } from '../lib/fumen/field';
import {
    Pages,
    PageFieldOperation,
    materializePageComments,
    recomputeQuizFlags,
    resolvePageCommentSnapshot,
    resolvePageCommentText,
} from '../lib/pages';
import { Quiz } from '../lib/fumen/quiz';
import { persistViewSettings } from './view_settings';
import { Screens } from '../lib/enums';
import { clonePageInternal } from '../lib/page_internal';

// ============================================================================
// Helpers for root reparenting
// ============================================================================

/**
 * Re-root the tree by promoting the old root's first child.
 * The promoted child becomes the new root, and the old root's other children
 * are re-parented under the new root. The old root is left detached (no parent/children).
 * Returns null when re-rooting is not possible (no root or no children).
 */
const rerootByFirstChild = (tree: SerializedTree): { tree: SerializedTree; newRootId: TreeNodeId } | null => {
    if (!tree.rootId) return null;
    const oldRoot = findNode(tree, tree.rootId);
    if (!oldRoot || oldRoot.childrenIds.length === 0) return null;

    const [newRootId, ...siblingIds] = oldRoot.childrenIds;
    const updatedNodes = tree.nodes.map((node) => {
        // New root: no parent, siblings become its children (prepend to keep sibling order)
        if (node.id === newRootId) {
            return {
                ...node,
                parentId: null,
                childrenIds: [...siblingIds, ...node.childrenIds],
            };
        }

        // Siblings: re-parent under new root
        if (siblingIds.includes(node.id)) {
            return {
                ...node,
                parentId: newRootId,
            };
        }

        // Old root: detach children, parent set later when attaching
        if (node.id === tree.rootId) {
            return {
                ...node,
                parentId: null,
                childrenIds: [],
            };
        }

        return node;
    });

    return {
        newRootId,
        tree: {
            ...tree,
            nodes: updatedNodes,
            rootId: newRootId,
        },
    };
};

/**
 * Detach a node while leaving its children in place (re-parented to old parent).
 * Source node becomes detached (parent = null, children = []).
 */
const detachNodeLeavingChildren = (tree: SerializedTree, sourceId: TreeNodeId): SerializedTree => {
    const sourceNode = findNode(tree, sourceId);
    if (!sourceNode) return tree;

    const oldParentId = sourceNode.parentId;
    const sourceChildren = [...sourceNode.childrenIds];

    // If source is root node, first child becomes new root
    let newRootId = tree.rootId;
    if (oldParentId === null && sourceChildren.length > 0) {
        newRootId = sourceChildren[0];
    }

    const updatedNodes = tree.nodes.map((node) => {
        // Remove source from old parent's children, replace with source's children
        if (oldParentId !== null && node.id === oldParentId) {
            const sourceIndex = node.childrenIds.indexOf(sourceId);
            if (sourceIndex === -1) return node;
            const newChildrenIds = [...node.childrenIds];
            newChildrenIds.splice(sourceIndex, 1, ...sourceChildren);
            return {
                ...node,
                childrenIds: newChildrenIds,
            };
        }

        // Detach source: parent null, children cleared
        if (node.id === sourceId) {
            return {
                ...node,
                parentId: null,
                childrenIds: [],
            };
        }

        // Update source's children to point to old parent (or become root children if source was root)
        if (sourceChildren.includes(node.id)) {
            if (oldParentId === null && node.id === sourceChildren[0]) {
                return {
                    ...node,
                    parentId: null,
                };
            }
            if (oldParentId === null) {
                return {
                    ...node,
                    parentId: sourceChildren[0],
                };
            }
            return {
                ...node,
                parentId: oldParentId,
            };
        }

        return node;
    });

    // If source was root and had children, update new root's children
    if (oldParentId === null && sourceChildren.length > 1) {
        const newRoot = updatedNodes.find(n => n.id === sourceChildren[0]);
        if (newRoot) {
            const otherChildren = sourceChildren.slice(1);
            const index = updatedNodes.indexOf(newRoot);
            updatedNodes[index] = {
                ...newRoot,
                childrenIds: [...otherChildren, ...newRoot.childrenIds],
            };
        }
    }

    return {
        ...tree,
        nodes: updatedNodes,
        rootId: newRootId,
    };
};

/**
 * Attach a detached node (source) under target with insert/branch semantics.
 * Assumes source is not currently in the target's subtree (cycle-free).
 */
const attachDetachedNodeToTarget = (
    tree: SerializedTree,
    sourceId: TreeNodeId,
    targetId: TreeNodeId,
    buttonType: 'insert' | 'branch',
): SerializedTree => {
    const sourceNode = findNode(tree, sourceId);
    const targetNode = findNode(tree, targetId);
    if (!sourceNode || !targetNode) return tree;

    const updatedNodes = tree.nodes.map((node) => {
        // Update target children
        if (node.id === targetId) {
            if (buttonType === 'insert') {
                const rest = node.childrenIds.slice(1);
                return {
                    ...node,
                    childrenIds: [sourceId, ...rest],
                };
            }
            // branch: append
            return {
                ...node,
                childrenIds: [...node.childrenIds, sourceId],
            };
        }

        // Update source parent/children
        if (node.id === sourceId) {
            if (buttonType === 'insert') {
                const firstChild = targetNode.childrenIds[0];
                return {
                    ...node,
                    parentId: targetId,
                    childrenIds: firstChild ? [firstChild] : [],
                };
            }
            return {
                ...node,
                parentId: targetId,
                // branch: leave existing children as-is (should be empty after reroot)
            };
        }

        // Update target's old first child parent when insert
        if (buttonType === 'insert') {
            const firstChild = targetNode.childrenIds[0];
            if (firstChild && node.id === firstChild) {
                return {
                    ...node,
                    parentId: sourceId,
                };
            }
        }

        return node;
    });

    return {
        ...tree,
        nodes: updatedNodes,
    };
};

// ============================================================================
// Action Interface
// ============================================================================

export interface TreeOperationActions {
    // Mode toggles
    toggleTreeMode: () => action;
    setAddMode: (data: { mode: AddMode }) => action;
    setTreeViewMode: (data: { mode: TreeViewMode }) => action;
    setTreeViewScale: (data: { scale: number }) => action;
    normalizeTreePageOrder: () => action;
    ackTreeAutoFocus: () => action;

    // Tree navigation
    activateTreeNode: (data: { nodeId: TreeNodeId }) => action;
    selectTreeNode: (data: { nodeId: TreeNodeId }) => action;

    // Tree operations with history support
    addBranchFromCurrentNode: (data?: { parentNodeId?: TreeNodeId }) => action;
    forkSevenBagGrayInputPage: () => action;
    addRootFromCurrentNode: () => action;
    insertNodeAfterCurrent: (data?: { parentNodeId?: TreeNodeId }) => action;
    copyTreeNode: (data: { nodeId: TreeNodeId }) => action;
    removeCurrentTreeNode: (data?: { removeDescendants?: boolean }) => action;
    removeTreeNode: (data: { nodeId: TreeNodeId }) => action;

    // Add page respecting tree mode
    addPageInTreeMode: (data?: { parentNodeId?: TreeNodeId }) => action;
    addColdClearBranches: (data: {
        parentNodeId: TreeNodeId | null;
        pages: Page[];
        focusFirstAdded?: boolean;
        addAsChildChain?: boolean;
    }) => action;

    // Tree initialization and sync
    initializeTreeFromPages: () => action;
    syncTreeWithPages: () => action;

    // Drag operations
    startTreeDrag: (data: { sourceNodeId: TreeNodeId }) => action;
    updateTreeDragTarget: (data: { targetNodeId: TreeNodeId | null }) => action;
    updateTreeDropSlot: (data: { slotIndex: number | null }) => action;
    updateTreeDragButtonTarget: (data: {
        parentNodeId: TreeNodeId | null;
        buttonType: 'insert' | 'branch' | null;
    }) => action;
    endTreeDrag: () => action;
    executeTreeDrop: (data?: { target?: TreeDropTarget | null }) => action;

    // Internal state setters
    setTreeState: (data: Partial<State['tree']>) => action;
}

// ============================================================================
// History Task for Tree Operations
// ============================================================================

export interface TreeOperationSnapshot {
    tree: SerializedTree;
    pages: PrimitivePage[];
    currentIndex: number;
}

/**
 * Create a history task for tree operations
 */
export const toTreeOperationTask = (
    prevSnapshot: TreeOperationSnapshot,
    nextSnapshot: TreeOperationSnapshot,
): OperationTask => {
    // Pages without #TREE= normally keep the current tree (page-only tasks run in Tree mode too),
    // so a treeless snapshot says explicitly that restoring it turns Tree mode off.
    return {
        replay: (pages: Page[]) => {
            return {
                pages: nextSnapshot.pages.map(toPage),
                index: nextSnapshot.currentIndex,
                treeDisabled: nextSnapshot.tree.rootId === null,
            };
        },
        revert: (pages: Page[]) => {
            return {
                pages: prevSnapshot.pages.map(toPage),
                index: prevSnapshot.currentIndex,
                treeDisabled: prevSnapshot.tree.rootId === null,
            };
        },
        fixed: false,
        key: generateKey(),
    };
};

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get current tree from state, creating one if needed
 */
const getOrCreateTree = (state: State): SerializedTree => {
    if (state.tree.nodes.length > 0 && state.tree.rootId) {
        return ensureVirtualRoot({
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        });
    }
    return createTreeFromPages(state.fumen.pages);
};

/**
 * Get current node from tree based on current page index
 * @param overrideNodeId Optional node ID to use instead of activeNodeId
 */
const getCurrentNode = (state: State, overrideNodeId?: TreeNodeId): TreeNode | undefined => {
    const tree = getOrCreateTree(state);

    // First try override node ID
    if (overrideNodeId) {
        const node = findNode(tree, overrideNodeId);
        if (node && !isVirtualNode(node)) return node;
    }

    // Then try activeNodeId
    if (state.tree.activeNodeId) {
        const node = findNode(tree, state.tree.activeNodeId);
        if (node && !isVirtualNode(node)) return node;
    }

    // Fall back to current page index
    return findNodeByPageIndex(tree, state.fumen.currentIndex);
};

const collectRemovedPageIndices = (
    tree: SerializedTree,
    nodeIds: TreeNodeId[],
    pagesLength: number,
): number[] => {
    const indices = new Set<number>();
    nodeIds.forEach((nodeId) => {
        const node = findNode(tree, nodeId);
        if (node && node.pageIndex >= 0 && node.pageIndex < pagesLength) {
            indices.add(node.pageIndex);
        }
    });
    return Array.from(indices).sort((a, b) => b - a);
};

export const removePagesByIndices = (pages: Page[], removedIndices: number[]): Page[] => {
    if (removedIndices.length === 0) return pages;
    // Pages mutates page indexes and refs in place. Work on detached pages so a tree
    // operation cannot leak intermediate ref updates back into state.fumen.pages.
    const pagesObj = new Pages(pages.map(page => toPage(toPrimitivePage(page))));
    const sortedIndices = [...removedIndices].sort((a, b) => b - a);
    sortedIndices.forEach((index) => {
        if (index >= 0 && index < pagesObj.pages.length) {
            const currentPage = pagesObj.pages[index];
            const nextPageIndex = index + 1;
            const nextPage = pagesObj.pages[nextPageIndex];

            // Preserve the boundary state before removing a page from the linear
            // fumen replay span. Later ref pages can then replay from this key page.
            if (nextPage !== undefined) {
                if (nextPage.field.obj === undefined) {
                    pagesObj.toKeyPage(nextPageIndex);
                }
                if (nextPage.comment.ref !== undefined) {
                    pagesObj.freezeComment(nextPageIndex);
                }
                if (index === 0) {
                    nextPage.flags.colorize = currentPage.flags.colorize;
                }
            }

            pagesObj.deletePage(index, index + 1);
        }
    });
    return pagesObj.pages;
};

const getQuizPageIndicesAffectedByRemoval = (
    pages: Page[],
    removedIndices: number[],
): Set<number> => {
    const removed = new Set(removedIndices);
    const pagesWithQuizFlags = recomputeQuizFlags(pages);

    return new Set(
        pagesWithQuizFlags
            .filter(page => page.flags.quiz
                && page.comment.ref !== undefined
                && !removed.has(page.index)
                && removedIndices.some(index => page.comment.ref! <= index && index <= page.index))
            .map(page => page.index),
    );
};

const shiftTreeForRemovedPages = (tree: SerializedTree, removedIndices: number[]): SerializedTree => {
    let updatedTree = tree;
    const sortedIndices = [...removedIndices].sort((a, b) => b - a);
    sortedIndices.forEach((index) => {
        updatedTree = removePageFromTree(updatedTree, index);
    });
    return updatedTree;
};

const resolveActiveNodeId = (
    tree: SerializedTree,
    preferredNodeId: TreeNodeId | null,
): TreeNodeId | null => {
    const preferredNode = preferredNodeId ? findNode(tree, preferredNodeId) : undefined;
    if (preferredNode && !isVirtualNode(preferredNode)) {
        return preferredNode.id;
    }
    return getDefaultActiveNodeId(tree);
};

/**
 * Create snapshot for history
 * Embeds tree data into pages so it can be restored on undo/redo
 */
export const createSnapshot = (
    tree: SerializedTree,
    pages: Page[],
    currentIndex: number,
): TreeOperationSnapshot => {
    // Embed tree data into pages for restoration on undo/redo
    const pagesWithTree = embedTreeInPages(pages, tree, true);
    return {
        currentIndex,
        tree,
        pages: pagesWithTree.map(toPrimitivePage),
    };
};

// A snapshot of pages with Tree mode off. toTreeOperationTask restores it with the tree disabled.
export const createTreelessSnapshot = (pages: Page[], currentIndex: number): TreeOperationSnapshot => ({
    currentIndex,
    tree: { nodes: [], rootId: null, version: 1 },
    pages: pages.map(toPrimitivePage),
});

export const rebuildPageRefsForOrder = (
    pages: Page[],
    originalPages: Page[],
    originalFirstPageColorize: boolean,
): Page[] => {
    const oldIndexToNewIndex = new Map<number, number>();
    pages.forEach((page, newIndex) => {
        oldIndexToNewIndex.set(page.index, newIndex);
    });

    const originalPagesObj = new Pages(originalPages);
    const originalFields = new Map<number, Field>();
    const originalComments = new Map<number, string>();
    originalPages.forEach((page) => {
        originalFields.set(page.index, originalPagesObj.getField(page.index, PageFieldOperation.None));
        try {
            originalComments.set(page.index, resolvePageCommentText(originalPages, page.index));
        } catch (e) {
            if (page.comment.text !== undefined) {
                originalComments.set(page.index, page.comment.text);
            }
        }
    });

    const newPages = pages.map((page, newIndex) => {
        const newPage = { ...page, index: newIndex };

        if (newIndex === 0) {
            newPage.flags = {
                ...page.flags,
                colorize: originalFirstPageColorize,
            };
        }

        if (page.field.ref !== undefined) {
            const mappedRef = oldIndexToNewIndex.get(page.field.ref);
            if (mappedRef !== undefined && mappedRef < newIndex) {
                // A ref replays every page in its span. If reordering changes that span,
                // materialize the field so later edits to newly inserted pages cannot leak in.
                const originalReferenceSpan = originalPages
                    .slice(page.field.ref, page.index + 1)
                    .map(originalPage => originalPage.index);
                const reorderedReferenceSpan = pages
                    .slice(mappedRef, newIndex + 1)
                    .map(reorderedPage => reorderedPage.index);
                const referenceSpanPreserved = originalReferenceSpan.length === reorderedReferenceSpan.length
                    && originalReferenceSpan.every((oldIndex, position) => (
                        oldIndex === reorderedReferenceSpan[position]
                    ));

                if (referenceSpanPreserved) {
                    newPage.field = { ...page.field, ref: mappedRef };
                } else {
                    newPage.field = {
                        obj: originalFields.get(page.index)?.copy() ?? new Field({}),
                    };
                }
            } else {
                let resolvedField: Field | undefined;
                let refIndex: number | undefined = page.field.ref;
                while (refIndex !== undefined) {
                    const refPage = pages.find(p => oldIndexToNewIndex.get(p.index) !== undefined &&
                        p.index === refIndex);
                    if (refPage && refPage.field.obj) {
                        resolvedField = refPage.field.obj.copy();
                        break;
                    }
                    refIndex = refPage?.field.ref;
                }
                newPage.field = resolvedField ? { obj: resolvedField } : { obj: new Field({}) };
            }
        }

        return newPage;
    });

    newPages.forEach((page, newIndex) => {
        const originalField = originalFields.get(pages[newIndex].index);
        if (!originalField) return;

        try {
            const currentField = new Pages(newPages).getField(newIndex, PageFieldOperation.None);
            if (currentField.equals(originalField)) return;
        } catch (e) {
            // A reordered ref can point to a page that no longer carries a direct field object.
        }

        newPages[newIndex] = {
            ...page,
            field: { obj: originalField.copy() },
        };
    });

    // The fumen format stores no comment-ref target: a page without its own comment
    // inherits the nearest preceding one, replaying quiz operations from there. Point
    // every inheriting page at that page, or give it its own text when the inherited
    // comment would differ from what the page showed before the reorder.
    let lastOwnCommentIndex = -1;
    let runStart = 0;
    for (let newIndex = 0; newIndex < newPages.length; newIndex += 1) {
        const oldIndex = pages[newIndex].index;
        if (newIndex > 0 && oldIndex !== pages[newIndex - 1].index + 1) {
            runStart = newIndex;
        }

        const current = newPages[newIndex];
        if (current.comment.text !== undefined) {
            lastOwnCommentIndex = newIndex;
            continue;
        }

        const withComment = (comment: Page['comment'], quiz: boolean): Page => ({
            ...current,
            comment,
            flags: { ...current.flags, quiz },
        });
        const originalText = originalComments.get(oldIndex) ?? '';

        if (lastOwnCommentIndex >= 0) {
            const source = newPages[lastOwnCommentIndex];
            const inheritsQuiz = Quiz.isQuizComment(source.comment.text ?? '');
            newPages[newIndex] = withComment({ ref: lastOwnCommentIndex }, inheritsQuiz);

            // An untouched run back to the same source replays exactly as before.
            const originalRef = pages[newIndex].comment.ref;
            const sourceMovedTogether = originalRef !== undefined
                && newIndex - (oldIndex - originalRef) === lastOwnCommentIndex
                && runStart <= lastOwnCommentIndex;
            if (sourceMovedTogether) {
                continue;
            }

            const inheritedText = inheritsQuiz
                ? resolvePageCommentText(newPages, newIndex)
                : source.comment.text;
            if (inheritedText === originalText) {
                continue;
            }
        }

        newPages[newIndex] = withComment({ text: originalText }, Quiz.isQuizComment(originalText));
        lastOwnCommentIndex = newIndex;
    }

    return recomputeQuizFlags(newPages);
};

export const normalizeTreeAndPages = (
    tree: SerializedTree,
    pages: Page[],
    currentIndex: number,
    activeNodeId?: TreeNodeId | null,
): { tree: SerializedTree; pages: Page[]; currentIndex: number; changed: boolean } => {
    const normalizedPages = recomputeQuizFlags(pages);
    if (normalizedPages.length <= 1) {
        return { tree, currentIndex, pages: normalizedPages, changed: false };
    }

    const dfsIndices = flattenTreeToPageIndices(tree)
        .filter(index => index >= 0 && index < normalizedPages.length);
    const seen = new Set<number>();
    const order: number[] = [];
    dfsIndices.forEach((index) => {
        if (!seen.has(index)) {
            seen.add(index);
            order.push(index);
        }
    });
    for (let i = 0; i < normalizedPages.length; i += 1) {
        if (!seen.has(i)) {
            order.push(i);
        }
    }

    const isIdentityOrder = order.every((index, position) => index === position);
    if (isIdentityOrder) {
        return { tree, currentIndex, pages: normalizedPages, changed: false };
    }

    const indexMap = new Map<number, number>();
    order.forEach((oldIndex, newIndex) => {
        indexMap.set(oldIndex, newIndex);
    });

    const reorderedPages = order.map(oldIndex => normalizedPages[oldIndex]);
    const originalFirstPageColorize = normalizedPages[0]?.flags.colorize ?? true;
    const newPages = rebuildPageRefsForOrder(
        reorderedPages,
        normalizedPages,
        originalFirstPageColorize,
    );

    const newTree = updateTreePageIndices(tree, indexMap);
    const activeNode = activeNodeId ? findNode(newTree, activeNodeId) : undefined;
    const nextCurrentIndex = activeNode?.pageIndex
        ?? indexMap.get(currentIndex)
        ?? 0;

    return {
        tree: newTree,
        pages: newPages,
        currentIndex: nextCurrentIndex,
        changed: true,
    };
};

const clonePageForAppend = (page: Page, index: number): Page => {
    const clonedField = page.field.obj !== undefined
        ? { obj: page.field.obj.copy() }
        : page.field.ref !== undefined
            ? { ref: page.field.ref }
            : { obj: new Field({}) };
    const clonedComment = page.comment.text !== undefined
        ? { text: page.comment.text }
        : page.comment.ref !== undefined
            ? { ref: page.comment.ref }
            : { text: '' };

    const quiz = clonedComment.text !== undefined && Quiz.isQuizComment(clonedComment.text);
    return {
        ...page,
        index,
        internal: clonePageInternal(page.internal),
        field: clonedField,
        comment: clonedComment,
        flags: { ...page.flags, quiz },
        piece: page.piece !== undefined ? {
            type: page.piece.type,
            rotation: page.piece.rotation,
            coordinate: {
                ...page.piece.coordinate,
            },
        } : undefined,
    };
};

// text/refをどちらも持たないページへrefを張るとPages.getDescriptionが
// 'Unexpected comment'で落ちるため、参照元が実体を持つときだけrefにする。
const inheritComment = (source: Page, sourceIndex: number, commentText: string): {
    comment: Page['comment'];
    quiz: boolean;
} => {
    if (Quiz.isQuizComment(commentText)) {
        return { comment: { text: commentText }, quiz: true };
    }
    if (source.comment.ref !== undefined) {
        return { comment: { ref: source.comment.ref }, quiz: false };
    }
    if (source.comment.text !== undefined) {
        return { comment: { ref: sourceIndex }, quiz: false };
    }
    return { comment: {}, quiz: false };
};

const createSevenBagGrayWorkspacePage = (state: State): Page | undefined => {
    const sourceIndex = state.fumen.currentIndex;
    const source = state.fumen.pages[sourceIndex];
    if (source === undefined) return undefined;

    const field = new Pages(state.fumen.pages).getField(sourceIndex, PageFieldOperation.Command);
    const internal = {
        ...clonePageInternal(source.internal),
        sevenBagGrayWorkspace: true,
    };
    return {
        internal,
        index: state.fumen.pages.length,
        field: { obj: field.copy() },
        piece: source.piece === undefined ? undefined : {
            type: source.piece.type,
            rotation: source.piece.rotation,
            coordinate: { ...source.piece.coordinate },
        },
        comment: { ...source.comment },
        flags: { ...source.flags },
    };
};

interface TreeCommitInput {
    prevSnapshot: TreeOperationSnapshot;
    tree: SerializedTree;             // transformed (pre-normalize) tree
    pages: Page[];                    // transformed (pre-normalize) pages
    currentIndex: number;             // passed to normalizeTreeAndPages
    activeNodeId: TreeNodeId | null;  // passed to normalize and used for the result state
    resetDragState?: boolean;         // executeTreeDrop callers only
}

/**
 * Shared "normalize -> snapshot -> history task -> commit" sequence used by
 * tree-mutating actions. Callers pass the pre-normalize tree/pages so the
 * normalize step (and its DFS-order side effects on currentIndex) happens
 * exactly once here.
 */
const getTreeDropTargetFromDragState = (dragState: TreeDragState): TreeDropTarget | null => {
    if (dragState.targetButtonParentId !== null && dragState.targetButtonType !== null) {
        return { kind: 'button', nodeId: dragState.targetButtonParentId, type: dragState.targetButtonType };
    }
    return dragState.dropSlotIndex !== null ? { kind: 'lane', slotIndex: dragState.dropSlotIndex } : null;
};

const commitTreeOperation = (state: State, input: TreeCommitInput): NextState => {
    const normalized = normalizeTreeAndPages(input.tree, input.pages, input.currentIndex, input.activeNodeId);
    const nextSnapshot = createSnapshot(normalized.tree, normalized.pages, normalized.currentIndex);
    const task = toTreeOperationTask(input.prevSnapshot, nextSnapshot);
    const { mementoActions } = require('./memento');

    // Apply the result before registering the task: registerHistoryTask schedules the
    // autosave from the state it receives, so the other order stores the pre-operation tree.
    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: normalized.pages,
                maxPage: normalized.pages.length,
                currentIndex: normalized.currentIndex,
            },
            tree: {
                ...state.tree,
                nodes: normalized.tree.nodes,
                rootId: normalized.tree.rootId,
                activeNodeId: input.activeNodeId,
                ...(input.resetDragState ? { dragState: initialTreeDragState } : {}),
            },
        }),
        mementoActions.registerHistoryTask({ task }),
        actions.reopenCurrentPage(),
    ]);
};

/**
 * Shared node-removal path used by removeTreeNode / removeCurrentTreeNode.
 * Removes the selected operation scope together with the matching pages.
 * Returns undefined without touching state when the removal would delete every page.
 */
const removeTreeNodeById = (
    state: State,
    tree: SerializedTree,
    nodeId: TreeNodeId,
    scope: TreeOperationScope,
): NextState => {
    const node = findNode(tree, nodeId);
    if (!node || isVirtualNode(node)) return undefined;
    if (!canDeleteNode(tree, nodeId, scope, state.fumen.pages.length)) return undefined;

    const nodeIdsToRemove = getTreeOperationNodeIds(tree, nodeId, scope);
    const removedPageIndices = collectRemovedPageIndices(tree, nodeIdsToRemove, state.fumen.pages.length);
    if (removedPageIndices.length === 0 || removedPageIndices.length >= state.fumen.pages.length) {
        return undefined;
    }

    const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);
    const pagesWithQuizFlags = recomputeQuizFlags(state.fumen.pages);
    const affectedQuizPageIndices = getQuizPageIndicesAffectedByRemoval(
        pagesWithQuizFlags,
        removedPageIndices,
    );
    const pagesWithMaterializedQuiz = materializePageComments(pagesWithQuizFlags, affectedQuizPageIndices);
    const prunedTree = scope === 'descendants'
        ? node.childrenIds.reduce(
            (currentTree, childId) => removeNode(currentTree, childId, true),
            tree,
        )
        : removeNode(tree, nodeId, scope === 'subtree');
    const newPages = removePagesByIndices(pagesWithMaterializedQuiz, removedPageIndices);
    const shiftedTree = shiftTreeForRemovedPages(prunedTree, removedPageIndices);

    const activeNodeId = state.tree.activeNodeId;
    const activeRemoved = activeNodeId === null || nodeIdsToRemove.includes(activeNodeId);
    const preferredActiveNodeId = activeRemoved
        ? scope === 'descendants' ? node.id : node.parentId
        : activeNodeId;
    const nextActiveNodeId = resolveActiveNodeId(shiftedTree, preferredActiveNodeId);
    const nextActiveNode = nextActiveNodeId ? findNode(shiftedTree, nextActiveNodeId) : undefined;

    return commitTreeOperation(state, {
        prevSnapshot,
        tree: shiftedTree,
        pages: newPages,
        currentIndex: nextActiveNode?.pageIndex ?? 0,
        activeNodeId: nextActiveNodeId,
    });
};

// ============================================================================
// Action Implementations
// ============================================================================

// Both tree navigation actions update the same state. Their user-visible
// difference is intentionally owned by the view that decides whether to
// reopen the editor or only jump to the linked page.
const selectTreeNodeState = (nodeId: TreeNodeId) => (state: State): NextState => {
    const tree = getOrCreateTree(state);
    const node = findNode(tree, nodeId);

    if (!node || isVirtualNode(node)) return undefined;

    return {
        tree: {
            ...state.tree,
            activeNodeId: nodeId,
        },
        fumen: {
            ...state.fumen,
            currentIndex: node.pageIndex,
        },
    };
};

// Tree operations may replace pages, change their order, or switch the editor to a
// different page. Commit the editor's transient state first so selection previews, COMP
// results, and comments cannot be lost or leak into the target page.
// Full-screen List/Tree views have no editable field to settle. Keeping their
// existing action path intact also preserves their tree-history semantics.
const isEditorScreen = (state: State): boolean => state.mode === undefined || state.mode.screen === Screens.Editor;

const withSettledEditorPage = (operation: action) => (state: State): NextState => {
    if (!isEditorScreen(state)) {
        return operation(state);
    }
    const settled = sequence(state, [
        actions.commitRectSelection(),
        actions.removeUnsettledItems(),
        actions.commitCommentText(),
    ]);
    const result = operation({ ...state, ...settled });
    if (result === undefined && Object.keys(settled).length === 0) {
        return undefined;
    }
    return { ...settled, ...result };
};

// openPage drops the rectangle selection and other page-local editor state only while
// currentIndex still points at the page being left, so it must run before currentIndex moves.
const openTreeNodePage = (nodeId: TreeNodeId) => (state: State): NextState => {
    const node = findNode(getOrCreateTree(state), nodeId);
    if (!node || isVirtualNode(node)) return undefined;
    return sequence(state, [
        actions.openPage({ index: node.pageIndex }),
        selectTreeNodeState(nodeId),
    ]);
};

export const treeOperationActions: Readonly<TreeOperationActions> = {
    /**
     * Toggle tree mode on/off
     */
    toggleTreeMode: () => (state): NextState => {
        const newEnabled = !state.tree.enabled;

        if (newEnabled) {
            // Initialize tree from pages if not already done
            const tree = createTreeFromPages(state.fumen.pages);
            const currentNode = findNodeByPageIndex(tree, state.fumen.currentIndex);
            const { saveToMemento } = require('./memento');
            // Enabling is not an undo step, but autosave embeds #TREE= only while the tree is
            // enabled, so save now or a reload restores the pages with Tree mode off.
            return sequence(state, [
                () => ({
                    tree: {
                        ...state.tree,
                        enabled: true,
                        nodes: tree.nodes,
                        rootId: tree.rootId,
                        activeNodeId: currentNode?.id ?? null,
                    },
                    listView: {
                        ...state.listView,
                        dragState: {
                            draggingIndex: null,
                            dropTargetIndex: null,
                        },
                    },
                }),
                saveToMemento,
            ]);
        }

        // Disable tree mode: register history so undo can restore the tree
        const tree = getOrCreateTree(state);
        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

        // Remove #TREE= from comments
        const cleanedPages = recomputeQuizFlags(state.fumen.pages.map((page, index) => {
            if (index === 0 && page.comment.text !== undefined) {
                const cleanComment = removeTreeFromComment(page.comment.text);
                if (cleanComment !== page.comment.text) {
                    return { ...page, comment: { text: cleanComment } };
                }
            }
            return page;
        }));

        const nextSnapshot = createTreelessSnapshot(cleanedPages, state.fumen.currentIndex);
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);
        const { mementoActions } = require('./memento');

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: cleanedPages,
                },
                tree: {
                    ...state.tree,
                    enabled: false,
                    nodes: [],
                    rootId: null,
                    activeNodeId: null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    },

    /**
     * Set add mode (Branch or Insert)
     */
    setAddMode: ({ mode }) => (state): NextState => {
        return {
            tree: {
                ...state.tree,
                addMode: mode,
            },
        };
    },

    /**
     * Set view mode (List or Tree)
     */
    setTreeViewMode: ({ mode }) => (state): NextState => {
        if (mode === TreeViewMode.Tree) {
            return sequence(state, [
                () => ({
                    tree: {
                        ...state.tree,
                        viewMode: mode,
                        autoFocusPending: true,
                    },
                }),
                treeOperationActions.normalizeTreePageOrder(),
            ]);
        }

        return {
            tree: {
                ...state.tree,
                viewMode: mode,
            },
        };
    },

    /**
     * Set zoom scale for tree view
     */
    setTreeViewScale: ({ scale }) => (state): NextState => {
        const clampedScale = Math.max(TREE_VIEW_SCALE_RANGE.min, Math.min(TREE_VIEW_SCALE_RANGE.max, scale));
        return {
            tree: {
                ...state.tree,
                scale: clampedScale,
            },
        };
    },

    normalizeTreePageOrder: () => (state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const pages = state.fumen.pages;
        const normalized = normalizeTreeAndPages(tree, pages, state.fumen.currentIndex, state.tree.activeNodeId);
        if (!normalized.changed) return undefined;

        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);
        const nextSnapshot = createSnapshot(normalized.tree, normalized.pages, normalized.currentIndex);
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);
        const { mementoActions } = require('./memento');

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: normalized.pages,
                    maxPage: normalized.pages.length,
                    currentIndex: normalized.currentIndex,
                },
                tree: {
                    ...state.tree,
                    nodes: normalized.tree.nodes,
                    rootId: normalized.tree.rootId,
                    activeNodeId: state.tree.activeNodeId,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
            actions.reopenCurrentPage(),
        ]);
    },

    /**
     * Acknowledge auto-focus completion for tree view
     */
    ackTreeAutoFocus: () => (state): NextState => ({
        tree: {
            ...state.tree,
            autoFocusPending: false,
        },
    }),

    /** Select a tree node and synchronize the current editor page. */
    activateTreeNode: ({ nodeId }) => withSettledEditorPage(openTreeNodePage(nodeId)),

    /** Select a tree node and navigate to its page. */
    selectTreeNode: ({ nodeId }) => withSettledEditorPage(openTreeNodePage(nodeId)),

    /**
     * Add a branch from the current node
     * Creates a new page that references the current page's field
     */
    addBranchFromCurrentNode: (data = {}) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const currentNode = getCurrentNode(state, data.parentNodeId);

        if (!currentNode) return undefined;

        // Create previous snapshot for history
        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

        // Get current page data using Pages helper to resolve refs
        const currentPage = state.fumen.pages[currentNode.pageIndex];
        const pagesObj = new Pages(state.fumen.pages);
        const newPageIndex = state.fumen.pages.length;

        // Get actual field by resolving refs with line clear applied (PageFieldOperation.All)
        // This applies line clear when lock flag is ON, same as editor's + button
        const resolvedField = pagesObj.getField(currentNode.pageIndex, PageFieldOperation.All);
        const newField = resolvedField.copy();
        if (state.tree.grayAfterLineClear) {
            newField.convertToGray();
        }

        // Create new page with actual field data (not ref) to avoid quiz resolution issues
        // Preserve lock flag from parent page
        const commentText = resolvePageCommentSnapshot(state.fumen.pages, currentNode.pageIndex, 'after');
        const { comment, quiz } = inheritComment(currentPage, currentNode.pageIndex, commentText);
        const newPage: Page = {
            comment,
            index: newPageIndex,
            field: { obj: newField },
            flags: { ...currentPage.flags, quiz },
        };

        // Add branch to tree
        const { tree: newTree, newNodeId } = addBranchNode(tree, currentNode.id, newPageIndex);

        // Create new pages array
        const newPages = [...state.fumen.pages, newPage];

        return commitTreeOperation(state, {
            prevSnapshot,
            tree: newTree,
            pages: newPages,
            currentIndex: newPageIndex,
            activeNodeId: newNodeId,
        });
    }),

    /**
     * INPUT + 7bag gray must not settle a page which has later dependents.
     * Fork an independent pre-placement workspace; in tree mode it is a child branch.
     */
    forkSevenBagGrayInputPage: () => withSettledEditorPage((state): NextState => {
        const workspace = createSevenBagGrayWorkspacePage(state);
        if (workspace === undefined) return undefined;

        if (!state.tree.enabled) {
            const insertIndex = state.fumen.pages.length;
            const pages = [...state.fumen.pages, workspace];
            const task = toInsertPageTask(insertIndex, [toPrimitivePage(workspace)], state.fumen.currentIndex);
            return sequence(state, [
                () => ({
                    fumen: {
                        ...state.fumen,
                        pages,
                        maxPage: pages.length,
                        currentIndex: insertIndex,
                    },
                }),
                actions.registerHistoryTask({ task }),
                actions.reopenCurrentPage(),
            ]);
        }

        const tree = getOrCreateTree(state);
        const currentNode = findNodeByPageIndex(tree, state.fumen.currentIndex);
        if (currentNode === undefined) return undefined;
        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);
        const { tree: nextTree, newNodeId } = addBranchNode(tree, currentNode.id, workspace.index);
        return commitTreeOperation(state, {
            prevSnapshot,
            tree: nextTree,
            pages: [...state.fumen.pages, workspace],
            currentIndex: workspace.index,
            activeNodeId: newNodeId,
        });
    }),

    /**
     * Add a new top-level page under the virtual root
     */
    addRootFromCurrentNode: () => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        if (!tree.rootId) return undefined;

        const currentNode = getCurrentNode(state);
        if (!currentNode) return undefined;

        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

        const newPageIndex = state.fumen.pages.length;

        const currentPage = state.fumen.pages[currentNode.pageIndex];
        const newPage: Page = {
            index: newPageIndex,
            field: { obj: new Field({}) },
            comment: { text: '' },
            flags: {
                ...currentPage.flags,
                lock: true,
                mirror: false,
                rise: false,
                quiz: false,
            },
        };

        const { tree: newTree, newNodeId } = addBranchNode(tree, tree.rootId, newPageIndex);
        const newPages = [...state.fumen.pages, newPage];

        return commitTreeOperation(state, {
            prevSnapshot,
            tree: newTree,
            pages: newPages,
            currentIndex: newPageIndex,
            activeNodeId: newNodeId,
        });
    }),

    addColdClearBranches: ({
        parentNodeId,
        pages,
        focusFirstAdded = false,
        addAsChildChain = false,
    }) => withSettledEditorPage((state): NextState => {
        if (pages.length === 0 || state.tree.enabled !== (parentNodeId !== null)) return undefined;

        // A search does not enable Tree. Create it only on import, in the same undo step.
        const tree = state.tree.enabled ? getOrCreateTree(state) : createTreeFromPages(state.fumen.pages);
        const parentNode = parentNodeId === null
            ? findNodeByPageIndex(tree, state.fumen.currentIndex) : findNode(tree, parentNodeId);
        if (!parentNode || isVirtualNode(parentNode)) return undefined;

        const prevSnapshot = state.tree.enabled
            ? createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex)
            : createTreelessSnapshot(state.fumen.pages, state.fumen.currentIndex);

        let newTree = tree;
        const newPages = [...state.fumen.pages];
        let firstAddedNodeId: TreeNodeId | null = null;
        let currentParentId = parentNode.id;

        pages.forEach((page) => {
            const newPageIndex = newPages.length;
            newPages.push(clonePageForAppend(page, newPageIndex));
            const added = addBranchNode(newTree, currentParentId, newPageIndex);
            newTree = added.tree;
            if (!firstAddedNodeId) {
                firstAddedNodeId = added.newNodeId;
            }
            if (addAsChildChain) {
                currentParentId = added.newNodeId;
            }
        });

        const preferredActiveNodeId = focusFirstAdded && firstAddedNodeId
            ? firstAddedNodeId
            : state.tree.activeNodeId;
        // Resolved against the pre-normalize tree: normalize only renumbers pageIndex values,
        // it never changes node ids/parentage, so this matches resolving against normalized.tree.
        const nextActiveNodeId = resolveActiveNodeId(newTree, preferredActiveNodeId) ?? parentNode.id;

        return commitTreeOperation({
            ...state,
            tree: { ...state.tree, enabled: true },
        }, {
            prevSnapshot,
            tree: newTree,
            pages: newPages,
            currentIndex: findNode(newTree, nextActiveNodeId)?.pageIndex ?? state.fumen.currentIndex,
            activeNodeId: nextActiveNodeId,
        });
    }),

    /**
     * Insert a node after the current node
     * If current node has children: insert between current and first child
     * If current node has no children: simply add as the first child (same visual result as branch)
     */
    insertNodeAfterCurrent: (data = {}) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const currentNode = getCurrentNode(state, data.parentNodeId);

        if (!currentNode) return undefined;

        // If no children, use insertNode which will just add as first child
        // (This is different from branch which adds at the END of children list)

        // Create previous snapshot for history
        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

        // Get current page data using Pages helper to resolve refs
        const currentPage = state.fumen.pages[currentNode.pageIndex];
        const pagesObj = new Pages(state.fumen.pages);
        const newPageIndex = state.fumen.pages.length;

        // Get actual field by resolving refs with line clear applied (PageFieldOperation.All)
        // This applies line clear when lock flag is ON, same as editor's + button
        const resolvedField = pagesObj.getField(currentNode.pageIndex, PageFieldOperation.All);
        const newField = resolvedField.copy();
        if (state.tree.grayAfterLineClear) {
            newField.convertToGray();
        }

        // Create new page with actual field data (not ref) to avoid quiz resolution issues
        // Preserve lock flag from parent page
        const commentText = resolvePageCommentSnapshot(state.fumen.pages, currentNode.pageIndex, 'after');
        const { comment, quiz } = inheritComment(currentPage, currentNode.pageIndex, commentText);
        const newPage: Page = {
            comment,
            index: newPageIndex,
            field: { obj: newField },
            flags: { ...currentPage.flags, quiz },
        };

        // Insert node in tree
        const { tree: newTree, newNodeId } = insertNode(tree, currentNode.id, newPageIndex);

        // Create new pages array
        const newPages = [...state.fumen.pages, newPage];

        return commitTreeOperation(state, {
            prevSnapshot,
            tree: newTree,
            pages: newPages,
            currentIndex: newPageIndex,
            activeNodeId: newNodeId,
        });
    }),

    /**
     * Copy a tree node and create a sibling node with the same page content
     * The new node is added as a sibling directly after the source node
     */
    copyTreeNode: ({ nodeId }) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const sourceNode = findNode(tree, nodeId);

        if (!sourceNode || isVirtualNode(sourceNode)) return undefined;

        // Cannot copy if source has no parent (is effectively root)
        if (!sourceNode.parentId) return undefined;

        // Create previous snapshot for history
        const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

        // Get source page data using Pages helper to resolve refs
        const sourcePage = state.fumen.pages[sourceNode.pageIndex];
        const pagesObj = new Pages(state.fumen.pages);
        const newPageIndex = state.fumen.pages.length;

        // Copy the rendered field state (commands applied) so it matches what users see in tree thumbnails.
        const resolvedField = pagesObj.getField(sourceNode.pageIndex, PageFieldOperation.Command);
        const newField = resolvedField.copy();

        const commentText = resolvePageCommentText(state.fumen.pages, sourceNode.pageIndex);
        const { comment, quiz } = inheritComment(sourcePage, sourceNode.pageIndex, commentText);

        // Create new page with resolved field data
        // Copy all flags from source (including quiz flag - per spec, don't force quiz=false)
        const newPage: Page = {
            comment,
            internal: clonePageInternal(sourcePage.internal),
            index: newPageIndex,
            field: { obj: newField },
            flags: { ...sourcePage.flags, quiz },
            piece: sourcePage.piece !== undefined ? {
                type: sourcePage.piece.type,
                rotation: sourcePage.piece.rotation,
                coordinate: {
                    ...sourcePage.piece.coordinate,
                },
            } : undefined,
        };

        // Add sibling node after source in tree
        const { tree: newTree, newNodeId } = addSiblingNodeAfter(tree, nodeId, newPageIndex);

        // Create new pages array
        const newPages = [...state.fumen.pages, newPage];

        return commitTreeOperation(state, {
            prevSnapshot,
            tree: newTree,
            pages: newPages,
            currentIndex: newPageIndex,
            activeNodeId: newNodeId,
        });
    }),

    /**
     * Remove the current tree node
     */
    removeCurrentTreeNode: (data = { removeDescendants: true }) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const currentNode = getCurrentNode(state);

        if (!currentNode) return undefined;

        const scope: TreeOperationScope = (data.removeDescendants ?? true) ? 'subtree' : 'node';
        return removeTreeNodeById(state, tree, currentNode.id, scope);
    }),

    /**
     * Remove a node specified by ID (permanent delete button).
     * The selected operation scope applies to the node and its descendants.
     */
    removeTreeNode: ({ nodeId }) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const tree = getOrCreateTree(state);
        const node = findNode(tree, nodeId);
        if (!node || isVirtualNode(node)) return undefined;

        return removeTreeNodeById(state, tree, nodeId, state.tree.operationScope ?? 'node');
    }),

    /**
     * Add page respecting current tree mode and add mode setting
     */
    addPageInTreeMode: (data = {}) => (state): NextState => {
        if (!state.tree.enabled) {
            // If tree mode is not enabled, fall back to normal page add
            return undefined;
        }

        if (state.tree.addMode === AddMode.Branch) {
            return treeOperationActions.addBranchFromCurrentNode({ parentNodeId: data.parentNodeId })(state);
        }
        return treeOperationActions.insertNodeAfterCurrent({ parentNodeId: data.parentNodeId })(state);
    },

    /**
     * Initialize tree structure from current pages
     */
    initializeTreeFromPages: () => (state): NextState => {
        const tree = createTreeFromPages(state.fumen.pages);
        const currentNode = findNodeByPageIndex(tree, state.fumen.currentIndex);

        return {
            tree: {
                ...state.tree,
                nodes: tree.nodes,
                rootId: tree.rootId,
                activeNodeId: currentNode?.id ?? null,
            },
        };
    },

    /**
     * Sync tree with pages after external page modifications
     */
    syncTreeWithPages: () => (state): NextState => {
        if (!state.tree.enabled) return undefined;

        // Rebuild tree from pages
        const tree = createTreeFromPages(state.fumen.pages);
        const currentNode = findNodeByPageIndex(tree, state.fumen.currentIndex);

        return {
            tree: {
                ...state.tree,
                nodes: tree.nodes,
                rootId: tree.rootId,
                activeNodeId: currentNode?.id ?? null,
            },
        };
    },

    /**
     * Internal setter for tree state
     */
    setTreeState: data => (state): NextState => {
        const nextEnabled = data.enabled !== undefined ? data.enabled : state.tree.enabled;
        const nextViewMode = data.viewMode !== undefined ? data.viewMode : state.tree.viewMode;
        const isEnteringTreeView = nextEnabled && nextViewMode === TreeViewMode.Tree
            && state.tree.viewMode !== TreeViewMode.Tree;
        const nextTree = {
            tree: {
                ...state.tree,
                ...data,
                autoFocusPending: isEnteringTreeView
                    ? true
                    : (data.autoFocusPending ?? state.tree.autoFocusPending),
            },
        };

        if (data.operationScope !== undefined || data.grayAfterLineClear !== undefined) {
            persistViewSettings(state, {
                treeOperationScope: nextTree.tree.operationScope,
                grayAfterLineClear: nextTree.tree.grayAfterLineClear,
            });
        }

        return nextTree;
    },

    // ============================================================================
    // Drag Operations
    // ============================================================================

    /**
     * Start dragging a node
     */
    startTreeDrag: ({ sourceNodeId }) => (state): NextState => {
        if (!state.tree.enabled) return undefined;

        const sourceNode = state.tree.nodes.find(n => n.id === sourceNodeId);
        if (state.tree.operationScope === 'descendants' && sourceNode?.childrenIds.length === 0) {
            return undefined;
        }
        const pageIndex = sourceNode && sourceNode.pageIndex >= 0 ? sourceNode.pageIndex : undefined;

        const startDrag = (current: State): NextState => ({
            tree: {
                ...current.tree,
                activeNodeId: sourceNodeId,
                dragState: {
                    ...current.tree.dragState,
                    sourceNodeId,
                    targetNodeId: null,
                    dropSlotIndex: null,
                    operationScope: current.tree.operationScope,
                },
            },
        });

        // The editor side panel shows the field, so open the dragged page there: the
        // drop settles the page in currentIndex, and a cancelled drag keeps the two in step.
        if (isEditorScreen(state) && pageIndex !== undefined) {
            return withSettledEditorPage(current => sequence(current, [
                actions.openPage({ index: pageIndex }),
                startDrag,
            ]))(state);
        }

        // Moving currentIndex directly skips openPage's cleanup, so leave the page here.
        const { leaveCurrentPage } = require('./pages');
        return sequence(state, [
            pageIndex !== undefined && pageIndex !== state.fumen.currentIndex ? leaveCurrentPage : undefined,
            startDrag,
            pageIndex !== undefined ? current => ({
                fumen: {
                    ...current.fumen,
                    currentIndex: pageIndex,
                },
            }) : undefined,
        ]);
    },

    /**
     * Update the drag target node (for Attach modes)
     */
    updateTreeDragTarget: ({ targetNodeId }) => (state): NextState => {
        if (!state.tree.enabled) return undefined;
        if (state.tree.dragState.sourceNodeId === null) return undefined;

        // Validate that target is valid (not self, not descendant of source)
        if (targetNodeId !== null) {
            const tree = getOrCreateTree(state);
            const canMove = canMoveNode(tree, state.tree.dragState.sourceNodeId, targetNodeId);
            if (!canMove) {
                return {
                    tree: {
                        ...state.tree,
                        dragState: {
                            ...state.tree.dragState,
                            targetNodeId: null,
                            // Don't reset dropSlotIndex here - it's set separately
                        },
                    },
                };
            }
        }

        return {
            tree: {
                ...state.tree,
                dragState: {
                    ...state.tree.dragState,
                    targetNodeId,
                    // Don't reset dropSlotIndex here - it's set separately
                },
            },
        };
    },

    /**
     * Update the lane reorder slot. A drag has one candidate at a time, so setting
     * a slot clears the button target.
     */
    updateTreeDropSlot: ({ slotIndex }) => (state): NextState => {
        if (!state.tree.enabled) return undefined;
        if (state.tree.dragState.sourceNodeId === null) return undefined;

        // Treat -1 as null (invalid slot)
        const validSlotIndex = slotIndex !== null && slotIndex >= 0 ? slotIndex : null;

        return {
            tree: {
                ...state.tree,
                dragState: {
                    ...state.tree.dragState,
                    dropSlotIndex: validSlotIndex,
                    ...(validSlotIndex !== null ? { targetButtonParentId: null, targetButtonType: null } : {}),
                },
            },
        };
    },

    /**
     * Update the drag button target (for drag-to-button operations)
     */
    updateTreeDragButtonTarget: ({ parentNodeId, buttonType }) => (state): NextState => {
        if (!state.tree.enabled) return undefined;
        if (state.tree.dragState.sourceNodeId === null) return undefined;

        // Validate that we can move to this target (for insert/branch)
        if (parentNodeId !== null) {
            const tree = getOrCreateTree(state);
            const scope = state.tree.dragState.operationScope ?? state.tree.operationScope;
            const canMove = buttonType !== null && canMoveScope(
                tree,
                state.tree.dragState.sourceNodeId,
                parentNodeId,
                scope,
                buttonType,
            );
            if (!canMove) {
                return {
                    tree: {
                        ...state.tree,
                        dragState: {
                            ...state.tree.dragState,
                            targetButtonParentId: null,
                            targetButtonType: null,
                            dropSlotIndex: null,
                        },
                    },
                };
            }
        }

        return {
            tree: {
                ...state.tree,
                dragState: {
                    ...state.tree.dragState,
                    targetButtonParentId: parentNodeId,
                    targetButtonType: buttonType,
                    // One candidate at a time: a button target (or clearing it) drops the lane slot.
                    dropSlotIndex: null,
                },
            },
        };
    },

    /**
     * End dragging without executing drop
     */
    endTreeDrag: () => (state): NextState => {
        return {
            tree: {
                ...state.tree,
                dragState: {
                    ...state.tree.dragState,
                    sourceNodeId: null,
                    targetNodeId: null,
                    dropSlotIndex: null,
                    targetButtonParentId: null,
                    targetButtonType: null,
                    operationScope: initialTreeDragState.operationScope,
                },
            },
        };
    },

    /**
     * Execute the drop. Views pass the target resolved at the release point; the
     * candidate kept in dragState only drives the highlight and can lag one render.
     */
    executeTreeDrop: (data = {}) => withSettledEditorPage((state): NextState => {
        if (!state.tree.enabled) return undefined;

        const { sourceNodeId } = state.tree.dragState;
        const scope = state.tree.dragState.operationScope ?? state.tree.operationScope;
        const target: TreeDropTarget | null = data.target !== undefined
            ? data.target
            : getTreeDropTargetFromDragState(state.tree.dragState);
        const targetButtonParentId = target?.kind === 'button' ? target.nodeId : null;
        const targetButtonType = target?.kind === 'button' ? target.type : null;

        // Lane reorder: only the order of one fork's children changes.
        if (sourceNodeId !== null && target?.kind === 'lane') {
            const tree = getOrCreateTree(state);
            const unit = resolveLaneReorderUnit(tree, sourceNodeId, scope);
            const newTree = unit === null
                ? tree
                : moveChildToSlot(tree, unit.parentNodeId, unit.unitNodeId, target.slotIndex);
            if (newTree === tree || !validateTree(newTree).valid) {
                return treeOperationActions.endTreeDrag()(state);
            }

            return commitTreeOperation(state, {
                prevSnapshot: createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex),
                tree: newTree,
                pages: state.fumen.pages,
                currentIndex: state.fumen.currentIndex,
                activeNodeId: state.tree.activeNodeId,
                resetDragState: true,
            });
        }

        // Handle button drops (drag-to-button operation)
        if (sourceNodeId !== null && targetButtonParentId !== null && targetButtonType !== null) {
            const tree = getOrCreateTree(state);
            const targetNode = findNode(tree, targetButtonParentId);

            if (!canMoveScope(tree, sourceNodeId, targetButtonParentId, scope, targetButtonType)) {
                return treeOperationActions.endTreeDrag()(state);
            }

            // No-op guard: dragging only child back onto its own parent as a new branch
            if (
                scope !== 'descendants' &&
                targetButtonType === 'branch' &&
                targetNode &&
                targetNode.childrenIds.length === 1 &&
                targetNode.childrenIds[0] === sourceNodeId
            ) {
                return treeOperationActions.endTreeDrag()(state);
            }

            // Root-specific re-rooting when moving root
            if (scope === 'node' && tree.rootId && sourceNodeId === tree.rootId) {
                const rerooted = rerootByFirstChild(tree);
                if (!rerooted) {
                    return treeOperationActions.endTreeDrag()(state);
                }
                const reparentedTree = attachDetachedNodeToTarget(
                    rerooted.tree,
                    sourceNodeId,
                    targetButtonParentId,
                    targetButtonType,
                );

                // Create history snapshots
                const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

                return commitTreeOperation(state, {
                    prevSnapshot,
                    tree: reparentedTree,
                    pages: state.fumen.pages,
                    currentIndex: state.fumen.currentIndex,
                    activeNodeId: state.tree.activeNodeId,
                    resetDragState: true,
                });
            }

            // Create previous snapshot for history
            const prevSnapshot = createSnapshot(tree, state.fumen.pages, state.fumen.currentIndex);

            let newTree: SerializedTree;
            if (scope === 'descendants') {
                newTree = targetButtonType === 'insert'
                    ? moveDescendantsToInsertPosition(tree, sourceNodeId, targetButtonParentId)
                    : moveDescendantsToParent(tree, sourceNodeId, targetButtonParentId);
            } else if (scope === 'subtree') {
                newTree = targetButtonType === 'insert'
                    ? moveSubtreeToInsertPosition(tree, sourceNodeId, targetButtonParentId)
                    : moveSubtreeToParent(tree, sourceNodeId, targetButtonParentId);
            } else {
                const targetIsDescendant = isDescendant(tree, sourceNodeId, targetButtonParentId);
                if (targetIsDescendant) {
                    // Detach first to avoid cycles, then attach under target
                    const detachedTree = detachNodeLeavingChildren(tree, sourceNodeId);
                    newTree = attachDetachedNodeToTarget(
                        detachedTree,
                        sourceNodeId,
                        targetButtonParentId,
                        targetButtonType,
                    );
                } else if (targetButtonType === 'insert') {
                    newTree = moveNodeToInsertPosition(
                        tree,
                        sourceNodeId,
                        targetButtonParentId,
                        { allowDescendant: true },
                    );
                } else {
                    newTree = moveNodeToParent(tree, sourceNodeId, targetButtonParentId, { allowDescendant: true });
                }
            }

            // Abort if resulting tree is invalid (e.g., would introduce a cycle)
            const validation = validateTree(newTree);
            if (!validation.valid) {
                console.warn('executeTreeDrop: invalid tree after button drop', validation.errors);
                return treeOperationActions.endTreeDrag()(state);
            }

            return commitTreeOperation(state, {
                prevSnapshot,
                tree: newTree,
                pages: state.fumen.pages,
                currentIndex: state.fumen.currentIndex,
                activeNodeId: state.tree.activeNodeId,
                resetDragState: true,
            });
        }

        return treeOperationActions.endTreeDrag()(state);
    }),
};
