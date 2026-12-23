import { h, VNode } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { measureTextWidth, MeasureText } from '../../lib/text_measure';
import { ICON_LABEL_FONT_SIZE, ICON_LABEL_GAP } from '../atomics/icons';
import { ViewTabsDensity, VIEW_TABS_DENSITIES } from '../view_tabs';

export type ToolbarTier = 'normal' | 'compact' | 'narrow';
export type ToolbarScreen = 'editor' | 'reader' | 'list';

export interface ToolbarMetrics {
    edgeWidth: number;
    navigationWidth: number;
    addWidth: number;
    pageMinWidth: number;
    gap: number;
    pageFontSize: number;
    iconSize: number;
    edgeIconSize: number;
    menuIconSize: number;
    playIconSize: number;
    buttonInset: number;
}

export const TOOLBAR_METRICS: { [tier in ToolbarTier]: ToolbarMetrics } = {
    normal: {
        edgeWidth: 40, navigationWidth: 35, addWidth: 35, pageMinWidth: 75, gap: 4,
        pageFontSize: 18, iconSize: 33.75, edgeIconSize: 30, menuIconSize: 32, playIconSize: 40, buttonInset: 10,
    },
    compact: {
        edgeWidth: 34, navigationWidth: 28, addWidth: 30, pageMinWidth: 52, gap: 2,
        pageFontSize: 15, iconSize: 27, edgeIconSize: 27, menuIconSize: 28, playIconSize: 34, buttonInset: 8,
    },
    narrow: {
        edgeWidth: 32, navigationWidth: 26, addWidth: 28, pageMinWidth: 48, gap: 1,
        pageFontSize: 15, iconSize: 24, edgeIconSize: 24, menuIconSize: 24, playIconSize: 30, buttonInset: 8,
    },
};

const TIERS: ToolbarTier[] = ['normal', 'compact', 'narrow'];

export const TOOLBAR_SIDE_PADDING = 3;
export const SEPARATOR_WIDTH = 1;
export const SEPARATOR_MARGIN = 4;
const SEPARATOR_TOTAL = SEPARATOR_WIDTH + SEPARATOR_MARGIN * 2;
const PAGE_FONT_WEIGHT = 400;
const MIN_PAGE_FONT_SIZE = 11;
const TRANSFER_LABEL_PADDING = 8;
const PAGE_FONT_STEP = .5;

// 左端の Field / List / Tree タブの幅を密度ごとに見積もる。タブを出さない画面では渡さない。
// 'button' / 'stacked' 密度の幅は画面で変わる（List 画面は戻るボタンと List / Tree のタブ、それ以外はボタンひとつ）
export type TabsWidthEstimator = (density: ViewTabsDensity, screen: ToolbarScreen) => number;

export interface ToolbarFitInput {
    screen: ToolbarScreen;
    width: number;
    currentPage?: number;
    maxPage?: number;
    tabsWidth?: TabsWidthEstimator;
    // タブの密度を固定する（画面をまたいでそろえるとき。chooseSharedTabsDensity で決める）
    tabsDensity?: ViewTabsDensity;
    measure?: MeasureText;
}

export interface ToolbarFit {
    tier: ToolbarTier;
    metrics: ToolbarMetrics;
    requiredWidth: number;
    pageText: string;
    pageTitle?: string;
    pageFontSize: number;
    pageMinWidth: number;
    hideListTransfer: boolean;
    // Edit の最も狭い幅だけ、歯車を隠す（設定は ⋮ のメニューから開ける）
    hideSettings: boolean;
    // 左端のタブ。幅が足りなければ件数、ラベルの順に省く
    tabsDensity: ViewTabsDensity;
}

interface FixedOptions {
    hideTransfer?: boolean;
    hideSettings?: boolean;
}

const sumRow = (widths: number[], gap: number) => widths.length === 0
    ? 0
    : widths.reduce((sum, value) => sum + value, 0) + gap * (widths.length - 1);

// 右端の［区切り｜歯車｜⋮］。中は gap なし
const clusterWidth = (metrics: ToolbarMetrics, hideSettings = false) => (
    SEPARATOR_TOTAL + metrics.edgeWidth * (hideSettings ? 1 : 2)
);

