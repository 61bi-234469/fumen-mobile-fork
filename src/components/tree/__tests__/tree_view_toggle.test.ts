/**
 * @jest-environment jsdom
 */

import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { TreeViewMode } from '../../../lib/fumen/tree_types';
import { estimateTreeViewToggleWidth, TreeViewToggle } from '../tree_view_toggle';

const findAll = (vnode: any, predicate: (node: any) => boolean, found: any[] = []): any[] => {
    if (vnode === null || typeof vnode !== 'object') {
        return found;
    }
    if (predicate(vnode)) {
        found.push(vnode);
    }
    (vnode.children ?? []).forEach((child: any) => findAll(child, predicate, found));
    return found;
};
const byDatatest = (root: any, datatest: string) => findAll(root, node => node.attributes?.datatest === datatest);
const text = (vnode: any): string => (typeof vnode === 'string' || typeof vnode === 'number'
    ? `${vnode}` : (vnode?.children ?? []).map(text).join(''));

// 1文字 = 文字サイズの半分の幅とみなす測定関数
const halfEm = (value: string, size: number) => value.length * size * .5;

beforeAll(async () => {
    await i18next.init({
        lng: 'en',
        resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
    });
});

describe('TreeViewToggle', () => {
    const render = (overrides = {}) => {
        const actions = { onViewModeChange: jest.fn() };
        const root = TreeViewToggle({
            actions,
            currentViewMode: TreeViewMode.List,
            height: 40,
            ...overrides,
        }) as any;
        return {
            root,
            actions,
            list: byDatatest(root, 'btn-list-view-tab-list')[0],
            tree: byDatatest(root, 'btn-list-view-tab-tree')[0],
        };
    };

    test('shows only the List / Tree tabs, with no on/off switch in the toolbar', () => {
        const { root, list, tree } = render();
        expect(byDatatest(root, 'switch-tree-management')).toHaveLength(0);
        expect(root.children).toHaveLength(1);
        expect(root.children[0].attributes.datatest).toBe('list-view-tabs');
        expect(list.attributes['aria-checked']).toBe('true');
        expect(tree.attributes['aria-checked']).toBe('false');
        expect(tree.attributes.title).toBe('Show pages in tree view');
    });

    test('selects the Tree tab from the view mode alone, so it can show the intro while off', () => {
        const { list, tree } = render({ currentViewMode: TreeViewMode.Tree });
        expect(tree.attributes['aria-checked']).toBe('true');
        expect(list.attributes['aria-checked']).toBe('false');
    });

    test('passes the chosen view mode on', () => {
        const { tree, list, actions } = render();
        tree.attributes.onclick();
        list.attributes.onclick();
        expect(actions.onViewModeChange.mock.calls).toEqual([[TreeViewMode.Tree], [TreeViewMode.List]]);
    });

    test('uses the same icons and English labels as the Reader tabs, also in Japanese', async () => {
        await i18next.changeLanguage('ja');
        const { list, tree } = render();
        expect(text(list)).toBe('view_moduleList');
        expect(text(tree)).toBe('account_treeTree');
        expect(list.attributes['aria-label']).toBe('ページをList表示に切り替え');
        await i18next.changeLanguage('en');
    });

    test('icon density drops the labels but keeps the accessible names and shortcut hints', () => {
        const { list, tree } = render({ density: 'icon', listShortcutLabel: 'Tab', treeShortcutLabel: 'T' });
        expect(text(list)).toBe('view_moduleTab');
        expect(text(tree)).toBe('account_treeT');
        expect(list.attributes['aria-label']).toBe('Show pages in list view');
        expect(list.attributes.style.width).toBe('36px');
        // 表記はアイコンの下に並べ、重ねない
        expect(list.attributes.style.flexDirection).toBe('column');
    });

    test('estimates the width of the tabs alone', () => {
        expect(estimateTreeViewToggleWidth({ density: 'label' }, halfEm)).toBe(156);
        expect(estimateTreeViewToggleWidth({ density: 'icon' }, halfEm)).toBe(84);
    });
});
