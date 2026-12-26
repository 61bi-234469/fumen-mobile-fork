import { UserSettingsTab } from '../../states';
import { i18n } from '../../locales/keys';

export type SettingId =
    | 'delete-spawn-mino-on-paint-drag' | 'keep-gray-on-paint-drag' | 'paint-palette-mino-design' | 'flags-hidden'
    | 'board-info' | 'board-pc-rate' | 'board-cover-rate' | 'board-congruent-rate'
    | 'gradient' | 'gray-after-line-clear'
    | 'open-tree-screen-on-tree-data' | 'piece-shortcuts' | 'ghost-visible'
    | 'piece-arr' | 'piece-das' | 'piece-dcd' | 'piece-sdf' | 'piece-softdrop-priority'
    | 'piece-spawn-rotation'
    | 'palette-shortcuts' | 'edit-shortcuts' | 'shortcut-label'
    | 'initial-screen' | 'loop' | 'page-rotation-limit';

type SwitchSetting = {
    type: 'switch';
    datatestBase: string;
    title: () => string;
    description?: () => string;
};

type CustomSetting = {
    type: 'custom';
    title?: () => string;
};

export type SettingDefinition = SwitchSetting | CustomSetting;

export const settingsCatalog: Record<SettingId, SettingDefinition> = {
    'delete-spawn-mino-on-paint-drag': {
        type: 'switch', datatestBase: 'switch-delete-spawn-mino-on-paint-drag',
        title: i18n.UserSettings.DeleteSpawnMinoOnPaintDrag.Title,
    },
    'keep-gray-on-paint-drag': {
        type: 'switch', datatestBase: 'switch-keep-gray-on-paint-drag',
        title: i18n.UserSettings.KeepGrayOnPaintDrag.Title,
        description: i18n.UserSettings.KeepGrayOnPaintDrag.Description,
    },
    'paint-palette-mino-design': {
        type: 'switch', datatestBase: 'switch-paint-palette-mino-design',
        title: i18n.UserSettings.PaintPaletteMinoDesign.Title,
    },
    'flags-hidden': {
        type: 'switch', datatestBase: 'switch-flags-hidden', title: i18n.UserSettings.ShowFlags.Title,
    },
    'board-info': {
        type: 'switch', datatestBase: 'switch-board-info',
        title: i18n.UserSettings.BoardInfo.Title,
        description: i18n.UserSettings.BoardInfo.Description,
    },
    'board-pc-rate': {
        type: 'switch', datatestBase: 'switch-board-pc-rate',
        title: i18n.UserSettings.BoardPcRate.Title,
        description: i18n.UserSettings.BoardPcRate.Description,
    },
    'board-cover-rate': {
        type: 'switch', datatestBase: 'switch-board-cover-rate',
        title: i18n.UserSettings.BoardCoverRate.Title,
        description: i18n.UserSettings.BoardCoverRate.Description,
    },
    'board-congruent-rate': {
        type: 'switch', datatestBase: 'switch-board-congruent-rate',
        title: i18n.UserSettings.BoardCongruentRate.Title,
        description: i18n.UserSettings.BoardCongruentRate.Description,
    },
    gradient: { type: 'custom', title: i18n.UserSettings.Gradient.Title },
    'gray-after-line-clear': {
        type: 'switch', datatestBase: 'switch-gray-after-line-clear', title: i18n.TreeView.GrayAfterLineClear,
    },
    'open-tree-screen-on-tree-data': {
        type: 'switch', datatestBase: 'switch-open-tree-screen-on-tree-data',
        title: i18n.UserSettings.OpenTreeScreenOnTreeData.Title,
    },
    'piece-shortcuts': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.Title },
    'ghost-visible': { type: 'switch', datatestBase: 'switch-ghost-visible', title: i18n.UserSettings.Ghost.Title },
    'piece-arr': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.ArrFrames },
    'piece-das': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.DasFrames },
    'piece-dcd': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.DasCutFrames },
    'piece-sdf': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.Sdf },
    'piece-softdrop-priority': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.SoftDropPriority.Title },
    'piece-spawn-rotation': { type: 'custom', title: i18n.UserSettings.PieceShortcuts.SpawnRotation.Title },
    'palette-shortcuts': { type: 'custom', title: i18n.UserSettings.PaletteShortcuts.Title },
    'edit-shortcuts': { type: 'custom', title: i18n.UserSettings.EditShortcuts.Title },
    'shortcut-label': {
        type: 'switch', datatestBase: 'switch-shortcut-label', title: i18n.UserSettings.ShortcutLabel.Title,
    },
    'initial-screen': { type: 'custom', title: i18n.UserSettings.InitialScreen.Title },
    loop: { type: 'switch', datatestBase: 'switch-loop', title: i18n.UserSettings.Loop.Title },
    'page-rotation-limit': { type: 'custom', title: i18n.UserSettings.PageRotation.Title },
};

// キックテーブルはタブの外（モーダル上部）に常設するのでカタログには置かない。
// List/Tree の表示設定（上部空白省略・サイドパネル）は各画面の専用UIだけで切り替える。
export const tabLayout: Record<UserSettingsTab, SettingId[]> = {
    edit: [
        'delete-spawn-mino-on-paint-drag', 'keep-gray-on-paint-drag', 'paint-palette-mino-design', 'flags-hidden',
        'gray-after-line-clear', 'board-info', 'board-pc-rate', 'board-cover-rate',
        'board-congruent-rate', 'gradient',
    ],
    input: [
        'ghost-visible', 'piece-arr', 'piece-das', 'piece-dcd', 'piece-sdf',
        'piece-softdrop-priority', 'piece-spawn-rotation',
    ],
    keys: ['palette-shortcuts', 'edit-shortcuts', 'piece-shortcuts', 'shortcut-label'],
    // 実際の描画順に合わせる。open-tree-screen-on-tree-data は初期画面の従属項目として直下に置く。
    general: [
        'loop', 'initial-screen', 'open-tree-screen-on-tree-data', 'page-rotation-limit',
    ],
};

export const resolveDatatest = (id: SettingId, tab: UserSettingsTab): string | undefined => {
    const setting = settingsCatalog[id];
    if (setting.type !== 'switch') return undefined;
    const appearances = (Object.keys(tabLayout) as UserSettingsTab[]).filter(key => tabLayout[key].includes(id));
    return appearances.length === 1 ? setting.datatestBase : `${setting.datatestBase}-${tab}`;
};
