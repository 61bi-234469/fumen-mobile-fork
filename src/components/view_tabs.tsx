import { h } from 'hyperapp';
import { px, style } from '../lib/types';
import { measureTextWidth, MeasureText } from '../lib/text_measure';
import { i18n } from '../locales/keys';

// Reader と編集側（Edit / List / Tree）の Field / List / Tree 切替で共有するセグメント型のタブ

// 'label-badge': アイコン + ラベル + 件数。'label': 件数を省く。
// 'button': 狭い画面向けに、タブをやめてボタンひとつにする（ラベルはアイコンの横）。
// アイコンだけのタブは横より縦が長く押しにくいため。
// 'stacked': 'button' でも入らないとき、ラベルをアイコンの下に小さく置いて幅を詰める。中央のボタンを縮める前に使う。
// どの形でも、ボタンの横幅は縦幅より狭くしない。
// splitWhenAway なら 'button' / 'stacked' の List / Tree 表示中は、Field の戻るボタンと List / Tree のタブに分ける
export type ViewTabsDensity = 'label-badge' | 'label' | 'button' | 'stacked';

// 幅が足りないときに試す順
export const VIEW_TABS_DENSITIES: ViewTabsDensity[] = ['label-badge', 'label', 'button', 'stacked'];

// タブをやめてボタンにする密度
const isButtonDensity = (density: ViewTabsDensity) => density === 'button' || density === 'stacked';

export interface ViewTabSpec<T extends string> {
    value: T;
    key: string;
    datatest: string;
    icon: string;
    label: string;
    // ツールチップと読み上げ名
    title: string;
    badge?: number;
    shortcutLabel?: string;
}

export interface ViewTabsPalette {
    groove: string;
    text: string;
    selectedText: string;
    selectedShadow: string;
    badgeBackground: string;
    badgeText: string;
    selectedBadgeBackground: string;
}

export interface ViewTabsSizing {
    density?: ViewTabsDensity;
    tabHeight: number;
    tabPaddingX: number;
    tabMinWidth: number;
    // 'button' / 'stacked' 密度で先頭（Field）以外を表示中なら、ボタンひとつにせず、先頭を戻るボタン、
    // 残り（List / Tree）をタブにする。先頭以外を表示する画面（編集用 List）で使う
    splitWhenAway?: boolean;
}

interface Props<T extends string> extends ViewTabsSizing {
    key: string;
    datatest: string;
    ariaLabel: string;
    tabs: ViewTabSpec<T>[];
    value: T;
    palette: ViewTabsPalette;
    onSelect: (value: T) => void;
}

const SEGMENT_PADDING = 3;
const SEGMENT_GAP = 2;
const TAB_ICON_SIZE = 18;
const TAB_INNER_GAP = 4;
const TAB_FONT_SIZE = 13;
const BADGE_FONT_SIZE = 11;
const BADGE_PADDING_X = 6;
const SHORTCUT_FONT_SIZE = 9;
const LONG_PRESS_MS = 500;
// ラベルをアイコンの下に置くときの寸法。最小幅はタブの高さ（34）より広い
const STACKED_FONT_SIZE = 10;
const STACKED_PADDING_X = 6;
const STACKED_MIN_WIDTH = 40;
const STACKED_GAP = 1;
// 分けて並べるときの寸法。戻るボタンはどの密度でもラベルをアイコンの下に置く
const SPLIT_TAB_PADDING_X = 8;
const SPLIT_GROUP_GAP = 4;

