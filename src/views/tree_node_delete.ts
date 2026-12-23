import { Actions } from '../actions';
import { State } from '../states';
import { i18n } from '../locales/keys';
import { TreeNodeId, TreeOperationScope } from '../lib/fumen/tree_types';
import { canDeleteNode, findNode, getTreeOperationNodeIds, isVirtualNode } from '../lib/fumen/tree_utils';
import { showUndoToast } from '../lib/undo_toast';

/**
 * Show the post-delete toast with an Undo action.
 *
 * `bottomOffset` is the height of the chrome the toast must clear (bottom
 * toolbar, and the comment field in the editor screen).
 */
export const showDeleteUndoToast = (
    actions: Actions,
    removedPageCount: number,
    scope: TreeOperationScope,
    bottomOffset: number,
) => {
    const message = removedPageCount === 1
        ? i18n.TreeView.DeleteToast.DeletedOne()
        : i18n.TreeView.DeleteToast.DeletedMany(
            removedPageCount,
            scope === 'node'
                ? i18n.TreeView.OperationScope.Node()
                : scope === 'subtree'
                    ? i18n.TreeView.OperationScope.Subtree()
                    : i18n.TreeView.OperationScope.Descendants(),
        );

    // The toast sits above the bottom toolbar instead of the top-right corner: the
    // topmost tree lane starts ~28px below the viewport top, so a top toast covers
    // its delete buttons and blocks consecutive deletions.
    showUndoToast({
        message,
        bottomOffset,
        datatest: 'btn-tree-delete-undo',
        onUndo: () => actions.undo(),
    });
};

// Delete a node from its permanent delete button, then offer Undo via toast.
// Scope mirrors the removeTreeNode action so the permanent delete button and
// the action use the same target set.
export const handleTreeNodeDelete = (
    state: Readonly<State>,
    actions: Actions,
    nodeId: TreeNodeId,
    toastBottomOffset: number,
) => {
    const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
    const node = findNode(tree, nodeId);
    if (!node || isVirtualNode(node)) return;

    const scope = state.tree.operationScope ?? 'node';
    if (!canDeleteNode(tree, nodeId, scope, state.fumen.pages.length)) return;

    const removedPageIndices = new Set<number>();
    const nodeIdsToRemove = getTreeOperationNodeIds(tree, nodeId, scope);
    nodeIdsToRemove.forEach((id) => {
        const target = findNode(tree, id);
        if (target && target.pageIndex >= 0) {
            removedPageIndices.add(target.pageIndex);
        }
    });

    actions.removeTreeNode({ nodeId });
    showDeleteUndoToast(actions, removedPageIndices.size, scope, toastBottomOffset);
};
