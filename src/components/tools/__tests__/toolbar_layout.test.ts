import {
    chooseSharedTabsDensity, chooseToolbarTier, getLabeledTransferWidths, getOffsetPivotColumns, getPageTextWidth,
    TabsWidthEstimator, TOOLBAR_METRICS, ToolbarFitInput,
} from '../toolbar_layout';
import { estimateTextWidth } from '../../../lib/text_measure';
import { AppActionCluster } from '../app_action_cluster';
import { estimateReaderViewTabsWidth } from '../../reader_view_tabs';
import { estimateEditViewTabsWidth } from '../../edit_view_tabs';
import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../../locales/en/translation';

beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: { en: { translation: resourcesEn } } });
});

// 1文字 = 文字サイズの半分の幅とみなす測定関数
const halfEm = (text: string, size: number) => text.length * size * .5;

const fit = (input: Omit<ToolbarFitInput, 'measure'>, measure = halfEm) => chooseToolbarTier({ ...input, measure });

// タブの幅をそのまま指定する見積もり。密度ごとの差だけを見たいテストで使う。
// stacked は button と同じ幅にして、段の選び方の表を button までで確かめる。stacked は stackedTabs で確かめる
const fakeTabs: TabsWidthEstimator = density => (
    { 'label-badge': 250, label: 200, button: 100, stacked: 100 }
)[density];
const stackedTabs: TabsWidthEstimator = density => (
    { 'label-badge': 250, label: 200, button: 100, stacked: 46 }
)[density];

