import { button, div, span } from '@hyperapp/html';
import { VNode } from 'hyperapp';
import { Actions } from '../../actions';
import { ModeTypes, Piece, Rotation } from '../../lib/enums';
import { px, style } from '../../lib/types';
import { EditorPart, State } from '../../states';
import { BlockIcon } from '../../components/atomics/icons';
import { i18n } from '../../locales/keys';
import { rectHeight, rectWidth } from '../../lib/rect_selection';
import { decidePieceColor } from '../../lib/colors';
import { HighlightType } from '../../state_types';
import { canSwapCurrentPieceWithHoldQueue, isHoldOnlyQueue } from '../../actions/cold_clear';
import {
    endPieceShortcut,
    isPieceShortcutHoldActive,
    PieceShortcutHoldOptions,
    PieceShortcutKey,
    startPieceShortcut,
} from '../../lib/piece_shortcut';
import { displayShortcut } from '../../lib/shortcuts';
import { spawnMinoToggleDirection } from '../../lib/editor_interaction';
import { measureTextWidth } from '../../lib/text_measure';
import { fadeEditorTools } from './editor_control_style';
import {
    decideTrayLabels, TRAY_BUTTON_BORDER_WIDTH, TRAY_BUTTON_PADDING_X, TRAY_ICON_GAP, TRAY_ICON_SIZE,
    TRAY_LABEL_FONT_SIZE, TRAY_LABEL_FONT_WEIGHT,
} from './tray_label_layout';

export const CONTEXT_TRAY_HEIGHT = 40;
const SELECTION_SUMMARY_WIDTH = 64;

interface TrayButtonProps {
    key: string;
    datatest: string;
    label: string;
    iconName: string;
    active?: boolean;
    disabled?: boolean;
    iconOnly?: boolean;
    touchActionNone?: boolean;
    shortcutLabel?: string;
    dataDirection?: string;
    handlers: object;
}

// ラベルの有無とボタン幅は decideTrayLabels で決める。ピース操作（iconOnly）は均等幅のまま
interface TrayButtonSizing {
    showLabel: boolean;
    width: number;
    scroll: boolean;
}

const trayButtonFlex = (iconOnly: boolean, sizing: TrayButtonSizing | undefined) => {
    if (iconOnly || sizing === undefined) {
        return { flex: '1 1 0', minWidth: '0' };
    }
    return {
        flex: sizing.scroll ? `0 0 ${sizing.width}px` : `1 1 ${sizing.width}px`,
        minWidth: px(sizing.width),
    };
};

const trayButtonView = (props: TrayButtonProps, sizing?: TrayButtonSizing) => {
    const {
        key, datatest, label, iconName, active = false, disabled = false, iconOnly = false, touchActionNone = false,
        shortcutLabel, dataDirection,
        handlers,
    } = props;
    const showLabel = !iconOnly && sizing?.showLabel === true;
    return button({
        key,
        datatest,
        disabled,
        type: 'button',
        title: label,
        'aria-label': label,
        'aria-pressed': active ? 'true' : 'false',
        'data-direction': dataDirection,
        ...handlers,
        style: style({
            alignItems: 'center',
            background: active ? '#f44336' : '#fff',
            border: '0',
            borderLeft: `${TRAY_BUTTON_BORDER_WIDTH}px solid #ddd`,
            boxShadow: active ? 'inset 0 0 0 2px #fff, inset 0 0 0 3px #d32f2f' : 'none',
            boxSizing: 'border-box',
            color: active ? '#fff' : disabled ? '#aaa' : '#333',
            cursor: disabled ? 'default' : 'pointer',
            display: 'flex',
            ...trayButtonFlex(iconOnly, sizing),
            fontFamily: 'inherit',
            fontSize: px(TRAY_LABEL_FONT_SIZE),
            fontWeight: String(TRAY_LABEL_FONT_WEIGHT),
            gap: px(TRAY_ICON_GAP),
            height: '100%',
            justifyContent: 'center',
            outlineOffset: '-3px',
            padding: iconOnly ? '0' : `0 ${TRAY_BUTTON_PADDING_X}px`,
            position: shortcutLabel ? 'relative' : undefined,
            touchAction: touchActionNone ? 'none' : undefined,
            transition: 'background-color 100ms ease, color 100ms ease, box-shadow 100ms ease',
        }),
    }, [
        BlockIcon({ key: `${key}-icon`, iconSize: TRAY_ICON_SIZE }, iconName),
        span({
            key: `${key}-label`,
            'data-tray-label': 'true',
            style: style({
                display: showLabel ? 'block' : 'none',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }),
        }, label),
        ...(shortcutLabel ? [span({
            key: `${key}-shortcut`,
            style: style({
                bottom: px(1), fontSize: px(8), lineHeight: '1', opacity: .72,
                position: 'absolute', right: px(2),
            }),
        }, shortcutLabel)] : []),
    ]);
};