// ボタンひとつのときに出すタブと、押したとき・長押ししたときの切り替え先。
// 先頭（Field）を表示中なら 2 番目（List）を出し、長押しで 3 番目（Tree）へ。
// それ以外（List / Tree）を表示中なら先頭を出し、長押しで List と Tree を入れ替える
export const resolveSingleViewButton = <T extends string>(
    tabs: ViewTabSpec<T>[], value: T,
): { shown: ViewTabSpec<T>, longPress?: ViewTabSpec<T> } => {
    const [first, second, third] = tabs;
    if (value === first.value) {
        return { shown: second ?? first, longPress: third };
    }
    const other = value === second?.value ? third : second;
    return { shown: first, longPress: other };
};

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる
export const estimateViewTabsWidth = (
    tabs: { label: string; badge?: number }[],
    { density = 'label-badge', tabPaddingX, tabMinWidth, splitWhenAway = false }: Pick<ViewTabsSizing,
        'density' | 'tabPaddingX' | 'tabMinWidth' | 'splitWhenAway'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const labelTabWidth = (tab: { label: string }, paddingX = tabPaddingX) => Math.max(
        tabMinWidth,
        Math.ceil(TAB_ICON_SIZE + TAB_INNER_GAP + measure(tab.label, TAB_FONT_SIZE, 600) + paddingX * 2),
    );
    const stackedTabWidth = (tab: { label: string }) => Math.max(
        STACKED_MIN_WIDTH,
        Math.ceil(measure(tab.label, STACKED_FONT_SIZE, 600) + STACKED_PADDING_X * 2),
    );
    if (isButtonDensity(density) && splitWhenAway && 3 <= tabs.length) {
        const rest = tabs.slice(1).map(tab => (density === 'stacked'
            ? stackedTabWidth(tab)
            : labelTabWidth(tab, SPLIT_TAB_PADDING_X)));
        const restWidth = rest.reduce((total, width) => total + width, 0) + SEGMENT_GAP * (rest.length - 1);
        return stackedTabWidth(tabs[0]) + SPLIT_GROUP_GAP + restWidth + SEGMENT_PADDING * 4;
    }
    if (isButtonDensity(density)) {
        // 出すのは先頭か 2 番目。画面をまたいで大きさが変わらないよう、広い方に合わせる
        const width = density === 'stacked' ? stackedTabWidth : (tab: { label: string }) => labelTabWidth(tab);
        return Math.max(...tabs.slice(0, 2).map(width)) + SEGMENT_PADDING * 2;
    }
    const widths = tabs.map((tab) => {
        const badgeWidth = density === 'label-badge' && tab.badge !== undefined
            ? TAB_INNER_GAP + measure(`${tab.badge}`, BADGE_FONT_SIZE, 700) + BADGE_PADDING_X * 2
            : 0;
        const content = TAB_ICON_SIZE + TAB_INNER_GAP + measure(tab.label, TAB_FONT_SIZE, 600) + badgeWidth;
        return Math.max(tabMinWidth, Math.ceil(content + tabPaddingX * 2));
    });
    const sum = widths.reduce((total, width) => total + width, 0);
    return sum + SEGMENT_GAP * Math.max(0, tabs.length - 1) + SEGMENT_PADDING * 2;
};

// 長押しの状態。切り替えで画面ごと描き直されても、長押しのあとに来る click を捨てられるよう外に置く
const longPressState: { timer: ReturnType<typeof setTimeout> | null; triggered: boolean } = {
    timer: null,
    triggered: false,
};

const clearLongPressTimer = () => {
    if (longPressState.timer !== null) {
        clearTimeout(longPressState.timer);
        longPressState.timer = null;
    }
};