// ページ表示の左側（タブと、ページ表示より前のボタン）と右側（ページ表示より後のボタンと右端の群）の幅。
// ページ表示の前後の gap は含めない。List にはページ表示がないので、すべて左側に入れる
const sideWidths = (
    screen: ToolbarScreen, metrics: ToolbarMetrics, tabsWidth: number,
    { hideTransfer = false, hideSettings = false }: FixedOptions = {},
): { start: number, end: number } => {
    const { edgeWidth, navigationWidth, addWidth, gap } = metrics;
    switch (screen) {
    case 'editor':
        // undo・redo・前 ｜ページ｜ 次・＋
        return {
            start: tabsWidth + navigationWidth * 3 + gap * 2,
            end: navigationWidth + addWidth + gap + clusterWidth(metrics, hideSettings),
        };
    case 'reader':
        // 再生・前 ｜ページ｜ 次
        return {
            start: tabsWidth + edgeWidth + navigationWidth + gap,
            end: navigationWidth + clusterWidth(metrics),
        };
    case 'list': {
        const tools = sumRow(hideTransfer ? [edgeWidth] : [edgeWidth, edgeWidth, edgeWidth], gap);
        return { start: tabsWidth + tools + clusterWidth(metrics), end: 0 };
    }
    }
};

// ページ表示を除いた幅の合計（左右の余白を含む）。centered ならページ表示をバーの中心に置ける幅
const fixedWidth = (
    screen: ToolbarScreen, metrics: ToolbarMetrics, tabsWidth: number,
    options: FixedOptions = {}, centered = false,
) => {
    const padding = TOOLBAR_SIDE_PADDING * 2;
    const { start, end } = sideWidths(screen, metrics, tabsWidth, options);
    if (screen === 'list') {
        return padding + start;
    }
    const pivotGaps = metrics.gap * 2;
    return padding + pivotGaps + (centered ? Math.max(start, end) * 2 : start + end);
};

// 対応する最小の画面幅は320px。それより狭いと、最後の手段（List の取り込み・書き出しを隠す、
// Edit の歯車を隠す、ページ表示を11pxや今のページ番号だけにする）でも収まらない場合がある
export const chooseToolbarTier = (
    {
        screen, width, currentPage = 1, maxPage = 1, tabsWidth, tabsDensity,
        measure = measureTextWidth,
    }: ToolbarFitInput,
): ToolbarFit => {
    const fullText = `${currentPage} / ${maxPage}`;
    const densities: ViewTabsDensity[] = tabsWidth === undefined
        ? ['label-badge']
        : tabsDensity !== undefined ? [tabsDensity] : VIEW_TABS_DENSITIES;
    const tabs = (density: ViewTabsDensity) => (tabsWidth !== undefined ? tabsWidth(density, screen) : 0);
    const result = (
        tier: ToolbarTier, requiredWidth: number, overrides: Partial<ToolbarFit> = {},
    ): ToolbarFit => ({
        tier,
        requiredWidth,
        metrics: TOOLBAR_METRICS[tier],
        pageText: fullText,
        pageFontSize: TOOLBAR_METRICS[tier].pageFontSize,
        pageMinWidth: TOOLBAR_METRICS[tier].pageMinWidth,
        hideListTransfer: false,
        hideSettings: false,
        tabsDensity: densities[0],
        ...overrides,
    });
    const narrowest = densities[densities.length - 1];

    // 段（中央のボタンの大きさ）ごとに、タブを label-badge → label → button → stacked の順に縮めて試す。
    // 中央の大きさを保ち、先にタブを縮める。まずページ表示をバーの中心に置ける組み合わせを探し、
    // なければ中心からずれてもよい組み合わせを探す
    for (const centered of screen === 'list' ? [false] : [true, false]) {
        for (const tier of TIERS) {
            const metrics = TOOLBAR_METRICS[tier];
            for (const density of densities) {
                const pageWidth = screen === 'list'
                    ? 0
                    : Math.max(metrics.pageMinWidth, measure(fullText, metrics.pageFontSize, PAGE_FONT_WEIGHT));
                const requiredWidth = fixedWidth(screen, metrics, tabs(density), {}, centered) + pageWidth;
                if (requiredWidth <= width) {
                    return result(tier, requiredWidth, { tabsDensity: density });
                }
            }
        }
    }

    if (screen === 'list') {
        // アイコンだけでも入らないときは、取り込み・書き出しを ⋮ のシートに任せる
        return result('narrow', fixedWidth(screen, TOOLBAR_METRICS.narrow, tabs(narrowest), { hideTransfer: true }), {
            hideListTransfer: true,
            tabsDensity: narrowest,
        });
    }

    // narrow でも入らないときは、ページ表示だけを縮める。全体の表記が入らなければ今のページ番号だけにする
    const metrics = TOOLBAR_METRICS.narrow;
    const shrinkPage = (hideSettings: boolean) => {
        const fixed = fixedWidth(screen, metrics, tabs(narrowest), { hideSettings });
        const available = Math.max(0, width - fixed);
        const fitText = (text: string): number | undefined => {
            for (let size = metrics.pageFontSize; size >= MIN_PAGE_FONT_SIZE; size -= PAGE_FONT_STEP) {
                if (measure(text, size, PAGE_FONT_WEIGHT) <= available) {
                    return size;
                }
            }
            return undefined;
        };
        return { fixed, available, fitText, fullSize: fitText(fullText) };
    };

    // Edit は今のページ番号さえ入らないときだけ、歯車を隠してページ表示を残す
    const withSettings = shrinkPage(false);
    const hideSettings = screen === 'editor' && withSettings.fullSize === undefined
        && withSettings.fitText(`${currentPage}`) === undefined;
    const { fixed, available, fullSize, fitText } = hideSettings ? shrinkPage(true) : withSettings;
    const pageMinWidth = Math.min(metrics.pageMinWidth, available);
    const pageText = fullSize !== undefined ? fullText : `${currentPage}`;
    const pageFontSize = fullSize ?? fitText(pageText) ?? MIN_PAGE_FONT_SIZE;
    const pageWidth = Math.max(pageMinWidth, measure(pageText, pageFontSize, PAGE_FONT_WEIGHT));
    return result('narrow', fixed + pageWidth, {
        pageText,
        pageFontSize,
        pageMinWidth,
        hideSettings,
        tabsDensity: narrowest,
        pageTitle: fullSize !== undefined ? undefined : fullText,
    });
};

