import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import {
    EditShortcuts, InitialScreenSetting, PAGE_ROTATION_LIMIT_MAX, PAGE_ROTATION_LIMIT_MIN, PaletteShortcuts,
    PieceShortcuts, resources, RotationSystem, UserSettingsTab,
} from '../../states';
import { i18n } from '../../locales/keys';
import { div } from '@hyperapp/html';
import { gradientPieces } from '../../actions/user_settings';
import { GradientPattern, parsePieceName } from '../../lib/enums';
import { displayShortcut, isModifierKey, normalizeShortcutFromEvent } from '../../lib/shortcuts';
import { SDF_MAX, SDF_MIN } from '../../lib/piece_das';
import type { SpawnRotationMode } from '../../lib/spawn_rotation';
import {
    BOARD_RATE_CONDITION_CHOICES, BoardRateConditionChoice, BoardRateConditionChoices,
} from '../../lib/board_rate/conditions';
import { BOARD_COVER_RATE_SOURCES, BoardCoverRateSource } from '../../lib/board_rate/cover_source';
import type { BoardRateKind } from '../../lib/board_rate/types';
import { tabLayout } from './user_settings_catalog';
import { boardRateConditionName } from '../../views/editor/board_info_badge';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

declare const M: any;

interface UserSettingsModalProps {
    ghostVisible: boolean;
    deleteSpawnMinoOnPaintDrag: boolean;
    paintPaletteMinoDesign: boolean;
    keepGrayOnPaintDrag: boolean;
    flagsHidden: boolean;
    boardInfoVisible: boolean;
    boardPcRateVisible: boolean;
    boardCoverRateVisible: boolean;
    boardCoverRateSource: BoardCoverRateSource;
    boardRateConditions: BoardRateConditionChoices;
    initialScreen: InitialScreenSetting;
    openTreeScreenOnTreeData: boolean;
    loop: boolean;
    shortcutLabelVisible: boolean;
    gradient: string;
    paletteShortcuts: PaletteShortcuts;
    editShortcuts: EditShortcuts;
    pieceShortcuts: PieceShortcuts;
    pieceShortcutDasFrames: number;
    pieceShortcutArrFrames: number;
    pieceShortcutDasCutFrames: number;
    pieceShortcutSdf: number;
    pieceShortcutSoftDropPriority: boolean;
    pieceSpawnRotation: SpawnRotationMode;
    rotationSystem: RotationSystem;
    pageRotationLimit: number;
    grayAfterLineClear: boolean;
    currentTab: UserSettingsTab;
    actions: {
        closeUserSettingsModal: () => void;
        dismissUserSettingsModal: () => void;
        commitUserSettings: () => void;
        copyUserSettingsToTemporary: () => void;
        keepGhostVisible: (data: { visible: boolean }) => void;
        keepDeleteSpawnMinoOnPaintDrag: (data: { enable: boolean }) => void;
        keepPaintPaletteMinoDesign: (data: { enable: boolean }) => void;
        keepKeepGrayOnPaintDrag: (data: { enable: boolean }) => void;
        keepFlagsHidden: (data: { hidden: boolean }) => void;
        keepBoardInfoVisible: (data: { visible: boolean }) => void;
        keepBoardPcRateVisible: (data: { visible: boolean }) => void;
        keepBoardCoverRateVisible: (data: { visible: boolean }) => void;
        keepBoardCoverRateSource: (data: { source: BoardCoverRateSource }) => void;
        toggleBoardRateCondition: (data: { kind: BoardRateKind, condition: BoardRateConditionChoice }) => void;
        keepInitialScreen: (data: { initialScreen: InitialScreenSetting }) => void;
        keepOpenTreeScreenOnTreeData: (data: { enable: boolean }) => void;
        keepLoop: (data: { enable: boolean }) => void;
        keepShortcutLabelVisible: (data: { visible: boolean }) => void;
        keepGradient: (data: { gradient: string }) => void;
        keepPaletteShortcut: (data: { palette: keyof PaletteShortcuts, code: string }) => void;
        keepEditShortcut: (data: { shortcut: keyof EditShortcuts, code: string }) => void;
        keepPieceShortcut: (data: { shortcut: keyof PieceShortcuts, code: string }) => void;
        keepPieceShortcutDas: (data: { dasFrames: number }) => void;
        keepPieceShortcutArr: (data: { arrFrames: number }) => void;
        keepPieceShortcutDasCut: (data: { dasCutFrames: number }) => void;
        keepPieceShortcutSdf: (data: { sdf: number }) => void;
        keepPieceShortcutSoftDropPriority: (data: { enable: boolean }) => void;
        keepPieceSpawnRotation: (data: { mode: SpawnRotationMode }) => void;
        keepRotationSystem: (data: { rotationSystem: RotationSystem }) => void;
        keepPageRotationLimit: (data: { limit: number }) => void;
        keepGrayAfterLineClear: (data: { enable: boolean }) => void;
        setUserSettingsTab: (data: { tab: UserSettingsTab }) => void;
    };
}

const paletteKeys: (keyof PaletteShortcuts)[] = ['I', 'L', 'O', 'Z', 'T', 'J', 'S', 'Empty', 'Gray', 'Comp'];
const editShortcutKeys: (keyof EditShortcuts)[] = [
    'InsertPage', 'PrevPage', 'NextPage', 'Menu', 'ListView', 'TreeView', 'EditHome',
    'Undo', 'Redo', 'Add', 'Insert', 'Copy', 'Cut', 'MinoBlockToggle', 'InputShareUrl',
];