describe('chooseToolbarTier', () => {
    // まずページ表示をバーの中心に置ける段を探し（Edit 415 / 336 / 312、Reader 337 / 272 / 254）、
    // どれも入らなければ中心からずれてもよい段を探す（Edit 365 / 287 / 264、Reader 292 / 231 / 214）
    test.each([
        ['editor', 415, 'normal'],
        ['editor', 414, 'compact'],
        ['editor', 336, 'compact'],
        ['editor', 335, 'narrow'],
        ['editor', 312, 'narrow'],
        ['editor', 311, 'compact'],
        ['editor', 287, 'compact'],
        ['editor', 286, 'narrow'],
        ['editor', 264, 'narrow'],
        ['reader', 337, 'normal'],
        ['reader', 336, 'compact'],
        ['reader', 272, 'compact'],
        ['reader', 271, 'narrow'],
        ['reader', 254, 'narrow'],
        ['reader', 253, 'compact'],
        ['reader', 231, 'compact'],
        ['reader', 230, 'narrow'],
    ] as const)('%s without tabs at %ipx uses the %s tier', (screen, width, tier) => {
        const result = fit({ screen, width, currentPage: 1, maxPage: 5 });
        expect(result.tier).toBe(tier);
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
        expect(result.pageText).toBe('1 / 5');
        expect(result.pageTitle).toBeUndefined();
        expect(result.hideSettings).toBe(false);
    });

    test('required widths match the design table when the page text fits the minimum width', () => {
        // 余白 6、ページ表示の前後の gap、ページ表示の最小幅。中心に置くときは広い側の 2 倍を取る
        // Edit: 左は タブ・undo・redo・前、右は 次・＋・［区切り｜歯車｜⋮］
        expect(fit({ screen: 'editor', width: 1000 }).requiredWidth).toBe(6 + 8 + 163 * 2 + 75);
        expect(fit({ screen: 'editor', width: 414 }).requiredWidth).toBe(6 + 4 + 137 * 2 + 52);
        expect(fit({ screen: 'editor', width: 311 }).requiredWidth).toBe(6 + 4 + 88 + 137 + 52);
        expect(fit({ screen: 'editor', width: 286 }).requiredWidth).toBe(6 + 2 + 80 + 128 + 48);
        // Reader: 左は タブ・再生・前、右は 次・［区切り｜歯車｜⋮］
        expect(fit({ screen: 'reader', width: 1000 }).requiredWidth).toBe(6 + 8 + 124 * 2 + 75);
        expect(fit({ screen: 'reader', width: 253 }).requiredWidth).toBe(6 + 4 + 64 + 105 + 52);
        expect(fit({ screen: 'reader', width: 230 }).requiredWidth).toBe(6 + 2 + 59 + 99 + 48);
        expect(fit({ screen: 'reader', width: 1000, tabsWidth: fakeTabs }).requiredWidth)
            .toBe(6 + 8 + (250 + 79) * 2 + 75);
    });

    test('measures the actual page text and drops a tier when it exceeds the minimum width', () => {
        // '1826 / 1826' は 11文字。通常の 18px で 99px となり、最小幅 75px を 24px 超える
        const long = { screen: 'editor' as const, currentPage: 1826, maxPage: 1826 };
        expect(fit({ ...long, width: 415 + 23 }).tier).toBe('compact');
        expect(fit({ ...long, width: 415 + 24 }).tier).toBe('normal');
        expect(fit({ ...long, width: 415 + 24 }).requiredWidth).toBe(415 + 24);
    });

    test('shrinks the page font when even the narrow tier does not fit', () => {
        // narrow のページ以外は 264 - 48 = 216px。284px では 68px が残り、15px の 82.5px は入らない
        const result = fit({ screen: 'editor', width: 284, currentPage: 1826, maxPage: 1826 });
        expect(result.tier).toBe('narrow');
        expect(result.pageText).toBe('1826 / 1826');
        expect(result.pageTitle).toBeUndefined();
        expect(result.pageFontSize).toBe(12);
        expect(result.pageMinWidth).toBe(TOOLBAR_METRICS.narrow.pageMinWidth);
        expect(result.hideSettings).toBe(false);
        expect(result.requiredWidth).toBeLessThanOrEqual(284);
    });

    test('shows only the current page when the shrunk text still does not fit', () => {
        // Reader の narrow のページ以外は 214 - 48 = 166px。195px では 29px しか残らない
        const result = fit({ screen: 'reader', width: 195, currentPage: 1826, maxPage: 1826 });
        expect(result.tier).toBe('narrow');
        expect(result.pageText).toBe('1826');
        expect(result.pageTitle).toBe('1826 / 1826');
        expect(result.pageFontSize).toBe(14.5);
        expect(result.pageMinWidth).toBe(29);
        expect(result.hideSettings).toBe(false);
        expect(result.requiredWidth).toBeLessThanOrEqual(195);
    });

    // ページ表示を中心に置くことを最優先にし、次に中央のボタンの大きさを保つ。タブを先に縮め、
    // ボタンひとつでも入らないときだけ段を下げる
    test.each([
        ['editor', 815, 'normal', 'label-badge'],
        ['editor', 814, 'normal', 'label'],
        ['editor', 715, 'normal', 'label'],
        ['editor', 714, 'normal', 'button'],
        ['editor', 515, 'normal', 'button'],
        ['editor', 514, 'compact', 'button'],
        ['editor', 438, 'compact', 'button'],
        ['editor', 437, 'narrow', 'button'],
        ['editor', 416, 'narrow', 'button'],
        ['editor', 415, 'compact', 'button'],
        ['editor', 387, 'compact', 'button'],
        ['editor', 386, 'narrow', 'button'],
        ['editor', 364, 'narrow', 'button'],
        ['reader', 747, 'normal', 'label-badge'],
        ['reader', 746, 'normal', 'label'],
        ['reader', 647, 'normal', 'label'],
        ['reader', 646, 'normal', 'button'],
        ['reader', 447, 'normal', 'button'],
        ['reader', 446, 'compact', 'button'],
        ['reader', 390, 'compact', 'button'],
        ['reader', 389, 'narrow', 'button'],
        ['reader', 374, 'narrow', 'button'],
        ['reader', 373, 'compact', 'button'],
        ['reader', 331, 'compact', 'button'],
        ['reader', 330, 'narrow', 'button'],
        ['reader', 314, 'narrow', 'button'],
    ] as const)('%s with tabs at %ipx uses the %s tier with %s tabs', (screen, width, tier, density) => {
        const result = fit({ screen, width, currentPage: 1, maxPage: 5, tabsWidth: fakeTabs });
        expect(result.tier).toBe(tier);
        expect(result.tabsDensity).toBe(density);
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
        expect(result.pageText).toBe('1 / 5');
    });

    test('Edit hides the settings button only when even the current page number does not fit', () => {
        // narrow・アイコンのタブで、ページ以外は 364 - 48 = 316px
        const shrunk = fit({ screen: 'editor', width: 363, currentPage: 1, maxPage: 5, tabsWidth: fakeTabs });
        expect(shrunk.hideSettings).toBe(false);
        expect(shrunk.pageText).toBe('1 / 5');

        // 330px では 11px の '1 / 5'（27.5px）は入らないが、'1' は入るので歯車を残す
        const current = fit({ screen: 'editor', width: 330, currentPage: 1, maxPage: 5, tabsWidth: fakeTabs });
        expect(current.hideSettings).toBe(false);
        expect(current.pageText).toBe('1');
        expect(current.pageTitle).toBe('1 / 5');

        // 318px では '1' も入らないので、歯車（32px）を隠して全体の表記を出す
        const hidden = fit({ screen: 'editor', width: 318, currentPage: 1, maxPage: 5, tabsWidth: fakeTabs });
        expect(hidden.hideSettings).toBe(true);
        expect(hidden.pageText).toBe('1 / 5');
        expect(hidden.tabsDensity).toBe('stacked');
        expect(hidden.requiredWidth).toBeLessThanOrEqual(318);
    });

    test('Reader never hides the settings button', () => {
        expect(fit({ screen: 'reader', width: 250, currentPage: 1, maxPage: 5, tabsWidth: fakeTabs }).hideSettings)
            .toBe(false);
    });

    test.each([
        [473, 'normal', 'label-badge'],
        [472, 'normal', 'label'],
        [423, 'normal', 'label'],
        [422, 'normal', 'button'],
        [323, 'normal', 'button'],
        [322, 'compact', 'button'],
        [289, 'compact', 'button'],
        [288, 'narrow', 'button'],
        [277, 'narrow', 'button'],
    ] as const)('list at %ipx uses the %s tier with %s tabs and keeps import/export', (width, tier, density) => {
        const result = fit({ width, screen: 'list', tabsWidth: fakeTabs });
        expect(result.tier).toBe(tier);
        expect(result.tabsDensity).toBe(density);
        expect(result.hideListTransfer).toBe(false);
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
    });

    // 中央のボタンを縮める前に、ラベルをアイコンの下に置いたボタン（46px）にする。
    // Edit は 415px、Reader は 339px まで normal の段とページ表示の中心を保つ
    test.each([
        ['editor', 515, 'normal', 'button'],
        ['editor', 514, 'normal', 'stacked'],
        ['editor', 415, 'normal', 'stacked'],
        ['editor', 414, 'compact', 'stacked'],
        ['reader', 447, 'normal', 'button'],
        ['reader', 446, 'normal', 'stacked'],
        ['reader', 339, 'normal', 'stacked'],
        ['reader', 338, 'compact', 'stacked'],
    ] as const)('%s at %ipx uses the %s tier with %s tabs before shrinking the center', (
        screen, width, tier, density,
    ) => {
        const result = fit({ screen, width, currentPage: 1, maxPage: 5, tabsWidth: stackedTabs });
        expect(result.tier).toBe(tier);
        expect(result.tabsDensity).toBe(density);
        // 段を保てるときは、ページ表示もバーの中心に置ける
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
    });

    test('estimates the tabs for the screen being laid out', () => {
        const byScreen: TabsWidthEstimator = (density, screen) => (
            density === 'button' && screen === 'list' ? 180 : 100
        );
        expect(fit({ screen: 'list', width: 1000, tabsWidth: byScreen, tabsDensity: 'button' }).requiredWidth)
            .toBe(6 + 180 + 128 + 89);
        expect(fit({ screen: 'list', width: 1000, tabsWidth: byScreen, tabsDensity: 'label' }).requiredWidth)
            .toBe(6 + 100 + 128 + 89);
    });

    test('list hides import/export only when even the narrowest tabs on the narrow tier do not fit', () => {
        const result = fit({ screen: 'list', width: 276, tabsWidth: fakeTabs });
        expect(result.tier).toBe('narrow');
        expect(result.tabsDensity).toBe('stacked');
        expect(result.hideListTransfer).toBe(true);
        expect(result.requiredWidth).toBe(6 + 100 + 32 + 73);
    });
});

