import { action, actions } from '../actions';
import { NextState, sequence } from './commons';
import { ReaderView } from '../states';
import { Screens } from '../lib/enums';
import { TreeViewMode } from '../lib/fumen/tree_types';
import {
    canShowReaderTabs,
    clampReaderScale,
    hasBrowsableTree,
    resolveReaderBrowseLayout,
    resolveReaderView,
} from '../lib/reader_browse';
import { animationActions } from './animation';
import { pageActions } from './pages';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';

// Reader の閲覧操作は譜面・Tree・履歴・自動保存を変えない。変えるのは表示と現在ページだけ
export interface ReaderViewActions {
    setReaderView: (data: { view: ReaderView }) => action;
    selectReaderViewFromShortcut: (data: { view: Exclude<ReaderView, 'field'> }) => action;
    setReaderScale: (data: { view: Exclude<ReaderView, 'field'>, scale: number }) => action;
    openPageFromReaderView: (data: { index: number }) => action;
    editCurrentReaderView: () => action;
}

export const readerViewActions: Readonly<ReaderViewActions> = {
    setReaderView: ({ view }) => (state): NextState => {
        if (state.mode.screen !== Screens.Reader) {
            return undefined;
        }
        if (view !== 'field' && !canShowReaderTabs(state)) {
            return undefined;
        }
        if (view === 'tree' && !hasBrowsableTree(state.tree)) {
            return undefined;
        }
        if (view === state.reader.view && view === resolveReaderView(state)) {
            return undefined;
        }
        return {
            reader: {
                ...state.reader,
                view,
            },
            // 一覧を出している間はサムネイル帯の役目がない
            ...(view !== 'field' && state.pageStrip.open ? { pageStrip: { ...state.pageStrip, open: false } } : {}),
        };
    },
    selectReaderViewFromShortcut: ({ view }) => (state): NextState => {
        if (state.mode.screen !== Screens.Reader || !canShowReaderTabs(state)) {
            return undefined;
        }
        if (view === 'tree' && !hasBrowsableTree(state.tree)) {
            // ここで Tree を作ると閲覧のつもりでデータが変わるので、作り方だけ知らせる
            showToast(i18n.ReaderView.NoTreeData());
            return undefined;
        }
        return readerViewActions.setReaderView({ view })(state);
    },
    setReaderScale: ({ view, scale }) => (state): NextState => {
        const clamped = clampReaderScale(view, scale);
        const key = view === 'tree' ? 'treeScale' : 'listScale';
        if (state.reader[key] === clamped) {
            return undefined;
        }
        return {
            reader: {
                ...state.reader,
                [key]: clamped,
            },
        };
    },
    openPageFromReaderView: ({ index }) => (state): NextState => {
        if (state.mode.screen !== Screens.Reader || !Number.isInteger(index)
            || index < 0 || state.fumen.pages.length <= index) {
            return undefined;
        }
        // 先に止める。openPage の後に止めると、再生タイマーが次のページへ進めてしまうことがある
        return sequence(state, [
            animationActions.pauseAnimation(),
            pageActions.openPageWhenChange({ index }),
            resolveReaderBrowseLayout(state) === 'switch'
                ? readerViewActions.setReaderView({ view: 'field' })
                : undefined,
        ]);
    },
    editCurrentReaderView: () => (state): NextState => {
        const view = resolveReaderView(state);
        if (view === 'list') {
            // 編集用 List 画面は直前の List / Tree の選択を引き継ぐので、List を明示する
            return sequence(state, [
                animationActions.pauseAnimation(),
                actions.setTreeViewMode({ mode: TreeViewMode.List }),
                actions.changeToListViewScreen(),
            ]);
        }
        if (view === 'tree' && hasBrowsableTree(state.tree)) {
            return sequence(state, [
                animationActions.pauseAnimation(),
                actions.changeToTreeViewScreen(),
            ]);
        }
        return actions.changeToDrawerScreen({ refresh: true })(state);
    },
};