// 取り込み・書き出しに文字を添えたときのボタンの幅。タブを縮めずに両方入るときだけ返す
export const getLabeledTransferWidths = (
    fit: ToolbarFit, width: number, labels: string[], measure: MeasureText = measureTextWidth,
): number[] | undefined => {
    if (fit.hideListTransfer || fit.tier !== 'normal' || fit.tabsDensity !== 'label-badge') {
        return undefined;
    }
    const { edgeWidth, edgeIconSize } = fit.metrics;
    const widths = labels.map(label => Math.ceil(
        edgeIconSize + ICON_LABEL_GAP + measure(label, ICON_LABEL_FONT_SIZE, 600) + TRANSFER_LABEL_PADDING * 2,
    ));
    const extra = widths.reduce((sum, value) => sum + value - edgeWidth, 0);
    return fit.requiredWidth + extra <= width ? widths : undefined;
};

export interface PivotPlacement {
    pivotLeft: number;
    pivotWidth: number;
}

// ページ表示の幅。ToolText は minWidth と文字幅の大きい方になる
export const getPageTextWidth = (fit: ToolbarFit, measure: MeasureText = measureTextWidth): number => (
    Math.max(fit.pageMinWidth, measure(fit.pageText, fit.pageFontSize, PAGE_FONT_WEIGHT))
);

// ページ表示の左端をバー左端から pivotLeft の位置に置く列の定義。
// 左の区画が入りきらないときは max-content まで広がり、重ならないことを優先する
export const getOffsetPivotColumns = (
    { pivotLeft, pivotWidth }: PivotPlacement, gap: number,
): string => {
    const startWidth = Math.max(0, pivotLeft - TOOLBAR_SIDE_PADDING - gap);
    return `minmax(max-content, ${px(startWidth)}) ${px(pivotWidth)} minmax(max-content, 1fr)`;
};

const SHARED_SCREENS: ToolbarScreen[] = ['editor', 'reader', 'list'];

// Reader・Edit・List で同じ大きさのタブを出すための密度。3 画面それぞれに収まる密度のうち、最も小さいものを取る。
// tabsWidth には 3 つのタブがそろった見積もりを渡す。ページ送りで変わらないよう、ページ表示は最も長い表記で測る
export const chooseSharedTabsDensity = (
    { width, maxPage = 1, tabsWidth, measure }: Pick<ToolbarFitInput, 'width' | 'maxPage' | 'measure'> & {
        tabsWidth: TabsWidthEstimator,
    },
): ViewTabsDensity => SHARED_SCREENS
    .map(screen => chooseToolbarTier({ screen, width, maxPage, tabsWidth, measure, currentPage: maxPage }).tabsDensity)
    .reduce((smallest, density) => (
        VIEW_TABS_DENSITIES.indexOf(density) > VIEW_TABS_DENSITIES.indexOf(smallest) ? density : smallest
    ));

interface SeparatorProps {
    key: string;
    datatest?: string;
}