// ペイント／選択／スライド／コメントのトレイ要素。幅はまとめて決めてから描画する
type TrayEntry =
    | { kind: 'button'; props: TrayButtonProps; preferLabel?: boolean }
    | { kind: 'fixed'; width: number; node: VNode<{}> };

const trayButton = ({
    key, datatest, label, iconName, active = false, disabled = false, onclick,
}: {
    key: string;
    datatest: string;
    label: string;
    iconName: string;
    active?: boolean;
    disabled?: boolean;
    onclick: () => void;
}): TrayEntry => ({
    kind: 'button',
    props: {
        key, datatest, label, iconName, active, disabled,
        handlers: {
            onclick: (event: MouseEvent) => {
                if (!disabled) {
                    onclick();
                }
                event.preventDefault();
                event.stopPropagation();
            },
        },
    },
});

const renderTrayEntries = (entries: TrayEntry[], trayWidth: number): VNode<{}>[] => {
    const fixedWidth = entries.reduce((sum, entry) => sum + (entry.kind === 'fixed' ? entry.width : 0), 0);
    const buttons = entries.filter(entry => entry.kind === 'button') as Extract<TrayEntry, { kind: 'button' }>[];
    const layout = decideTrayLabels(buttons.map(entry => ({
        label: entry.props.label,
        active: entry.props.active === true,
        preferLabel: entry.preferLabel === true,
    })), trayWidth - fixedWidth, measureTextWidth);
    let buttonIndex = 0;
    return entries.map((entry) => {
        if (entry.kind === 'fixed') {
            return entry.node;
        }
        const index = buttonIndex;
        buttonIndex += 1;
        return trayButtonView(entry.props, {
            showLabel: layout.labeled[index],
            width: layout.widths[index],
            scroll: layout.scroll,
        });
    });
};

// ピース操作用ボタン
// - pointerdownで即時実行（pointerupを待たない）
// - ボタンごとに独立した入力IDを持つため、複数ボタンの同時押しが可能
// - 左右移動とソフトドロップの保持処理はキー操作と共通化する
const pieceActionButton = ({
    key, datatest, label, iconName, disabled = false, shortcut, holdOptions, shortcutLabel, actions,
}: {
    key: string;
    datatest: string;
    label: string;
    iconName: string;
    disabled?: boolean;
    shortcut: PieceShortcutKey;
    holdOptions: PieceShortcutHoldOptions;
    shortcutLabel?: string;
    actions: Actions;
}) => {
    const holdId = `tray:${key}`;
    const handlePointerDown = (event: PointerEvent) => {
        if (disabled) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const target = event.currentTarget as HTMLElement;
        if (target.setPointerCapture !== undefined) {
            try {
                target.setPointerCapture(event.pointerId);
            } catch (e) {
                // 合成イベントなどでpointerIdが無効な場合は無視
            }
        }
        startPieceShortcut(holdId, shortcut, holdOptions, () => actions);
    };
    const handlePointerEnd = (event: PointerEvent) => {
        endPieceShortcut(holdId);
        event.preventDefault();
    };
    const handlePointerCancel = (event: PointerEvent) => {
        // Page changes can cancel a captured pointer while the finger is still down.
        // Keep a continuous hold alive until the corresponding pointerup arrives.
        if (isPieceShortcutHoldActive(holdId)) {
            event.preventDefault();
            return;
        }
        // No pointerup follows a cancel, so release a held rotate input or every later spawn would be pre-rotated.
        endPieceShortcut(holdId);
    };
    return trayButtonView({
        key, datatest, label, iconName, disabled, shortcutLabel,
        iconOnly: true,
        touchActionNone: true,
        handlers: {
            onpointerdown: handlePointerDown,
            onpointerup: handlePointerEnd,
            onpointercancel: handlePointerCancel,
            oncontextmenu: (event: Event) => event.preventDefault(),
            onclick: (event: MouseEvent) => {
                // アクションはpointerdownで実行済みのため、後続のclickは無効化する
                event.preventDefault();
                event.stopPropagation();
            },
        },
    });
};

