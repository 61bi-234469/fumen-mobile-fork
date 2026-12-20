/**
 * @jest-environment jsdom
 */

import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';
import { resources as resourcesJa } from '../../locales/ja/translation';
import { EditViewTabs, estimateEditViewTabsWidth } from '../edit_view_tabs';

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

describe('EditViewTabs', () => {
    const render = (overrides = {}) => {
        const onSelect = jest.fn();
        const root = EditViewTabs({
            onSelect,
            screen: 'editor',
            value: 'field',
            pageCount: 7,
            leafCount: 3,
            ...overrides,
        }) as any;
        return { root, onSelect, tabs: root.children as any[] };
    };

    test('shows Field, List and Tree as one radio group', () => {
        const { root, tabs } = render();
        expect(root.attributes.datatest).toBe('edit-view-tabs');
        expect(root.attributes.role).toBe('radiogroup');
        expect(tabs.map(tab => tab.attributes.datatest)).toEqual([
            'btn-edit-view-field', 'btn-edit-view-list', 'btn-edit-view-tree',
        ]);
        expect(tabs.map(tab => tab.attributes['aria-checked'])).toEqual(['true', 'false', 'false']);
        expect(tabs.map(tab => tab.children[0].children[0])).toEqual(['crop_portrait', 'view_module', 'account_tree']);
    });

    test('counts pages on List and lines on Tree only from two lines', () => {
        expect(text(render().tabs[1])).toBe('view_moduleList7');
        expect(text(render().tabs[2])).toBe('account_treeTree3');
        // ツリー管理が OFF（0 本）や 1 本では Tree の件数を出さない
        expect(text(render({ leafCount: 0 }).tabs[2])).toBe('account_treeTree');
        expect(text(render({ leafCount: 1 }).tabs[2])).toBe('account_treeTree');
    });

    test('drops the counts first and then the labels', () => {
        expect(render({ density: 'label' }).tabs.map(text)).toEqual([
            'crop_portraitField', 'view_moduleList', 'account_treeTree',
        ]);
        expect(render({ density: 'icon' }).tabs.map(text)).toEqual(['crop_portrait', 'view_module', 'account_tree']);
    });

    test('selects another view and ignores the selected one', () => {
        const { tabs, onSelect } = render({ screen: 'list', value: 'list' });
        tabs[1].attributes.onclick();
        tabs[0].attributes.onclick();
        tabs[2].attributes.onclick();
        expect(onSelect.mock.calls).toEqual([['field'], ['tree']]);
    });

    test('the arrow keys focus the tab drawn on the next screen', () => {
        jest.useFakeTimers();
        try {
            const { tabs, onSelect } = render();
            const event = { key: 'ArrowRight', preventDefault: jest.fn(), stopPropagation: jest.fn() };
            tabs[0].attributes.onkeydown(event);
            expect(onSelect.mock.calls).toEqual([['list']]);
            expect(event.stopPropagation).toHaveBeenCalled();

            // Edit から編集用 List へ移るとタブは描き直される。描画のあとに出てきた List タブへフォーカスする
            const redrawn = document.createElement('button');
            redrawn.setAttribute('datatest', 'btn-edit-view-list');
            document.body.appendChild(redrawn);
            jest.runAllTimers();
            expect(document.activeElement).toBe(redrawn);
            redrawn.remove();
        } finally {
            jest.useRealTimers();
        }
    });

    test('Tab moves the focus instead of reaching the List shortcut', () => {
        const { tabs, onSelect } = render();
        const event = { key: 'Tab', preventDefault: jest.fn(), stopPropagation: jest.fn() };
        tabs[0].attributes.onkeydown(event);
        expect(event.stopPropagation).toHaveBeenCalled();
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(onSelect).not.toHaveBeenCalled();
    });

    test('shows shortcut labels for each tab', () => {
        const { tabs } = render({ fieldShortcutLabel: 'H', listShortcutLabel: 'Tab', treeShortcutLabel: 'T' });
        expect(tabs.map(tab => text(tab.children[tab.children.length - 1]))).toEqual(['H', 'Tab', 'T']);
    });

    test('keeps English labels and a Japanese tooltip in Japanese', async () => {
        await i18next.changeLanguage('ja');
        const { tabs } = render({ density: 'label' });
        expect(tabs.map(tab => text(tab.children[1]))).toEqual(['Field', 'List', 'Tree']);
        expect(tabs[0].attributes.title).toBe('盤面の編集に切り替え');
        await i18next.changeLanguage('en');
    });

    test('the width estimate matches each density', () => {
        const props = { pageCount: 5, leafCount: 0 };
        // Field 79 + List(件数 5) 94 + Tree 72 + 間 2 × 2 + 余白 3 × 2
        expect(estimateEditViewTabsWidth(props, 'label-badge', halfEm)).toBe(79 + 94 + 72 + 4 + 6);
        expect(estimateEditViewTabsWidth(props, 'label', halfEm)).toBe(79 + 72 + 72 + 4 + 6);
        expect(estimateEditViewTabsWidth(props, 'icon', halfEm)).toBe(32 * 3 + 4 + 6);
    });
});