describe('chooseToolbarTier with the real tab estimates', () => {
    const editTabs = (pageCount: number, leafCount = 0): TabsWidthEstimator => (density, screen) => (
        estimateEditViewTabsWidth(
            { pageCount, leafCount, screen: screen === 'list' ? 'list' : 'editor' }, density, estimateTextWidth,
        )
    );
    const readerTabs = (pageCount: number, leafCount = 0): TabsWidthEstimator => density => (
        estimateReaderViewTabsWidth({ pageCount, leafCount, treeVisible: true }, density, estimateTextWidth)
    );
    const real = (input: Omit<ToolbarFitInput, 'measure'>) => chooseToolbarTier({
        ...input, measure: estimateTextWidth,
    });

    test('the widest tabs (999 pages / 128 lines) still fit with counts at 1024px', () => {
        const widest = { width: 1024, currentPage: 999, maxPage: 999 };
        const reader = real({ ...widest, screen: 'reader', tabsWidth: readerTabs(999, 128) });
        expect(reader.tier).toBe('normal');
        expect(reader.tabsDensity).toBe('label-badge');
        const editor = real({ ...widest, screen: 'editor', tabsWidth: editTabs(999, 128) });
        expect(editor.tier).toBe('normal');
        expect(editor.tabsDensity).toBe('label-badge');
    });

    test('a 375px phone keeps every toolbar on one row with the settings button', () => {
        (['editor', 'reader', 'list'] as const).forEach((screen) => {
            const tabsWidth = screen === 'reader' ? readerTabs(7, 2) : editTabs(7, 2);
            const result = real({ screen, tabsWidth, width: 375, currentPage: 1, maxPage: 7 });
            expect(result.requiredWidth).toBeLessThanOrEqual(375);
            expect(result.hideSettings).toBe(false);
            expect(result.pageText).toBe('1 / 7');
        });
    });

    // スマホ幅では 3 画面ともラベルをアイコンの下に置き、List 画面は取り込み・書き出しも残す
    test.each([320, 360, 375])('a %ipx phone stacks the labels and keeps List import/export', (width) => {
        const tabsWidth = editTabs(7, 2);
        const tabsDensity = chooseSharedTabsDensity({ width, tabsWidth, maxPage: 7, measure: estimateTextWidth });
        expect(tabsDensity).toBe('stacked');
        const result = real({ width, tabsWidth, tabsDensity, screen: 'list' });
        expect(result.hideListTransfer).toBe(false);
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
    });
});

