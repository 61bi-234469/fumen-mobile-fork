import { action, actions } from '../actions';
import { NextState, sequence } from './commons';
import { TreeViewMode } from '../lib/fumen/tree_types';

// ユーザー操作の入口は Tree を勝手に作らない。OFF のときは Tree 表示に案内を出し、
// ON にするのは案内のボタンか表示設定のスイッチだけにする。
// Cold Clear・Finder の取り込み・URL などプログラムの経路は changeToTreeViewScreen を直接呼ぶ
export interface TreeEnableActions {
    openTreeView: () => action;
    enableTreeManagement: () => action;
}

export const treeEnableActions: Readonly<TreeEnableActions> = {
    openTreeView: () => (state): NextState => {
        if (state.tree.enabled) {
            return actions.changeToTreeViewScreen()(state);
        }
        return sequence(state, [
            newState => ({
                tree: {
                    ...newState.tree,
                    viewMode: TreeViewMode.Tree,
                },
            }),
            actions.changeToListViewScreen(),
        ]);
    },
    enableTreeManagement: () => (state): NextState => {
        if (state.tree.enabled) {
            return undefined;
        }
        // Tree 表示の案内から ON にしたときは、そのまま Tree を表示してフォーカスする
        return sequence(state, [
            actions.toggleTreeMode(),
            state.tree.viewMode === TreeViewMode.Tree
                ? actions.setTreeViewMode({ mode: TreeViewMode.Tree })
                : undefined,
        ]);
    },
};