export const ViewTabs = <T extends string>(props: Props<T>) => {
    const {
        key, datatest, ariaLabel, tabs, value, palette, onSelect,
        density = 'label-badge', tabHeight, tabPaddingX, tabMinWidth, splitWhenAway = false,
    } = props;

    const segmentStyle = style({
        display: 'inline-flex',
        flexDirection: 'row',
        alignItems: 'center',
        padding: px(SEGMENT_PADDING),
        gap: px(SEGMENT_GAP),
        borderRadius: px(10),
        backgroundColor: palette.groove,
        flexShrink: 0,
    });

    const buttonStyle = (checked: boolean, minWidth: number, paddingX = tabPaddingX, stacked = false) => style({
        color: checked ? palette.selectedText : palette.text,
        position: 'relative',
        display: 'inline-flex',
        flexDirection: stacked ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: px(stacked ? STACKED_GAP : TAB_INNER_GAP),
        minWidth: px(stacked ? Math.max(minWidth, STACKED_MIN_WIDTH, tabHeight) : minWidth),
        height: px(tabHeight),
        padding: `0 ${px(stacked ? STACKED_PADDING_X : paddingX)}`,
        border: 'none',
        borderRadius: px(8),
        backgroundColor: checked ? '#fff' : 'transparent',
        boxShadow: checked ? palette.selectedShadow : 'none',
        fontSize: px(stacked ? STACKED_FONT_SIZE : TAB_FONT_SIZE),
        fontWeight: 600,
        lineHeight: '1',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
    });

    // ツールバーは .material-icons に大きな line-height を継承させるので、箱を明示する
    const iconStyle = style({
        display: 'block',
        width: px(TAB_ICON_SIZE),
        height: px(TAB_ICON_SIZE),
        fontSize: px(TAB_ICON_SIZE),
        lineHeight: px(TAB_ICON_SIZE),
    });

    // ラベルをアイコンの下に置くときは、ラベルと重ならないよう右上に出す
    const shortcut = (tab: ViewTabSpec<T>, checked: boolean, stacked = false) => (tab.shortcutLabel !== undefined
        ? (
            <span key="shortcut" aria-hidden="true" style={style({
                position: 'absolute',
                right: px(2),
                ...(stacked ? { top: px(1) } : { bottom: px(0) }),
                color: checked ? palette.selectedText : palette.text,
                fontSize: px(SHORTCUT_FONT_SIZE),
                lineHeight: '1',
                opacity: .75,
                pointerEvents: 'none',
            })}>{tab.shortcutLabel}</span>
        )
        : undefined as any);

    const stacked = density === 'stacked';
    const split = isButtonDensity(density) && splitWhenAway && 3 <= tabs.length && value !== tabs[0].value;
    if (isButtonDensity(density) && !split) {
        return SingleViewButton({ ...props, stacked, segmentStyle, buttonStyle, iconStyle, shortcut });
    }
    // 分けて並べるときは、タブにするのは先頭を除いた残り
    const radioTabs = split ? tabs.slice(1) : tabs;
    const radioPaddingX = split ? SPLIT_TAB_PADDING_X : tabPaddingX;

    // 切り替え先が別の画面（Edit → 編集用 List など）だとタブごと描き直されるので、
    // 描画が終わってから描き直し後のタブを探してフォーカスする。Hyperapp の描画も setTimeout で先に予約されている
    const moveSelection = (from: T, step: number) => {
        const index = radioTabs.findIndex(tab => tab.value === from);
        const next = radioTabs[(index + step + radioTabs.length) % radioTabs.length];
        onSelect(next.value);
        setTimeout(() => {
            const button = document.querySelector(`[datatest="${next.datatest}"]`) as HTMLElement | null;
            button?.focus();
        }, 0);
    };

    const buttons = radioTabs.map((tab) => {
        const checked = tab.value === value;
        const badgeStyle = style({
            fontSize: px(BADGE_FONT_SIZE),
            fontWeight: 700,
            lineHeight: '1',
            padding: `${px(3)} ${px(BADGE_PADDING_X)}`,
            borderRadius: '999px',
            backgroundColor: checked ? palette.selectedBadgeBackground : palette.badgeBackground,
            color: checked ? '#fff' : palette.badgeText,
        });
        return (
            <button key={tab.key} datatest={tab.datatest}
                    type="button" role="radio" aria-checked={checked ? 'true' : 'false'}
                    tabindex={checked ? '0' : '-1'} title={tab.title} aria-label={tab.title}
                    style={buttonStyle(checked, tabMinWidth, radioPaddingX, stacked)}
                    onclick={() => onSelect(tab.value)}
                    onkeydown={(e: KeyboardEvent) => {
                        // フォーカスがあるときだけ矢印で切り替える。ページ送りのショートカットへは渡さない。
                        // Tab はフォーカス移動に使い、既定で Tab に割り当てた List のショートカットへ渡さない
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                            e.preventDefault();
                            e.stopPropagation();
                            moveSelection(tab.value, e.key === 'ArrowLeft' ? -1 : 1);
                        } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab') {
                            e.stopPropagation();
                        }
                    }}>
                <i className="material-icons" aria-hidden="true" style={iconStyle}>{tab.icon}</i>
                <span>{tab.label}</span>
                {density === 'label-badge' && tab.badge !== undefined
                    ? <span key="badge" aria-hidden="true" style={badgeStyle}>{tab.badge}</span>
                    : undefined as any}
                {shortcut(tab, checked, stacked)}
            </button>
        );
    });

    if (!split) {
        return (
            <div key={key} datatest={datatest} role="radiogroup" aria-label={ariaLabel} style={segmentStyle}>
                {buttons}
            </div>
        );
    }

    // 先頭（Field）は表示を切り替えるタブではなく、盤面へ戻るボタンとして別の溝に置く。
    // 幅を取らないよう、ラベルはどの密度でもアイコンの下に置く
    const back = tabs[0];
    return (
        <div key={key} datatest={datatest} style={style({
            display: 'inline-flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: px(SPLIT_GROUP_GAP),
            flexShrink: 0,
        })}>
            <div key="back" style={segmentStyle}>
                <button key={back.key} datatest={back.datatest}
                        type="button" title={back.title} aria-label={back.title}
                        style={buttonStyle(false, tabMinWidth, tabPaddingX, true)}
                        onclick={() => onSelect(back.value)}
                        onkeydown={(e: KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab') {
                                e.stopPropagation();
                            }
                        }}>
                    <i className="material-icons" aria-hidden="true" style={iconStyle}>{back.icon}</i>
                    <span>{back.label}</span>
                    {shortcut(back, false, true)}
                </button>
            </div>
            <div key="tabs" role="radiogroup" aria-label={ariaLabel} style={segmentStyle}>
                {buttons}
            </div>
        </div>
    );
};

