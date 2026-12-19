/**
 * @jest-environment jsdom
 */

const mockCalls: string[] = [];
const record = (name: string, next?: (state: any) => any) => (data?: unknown) => (state: any) => {
    mockCalls.push(data === undefined ? name : `${name}:${JSON.stringify(data)}`);
    return next ? next(state) : undefined;
};

jest.mock('../../actions', () => ({
    actions: {
        setTreeViewMode: record('setTreeViewMode', state => ({ tree: { ...state.tree, viewMode: 'set-by-test' } })),
        changeToListViewScreen: record('changeToListViewScreen'),
        changeToTreeViewScreen: record('changeToTreeViewScreen'),
        changeToDrawerScreen: record('changeToDrawerScreen'),
        toggleTreeMode: record('toggleTreeMode'),
    },
    main: {},
}));
jest.mock('../animation', () => ({
    animationActions: {
        pauseAnimation: () => (state: any) => {
            mockCalls.push('pauseAnimation');
            return state.play.status === 'play' ? { play: { ...state.play, status: 'pause' } } : undefined;
        },
    },
}));
// openPage keeps tree.activeNodeId in step with the page
jest.mock('../pages', () => ({
    pageActions: {
        openPageWhenChange: ({ index }: { index: number }) => (state: any) => {
            mockCalls.push(`openPageWhenChange:${index}`);
            if (state.fumen.currentIndex === index) {
                return undefined;
            }
            const node = state.tree.nodes.find((candidate: any) => candidate.pageIndex === index);
            return {
                fumen: { ...state.fumen, currentIndex: index },
                tree: { ...state.tree, activeNodeId: node ? node.id : state.tree.activeNodeId },
            };
        },
    },
}));
const mockShowToast = jest.fn();
jest.mock('../../lib/toast', () => ({ showToast: (...args: any[]) => mockShowToast(...args) }));
jest.mock('../../states', () => ({ resources: {} }));

import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';
import { resources as resourcesJa } from '../../locales/ja/translation';
import { readerViewActions } from '../reader_view';
import { Platforms, Screens } from '../../lib/enums';
import { State } from '../../states';
import { TreeViewMode } from '../../lib/fumen/tree_types';

