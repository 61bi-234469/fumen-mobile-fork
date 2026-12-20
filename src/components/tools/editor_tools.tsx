import { Component } from '../../lib/types';
import { h } from 'hyperapp';
import { ToolButton } from './tool_button';
import { ToolText } from './tool_text';
import { ColorPalette } from '../../lib/colors';
import { EditShortcuts } from '../../states';
import { displayShortcut } from '../../lib/shortcuts';
import { chooseSharedTabsDensity, chooseToolbarTier, getPageTextWidth, ToolbarLayout } from './toolbar_layout';
import { EditView, EditViewTabs, estimateEditViewTabsWidth } from '../edit_view_tabs';
import { AppActionCluster } from './app_action_cluster';
import { ViewTabsDensity } from '../view_tabs';
import { i18n } from '../../locales/keys';

interface Props {
    height: number;
    width: number;
    currentPage: number;
    maxPage: number;
    palette: ColorPalette;
    undoCount: number;
    redoCount: number;
    inferenceCount: number;
    // Tree タブの件数。ツリー管理が OFF なら 0
    leafCount: number;
    editShortcuts: EditShortcuts;
    shortcutLabelVisible: boolean;
    loop: boolean;
    pageStripOpen: boolean;
    // サイドパネル表示中、undo〜＋ の群の中心を合わせる x 座標（バー左端から。盤面の中心）
    centerGroupX?: number;
    actions: {
        openUserSettingsModal: () => void;
        openMenuModal: () => void;
        selectEditView: (view: EditView) => void;
        startAnimation: () => void;
        pauseAnimation: () => void;
        backPage: (data: { loop: boolean }) => void;
        nextPage: (data: { loop: boolean }) => void;
        firstPage: () => void;
        lastPage: () => void;
        togglePageStrip: () => void;
        duplicatePageOnly: (data: { index: number }) => void;
        duplicatePageToGray: (data: { index: number }) => void;
        undo: () => void;
        redo: () => void;
    };
}

export const EditorTools: Component<Props> = (
    {
        currentPage,
        maxPage,
        height,
        width,
        palette,
        undoCount,
        redoCount,
        inferenceCount,
        leafCount,
        editShortcuts,
        shortcutLabelVisible,
        loop,
        pageStripOpen,
        centerGroupX,
        actions,
    },
) => {
    const tabsProps = { leafCount, pageCount: maxPage };
    const tabsWidth = (density: ViewTabsDensity) => estimateEditViewTabsWidth(tabsProps, density);
    const fit = chooseToolbarTier({
        width, currentPage, maxPage, tabsWidth, screen: 'editor',
        tabsDensity: chooseSharedTabsDensity({ width, maxPage, tabsWidth }),
    });
    const metrics = fit.metrics;
    const buttonHeight = height - metrics.buttonInset;

    // ショートカットラベルを取得
    const getLabel = (key: keyof EditShortcuts): string | undefined => {
        if (fit.tier !== 'normal' || !shortcutLabelVisible) {
            return undefined;
        }
        const code = editShortcuts[key];
        return code ? displayShortcut(code) : undefined;
    };

    const colors = {
        baseClass: palette.baseClass,
        baseCode: palette.baseCode,
        darkCode: palette.darkCode,
    };

    const left = [
        <EditViewTabs {...tabsProps} screen="editor" value="field" density={fit.tabsDensity}
                      fieldShortcutLabel={getLabel('EditHome')}
                      listShortcutLabel={getLabel('ListView')}
                      treeShortcutLabel={getLabel('TreeView')}
                      onSelect={actions.selectEditView}/>,
    ];

    const center = [
        <ToolButton iconName="undo" datatest="btn-undo" width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-undo" fontSize={metrics.iconSize} colors={colors}
                    shortcutLabel={getLabel('Undo')} shortcutLabelColor="#fff"
                    actions={{ onclick: () => actions.undo() }} enable={0 < undoCount || 0 < inferenceCount}/>,

        <ToolButton iconName="redo" datatest="btn-redo" width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-redo" fontSize={metrics.iconSize} colors={colors}
                    shortcutLabel={getLabel('Redo')} shortcutLabelColor="#fff"
                    actions={{ onclick: () => actions.redo() }} enable={0 < redoCount}/>,

        <ToolButton iconName="navigate_before" datatest="btn-back-page"
                    width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-back-page" fontSize={metrics.iconSize} colors={colors}
                    shortcutLabel={getLabel('PrevPage')}
                    actions={{
                        onclick: () => actions.backPage({ loop }),
                        onlongpress: () => actions.firstPage(),
                    }} enable={loop || 1 < currentPage}/>,

        <ToolText key="text-pages" datatest="text-pages" height={buttonHeight}
                  minWidth={fit.pageMinWidth} fontSize={fit.pageFontSize} title={fit.pageTitle}
                  buttonTitle={i18n.PageStrip.Open()} enable={1 < maxPage} expanded={pageStripOpen}
                  onclick={() => actions.togglePageStrip()}>
            {fit.pageText}
        </ToolText>,

        <ToolButton iconName="navigate_next" datatest="btn-next-page"
                    width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-next-page" fontSize={metrics.iconSize} colors={colors}
                    shortcutLabel={getLabel('NextPage')}
                    actions={{
                        onclick: () => actions.nextPage({ loop }),
                        onlongpress: () => actions.lastPage(),
                    }}
                    enable={loop || currentPage < maxPage}/>,

        <ToolButton iconName="add" datatest="btn-insert-page" width={metrics.addWidth} height={buttonHeight}
                    key="btn-insert-page" fontSize={metrics.edgeIconSize} colors={colors}
                    shortcutLabel={getLabel('InsertPage')}
                    actions={{ onclick: () => actions.duplicatePageOnly({ index: currentPage }) }}/>,
    ];

    const right = [
        <AppActionCluster buttonHeight={buttonHeight} metrics={metrics} colors={colors}
                          settingsDatatest="btn-editor-user-settings"
                          menuShortcutLabel={getLabel('Menu')}
                          hideSettings={fit.hideSettings}
                          actions={{
                              openUserSettingsModal: actions.openUserSettingsModal,
                              openMenuModal: actions.openMenuModal,
                          }}/>,
    ];

    // undo・redo・前 ｜ページ｜ 次・＋ の幅から、群の中心が centerGroupX に来るページ表示の左端を求める
    const pivotPlacement = (() => {
        if (centerGroupX === undefined) {
            return undefined;
        }
        const pivotWidth = getPageTextWidth(fit);
        const beforeWidth = metrics.navigationWidth * 3 + metrics.gap * 2;
        const afterWidth = metrics.navigationWidth + metrics.addWidth + metrics.gap;
        const groupWidth = beforeWidth + afterWidth + pivotWidth + metrics.gap * 2;
        return { pivotWidth, pivotLeft: centerGroupX - groupWidth / 2 + beforeWidth + metrics.gap };
    })();

    return (
        <ToolbarLayout datatest="tools" className={`page-footer tools ${palette.baseClass}`} height={height}
                       left={left} center={center} right={right} leftGap={0} centerGap={metrics.gap}
                       pivotKey="text-pages" pivotPlacement={pivotPlacement}/>
    );
};
