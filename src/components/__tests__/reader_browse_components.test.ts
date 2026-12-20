/**
 * @jest-environment jsdom
 */

import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';
import { resources as resourcesJa } from '../../locales/ja/translation';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import { TreeNode } from '../../lib/fumen/tree_types';
import { ListViewGrid } from '../list_view/list_view_grid';
import { FumenGraph } from '../tree/fumen_graph';
import { ReaderViewTabs } from '../reader_view_tabs';
import { FLOATING_EDIT_BUTTON_SIZE, FloatingEditButton } from '../tools/floating_edit_button';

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
const byDatatestPrefix = (root: any, prefix: string) => findAll(
    root, node => typeof node.attributes?.datatest === 'string' && node.attributes.datatest.startsWith(prefix),
);
const byName = (root: any, name: string) => findAll(root, node => node.nodeName === name);
const text = (vnode: any): string => (typeof vnode === 'string' || typeof vnode === 'number'
    ? `${vnode}` : (vnode?.children ?? []).map(text).join(''));

const flags = { lock: false, mirror: false, colorize: true, rise: false, quiz: false };
// ページ 1 だけコメントを書き、ページ 2 は踏襲、ページ 0 は空
const pages = [
    { index: 0, field: { obj: new Field({}) }, comment: { text: '' }, flags: { ...flags } },
    { index: 1, field: { ref: 0 }, comment: { text: 'hello' }, flags: { ...flags } },
    { index: 2, field: { ref: 0 }, comment: { ref: 1 }, flags: { ...flags } },
] as unknown as Page[];

