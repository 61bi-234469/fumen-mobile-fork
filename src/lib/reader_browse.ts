import { ReaderState, ReaderView, State } from '../states';
import { Screens } from './enums';
import { LIST_VIEW_SCALE_RANGE, TREE_VIEW_SCALE_RANGE, TreeNode, TreeViewMode } from './fumen/tree_types';
import { isVirtualNode } from './fumen/tree_utils';
import { canShowSidePanel, SIDE_PANEL_MIN_WIDTH } from '../views/editor/side_panel_layout';
import { getNavigatorHeight } from '../views/commons';
import { getBoardSpan, getLayout } from '../views/reader_layout';

// 並置したときの盤面の左右の余白
const READER_BOARD_MARGIN = 16;

// 'switch': 盤面の場所を List / Tree が置き換える。'split': 盤面の左に List / Tree を並べる
export type ReaderBrowseLayout = 'switch' | 'split';

// 広い画面でも List / Tree だけを出す（並置は止めている）。true にすると 1024px 以上で盤面の左に並べる
export const READER_SPLIT_PANEL_ENABLED = false;

type TreeLike = Pick<State['tree'], 'enabled' | 'rootId' | 'nodes'>;

export const hasBrowsableTree = (tree: TreeLike): boolean => (
    tree.enabled && tree.rootId !== null && tree.nodes.length > 0
);

// 1ページだけの譜面は一覧を見る意味がないので、タブを出さない
export const canShowReaderTabs = (state: Readonly<State>): boolean => 2 <= state.fumen.pages.length;

// 要求された表示を、今の譜面で出せるものに正規化する
export const resolveReaderView = (state: Readonly<State>): ReaderView => {
    // 部分的な state（テストなど）では reader がないことがあるので Field とみなす
    const view = state.reader?.view ?? 'field';
    if (view === 'field' || !canShowReaderTabs(state)) {
        return 'field';
    }
    if (view === 'tree' && !hasBrowsableTree(state.tree)) {
        return 'field';
    }
    return view;
};

export const isReaderBrowsing = (state: Readonly<State>): boolean => (
    state.mode.screen === Screens.Reader && resolveReaderView(state) !== 'field'
);

export const resolveReaderBrowseLayout = (
    state: Readonly<State>,
    splitEnabled: boolean = READER_SPLIT_PANEL_ENABLED,
): ReaderBrowseLayout => (
    splitEnabled && canShowSidePanel(state) ? 'split' : 'switch'
);

// 編集用 List / Tree 画面から Reader に入るときの表示。出せない表示は Field にする
export const readerViewFromEditing = (state: Readonly<State>): ReaderView => {
    if (state.mode.screen !== Screens.ListView || !canShowReaderTabs(state)) {
        return 'field';
    }
    if (state.tree.viewMode === TreeViewMode.Tree) {
        return hasBrowsableTree(state.tree) ? 'tree' : 'field';
    }
    return 'list';
};

// 末端ノードの数 = 手順の本数。仮想ルートは数えない
export const countTreeLeaves = (nodes: readonly TreeNode[]): number => (
    nodes.filter(node => !isVirtualNode(node) && node.childrenIds.length === 0).length
);

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export const clampReaderScale = (view: Exclude<ReaderView, 'field'>, scale: number): number => {
    const range = view === 'tree' ? TREE_VIEW_SCALE_RANGE : LIST_VIEW_SCALE_RANGE;
    return clamp(Number.isFinite(scale) ? scale : 1, range.min, range.max);
};

// Reader に入る・出る・新しい譜面を読むたびに、表示は Field（編集用 List / Tree から入るときはその表示）、
// 倍率は編集用の値に戻す
export const resetReaderState = (state: Readonly<State>, view: ReaderView = 'field'): ReaderState => ({
    view,
    listScale: clampReaderScale('list', state.listView?.scale ?? 1),
    treeScale: clampReaderScale('tree', state.tree?.scale ?? 1),
    session: (state.reader?.session ?? 0) + 1,
});

// 並置したときの左パネルの幅。並置しないときは 0。
// 全幅で盤面を置いたときに余る幅をパネルに回し、足りなければ盤面のほうを縮める
export const getReaderSidePanelWidth = (
    state: Readonly<State>,
    splitEnabled: boolean = READER_SPLIT_PANEL_ENABLED,
): number => {
    if (resolveReaderBrowseLayout(state, splitEnabled) !== 'split' || resolveReaderView(state) === 'field') {
        return 0;
    }
    const displayWidth = state.display.width;
    const fullLayout = getLayout({
        topLeftY: getNavigatorHeight(state.platform),
        width: displayWidth,
        height: state.display.height,
    });
    const boardWidth = getBoardSpan(fullLayout) + READER_BOARD_MARGIN * 2;
    const max = Math.floor(displayWidth * 0.5);
    return Math.round(clamp(displayWidth - boardWidth, SIDE_PANEL_MIN_WIDTH, max));
};