const treeNodes = [
    { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
    { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b', 'c'] },
    { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
    { id: 'c', parentId: 'a', pageIndex: 2, childrenIds: [] },
];

interface Options {
    screen?: Screens;
    pages?: number;
    tree?: boolean;
    view?: 'field' | 'list' | 'tree';
    pc?: boolean;
    width?: number;
    stripOpen?: boolean;
    playing?: boolean;
}

const createState = (
    {
        screen = Screens.Reader, pages = 3, tree = true, view = 'field', pc = false, width = 375, stripOpen = false,
        playing = false,
    }: Options = {},
): State => ({
    mode: { screen },
    platform: pc ? Platforms.PC : Platforms.Mobile,
    display: { width, height: 800 },
    fumen: {
        pages: Array.from({ length: pages }, (_, index) => ({ index })),
        maxPage: pages,
        currentIndex: 0,
    },
    tree: {
        enabled: tree,
        rootId: tree ? 'v' : null,
        nodes: tree ? treeNodes : [],
        activeNodeId: tree ? 'a' : null,
        viewMode: 'edit-mode',
        autoFocusPending: false,
        scale: 1.4,
    },
    listView: { scale: 0.8 },
    pageStrip: { open: stripOpen },
    play: { status: playing ? 'play' : 'pause' },
    reader: { view, listScale: 1, treeScale: 1, session: 3 },
} as unknown as State);

const apply = (state: State, next: Partial<State> | undefined): State => ({ ...state, ...(next ?? {}) } as State);

beforeAll(async () => {
    await i18next.init({
        lng: 'en',
        resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
    });
});

beforeEach(() => {
    mockCalls.length = 0;
    mockShowToast.mockClear();
});

describe('setReaderView', () => {
    test('switches between field, list and tree', () => {
        let state = createState();
        state = apply(state, readerViewActions.setReaderView({ view: 'list' })(state));
        expect(state.reader.view).toBe('list');
        state = apply(state, readerViewActions.setReaderView({ view: 'tree' })(state));
        expect(state.reader.view).toBe('tree');
        state = apply(state, readerViewActions.setReaderView({ view: 'field' })(state));
        expect(state.reader.view).toBe('field');
    });

    test('ignores tree without tree data and never creates a tree', () => {
        const state = createState({ tree: false });
        expect(readerViewActions.setReaderView({ view: 'tree' })(state)).toBeUndefined();
        expect(mockCalls).not.toContain('toggleTreeMode');
    });

    test('ignores list and tree on a single-page fumen', () => {
        const state = createState({ pages: 1 });
        expect(readerViewActions.setReaderView({ view: 'list' })(state)).toBeUndefined();
        expect(readerViewActions.setReaderView({ view: 'tree' })(state)).toBeUndefined();
    });

    test('does nothing outside Reader', () => {
        expect(readerViewActions.setReaderView({ view: 'list' })(createState({ screen: Screens.Editor })))
            .toBeUndefined();
    });

    test('closes the thumbnail strip on entering list or tree and leaves editing tree state alone', () => {
        const state = createState({ stripOpen: true });
        const next = readerViewActions.setReaderView({ view: 'tree' })(state) as Partial<State>;
        expect(next.pageStrip!.open).toBe(false);
        expect(next.tree).toBeUndefined();
        expect(next.fumen).toBeUndefined();
    });

    test('returns to field when the stored tree view can no longer be shown', () => {
        const state = createState({ tree: false, view: 'tree' });
        const next = apply(state, readerViewActions.setReaderView({ view: 'field' })(state));
        expect(next.reader.view).toBe('field');
    });
});

describe('selectReaderViewFromShortcut', () => {
    test('shows a toast instead of creating a tree when there is no tree data', () => {
        const state = createState({ tree: false });
        expect(readerViewActions.selectReaderViewFromShortcut({ view: 'tree' })(state)).toBeUndefined();
        expect(mockShowToast).toHaveBeenCalledTimes(1);
        expect(mockShowToast.mock.calls[0][0]).toBe(
            'This fumen has no Tree data. You can create it with Tree in the Menu.',
        );
        expect(mockCalls).toEqual([]);
    });

    test('does nothing (and shows no toast) on a single-page fumen', () => {
        const state = createState({ tree: false, pages: 1 });
        expect(readerViewActions.selectReaderViewFromShortcut({ view: 'tree' })(state)).toBeUndefined();
        expect(readerViewActions.selectReaderViewFromShortcut({ view: 'list' })(state)).toBeUndefined();
        expect(mockShowToast).not.toHaveBeenCalled();
    });

    test('selects list and tree when available', () => {
        const state = createState();
        expect(apply(state, readerViewActions.selectReaderViewFromShortcut({ view: 'list' })(state)).reader.view)
            .toBe('list');
        expect(apply(state, readerViewActions.selectReaderViewFromShortcut({ view: 'tree' })(state)).reader.view)
            .toBe('tree');
    });
});

describe('setReaderScale', () => {
    test('clamps to the list and tree ranges and keeps the editing scales untouched', () => {
        const state = createState();
        const list = apply(state, readerViewActions.setReaderScale({ view: 'list', scale: 0.1 })(state));
        expect(list.reader.listScale).toBe(0.5);
        const tree = apply(state, readerViewActions.setReaderScale({ view: 'tree', scale: 0.1 })(state));
        expect(tree.reader.treeScale).toBe(0.3);
        expect(tree.tree).toBe(state.tree);
        expect(tree.listView).toBe(state.listView);
    });
});

describe('openPageFromReaderView', () => {
    test('pauses first, then opens the page, and returns to field on a narrow screen', () => {
        const state = createState({ view: 'list', playing: true });
        const next = apply(state, readerViewActions.openPageFromReaderView({ index: 2 })(state));
        expect(mockCalls).toEqual(['pauseAnimation', 'openPageWhenChange:2']);
        expect(next.fumen.currentIndex).toBe(2);
        expect(next.tree.activeNodeId).toBe('c');
        expect(next.play.status).toBe('pause');
        expect(next.reader.view).toBe('field');
    });

    test('returns to field on PC too while side-by-side display is turned off', () => {
        const state = createState({ view: 'tree', pc: true, width: 1280 });
        const next = apply(state, readerViewActions.openPageFromReaderView({ index: 1 })(state));
        expect(next.fumen.currentIndex).toBe(1);
        expect(next.reader.view).toBe('field');
    });

    test('pauses even when the selected page is already open', () => {
        const state = createState({ view: 'list', playing: true });
        const next = apply(state, readerViewActions.openPageFromReaderView({ index: 0 })(state));
        expect(mockCalls).toContain('pauseAnimation');
        expect(next.play.status).toBe('pause');
    });

    test('ignores the virtual root and out-of-range indices', () => {
        const state = createState({ view: 'tree' });
        expect(readerViewActions.openPageFromReaderView({ index: -1 })(state)).toBeUndefined();
        expect(readerViewActions.openPageFromReaderView({ index: 3 })(state)).toBeUndefined();
        expect(mockCalls).toEqual([]);
    });

    test('changes neither the pages nor the tree structure', () => {
        const state = createState({ view: 'tree' });
        const next = apply(state, readerViewActions.openPageFromReaderView({ index: 2 })(state));
        expect(next.fumen.pages).toBe(state.fumen.pages);
        expect(next.tree.nodes).toBe(state.tree.nodes);
        expect(next.tree.rootId).toBe('v');
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe('edit-mode');
        expect(next.tree.scale).toBe(1.4);
    });
});

describe('editCurrentReaderView', () => {
    test('field opens the editor', () => {
        readerViewActions.editCurrentReaderView()(createState());
        expect(mockCalls).toEqual(['changeToDrawerScreen:{"refresh":true}']);
    });

    test('list opens the editing list in List mode even when the editing view was Tree', () => {
        readerViewActions.editCurrentReaderView()(createState({ view: 'list' }));
        expect(mockCalls).toEqual([
            'pauseAnimation',
            `setTreeViewMode:${JSON.stringify({ mode: TreeViewMode.List })}`,
            'changeToListViewScreen',
        ]);
    });

    test('tree opens the editing tree', () => {
        readerViewActions.editCurrentReaderView()(createState({ view: 'tree' }));
        expect(mockCalls).toEqual(['pauseAnimation', 'changeToTreeViewScreen']);
    });

    test('a stored tree view without tree data falls back to the editor and creates no tree', () => {
        readerViewActions.editCurrentReaderView()(createState({ view: 'tree', tree: false }));
        expect(mockCalls).toEqual(['changeToDrawerScreen:{"refresh":true}']);
    });

    test('a single-page fumen always edits the field', () => {
        readerViewActions.editCurrentReaderView()(createState({ view: 'list', pages: 1 }));
        expect(mockCalls).toEqual(['changeToDrawerScreen:{"refresh":true}']);
    });
});
