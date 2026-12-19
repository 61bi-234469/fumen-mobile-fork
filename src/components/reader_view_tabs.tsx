import { h } from 'hyperapp';
import { Component, px, style } from '../lib/types';
import { ReaderView } from '../states';
import { i18n } from '../locales/keys';
import { measureTextWidth, MeasureText } from '../lib/text_measure';
import { estimateViewTabsWidth, ViewTabs, ViewTabSpec, ViewTabsPalette } from './view_tabs';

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

const TEAL = '#009688';
const TEAL_DARK = '#00796b';

const tabPaddingX = (variant: ReaderViewTabsVariant) => (variant === 'toolbar' ? 12 : 11);
const tabMinWidth = (variant: ReaderViewTabsVariant) => (variant === 'toolbar' ? 0 : 64);

const palettes: { [variant in ReaderViewTabsVariant]: ViewTabsPalette } = {
    band: {
        groove: '#d7ecea',
        text: '#24524e',
        selectedText: TEAL_DARK,
        selectedShadow: '0 1px 3px rgba(0,77,64,.25)',
        badgeBackground: 'rgba(0,121,107,.14)',
        badgeText: TEAL_DARK,
        selectedBadgeBackground: TEAL,
    },
    toolbar: {
        groove: 'rgba(0,0,0,.2)',
        text: '#fff',
        selectedText: TEAL_DARK,
        selectedShadow: '0 1px 3px rgba(0,77,64,.25)',
        badgeBackground: 'rgba(255,255,255,.22)',
        badgeText: '#fff',
        selectedBadgeBackground: TEAL,
    },
};

// Tree の件数は 2 本以上のときだけ出す。1 本なら List と同じ情報になる
const treeBadge = (leafCount: number) => (2 <= leafCount ? leafCount : undefined);

const tabSpecs = (
    { treeVisible, pageCount, leafCount, listShortcutLabel, treeShortcutLabel }: Pick<Props,
        'treeVisible' | 'pageCount' | 'leafCount' | 'listShortcutLabel' | 'treeShortcutLabel'>,
): ViewTabSpec<ReaderView>[] => {
    const spec = (view: ReaderView) => ({
        value: view,
        key: `reader-view-tab-${view}`,
        datatest: `btn-reader-view-${view}`,
    });
    const tabs: ViewTabSpec<ReaderView>[] = [
        {
            ...spec('field'),
            icon: 'crop_portrait',
            label: i18n.ReaderView.Field(),
            title: i18n.ReaderView.FieldTitle(),
        },
        {
            ...spec('list'),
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
            ...spec('tree'),
            badge,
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
): number => estimateViewTabsWidth(tabSpecs(props), {
    tabPaddingX: tabPaddingX(props.variant),
    tabMinWidth: tabMinWidth(props.variant),
}, measure);

export const ReaderViewTabs: Component<Props> = (props) => {
    const { variant, value, height = 40, onSelect } = props;
    const onToolbar = variant === 'toolbar';

    const group = ViewTabs<ReaderView>({
        value,
        onSelect,
        key: 'reader-view-tabs',
        datatest: 'reader-view-tabs',
        ariaLabel: i18n.ReaderView.TabsLabel(),
        tabs: tabSpecs(props),
        palette: palettes[variant],
        tabHeight: onToolbar ? 34 : 30,
        tabPaddingX: tabPaddingX(variant),
        tabMinWidth: tabMinWidth(variant),
    });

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
