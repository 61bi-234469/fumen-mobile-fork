import { Component, ComponentWithText, px, style } from '../../lib/types';
import { h, VNode } from 'hyperapp';
import { ImagePreviewFormat, resources, SolverTool } from '../../states';
import { Screens } from '../../lib/enums';
import { TreeViewMode } from '../../lib/fumen/tree_types';
import { i18n } from '../../locales/keys';
import { Icon } from '../atomics/icons';
import { UnreadDot } from '../atomics/unread_dot';

declare const M: any;

interface MenuProps {
    version: string;
    screen: Screens;
    isInputMode: boolean;
    replayLoaded: boolean;
    // Thumbnails を押せるか。Reader で List / Tree を出している間は押せない
    pageStripAvailable: boolean;
    treeEnabled: boolean;
    treeViewMode: TreeViewMode;
    releaseNotesUnread: boolean;
    actions: {
        closeMenuModal: () => void;
        changeToReaderScreen: () => void;
        changeToDrawerScreen: (data: { refresh?: boolean }) => void;
        changeToInputScreen: () => void;
        changeToListViewScreen: () => void;
        openTreeView: () => void;
        openReplayScreen: () => void;
        setTreeViewMode: (data: { mode: TreeViewMode }) => void;
        removeUnsettledItems: () => void;
        executeNewFumen: () => void;
        firstPage: () => void;
        lastPage: () => void;
        openPageStrip: () => void;
        openUserSettingsModal: () => void;
        openReleaseNotesModal: () => void;
        forceReload: () => void;
        openListViewMenuModal: (data: { initialTab: 'export' | 'import' }) => void;
        openImageExportPreview: (data: { format: ImagePreviewFormat }) => void;
        openSolverModal: (data: { tool: SolverTool }) => void;
    };
}

