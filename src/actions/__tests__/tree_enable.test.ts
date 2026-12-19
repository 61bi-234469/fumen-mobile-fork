/**
 * @jest-environment jsdom
 */

const mockCalls: string[] = [];
const record = (name: string, next?: (state: any) => any) => (data?: unknown) => (state: any) => {
    mockCalls.push(data === undefined ? name : `${name}:${JSON.stringify(data)}`);
    return next ? next(state) : undefined;
};
const mockEnableTree = (state: any) => ({ tree: { ...state.tree, enabled: true, nodes: ['created'] } });

jest.mock('../../actions', () => ({
    actions: {
        changeToTreeViewScreen: record('changeToTreeViewScreen'),
        changeToListViewScreen: record('changeToListViewScreen', state => ({
            mode: { ...state.mode, screen: 'list-screen' },
        })),
        toggleTreeMode: record('toggleTreeMode', mockEnableTree),
        setTreeViewMode: (data: { mode: string }) => (state: any) => {
            mockCalls.push(`setTreeViewMode:${JSON.stringify(data)}`);
            return { tree: { ...state.tree, viewMode: data.mode } };
        },
    },
    main: {},
}));
jest.mock('../../states', () => ({ resources: {} }));

import { treeEnableActions } from '../tree_enable';
import { State } from '../../states';
import { TreeViewMode } from '../../lib/fumen/tree_types';

const SET_TREE_VIEW = `setTreeViewMode:${JSON.stringify({ mode: TreeViewMode.Tree })}`;

const createState = (overrides: { enabled?: boolean; viewMode?: TreeViewMode; screen?: string } = {}) => ({
    mode: { screen: overrides.screen ?? 'editor-screen' },
    tree: {
        enabled: overrides.enabled ?? false,
        nodes: [] as string[],
        viewMode: overrides.viewMode ?? TreeViewMode.List,
    },
    fumen: { pages: [{}, {}], currentIndex: 0 },
}) as unknown as State;

const apply = (state: State, next: any): any => ({ ...state, ...(next ?? {}) });

beforeEach(() => {
    mockCalls.length = 0;
});

describe('openTreeView', () => {
    test('shows the Tree tab on the List screen without creating a tree when it is off', () => {
        const state = createState();
        const next = apply(state, treeEnableActions.openTreeView()(state));

        expect(next.tree.enabled).toBe(false);
        expect(next.tree.nodes).toEqual([]);
        expect(next.tree.viewMode).toBe(TreeViewMode.Tree);
        expect(next.mode.screen).toBe('list-screen');
        expect(next.fumen).toBe(state.fumen);
        expect(mockCalls).toEqual(['changeToListViewScreen']);
    });

    test('opens the Tree screen as before when it is already on', () => {
        const state = createState({ enabled: true });
        treeEnableActions.openTreeView()(state);

        expect(mockCalls).toEqual(['changeToTreeViewScreen']);
    });
});

describe('enableTreeManagement', () => {
    test('creates the tree and focuses it when the Tree tab intro is shown', () => {
        const state = createState({ viewMode: TreeViewMode.Tree, screen: 'list-screen' });
        const next = apply(state, treeEnableActions.enableTreeManagement()(state));

        expect(mockCalls).toEqual(['toggleTreeMode', SET_TREE_VIEW]);
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe(TreeViewMode.Tree);
    });

    test('only creates the tree from the List tab', () => {
        const state = createState({ screen: 'list-screen' });
        const next = apply(state, treeEnableActions.enableTreeManagement()(state));

        expect(mockCalls).toEqual(['toggleTreeMode']);
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe(TreeViewMode.List);
    });

    test('does nothing when it is already on', () => {
        const state = createState({ enabled: true });
        expect(treeEnableActions.enableTreeManagement()(state)).toBeUndefined();
        expect(mockCalls).toEqual([]);
    });
});
