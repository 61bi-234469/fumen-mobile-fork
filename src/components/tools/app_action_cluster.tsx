import { h } from 'hyperapp';
import { Component, style } from '../../lib/types';
import { UnreadDot } from '../atomics/unread_dot';
import { ToolButton } from './tool_button';
import { ToolbarMetrics, ToolbarSeparator } from './toolbar_layout';
import { i18n } from '../../locales/keys';

interface Props {
    buttonHeight: number;
    metrics: ToolbarMetrics;
    settingsDatatest: string;
    menuShortcutLabel?: string;
    // Edit の最も狭い幅では歯車を出さない（⋮ のメニューから設定を開ける）
    hideSettings?: boolean;
    releaseNotesUnread?: boolean;
    colors: {
        baseClass: string;
        baseCode: string;
        darkCode: string;
    };
    actions: {
        openUserSettingsModal: () => void;
        openMenuModal: () => void;
    };
}

// 全画面で共通の右端のまとまり［区切り｜歯車｜⋮］。⋮ を右端に置き、長押しの割り当ては持たない
export const AppActionCluster: Component<Props> = (
    {
        buttonHeight, metrics, settingsDatatest, menuShortcutLabel, hideSettings = false,
        releaseNotesUnread = false, colors, actions,
    },
) => (
    <div key="app-action-cluster" style={style({ display: 'flex', flexDirection: 'row', alignItems: 'center' })}>
        <ToolbarSeparator key="app-action-separator" datatest="tools-cluster-separator"/>

        {!hideSettings
            ? <ToolButton iconName="settings" datatest={settingsDatatest} key={settingsDatatest}
                          width={metrics.edgeWidth} height={buttonHeight} fontSize={metrics.edgeIconSize}
                          title={i18n.EditorUi.Settings()} colors={colors}
                          actions={{ onclick: () => actions.openUserSettingsModal() }}/>
            : undefined as any}

        <ToolButton iconName="more_vert" datatest="btn-open-menu" key="btn-open-menu"
                    width={metrics.edgeWidth} height={buttonHeight} fontSize={metrics.menuIconSize}
                    title={i18n.EditorUi.More()} colors={colors}
                    ariaLabel={releaseNotesUnread ? i18n.EditorUi.MoreUnread() : undefined}
                    shortcutLabel={menuShortcutLabel}
                    badge={releaseNotesUnread
                        ? <UnreadDot key="unread" datatest="btn-open-menu-badge" color="#fff" top={6} right={4}/>
                        : undefined}
                    actions={{ onclick: () => actions.openMenuModal() }}/>
    </div>
);
