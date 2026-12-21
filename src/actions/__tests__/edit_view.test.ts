/**
 * @jest-environment jsdom
 */

const mockCalls: string[] = [];
const record = (name: string) => (data?: unknown) => () => {
    mockCalls.push(data === undefined ? name : `${name}:${JSON.stringify(data)}`);
    return undefined;
};

jest.mock('../../actions', () => ({
    actions: {
        changeToEditorFromListView: record('changeToEditorFromListView'),
        changeToListViewScreen: record('changeToListViewScreen'),
        setTreeViewMode: record('setTreeViewMode'),
        openTreeView: record('openTreeView'),
    },
    main: {},
}));
jest.mock('../../states', () => ({ resources: {} }));

import { editViewActions } from '../edit_view';
import { State } from '../../states';
import { Screens } from '../../lib/enums';
import { TreeViewMode } from '../../lib/fumen/tree_types';
import { EditView } from '../../components/edit_view_tabs';

const LIST = `setTreeViewMode:${JSON.stringify({ mode: TreeViewMode.List })}`;
const TREE = `setTreeViewMode:${JSON.stringify({ mode: TreeViewMode.Tree })}`;

const select = (screen: Screens, view: EditView) => {
    const state = { mode: { screen }, tree: { enabled: false, viewMode: TreeViewMode.Tree } } as unknown as State;
    editViewActions.selectEditView({ view })(state);
    return [...mockCalls];
};

beforeEach(() => {
    mockCalls.length = 0;
});

describe('selectEditView', () => {
    test.each([
        [Screens.Editor, 'field', []],
        [Screens.Editor, 'list', [LIST, 'changeToListViewScreen']],
        [Screens.Editor, 'tree', ['openTreeView']],
        [Screens.ListView, 'field', ['changeToEditorFromListView']],
        [Screens.ListView, 'list', [LIST]],
        [Screens.ListView, 'tree', [TREE]],
    ] as const)('on %s, %s calls %j', (screen, view, expected) => {
        expect(select(screen, view)).toEqual(expected);
    });

    test('opens List even when the last editing view was Tree', () => {
        // 直前の viewMode は Tree。List タブは List を明示してから画面を移る
        expect(select(Screens.Editor, 'list')[0]).toBe(LIST);
    });

    test('never creates a tree and does nothing outside the editing screens', () => {
        expect(select(Screens.Reader, 'tree')).toEqual([]);
        expect(select(Screens.Reader, 'list')).toEqual([]);
        expect(mockCalls).not.toContain('toggleTreeMode');
    });
});
