import {
    canShowReaderTabs,
    clampReaderScale,
    countTreeLeaves,
    getReaderSidePanelWidth,
    hasBrowsableTree,
    readerViewFromEditing,
    resetReaderState,
    resolveReaderBrowseLayout,
    resolveReaderView,
} from '../reader_browse';
import { Platforms, Screens } from '../enums';
import { State } from '../../states';
import { getBoardSpan, getLayout } from '../../views/reader_layout';
import { getNavigatorHeight } from '../../views/commons';
import { TreeNode, TreeViewMode } from '../fumen/tree_types';

const nodes: TreeNode[] = [
    { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
    { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b', 'c'] },
    { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
    { id: 'c', parentId: 'a', pageIndex: 2, childrenIds: ['d'] },
    { id: 'd', parentId: 'c', pageIndex: 3, childrenIds: [] },
];

interface Options {
    pages?: number;
    tree?: boolean;
    view?: 'field' | 'list' | 'tree';
    platform?: Platforms;
    width?: number;
    height?: number;
}

const createState = (
    { pages = 4, tree = true, view = 'field', platform = Platforms.Mobile, width = 375, height = 812 }: Options = {},
): State => ({
    platform,
    mode: { screen: Screens.Reader },
    display: { width, height },
    fumen: { pages: Array.from({ length: pages }, (_, index) => ({ index })) },
    tree: { enabled: tree, rootId: tree ? 'v' : null, nodes: tree ? nodes : [], scale: 5 },
    listView: { scale: 0.1 },
    reader: { view, listScale: 1, treeScale: 1, session: 2 },
} as unknown as State);

describe('hasBrowsableTree', () => {
    test('requires an enabled tree with a root and nodes', () => {
        expect(hasBrowsableTree({ nodes, enabled: true, rootId: 'v' })).toBe(true);
        expect(hasBrowsableTree({ nodes, enabled: false, rootId: 'v' })).toBe(false);
        expect(hasBrowsableTree({ nodes, enabled: true, rootId: null })).toBe(false);
        expect(hasBrowsableTree({ enabled: true, rootId: 'v', nodes: [] })).toBe(false);
    });
});

describe('resolveReaderView', () => {
    test('a single-page fumen only shows the field, even with a tree', () => {
        expect(canShowReaderTabs(createState({ pages: 1 }))).toBe(false);
        expect(resolveReaderView(createState({ pages: 1, view: 'tree' }))).toBe('field');
        expect(resolveReaderView(createState({ pages: 1, view: 'list' }))).toBe('field');
    });

    test('tree falls back to field when the tree is gone', () => {
        expect(resolveReaderView(createState({ view: 'tree', tree: false }))).toBe('field');
        expect(resolveReaderView(createState({ view: 'tree' }))).toBe('tree');
        expect(resolveReaderView(createState({ view: 'list', tree: false }))).toBe('list');
    });
});

describe('resolveReaderBrowseLayout', () => {
    test.each([
        [Platforms.PC, 1023, false],
        [Platforms.PC, 1024, true],
        [Platforms.Mobile, 1024, false],
        [Platforms.Mobile, 1920, false],
    ] as const)('%s at %ipx: wide = %s', (platform, width, wide) => {
        const state = createState({ platform, width });
        // 並置は止めてあるので、広い画面でも List / Tree が盤面を置き換える
        expect(resolveReaderBrowseLayout(state)).toBe('switch');
        expect(resolveReaderBrowseLayout(state, true)).toBe(wide ? 'split' : 'switch');
    });

    test('no tabs on a single-page fumen at any width', () => {
        expect(canShowReaderTabs(createState({ pages: 1 }))).toBe(false);
        expect(canShowReaderTabs(createState({ pages: 1, platform: Platforms.PC, width: 1280 }))).toBe(false);
        expect(canShowReaderTabs(createState({ pages: 2 }))).toBe(true);
    });
});

describe('countTreeLeaves', () => {
    test('counts leaves without the virtual root', () => {
        expect(countTreeLeaves(nodes)).toBe(2);
        expect(countTreeLeaves([{ id: 'v', parentId: null, pageIndex: -1, childrenIds: [] }])).toBe(0);
    });
});

describe('clampReaderScale and resetReaderState', () => {
    test('clamps to the list and tree ranges', () => {
        expect(clampReaderScale('list', 0.1)).toBe(0.5);
        expect(clampReaderScale('tree', 0.1)).toBe(0.3);
        expect(clampReaderScale('tree', 9)).toBe(3);
        expect(clampReaderScale('list', NaN)).toBe(1);
    });

    test('resets to field with the editing zoom clamped and advances the session', () => {
        expect(resetReaderState(createState({ view: 'tree' }))).toEqual({
            view: 'field', listScale: 0.5, treeScale: 3, session: 3,
        });
        expect(resetReaderState(createState(), 'list').view).toBe('list');
    });
});

describe('readerViewFromEditing', () => {
    const fromList = (viewMode: TreeViewMode, options: Options = {}) => {
        const state = createState(options) as any;
        state.mode = { screen: Screens.ListView };
        state.tree = { ...state.tree, viewMode };
        return readerViewFromEditing(state);
    };

    test('keeps List or Tree when entering Reader from the editing List screen', () => {
        expect(fromList(TreeViewMode.List)).toBe('list');
        expect(fromList(TreeViewMode.Tree)).toBe('tree');
    });

    test('falls back to Field when Reader cannot show that view', () => {
        // ツリー管理が OFF（案内を表示中）、1 ページだけの譜面
        expect(fromList(TreeViewMode.Tree, { tree: false })).toBe('field');
        expect(fromList(TreeViewMode.List, { pages: 1 })).toBe('field');
    });

    test('the field editor and other screens enter Reader on Field', () => {
        const state = createState() as any;
        state.mode = { screen: Screens.Editor };
        state.tree = { ...state.tree, viewMode: TreeViewMode.List };
        expect(readerViewFromEditing(state)).toBe('field');
    });
});

describe('getReaderSidePanelWidth', () => {
    const boardSpanAt = (state: State, canvasWidth: number) => getBoardSpan(getLayout({
        canvasWidth,
        topLeftY: getNavigatorHeight(state.platform),
        width: state.display.width,
        height: state.display.height,
    }));

    test('is 0 when the field is shown or the layout is not side by side', () => {
        expect(getReaderSidePanelWidth(createState({ platform: Platforms.PC, width: 1280 }), true)).toBe(0);
        expect(getReaderSidePanelWidth(createState({ view: 'list', width: 1280 }), true)).toBe(0);
    });

    test('is 0 while side-by-side display is turned off', () => {
        expect(getReaderSidePanelWidth(createState({ view: 'list', platform: Platforms.PC, width: 1920 }))).toBe(0);
    });

    test('on a wide screen the board keeps its size and the panel takes at most half the width', () => {
        const state = createState({ view: 'list', platform: Platforms.PC, width: 1920, height: 1080 });
        const panel = getReaderSidePanelWidth(state, true);
        expect(panel).toBeLessThanOrEqual(960);
        expect(boardSpanAt(state, 1920 - panel)).toBeCloseTo(boardSpanAt(state, 1920));
    });

    test('caps the panel at half the width', () => {
        const state = createState({ view: 'tree', platform: Platforms.PC, width: 2400, height: 800 });
        expect(getReaderSidePanelWidth(state, true)).toBe(1200);
    });

    test('on a portrait screen the panel keeps its 280px minimum and the board shrinks', () => {
        const state = createState({ view: 'tree', platform: Platforms.PC, width: 1024, height: 1366 });
        expect(getReaderSidePanelWidth(state, true)).toBe(280);
        expect(boardSpanAt(state, 1024 - 280)).toBeLessThan(boardSpanAt(state, 1024));
    });
});