const editShortcutLabels: Record<keyof EditShortcuts, () => string> = {
    InsertPage: i18n.UserSettings.EditShortcuts.InsertPage,
    PrevPage: i18n.UserSettings.EditShortcuts.PrevPage,
    NextPage: i18n.UserSettings.EditShortcuts.NextPage,
    Menu: i18n.UserSettings.EditShortcuts.Menu,
    ListView: i18n.UserSettings.EditShortcuts.ListView,
    TreeView: i18n.UserSettings.EditShortcuts.TreeView,
    EditHome: i18n.UserSettings.EditShortcuts.EditHome,
    Undo: i18n.UserSettings.EditShortcuts.Undo,
    Redo: i18n.UserSettings.EditShortcuts.Redo,
    Add: i18n.UserSettings.EditShortcuts.Add,
    Insert: i18n.UserSettings.EditShortcuts.Insert,
    Copy: i18n.UserSettings.EditShortcuts.Copy,
    Cut: i18n.UserSettings.EditShortcuts.Cut,
    MinoBlockToggle: i18n.UserSettings.EditShortcuts.MinoBlockToggle,
    InputShareUrl: i18n.UserSettings.EditShortcuts.InputShareUrl,
};

const pieceShortcutKeys: (keyof PieceShortcuts)[] = [
    'MoveLeft', 'MoveRight', 'SoftDrop', 'HardDrop', 'RotateLeft', 'RotateRight', 'Rotate180', 'Hold', 'Reset',
];

const pieceShortcutLabels: Record<keyof PieceShortcuts, () => string> = {
    MoveLeft: i18n.UserSettings.PieceShortcuts.MoveLeft,
    MoveRight: i18n.UserSettings.PieceShortcuts.MoveRight,
    SoftDrop: i18n.UserSettings.PieceShortcuts.SoftDrop,
    HardDrop: i18n.UserSettings.PieceShortcuts.HardDrop,
    RotateLeft: i18n.UserSettings.PieceShortcuts.RotateLeft,
    RotateRight: i18n.UserSettings.PieceShortcuts.RotateRight,
    Rotate180: i18n.UserSettings.PieceShortcuts.Rotate180,
    Reset: i18n.UserSettings.PieceShortcuts.Reset,
    Hold: i18n.UserSettings.PieceShortcuts.Hold,
};

const initialScreenValues: InitialScreenSetting[] = ['reader', 'editor', 'list', 'tree'];

const initialScreenLabels: Record<InitialScreenSetting, () => string> = {
    reader: i18n.UserSettings.InitialScreen.Reader,
    editor: i18n.UserSettings.InitialScreen.Editor,
    list: i18n.UserSettings.InitialScreen.List,
    tree: i18n.UserSettings.InitialScreen.Tree,
};

const rotationSystemValues: RotationSystem[] = ['classic', 'srs', 'srsPlus'];

const rotationSystemLabels: Record<RotationSystem, () => string> = {
    classic: i18n.UserSettings.RotationSystem.Classic,
    srs: i18n.UserSettings.RotationSystem.Srs,
    srsPlus: i18n.UserSettings.RotationSystem.SrsPlus,
};

// 選択中のキックテーブルが何に波及するか（配色・回転・INPUTの採点・AI）の1行説明
const rotationSystemEffects: Record<RotationSystem, () => string> = {
    classic: i18n.UserSettings.RotationSystem.Effects.Classic,
    srs: i18n.UserSettings.RotationSystem.Effects.Srs,
    srsPlus: i18n.UserSettings.RotationSystem.Effects.SrsPlus,
};

const tabKeys: UserSettingsTab[] = Object.keys(tabLayout) as UserSettingsTab[];

const tabLabels: Record<UserSettingsTab, () => string> = {
    edit: i18n.UserSettings.Tabs.Edit,
    input: i18n.UserSettings.Tabs.Input,
    keys: i18n.UserSettings.Tabs.Keys,
    general: i18n.UserSettings.Tabs.General,
};

