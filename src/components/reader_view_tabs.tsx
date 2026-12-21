import { Component } from '../lib/types';
import { ReaderView } from '../states';
import { i18n } from '../locales/keys';
import { measureTextWidth, MeasureText } from '../lib/text_measure';
import { estimateViewTabsWidth, ViewTabs, ViewTabsDensity, ViewTabSpec, ViewTabsPalette } from './view_tabs';

interface Props {
    value: ReaderView;
    treeVisible: boolean;
    pageCount: number;
    leafCount: number;
    // 幅が足りなければ件数、ラベルの順に省く。呼び出し側がツールバーの幅から決める
    density?: ViewTabsDensity;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    onSelect: (view: ReaderView) => void;
}

const TEAL = '#009688';
const TEAL_DARK = '#00796b';
const TAB_HEIGHT = 34;
const TAB_PADDING_X = 12;

// ツールバー（teal）の上に置く。Edit / List のタブと同じ構成で、色だけ画面に合わせる
const palette: ViewTabsPalette = {
    groove: 'rgba(0,0,0,.2)',
    text: '#fff',
    selectedText: TEAL_DARK,
    selectedShadow: '0 1px 3px rgba(0,77,64,.25)',
    badgeBackground: 'rgba(255,255,255,.22)',
    badgeText: '#fff',
    selectedBadgeBackground: TEAL,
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
    props: Pick<Props, 'treeVisible' | 'pageCount' | 'leafCount'>,
    density: ViewTabsDensity,
    measure: MeasureText = measureTextWidth,
): number => estimateViewTabsWidth(tabSpecs(props), {
    density,
    tabPaddingX: TAB_PADDING_X,
    tabMinWidth: 0,
}, measure);

export const ReaderViewTabs: Component<Props> = props => ViewTabs<ReaderView>({
    palette,
    value: props.value,
    density: props.density ?? 'label-badge',
    onSelect: props.onSelect,
    key: 'reader-view-tabs',
    datatest: 'reader-view-tabs',
    ariaLabel: i18n.ReaderView.TabsLabel(),
    tabs: tabSpecs(props),
    tabHeight: TAB_HEIGHT,
    tabPaddingX: TAB_PADDING_X,
    tabMinWidth: 0,
});
