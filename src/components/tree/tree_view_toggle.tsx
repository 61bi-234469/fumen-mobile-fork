/**
 * TreeViewToggle component - List / Tree tabs plus the tree management switch
 *
 *   - The List / Tree tabs are always visible and share their look with the
 *     Reader view tabs. With tree management off, choosing Tree asks the caller
 *     to turn it on (the caller confirms first).
 *   - The switch appears only while tree management is on, right of a divider,
 *     so the List tab never moves. Pressing it asks the caller to turn it off.
 */

import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { TreeViewMode } from '../../lib/fumen/tree_types';
import { i18n } from '../../locales/keys';
import { measureTextWidth, MeasureText } from '../../lib/text_measure';
import { estimateViewTabsWidth, ViewTabs, ViewTabsDensity, ViewTabSpec, ViewTabsPalette } from '../view_tabs';

interface Props {
    treeEnabled: boolean;
    currentViewMode: TreeViewMode;
    height: number;
    // 狭い画面ではアイコンだけにする。ON / OFF で変えないよう、呼び出し側が幅から決める
    density?: ViewTabsDensity;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    actions: {
        onTreeDisableRequest: () => void;
        // Tree が OFF のときの Tree も、そのままここへ渡す
        onViewModeChange: (mode: TreeViewMode) => void;
    };
}

type TabValue = 'list' | 'tree';

const INDIGO_DARK = '#283593';

const CONTAINER_PADDING_X = 2;
const TAB_HEIGHT = 34;
const TAB_PADDING_X = 12;
const DIVIDER_WIDTH = 1;
const DIVIDER_MARGIN_X = 6;
const SWITCH_BUTTON_WIDTH = 36;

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
    { treeEnabled, listShortcutLabel, treeShortcutLabel }: Pick<Props,
        'treeEnabled' | 'listShortcutLabel' | 'treeShortcutLabel'>,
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
        title: treeEnabled ? i18n.TreeView.ViewModeTooltip.Tree() : i18n.TreeView.ViewModeTooltip.TreeEnable(),
        shortcutLabel: treeShortcutLabel,
    },
];

// ツールバーの幅計算に使う。描画と同じ寸法から見積もる
export const estimateTreeViewToggleWidth = (
    { treeEnabled, density = 'label' }: Pick<Props, 'treeEnabled' | 'density'>,
    measure: MeasureText = measureTextWidth,
): number => {
    const tabs = estimateViewTabsWidth(tabSpecs({ treeEnabled }), {
        density,
        tabPaddingX: TAB_PADDING_X,
        tabMinWidth: 0,
    }, measure);
    const switchWidth = treeEnabled ? DIVIDER_WIDTH + DIVIDER_MARGIN_X * 2 + SWITCH_BUTTON_WIDTH : 0;
    return CONTAINER_PADDING_X * 2 + tabs + switchWidth;
};

export const TreeViewToggle: Component<Props> = ({
    treeEnabled,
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

    const dividerStyle = style({
        display: 'block',
        flex: 'none',
        width: px(DIVIDER_WIDTH),
        height: px(22),
        margin: `0 ${px(DIVIDER_MARGIN_X)}`,
        backgroundColor: 'rgba(255,255,255,.35)',
    });

    // 見た目は小さいが、押せる範囲はツールバーの高さまで取る
    const switchButtonStyle = style({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
        width: px(SWITCH_BUTTON_WIDTH),
        height: px(height),
        padding: 0,
        border: 'none',
        backgroundColor: 'transparent',
        cursor: 'pointer',
    });

    // 選択中のタブと同じ白系にして、ON の色とタブの選択色を競合させない
    const switchTrackStyle = style({
        position: 'relative',
        display: 'block',
        width: px(28),
        height: px(16),
        borderRadius: px(8),
        backgroundColor: 'rgba(255,255,255,.92)',
    });

    const switchKnobStyle = style({
        position: 'absolute',
        top: px(2),
        left: px(14),
        width: px(12),
        height: px(12),
        borderRadius: '50%',
        backgroundColor: INDIGO_DARK,
    });

    const value: TabValue = treeEnabled && currentViewMode === TreeViewMode.Tree ? 'tree' : 'list';

    return (
        <div key="tree-view-toggle" style={containerStyle}>
            {ViewTabs<TabValue>({
                value,
                density,
                palette,
                key: 'list-view-tabs',
                datatest: 'list-view-tabs',
                ariaLabel: i18n.TreeView.ViewModeTooltip.Group(),
                tabs: tabSpecs({ treeEnabled, listShortcutLabel, treeShortcutLabel }),
                tabHeight: TAB_HEIGHT,
                tabPaddingX: TAB_PADDING_X,
                tabMinWidth: 0,
                onSelect: next => actions.onViewModeChange(next === 'tree' ? TreeViewMode.Tree : TreeViewMode.List),
            })}

            {treeEnabled
                ? <span key="tree-switch-divider" aria-hidden="true" style={dividerStyle}/>
                : undefined as any}
            {treeEnabled
                ? <button key="tree-switch" datatest="switch-tree-management" type="button"
                          role="switch" aria-checked="true"
                          aria-label={i18n.TreeView.ToggleTooltip.Label()}
                          title={i18n.TreeView.ToggleTooltip.Disable()}
                          style={switchButtonStyle}
                          onclick={() => actions.onTreeDisableRequest()}>
                    <span style={switchTrackStyle}><span style={switchKnobStyle}/></span>
                </button>
                : undefined as any}
        </div>
    );
};