export const UserSettingsModal: Component<UserSettingsModalProps> = (
    {
        ghostVisible,
        deleteSpawnMinoOnPaintDrag,
        paintPaletteMinoDesign,
        keepGrayOnPaintDrag,
        flagsHidden,
        boardInfoVisible,
        boardPcRateVisible,
        boardCoverRateVisible,
        boardCoverRateSource,
        boardRateConditions,
        initialScreen,
        openTreeScreenOnTreeData,
        loop,
        shortcutLabelVisible,
        gradient,
        paletteShortcuts,
        editShortcuts,
        pieceShortcuts,
        pieceShortcutDasFrames,
        pieceShortcutArrFrames,
        pieceShortcutDasCutFrames,
        pieceShortcutSdf,
        pieceShortcutSoftDropPriority,
        pieceSpawnRotation,
        rotationSystem,
        pageRotationLimit,
        grayAfterLineClear,
        currentTab,
        actions,
    },
) => {
    let isClosing = false;

    const oncreate = (element: HTMLDivElement) => {
        isClosing = false;
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                if (!isClosing) {
                    isClosing = true;
                    actions.closeUserSettingsModal();
                }
            },
        });

        // 枠外のタップと Esc は close() を直接呼ぶ。未保存の変更を黙って捨てないよう、閉じるかどうかを状態で決める。
        // 状態で閉じたときは ondestroy が参照を外してから呼ぶので、そのまま閉じる
        const close = instance.close.bind(instance);
        instance.close = () => {
            if (resources.modals.userSettings === instance) {
                actions.dismissUserSettingsModal();
                return instance;
            }
            return close();
        };

        actions.copyUserSettingsToTemporary();
        instance.open();

        resources.modals.userSettings = instance;
    };

    const ondestroy = () => {
        const modal = resources.modals.userSettings;
        resources.modals.userSettings = undefined;
        if (modal !== undefined) {
            isClosing = true;
            modal.close();
        }
    };

    const save = () => {
        isClosing = true;
        actions.commitUserSettings();
        actions.closeUserSettingsModal();
    };

    const cancel = () => {
        isClosing = true;
        actions.closeUserSettingsModal();
    };

    // switch要素の共通レンダラ(temporaryの値とcheckboxを同期する)
    // 名前を左、スイッチを右に置く。行全体を1つのlabelにして、どこを押しても切り替わるようにする
    // （名前とスイッチが離れていても対応が分かるよう、行のホバー表示と区切り線は index.html の CSS）
    const renderSwitch = ({
        key, datatest, title, description, checked, onChange, disabled = false, details,
    }: {
        key: string;
        datatest: string;
        title: string;
        description?: string;
        checked: boolean;
        onChange: (checked: boolean) => void;
        disabled?: boolean;
        // スイッチの下に置く、そのスイッチの詳しい設定
        details?: any;
    }) => {
        const onupdate = (e: HTMLInputElement) => {
            if (e.checked !== checked) {
                e.checked = checked;
            }
        };
        const onchange = (e: Event) => {
            if (!e || !e.target) {
                return;
            }
            const target = e.target as HTMLInputElement;
            onChange(target.checked);
        };
        const inputId = `user-settings-${datatest}`;
        return (
            <div key={key} class={`switch settings-switch-row${disabled ? ' is-disabled' : ''}`}>
                <label key={`${key}-row`} for={inputId} style={style({
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: px(12),
                    padding: '8px 8px',
                    cursor: disabled ? 'default' : 'pointer',
                })}>
                    <span key={`${key}-text`} style={style({ flex: '1 1 auto', minWidth: 0 })}>
                        <span key={`${key}-title`} style={style({
                            display: 'block',
                            color: '#333',
                            fontSize: px(15),
                            lineHeight: 1.4,
                        })}>
                            {title}
                        </span>
                        {description !== undefined && <span key={`${key}-description`} style={style({
                            display: 'block', color: '#666', fontSize: px(12), marginTop: px(2),
                        })}>
                            {description}
                        </span>}
                    </span>

                    <span key={`${key}-control`} style={style({ flexShrink: 0, whiteSpace: 'nowrap' })}>
                        <input type="checkbox" id={inputId} dataTest={datatest} checked={checked}
                               disabled={disabled} onupdate={onupdate} onchange={onchange}/>
                        <span class="lever"/>
                    </span>
                </label>
                {details}
            </div>
        );
    };

    // ショートカット割当グリッドの共通レンダラ（パレット/編集/PIECEで共有）
    // 未割り当ての欄はプレースホルダ、割り当て済みの欄は右に×ボタンを出す（Backspace/Deleteでも消せる）
    // unavailable が値を返す行は、今のキックテーブルでは使えない操作。入力を止めて×の代わりにバッジを出す
    // （割当は保持し、使えるテーブルに戻せばそのまま効く）
    const renderShortcutGrid = <K extends string>({
        keys, getCode, renderLabel, labelMinWidth, onKeyDown, onClear, inputDatatest, unavailable,
    }: {
        keys: K[];
        getCode: (key: K) => string;
        renderLabel: (key: K) => string;
        labelMinWidth: number;
        onKeyDown: (key: K, e: KeyboardEvent) => void;
        onClear: (key: K) => void;
        inputDatatest: (key: K) => string;
        unavailable?: (key: K) => { badge: string, datatest: string } | undefined;
    }) => (
        <div style={style({
            display: 'grid',
            gridTemplateColumns: 'auto 1fr 28px',
            gap: px(8),
            alignItems: 'center',
        })}>
            {keys.map((key) => {
                const code = getCode(key);
                const inputName = inputDatatest(key);
                const blocked = unavailable === undefined ? undefined : unavailable(key);
                return [
                    <div key={`${inputName}-label`} style={style({
                        fontWeight: 'bold', minWidth: px(labelMinWidth), color: blocked ? '#9e9e9e' : undefined,
                    })}>
                        {renderLabel(key)}
                    </div>,
                    <input
                        key={`${inputName}-input`}
                        type="text"
                        datatest={inputName}
                        readonly
                        disabled={blocked !== undefined}
                        value={code ? displayShortcut(code) : ''}
                        placeholder={i18n.UserSettings.ShortcutInput.Placeholder()}
                        onkeydown={(e: KeyboardEvent) => onKeyDown(key, e)}
                        style={style({
                            cursor: blocked ? 'default' : 'pointer',
                            textAlign: 'center',
                            color: blocked ? '#9e9e9e' : '#333',
                            marginBottom: px(0),
                            height: px(32),
                        })}
                    />,
                    blocked
                        ? <span key={`${inputName}-clear`} datatest={blocked.datatest} style={unavailableBadgeStyle}>
                            {blocked.badge}
                        </span>
                        : code
                        ? <button
                            key={`${inputName}-clear`}
                            type="button"
                            datatest={`btn-clear-${inputName.replace(/^input-/, '')}`}
                            aria-label={i18n.UserSettings.ShortcutInput.Clear()}
                            onclick={() => onClear(key)}
                            style={style({
                                background: 'transparent',
                                border: '0',
                                color: '#888',
                                cursor: 'pointer',
                                fontSize: px(20),
                                height: px(28),
                                lineHeight: px(28),
                                padding: '0',
                                width: px(28),
                            })}>
                            ×
                        </button>
                        : <span key={`${inputName}-clear`}/>,
                ];
            })}
        </div>
    );

    const noteStyle = style({ color: '#888', fontSize: px(12) });

    // 「このキックテーブルでは使えない」印。×ボタンの列に収まる小さなチップ
    const unavailableBadgeStyle = style({
        backgroundColor: '#eceff1',
        borderRadius: px(10),
        color: '#607d8b',
        fontSize: px(11),
        fontWeight: 'bold',
        lineHeight: px(20),
        padding: '0 6px',
        textAlign: 'center',
        whiteSpace: 'nowrap',
    });

    // 名前・数値入力・単位（・値が0のときだけ出す補足）を1行に並べる（ARR/DAS/DCD/最大ページ数で共有）
    const renderNumberField = ({
        labelDatatest, title, inputDatatest, value, min, max, step, onchange, width,
        unitDatatest, unit, note, noteDatatest, labelMinWidth,
    }: {
        labelDatatest?: string;
        title: string;
        inputDatatest?: string;
        value: number;
        min: number;
        max: number;
        step: number;
        onchange: (e: Event) => void;
        width: number;
        unitDatatest?: string;
        unit: string;
        note?: string;
        noteDatatest?: string;
        labelMinWidth?: number;
    }) => (
        <div style={style({
            alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(12),
        })}>
            <div datatest={labelDatatest} style={style({
                fontWeight: 'bold', minWidth: labelMinWidth === undefined ? undefined : px(labelMinWidth),
            })}>
                {title}
            </div>
            <input
                type="number"
                datatest={inputDatatest}
                value={value}
                min={min}
                max={max}
                step={step}
                onchange={onchange}
                style={style({
                    width: px(width),
                    height: px(32),
                    marginBottom: px(0),
                    textAlign: 'center',
                })}
            />
            <span datatest={unitDatatest}>{unit}</span>
            {note !== undefined && <span datatest={noteDatatest} style={noteStyle}>{note}</span>}
        </div>
    );

    const handlingLabelMinWidth = 48;

    // 2択のセグメント。選択中だけ強調色で塗る
    const renderSegment = ({ datatest, label, selected, first, onSelect }: {
        datatest: string;
        label: string;
        selected: boolean;
        first: boolean;
        onSelect: () => void;
    }) => (
        <button type="button" key={datatest} datatest={datatest} role="radio"
                aria-checked={selected ? 'true' : 'false'} onclick={onSelect}
                style={style({
                    background: selected ? EDITOR_ACTIVE_COLOR : '#fff',
                    border: '0',
                    borderLeft: first ? '0' : 'solid 1px #bbb',
                    color: selected ? '#fff' : '#333',
                    cursor: 'pointer',
                    fontSize: px(13),
                    fontWeight: selected ? 'bold' : 'normal',
                    padding: '7px 14px',
                })}>
            {label}
        </button>
    );

    // 成功率を出す条件。複数選べる。選んだものだけ強調色で塗る
    const renderBoardRateConditions = (kind: BoardRateKind) => {
        const { Title, Solve, None, Empty } = i18n.UserSettings.BoardRateConditions;
        const labelOf = (choice: BoardRateConditionChoice): string => {
            switch (choice) {
            case 'solve': return Solve();
            case 'none': return None();
            default: return boardRateConditionName(choice);
            }
        };
        const selected = boardRateConditions[kind];
        return (
            <div key={`board-rate-conditions-${kind}`} datatest={`group-board-rate-conditions-${kind}`} role="group"
                 aria-label={Title()} style={style({ padding: '0 8px 10px' })}>
                <div key="title" style={style({ color: '#333', fontSize: px(13) })}>{Title()}</div>
                <div key="choices" style={style({
                    display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(6),
                })}>
                    {BOARD_RATE_CONDITION_CHOICES.map((choice) => {
                        const active = selected.indexOf(choice) !== -1;
                        return <button type="button" key={choice}
                                       datatest={`btn-board-rate-condition-${kind}-${choice}`}
                                       aria-pressed={active ? 'true' : 'false'}
                                       onclick={() => actions.toggleBoardRateCondition({ kind, condition: choice })}
                                       style={style({
                                           background: active ? EDITOR_ACTIVE_COLOR : '#fff',
                                           border: `solid 1px ${active ? EDITOR_ACTIVE_COLOR : '#bbb'}`,
                                           borderRadius: px(4),
                                           color: active ? '#fff' : '#333',
                                           cursor: 'pointer',
                                           fontSize: px(13),
                                           fontWeight: active ? 'bold' : 'normal',
                                           padding: '7px 10px',
                                       })}>
                            {labelOf(choice)}
                        </button>;
                    })}
                </div>
                {selected.length === 0 && <div key="empty" datatest={`note-board-rate-conditions-${kind}`}
                                               style={style({ color: '#666', fontSize: px(12), marginTop: px(6) })}>
                    {Empty()}
                </div>}
            </div>
        );
    };

    // COVER成功率の対象。選択肢の名前はSOLVEのSourceと揃える
    const renderBoardCoverRateSource = () => {
        const { Colored, Congruent } = i18n.CoverFinder.Target;
        const title = i18n.UserSettings.BoardCoverRateSource.Title();
        return (
            <div key="board-cover-rate-source" style={style({ padding: '0 8px 10px' })}>
                <div key="title" style={style({ color: '#333', fontSize: px(13) })}>{title}</div>
                <div key="choices" datatest="group-board-cover-rate-source" role="radiogroup" aria-label={title}
                     style={style({
                         border: 'solid 1px #bbb',
                         borderRadius: px(4),
                         display: 'inline-flex',
                         marginTop: px(6),
                         overflow: 'hidden',
                     })}>
                    {BOARD_COVER_RATE_SOURCES.map((source, index) => renderSegment({
                        datatest: `segment-board-cover-rate-source-${source}`,
                        label: source === 'congruent' ? Congruent() : Colored(),
                        selected: source === boardCoverRateSource,
                        first: index === 0,
                        onSelect: () => actions.keepBoardCoverRateSource({ source }),
                    }))}
                </div>
            </div>
        );
    };

    const onchangeGradient = (index: number, value: string) => {
        const replaced = gradient.substring(0, index) + value + gradient.substring(index + 1, gradient.length);
        actions.keepGradient({ gradient: replaced });
    };

    const onchangeRotationSystem = (value: RotationSystem) => {
        actions.keepRotationSystem({ rotationSystem: value });
    };

    const onkeydownShortcut = (palette: keyof PaletteShortcuts, e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();

        // 修飾キーは無視
        if (isModifierKey(e.code)) {
            return;
        }

        // 修飾キー押下中は無視
        if (e.ctrlKey || e.altKey || e.metaKey) {
            return;
        }

        // Backspace/Delete でクリア
        if (e.code === 'Backspace' || e.code === 'Delete') {
            actions.keepPaletteShortcut({ palette, code: '' });
            return;
        }

        actions.keepPaletteShortcut({ palette, code: e.code });
    };

    const onkeydownEditShortcut = (shortcut: keyof EditShortcuts, e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();

        // 修飾キー単体は無視
        if (isModifierKey(e.code)) {
            return;
        }

        // Backspace/Delete でクリア（修飾キーなしの場合のみ）
        if ((e.code === 'Backspace' || e.code === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
            actions.keepEditShortcut({ shortcut, code: '' });
            return;
        }

        // Mod+... 形式で保存（Ctrl/Cmd を共通の Mod として正規化）
        const normalizedCode = normalizeShortcutFromEvent(e);
        actions.keepEditShortcut({ shortcut, code: normalizedCode });
    };

    const onkeydownPieceShortcut = (shortcut: keyof PieceShortcuts, e: KeyboardEvent) => {
        e.preventDefault();
        e.stopPropagation();

        // 修飾キー単体は無視
        if (isModifierKey(e.code)) {
            return;
        }

        // 修飾キー押下中は無効（PIECEは修飾キーなしのみ）
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
            return;
        }

        // Backspace/Delete でクリア
        if (e.code === 'Backspace' || e.code === 'Delete') {
            actions.keepPieceShortcut({ shortcut, code: '' });
            return;
        }

        actions.keepPieceShortcut({ shortcut, code: e.code });
    };

    const onchangeDas = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = parseFloat(target.value);
        if (!isNaN(value) && value >= 1 && value <= 60) {
            actions.keepPieceShortcutDas({ dasFrames: value });
        }
    };

    const onchangeArr = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = parseFloat(target.value);
        if (!isNaN(value) && value >= 0 && value <= 60) {
            actions.keepPieceShortcutArr({ arrFrames: value });
        }
    };

    const onchangeDasCut = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = parseFloat(target.value);
        if (!isNaN(value) && value >= 0 && value <= 60) {
            actions.keepPieceShortcutDasCut({ dasCutFrames: value });
        }
    };

    const onchangeSdf = (e: Event) => {
        const value = (e.target as HTMLSelectElement).value;
        actions.keepPieceShortcutSdf({ sdf: value === 'Infinity' ? Infinity : parseInt(value, 10) });
    };

    const onchangePageRotationLimit = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const value = parseInt(target.value, 10);
        if (!isNaN(value)) {
            actions.keepPageRotationLimit({ limit: value });
        }
    };

    const tabHeaderStyle = style({
        display: 'flex',
        flexDirection: 'row',
        marginTop: px(12),
        borderBottom: 'solid 1px #ddd',
        overflowX: 'auto',
    });

    const tabItemStyle = (active: boolean) => style({
        flexGrow: 1,
        padding: '8px 4px',
        textAlign: 'center',
        fontSize: px(13),
        whiteSpace: 'nowrap',
        color: active ? EDITOR_ACTIVE_COLOR : '#666',
        fontWeight: active ? 'bold' : 'normal',
        borderBottom: active ? `solid 2px ${EDITOR_ACTIVE_COLOR}` : 'solid 2px transparent',
        cursor: 'pointer',
    });

    const panelStyle = (tab: UserSettingsTab) => style({
        display: currentTab === tab ? 'block' : 'none',
    });

    return (
        <div key="user-settings-modal-top">
            <div key="mdl-user-settings" datatest="mdl-user-settings"
                 className="modal modal-fixed-footer settings-modal" oncreate={oncreate} ondestroy={ondestroy}>

                <div key="modal-content" className="modal-content">
                    <div key="user-settings-title" style={style({
                        fontSize: px(20),
                        fontWeight: '500',
                        lineHeight: px(28),
                        color: '#333',
                    })}>
                        {i18n.UserSettings.Title()}
                    </div>

                    {/* キックテーブルは配色・回転・INPUTの採点・AIに波及する横断設定なので、タブの外に常設する */}
                    <div key="user-settings-rotation-system" datatest="group-rotation-system"
                         style={style({ marginTop: px(12) })}>
                        <div style={style({
                            alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(10),
                        })}>
                            <div style={style({ fontWeight: 'bold' })}>
                                {i18n.UserSettings.RotationSystem.Title()}
                            </div>
                            <div role="radiogroup" aria-label={i18n.UserSettings.RotationSystem.Title()}
                                 style={style({
                                     border: 'solid 1px #bbb',
                                     borderRadius: px(4),
                                     display: 'inline-flex',
                                     overflow: 'hidden',
                                 })}>
                                {rotationSystemValues.map((value, index) => renderSegment({
                                    datatest: `segment-rotation-system-${value}`,
                                    label: rotationSystemLabels[value](),
                                    selected: value === rotationSystem,
                                    first: index === 0,
                                    onSelect: () => onchangeRotationSystem(value),
                                }))}
                            </div>
                        </div>
                        <div datatest="txt-rotation-system-effects" data-value={rotationSystem}
                             style={style({ color: '#666', fontSize: px(12), marginTop: px(6) })}>
                            {rotationSystemEffects[rotationSystem]()}
                        </div>
                    </div>

                    <div key="user-settings-tabs" style={tabHeaderStyle}>
                        {tabKeys.map(tab => (
                            <a href="#" key={`tab-user-settings-${tab}`} datatest={`tab-user-settings-${tab}`}
                               style={tabItemStyle(currentTab === tab)}
                               onclick={(event: MouseEvent) => {
                                   actions.setUserSettingsTab({ tab });
                                   event.stopPropagation();
                                   event.preventDefault();
                               }}>
                                {tabLabels[tab]()}
                            </a>
                        ))}
                    </div>

                    <div style={style({ color: '#333', marginTop: px(15), minHeight: px(300) })}>
                        <div key="panel-user-settings-edit" datatest="panel-user-settings-edit"
                             style={panelStyle('edit')}>
                            {renderSwitch({
                                key: 'switch-row-delete-spawn-mino-on-paint-drag',
                                datatest: 'switch-delete-spawn-mino-on-paint-drag',
                                title: i18n.UserSettings.DeleteSpawnMinoOnPaintDrag.Title(),
                                checked: deleteSpawnMinoOnPaintDrag,
                                onChange: checked => actions.keepDeleteSpawnMinoOnPaintDrag({ enable: checked }),
                            })}

                            {renderSwitch({
                                key: 'switch-row-keep-gray-on-paint-drag',
                                datatest: 'switch-keep-gray-on-paint-drag',
                                title: i18n.UserSettings.KeepGrayOnPaintDrag.Title(),
                                description: i18n.UserSettings.KeepGrayOnPaintDrag.Description(),
                                checked: keepGrayOnPaintDrag,
                                onChange: checked => actions.keepKeepGrayOnPaintDrag({ enable: checked }),
                            })}

                            {renderSwitch({
                                key: 'switch-row-paint-palette-mino-design',
                                datatest: 'switch-paint-palette-mino-design',
                                title: i18n.UserSettings.PaintPaletteMinoDesign.Title(),
                                checked: paintPaletteMinoDesign,
                                onChange: checked => actions.keepPaintPaletteMinoDesign({ enable: checked }),
                            })}

                            {renderSwitch({
                                key: 'switch-row-flags-hidden',
                                datatest: 'switch-flags-hidden',
                                title: i18n.UserSettings.ShowFlags.Title(),
                                checked: !flagsHidden,
                                onChange: checked => actions.keepFlagsHidden({ hidden: !checked }),
                            })}

                            {renderSwitch({
                                key: 'switch-row-gray-after-line-clear',
                                datatest: 'switch-gray-after-line-clear',
                                title: i18n.TreeView.GrayAfterLineClear(),
                                checked: grayAfterLineClear,
                                onChange: checked => actions.keepGrayAfterLineClear({ enable: checked }),
                            })}

                            <details key="details-user-settings-board-overlays"
                                     datatest="details-user-settings-board-overlays">
                                <summary datatest="summary-user-settings-board-overlays"
                                         style={style({ cursor: 'pointer', marginTop: px(10) })}>
                                    {i18n.UserSettings.BoardOverlays.Title()}
                                </summary>

                                <div style={style({ marginTop: px(8) })}>
                                    {renderSwitch({
                                        key: 'switch-row-board-info',
                                        datatest: 'switch-board-info',
                                        title: i18n.UserSettings.BoardInfo.Title(),
                                        description: i18n.UserSettings.BoardInfo.Description(),
                                        checked: boardInfoVisible,
                                        onChange: checked => actions.keepBoardInfoVisible({ visible: checked }),
                                    })}

                                    {renderSwitch({
                                        key: 'switch-row-board-pc-rate',
                                        datatest: 'switch-board-pc-rate',
                                        title: i18n.UserSettings.BoardPcRate.Title(),
                                        description: i18n.UserSettings.BoardPcRate.Description(),
                                        checked: boardPcRateVisible,
                                        onChange: checked => actions.keepBoardPcRateVisible({ visible: checked }),
                                        details: boardPcRateVisible ? renderBoardRateConditions('pc') : undefined,
                                    })}

                                    {renderSwitch({
                                        key: 'switch-row-board-cover-rate',
                                        datatest: 'switch-board-cover-rate',
                                        title: i18n.UserSettings.BoardCoverRate.Title(),
                                        description: i18n.UserSettings.BoardCoverRate.Description(),
                                        checked: boardCoverRateVisible,
                                        onChange: checked => actions.keepBoardCoverRateVisible({ visible: checked }),
                                        details: boardCoverRateVisible
                                            ? [renderBoardCoverRateSource(), renderBoardRateConditions('cover')]
                                            : undefined,
                                    })}
                                </div>
                            </details>

                            <details key="details-user-settings-gradient" datatest="details-user-settings-gradient">
                                <summary datatest="summary-user-settings-gradient"
                                         style={style({ cursor: 'pointer', marginTop: px(10) })}>
                                    {i18n.UserSettings.Gradient.Title()}
                                </summary>

                                <div datatest="gradient-piece-options" style={style({ marginTop: px(8) })}>
                                    {gradientPieces.map((piece, index) => {
                                        const name = `group${piece}`;
                                        const selected = gradient[index] || '0';
                                        const params = [
                                            { label: '■', value: `${GradientPattern.None}` },
                                            { label: '◢', value: `${GradientPattern.Triangle}` },
                                            { label: '/', value: `${GradientPattern.Line}` },
                                            { label: '●', value: `${GradientPattern.Circle}` },
                                        ];
                                        const labels = params.map(({ label, value }) => {
                                            return <label>
                                                <input name={name} type="radio" checked={value === selected}
                                                       onchange={() => onchangeGradient(index, value)}/>
                                                <span style={style({ marginRight: px(20) })}>{label}</span>
                                            </label>;
                                        });

                                        return div([
                                            <div>{parsePieceName(piece)}</div>,
                                            ...labels,
                                        ]);
                                    })}
                                </div>
                            </details>
                        </div>

                        <div key="panel-user-settings-keys" datatest="panel-user-settings-keys"
                             style={panelStyle('keys')}>
                            {renderSwitch({
                                key: 'switch-row-shortcut-label',
                                datatest: 'switch-shortcut-label',
                                title: i18n.UserSettings.ShortcutLabel.Title(),
                                checked: shortcutLabelVisible,
                                onChange: checked => actions.keepShortcutLabelVisible({ visible: checked }),
                            })}

                            <details key="details-user-settings-piece-controls"
                                     datatest="details-user-settings-piece-controls">
                                <summary style={style({ cursor: 'pointer', marginTop: px(10) })}>
                                    {i18n.UserSettings.PieceControls.Title()}
                                </summary>
                                <div style={style({ marginTop: px(8) })}>
                                    {renderShortcutGrid({
                                        keys: pieceShortcutKeys,
                                        getCode: shortcut => pieceShortcuts[shortcut],
                                        renderLabel: shortcut => pieceShortcutLabels[shortcut](),
                                        labelMinWidth: 80,
                                        onKeyDown: onkeydownPieceShortcut,
                                        onClear: shortcut => actions.keepPieceShortcut({ shortcut, code: '' }),
                                        inputDatatest: shortcut => `input-piece-shortcut-${shortcut}`,
                                        // 180°回転はSRS+だけ。ヘッダーの選択（保存前の値）に追従する
                                        unavailable: shortcut => shortcut === 'Rotate180' && rotationSystem !== 'srsPlus'
                                            ? {
                                                badge: i18n.UserSettings.RotationSystem.SrsPlusOnly(),
                                                datatest: 'badge-piece-shortcut-rotate180',
                                            }
                                            : undefined,
                                    })}
                                </div>
                            </details>

                            <details key="details-user-settings-palette-shortcuts"
                                     datatest="details-user-settings-palette-shortcuts">
                                <summary style={style({ cursor: 'pointer', marginTop: px(10) })}>
                                    {i18n.UserSettings.PaletteShortcuts.Title()}
                                </summary>
                                <div style={style({ marginTop: px(8) })}>
                                    {renderShortcutGrid({
                                        keys: paletteKeys,
                                        getCode: palette => paletteShortcuts[palette],
                                        renderLabel: palette => palette,
                                        labelMinWidth: 50,
                                        onKeyDown: onkeydownShortcut,
                                        onClear: palette => actions.keepPaletteShortcut({ palette, code: '' }),
                                        inputDatatest: palette => `input-palette-shortcut-${palette}`,
                                    })}
                                </div>
                            </details>

                            <details key="details-user-settings-edit-shortcuts"
                                     datatest="details-user-settings-edit-shortcuts">
                                <summary style={style({ cursor: 'pointer', marginTop: px(10) })}>
                                    {i18n.UserSettings.EditShortcuts.Title()}
                                </summary>
                                <div style={style({ marginTop: px(8) })}>
                                    {renderShortcutGrid({
                                        keys: editShortcutKeys,
                                        getCode: shortcut => editShortcuts[shortcut],
                                        renderLabel: shortcut => editShortcutLabels[shortcut](),
                                        labelMinWidth: 80,
                                        onKeyDown: onkeydownEditShortcut,
                                        onClear: shortcut => actions.keepEditShortcut({ shortcut, code: '' }),
                                        inputDatatest: shortcut => `input-edit-shortcut-${shortcut}`,
                                    })}
                                </div>
                            </details>
                        </div>

                        <div key="panel-user-settings-input" datatest="panel-user-settings-input"
                             style={panelStyle('input')}>
                            <div>
                                {renderSwitch({
                                    key: 'switch-row-ghost-visible',
                                    datatest: 'switch-ghost-visible',
                                    title: i18n.UserSettings.Ghost.Title(),
                                    checked: ghostVisible,
                                    onChange: checked => actions.keepGhostVisible({ visible: checked }),
                                })}

                                <h6 datatest="heading-piece-handling">
                                    {i18n.UserSettings.PieceShortcuts.Handling()}
                                </h6>

                                {renderNumberField({
                                    labelDatatest: 'label-piece-arr',
                                    title: i18n.UserSettings.PieceShortcuts.ArrFrames(),
                                    inputDatatest: 'input-piece-arr',
                                    value: pieceShortcutArrFrames,
                                    min: 0,
                                    max: 60,
                                    step: 0.1,
                                    onchange: onchangeArr,
                                    width: 80,
                                    unitDatatest: 'unit-piece-arr',
                                    unit: 'F',
                                    note: pieceShortcutArrFrames === 0
                                        ? i18n.UserSettings.PieceShortcuts.ArrZero() : undefined,
                                    noteDatatest: 'note-piece-arr-zero',
                                    labelMinWidth: handlingLabelMinWidth,
                                })}

                                {renderNumberField({
                                    labelDatatest: 'label-piece-das',
                                    title: i18n.UserSettings.PieceShortcuts.DasFrames(),
                                    inputDatatest: 'input-piece-das',
                                    value: pieceShortcutDasFrames,
                                    min: 1,
                                    max: 60,
                                    step: 0.1,
                                    onchange: onchangeDas,
                                    width: 80,
                                    unitDatatest: 'unit-piece-das',
                                    unit: 'F',
                                    labelMinWidth: handlingLabelMinWidth,
                                })}

                                {renderNumberField({
                                    labelDatatest: 'label-piece-dcd',
                                    title: i18n.UserSettings.PieceShortcuts.DasCutFrames(),
                                    inputDatatest: 'input-piece-dcd',
                                    value: pieceShortcutDasCutFrames,
                                    min: 0,
                                    max: 60,
                                    step: 0.1,
                                    onchange: onchangeDasCut,
                                    width: 80,
                                    unitDatatest: 'unit-piece-dcd',
                                    unit: 'F',
                                    note: pieceShortcutDasCutFrames === 0
                                        ? i18n.UserSettings.PieceShortcuts.DasCutZero() : undefined,
                                    noteDatatest: 'note-piece-dcd-zero',
                                    labelMinWidth: handlingLabelMinWidth,
                                })}

                                <div style={style({
                                    alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6),
                                    marginTop: px(12),
                                })}>
                                    <div datatest="label-piece-sdf" style={style({
                                        fontWeight: 'bold', minWidth: px(handlingLabelMinWidth),
                                    })}>
                                        {i18n.UserSettings.PieceShortcuts.Sdf()}
                                    </div>
                                    <select datatest="input-piece-sdf" className="browser-default"
                                            value={String(pieceShortcutSdf)}
                                            onchange={onchangeSdf}
                                            style={style({ width: px(80), height: px(32) })}>
                                        {Array.from({ length: SDF_MAX - SDF_MIN + 1 }, (_, i) => SDF_MIN + i)
                                            .map(value => <option value={String(value)}>{value}</option>)}
                                        <option value="Infinity">∞</option>
                                    </select>
                                    <span datatest="unit-piece-sdf">×</span>
                                </div>

                                <div style={style({ marginTop: px(12) })}>
                                    <div datatest="label-piece-softdrop-priority" style={style({ fontWeight: 'bold' })}>
                                        {i18n.UserSettings.PieceShortcuts.SoftDropPriority.Title()}
                                    </div>
                                    <div datatest="group-piece-softdrop-priority" role="radiogroup"
                                         aria-label={i18n.UserSettings.PieceShortcuts.SoftDropPriority.Title()}
                                         style={style({
                                             border: 'solid 1px #bbb',
                                             borderRadius: px(4),
                                             display: 'inline-flex',
                                             marginTop: px(6),
                                             overflow: 'hidden',
                                         })}>
                                        {renderSegment({
                                            datatest: 'segment-piece-softdrop-priority-horizontal',
                                            label: i18n.UserSettings.PieceShortcuts.SoftDropPriority.Off(),
                                            selected: !pieceShortcutSoftDropPriority,
                                            first: true,
                                            onSelect: () => actions.keepPieceShortcutSoftDropPriority({
                                                enable: false,
                                            }),
                                        })}
                                        {renderSegment({
                                            datatest: 'segment-piece-softdrop-priority-softdrop',
                                            label: i18n.UserSettings.PieceShortcuts.SoftDropPriority.On(),
                                            selected: pieceShortcutSoftDropPriority,
                                            first: false,
                                            onSelect: () => actions.keepPieceShortcutSoftDropPriority({
                                                enable: true,
                                            }),
                                        })}
                                    </div>
                                </div>

                                <div style={style({ marginTop: px(12) })}>
                                    <div datatest="label-piece-spawn-rotation" style={style({ fontWeight: 'bold' })}>
                                        {i18n.UserSettings.PieceShortcuts.SpawnRotation.Title()}
                                    </div>
                                    <div datatest="note-piece-spawn-rotation" style={style({
                                        color: '#666', fontSize: px(12), marginTop: px(2),
                                    })}>
                                        {i18n.UserSettings.PieceShortcuts.SpawnRotation.Description()}
                                    </div>
                                    <div datatest="group-piece-spawn-rotation" role="radiogroup"
                                         aria-label={i18n.UserSettings.PieceShortcuts.SpawnRotation.Title()}
                                         style={style({
                                             border: 'solid 1px #bbb',
                                             borderRadius: px(4),
                                             display: 'inline-flex',
                                             marginTop: px(6),
                                             overflow: 'hidden',
                                         })}>
                                        {renderSegment({
                                            datatest: 'segment-piece-spawn-rotation-off',
                                            label: i18n.UserSettings.PieceShortcuts.SpawnRotation.Off(),
                                            selected: pieceSpawnRotation === 'off',
                                            first: true,
                                            onSelect: () => actions.keepPieceSpawnRotation({ mode: 'off' }),
                                        })}
                                        {renderSegment({
                                            datatest: 'segment-piece-spawn-rotation-hold',
                                            label: i18n.UserSettings.PieceShortcuts.SpawnRotation.Hold(),
                                            selected: pieceSpawnRotation === 'hold',
                                            first: false,
                                            onSelect: () => actions.keepPieceSpawnRotation({ mode: 'hold' }),
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div key="panel-user-settings-general" datatest="panel-user-settings-general"
                             style={panelStyle('general')}>
                            {renderSwitch({
                                key: 'switch-row-loop',
                                datatest: 'switch-loop',
                                title: i18n.UserSettings.Loop.Title(),
                                checked: loop,
                                onChange: checked => actions.keepLoop({ enable: checked }),
                            })}

                            <div datatest="group-initial-screen">
                                <h6>{i18n.UserSettings.InitialScreen.Title()}</h6>

                                {initialScreenValues.map((value) => {
                                    return <label>
                                        <input name="initial-screen" type="radio"
                                               checked={value === initialScreen}
                                               dataTest={`radio-initial-screen-${value}`}
                                               onchange={() => actions.keepInitialScreen({
                                                   initialScreen: value,
                                               })}/>
                                        <span style={style({ marginRight: px(20) })}>
                                            {initialScreenLabels[value]()}
                                        </span>
                                    </label>;
                                })}

                                {initialScreen === 'reader' ? <div key="note-initial-screen-reader"
                                    datatest="note-initial-screen-reader"
                                    style={style({ color: '#666', fontSize: px(12), marginTop: px(6) })}>
                                    {i18n.UserSettings.InitialScreen.ReaderNote()}
                                </div> : undefined as any}

                                {/* 初期画面の例外設定なので、字下げと縦線で従属関係を示す */}
                                <div datatest="group-initial-screen-exception"
                                     style={style({
                                         borderLeft: 'solid 3px #e0e0e0',
                                         marginTop: px(12),
                                         paddingLeft: px(12),
                                     })}>
                                    {renderSwitch({
                                        key: 'switch-row-open-tree-screen-on-tree-data',
                                        datatest: 'switch-open-tree-screen-on-tree-data',
                                        title: i18n.UserSettings.OpenTreeScreenOnTreeData.Title(),
                                        checked: openTreeScreenOnTreeData,
                                        onChange: checked => actions.keepOpenTreeScreenOnTreeData({
                                            enable: checked,
                                        }),
                                    })}
                                </div>
                            </div>

                            {renderNumberField({
                                labelDatatest: 'label-page-rotation-limit',
                                title: i18n.UserSettings.PageRotation.Title(),
                                inputDatatest: 'input-page-rotation-limit',
                                value: pageRotationLimit,
                                min: PAGE_ROTATION_LIMIT_MIN,
                                max: PAGE_ROTATION_LIMIT_MAX,
                                step: 1,
                                onchange: onchangePageRotationLimit,
                                width: 80,
                                unitDatatest: 'unit-page-rotation-limit',
                                unit: i18n.UserSettings.PageRotation.Unit(),
                                note: pageRotationLimit === 0 ? i18n.UserSettings.PageRotation.Unlimited() : undefined,
                                noteDatatest: 'note-page-rotation-limit-unlimited',
                            })}

                        </div>
                    </div>
                </div>

                <div key="modal-footer" className="modal-footer">
                    <a href="#" key="btn-cancel" datatest="btn-cancel" id="btn-cancel"
                       className="waves-effect waves-teal btn-flat" onclick={cancel}>
                        {i18n.UserSettings.Buttons.Cancel()}
                    </a>

                    <a href="#" key="btn-save" datatest="btn-save" id="btn-save"
                       className="waves-effect waves-light btn btn-settings-save" onclick={save}>
                        {i18n.UserSettings.Buttons.Save()}
                    </a>
                </div>
            </div>
        </div>
    );
};
