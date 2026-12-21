import { action, actions } from '../actions';
import { NextState, sequence } from './commons';
import { Screens } from '../lib/enums';
import { TreeViewMode } from '../lib/fumen/tree_types';
import { EditView } from '../components/edit_view_tabs';

// 編集側（Edit / List / Tree 画面）の Field / List / Tree タブとショートカットの入口
export interface EditViewActions {
    selectEditView: (data: { view: EditView }) => action;
}

export const editViewActions: Readonly<EditViewActions> = {
    selectEditView: ({ view }) => (state): NextState => {
        const screen = state.mode.screen;
        if (screen !== Screens.Editor && screen !== Screens.ListView) {
            return undefined;
        }
        switch (view) {
        case 'field':
            return screen === Screens.ListView ? actions.changeToEditorFromListView()(state) : undefined;
        case 'list':
            // 編集用 List 画面は直前の List / Tree の選択を引き継ぐので、List を明示する
            return sequence(state, [
                actions.setTreeViewMode({ mode: TreeViewMode.List }),
                screen === Screens.Editor ? actions.changeToListViewScreen() : undefined,
            ]);
        case 'tree':
            // ツリー管理が OFF なら Tree は作らず、Tree 表示の案内を出す
            return screen === Screens.ListView
                ? actions.setTreeViewMode({ mode: TreeViewMode.Tree })(state)
                : actions.openTreeView()(state);
        }
    },
};
