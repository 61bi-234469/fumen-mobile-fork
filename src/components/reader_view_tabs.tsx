import { h } from 'hyperapp';
import { Component, px, style } from '../lib/types';
import { ReaderView } from '../states';
import { i18n } from '../locales/keys';
import { measureTextWidth, MeasureText } from '../lib/text_measure';

// 'band': 狭い画面でコメント帯の上に置く明るい帯。'toolbar': 広い画面でツールバーの左端に置く
export type ReaderViewTabsVariant = 'band' | 'toolbar';

interface Props {
    variant: ReaderViewTabsVariant;
    value: ReaderView;
    treeVisible: boolean;
    pageCount: number;
    leafCount: number;
    // band のときの帯の高さ
    height?: number;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    onSelect: (view: ReaderView) => void;
}

interface TabSpec {
    view: ReaderView;
    icon: string;
    label: string;
    title: string;
    badge?: number;
    shortcutLabel?: string;
}

const TEAL = '#009688';
const TEAL_DARK = '#00796b';

const SEGMENT_PADDING = 3;
const SEGMENT_GAP = 2;
const TAB_ICON_SIZE = 18;
const TAB_INNER_GAP = 4;
const TAB_FONT_SIZE = 13;
const BADGE_FONT_SIZE = 11;
const BADGE_PADDING_X = 6;
const SHORTCUT_FONT_SIZE = 9;

const tabPaddingX = (variant: ReaderViewTabsVariant) => (variant === 'toolbar' ? 12 : 11);
const tabMinWidth = (variant: ReaderViewTabsVariant) => (variant === 'toolbar' ? 0 : 64);

// Tree の件数は 2 本以上のときだけ出す。1 本なら List と同じ情報になる
const treeBadge = (leafCount: number) => (2 <= leafCount ? leafCount : undefined);

const tabSpecs = (
    { treeVisible, pageCount, leafCount, listShortcutLabel, treeShortcutLabel }: Pick<Props,
        'treeVisible' | 'pageCount' | 'leafCount' | 'listShortcutLabel' | 'treeShortcutLabel'>,
): TabSpec[] => {
    const tabs: TabSpec[] = [
        {
            view: 'field',
            icon: 'crop_portrait',
            label: i18n.ReaderView.Field(),
            title: i18n.ReaderView.FieldTitle(),
        },
        {
            view: 'list',
            icon: 'view_module',
            label: i18n.ReaderView.List(),
            title: i18n.ReaderView.ListTitle(pageCount),
            badge: pageCount,
            shortcutLabel: listShortcutLabel,
        },
    ];
    if (treeVisible) {
        const badge = treeBadge(leafCount);
        tabs.push({
            badge,
            view: 'tree',
            icon: 'account_tree',
            label: i18n.ReaderView.Tree(),
            title: badge !== undefined ? i18n.ReaderView.TreeTitleLines(badge) : i18n.ReaderView.TreeTitle(),
            shortcutLabel: treeShortcutLabel,
        });
    }
    return tabs;
};

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる
export const estimateReaderViewTabsWidth = (
    props: Pick<Props, 'variant' | 'treeVisible' | 'pageCount' | 'leafCount'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const tabs = tabSpecs(props);
    const widths = tabs.map((tab) => {
        const badgeWidth = tab.badge !== undefined
            ? TAB_INNER_GAP + measure(`${tab.badge}`, BADGE_FONT_SIZE, 700) + BADGE_PADDING_X * 2
            : 0;
        const content = TAB_ICON_SIZE + TAB_INNER_GAP + measure(tab.label, TAB_FONT_SIZE, 600) + badgeWidth;
        return Math.max(tabMinWidth(props.variant), Math.ceil(content + tabPaddingX(props.variant) * 2));
    });
    const sum = widths.reduce((total, width) => total + width, 0);
    return sum + SEGMENT_GAP * (tabs.length - 1) + SEGMENT_PADDING * 2;
};

