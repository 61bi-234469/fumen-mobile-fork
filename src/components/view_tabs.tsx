import { h } from 'hyperapp';
import { px, style } from '../lib/types';
import { measureTextWidth, MeasureText } from '../lib/text_measure';

// Reader と編集側（Edit / List / Tree）の Field / List / Tree 切替で共有するセグメント型のタブ

// 'label-badge': アイコン + ラベル + 件数。'label': 件数を省く。'icon': 狭い画面向けにアイコンだけ
export type ViewTabsDensity = 'label-badge' | 'label' | 'icon';

// 幅が足りないときに試す順
export const VIEW_TABS_DENSITIES: ViewTabsDensity[] = ['label-badge', 'label', 'icon'];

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
const ICON_TAB_WIDTH = 32;

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる
export const estimateViewTabsWidth = (
    tabs: { label: string; badge?: number }[],
    { density = 'label-badge', tabPaddingX, tabMinWidth }: Pick<ViewTabsSizing, 'density' | 'tabPaddingX' | 'tabMinWidth'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const widths = tabs.map((tab) => {
        if (density === 'icon') {
            return ICON_TAB_WIDTH;
        }
        const badgeWidth = density === 'label-badge' && tab.badge !== undefined
            ? TAB_INNER_GAP + measure(`${tab.badge}`, BADGE_FONT_SIZE, 700) + BADGE_PADDING_X * 2
            : 0;
        const content = TAB_ICON_SIZE + TAB_INNER_GAP + measure(tab.label, TAB_FONT_SIZE, 600) + badgeWidth;
        return Math.max(tabMinWidth, Math.ceil(content + tabPaddingX * 2));
    });
    const sum = widths.reduce((total, width) => total + width, 0);
    return sum + SEGMENT_GAP * Math.max(0, tabs.length - 1) + SEGMENT_PADDING * 2;
};

export const ViewTabs = <T extends string>(props: Props<T>) => {
    const {
        key, datatest, ariaLabel, tabs, value, palette, onSelect,
        density = 'label-badge', tabHeight, tabPaddingX, tabMinWidth,
    } = props;
    const iconOnly = density === 'icon';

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

    const buttons = tabs.map((tab) => {
        const checked = tab.value === value;
        const color = checked ? palette.selectedText : palette.text;
        // アイコンだけのときは、ショートカット表記をアイコンの下に置いて重ねない
        const stacked = iconOnly && tab.shortcutLabel !== undefined;
        const buttonStyle = style({
            color,
            position: 'relative',
            display: 'inline-flex',
            flexDirection: stacked ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(stacked ? 1 : TAB_INNER_GAP),
            ...(iconOnly ? { width: px(ICON_TAB_WIDTH) } : { minWidth: px(tabMinWidth) }),
            height: px(tabHeight),
            padding: iconOnly ? '0' : `0 ${px(tabPaddingX)}`,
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
        const badgeStyle = style({
            fontSize: px(BADGE_FONT_SIZE),
            fontWeight: 700,
            lineHeight: '1',
            padding: `${px(3)} ${px(BADGE_PADDING_X)}`,
            borderRadius: '999px',
            backgroundColor: checked ? palette.selectedBadgeBackground : palette.badgeBackground,
            color: checked ? '#fff' : palette.badgeText,
        });
        // ツールバーは .material-icons に大きな line-height を継承させるので、箱を明示する
        const iconStyle = style({
            display: 'block',
            width: px(TAB_ICON_SIZE),
            height: px(TAB_ICON_SIZE),
            fontSize: px(TAB_ICON_SIZE),
            lineHeight: px(TAB_ICON_SIZE),
        });
        const shortcutStyle = style({
            ...(stacked ? {} : { position: 'absolute', right: px(2), bottom: px(0) }),
            color,
            fontSize: px(SHORTCUT_FONT_SIZE),
            lineHeight: '1',
            opacity: .75,
            pointerEvents: 'none',
        });
        return (
            <button key={tab.key} datatest={tab.datatest}
                    type="button" role="radio" aria-checked={checked ? 'true' : 'false'}
                    tabindex={checked ? '0' : '-1'} title={tab.title} aria-label={tab.title}
                    style={buttonStyle}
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
                {!iconOnly
                    ? <span>{tab.label}</span>
                    : undefined as any}
                {density === 'label-badge' && tab.badge !== undefined
                    ? <span key="badge" aria-hidden="true" style={badgeStyle}>{tab.badge}</span>
                    : undefined as any}
                {tab.shortcutLabel !== undefined
                    ? <span key="shortcut" aria-hidden="true" style={shortcutStyle}>{tab.shortcutLabel}</span>
                    : undefined as any}
            </button>
        );
    });

    return (
        <div key={key} datatest={datatest} role="radiogroup" aria-label={ariaLabel} style={segmentStyle}>
            {buttons}
        </div>
    );
};