const partThumbnail = (part: EditorPart, guideLineColor: boolean) => div({
    style: style({
        display: 'grid',
        gap: '1px',
        gridTemplateColumns: `repeat(${part.width}, 4px)`,
        gridTemplateRows: `repeat(${part.height}, 4px)`,
    }),
}, part.cells.map((piece, index) => div({
    key: `${part.id}-cell-${index}`,
    style: style({
        background: piece === Piece.Empty ? '#111' : decidePieceColor(piece, HighlightType.Normal, guideLineColor),
        height: px(4),
        width: px(4),
    }),
})));

const partTrayButton = (part: EditorPart, active: boolean, actions: Actions, guideLineColor: boolean) => button({
    key: `tray-part-${part.id}`,
    datatest: `tray-part-${part.id}`,
    type: 'button',
    'aria-label': `${i18n.EditorUi.Parts()} ${part.width}×${part.height}`,
    'aria-pressed': active ? 'true' : 'false',
    onclick: () => actions.selectPart({ id: part.id }),
    style: style({
        alignItems: 'center',
        background: active ? '#ffebee' : '#fff',
        border: '0',
        borderLeft: '1px solid #ddd',
        boxShadow: active ? 'inset 0 0 0 2px #f44336' : 'none',
        display: 'flex',
        flex: '0 0 56px',
        flexDirection: 'column',
        fontSize: px(8),
        gap: px(2),
        justifyContent: 'center',
        minWidth: px(56),
        padding: '2px',
    }),
}, [
    partThumbnail(part, guideLineColor),
    span({ key: 'size' }, `${part.width}×${part.height}${part.pinned ? ' •' : ''}`),
]);

const selectionSummary = (state: State): TrayEntry[] => {
    const rect = state.rectSelect.rect;
    if (rect === null) {
        return [];
    }
    let blockCount = 0;
    for (let y = rect.minY; y <= rect.maxY; y += 1) {
        for (let x = rect.minX; x <= rect.maxX; x += 1) {
            if (state.field[x + y * 10]?.piece !== Piece.Empty) {
                blockCount += 1;
            }
        }
    }
    return [{ kind: 'fixed', width: SELECTION_SUMMARY_WIDTH, node: div({
        key: 'tray-selection-summary',
        datatest: 'tray-selection-summary',
        style: style({
            alignItems: 'center',
            background: '#333',
            color: '#fff',
            display: 'flex',
            flex: `0 0 ${SELECTION_SUMMARY_WIDTH}px`,
            flexDirection: 'column',
            fontSize: px(9),
            justifyContent: 'center',
            lineHeight: '1.15',
            minWidth: px(SELECTION_SUMMARY_WIDTH),
        }),
    }, [
        span({ key: 'size' }, `${rectWidth(rect)}×${rectHeight(rect)}`),
        span({ key: 'count' }, i18n.EditorUi.Blocks(blockCount)),
    ]) }];
};

// SPAWNミノ⇄ペイントの相互変換。押す前に行き先が分かるよう、ラベルとアイコンを方向で切り替える。
// 方向は data-direction 属性でも公開し、Cypressから検証できるようにする。
// 押したときの動作がラベルそのものなので、入る限りラベルを出す（preferLabel）。
const spawnMinoToggleTrayButton = (state: State, actions: Actions): TrayEntry => {
    const direction = spawnMinoToggleDirection(state);
    const { label, iconName } = {
        'to-paint': { label: i18n.EditorUi.SpawnMinoToggle.ToPaint(), iconName: 'brush' },
        'to-mino': { label: i18n.EditorUi.SpawnMinoToggle.ToMino(), iconName: 'extension' },
        // 候補表示中は押すとキャンセルなので、ラベルもそう表示する
        pick: { label: i18n.EditorUi.SpawnMinoToggle.CancelPick(), iconName: 'close' },
        none: { label: i18n.EditorUi.SpawnMinoToggle.ToPaint(), iconName: 'brush' },
    }[direction];
    const disabled = direction === 'none';
    return {
        kind: 'button',
        preferLabel: true,
        props: {
            label,
            iconName,
            disabled,
            key: 'tray-spawn-mino-toggle',
            datatest: 'tray-spawn-mino-toggle',
            active: direction === 'pick',
            dataDirection: direction,
            handlers: {
                onclick: (event: MouseEvent) => {
                    if (!disabled) {
                        actions.toggleSpawnMinoAndBlocks();
                    }
                    event.preventDefault();
                    event.stopPropagation();
                },
            },
        },
    };
};