export const MenuModal: Component<MenuProps> = (
    {
        version, screen, isInputMode, replayLoaded, pageStripAvailable, treeEnabled, treeViewMode,
        releaseNotesUnread, actions,
    },
) => {
    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                actions.closeMenuModal();
            },
        });

        instance.open();

        resources.modals.menu = instance;
    };

    const ondestroy = () => {
        const modal = resources.modals.menu;
        if (modal !== undefined) {
            modal.close();
        }
        resources.modals.menu = undefined;
    };

    // ツリー管理が OFF でも Tree タブ（案内）を開いていれば Tree 画面として扱う
    const isTreeScreen = screen === Screens.ListView && treeViewMode === TreeViewMode.Tree;
    const isListScreen = screen === Screens.ListView && !isTreeScreen;
    // Only Edit (including INPUT) and Tree host the solvers; elsewhere switch to Edit first.
    const solverReady = screen === Screens.Editor || (isTreeScreen && treeEnabled);

    const modeButtons = [
        screen !== Screens.Reader ?
            <SettingButton key="btn-readonly" datatest="btn-readonly" href="#"
                           icons={[{ name: 'visibility', size: 31.25 }]}
                           onclick={() => {
                               actions.changeToReaderScreen();
                               actions.closeMenuModal();
                           }}>{i18n.Menu.Buttons.Reader()}</SettingButton>
            : undefined,

        screen !== Screens.Editor || isInputMode ?
            <SettingButton key="btn-writable" datatest="btn-writable" href="#"
                           icons={[{ name: 'mode_edit', size: 31.25 }]}
                           onclick={() => {
                               actions.changeToDrawerScreen({ refresh: true });
                               actions.closeMenuModal();
                           }}>{i18n.Menu.Buttons.Writable()}</SettingButton>
            : undefined,

        !isListScreen ?
            <SettingButton key="btn-list-screen" datatest="btn-list-screen" href="#"
                           icons={[{ name: 'list', size: 31.25 }]}
                           onclick={() => {
                               actions.removeUnsettledItems();
                               if (treeViewMode === TreeViewMode.Tree) {
                                   actions.setTreeViewMode({ mode: TreeViewMode.List });
                               }
                               actions.changeToListViewScreen();
                               actions.closeMenuModal();
                           }}>{i18n.Menu.Buttons.List()}</SettingButton>
            : undefined,

        !isTreeScreen ?
            <SettingButton key="btn-tree-screen" datatest="btn-tree-screen" href="#"
                           icons={[{ name: 'account_tree', size: 30 }]}
                           onclick={() => {
                               actions.removeUnsettledItems();
                               actions.openTreeView();
                               actions.closeMenuModal();
                           }}>{i18n.Menu.Buttons.Tree()}</SettingButton>
            : undefined,

        !isInputMode ?
            <SettingButton key="btn-input-screen" datatest="btn-input-screen" href="#"
                           icons={[{ name: 'keyboard', size: 30 }]}
                           onclick={() => {
                               actions.changeToInputScreen();
                               actions.closeMenuModal();
                           }}>{i18n.Menu.Buttons.Input()}</SettingButton>
            : undefined,

        screen !== Screens.Replay ?
            <SettingButton key="btn-replay-screen" datatest="btn-replay-screen" href="#"
                           icons={[{ name: 'movie', size: 30 }]}
                           wrapLabel={true}
                           title={replayLoaded ? i18n.Replay.ReturnToReplay() : i18n.Replay.OpenMenu()}
                           onclick={() => {
                               actions.removeUnsettledItems();
                               actions.closeMenuModal();
                               actions.openReplayScreen();
                           }}>{i18n.Replay.Title()}</SettingButton>
            : undefined,
    ];

    const solveButtons = ([
        { tool: 'ai', icon: 'auto_fix_high', label: i18n.Solver.Tabs.Ai() },
        { tool: 'pc', icon: 'auto_awesome', label: i18n.Solver.Tabs.Pc() },
        { tool: 'cover', icon: 'percent', label: i18n.Solver.Tabs.Cover() },
    ] as { tool: SolverTool, icon: string, label: string }[]).map(({ tool, icon, label }) => (
        <SettingButton key={`btn-menu-solve-${tool}`} datatest={`btn-menu-solve-${tool}`} href="#"
                       icons={[{ name: icon, size: 30 }]}
                       onclick={() => {
                           if (!solverReady) {
                               actions.removeUnsettledItems();
                               actions.changeToDrawerScreen({ refresh: true });
                           }
                           actions.closeMenuModal();
                           actions.openSolverModal({ tool });
                       }}>
            {label}
        </SettingButton>
    ));

    const fileButtons = [
        <SettingButton key="btn-new-fumen" datatest="btn-new-fumen" href="#"
                       icons={[{ name: 'insert_drive_file', size: 32.3 }]}
                       onclick={() => {
                           actions.executeNewFumen();
                           actions.closeMenuModal();
                       }}>
            {i18n.Menu.Buttons.New()}
        </SettingButton>,

        <SettingButton key="btn-list-menu-import" datatest="btn-list-menu-import" href="#"
                       icons={[{ name: 'file_download', size: 30 }]}
                       onclick={() => {
                           actions.removeUnsettledItems();
                           actions.openListViewMenuModal({ initialTab: 'import' });
                           actions.closeMenuModal();
                       }}>
            {i18n.ListViewMenu.Tabs.Import()}
        </SettingButton>,

        <SettingButton key="btn-list-menu-export" datatest="btn-list-menu-export" href="#"
                       icons={[{ name: 'file_upload', size: 30 }]}
                       onclick={() => {
                           actions.removeUnsettledItems();
                           actions.openListViewMenuModal({ initialTab: 'export' });
                           actions.closeMenuModal();
                       }}>
            {i18n.ListViewMenu.Tabs.Export()}
        </SettingButton>,

        <SettingButton key="btn-image-preview" href="#"
                       datatest="btn-image-preview"
                       icons={[{ name: 'image', size: 30 }]}
                       onclick={() => {
                           actions.removeUnsettledItems();
                           actions.closeMenuModal();
                           actions.openImageExportPreview({ format: 'png' });
                       }}>
            {i18n.Menu.Buttons.Image()}
        </SettingButton>,
    ];

    const otherButtons = [
        <SettingButton key="btn-user-settings" datatest="btn-user-settings" href="#"
                       icons={[{ name: 'build', size: 30 }]}
                       onclick={() => {
                           actions.closeMenuModal();
                           actions.openUserSettingsModal();
                       }}>
            {i18n.Menu.Buttons.UserSettings()}
        </SettingButton>,

        <SettingButton key="btn-force-reload" datatest="btn-force-reload" href="#"
                       icons={[{ name: 'refresh', size: 30 }]}
                       onclick={() => {
                           actions.removeUnsettledItems();
                           actions.closeMenuModal();
                           actions.forceReload();
                       }}>
            {i18n.Menu.Buttons.ForceReload()}
        </SettingButton>,

        <SettingButton key="btn-help" datatest="btn-help" href="./help.html"
                       icons={[{ name: 'help_outline', size: 31.25 }]}>
            {i18n.Menu.Buttons.Help()}
        </SettingButton>,

        <SettingButton key="btn-manual" datatest="btn-manual" href={i18n.Menu.ManualPath()}
                       icons={[{ name: 'menu_book', size: 30 }]}>
            {i18n.Menu.Buttons.Manual()}
        </SettingButton>,

        <SettingButton key="btn-release-notes" datatest="btn-release-notes" href="#"
                       icons={[{ name: 'new_releases', size: 30 }]}
                       wrapLabel={true}
                       title={releaseNotesUnread ? i18n.ReleaseNotes.Unread() : undefined}
                       badge={releaseNotesUnread
                           ? <UnreadDot key="unread" datatest="btn-release-notes-badge"
                                        color="#e53935" top={3} right={3}/>
                           : undefined}
                       onclick={() => {
                           actions.closeMenuModal();
                           actions.openReleaseNotesModal();
                       }}>
            {i18n.Menu.Buttons.ReleaseNotes()}
        </SettingButton>,
    ];

    const viewButtons = [
        <SettingButton key="btn-first-page" datatest="btn-first-page" href="#"
                       icons={[{ name: 'fast_rewind', size: 32.3 }]}
                       onclick={() => {
                           actions.firstPage();
                           actions.closeMenuModal();
                       }}>
            {i18n.Menu.Buttons.FirstPage()}
        </SettingButton>,

        <SettingButton key="btn-last-page" datatest="btn-last-page" href="#"
                       icons={[{ name: 'fast_forward', size: 32.3 }]}
                       onclick={() => {
                           actions.lastPage();
                           actions.closeMenuModal();
                       }}>
            {i18n.Menu.Buttons.LastPage()}
        </SettingButton>,

        screen === Screens.Reader || screen === Screens.Editor ?
            <SettingButton key="btn-page-strip" href="#"
                           datatest="btn-page-strip"
                           icons={[{ name: 'view_carousel', size: 30 }]}
                           enable={pageStripAvailable}
                           onclick={() => {
                               if (!pageStripAvailable) {
                                   return;
                               }
                               actions.closeMenuModal();
                               actions.openPageStrip();
                           }}>
                {i18n.Menu.Buttons.Thumbnails()}
            </SettingButton>
            : undefined,
    ];

    return (
        <div key="menu-modal-top">
            <div key="mdl-open-fumen" datatest="mdl-open-fumen"
                 className="modal bottom-sheet" oncreate={oncreate} ondestroy={ondestroy}>
                <div key="modal-content" className="modal-content">

                    <div key="memu-title" style={style({
                        fontSize: px(20),
                        fontWeight: '500',
                        lineHeight: px(28),
                        margin: '0 0 4px',
                    })}>
                        {i18n.Menu.Title()}
                    </div>

                    <MenuSection key="menu-section-mode" datatest="menu-section-mode"
                                 label={i18n.Menu.Sections.Screens()}>
                        {modeButtons}
                    </MenuSection>

                    <MenuSection key="menu-section-solve" datatest="menu-section-solve"
                                 label={i18n.Menu.Sections.Solve()}>
                        {solveButtons}
                    </MenuSection>

                    <MenuSection key="menu-section-file" datatest="menu-section-file"
                                 label={i18n.Menu.Sections.File()}>
                        {fileButtons}
                    </MenuSection>

                    <MenuSection key="menu-section-view" datatest="menu-section-view"
                                 label={i18n.Menu.Sections.View()}>
                        {viewButtons}
                    </MenuSection>

                    <MenuSection key="menu-section-other" datatest="menu-section-other"
                                 label={i18n.Menu.Sections.Other()}>
                        {otherButtons}
                    </MenuSection>

                    <div key="menu-build" datatest="menu-build" style={style({
                        color: '#999',
                        fontSize: px(12),
                        margin: '8px 0 10px',
                    })}>
                        {i18n.Menu.Build(version)}
                    </div>
                </div>
            </div>
        </div>
    );
};

