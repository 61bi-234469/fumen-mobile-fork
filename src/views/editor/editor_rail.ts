import { button, div, img, span } from '@hyperapp/html';
import { VNode } from 'hyperapp';
import { Actions } from '../../actions';
import { decidePieceColor } from '../../lib/colors';
import { isMinoPaletteSelection, paletteMinoImageSrc } from '../../lib/editor_interaction';
import { parsePieceName, Piece } from '../../lib/enums';
import { displayShortcut } from '../../lib/shortcuts';
import { px, style } from '../../lib/types';
import { HighlightType } from '../../state_types';
import { PaletteSelection, State } from '../../states';
import { BlockIcon } from '../../components/atomics/icons';
import { executePieceShortcut } from '../../lib/piece_shortcut';
import { i18n } from '../../locales/keys';
import { EditorLayout } from './editor';
import {
    fitsRailPairedLabels, getRailLabelFontSize, getResponsiveRailCellHeight, PALETTE_HEADING_HEIGHT,
    PIECE_RAIL_GROUP_GAP_DUAL, PLAY_RAIL_BACK_GAP, PLAY_RAIL_GROUP_GAP,
    RAIL_LABEL_GAP, RAIL_LABEL_ICON_MAX_SIZE, shouldUseCompactEditorRail,
} from './responsive_layout';
import {
    EDITOR_ACTIVE_TEXT_COLOR, EDITOR_RAIL_DIVIDER_COLOR, EDITOR_RAIL_FRAME_COLOR, EDITOR_RAIL_FRAME_RADIUS,
    EDITOR_ACTIVE_BACKGROUND, editorControlStateStyle, EditorControlState, fadeEditorTools, SOLVER_ICON,
} from './editor_control_style';
import { measureTextWidth } from '../../lib/text_measure';

const LONG_PRESS_DURATION = 500;

const pressState: {
    key: string | null;
    timer: ReturnType<typeof setTimeout> | null;
    triggered: boolean;
    suppressNextClick: boolean;
    suppressClickTimer: ReturnType<typeof setTimeout> | null;
} = { key: null, timer: null, triggered: false, suppressNextClick: false, suppressClickTimer: null };

const clearPress = () => {
    if (pressState.timer !== null) {
        clearTimeout(pressState.timer);
        pressState.timer = null;
    }
};

const clearSuppressedClick = () => {
    if (pressState.suppressClickTimer !== null) {
        clearTimeout(pressState.suppressClickTimer);
        pressState.suppressClickTimer = null;
    }
    pressState.suppressNextClick = false;
};

const suppressNextClick = () => {
    clearSuppressedClick();
    pressState.suppressNextClick = true;
    pressState.suppressClickTimer = setTimeout(() => {
        pressState.suppressNextClick = false;
        pressState.suppressClickTimer = null;
    }, 500);
};

const consumeSuppressedClick = (event: MouseEvent) => {
    if (!pressState.suppressNextClick) {
        return false;
    }
    clearSuppressedClick();
    event.preventDefault();
    event.stopPropagation();
    return true;
};

interface CellOptions {
    key: string;
    datatest: string;
    label: string;
    height: number;
    selected?: boolean;
    modeSwitch?: boolean;
    selectionKind?: 'active' | 'palette';
    status?: boolean;
    disabled?: boolean;
    title?: string;
    // 押してもフィールドのフォーカスを奪わない（キーボードのピース操作を継続させる）
    preserveFieldFocus?: boolean;
    onpress: () => void;
    onlongpress?: () => void;
    children: VNode<{}> | VNode<{}>[] | string;
}

const getToolCellFontSize = (height: number) => Math.max(9, Math.min(11, height * 0.4));