const paintTray = (state: State, actions: Actions): TrayEntry[] => [
    trayButton({
        key: 'tray-paint-pen', datatest: 'tray-paint-pen', label: i18n.EditorUi.Pen(), iconName: 'edit',
        active: state.editorUi.paintTool === 'pen'
            && state.editorUi.paletteSelection !== Piece.Empty,
        onclick: () => actions.changePaintTool({ tool: 'pen', restorePalette: true }),
    }),
    trayButton({
        key: 'tray-paint-erase', datatest: 'tray-paint-erase', label: i18n.EditorUi.Erase(), iconName: 'backspace',
        active: state.editorUi.paintTool === 'pen' && state.editorUi.paletteSelection === Piece.Empty,
        onclick: () => {
            actions.selectEditorPalette({ selection: Piece.Empty });
            actions.changePaintTool({ tool: 'pen' });
        },
    }),
    trayButton({
        key: 'tray-paint-fill', datatest: 'tray-paint-fill', label: i18n.EditorUi.Fill(), iconName: 'format_color_fill',
        active: state.editorUi.paintTool === 'fill', onclick: () => actions.changePaintTool({ tool: 'fill' }),
    }),
    trayButton({
        key: 'tray-paint-fill-row', datatest: 'tray-paint-fill-row',
        label: i18n.EditorUi.FillRow(), iconName: 'power_input',
        active: state.editorUi.paintTool === 'fillRow', onclick: () => actions.changePaintTool({ tool: 'fillRow' }),
    }),
    spawnMinoToggleTrayButton(state, actions),
];

const rotationDirection = (rotationName: string): string => ({
    spawn: 'N',
    right: 'E',
    reverse: 'S',
    left: 'W',
}[rotationName] ?? '-');

