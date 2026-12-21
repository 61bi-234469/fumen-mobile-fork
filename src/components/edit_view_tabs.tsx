import { Component } from '../lib/types';
import { i18n } from '../locales/keys';
import { measureTextWidth, MeasureText } from '../lib/text_measure';
import { estimateViewTabsWidth, ViewTabs, ViewTabsDensity, ViewTabSpec, ViewTabsPalette } from './view_tabs';
import { TabsWidthEstimator, ToolbarScreen } from './tools/toolbar_layout';

// 編集側（Edit / List / Tree 画面）の Field / List / Tree タブ。Reader のタブと形・アイコンをそろえる。
// Field は Edit 画面、List / Tree は編集用 List 画面の表示モードに対応する

export type EditView = 'field' | 'list' | 'tree';
export type EditViewTabsScreen = 'editor' | 'list';

interface Props {
    screen: EditViewTabsScreen;
    value: EditView;
    density?: ViewTabsDensity;
    pageCount: number;
    // ツリー管理が OFF のときは 0 を渡す
    leafCount: number;
    fieldShortcutLabel?: string;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    onSelect: (view: EditView) => void;
}

const TAB_HEIGHT = 34;
const TAB_PADDING_X = 12;

const basePalette = {
    groove: 'rgba(0,0,0,.2)',
    text: '#fff',
    badgeBackground: 'rgba(255,255,255,.22)',
    badgeText: '#fff',
};

const palettes: { [screen in EditViewTabsScreen]: ViewTabsPalette } = {
    editor: {
        ...basePalette,
        selectedText: '#c62828',
        selectedShadow: '0 1px 3px rgba(183,28,28,.3)',
        selectedBadgeBackground: '#c62828',
    },
    list: {
        ...basePalette,
        selectedText: '#283593',
        selectedShadow: '0 1px 3px rgba(26,35,126,.3)',
        selectedBadgeBackground: '#283593',
    },
};

// Tree の件数は 2 本以上のときだけ出す。1 本なら List と同じ情報になる（Reader と同じ）
const treeBadge = (leafCount: number) => (2 <= leafCount ? leafCount : undefined);

const tabSpecs = (
    { pageCount, leafCount, fieldShortcutLabel, listShortcutLabel, treeShortcutLabel }: Pick<Props,
        'pageCount' | 'leafCount' | 'fieldShortcutLabel' | 'listShortcutLabel' | 'treeShortcutLabel'>,
): ViewTabSpec<EditView>[] => [
    {
        value: 'field',
        key: 'edit-view-tab-field',
        datatest: 'btn-edit-view-field',
        icon: 'crop_portrait',
        label: i18n.ReaderView.Field(),
        title: i18n.TreeView.ViewModeTooltip.Field(),
        shortcutLabel: fieldShortcutLabel,
    },
    {
        value: 'list',
        key: 'edit-view-tab-list',
        datatest: 'btn-edit-view-list',
        icon: 'view_module',
        label: i18n.ReaderView.List(),
        title: i18n.TreeView.ViewModeTooltip.List(),
        badge: pageCount,
        shortcutLabel: listShortcutLabel,
    },
    {
        value: 'tree',
        key: 'edit-view-tab-tree',
        datatest: 'btn-edit-view-tree',
        icon: 'account_tree',
        label: i18n.ReaderView.Tree(),
        title: i18n.TreeView.ViewModeTooltip.Tree(),
        badge: treeBadge(leafCount),
        shortcutLabel: treeShortcutLabel,
    },
];

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる。screen を省くと Edit 画面として見積もる
export const estimateEditViewTabsWidth = (
    props: Pick<Props, 'pageCount' | 'leafCount'> & Partial<Pick<Props, 'screen'>>,
    density: ViewTabsDensity,
    measure: MeasureText = measureTextWidth,
): number => estimateViewTabsWidth(tabSpecs(props), {
    density,
    tabPaddingX: TAB_PADDING_X,
    tabMinWidth: 0,
    splitWhenAway: props.screen === 'list',
}, measure);

// ツールバーの見積もりに渡す形。List 画面だけ List 画面のタブ、Edit と Reader はボタンひとつで見積もる
export const editViewTabsWidthEstimator = (
    props: Pick<Props, 'pageCount' | 'leafCount'>,
): TabsWidthEstimator => (density: ViewTabsDensity, screen: ToolbarScreen) => estimateEditViewTabsWidth(
    { ...props, screen: screen === 'list' ? 'list' : 'editor' }, density,
);

export const EditViewTabs: Component<Props> = (props) => {
    const { screen, value, density = 'label-badge', onSelect } = props;
    return ViewTabs<EditView>({
        value,
        density,
        key: 'edit-view-tabs',
        datatest: 'edit-view-tabs',
        ariaLabel: i18n.TreeView.ViewModeTooltip.Group(),
        tabs: tabSpecs(props),
        palette: palettes[screen],
        tabHeight: TAB_HEIGHT,
        tabPaddingX: TAB_PADDING_X,
        tabMinWidth: 0,
        // List / Tree 画面の狭い幅では、Field の戻るボタンと List / Tree のタブを並べる
        splitWhenAway: screen === 'list',
        // 選択中のタブを押しても何もしない
        onSelect: next => (next !== value ? onSelect(next) : undefined),
    });
};