interface MenuSectionProps {
    key: string;
    datatest: string;
    label?: string;
}

const MenuSection: Component<MenuSectionProps & { children?: any }> = ({ key, datatest, label }, children) => (
    <div key={key} datatest={datatest} style={style({ margin: '0 0 6px 0' })}>
        {label !== undefined ? (
            <div key={`${key}-heading`} datatest={`${datatest}-heading`}
                 style={style({
                     borderBottom: '1px solid #ddd',
                     color: '#777',
                     fontSize: px(11),
                     fontWeight: '700',
                     letterSpacing: '.05em',
                     lineHeight: px(18),
                     margin: '4px 0 2px',
                 })}>
                {label}
            </div>
        ) : undefined}
        <div key={`${key}-buttons`} style={style({
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'start',
            alignItems: 'flex-start',
        })}>
            {children}
        </div>
    </div>
);

interface SettingButtonProps {
    href?: string;
    onclick?: (event: MouseEvent) => void;
    icons: { name: string, size: number }[];
    key: string;
    datatest: string;
    textSize?: number;
    enable?: boolean;
    title?: string;
    wrapLabel?: boolean;
    badge?: VNode<any>;
}

export const SettingButton: ComponentWithText<SettingButtonProps> = (
    { href = '#', key, onclick, icons, datatest, textSize = 13, enable = true, title, wrapLabel, badge }, showName,
) => {
    const iconsElements = icons.map(icon => (
        <Icon key={`${key}-icon-${icon.name}`} classNames={enable ? [] : ['disabled']} iconSize={icon.size}>
            {icon.name}
        </Icon>
    ));
    return <a key={key} href={href} title={title} aria-label={title} aria-disabled={enable ? undefined : 'true'}
              onclick={onclick !== undefined ? (event: MouseEvent) => {
                  onclick(event);
                  event.stopPropagation();
                  event.preventDefault();
              } : undefined} style={style({
                  minWidth: px(60),
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  flexShrink: 0,
              })}>
        <div key={`${key}-icon`} datatest={datatest}
             className={enable ? '' : 'disabled'}
             style={style({
                 width: px(50),
                 height: px(40),
                 lineHeight: px(40),
                 display: 'flex',
                 alignItems: 'center',
                 justifyContent: 'center',
                 color: enable ? '#333' : '#bdbdbd',
                 margin: px(5),
                 border: `solid 1px ${enable ? '#bbb' : '#bdbdbd'}`,
                 borderRadius: px(4),
                 boxSizing: 'border-box',
                 cursor: enable ? 'pointer' : 'default',
                 position: badge ? 'relative' : undefined,
             })}
        >
            {...iconsElements}
            {badge}
        </div>

        <div key={`${key}-text`}
             style={style({
                 textAlign: 'center',
                 fontSize: px(textSize),
                 color: enable ? '#333' : '#bdbdbd',
                 maxWidth: wrapLabel ? px(60) : undefined,
                 whiteSpace: wrapLabel ? 'normal' : 'nowrap',
             })}>
            {showName}
        </div>
    </a>;
};
