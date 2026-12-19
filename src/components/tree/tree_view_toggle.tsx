/**
 * TreeViewToggle component - List / Tree tabs on the editing List screen
 *
 *   - The tabs share their look with the Reader view tabs.
 *   - The Tree tab can be chosen while tree management is off. The list view then shows
 *     TreeManagementIntro in place of the tree; turning it on or off lives there and in
 *     the view settings popover, not in the toolbar.
 */

import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { TreeViewMode } from '../../lib/fumen/tree_types';
import { i18n } from '../../locales/keys';
import { measureTextWidth, MeasureText } from '../../lib/text_measure';
import { estimateViewTabsWidth, ViewTabs, ViewTabsDensity, ViewTabSpec, ViewTabsPalette } from '../view_tabs';

interface Props {
    currentViewMode: TreeViewMode;
    height: number;
    // 狭い画面ではアイコンだけにする。呼び出し側が幅から決める
    density?: ViewTabsDensity;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    actions: {
        onViewModeChange: (mode: TreeViewMode) => void;
    };
}

type TabValue = 'list' | 'tree';

const INDIGO_DARK = '#283593';

const CONTAINER_PADDING_X = 2;
const TAB_HEIGHT = 34;
const TAB_PADDING_X = 12;

const palette: ViewTabsPalette = {
    groove: 'rgba(0,0,0,.2)',
    text: '#fff',
    selectedText: INDIGO_DARK,
    selectedShadow: '0 1px 3px rgba(26,35,126,.3)',
    badgeBackground: 'rgba(255,255,255,.22)',
    badgeText: '#fff',
    selectedBadgeBackground: INDIGO_DARK,
};

const tabSpecs = (
    { listShortcutLabel, treeShortcutLabel }: Pick<Props, 'listShortcutLabel' | 'treeShortcutLabel'>,
): ViewTabSpec<TabValue>[] => [
    {
        value: 'list',
        key: 'btn-list-view',
        datatest: 'btn-list-view-tab-list',
        icon: 'view_module',
        label: i18n.ReaderView.List(),
        title: i18n.TreeView.ViewModeTooltip.List(),
        shortcutLabel: listShortcutLabel,
    },
    {
        value: 'tree',
        key: 'btn-tree-view',
        datatest: 'btn-list-view-tab-tree',
        icon: 'account_tree',
        label: i18n.ReaderView.Tree(),
        title: i18n.TreeView.ViewModeTooltip.Tree(),
        shortcutLabel: treeShortcutLabel,
    },
];

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる
export const estimateTreeViewToggleWidth = (
    { density = 'label' }: Pick<Props, 'density'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const tabs = estimateViewTabsWidth(tabSpecs({}), {
        density,
        tabPaddingX: TAB_PADDING_X,
        tabMinWidth: 0,
    }, measure);
    return CONTAINER_PADDING_X * 2 + tabs;
};

export const TreeViewToggle: Component<Props> = ({
    currentViewMode,
    height,
    density = 'label',
    listShortcutLabel,
    treeShortcutLabel,
    actions,
}) => {
    const containerStyle = style({
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        height: px(height),
        padding: `0 ${px(CONTAINER_PADDING_X)}`,
    });

    const value: TabValue = currentViewMode === TreeViewMode.Tree ? 'tree' : 'list';

    return (
        <div key="tree-view-toggle" style={containerStyle}>
            {ViewTabs<TabValue>({
                value,
                density,
                palette,
                key: 'list-view-tabs',
                datatest: 'list-view-tabs',
                ariaLabel: i18n.TreeView.ViewModeTooltip.Group(),
                tabs: tabSpecs({ listShortcutLabel, treeShortcutLabel }),
                tabHeight: TAB_HEIGHT,
                tabPaddingX: TAB_PADDING_X,
                tabMinWidth: 0,
                onSelect: next => actions.onViewModeChange(next === 'tree' ? TreeViewMode.Tree : TreeViewMode.List),
            })}
        </div>
    );
};
