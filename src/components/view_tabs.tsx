import { h } from 'hyperapp';
import { px, style } from '../lib/types';
import { measureTextWidth, MeasureText } from '../lib/text_measure';
import { i18n } from '../locales/keys';

// Reader と編集側（Edit / List / Tree）の Field / List / Tree 切替で共有するセグメント型のタブ

// 'label-badge': アイコン + ラベル + 件数。'label': 件数を省く。
// 'button': 狭い画面向けに、タブをやめてボタンひとつにする。アイコンだけのタブは横より縦が長く押しにくいため
export type ViewTabsDensity = 'label-badge' | 'label' | 'button';

// 幅が足りないときに試す順
export const VIEW_TABS_DENSITIES: ViewTabsDensity[] = ['label-badge', 'label', 'button'];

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
    { density = 'label-badge', tabPaddingX, tabMinWidth }: Pick<ViewTabsSizing, 'density' | 'tabPaddingX' | 'tabMinWidth'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const labelTabWidth = (tab: { label: string }) => Math.max(
        tabMinWidth,
        Math.ceil(TAB_ICON_SIZE + TAB_INNER_GAP + measure(tab.label, TAB_FONT_SIZE, 600) + tabPaddingX * 2),
    );
    if (density === 'button') {
        // 出すのは先頭か 2 番目。画面をまたいで大きさが変わらないよう、広い方に合わせる
        return Math.max(...tabs.slice(0, 2).map(labelTabWidth)) + SEGMENT_PADDING * 2;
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
        density = 'label-badge', tabHeight, tabPaddingX, tabMinWidth,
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

    const buttonStyle = (checked: boolean, minWidth: number) => style({
        color: checked ? palette.selectedText : palette.text,
        position: 'relative',
        display: 'inline-flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: px(TAB_INNER_GAP),
        minWidth: px(minWidth),
        height: px(tabHeight),
        padding: `0 ${px(tabPaddingX)}`,
        border: 'none',
        borderRadius: px(8),
        backgroundColor: checked ? '#fff' : 'transparent',
        boxShadow: checked ? palette.selectedShadow : 'none',
        fontSize: px(TAB_FONT_SIZE),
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

    const shortcut = (tab: ViewTabSpec<T>, checked: boolean) => (tab.shortcutLabel !== undefined
        ? (
            <span key="shortcut" aria-hidden="true" style={style({
                position: 'absolute',
                right: px(2),
                bottom: px(0),
                color: checked ? palette.selectedText : palette.text,
                fontSize: px(SHORTCUT_FONT_SIZE),
                lineHeight: '1',
                opacity: .75,
                pointerEvents: 'none',
            })}>{tab.shortcutLabel}</span>
        )
        : undefined as any);

    if (density === 'button') {
        return SingleViewButton({ ...props, segmentStyle, buttonStyle, iconStyle, shortcut });
    }

    // 切り替え先が別の画面（Edit → 編集用 List など）だとタブごと描き直されるので、
    // 描画が終わってから描き直し後のタブを探してフォーカスする。Hyperapp の描画も setTimeout で先に予約されている
    const moveSelection = (from: T, step: number) => {
        const index = tabs.findIndex(tab => tab.value === from);
        const next = tabs[(index + step + tabs.length) % tabs.length];
        onSelect(next.value);
        setTimeout(() => {
            const button = document.querySelector(`[datatest="${next.datatest}"]`) as HTMLElement | null;
            button?.focus();
        }, 0);
    };

    const buttons = tabs.map((tab) => {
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
                    style={buttonStyle(checked, tabMinWidth)}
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
                {shortcut(tab, checked)}
            </button>
        );
    });

    return (
        <div key={key} datatest={datatest} role="radiogroup" aria-label={ariaLabel} style={segmentStyle}>
            {buttons}
        </div>
    );
};

interface SingleViewButtonParts<T extends string> extends Props<T> {
    segmentStyle: ReturnType<typeof style>;
    buttonStyle: (checked: boolean, minWidth: number) => ReturnType<typeof style>;
    iconStyle: ReturnType<typeof style>;
    shortcut: (tab: ViewTabSpec<T>, checked: boolean) => any;
}

// タブ化する前の方式。表示中でない方へ移るボタンをひとつだけ置き、長押しで残りの表示へ移る。
// 見た目は選ばれていない List タブと同じ
const SingleViewButton = <T extends string>(props: SingleViewButtonParts<T>) => {
    const {
        key, datatest, tabs, value, onSelect, tabMinWidth,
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
                    style={buttonStyle(false, tabMinWidth)}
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
                {shortcut(shown, false)}
            </button>
        </div>
    );
};
