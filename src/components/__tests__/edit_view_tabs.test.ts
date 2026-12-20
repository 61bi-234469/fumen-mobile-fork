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

    test('drops the counts first', () => {
        expect(render({ density: 'label' }).tabs.map(text)).toEqual([
            'crop_portraitField', 'view_moduleList', 'account_treeTree',
        ]);
    });

    describe('one button in place of the tabs', () => {
        const single = (overrides = {}) => {
            const result = render({ density: 'button', ...overrides });
            return { ...result, button: result.tabs[0] };
        };
        const pointer = (button: any, holdMs: number) => {
            button.attributes.onpointerdown();
            jest.advanceTimersByTime(holdMs);
            button.attributes.onpointerup();
            button.attributes.onclick({ preventDefault: jest.fn() });
        };

        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        test('Edit shows a List button that opens List and opens Tree on a long press', () => {
            const { root, tabs, button, onSelect } = single();
            expect(root.attributes.role).toBeUndefined();
            expect(tabs).toHaveLength(1);
            expect(button.attributes.datatest).toBe('edit-view-tabs-single');
            expect(button.attributes['data-view']).toBe('list');
            expect(button.attributes['data-current']).toBe('field');
            expect(text(button.children[0])).toBe('view_module');
            expect(text(button.children[1].children[0])).toBe('List');
            expect(button.attributes.title).toBe('Show pages in list view (long press: Tree)');

            pointer(button, 100);
            pointer(button, 500);
            expect(onSelect.mock.calls).toEqual([['list'], ['tree']]);
        });

        test('List and Tree show a Field back button beside List / Tree tabs', () => {
            const { root, onSelect } = render({ screen: 'list', value: 'list', density: 'button' });
            expect(root.attributes.datatest).toBe('edit-view-tabs');
            expect(root.attributes.role).toBeUndefined();
            const [backGroup, tabGroup] = root.children;

            // Field は戻るボタン。ラベルはアイコンの下に置き、縦長にしない
            const back = backGroup.children[0];
            expect(backGroup.children).toHaveLength(1);
            expect(back.attributes.datatest).toBe('btn-edit-view-field');
            expect(back.attributes.role).toBeUndefined();
            expect(back.attributes['aria-label']).toBe('Edit the field');
            expect(text(back)).toBe('crop_portraitField');
            expect(back.attributes.style.flexDirection).toBe('column');
            expect(parseInt(back.attributes.style.minWidth, 10))
                .toBeGreaterThanOrEqual(parseInt(back.attributes.style.height, 10));

            // List / Tree はラベル付きのタブ。件数は出さない
            expect(tabGroup.attributes.role).toBe('radiogroup');
            expect(tabGroup.children.map((tab: any) => tab.attributes.datatest)).toEqual([
                'btn-edit-view-list', 'btn-edit-view-tree',
            ]);
            expect(tabGroup.children.map((tab: any) => tab.attributes['aria-checked'])).toEqual(['true', 'false']);
            expect(tabGroup.children.map(text)).toEqual(['view_moduleList', 'account_treeTree']);

            back.attributes.onclick();
            tabGroup.children[1].attributes.onclick();
            tabGroup.children[0].attributes.onclick();
            expect(onSelect.mock.calls).toEqual([['field'], ['tree']]);

            const tree = render({ screen: 'list', value: 'tree', density: 'button' });
            expect(tree.root.children[1].children.map((tab: any) => tab.attributes['aria-checked']))
                .toEqual(['false', 'true']);
        });

        test('arrow keys on the List / Tree tabs switch between List and Tree only', () => {
            const { root, onSelect } = render({ screen: 'list', value: 'tree', density: 'button' });
            const event = (key: string) => ({ key, preventDefault: jest.fn(), stopPropagation: jest.fn() });
            const treeTab = root.children[1].children[1];
            treeTab.attributes.onkeydown(event('ArrowRight'));
            treeTab.attributes.onkeydown(event('ArrowLeft'));
            expect(onSelect.mock.calls).toEqual([['list'], ['list']]);
        });

        test('the List screen estimate covers the Field button and both tabs', () => {
            const props = { pageCount: 5, leafCount: 0 };
            // 戻るボタン 40 + 間 4 + List(余白 8) 64 + Tree 64 + 間 2 + 溝の余白 3 × 4
            expect(estimateEditViewTabsWidth({ ...props, screen: 'list' }, 'button', halfEm))
                .toBe(40 + 4 + 64 + 64 + 2 + 12);
            // stacked は 3 つとも最小幅 40
            expect(estimateEditViewTabsWidth({ ...props, screen: 'list' }, 'stacked', halfEm))
                .toBe(40 + 4 + 40 + 40 + 2 + 12);
            expect(estimateEditViewTabsWidth({ ...props, screen: 'list' }, 'label', halfEm))
                .toBe(estimateEditViewTabsWidth(props, 'label', halfEm));
        });

        test('a long press that leaves the button does not swallow the next key press', () => {
            const { button, onSelect } = single();
            button.attributes.onpointerdown();
            jest.advanceTimersByTime(500);
            button.attributes.onpointerleave();
            button.attributes.onkeydown({ key: 'Enter', stopPropagation: jest.fn() });
            button.attributes.onclick({ preventDefault: jest.fn() });
            expect(onSelect.mock.calls).toEqual([['tree'], ['list']]);
        });

        test('keeps the same width for Field and List by stacking the other label out of sight', () => {
            const [shown, sizer] = single().button.children[1].children;
            expect(text(shown)).toBe('List');
            expect(text(sizer)).toBe('Field');
            expect(sizer.attributes['aria-hidden']).toBe('true');
            expect(sizer.attributes.style.visibility).toBe('hidden');
            expect(shown.attributes.style.gridArea).toBe(sizer.attributes.style.gridArea);
        });

        test('stacked puts the label under the icon and stays wider than tall', () => {
            const edit = single({ density: 'stacked' });
            expect(edit.button.attributes['data-view']).toBe('list');
            expect(edit.button.attributes.style.flexDirection).toBe('column');
            expect(edit.button.attributes.style.fontSize).toBe('10px');
            expect(text(edit.button.children[1].children[0])).toBe('List');
            expect(parseInt(edit.button.attributes.style.minWidth, 10))
                .toBeGreaterThanOrEqual(parseInt(edit.button.attributes.style.height, 10));
            // 長押しで Tree へ移るのは横並びと同じ
            pointer(edit.button, 500);
            expect(edit.onSelect.mock.calls).toEqual([['tree']]);

            const list = render({ screen: 'list', value: 'list', density: 'stacked' });
            const tabs = list.root.children[1].children;
            expect(tabs.map((tab: any) => tab.attributes.style.flexDirection)).toEqual(['column', 'column']);
            expect(tabs.map(text)).toEqual(['view_moduleList', 'account_treeTree']);
            // 1 ボタンは Field と List の広い方。どちらも最小幅 40 に収まる
            expect(estimateEditViewTabsWidth({ pageCount: 5, leafCount: 0 }, 'stacked', halfEm)).toBe(40 + 6);
        });

        test('is wider than tall', () => {
            // 高さはタブ 34px + 余白 3 × 2
            expect(estimateEditViewTabsWidth({ pageCount: 5, leafCount: 0 }, 'button', halfEm)).toBeGreaterThan(34 + 6);
        });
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
        // ボタンひとつは Field と List の広い方（Field 79）+ 余白 3 × 2
        expect(estimateEditViewTabsWidth(props, 'button', halfEm)).toBe(79 + 6);
    });
});
