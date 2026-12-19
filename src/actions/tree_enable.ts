import { action, actions } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { State, TreeEnableIntent } from '../states';
import { TreeViewMode } from '../lib/fumen/tree_types';
import { saveUserSettingsFromState } from './user_settings';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';

// ユーザー操作で Tree を新しく作る入口は、ここを通して確認する。
// Cold Clear・Finder の取り込み・URL などプログラムの経路は changeToTreeViewScreen を直接呼び、確認しない
export interface TreeEnableActions {
    requestTreeEnable: (data: { intent: TreeEnableIntent }) => action;
    acceptTreeEnable: (data: { dontShowAgain: boolean }) => action;
    cancelTreeEnable: () => action;
}

const runTreeEnable = (intent: TreeEnableIntent) => (state: Readonly<State>): NextState => {
    switch (intent) {
    case 'screen':
        return actions.changeToTreeViewScreen()(state);
    case 'viewMode':
        return sequence(state, [
            state.tree.enabled ? undefined : actions.toggleTreeMode(),
            actions.setTreeViewMode({ mode: TreeViewMode.Tree }),
        ]);
    case 'panel':
        return state.tree.enabled ? undefined : actions.toggleTreeMode()(state);
    }
};

const closeConfirm = (state: Readonly<State>): NextState => ({
    modal: {
        ...state.modal,
        treeEnableConfirm: false,
    },
    temporary: {
        ...state.temporary,
        treeEnableIntent: null,
    },
});

export const treeEnableActions: Readonly<TreeEnableActions> = {
    requestTreeEnable: ({ intent }) => (state): NextState => {
        if (state.tree.enabled) {
            return runTreeEnable(intent)(state);
        }
        if (!state.mode.confirmTreeEnable) {
            showToast(i18n.TreeView.EnableConfirm.EnabledToast());
            return runTreeEnable(intent)(state);
        }
        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                treeEnableConfirm: true,
            },
            temporary: {
                ...state.temporary,
                treeEnableIntent: intent,
            },
        };
    },
    acceptTreeEnable: ({ dontShowAgain }) => (state): NextState => {
        const intent = state.temporary.treeEnableIntent;
        return sequence(state, [
            closeConfirm,
            dontShowAgain ? actions.changeConfirmTreeEnable({ enable: false }) : undefined,
            dontShowAgain ? saveUserSettingsFromState : undefined,
            intent !== null ? runTreeEnable(intent) : undefined,
        ]);
    },
    // 「次回から表示しない」に印があっても、キャンセルでは設定を変えない
    cancelTreeEnable: () => closeConfirm,
};