const nodes: TreeNode[] = [
    { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
    { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b', 'c'] },
    { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
    { id: 'c', parentId: 'a', pageIndex: 2, childrenIds: [] },
];

beforeAll(async () => {
    await i18next.init({
        lng: 'en',
        resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
    });
});

describe('ListViewGrid (read-only)', () => {
    const render = (onSelect = jest.fn()) => ListViewGrid({
        pages,
        onSelect,
        guideLineColor: true,
        containerWidth: 375,
        containerHeight: 500,
        scale: 1,
        trimTopBlank: false,
        currentIndex: 2,
        datatest: 'reader-browse-list',
        readonly: true,
        actions: { onSelect },
    } as any) as any;

    test('has no comment inputs, drag attributes or drop indicators', () => {
        const root = render();
        expect(root.attributes.datatest).toBe('reader-browse-list');
        expect(byName(root, 'textarea')).toHaveLength(0);
        expect(byDatatestPrefix(root, 'drop-indicator')).toHaveLength(0);
        const items = byDatatestPrefix(root, 'list-view-item-');
        expect(items).toHaveLength(3);
        items.forEach((item) => {
            expect(item.attributes.draggable).toBeUndefined();
            expect(item.attributes.ondragstart).toBeUndefined();
            expect(item.attributes.ontouchstart).toBeUndefined();
            expect(item.attributes.role).toBe('button');
        });
    });

    test('shows comments as text, keeps the green highlight and leaves empty comments blank', () => {
        const root = render();
        const comment = (index: number) => byDatatestPrefix(root, `list-view-comment-${index}`)[0];
        expect(text(comment(0))).toBe('');
        expect(text(comment(1))).toBe('hello');
        expect(comment(1).attributes.style.backgroundColor).toBe('#43a047');
        // 踏襲したコメントは緑にしない
        expect(text(comment(2))).toBe('hello');
        expect(comment(2).attributes.style.backgroundColor).toBe('#fff');
        expect(JSON.stringify(root)).not.toContain(i18next.t('EditorUi.CommentPlaceholder'));
    });

    test('marks the current page and selects with a click, Enter or Space', () => {
        const onSelect = jest.fn();
        const root = render(onSelect);
        const item = byDatatestPrefix(root, 'list-view-item-2')[0];
        expect(item.attributes['aria-current']).toBe('page');
        item.attributes.onclick();
        const key = (k: string) => ({ key: k, preventDefault: jest.fn(), stopPropagation: jest.fn() });
        item.attributes.onkeydown(key('Enter'));
        item.attributes.onkeydown(key(' '));
        item.attributes.onkeydown(key('a'));
        expect(onSelect.mock.calls).toEqual([[2], [2], [2]]);
    });
});

describe('FumenGraph (read-only)', () => {
    const render = (onSelect = jest.fn()) => FumenGraph({
        pages,
        tree: { nodes, rootId: 'v', version: 1 },
        guideLineColor: true,
        activeNodeId: 'c',
        containerWidth: 375,
        containerHeight: 500,
        scale: 1,
        trimTopBlank: false,
        readonly: true,
        containerDatatest: 'reader-browse-tree',
        actions: { onSelect },
    }) as any;

    test('uses its own container datatest and draws no edit controls or inputs', () => {
        const root = render();
        expect(root.attributes.datatest).toBe('reader-browse-tree');
        expect(byDatatestPrefix(root, 'fumen-graph-container')).toHaveLength(0);
        const editPrefixes = [
            'btn-tree-insert-', 'btn-tree-branch-', 'btn-tree-copy-', 'btn-tree-node-delete-', 'tree-handle-',
            'tree-page-link-', 'btn-tree-root-add-ghost',
        ];
        editPrefixes.forEach((prefix) => {
            expect(byDatatestPrefix(root, prefix)).toHaveLength(0);
        });
        expect(byName(root, 'textarea')).toHaveLength(0);
        expect(byDatatestPrefix(root, 'tree-node-')).toHaveLength(3);
    });

    test('shows comments as text and selects a node from the card or its comment', () => {
        const onSelect = jest.fn();
        const root = render(onSelect);
        const comment = byDatatestPrefix(root, 'tree-comment-b')[0];
        expect(text(comment)).toBe('hello');
        comment.attributes.onclick();
        const card = byDatatestPrefix(root, 'tree-node-c')[0];
        expect(card.attributes['aria-current']).toBe('page');
        card.attributes.onclick();
        card.attributes.onkeydown({ key: 'Enter', preventDefault: jest.fn(), stopPropagation: jest.fn() });
        expect(onSelect.mock.calls).toEqual([['b'], ['c'], ['c']]);
    });
});

describe('ReaderViewTabs', () => {
    const render = (overrides = {}) => ReaderViewTabs({
        value: 'list',
        treeVisible: true,
        pageCount: 12,
        leafCount: 3,
        onSelect: jest.fn(),
        ...overrides,
    }) as any;

    const tabs = (root: any) => byDatatestPrefix(root, 'btn-reader-view-');

    test('shows Field, List and Tree as a radio group with counts', () => {
        const root = render();
        expect(root.attributes.datatest).toBe('reader-view-tabs');
        expect(root.attributes.role).toBe('radiogroup');
        expect(tabs(root).map((tab: any) => tab.attributes.datatest)).toEqual([
            'btn-reader-view-field', 'btn-reader-view-list', 'btn-reader-view-tree',
        ]);
        expect(tabs(root).map((tab: any) => tab.attributes['aria-checked'])).toEqual(['false', 'true', 'false']);
        expect(text(tabs(root)[1])).toContain('12');
        expect(text(tabs(root)[2])).toContain('3');
        expect(tabs(root)[2].attributes['aria-label']).toContain('3');
    });

    test('hides the Tree tab without tree data and omits the count for a single line', () => {
        expect(tabs(render({ treeVisible: false })).map((tab: any) => tab.attributes.datatest))
            .toEqual(['btn-reader-view-field', 'btn-reader-view-list']);
        expect(text(tabs(render({ leafCount: 1 }))[2])).toBe(`account_tree${i18next.t('ReaderView.Tree')}`);
    });

    test('keeps English labels in Japanese', async () => {
        await i18next.changeLanguage('ja');
        expect(tabs(render()).map((tab: any) => text(tab.children[1]))).toEqual(['Field', 'List', 'Tree']);
        await i18next.changeLanguage('en');
    });

    test('drops the counts first and then turns into one button when the toolbar is narrow', () => {
        const label = tabs(render({ density: 'label' }));
        expect(text(label[1])).toBe(`view_module${i18next.t('ReaderView.List')}`);
        expect(text(label[2])).toBe(`account_tree${i18next.t('ReaderView.Tree')}`);

        // Field 表示中は List へ移るボタン。読み上げ名に件数が残る
        const onField = render({ value: 'field', density: 'button' });
        const listButton = onField.children[0];
        expect(listButton.attributes.datatest).toBe('reader-view-tabs-single');
        expect(listButton.attributes['data-view']).toBe('list');
        expect(listButton.attributes['aria-label']).toContain('12');
        // List 表示中は盤面へ戻るボタン
        expect(render({ density: 'button' }).children[0].attributes['data-view']).toBe('field');
        // Tree がなければ長押しでは何もしない。長押しのあとの click でも List へ移らない
        jest.useFakeTimers();
        try {
            const onSelect = jest.fn();
            const noTree = render({ onSelect, value: 'field', density: 'button', treeVisible: false }).children[0];
            expect(noTree.attributes.title).toBe(i18next.t('ReaderView.ListTitle', { count: 12 }));
            noTree.attributes.onpointerdown();
            jest.advanceTimersByTime(500);
            noTree.attributes.onpointerup();
            noTree.attributes.onclick({ preventDefault: jest.fn() });
            expect(onSelect).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    test('arrow keys move the selection and do not reach the page shortcuts', () => {
        const onSelect = jest.fn();
        const root = render({ onSelect, value: 'field' });
        const event = (key: string) => ({
            key, preventDefault: jest.fn(), stopPropagation: jest.fn(),
        });
        const left = event('ArrowLeft');
        tabs(root)[0].attributes.onkeydown(left);
        tabs(root)[0].attributes.onkeydown(event('ArrowRight'));
        expect(onSelect.mock.calls).toEqual([['tree'], ['list']]);
        expect(left.stopPropagation).toHaveBeenCalled();
    });
});

describe('FloatingEditButton', () => {
    const render = (overrides = {}) => FloatingEditButton({
        right: 8,
        bottom: 93,
        onClick: jest.fn(),
        ...overrides,
    }) as any;

    test('floats at the given bottom-right corner and edits on click', () => {
        const onClick = jest.fn();
        const root = render({ onClick });
        expect(root.attributes.style).toMatchObject({ position: 'fixed', right: '8px', bottom: '93px' });
        expect(root.attributes.datatest).toBe('btn-writable-in-reader');
        expect(root.attributes['aria-label']).toBe(i18next.t('ReaderView.EditTitle'));
        root.attributes.onclick();
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    test('is a filled round button with only the pencil icon', () => {
        const root = render();
        expect(root.attributes.style).toMatchObject({
            width: `${FLOATING_EDIT_BUTTON_SIZE}px`,
            height: `${FLOATING_EDIT_BUTTON_SIZE}px`,
            borderRadius: '50%',
            color: '#fff',
        });
        expect(root.attributes.className).not.toContain('corner-glass');
        expect(text(root)).toBe('mode_edit');
    });
});