const pieceTray = (state: State, actions: Actions): VNode<{}>[] => {
    const page = state.fumen.pages[state.fumen.currentIndex];
    const canOperate = page?.piece !== undefined;
    const canHold = canOperate ? canSwapCurrentPieceWithHoldQueue(state) : isHoldOnlyQueue(state);
    const rotationName = page?.piece === undefined ? 'empty' : {
        [Rotation.Spawn]: 'spawn',
        [Rotation.Right]: 'right',
        [Rotation.Reverse]: 'reverse',
        [Rotation.Left]: 'left',
    }[page.piece.rotation];
    const placeholder = (key: string) => div({
        key,
        'aria-hidden': 'true',
        style: style({ background: '#fff', borderLeft: '1px solid #ddd', minWidth: '0' }),
    });
    const pieceButton = ({
        key, label, iconName, disabled = false, shortcut,
    }: {
        key: string;
        label: string;
        iconName: string;
        disabled?: boolean;
        shortcut: PieceShortcutKey;
    }) => pieceActionButton({
        key,
        label,
        iconName,
        disabled,
        shortcut,
        actions,
        datatest: key,
        shortcutLabel: shortcut !== undefined && state.mode.shortcutLabelVisible
            ? displayShortcut(state.mode.pieceShortcuts[shortcut]) : undefined,
        holdOptions: {
            dasFrames: state.mode.pieceShortcutDasFrames,
            arrFrames: state.mode.pieceShortcutArrFrames,
            sdf: state.mode.pieceShortcutSdf,
            softDropPriority: state.mode.pieceShortcutSoftDropPriority,
        },
    });
    const canContinuePieceHold = (key: string) => isPieceShortcutHoldActive(`tray:${key}`);
    return [div({
        key: 'tray-piece-grid',
        datatest: 'tray-piece-grid',
        style: style({
            display: 'grid',
            flex: '1 1 auto',
            gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
            gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
            minHeight: '0',
            minWidth: '100%',
            position: 'relative',
        }),
    }, [
        placeholder('tray-piece-empty-top'),
        state.mode.rotationSystem === 'srsPlus'
            ? pieceButton({
                key: 'tray-piece-rotate-180', label: i18n.EditorUi.Rotate180(), iconName: 'refresh',
                disabled: !canOperate, shortcut: 'Rotate180',
            })
            : placeholder('tray-piece-empty-180'),
        pieceButton({
            key: 'tray-piece-hold', label: i18n.EditorUi.Hold(), iconName: 'swap_horiz',
            disabled: !canHold, shortcut: 'Hold',
        }),
        pieceButton({
            key: 'tray-piece-harddrop', label: i18n.EditorUi.HardDrop(), iconName: 'vertical_align_bottom',
            disabled: !canOperate, shortcut: 'HardDrop',
        }),
        placeholder('tray-piece-empty-top-end'),
        pieceButton({
            key: 'tray-piece-move-left', label: i18n.EditorUi.Left(), iconName: 'keyboard_arrow_left',
            disabled: !canOperate && !canContinuePieceHold('tray-piece-move-left'),
            shortcut: 'MoveLeft',
        }),
        pieceButton({
            key: 'tray-piece-move-right', label: i18n.EditorUi.Right(), iconName: 'keyboard_arrow_right',
            disabled: !canOperate && !canContinuePieceHold('tray-piece-move-right'),
            shortcut: 'MoveRight',
        }),
        pieceButton({
            key: 'tray-piece-softdrop', label: i18n.EditorUi.SoftDrop(), iconName: 'keyboard_arrow_down',
            disabled: !canOperate && !canContinuePieceHold('tray-piece-softdrop'), shortcut: 'SoftDrop',
        }),
        pieceButton({
            key: 'tray-piece-rotate-left', label: i18n.EditorUi.RotateLeft(), iconName: 'rotate_left',
            disabled: !canOperate, shortcut: 'RotateLeft',
        }),
        pieceButton({
            key: 'tray-piece-rotate-right', label: i18n.EditorUi.RotateRight(), iconName: 'rotate_right',
            disabled: !canOperate, shortcut: 'RotateRight',
        }),
        div({
            key: `img-rotation-${rotationName}`,
            datatest: `img-rotation-${rotationName}`,
            'aria-label': `${i18n.EditorUi.Rotate()}: ${rotationName}`,
            style: style({
                alignItems: 'center',
                background: '#333',
                color: '#fff',
                display: 'flex',
                fontSize: px(9),
                height: px(20),
                justifyContent: 'center',
                left: '0',
                pointerEvents: 'none',
                position: 'absolute',
                textTransform: 'uppercase',
                top: '0',
                width: px(24),
            }),
        }, rotationDirection(rotationName)),
    ])];
};

const selectTray = (state: State, actions: Actions): TrayEntry[] => {
    const canOperate = (state.rectSelect.status === 'floating' && state.rectSelect.floating !== null)
        || (state.rectSelect.status === 'selected' && state.rectSelect.rect !== null);
    const operations = [
        trayButton({
            key: 'tray-select-copy', datatest: 'tray-select-copy',
            label: i18n.EditorUi.Copy(), iconName: 'content_copy',
            disabled: !canOperate, onclick: actions.copyRectSelection,
        }),
        trayButton({
            key: 'tray-select-cut', datatest: 'tray-select-cut', label: i18n.EditorUi.Cut(), iconName: 'content_cut',
            disabled: !canOperate, onclick: actions.cutRectSelection,
        }),
        trayButton({
            key: 'tray-select-rotate-left', datatest: 'tray-select-rotate-left',
            label: i18n.EditorUi.RotateLeft(), iconName: 'rotate_left',
            disabled: !canOperate, onclick: actions.rotateSelectedPartLeft,
        }),
        trayButton({
            key: 'tray-select-rotate-right', datatest: 'tray-select-rotate-right',
            label: i18n.EditorUi.RotateRight(), iconName: 'rotate_right',
            disabled: !canOperate, onclick: actions.rotateSelectedPartRight,
        }),
        trayButton({
            key: 'tray-select-mirror', datatest: 'tray-select-mirror', label: i18n.EditorUi.Mirror(),
            iconName: 'flip', disabled: !canOperate, onclick: actions.mirrorSelectedPart,
        }),
    ];
    return selectionSummary(state).concat(operations);
};
const slideTray = (actions: Actions): TrayEntry[] => [
    trayButton({
        key: 'btn-slide-to-up-with-gray', datatest: 'btn-slide-to-up-with-gray', label: i18n.EditorUi.UpGray(),
        iconName: 'vertical_align_top', onclick: actions.shiftToUpWithGray,
    }),
    trayButton({
        key: 'btn-slide-to-up', datatest: 'btn-slide-to-up', label: i18n.EditorUi.Up(), iconName: 'keyboard_arrow_up',
        onclick: actions.shiftToUp,
    }),
    trayButton({
        key: 'btn-slide-to-left', datatest: 'btn-slide-to-left',
        label: i18n.EditorUi.Left(), iconName: 'keyboard_arrow_left',
        onclick: actions.shiftToLeft,
    }),
    trayButton({
        key: 'btn-slide-to-right', datatest: 'btn-slide-to-right',
        label: i18n.EditorUi.Right(), iconName: 'keyboard_arrow_right',
        onclick: actions.shiftToRight,
    }),
    trayButton({
        key: 'btn-slide-to-down', datatest: 'btn-slide-to-down',
        label: i18n.EditorUi.Down(), iconName: 'keyboard_arrow_down',
        onclick: actions.shiftToBottom,
    }),
    trayButton({
        key: 'tray-slide-done', datatest: 'tray-slide-done', label: i18n.EditorUi.Done(), iconName: 'done',
        onclick: () => actions.changePaintTool({ tool: 'pen' }),
    }),
];