const toolCell = ({
    key,
    datatest,
    label,
    height,
    selected = false,
    modeSwitch = false,
    selectionKind = 'active',
    status = false,
    disabled = false,
    title,
    preserveFieldFocus = false,
    onpress,
    onlongpress,
    children,
}: CellOptions) => {
    const controlState: EditorControlState = status ? 'status' : selected ? selectionKind : 'idle';
    const stateStyle = editorControlStateStyle(controlState);
    const handlePointerDown = () => {
        // A real follow-up pointerdown means the previous press did not
        // produce a synthetic click. Do not let the guard suppress this click.
        clearSuppressedClick();
        if (disabled || onlongpress === undefined) {
            return;
        }
        clearPress();
        pressState.key = key;
        pressState.triggered = false;
        pressState.timer = setTimeout(() => {
            pressState.triggered = true;
            pressState.timer = null;
            onlongpress();
        }, LONG_PRESS_DURATION);
    };
    const cancelPointer = () => {
        if (pressState.key !== key) {
            return;
        }
        clearPress();
        pressState.key = null;
        pressState.triggered = false;
    };
    const handlePointerUp = (event: PointerEvent) => {
        if (disabled || onlongpress === undefined || pressState.key !== key) {
            return;
        }
        const triggered = pressState.triggered;
        clearPress();
        pressState.key = null;
        pressState.triggered = false;
        // The short-press action changes the rail layout immediately. Suppress
        // the synthetic click that may otherwise land on the settings button
        // after that layout shift on mobile browsers.
        suppressNextClick();
        if (!triggered) {
            onpress();
        }
        event.preventDefault();
        event.stopPropagation();
    };

    // mousedownの既定動作（フォーカス移動）だけを止める。clickは通常どおり発火する。
    const focusHandlers = preserveFieldFocus ? {
        onmousedown: (event: MouseEvent) => event.preventDefault(),
    } : {};

    const pointerHandlers = onlongpress === undefined ? {
        onclick: (event: MouseEvent) => {
            if (consumeSuppressedClick(event)) {
                return;
            }
            onpress();
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: handlePointerDown,
    } : {
        onclick: (event: MouseEvent) => {
            if (consumeSuppressedClick(event)) {
                return;
            }
            onpress();
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: handlePointerDown,
        onpointerup: handlePointerUp,
        onpointercancel: cancelPointer,
        onpointerleave: cancelPointer,
        oncontextmenu: (event: Event) => event.preventDefault(),
    };

    return button({
        key,
        datatest,
        disabled,
        type: 'button',
        title: title ?? label,
        className: 'editor-control waves-effect',
        'data-active': selected || status ? 'true' : 'false',
        'aria-label': label,
        'aria-pressed': selected ? 'true' : 'false',
        'aria-busy': status ? 'true' : 'false',
        style: style({
            alignItems: 'center',
            background: modeSwitch ? selected ? EDITOR_ACTIVE_TEXT_COLOR : '#f2f4f7' : stateStyle.background,
            border: '0',
            borderRadius: '0',
            boxShadow: modeSwitch ? 'none' : stateStyle.boxShadow,
            boxSizing: 'border-box',
            color: disabled ? '#9e9e9e' : modeSwitch && selected ? '#fff' : stateStyle.color,
            cursor: disabled ? 'default' : 'pointer',
            display: 'flex',
            fontFamily: 'inherit',
            fontSize: px(getToolCellFontSize(height)),
            fontWeight: selected ? '600' : '500',
            height: px(height),
            justifyContent: 'center',
            lineHeight: '1',
            minHeight: px(height),
            minWidth: '0',
            outlineOffset: '-3px',
            overflow: 'hidden',
            padding: '0 2px',
            position: 'relative',
            touchAction: 'none',
            transition: 'background-color 100ms ease, color 100ms ease, box-shadow 100ms ease',
            userSelect: 'none',
            whiteSpace: 'nowrap',
            width: '100%',
        }),
        ...pointerHandlers,
        ...focusHandlers,
    }, Array.isArray(children) ? children : [children]);
};

// セル間の1pxの隙間から背景色が見え、それが区切り線になる
const toolGroup = (key: string, rows: VNode<{}>[], preventShrink = false) => div({
    key,
    style: style({
        background: EDITOR_RAIL_DIVIDER_COLOR,
        border: `1px solid ${EDITOR_RAIL_FRAME_COLOR}`,
        borderRadius: px(EDITOR_RAIL_FRAME_RADIUS),
        boxSizing: 'border-box',
        display: 'grid',
        flexShrink: preventShrink ? 0 : undefined,
        gap: '1px',
        overflow: 'hidden',
        width: '100%',
    }),
}, rows);

const row = (key: string, columns: VNode<{}>[]) => div({
    key,
    style: style({
        display: 'grid',
        gap: '1px',
        gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
    }),
}, columns);

const paletteSpacer = (height: number) => div({
    key: 'btn-piece-palette-spacer',
    datatest: 'btn-piece-palette-spacer',
    'aria-hidden': 'true',
    className: 'editor-control',
    style: style({
        alignItems: 'center',
        background: '#fff',
        border: '0',
        borderRadius: '0',
        boxSizing: 'border-box',
        display: 'flex',
        height: px(height),
        minHeight: px(height),
        minWidth: '0',
        overflow: 'hidden',
        padding: '0 2px',
        position: 'relative',
        width: '100%',
    }),
}, []);

const icon = (name: string, size: number) => BlockIcon({ key: `icon-${name}`, iconSize: size }, name);

// INPUTはキーボード／トレイでミノを操作して置く画面への行先。
// ゲーム機を思わせる図像（play_arrow・sports_esports）は避け、入力手段そのものを示す。
const PLAY_ICON = 'keyboard';

// 2分割セルの実測値。toolGroupの左右枠線1pxずつ＋セル間gap1px、セル内のpadding 0 2px。
const RAIL_GROUP_CHROME_WIDTH = 3;
const CELL_PADDING_WIDTH = 4;
// 9pxラベルで最も広いのはSELECTの29.2px。余裕を見て32pxを下限とする。
const MIN_PAIRED_LABEL_WIDTH = 32;
const PAIRED_LABEL_FONT_SIZE = 9;

// 2分割セルはアイコンとラベルを横に並べる幅がないため、上下に積む。
const stackedCellContent = (key: string, iconName: string, label: string, cellHeight: number) => div({
    key,
    style: style({
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        lineHeight: '1',
        minWidth: '0',
    }),
}, [
    // アイコン＋ラベルがセル高を超えないよう、アイコン側を先に詰める
    icon(iconName, Math.max(11, Math.min(16, cellHeight - 10))),
    span({ key: `${key}-label`, style: style({ fontSize: px(PAIRED_LABEL_FONT_SIZE) }) }, label),
]);

const minoPaletteSwatch = (selection: Piece, height: number, guideLineColor: boolean) => {
    const size = Math.max(18, Math.min(24, height - 4));
    const background = decidePieceColor(selection, HighlightType.Highlight1, guideLineColor);
    return div({
        'data-palette-swatch': 'mino',
        style: style({
            background,
            alignItems: 'center',
            borderRadius: '0',
            color: '#fff',
            display: 'flex',
            fontSize: px(Math.max(10, Math.min(13, size * .58))),
            fontWeight: '700',
            height: px(size),
            justifyContent: 'center',
            textShadow: 'none',
            width: px(size),
        }),
    }, parsePieceName(selection) ?? '');
};

// PAINTのミノデザイン表示。ミノSVGは約2:1の横長なので、セル高だけでなく
// セル幅からも上限を取り、狭いレールでもセル内へ収める。
const minoPaletteImage = (selection: Piece, height: number, width: number, guideLineColor: boolean) => {
    const imageHeight = Math.max(10, Math.min(height - 6, Math.floor((width - 6) / 2)));
    return img({
        'data-palette-swatch': 'mino-image',
        src: paletteMinoImageSrc(selection, guideLineColor),
        alt: parsePieceName(selection) ?? '',
        style: style({
            display: 'block',
            height: px(imageHeight),
            margin: 'auto',
            maxWidth: '100%',
            objectFit: 'contain',
        }),
    });
};

const partPaletteSwatch = (
    part: State['parts']['items'][number],
    state: State,
    actions: Actions,
    height: number,
    width: number,
) => {
    const cellSize = Math.max(1, Math.min(6,
        Math.floor((width - 4) / part.width), Math.floor(height / part.height)));
    const cells: VNode<{}>[] = [];
    for (let displayRow = 0; displayRow < part.height; displayRow += 1) {
        const sourceRow = part.height - displayRow - 1;
        for (let x = 0; x < part.width; x += 1) {
            const sourceIndex = x + sourceRow * part.width;
            const piece = part.cells[sourceIndex];
            cells.push(div({
                key: `part-cell-${sourceIndex}`,
                style: style({
                    background: piece === Piece.Empty ? '#111'
                        : decidePieceColor(piece, HighlightType.Normal, state.fumen.guideLineColor),
                    height: px(cellSize), width: px(cellSize),
                }),
            }));
        }
    }

    return div({
        style: style({
            alignItems: 'center', display: 'flex', justifyContent: 'center',
            height: '100%', position: 'relative', width: '100%',
        }),
    }, [
        div({
            key: 'part-grid',
            style: style({
                display: 'grid', gap: '0',
                gridTemplateColumns: `repeat(${part.width}, ${cellSize}px)`,
                gridTemplateRows: `repeat(${part.height}, ${cellSize}px)`,
            }),
        }, cells),
        span({
            key: 'part-pin',
            datatest: `btn-piece-${(parsePieceName(part.slot) ?? '').toLowerCase()}-pin`,
            role: 'button',
            'aria-label': part.pinned ? i18n.EditorUi.Unpin() : i18n.EditorUi.Pin(),
            onclick: (event: MouseEvent) => {
                event.preventDefault();
                event.stopPropagation();
                actions.togglePartPin({ slot: part.slot });
            },
            onpointerdown: (event: PointerEvent) => {
                event.preventDefault();
                event.stopPropagation();
            },
            onpointerup: (event: PointerEvent) => {
                event.preventDefault();
                event.stopPropagation();
            },
            onpointercancel: (event: PointerEvent) => {
                event.preventDefault();
                event.stopPropagation();
            },
            style: style({
                alignItems: 'center',
                background: part.pinned ? '#e3f2fd' : 'transparent',
                border: part.pinned ? '1px solid #90caf9' : '0',
                color: part.pinned ? '#1565c0' : '#757575',
                display: 'flex',
                height: px(20),
                justifyContent: 'center',
                opacity: part.pinned ? 1 : .45,
                position: 'absolute',
                right: '0',
                top: '50%',
                transform: 'translateY(-50%)',
                transition: 'background-color 100ms ease, border-color 100ms ease, opacity 100ms ease',
                width: px(18),
            }),
        }, [BlockIcon({ key: 'part-pin-icon', iconSize: 12 }, 'push_pin')]),
    ]);
};

const paletteContent = (
    selection: PaletteSelection, state: State, height: number, actions: Actions, width: number,
) => {
    const part = selection === 'comp' ? undefined : state.parts.items.find(item => item.slot === selection);
    if (state.editorUi.primaryTool === 'select' && part !== undefined) {
        return partPaletteSwatch(part, state, actions, height, width);
    }
    if (state.editorUi.primaryTool === 'select' && selection !== 'comp') {
        return div({
            'aria-hidden': 'true',
            'data-empty-part-slot': String(selection),
            style: style({
                border: '1px dashed #9aabbc', borderRadius: '3px', boxSizing: 'border-box',
                height: px(Math.min(20, height - 6)), width: px(Math.min(28, width - 10)),
            }),
        });
    }
    if (state.editorUi.primaryTool === 'piece' && selection === Piece.Empty) {
        return BlockIcon({ key: 'delete-piece-icon', iconSize: Math.max(14, height - 7) }, 'delete');
    }
    if (state.editorUi.primaryTool === 'piece' && selection === Piece.Gray) {
        if (width < 50) {
            return BlockIcon({ key: 'respawn-piece-icon', iconSize: Math.max(14, height - 7) }, 'refresh');
        }
        return span({
            key: 'reset-piece-label',
            style: style({ fontSize: px(Math.max(10, height * 0.3)), fontWeight: '600' }),
        }, i18n.EditorUi.ResetPiece());
    }
    if (state.editorUi.primaryTool === 'piece' && isMinoPaletteSelection(selection)) {
        return img({
            src: paletteMinoImageSrc(selection, state.fumen.guideLineColor),
            alt: parsePieceName(selection),
            style: style({ display: 'block', height: px(Math.max(12, height - 6)), margin: 'auto' }),
        });
    }
    const neutralSize = Math.max(12, Math.min(18, height - 10));
    if (selection === Piece.Empty || selection === Piece.Gray) {
        return div({
            'aria-hidden': 'true',
            'data-palette-swatch': selection === Piece.Empty ? 'empty' : 'gray',
            style: style({
                background: decidePieceColor(selection, HighlightType.Normal, state.fumen.guideLineColor),
                height: px(neutralSize),
                width: px(neutralSize),
            }),
        });
    }
    if (selection === 'comp') {
        if (state.editorUi.primaryTool === 'select') {
            const enabled = state.parts.blackTransparent;
            return div({
                'aria-hidden': 'true',
                style: style({
                    alignItems: 'center', display: 'flex', gap: px(3), height: '100%', justifyContent: 'center',
                    width: '100%',
                }),
            }, [
                BlockIcon({ key: 'empty-transparent-icon', iconSize: 13 }, enabled ? 'layers_clear' : 'layers'),
                div({
                    key: 'empty-transparent-switch',
                    style: style({
                        background: enabled ? '#1976d2' : '#9e9e9e',
                        borderRadius: px(8), height: px(14), padding: px(2), width: px(26),
                    }),
                }, [div({
                    key: 'empty-transparent-switch-knob',
                    style: style({
                        background: '#fff', borderRadius: '50%', height: px(10),
                        marginLeft: enabled ? px(12) : '0', transition: 'margin-left 100ms ease', width: px(10),
                    }),
                })]),
            ]);
        }
        if (state.editorUi.primaryTool === 'piece') {
            return span({
                key: 'infinite-bag-label',
                style: style({ fontSize: px(Math.max(16, height * 0.7)), fontWeight: '700' }),
            }, '∞');
        }
        const compact = height < 24;
        return div({
            'data-palette-swatch': 'comp',
            style: style({
                alignItems: 'center',
                color: '#333',
                display: 'flex',
                fontSize: px(compact ? 8 : 9),
                gap: px(compact ? 1 : 2),
                justifyContent: 'center',
                lineHeight: '1',
                whiteSpace: 'nowrap',
            }),
        }, [
            BlockIcon({ key: 'comp-icon', iconSize: compact ? 12 : 15 }, 'image_aspect_ratio'),
            span({ key: 'comp-label' }, 'COMP'),
        ]);
    }
    if (state.editorUi.primaryTool === 'paint' && state.mode.paintPaletteMinoDesign) {
        return minoPaletteImage(selection, height, width, state.fumen.guideLineColor);
    }
    return minoPaletteSwatch(selection, height, state.fumen.guideLineColor);
};

const getPaletteShortcut = (state: State, selection: PaletteSelection): string | undefined => {
    if (!state.mode.shortcutLabelVisible) {
        return undefined;
    }
    const key = selection === 'comp' ? 'Comp'
        : selection === Piece.Empty ? 'Empty'
            : selection === Piece.Gray ? 'Gray' : Piece[selection] as keyof State['mode']['paletteShortcuts'];
    const code = state.mode.paletteShortcuts[key];
    return code ? displayShortcut(code) : undefined;
};

const paletteCellLabel = (state: State, selection: PaletteSelection): string => {
    if (state.editorUi.primaryTool === 'piece') {
        if (selection === Piece.Empty) return i18n.EditorUi.Delete();
        if (selection === Piece.Gray) return i18n.EditorUi.ResetPiece();
        if (selection === 'comp') return i18n.EditorUi.InfiniteBag();
    }
    if (selection === 'comp') return 'COMP';
    return parsePieceName(selection) ?? '';
};

const isPaletteCellSelected = (
    state: State, selection: PaletteSelection, part: State['parts']['items'][number] | undefined,
): boolean => {
    const tool = state.editorUi.primaryTool;
    if (selection === 'comp') {
        return tool === 'piece' && state.editorUi.infinitePieceQueue
            || tool === 'select' && state.parts.blackTransparent
            || tool === 'paint' && state.editorUi.paletteSelection === selection;
    }
    if (tool === 'select' && part !== undefined) {
        return state.parts.selectedId === part.id;
    }
    if (tool === 'piece' && (selection === Piece.Empty || selection === Piece.Gray)) {
        return false;
    }
    return state.editorUi.paletteSelection === selection;
};

export const getRailCellHeight = (layout: EditorLayout): number => (
    layout.buttons.cellHeight || getResponsiveRailCellHeight(layout.field.size.height, layout.buttons.columns)
);

export const editorRail = (state: State, actions: Actions, layout: EditorLayout) => {
    const pieceModeVisible = state.editorUi.primaryTool === 'piece';
    // 操作重視レイアウト。キュー枠を出し、ミノパレットは持たない。
    const playLayout = pieceModeVisible && layout.pieceQueue.visible;
    const cellHeight = getRailCellHeight(layout);
    const twoColumns = layout.buttons.columns === 2;
    const compact = shouldUseCompactEditorRail(layout.canvas.size.height, layout.buttons.columns);
    // Playレイアウトのレール幅はキュー幅（66〜132px）に従うため、
    // 2分割セルにラベルが収まる幅のときだけ文字を出す。アイコンだけでは役割を見分けにくい。
    const pairedCellInnerWidth = (layout.buttons.size.width - RAIL_GROUP_CHROME_WIDTH) / 2 - CELL_PADDING_WIDTH;
    const compactPairedCell = playLayout
        ? pairedCellInnerWidth < MIN_PAIRED_LABEL_WIDTH
        : compact;
    // Playのパレット行は盤面リセットの全幅セルだけなので、ショートカット表記は出さない。
    const compactPaletteCell = playLayout ? true : compact;
    const iconSize = Math.max(14, Math.min(21, cellHeight - 7));
    const editShortcut = (key: keyof State['mode']['editShortcuts']) => {
        if (compact || !state.mode.shortcutLabelVisible) {
            return undefined;
        }
        const code = state.mode.editShortcuts[key];
        return code ? displayShortcut(code) : undefined;
    };
    const withShortcut = (content: VNode<{}> | VNode<{}>[] | string, shortcut?: string) => [
        content as VNode<{}>,
        ...(shortcut ? [span({
            key: 'shortcut',
            style: style({ bottom: '1px', fontSize: px(8), opacity: .72, position: 'absolute', right: '2px' }),
        }, shortcut)] : []),
    ];

    // 全幅セルの表示名。読み上げ名（aria-label／title）とは別に持つ
    const railLabels = i18n.EditorUi.RailLabel;
    const fullWidthLabels = [
        ...(twoColumns || playLayout ? [] : [
            railLabels.Add(), railLabels.Insert(), railLabels.Copy(), railLabels.Cut(),
        ]),
        ...(state.mode.flagsHidden && !playLayout ? [railLabels.Utils()] : []),
        ...(playLayout ? [railLabels.Solve()] : [railLabels.Piece(), railLabels.Select(), railLabels.Paint()]),
    ];
    const labeledIconSize = Math.min(iconSize, RAIL_LABEL_ICON_MAX_SIZE);
    // ラベルを出さない（compact）か、9pxでも入らないときは undefined
    const railLabelFontSize = compact ? undefined : getRailLabelFontSize({
        railWidth: layout.buttons.size.width,
        iconSize: labeledIconSize,
        baseFontSize: getToolCellFontSize(cellHeight),
        labels: fullWidthLabels,
        measure: measureTextWidth,
    });
    const labeledCellContent = (key: string, iconName: string, label: string) => (
        railLabelFontSize === undefined ? [icon(iconName, iconSize)] : [
            icon(iconName, labeledIconSize),
            span({
                key,
                'data-rail-label': 'true',
                style: style({ fontSize: px(railLabelFontSize), marginLeft: px(RAIL_LABEL_GAP) }),
            }, label),
        ]
    );

    const pageCell = (
        key: string,
        label: string,
        displayLabel: string,
        iconName: string,
        shortcut: keyof State['mode']['editShortcuts'],
        onpress: () => void,
        onlongpress?: () => void,
    ) => toolCell({
        key,
        label,
        onpress,
        onlongpress,
        height: cellHeight,
        datatest: key,
        children: withShortcut(labeledCellContent('label', iconName, displayLabel), editShortcut(shortcut)),
    });

    const systemCells = [
        toolCell({
            key: 'btn-editor-import', datatest: 'btn-editor-import',
            label: i18n.ListViewMenu.Tabs.Import(), height: cellHeight,
            onpress: () => actions.openListViewMenuModal({ initialTab: 'import' }),
            children: icon('file_download', iconSize),
        }),
        toolCell({
            key: 'btn-editor-export', datatest: 'btn-editor-export',
            label: i18n.ListViewMenu.Tabs.Export(), height: cellHeight,
            onpress: () => actions.openListViewMenuModal({ initialTab: 'export' }),
            children: icon('file_upload', iconSize),
        }),
    ];
    const systemGroup = toolGroup('rail-system', [row('rail-system-row', systemCells)]);

    const pageCells = [
        pageCell('btn-insert-new-page', i18n.EditorUi.Add(), railLabels.Add(), 'note_add', 'Add',
            () => actions.insertNewPage({ index: state.fumen.currentIndex + 1 })),
        pageCell('btn-insert-from-clipboard', i18n.EditorUi.Insert(), railLabels.Insert(), 'content_paste',
            'Insert', actions.insertPageFromClipboard, actions.replaceAllFromClipboard),
        pageCell('btn-copy-to-clipboard', i18n.EditorUi.Copy(), railLabels.Copy(), 'content_copy', 'Copy',
            actions.copyCurrentPageToClipboard, actions.copyAllPagesToClipboard),
        pageCell('btn-cut-page', i18n.EditorUi.Cut(), railLabels.Cut(), 'content_cut', 'Cut',
            actions.cutCurrentPage, actions.cutAllPages),
    ];
    const pageGroup = toolGroup('rail-pages', twoColumns ? [
        row('rail-pages-row-1', pageCells.slice(0, 2)),
        row('rail-pages-row-2', pageCells.slice(2, 4)),
    ] : pageCells);

    // UTILS｜FLAGSの2分割セルはINPUT｜AIと同じく上下に積む。片方でも入らなければ両方アイコンだけにする
    const pairedInspectorLabels = !state.mode.flagsHidden && !compactPairedCell
        && fitsRailPairedLabels(pairedCellInnerWidth, [railLabels.Utils(), railLabels.Flags()], measureTextWidth);
    const pairedInspectorContent = (key: string, iconName: string, label: string) => (
        pairedInspectorLabels ? [stackedCellContent(key, iconName, label, cellHeight)] : [icon(iconName, iconSize)]
    );
    const auxiliaryGroup = toolGroup('rail-auxiliary', [
        row('rail-inspector-row', [
            toolCell({
                key: 'btn-utils-mode', datatest: 'btn-utils-mode',
                label: state.mode.flagsHidden ? railLabels.Utils() : i18n.EditorUi.Utilities(), height: cellHeight,
                selected: state.editorUi.inspector === 'utils',
                // ピン留め中は背景が操作を通すので、ボタン自身で閉じられるよう開閉を切り替える
                onpress: () => state.editorUi.inspector === 'utils'
                    ? actions.closeEditorInspector()
                    : actions.openEditorInspector({ inspector: 'utils' }),
                children: state.mode.flagsHidden
                    ? labeledCellContent('utils-label', 'widgets', railLabels.Utils())
                    : pairedInspectorContent('utils-stack', 'widgets', railLabels.Utils()),
            }),
            ...(state.mode.flagsHidden ? [] : [toolCell({
                key: 'btn-flags-mode', datatest: 'btn-flags-mode', label: i18n.EditorUi.Flags(), height: cellHeight,
                selected: state.editorUi.inspector === 'flags',
                onpress: () => actions.openEditorInspector({ inspector: 'flags' }),
                children: pairedInspectorContent('flags-stack', 'flag', railLabels.Flags()),
            })]),
        ]),
    ]);

    // PIECEはSELECT/PAINTと同じ全幅セルなので、compact判定も同じ基準にする。
    const pieceModeCell = toolCell({
        key: 'btn-piece-mode', datatest: 'btn-piece-mode', label: railLabels.Piece(), height: cellHeight,
        modeSwitch: true,
        selected: state.editorUi.primaryTool === 'piece' && state.editorUi.pieceLayout === 'select',
        onpress: () => actions.selectPieceLayout({ layout: 'select' }),
        onlongpress: () => executePieceShortcut('Reset', actions),
        children: labeledCellContent('piece', 'extension', railLabels.Piece()),
    });

    // PIECEとINPUTは対等な直接入口。どちらのレイアウトにも常に並べる。
    const playLayoutCell = toolCell({
        key: 'btn-piece-layout', datatest: 'btn-piece-layout', label: i18n.EditorUi.PieceLayoutPlay(),
        height: cellHeight,
        preserveFieldFocus: state.editorUi.primaryTool === 'piece',
        selected: state.editorUi.primaryTool === 'piece' && state.editorUi.pieceLayout === 'play',
        onpress: () => actions.selectPieceLayout({ layout: 'play' }),
        children: compactPairedCell ? [icon(PLAY_ICON, iconSize)]
            : [stackedCellContent('play-stack', PLAY_ICON, i18n.EditorUi.PieceLayoutPlay(), cellHeight)],
    });

    const finderRunning = state.pcFinder.run.status === 'running' || state.coverFinder.run.status === 'running';
    const solverRunning = state.coldClear.isRunning || finderRunning;
    const solverIcon = solverRunning ? 'hourglass_top' : SOLVER_ICON;
    const coldClearCell = toolCell({
        key: 'btn-cold-clear', datatest: 'btn-cold-clear', label: i18n.Solver.OpenLabel(),
        height: cellHeight, status: solverRunning,
        onpress: () => actions.openSolverModal(),
        children: [
            // INPUTではAIが1行を占めるので、全幅セルと同じくアイコンの右に名前を出す
            ...(playLayout ? labeledCellContent('ai-label', solverIcon, railLabels.Solve())
                : compactPairedCell ? [icon(solverIcon, iconSize)]
                    : [stackedCellContent('ai-stack', solverIcon, railLabels.Solve(), cellHeight)]),
            ...(state.coldClear.progress ? [span({
                key: 'progress-badge',
                style: style({
                    background: '#333', borderRadius: '8px', color: '#fff', fontSize: px(7),
                    lineHeight: '11px', minWidth: '18px', padding: '0 2px', position: 'absolute',
                    right: '2px', top: '2px',
                }),
            }, `${state.coldClear.progress.current}/${state.coldClear.progress.total}`)] : []),
            span({
                key: 'progress-live', 'aria-live': 'polite',
                style: style({ clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', height: '1px', overflow: 'hidden',
                    position: 'absolute', whiteSpace: 'nowrap', width: '1px' }),
            }, state.coldClear.progress ? i18n.ColdClear.Progress(
                state.coldClear.progress.current,
                state.coldClear.progress.total,
            ) : ''),
        ],
    });
    // PLAYは別画面への行先、AIは探索の呼び出し。編集モード群とは別種なので1行に併置する。
    const playAndAiGroup = toolGroup('rail-play-ai', [
        row('rail-play-ai-row', [playLayoutCell, coldClearCell]),
    ]);
    const auxiliaryAndAiGroup = div({
        key: 'rail-auxiliary-ai',
        style: style({
            display: 'flex',
            flexDirection: 'column',
            gap: px(4),
            width: '100%',
        }),
    }, [auxiliaryGroup, playAndAiGroup]);

    const modeCells = [
        toolCell({
            key: 'btn-select-mode', datatest: 'btn-select-mode', label: railLabels.Select(), height: cellHeight,
            modeSwitch: true,
            selected: state.editorUi.primaryTool === 'select',
            onpress: () => actions.changePrimaryTool({ tool: 'select' }),
            children: labeledCellContent('select', 'select_all', railLabels.Select()),
        }),
        toolCell({
            key: 'btn-paint-mode', datatest: 'btn-paint-mode', label: railLabels.Paint(), height: cellHeight,
            modeSwitch: true,
            selected: state.editorUi.primaryTool === 'paint',
            onpress: () => actions.changePrimaryTool({ tool: 'paint' }),
            children: labeledCellContent('paint', 'brush', railLabels.Paint()),
        }),
    ];
    // PIECE/SELECT/PAINTは排他的な編集モード3種なので、PIECEを先頭にした縦並びでまとめる。
    const modeRows = [pieceModeCell, ...modeCells];
    // INPUTではPIECE/SELECT/PAINTを並べず、入る前の編集画面へ戻るボタン1つにまとめる。
    // 戻る操作だと分かるよう、ペンのアイコンと「Back to Edit」を常に出して最下段に置く。
    const backToEditIconSize = Math.max(12, Math.min(16, iconSize - 1));
    const backToEditLabel = i18n.EditorUi.BackToEdit();
    const backToEditLabelWidth = layout.buttons.size.width - RAIL_GROUP_CHROME_WIDTH - CELL_PADDING_WIDTH
        - backToEditIconSize - 2;
    // 狭いレールでは1行に入らないので、アイコンの右で2行に折り返す。
    const backToEditWraps = measureTextWidth(backToEditLabel, getToolCellFontSize(cellHeight), 400)
        > backToEditLabelWidth;
    // 盤面を操作するセルと見分けられるよう、編集モード切替と同じ未選択の地色にする
    const backToEditCell = toolCell({
        key: 'btn-back-to-edit', datatest: 'btn-back-to-edit', label: i18n.EditorUi.BackToEdit(),
        height: cellHeight,
        modeSwitch: true,
        onpress: () => actions.returnFromInputLayout(),
        children: [span({
            key: 'back-to-edit-wrap',
            style: style({ alignItems: 'center', display: 'inline-flex', justifyContent: 'center' }),
        }, [icon('edit', backToEditIconSize), span({
            key: 'back-to-edit-label',
            style: style({
                lineHeight: backToEditWraps ? '1.05' : 'normal',
                marginLeft: '2px',
                maxWidth: px(Math.max(0, backToEditLabelWidth)),
                textAlign: 'left',
                whiteSpace: backToEditWraps ? 'normal' : 'nowrap',
            }),
        }, backToEditLabel)])],
    });

    const selections: PaletteSelection[] = [
        Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S, Piece.Empty, Piece.Gray, 'comp',
    ];
    // 操作重視はカレントミノをキューから決めるため、ミノ選択セルを持たない。
    // スポーンミノ削除・リスポーンはPIECEで使う操作なのでPlayには置かず、盤面リセットだけを残す。
    const visibleSelections = playLayout
        ? [] as PaletteSelection[]
        : pieceModeVisible ? selections.filter(selection => selection !== 'comp') : selections;
    const paletteCellWidth = playLayout
        ? layout.buttons.size.width
        : layout.buttons.size.width / (twoColumns ? 2 : 1);
    const paletteCells: VNode<{}>[] = visibleSelections.map((selection) => {
        const name = selection === 'comp' ? 'inference' : (parsePieceName(selection) ?? '').toLowerCase();
        const part = selection === 'comp' ? undefined : state.parts.items.find(item => item.slot === selection);
        const label = paletteCellLabel(state, selection);
        const onlongpress = state.editorUi.primaryTool === 'select'
            ? part === undefined ? undefined : () => actions.togglePartPin({ slot: part.slot })
            : () => actions.executeEditorPaletteShortcut({ selection });
        return toolCell({
            onlongpress,
            label,
            height: cellHeight,
            key: `btn-piece-${name}`,
            datatest: `btn-piece-${name}`,
            // ∞7bagは表示切替と同じ扱い。押してもキーボードのピース操作を止めない。
            preserveFieldFocus: state.editorUi.primaryTool === 'piece' && selection === 'comp',
            selected: isPaletteCellSelected(state, selection, part),
            selectionKind: 'palette',
            onpress: () => {
                if (state.editorUi.primaryTool === 'piece' && selection === 'comp') {
                    actions.commitCommentText();
                    actions.toggleInfinitePieceQueue();
                    return;
                }
                if (state.editorUi.primaryTool === 'select' && selection === 'comp') {
                    actions.toggleBlackTransparentPaste();
                    return;
                }
                actions.selectEditorPalette({ selection });
            },
            children: withShortcut(paletteContent(selection, state, cellHeight, actions, paletteCellWidth),
                compactPaletteCell ? undefined : getPaletteShortcut(state, selection)),
        });
    });
    const hasSavedInputState = state.editorUi.inputSavedState !== null
        && state.editorUi.inputSavedState !== undefined;
    const savePinWidth = Math.max(20, Math.min(28, Math.round(layout.buttons.size.width * 0.3)));
    const playResetWidth = Math.max(0, layout.buttons.size.width - RAIL_GROUP_CHROME_WIDTH - savePinWidth);
    if (playLayout) {
        // 削除・リスポーンを畳んだ分の幅を使い、控えめなステート保存ピンとRESETを1行に並べる。
        const pinIconSize = Math.max(11, Math.min(14, iconSize - 2));
        const resetIconSize = Math.max(12, Math.min(16, iconSize - 1));
        const resetStacked = playResetWidth < 50;
        const resetColorStyle = hasSavedInputState ? { color: EDITOR_ACTIVE_TEXT_COLOR, fontWeight: '600' } : {};
        paletteCells.push(toolCell({
            key: 'btn-piece-save-state',
            datatest: 'btn-piece-save-state',
            label: hasSavedInputState
                ? i18n.EditorUi.SavedInputStateAria()
                : i18n.EditorUi.SaveInputStateAria(),
            height: cellHeight,
            selected: hasSavedInputState,
            preserveFieldFocus: true,
            onpress: () => actions.saveInputState(),
            onlongpress: () => actions.clearInputSavedState(),
            children: [span({
                key: 'save-state-pin-wrap',
                style: style({
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: hasSavedInputState ? 1 : 0.65,
                }),
            }, [icon('push_pin', pinIconSize)])],
        }));
        paletteCells.push(toolCell({
            key: 'btn-piece-reset',
            datatest: 'btn-piece-reset',
            label: hasSavedInputState ? i18n.EditorUi.ResetToSavedState() : i18n.EditorUi.ResetField(),
            height: cellHeight,
            onpress: () => actions.resetFieldAndPiece(),
            children: resetStacked
                ? [div({
                    key: 'reset-field-stack-wrap',
                    style: style({ ...resetColorStyle, display: 'inline-flex' }),
                }, [stackedCellContent('reset-field', 'refresh', i18n.EditorUi.ResetField(), cellHeight)])]
                : [span({
                    key: 'reset-field-inline-wrap',
                    style: style({
                        ...resetColorStyle,
                        alignItems: 'center',
                        display: 'inline-flex',
                        justifyContent: 'center',
                    }),
                }, [icon('refresh', resetIconSize), span({
                    key: 'reset-field-label',
                    style: style({ marginLeft: '2px' }),
                }, i18n.EditorUi.ResetField())])],
        }));
    } else if (pieceModeVisible) {
        paletteCells.push(paletteSpacer(cellHeight));
    }
    const paletteRowCount = Math.ceil(paletteCells.length / 2);
    const playResetRow = div({
        key: 'rail-palette-row-play',
        style: style({
            display: 'grid',
            gap: '1px',
            gridTemplateColumns: `${px(savePinWidth)} minmax(0, 1fr)`,
        }),
    }, paletteCells);
    const paletteRows = twoColumns
        ? Array.from({ length: paletteRowCount }).map((_, index) => row(`rail-palette-row-${index + 1}`,
            paletteCells.slice(index * 2, index * 2 + 2)))
        : paletteCells;
    const paletteLabel = pieceModeVisible ? railLabels.Minos()
        : state.editorUi.primaryTool === 'select' ? railLabels.Parts() : railLabels.Colors();
    const palette = div({
        key: `rail-palette-${state.editorUi.primaryTool}`,
        role: 'group',
        'aria-label': paletteLabel,
        oncreate: fadeEditorTools,
        style: style({ display: 'grid', gap: '1px' }),
    }, [
        div({
            role: 'heading', 'aria-level': '3',
            style: style({
                background: EDITOR_ACTIVE_BACKGROUND, color: EDITOR_ACTIVE_TEXT_COLOR,
                fontSize: '9px', fontWeight: '700', letterSpacing: '.5px',
                lineHeight: px(PALETTE_HEADING_HEIGHT), textAlign: 'center',
            }),
        }, paletteLabel),
        ...paletteRows,
    ]);

    // Playレイアウトではキューと操作セルを広げるため、共有・設定・ページ・インスペクタ操作を描画しない。
    // INPUTにいることは画面自体が示すのでINPUTセルは置かず、AI・盤面の状態操作・画面移動の順に役割で分ける。
    const railGroups = playLayout
        ? [
            toolGroup('rail-ai', [coldClearCell], true),
            toolGroup('rail-reset', [playResetRow], true),
            div({
                key: 'rail-back',
                style: style({ flexShrink: 0, marginTop: px(PLAY_RAIL_BACK_GAP - PLAY_RAIL_GROUP_GAP) }),
            }, [toolGroup('rail-back-group', [backToEditCell], true)]),
        ]
        : [systemGroup, pageGroup, auxiliaryAndAiGroup, toolGroup('rail-modes', [...modeRows, palette])];
    const railBottomPadding = Math.max(0, layout.field.size.height
        - (layout.comment.topLeft.y - layout.field.topLeft.y));

    // Playレイアウトは操作セル下端をフィールド下端へ揃え、余白をNEXTとレールの間に置く。
    // 通常レイアウトはPAINT/SELECTと同じスタイルをそのまま使う。
    const railStyle = playLayout ? style({
        boxSizing: 'border-box',
        display: 'flex',
        flex: '1 1 auto',
        flexDirection: 'column',
        gap: px(twoColumns ? PIECE_RAIL_GROUP_GAP_DUAL : PLAY_RAIL_GROUP_GAP),
        justifyContent: 'flex-end',
        minHeight: '0',
        overflow: 'hidden',
        width: '100%',
    }) : style({
        alignSelf: 'center',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        height: px(layout.field.size.height),
        justifyContent: 'space-between',
        marginLeft: '8px',
        minWidth: px(layout.buttons.size.width),
        overflow: 'hidden',
        // Keep the last palette cell flush with the comment/tray boundary.
        // The palette group clips overflowing cells, so extra padding here
        // would cut off COMP even though its own rectangle still fits.
        paddingBottom: px(railBottomPadding),
        width: px(layout.buttons.size.width),
    });

    return div({
        // レイアウト切替時は子構造（縦積み／通常レスポンシブ）が変わるため、
        // Hyperappに同じDOMを再利用させずレール全体を置き換える。
        key: pieceModeVisible ? `editor-rail-piece-${state.editorUi.pieceLayout}` : 'editor-rail',
        datatest: 'editor-rail',
        'data-columns': String(layout.buttons.columns),
        'data-piece-layout': pieceModeVisible ? state.editorUi.pieceLayout : 'none',
        style: railStyle,
    }, railGroups);
};