describe('chooseSharedTabsDensity', () => {
    // fakeTabs で、各画面が単独で選ぶ密度: 700px は Edit がボタンひとつ・Reader と List が label
    test('takes the smallest density among Reader, Edit and List', () => {
        expect(fit({ screen: 'editor', width: 700, currentPage: 5, maxPage: 5, tabsWidth: fakeTabs }).tabsDensity)
            .toBe('button');
        expect(fit({ screen: 'reader', width: 700, currentPage: 5, maxPage: 5, tabsWidth: fakeTabs }).tabsDensity)
            .toBe('label');
        expect(chooseSharedTabsDensity({ width: 700, maxPage: 5, tabsWidth: fakeTabs, measure: halfEm }))
            .toBe('button');
        expect(chooseSharedTabsDensity({ width: 900, maxPage: 5, tabsWidth: fakeTabs, measure: halfEm }))
            .toBe('label-badge');
    });

    test('measures the longest page text so that paging does not change the tabs', () => {
        // '1 / 1000' は最小幅 75px に収まるが、'1000 / 1000' は 99px。Edit の normal・label で中心に置くには
        // 715 - 75 + 99 = 739px
        const page1 = fit({ screen: 'editor', width: 738, currentPage: 1, maxPage: 1000, tabsWidth: fakeTabs });
        expect(page1.tabsDensity).toBe('label');
        const shared = (width: number) => chooseSharedTabsDensity({
            width, maxPage: 1000, tabsWidth: fakeTabs, measure: halfEm,
        });
        expect(shared(739)).toBe('label');
        expect(shared(738)).toBe('button');
    });

    test('a fixed density keeps every screen on it', () => {
        (['editor', 'reader', 'list'] as const).forEach((screen) => {
            expect(fit({ screen, width: 1000, maxPage: 5, tabsWidth: fakeTabs, tabsDensity: 'button' }).tabsDensity)
                .toBe('button');
        });
    });
});

describe('chooseToolbarTier at the 320px minimum width', () => {
    // 1文字の幅を多めに見積もる estimateTextWidth でも、最長の想定（1826ページ）が収まる
    test.each(['editor', 'reader', 'list'] as const)('%s fits', (screen) => {
        const counts = { pageCount: 1826, leafCount: 128 };
        const tabsWidth: TabsWidthEstimator = (density, laidOut) => (screen === 'reader'
            ? estimateReaderViewTabsWidth({ ...counts, treeVisible: true }, density, estimateTextWidth)
            : estimateEditViewTabsWidth(
                { ...counts, screen: laidOut === 'list' ? 'list' : 'editor' }, density, estimateTextWidth,
            ));
        const result = chooseToolbarTier({
            screen, tabsWidth, width: 320, currentPage: 1826, maxPage: 1826, measure: estimateTextWidth,
        });
        // requiredWidth には、実際に表示するページ文字列をその文字サイズで測った幅が入る
        expect(result.requiredWidth).toBeLessThanOrEqual(320);
        expect(result.tabsDensity).toBe('stacked');
        expect(result.hideListTransfer).toBe(false);
    });
});

