import { chooseToolbarTier, TOOLBAR_METRICS, ToolbarFitInput } from '../toolbar_layout';
import { estimateTextWidth } from '../../../lib/text_measure';
import { AppActionCluster } from '../app_action_cluster';
import { estimateReaderViewTabsWidth } from '../../reader_view_tabs';
import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../../locales/en/translation';

beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: { en: { translation: resourcesEn } } });
});

// 1文字 = 文字サイズの半分の幅とみなす測定関数
const halfEm = (text: string, size: number) => text.length * size * .5;

const fit = (input: Omit<ToolbarFitInput, 'measure'>, measure = halfEm) => chooseToolbarTier({ ...input, measure });

describe('chooseToolbarTier', () => {
    test.each([
        ['editor', 414, 'normal'],
        ['editor', 413, 'compact'],
        ['editor', 330, 'compact'],
        ['editor', 329, 'narrow'],
        ['editor', 320, 'narrow'],
        ['reader', 332, 'normal'],
        ['reader', 331, 'compact'],
        ['reader', 265, 'compact'],
        ['reader', 264, 'narrow'],
    ] as const)('%s at %ipx uses the %s tier', (screen, width, tier) => {
        const result = fit({ screen, width, currentPage: 1, maxPage: 5 });
        expect(result.tier).toBe(tier);
        expect(result.requiredWidth).toBeLessThanOrEqual(width);
        expect(result.pageText).toBe('1 / 5');
        expect(result.pageTitle).toBeUndefined();
    });

    test('required widths match the design table when the page text fits the minimum width', () => {
        expect(fit({ screen: 'editor', width: 1000 }).requiredWidth).toBe(6 + 49 + 270 + 89);
        expect(fit({ screen: 'editor', width: 413 }).requiredWidth).toBe(6 + 43 + 204 + 77);
        expect(fit({ screen: 'editor', width: 329 }).requiredWidth).toBe(6 + 41 + 185 + 73);
        // Reader の左端は再生ボタンだけ（List ボタンは表示切替タブに置き換えた）
        expect(fit({ screen: 'reader', width: 1000 }).requiredWidth).toBe(6 + 40 + 197 + 89);
        expect(fit({ screen: 'reader', width: 331 }).requiredWidth).toBe(6 + 34 + 148 + 77);
        expect(fit({ screen: 'reader', width: 264 }).requiredWidth).toBe(6 + 32 + 135 + 73);
    });

    test('measures the actual page text and drops a tier when it exceeds the minimum width', () => {
        // '1826 / 1826' は 11文字。通常の 18px で 99px となり、最小幅 75px を 24px 超える
        const long = { screen: 'editor' as const, currentPage: 1826, maxPage: 1826 };
        expect(fit({ ...long, width: 414 }).tier).toBe('compact');
        expect(fit({ ...long, width: 414 + 24 }).tier).toBe('normal');
        expect(fit({ ...long, width: 414 + 24 }).requiredWidth).toBe(414 + 24);
    });

    test('shrinks the page font when even the narrow tier does not fit', () => {
        // narrow のページ以外は 305 - 48 = 257px。325px では 68px が残り、15px の 82.5px は入らない
        const result = fit({ screen: 'editor', width: 325, currentPage: 1826, maxPage: 1826 });
        expect(result.tier).toBe('narrow');
        expect(result.pageText).toBe('1826 / 1826');
        expect(result.pageTitle).toBeUndefined();
        expect(result.pageFontSize).toBe(12);
        expect(result.pageMinWidth).toBe(TOOLBAR_METRICS.narrow.pageMinWidth);
        expect(result.requiredWidth).toBeLessThanOrEqual(325);
    });

    test('shows only the current page when the shrunk text still does not fit', () => {
        // Reader の narrow のページ以外は 246 - 48 = 198px。227px では 29px しか残らない
        const result = fit({ screen: 'reader', width: 227, currentPage: 1826, maxPage: 1826 });
        expect(result.tier).toBe('narrow');
        expect(result.pageText).toBe('1826');
        expect(result.pageTitle).toBe('1826 / 1826');
        expect(result.pageFontSize).toBe(14.5);
        expect(result.pageMinWidth).toBe(29);
        expect(result.requiredWidth).toBeLessThanOrEqual(227);
    });

    test('adds the Reader view tabs on the left when they sit in the toolbar', () => {
        const withoutTabs = fit({ screen: 'reader', width: 1000 }).requiredWidth;
        expect(fit({ screen: 'reader', width: 1000, readerTabsWidth: 250 }).requiredWidth)
            .toBe(withoutTabs + 250 + TOOLBAR_METRICS.normal.gap);
    });

    test('the widest Reader tabs (List 999 / Tree 128) still fit the normal tier at 1024px', () => {
        const readerTabsWidth = estimateReaderViewTabsWidth({
            variant: 'toolbar', treeVisible: true, pageCount: 999, leafCount: 128,
        }, estimateTextWidth);
        const result = chooseToolbarTier({
            readerTabsWidth,
            screen: 'reader', width: 1024, currentPage: 999, maxPage: 999, measure: estimateTextWidth,
        });
        expect(result.tier).toBe('normal');
        expect(result.requiredWidth).toBeLessThanOrEqual(1024);
    });

    // halfEm では List / Tree タブが ラベル付き 156px・アイコンのみ 84px、ON のスイッチが +49px
    test.each([
        [472, 'normal', 'label'],
        [471, 'compact', 'label'],
        [430, 'compact', 'label'],
        [429, 'narrow', 'label'],
        [415, 'narrow', 'label'],
        [414, 'normal', 'icon'],
        [400, 'normal', 'icon'],
        [399, 'compact', 'icon'],
        [358, 'compact', 'icon'],
        [357, 'narrow', 'icon'],
        [343, 'narrow', 'icon'],
    ] as const)('list at %ipx uses the %s tier with %s tabs and keeps import/export', (width, tier, density) => {
        // 段階とタブの形は ON のときの幅で決めるので、ON / OFF で変わらない
        for (const treeEnabled of [false, true]) {
            const result = fit({ treeEnabled, width, screen: 'list' });
            expect(result.tier).toBe(tier);
            expect(result.treeTabsDensity).toBe(density);
            expect(result.hideListTransfer).toBe(false);
            expect(result.requiredWidth).toBeLessThanOrEqual(width);
        }
    });

    test('the list toolbar is narrower with tree management off', () => {
        const on = fit({ screen: 'list', width: 500, treeEnabled: true });
        const off = fit({ screen: 'list', width: 500, treeEnabled: false });
        expect(on.requiredWidth - off.requiredWidth).toBe(49);
    });

    test('list hides import/export only when even the icon tabs on the narrow tier do not fit', () => {
        const result = fit({ screen: 'list', width: 342, treeEnabled: true });
        expect(result.tier).toBe('narrow');
        expect(result.treeTabsDensity).toBe('icon');
        expect(result.hideListTransfer).toBe(true);
        expect(result.requiredWidth).toBe(6 + 32 + 1 + 133 + 32 + 73);

        expect(fit({ screen: 'list', width: 320, treeEnabled: true }).requiredWidth).toBeLessThanOrEqual(320);

        // 右側のボタンは List の位置に影響しないので、OFF で入るなら出す
        const off = fit({ screen: 'list', width: 320, treeEnabled: false });
        expect(off.tier).toBe('narrow');
        expect(off.treeTabsDensity).toBe('icon');
        expect(off.hideListTransfer).toBe(false);
        expect(fit({ screen: 'list', width: 293, treeEnabled: false }).hideListTransfer).toBe(true);
    });
});

describe('chooseToolbarTier at the 320px minimum width', () => {
    // 1文字の幅を多めに見積もる estimateTextWidth でも、最長の想定（1826ページ・ツリーON）が収まる
    test.each([
        ['editor', false],
        ['reader', false],
        ['list', true],
    ] as const)('%s fits', (screen, treeEnabled) => {
        const result = chooseToolbarTier({
            screen, treeEnabled, width: 320, currentPage: 1826, maxPage: 1826, measure: estimateTextWidth,
        });
        // requiredWidth には、実際に表示するページ文字列をその文字サイズで測った幅が入る
        expect(result.requiredWidth).toBeLessThanOrEqual(320);
    });
});

describe('AppActionCluster', () => {
    const render = () => AppActionCluster({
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
});