const commentTray = (state: State, actions: Actions): TrayEntry[] => [
    trayButton({
        key: 'btn-comment-blank', datatest: 'btn-comment-blank',
        label: i18n.EditorUi.Blank(), iconName: 'format_strikethrough',
        onclick: () => actions.setCommentText({ text: '', pageIndex: state.fumen.currentIndex }),
    }),
    trayButton({
        key: 'btn-comment-inherit', datatest: 'btn-comment-inherit',
        label: i18n.EditorUi.Inherit(), iconName: 'forward',
        disabled: state.fumen.currentIndex === 0,
        onclick: () => actions.resetCommentText({ pageIndex: state.fumen.currentIndex }),
    }),
    trayButton({
        key: 'tray-comment-done', datatest: 'tray-comment-done', label: i18n.EditorUi.Done(), iconName: 'done',
        onclick: () => actions.changePaintTool({ tool: 'pen' }),
    }),
];

const handleTrayWheel = (event: WheelEvent) => {
    const tray = event.currentTarget as HTMLElement;
    if (tray.scrollWidth <= tray.clientWidth) {
        return;
    }
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (delta === 0) {
        return;
    }
    tray.scrollLeft += delta;
    event.preventDefault();
};

// width はトレイの外寸（盤面幅）。トレイの枠線は上下だけなので、左右の枠線分は引かない
export const contextTray = (
    state: State,
    actions: Actions,
    height: number = CONTEXT_TRAY_HEIGHT,
    width: number = Number.POSITIVE_INFINITY,
) => {
    const trayHeight = height;
    let contents: VNode<{}>[];
    if (state.mode.type === ModeTypes.Slide) {
        contents = renderTrayEntries(slideTray(actions), width);
    } else if (state.mode.type === ModeTypes.Comment) {
        contents = renderTrayEntries(commentTray(state, actions), width);
    } else {
        switch (state.editorUi.primaryTool) {
        case 'piece':
            contents = pieceTray(state, actions);
            break;
        case 'select':
            contents = renderTrayEntries(selectTray(state, actions), width);
            break;
        default:
            contents = renderTrayEntries(paintTray(state, actions), width);
            break;
        }
    }
    return div({
        key: `tray-context-${state.editorUi.primaryTool}`,
        oncreate: fadeEditorTools,
        datatest: 'tray-context',
        className: `editor-context-tray${trayHeight < 24 ? ' editor-context-tray--compact' : ''}`,
        role: 'toolbar',
        'aria-label': i18n.EditorUi.ContextTools(),
        onwheel: handleTrayWheel,
        style: style({
            background: '#fff',
            borderBottom: '1px solid #333',
            borderTop: '1px solid #333',
            boxSizing: 'border-box',
            display: 'flex',
            height: px(trayHeight),
            minHeight: px(trayHeight),
            overflowX: 'auto',
            overflowY: 'hidden',
            width: '100%',
        }),
    }, contents);
};
