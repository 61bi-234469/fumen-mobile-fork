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
        const actions = { onTreeDisableRequest: jest.fn(), onViewModeChange: jest.fn() };
        const root = TreeViewToggle({
            actions,
            treeEnabled: false,
            currentViewMode: TreeViewMode.List,
            height: 40,
            ...overrides,
        }) as any;
        return {
            root,
            actions,
            list: byDatatest(root, 'btn-list-view-tab-list')[0],
            tree: byDatatest(root, 'btn-list-view-tab-tree')[0],
            switches: byDatatest(root, 'switch-tree-management'),
        };
    };

    test('with tree management off, shows both tabs, no switch, and List selected', () => {
        // OFF のあいだは viewMode が Tree のまま残っていても List を選択中として見せる
        const { list, tree, switches } = render({ currentViewMode: TreeViewMode.Tree });
        expect(switches).toHaveLength(0);
        expect(list.attributes['aria-checked']).toBe('true');
        expect(tree.attributes['aria-checked']).toBe('false');
        expect(tree.attributes.title).toBe('Turn on tree management and open the tree view');
    });

    test('with tree management off, Tree is passed on so the caller can confirm', () => {
        const { tree, actions } = render();
        tree.attributes.onclick();
        expect(actions.onViewModeChange).toHaveBeenCalledWith(TreeViewMode.Tree);
        expect(actions.onTreeDisableRequest).not.toHaveBeenCalled();
    });

    test('with tree management on, shows the switch after the tabs and asks before turning off', () => {
        const { root, list, tree, switches, actions } = render({
            treeEnabled: true, currentViewMode: TreeViewMode.Tree,
        });
        expect(tree.attributes['aria-checked']).toBe('true');
        expect(list.attributes['aria-checked']).toBe('false');
        expect(tree.attributes.title).toBe('Show pages in tree view');

        expect(switches).toHaveLength(1);
        expect(switches[0].attributes.role).toBe('switch');
        expect(switches[0].attributes['aria-checked']).toBe('true');
        expect(switches[0].attributes['aria-label']).toBe('Tree management');
        // タブが先、スイッチが後。List の位置は ON / OFF で動かない
        expect(root.children[0].attributes.datatest).toBe('list-view-tabs');

        switches[0].attributes.onclick();
        expect(actions.onTreeDisableRequest).toHaveBeenCalledTimes(1);
        expect(actions.onViewModeChange).not.toHaveBeenCalled();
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

    test('the width estimate grows only by the divider and the switch when turned on', () => {
        for (const density of ['label', 'icon'] as const) {
            const off = estimateTreeViewToggleWidth({ density, treeEnabled: false }, halfEm);
            const on = estimateTreeViewToggleWidth({ density, treeEnabled: true }, halfEm);
            expect(on - off).toBe(49);
        }
        expect(estimateTreeViewToggleWidth({ density: 'label', treeEnabled: false }, halfEm)).toBe(156);
        expect(estimateTreeViewToggleWidth({ density: 'icon', treeEnabled: false }, halfEm)).toBe(84);
    });
});
