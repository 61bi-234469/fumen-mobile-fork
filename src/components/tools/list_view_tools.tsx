import { Component } from '../../lib/types';
import { h } from 'hyperapp';
import { ToolButton } from './tool_button';
import { ColorPalette } from '../../lib/colors';
import { EditView, EditViewTabs, editViewTabsWidthEstimator } from '../edit_view_tabs';
import { i18n } from '../../locales/keys';
import { chooseSharedTabsDensity, chooseToolbarTier, getLabeledTransferWidths, ToolbarLayout, ToolbarRow } from './toolbar_layout';
import { AppActionCluster } from './app_action_cluster';

interface Props {
    height: number;
    width: number;
    palette: ColorPalette;
    view: Exclude<EditView, 'field'>;
    pageCount: number;
    // Tree タブの件数。ツリー管理が OFF なら 0
    leafCount: number;
    listShortcutLabel?: string;
    treeShortcutLabel?: string;
    homeShortcutLabel?: string;
    menuShortcutLabel?: string;
    releaseNotesUnread: boolean;
    actions: {
        selectEditView: (view: EditView) => void;
        toggleUtils: () => void;
        openListViewMenuModal: (data: { initialTab: 'export' | 'import' }) => void;
        openUserSettingsModal: () => void;
        openMenuModal: () => void;
    };
}

export const ListViewTools: Component<Props> = (
    {
        height, width, palette, view, pageCount, leafCount,
        listShortcutLabel, treeShortcutLabel, homeShortcutLabel, menuShortcutLabel,
        releaseNotesUnread, actions,
    },
) => {
    const tabsProps = { pageCount, leafCount };
    const tabsWidth = editViewTabsWidthEstimator(tabsProps);
    const fit = chooseToolbarTier({
        width, tabsWidth, screen: 'list',
        tabsDensity: chooseSharedTabsDensity({ width, tabsWidth, maxPage: pageCount }),
    });
    const metrics = fit.metrics;
    const buttonHeight = height - metrics.buttonInset;

    const left = [
        <EditViewTabs {...tabsProps} screen="list" value={view} density={fit.tabsDensity}
                      fieldShortcutLabel={homeShortcutLabel}
                      listShortcutLabel={listShortcutLabel}
                      treeShortcutLabel={treeShortcutLabel}
                      onSelect={actions.selectEditView}/>,
    ];

    // ↓↑は逆の意味にも読めるので、入る幅では文字を添える
    const { Import: importLabel, Export: exportLabel } = i18n.EditorUi.RailLabel;
    const labeledWidths = getLabeledTransferWidths(fit, width, [importLabel(), exportLabel()]);

    const transferButtons = fit.hideListTransfer ? [] : [
        <ToolButton
            iconName="file_download"
            datatest="btn-list-view-import"
            label={labeledWidths && importLabel()}
            width={labeledWidths ? labeledWidths[0] : metrics.edgeWidth}
            height={buttonHeight}
            key="btn-list-view-import"
            fontSize={metrics.edgeIconSize}
            title={i18n.ListViewMenu.Tabs.Import()}
            colors={palette}
            actions={{
                onclick: () => actions.openListViewMenuModal({ initialTab: 'import' }),
            }}
        />,

        <ToolButton
            iconName="file_upload"
            datatest="btn-list-view-export"
            label={labeledWidths && exportLabel()}
            width={labeledWidths ? labeledWidths[1] : metrics.edgeWidth}
            height={buttonHeight}
            key="btn-list-view-export"
            fontSize={metrics.edgeIconSize}
            title={i18n.ListViewMenu.Tabs.Export()}
            colors={palette}
            actions={{
                onclick: () => actions.openListViewMenuModal({ initialTab: 'export' }),
            }}
        />,
    ];

    const right = [
        <ToolbarRow key="list-view-tool-row" gap={metrics.gap}>
            <ToolButton
                iconName="widgets"
                datatest="btn-utils-mode"
                width={metrics.edgeWidth}
                height={buttonHeight}
                key="btn-utils-mode"
                fontSize={metrics.edgeIconSize}
                colors={palette}
                actions={{
                    onclick: () => actions.toggleUtils(),
                }}
            />
            {transferButtons}
        </ToolbarRow>,

        <AppActionCluster buttonHeight={buttonHeight} metrics={metrics} colors={palette}
                          settingsDatatest="btn-list-view-user-settings"
                          menuShortcutLabel={menuShortcutLabel}
                          releaseNotesUnread={releaseNotesUnread}
                          actions={{
                              openUserSettingsModal: actions.openUserSettingsModal,
                              openMenuModal: actions.openMenuModal,
                          }}/>,
    ];

    return (
        <ToolbarLayout datatest="list-view-tools" className={`page-footer tools ${palette.baseClass}`}
                       height={height} fixedToBottom={true}
                       left={left} center={[]} right={right} leftGap={metrics.gap} centerGap={metrics.gap}/>
    );
};
