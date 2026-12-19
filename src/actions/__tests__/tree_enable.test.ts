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
        // 実物と同じく、Tree が OFF なら作ってから画面を開く
        changeToTreeViewScreen: record('changeToTreeViewScreen', state => ({
            ...(state.tree.enabled ? {} : mockEnableTree(state)),
            mode: { ...state.mode, screen: 'tree-screen' },
        })),
        toggleTreeMode: record('toggleTreeMode', mockEnableTree),
        setTreeViewMode: record('setTreeViewMode', state => ({ tree: { ...state.tree, viewMode: 'tree' } })),
        changeConfirmTreeEnable: (data: { enable: boolean }) => (state: any) => {
            mockCalls.push(`changeConfirmTreeEnable:${JSON.stringify(data)}`);
            return { mode: { ...state.mode, confirmTreeEnable: data.enable } };
        },
    },
    main: {},
}));
const mockSaveUserSettings = jest.fn();
jest.mock('../user_settings', () => ({
    saveUserSettingsFromState: (state: any) => {
        mockSaveUserSettings(state.mode.confirmTreeEnable);
        return undefined;
    },
}));
const mockShowToast = jest.fn();
jest.mock('../../lib/toast', () => ({ showToast: (...args: any[]) => mockShowToast(...args) }));
jest.mock('../../states', () => ({ resources: {} }));

import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';
import { treeEnableActions } from '../tree_enable';
import { State, TreeEnableIntent } from '../../states';
import { TreeViewMode } from '../../lib/fumen/tree_types';

const SET_TREE_VIEW = `setTreeViewMode:${JSON.stringify({ mode: TreeViewMode.Tree })}`;

const createState = (overrides: { enabled?: boolean; confirm?: boolean; intent?: TreeEnableIntent | null } = {}) => ({
    mode: { screen: 'list-screen', confirmTreeEnable: overrides.confirm ?? true },
    modal: { menu: false, treeDisableConfirm: false, treeEnableConfirm: overrides.intent != null },
    temporary: { treeEnableIntent: overrides.intent ?? null, listViewImportText: '' },
    tree: { enabled: overrides.enabled ?? false, nodes: [] as string[], viewMode: 'list' },
    pageStrip: { open: false },
    fumen: { pages: [{}, {}], currentIndex: 0 },
}) as unknown as State;

const apply = (state: State, next: any): any => ({ ...state, ...(next ?? {}) });

beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: { en: { translation: resourcesEn } } });
});

beforeEach(() => {
    mockCalls.length = 0;
    mockSaveUserSettings.mockClear();
    mockShowToast.mockClear();
});

describe('requestTreeEnable', () => {
    test.each(['screen', 'viewMode', 'panel'] as const)(
        'opens the confirm for "%s" without creating a tree', (intent) => {
            const state = createState();
            const next = apply(state, treeEnableActions.requestTreeEnable({ intent })(state));

            expect(next.modal.treeEnableConfirm).toBe(true);
            expect(next.temporary.treeEnableIntent).toBe(intent);
            expect(next.tree).toBe(state.tree);
            expect(next.fumen).toBe(state.fumen);
            expect(mockCalls).toEqual([]);
            expect(mockShowToast).not.toHaveBeenCalled();
        },
    );

    test('skips the confirm and shows a toast when the setting is off', () => {
        const state = createState({ confirm: false });
        const next = apply(state, treeEnableActions.requestTreeEnable({ intent: 'viewMode' })(state));

        expect(next.modal.treeEnableConfirm).toBe(false);
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe('tree');
        expect(mockCalls).toEqual(['toggleTreeMode', SET_TREE_VIEW]);
        expect(mockShowToast).toHaveBeenCalledWith('Tree management turned on');
    });

    test.each([
        ['screen', ['changeToTreeViewScreen']],
        ['viewMode', [SET_TREE_VIEW]],
        ['panel', []],
    ] as const)('runs "%s" without confirm or re-creating the tree when it is already on', (intent, calls) => {
        const state = createState({ enabled: true });
        const next = apply(state, treeEnableActions.requestTreeEnable({ intent })(state));

        expect(next.modal.treeEnableConfirm).toBe(false);
        expect(next.tree.nodes).toEqual([]);
        expect(mockCalls).toEqual(calls);
        expect(mockShowToast).not.toHaveBeenCalled();
    });
});

describe('acceptTreeEnable', () => {
    test('"screen" creates the tree by opening the Tree screen', () => {
        const state = createState({ intent: 'screen' });
        const next = apply(state, treeEnableActions.acceptTreeEnable({ dontShowAgain: false })(state));

        expect(mockCalls).toEqual(['changeToTreeViewScreen']);
        expect(next.tree.enabled).toBe(true);
        expect(next.mode.screen).toBe('tree-screen');
        expect(next.modal.treeEnableConfirm).toBe(false);
        expect(next.temporary.treeEnableIntent).toBeNull();
        expect(next.mode.confirmTreeEnable).toBe(true);
        expect(mockSaveUserSettings).not.toHaveBeenCalled();
    });

    test('"viewMode" creates the tree and shows it without leaving the screen', () => {
        const state = createState({ intent: 'viewMode' });
        const next = apply(state, treeEnableActions.acceptTreeEnable({ dontShowAgain: false })(state));

        expect(mockCalls).toEqual(['toggleTreeMode', SET_TREE_VIEW]);
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe('tree');
        expect(next.mode.screen).toBe('list-screen');
    });

    test('"panel" only creates the tree', () => {
        const state = createState({ intent: 'panel' });
        const next = apply(state, treeEnableActions.acceptTreeEnable({ dontShowAgain: false })(state));

        expect(mockCalls).toEqual(['toggleTreeMode']);
        expect(next.tree.enabled).toBe(true);
        expect(next.tree.viewMode).toBe('list');
        expect(next.mode.screen).toBe('list-screen');
    });

    test('"don\'t show again" turns the setting off and saves the settings before creating the tree', () => {
        const state = createState({ intent: 'viewMode' });
        const next = apply(state, treeEnableActions.acceptTreeEnable({ dontShowAgain: true })(state));

        expect(next.mode.confirmTreeEnable).toBe(false);
        // 保存の時点で、新しい値が state に入っている
        expect(mockSaveUserSettings).toHaveBeenCalledWith(false);
        expect(mockCalls).toEqual([
            'changeConfirmTreeEnable:{"enable":false}', 'toggleTreeMode', SET_TREE_VIEW,
        ]);
        expect(next.tree.enabled).toBe(true);
    });

    test('does nothing but close when no request is pending', () => {
        const state = createState();
        const next = apply(state, treeEnableActions.acceptTreeEnable({ dontShowAgain: false })(state));

        expect(mockCalls).toEqual([]);
        expect(next.tree.enabled).toBe(false);
    });
});

describe('cancelTreeEnable', () => {
    test('closes the confirm and changes neither the tree nor the setting', () => {
        const state = createState({ intent: 'screen' });
        const next = apply(state, treeEnableActions.cancelTreeEnable()(state));

        expect(next.modal.treeEnableConfirm).toBe(false);
        expect(next.temporary.treeEnableIntent).toBeNull();
        expect(next.tree).toBe(state.tree);
        expect(next.mode).toBe(state.mode);
        expect(mockCalls).toEqual([]);
        expect(mockSaveUserSettings).not.toHaveBeenCalled();
    });
});