export const ToolbarSeparator: Component<SeparatorProps> = ({ key, datatest }) => (
    <span key={key} datatest={datatest} aria-hidden="true" style={style({
        display: 'block',
        flexShrink: 0,
        width: px(SEPARATOR_WIDTH),
        height: px(24),
        margin: `0 ${px(SEPARATOR_MARGIN)}`,
        backgroundColor: 'rgba(255,255,255,.55)',
    })}/>
);

interface RowProps {
    key: string;
    gap: number;
    justifyContent?: 'flex-start' | 'center' | 'flex-end';
}

// ボタンを縮めずに横に並べる入れ物
export const ToolbarRow: Component<RowProps> = ({ key, gap, justifyContent = 'flex-start' }, children) => (
    <div key={key} style={style({
        justifyContent,
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        gap: px(gap),
        minWidth: 0,
    })}>
        {children}
    </div>
);

interface LayoutProps {
    datatest: string;
    className: string;
    height: number;
    fixedToBottom?: boolean;
    left: VNode<any>[];
    center: VNode<any>[];
    right: VNode<any>[];
    leftGap: number;
    centerGap: number;
    // 中央の群のうち、バーの中心に置く要素の key（ページ表示）
    pivotKey?: string;
    // 指定すると、pivotKey の要素をバーの中心ではなくこの位置（バー左端からの左端座標と幅）に置く
    pivotPlacement?: PivotPlacement;
}

const cellStyle = style({
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minWidth: 0,
});

const pivotCellStyle = style({
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
});

// 左右の区画は中身の幅のまま、中央の区画が残りを使う。
// pivotKey があれば、その要素をバーの中心に置き、前後の要素を左右の区画の内側に寄せる。
// 左右のどちらかが半分に収まらないときだけ中心からずらし、重ならないことを優先する
export const ToolbarLayout: Component<LayoutProps> = (
    {
        datatest, className, height, fixedToBottom = false, left, center, right, leftGap, centerGap, pivotKey,
        pivotPlacement,
    },
) => {
    const navProperties = style({
        width: '100%',
        height: px(height),
        margin: 0,
        padding: 0,
        ...(fixedToBottom ? { position: 'fixed', bottom: 0, left: 0, zIndex: 100 } : {}),
    });

    const pivotIndex = pivotKey === undefined ? -1 : center.findIndex(node => node.key === pivotKey);

    const gridProperties = style({
        width: '100%',
        height: px(height),
        margin: 0,
        padding: `0 ${px(TOOLBAR_SIDE_PADDING)}`,
        display: 'grid',
        gridTemplateColumns: pivotIndex < 0
            ? 'max-content minmax(0, 1fr) max-content'
            : pivotPlacement !== undefined
                ? getOffsetPivotColumns(pivotPlacement, centerGap)
                : 'minmax(max-content, 1fr) max-content minmax(max-content, 1fr)',
        columnGap: pivotIndex < 0 ? undefined : px(centerGap),
        alignItems: 'center',
    });

    // Keyed so that Hyperapp keeps this element when a sibling above it (comment row, reserved space) is swapped.
    if (pivotIndex < 0) {
        return (
            <nav key="toolbar" datatest={datatest} className={className} style={navProperties}>
                <div className="nav-wrapper" style={gridProperties}>
                    <ToolbarRow key="toolbar-left" gap={leftGap}>{left}</ToolbarRow>
                    <ToolbarRow key="toolbar-center" gap={centerGap} justifyContent="center">{center}</ToolbarRow>
                    <ToolbarRow key="toolbar-right" gap={0} justifyContent="flex-end">{right}</ToolbarRow>
                </div>
            </nav>
        );
    }

    const before = center.slice(0, pivotIndex);
    const after = center.slice(pivotIndex + 1);
    return (
        <nav key="toolbar" datatest={datatest} className={className} style={navProperties}>
            <div className="nav-wrapper" style={gridProperties}>
                <div key="toolbar-start" style={cellStyle}>
                    <ToolbarRow key="toolbar-left" gap={leftGap}>{left}</ToolbarRow>
                    <ToolbarRow key="toolbar-before" gap={centerGap}>{before}</ToolbarRow>
                </div>
                <div key="toolbar-pivot" style={pivotCellStyle}>{center[pivotIndex]}</div>
                <div key="toolbar-end" style={cellStyle}>
                    <ToolbarRow key="toolbar-after" gap={centerGap}>{after}</ToolbarRow>
                    <ToolbarRow key="toolbar-right" gap={0} justifyContent="flex-end">{right}</ToolbarRow>
                </div>
            </div>
        </nav>
    );
};