export const ReaderViewTabs: Component<Props> = (props) => {
    const { variant, value, height = 40, onSelect } = props;
    const tabs = tabSpecs(props);
    const onToolbar = variant === 'toolbar';

    const moveSelection = (from: ReaderView, step: number, group: HTMLElement | null) => {
        const index = tabs.findIndex(tab => tab.view === from);
        const next = tabs[(index + step + tabs.length) % tabs.length];
        onSelect(next.view);
        const button = group?.querySelector(`[datatest="btn-reader-view-${next.view}"]`) as HTMLElement | null;
        button?.focus();
    };

    const segmentStyle = style({
        display: 'inline-flex',
        flexDirection: 'row',
        alignItems: 'center',
        padding: px(SEGMENT_PADDING),
        gap: px(SEGMENT_GAP),
        borderRadius: px(10),
        backgroundColor: onToolbar ? 'rgba(0,0,0,.2)' : '#d7ecea',
        flexShrink: 0,
    });

    const buttons = tabs.map((tab) => {
        const checked = tab.view === value;
        const color = checked ? TEAL_DARK : (onToolbar ? '#fff' : '#24524e');
        const buttonStyle = style({
            color,
            position: 'relative',
            display: 'inline-flex',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(TAB_INNER_GAP),
            minWidth: px(tabMinWidth(variant)),
            height: px(onToolbar ? 34 : 30),
            padding: `0 ${px(tabPaddingX(variant))}`,
            border: 'none',
            borderRadius: px(8),
            backgroundColor: checked ? '#fff' : 'transparent',
            boxShadow: checked ? '0 1px 3px rgba(0,77,64,.25)' : 'none',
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
            backgroundColor: checked ? TEAL : (onToolbar ? 'rgba(255,255,255,.22)' : 'rgba(0,121,107,.14)'),
            color: checked ? '#fff' : (onToolbar ? '#fff' : TEAL_DARK),
        });
        // ツールバーは .material-icons に大きな line-height を継承させるので、箱を明示する
        const iconStyle = style({
            display: 'block',
            width: px(TAB_ICON_SIZE),
            height: px(TAB_ICON_SIZE),
            fontSize: px(TAB_ICON_SIZE),
            lineHeight: px(TAB_ICON_SIZE),
        });
        return (
            <button key={`reader-view-tab-${tab.view}`} datatest={`btn-reader-view-${tab.view}`}
                    type="button" role="radio" aria-checked={checked ? 'true' : 'false'}
                    tabindex={checked ? '0' : '-1'} title={tab.title} aria-label={tab.title}
                    style={buttonStyle}
                    onclick={() => onSelect(tab.view)}
                    onkeydown={(e: KeyboardEvent) => {
                        // フォーカスがあるときだけ矢印で切り替える。ページ送りのショートカットへは渡さない
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                            e.preventDefault();
                            e.stopPropagation();
                            const group = (e.currentTarget as HTMLElement).parentElement;
                            moveSelection(tab.view, e.key === 'ArrowLeft' ? -1 : 1, group);
                        } else if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                        }
                    }}>
                <i className="material-icons" aria-hidden="true" style={iconStyle}>{tab.icon}</i>
                <span>{tab.label}</span>
                {tab.badge !== undefined
                    ? <span key="badge" aria-hidden="true" style={badgeStyle}>{tab.badge}</span>
                    : undefined as any}
                {tab.shortcutLabel !== undefined
                    ? <span key="shortcut" aria-hidden="true" style={style({
                        position: 'absolute',
                        right: px(2),
                        bottom: px(0),
                        fontSize: px(SHORTCUT_FONT_SIZE),
                        lineHeight: '1',
                        color: checked ? TEAL_DARK : (onToolbar ? '#fff' : '#24524e'),
                        opacity: .75,
                        pointerEvents: 'none',
                    })}>{tab.shortcutLabel}</span>
                    : undefined as any}
            </button>
        );
    });

    const group = (
        <div key="reader-view-tabs" datatest="reader-view-tabs" role="radiogroup"
             aria-label={i18n.ReaderView.TabsLabel()} style={segmentStyle}>
            {buttons}
        </div>
    );

    if (onToolbar) {
        return group;
    }

    return (
        <div key="reader-view-tabs-band" datatest="reader-view-tabs-band" style={style({
            width: '100%',
            height: px(height),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 8px',
            boxSizing: 'border-box',
            backgroundColor: '#eef7f6',
            borderTop: 'solid 1px #d5ebe8',
        })}>
            {group}
        </div>
    );
};
