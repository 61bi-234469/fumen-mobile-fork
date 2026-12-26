import { Component } from '../../lib/types';
import { h, VNode } from 'hyperapp';
import { ToolButton } from './tool_button';
import { ToolText } from './tool_text';
import { AnimationState } from '../../lib/enums';
import { ColorPalette } from '../../lib/colors';
import { EditShortcuts } from '../../states';
import { displayShortcut } from '../../lib/shortcuts';
import { chooseSharedTabsDensity, chooseToolbarTier, TabsWidthEstimator, ToolbarLayout } from './toolbar_layout';
import { editViewTabsWidthEstimator } from '../edit_view_tabs';
import { ViewTabsDensity } from '../view_tabs';
import { AppActionCluster } from './app_action_cluster';
import { i18n } from '../../locales/keys';

interface Props {
    currentPage: number;
    maxPage: number;
    height: number;
    width: number;
    animationState: AnimationState;
    palette: ColorPalette;
    loop: boolean;
    pageStripOpen: boolean;
    editShortcuts: EditShortcuts;
    shortcutLabelVisible: boolean;
    // ページ表示のタップでサムネイル帯を開けるか（Reader の Field 表示で2ページ以上）
    pageStripEnabled: boolean;
    // 左端の表示切替タブ（2 ページ以上のときだけ）。密度は幅から決める
    tabs?: (density: ViewTabsDensity) => VNode<any>;
    tabsWidth?: TabsWidthEstimator;
    // Tree タブの件数（ツリー管理が OFF なら 0）。Edit / List とタブの大きさをそろえる見積もりに使う
    leafCount: number;
    releaseNotesUnread: boolean;
    actions: {
        openMenuModal: () => void;
        openUserSettingsModal: () => void;
        startAnimation: () => void;
        pauseAnimation: () => void;
        backPage: (data: { loop: boolean }) => void;
        nextPage: (data: { loop: boolean }) => void;
        firstPage: () => void;
        lastPage: () => void;
        togglePageStrip: () => void;
    };
}

export const ReaderTools: Component<Props> = (
    {
        currentPage,
        maxPage,
        height,
        width,
        animationState,
        palette,
        loop,
        editShortcuts,
        shortcutLabelVisible,
        pageStripOpen,
        pageStripEnabled,
        releaseNotesUnread,
        tabs,
        tabsWidth,
        leafCount,
        actions,
    },
) => {
    // Edit / List と同じ 3 つのタブで見積もり、画面を移ってもタブの大きさが変わらないようにする
    const sharedDensity = chooseSharedTabsDensity({
        width, maxPage,
        tabsWidth: editViewTabsWidthEstimator({ leafCount, pageCount: maxPage }),
    });
    const fit = chooseToolbarTier({
        width, currentPage, maxPage, screen: 'reader', tabsDensity: sharedDensity,
        tabsWidth: tabs !== undefined ? tabsWidth : undefined,
    });
    const metrics = fit.metrics;
    const buttonHeight = height - metrics.buttonInset;

    // ショートカットラベルを取得
    const getLabel = (key: keyof EditShortcuts): string | undefined => {
        if (!shortcutLabelVisible) {
            return undefined;
        }
        const code = editShortcuts[key];
        return code ? displayShortcut(code) : undefined;
    };

    // 編集ボタンは表示エリアの右下に浮かせる（views/reader.ts）
    const left = tabs !== undefined ? [tabs(fit.tabsDensity)] : [];

    const center = [
        <ToolButton iconName={animationState !== 'pause' ? 'pause' : 'play_arrow'} datatest="btn-play-anime"
                    key="btn-play-anime" width={metrics.edgeWidth} height={buttonHeight}
                    fontSize={metrics.playIconSize} colors={palette}
                    actions={{
                        onclick: () => {
                            switch (animationState) {
                            case AnimationState.Play:
                                actions.pauseAnimation();
                                break;
                            default:
                                actions.startAnimation();
                                break;
                            }
                        },
                    }}/>,

        <ToolButton iconName="navigate_before" datatest="btn-back-page"
                    width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-back-page" fontSize={metrics.iconSize} colors={palette}
                    shortcutLabel={getLabel('PrevPage')}
                    actions={{
                        onclick: () => actions.backPage({ loop }),
                        onlongpress: () => actions.firstPage(),
                    }} enable={loop || 1 < currentPage}/>,

        <ToolText key="text-pages" datatest="text-pages" height={buttonHeight}
                  minWidth={fit.pageMinWidth} fontSize={fit.pageFontSize} title={fit.pageTitle}
                  buttonTitle={i18n.PageStrip.Open()} enable={pageStripEnabled} expanded={pageStripOpen}
                  onclick={() => actions.togglePageStrip()}>
            {fit.pageText}
        </ToolText>,

        <ToolButton iconName="navigate_next" datatest="btn-next-page"
                    width={metrics.navigationWidth} height={buttonHeight}
                    key="btn-next-page" fontSize={metrics.iconSize} colors={palette}
                    shortcutLabel={getLabel('NextPage')}
                    enable={loop || currentPage < maxPage}
                    actions={{
                        onclick: () => actions.nextPage({ loop }),
                        onlongpress: () => actions.lastPage(),
                    }}/>,
    ];

    const right = [
        <AppActionCluster buttonHeight={buttonHeight} metrics={metrics} colors={palette}
                          settingsDatatest="btn-reader-user-settings"
                          menuShortcutLabel={getLabel('Menu')}
                          releaseNotesUnread={releaseNotesUnread}
                          actions={{
                              openUserSettingsModal: actions.openUserSettingsModal,
                              openMenuModal: actions.openMenuModal,
                          }}/>,
    ];

    return (
        <ToolbarLayout datatest="tools" className={`page-footer tools ${palette.baseClass}`} height={height}
                       left={left} center={center} right={right}
                       leftGap={metrics.gap} centerGap={metrics.gap} pivotKey="text-pages"/>
    );
};