interface SingleViewButtonParts<T extends string> extends Props<T> {
    stacked: boolean;
    segmentStyle: ReturnType<typeof style>;
    buttonStyle: (checked: boolean, minWidth: number, paddingX?: number, stacked?: boolean) => ReturnType<typeof style>;
    iconStyle: ReturnType<typeof style>;
    shortcut: (tab: ViewTabSpec<T>, checked: boolean, stacked?: boolean) => any;
}

// タブ化する前の方式。表示中でない方へ移るボタンをひとつだけ置き、長押しで残りの表示へ移る。
// 見た目は選ばれていない List タブと同じ。stacked ならラベルをアイコンの下に置く
const SingleViewButton = <T extends string>(props: SingleViewButtonParts<T>) => {
    const {
        key, datatest, tabs, value, onSelect, tabMinWidth, tabPaddingX, stacked,
        segmentStyle, buttonStyle, iconStyle, shortcut,
    } = props;
    const { shown, longPress } = resolveSingleViewButton(tabs, value);
    // Field と List のどちらを出しても同じ幅になるよう、出さない方のラベルを見えないまま重ねる
    const sizer = tabs.slice(0, 2).find(tab => tab.value !== shown.value);
    const stackStyle = style({ display: 'grid' });
    const stackedStyle = (hidden: boolean) => style({
        gridArea: '1 / 1',
        textAlign: 'center',
        ...(hidden ? { visibility: 'hidden' } : {}),
    });
    const title = longPress !== undefined
        ? i18n.TreeView.ViewModeTooltip.WithLongPress(shown.title, longPress.label)
        : shown.title;

    const cancelLongPress = () => clearLongPressTimer();

    return (
        <div key={key} datatest={datatest} style={segmentStyle}>
            <button key={`${key}-single`} datatest={`${datatest}-single`}
                    data-view={shown.value} data-current={value}
                    type="button" title={title} aria-label={title}
                    style={buttonStyle(false, tabMinWidth, tabPaddingX, stacked)}
                    onpointerdown={() => {
                        clearLongPressTimer();
                        longPressState.triggered = false;
                        // 移る先がなくても長押しはタップとして扱わない
                        longPressState.timer = setTimeout(() => {
                            longPressState.timer = null;
                            longPressState.triggered = true;
                            if (longPress !== undefined) {
                                onSelect(longPress.value);
                            }
                        }, LONG_PRESS_MS);
                    }}
                    onpointerup={cancelLongPress}
                    onpointercancel={cancelLongPress}
                    onpointerleave={cancelLongPress}
                    oncontextmenu={(e: Event) => e.preventDefault()}
                    onclick={(e: MouseEvent) => {
                        // 長押しで切り替えたあとに届く click は捨てる
                        if (longPressState.triggered) {
                            longPressState.triggered = false;
                            e.preventDefault();
                            return;
                        }
                        onSelect(shown.value);
                    }}
                    onkeydown={(e: KeyboardEvent) => {
                        // Enter・スペースはこのボタンで使い、Tab はフォーカス移動に使う。ショートカットへは渡さない
                        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab') {
                            longPressState.triggered = false;
                            e.stopPropagation();
                        }
                    }}>
                <i className="material-icons" aria-hidden="true" style={iconStyle}>{shown.icon}</i>
                <span key="label" style={stackStyle}>
                    <span key="shown" style={stackedStyle(false)}>{shown.label}</span>
                    {sizer !== undefined
                        ? <span key="sizer" aria-hidden="true" style={stackedStyle(true)}>{sizer.label}</span>
                        : undefined as any}
                </span>
                {shortcut(shown, false, stacked)}
            </button>
        </div>
    );
};