describe('AppActionCluster', () => {
    const render = (props: { releaseNotesUnread?: boolean } = {}) => AppActionCluster({
        ...props,
        buttonHeight: 46,
        metrics: TOOLBAR_METRICS.normal,
        settingsDatatest: 'btn-editor-user-settings',
        colors: { baseClass: 'red', baseCode: '#f00', darkCode: '#800' },
        actions: { openUserSettingsModal: jest.fn(), openMenuModal: jest.fn() },
    }) as any;

    test('puts the separator, settings and more buttons in that order with more at the right end', () => {
        const children = render().children;
        expect(children.map((child: any) => child.attributes.datatest)).toEqual([
            'tools-cluster-separator', 'btn-editor-user-settings', 'btn-open-menu',
        ]);
        expect(children[0].attributes['aria-hidden']).toBe('true');
    });

    test('opens the menu with a plain click and has no long-press binding', () => {
        const more = render().children[2];
        expect(more.attributes.onpointerdown).toBeUndefined();
        expect(more.attributes.onclick).toBeInstanceOf(Function);
        expect(more.children[0].children).toEqual(['more_vert']);
    });

    test('marks the more button while there are unread release notes without changing its size', () => {
        const read = render().children[2];
        const unread = render({ releaseNotesUnread: true }).children[2];
        const badges = (more: any) => more.children
            .filter((child: any) => child?.attributes?.datatest === 'btn-open-menu-badge');

        expect(badges(read)).toHaveLength(0);
        expect(read.attributes['aria-label']).toBe('More');

        expect(badges(unread)).toHaveLength(1);
        expect(badges(unread)[0].attributes.style).toMatchObject({ position: 'absolute', pointerEvents: 'none' });
        expect(unread.attributes['aria-label']).toBe('More (unread release notes)');
        expect(unread.attributes.title).toBe('More');
        expect(unread.attributes.style).toEqual({ ...read.attributes.style, position: 'relative' });
    });
});

describe('AppActionCluster without the settings button', () => {
    test('keeps the separator and the more button', () => {
        const root = AppActionCluster({
            buttonHeight: 46,
            metrics: TOOLBAR_METRICS.narrow,
            settingsDatatest: 'btn-editor-user-settings',
            hideSettings: true,
            colors: { baseClass: 'red', baseCode: '#f00', darkCode: '#800' },
            actions: { openUserSettingsModal: jest.fn(), openMenuModal: jest.fn() },
        }) as any;
        expect(root.children.filter(Boolean).map((child: any) => child.attributes.datatest)).toEqual([
            'tools-cluster-separator', 'btn-open-menu',
        ]);
    });
});

describe('getOffsetPivotColumns', () => {
    test('sizes the start column so the page text starts at the given x', () => {
        // 左の余白 3px と区画の間の gap 4px を引いた幅
        expect(getOffsetPivotColumns({ pivotLeft: 507, pivotWidth: 75 }, 4))
            .toBe('minmax(max-content, 500px) 75px minmax(max-content, 1fr)');
    });

    test('never asks for a negative start column', () => {
        expect(getOffsetPivotColumns({ pivotLeft: 2, pivotWidth: 48 }, 1))
            .toBe('minmax(max-content, 0px) 48px minmax(max-content, 1fr)');
    });
});

describe('getLabeledTransferWidths', () => {
    const labels = ['Import', 'Export'];
    // edge icon 30 + gap 4 + 6 characters at 13px + padding 16
    const labeled = 30 + 4 + 39 + 16;

    const widthsAt = (width: number) => (
        getLabeledTransferWidths(fit({ width, screen: 'list', tabsWidth: fakeTabs }), width, labels, halfEm)
    );

    test('labels both buttons only when the full-size toolbar still fits', () => {
        const { requiredWidth } = fit({ width: 1280, screen: 'list', tabsWidth: fakeTabs });
        const needed = requiredWidth + (labeled - TOOLBAR_METRICS.normal.edgeWidth) * 2;

        expect(widthsAt(needed)).toEqual([labeled, labeled]);
        expect(widthsAt(needed - 1)).toBeUndefined();
    });

    test('keeps the icons alone on phones', () => {
        expect(widthsAt(375)).toBeUndefined();
        expect(widthsAt(320)).toBeUndefined();
    });
});

describe('getPageTextWidth', () => {
    test('keeps the minimum width for short page text', () => {
        const result = fit({ screen: 'editor', width: 1440, currentPage: 1, maxPage: 7 });
        expect(getPageTextWidth(result, halfEm)).toBe(result.pageMinWidth);
    });

    test('uses the measured width for long page text', () => {
        const result = fit({ screen: 'editor', width: 1440, currentPage: 12345, maxPage: 12345 });
        expect(getPageTextWidth(result, halfEm)).toBe('12345 / 12345'.length * result.pageFontSize * .5);
    });
});
