import { button, div, small, span } from '@hyperapp/html';
import { VNode } from 'hyperapp';
import { ColdClearMenuQueueState } from '../../actions/cold_clear';
import { decidePieceColor } from '../../lib/colors';
import { Piece } from '../../lib/enums';
import { getPieces } from '../../lib/piece';
import { pieceQueuePieceToChar } from '../../lib/piece_queue';
import { px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { HighlightType } from '../../state_types';
import { InputGuideUnavailableReason, PieceQueueFocus } from '../../states';
import {
    EDITOR_ACTIVE_BACKGROUND,
    EDITOR_ACTIVE_COLOR,
    EDITOR_ACTIVE_TEXT_COLOR,
    EDITOR_DANGER_COLOR,
} from './editor_control_style';
import { INFINITE_TOGGLE_HEIGHT } from './responsive_layout';
import { AiEngineId } from '../../lib/ai_engine';
import { aiEngineDisplayName, aiEngineShortName } from '../../lib/ai_engine_label';

const NEXT_COUNT = 5;
const QUEUE_LONG_PRESS_MS = 500;
const QUEUE_LONG_PRESS_MOVE_TOLERANCE = 10;

interface QueueButtonPressState {
    pointerStarted: boolean;
    longPressReady: boolean;
    longPressFired: boolean;
    startX: number;
    startY: number;
    timer: ReturnType<typeof setTimeout> | null;
}

const queueButtonPressStates = new Map<string, QueueButtonPressState>();

const getQueueButtonPressState = (key: string): QueueButtonPressState => {
    let state = queueButtonPressStates.get(key);
    if (!state) {
        state = {
            pointerStarted: false,
            longPressReady: false,
            longPressFired: false,
            startX: 0,
            startY: 0,
            timer: null,
        };
        queueButtonPressStates.set(key, state);
    }
    return state;
};

const clearQueueButtonTimer = (state: QueueButtonPressState) => {
    if (state.timer !== null) {
        clearTimeout(state.timer);
        state.timer = null;
    }
};

interface InputAiGuideView {
    enabled: boolean;
    status: 'idle' | 'thinking' | 'ready' | 'unavailable';
    reason?: InputGuideUnavailableReason;
}

export interface InputAiEngineView {
    engine: AiEngineId;
    // このビルドで選べるエンジンが 2 つ以上あるとき
    switchable: boolean;
    // 探索中・リプレイ解析中は切り替えられない
    busy: boolean;
}

// AI ガイド欄の下段（エンジン名の行）の高さ。上段は残りで状態を出す
const INPUT_AI_ENGINE_ROW_HEIGHT = 13;
// 「Cold Clear ⇄」「Sold Slear 1.4 ⇄」が 1 行に収まる列幅。これより細い列では CC / SS と略す
const INPUT_AI_ENGINE_FULL_NAME_MIN_WIDTH: Record<AiEngineId, number> = { coldClear: 66, soldSlear: 80 };
// リプレイボタンの下段サブ行の高さ（AI ガイドのエンジン名行と揃える）
const REPLAY_SUB_ROW_HEIGHT = INPUT_AI_ENGINE_ROW_HEIGHT;
// 「Open .ttrm」が 1 行に収まる列幅。これより細い列では「.ttrm」へ短縮する
const REPLAY_OPEN_FULL_SUB_MIN_WIDTH = 76;
const REPLAY_LOADED_ACCENT_COLOR = '#00796b';
const REPLAY_LOADED_TEXT_COLOR = '#00695c';
const REPLAY_LOADED_BACKGROUND = '#e0f2f1';
const REPLAY_LOADED_DIVIDER_COLOR = '#80cbc4';

const inputGuideReasonText = (reason: InputGuideUnavailableReason | undefined): string => {
    switch (reason) {
    case 'preview':
        return i18n.ColdClear.InputGuideStatus.Preview();
    case 'unsupportedPage':
        return i18n.ColdClear.InputGuideStatus.UnsupportedPage();
    case 'noQueue':
        return i18n.ColdClear.InputGuideStatus.NoQueue();
    case 'pieceMismatch':
        return i18n.ColdClear.InputGuideStatus.PieceMismatch();
    case 'shortQueue':
        return i18n.ColdClear.InputGuideStatus.ShortQueue();
    case 'lineClear':
        return i18n.ColdClear.InputGuideStatus.LineClear();
    case 'noMove':
        return i18n.ColdClear.InputGuideStatus.NoMove();
    case 'engineError':
    case undefined:
        return i18n.ColdClear.InputGuideStatus.EngineError();
    }
};

const inputAiGuideStatusText = (guide: InputAiGuideView): string => {
    // OFF の間はスイッチが状態を示すので、文字は出さない
    if (!guide.enabled) {
        return '';
    }
    switch (guide.status) {
    case 'thinking':
        return i18n.ColdClear.InputGuideStatus.Thinking();
    case 'ready':
        return i18n.ColdClear.InputGuideStatus.Ready();
    case 'unavailable':
        return inputGuideReasonText(guide.reason);
    case 'idle':
        return i18n.ColdClear.InputGuideStatus.Waiting();
    }
};

const mino = (
    piece: Piece | undefined, width: number, key: string, guideLineColor: boolean, minoHeight?: number,
) => {
    const height = minoHeight ?? Math.max(24, Math.min(38, width * .72));
    if (piece === undefined) {
        return div({
            key,
            style: style({
                alignItems: 'center',
                color: '#bdbdbd',
                display: 'flex',
                fontSize: px(13),
                height: px(height),
                justifyContent: 'center',
            }),
        }, '—');
    }

    const positions = getPieces(piece);
    const xs = positions.map(([x]) => x);
    const ys = positions.map(([, y]) => y);
    const minX = Math.min(...xs);
    const maxY = Math.max(...ys);
    const pieceWidth = Math.max(...xs) - minX + 1;
    const pieceHeight = maxY - Math.min(...ys) + 1;
    // 枠が広い操作重視レイアウトではミノも大きく描く（上限16pxで4マス64px）
    const blockSize = Math.max(4, Math.min(16,
        Math.floor((width - 10) / Math.max(4, pieceWidth)),
        Math.floor((height - 6) / pieceHeight)));
    const shapeWidth = pieceWidth * blockSize;
    const shapeHeight = pieceHeight * blockSize;
    const color = decidePieceColor(piece, HighlightType.Highlight1, guideLineColor);

    return div({
        key,
        style: style({
            height: px(height),
            position: 'relative',
        }),
    }, positions.map(([x, y], index) => div({
        key: `${key}-block-${index}`,
        style: style({
            background: color,
            border: '1px solid rgba(0, 0, 0, .22)',
            boxSizing: 'border-box',
            height: px(blockSize),
            left: px((width - shapeWidth) / 2 + (x - minX) * blockSize),
            position: 'absolute',
            top: px((height - shapeHeight) / 2 + (maxY - y) * blockSize),
            width: px(blockSize),
        }),
    })));
};

const queueButton = ({
    key,
    datatest,
    label,
    width,
    children,
    onclick,
    onLongPress,
    piece,
}: {
    key: string;
    datatest: string;
    label: string;
    width: number;
    children: VNode<{}>[];
    onclick: () => void;
    onLongPress?: () => void;
    piece?: Piece;
}) => {
    const press = getQueueButtonPressState(key);
    return button({
        key,
        datatest,
        type: 'button',
        className: 'editor-control waves-effect',
        'aria-label': label,
        'data-piece': piece === undefined ? '' : pieceQueuePieceToChar(piece),
        onclick: (event: MouseEvent) => {
            clearQueueButtonTimer(press);
            if (press.longPressFired) {
                press.longPressFired = false;
                press.pointerStarted = false;
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            // PIECE操作はpointerdownで即時実行されるため、ページ遷移後の同じ指から
            // 合成clickだけが再配置後のキュー枠へ届くことがある。枠内で始まった
            // ポインター操作、またはキーボードによるclickだけを受け付ける。
            if (event.detail === 0 || press.pointerStarted) {
                onclick();
            }
            press.pointerStarted = false;
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => {
            press.pointerStarted = true;
            press.longPressReady = false;
            press.longPressFired = false;
            press.startX = event.clientX;
            press.startY = event.clientY;
            clearQueueButtonTimer(press);
            if (onLongPress && event.button === 0) {
                const target = event.currentTarget as HTMLElement | null;
                press.timer = setTimeout(() => {
                    press.timer = null;
                    press.longPressReady = true;
                    if (target) {
                        target.style.outline = '2px solid #1976d2';
                    }
                }, QUEUE_LONG_PRESS_MS);
            }
            event.stopPropagation();
        },
        onpointermove: (event: PointerEvent) => {
            if (press.timer === null && !press.longPressReady) return;
            const dx = event.clientX - press.startX;
            const dy = event.clientY - press.startY;
            if (dx * dx + dy * dy > QUEUE_LONG_PRESS_MOVE_TOLERANCE * QUEUE_LONG_PRESS_MOVE_TOLERANCE) {
                clearQueueButtonTimer(press);
                press.longPressReady = false;
                const target = event.currentTarget as HTMLElement | null;
                if (target) {
                    target.style.outline = '';
                }
            }
        },
        onpointerup: (event: PointerEvent) => {
            clearQueueButtonTimer(press);
            const target = event.currentTarget as HTMLElement | null;
            if (target) {
                target.style.outline = '';
            }
            // Run clipboard read inside pointerup so iOS Safari / Firefox treat it as a user gesture.
            if (press.longPressReady && onLongPress) {
                press.longPressReady = false;
                press.longPressFired = true;
                onLongPress();
                event.preventDefault();
                event.stopPropagation();
            }
        },
        onpointerleave: (event: PointerEvent) => {
            clearQueueButtonTimer(press);
            press.longPressReady = false;
            const target = event.currentTarget as HTMLElement | null;
            if (target) {
                target.style.outline = '';
            }
        },
        onpointercancel: (event: PointerEvent) => {
            clearQueueButtonTimer(press);
            press.pointerStarted = false;
            press.longPressReady = false;
            press.longPressFired = false;
            const target = event.currentTarget as HTMLElement | null;
            if (target) {
                target.style.outline = '';
            }
        },
        oncontextmenu: (event: Event) => {
            if (onLongPress) {
                event.preventDefault();
            }
        },
        style: style({
            background: '#fafafa',
            border: '1px solid #333',
            borderRadius: '0',
            boxShadow: '0 2px 5px rgba(0, 0, 0, .16)',
            boxSizing: 'border-box',
            color: '#333',
            cursor: 'pointer',
            display: 'block',
            flexShrink: 0,
            fontFamily: 'inherit',
            margin: '0',
            minWidth: '0',
            padding: '0',
            textAlign: 'center',
            width: px(width),
        }),
    }, children);
};

const heading = (key: string, label: string) => div({
    key,
    style: style({
        alignItems: 'center',
        background: '#333',
        color: '#fff',
        display: 'flex',
        fontSize: px(9),
        fontWeight: '700',
        height: px(20),
        justifyContent: 'center',
        letterSpacing: '.06em',
    }),
}, label);

export const pieceQueueOverlays = ({
    queueState,
    width,
    gap,
    fieldHeight,
    ceilingOffset,
    nextMinoHeight,
    guideLineColor,
    infinitePieceQueue,
    sevenBagGrayEnabled,
    openSettings,
    pasteQueueFromClipboard,
    toggleInfinitePieceQueue,
    toggleSevenBagGray,
    openReplay,
    replayLoaded = false,
    inputAiGuide,
    toggleInputAiGuide,
    inputAiEngine,
    toggleAiEngine,
    statsPanel,
}: {
    queueState: ColdClearMenuQueueState | null;
    width: number;
    gap: number;
    fieldHeight: number;
    ceilingOffset: number;
    nextMinoHeight: number;
    guideLineColor: boolean;
    infinitePieceQueue: boolean;
    sevenBagGrayEnabled: boolean;
    openSettings: (data: { focus: PieceQueueFocus }) => void;
    pasteQueueFromClipboard?: () => void;
    toggleInfinitePieceQueue: () => void;
    toggleSevenBagGray: () => void;
    openReplay: () => void;
    replayLoaded?: boolean;
    inputAiGuide: InputAiGuideView;
    toggleInputAiGuide: () => void;
    inputAiEngine: InputAiEngineView;
    toggleAiEngine: () => void;
    statsPanel?: VNode<{}>;
}) => {
    const hold = queueState?.hold ?? undefined;
    const nexts = queueState?.queue.slice(0, NEXT_COUNT) ?? [];
    const openLabel = i18n.PieceQueue.OpenSettings();
    const compactInfiniteToggle = width < 44;
    // ∞7bagと7bagグレーを2段に積むため、1段あたりの高さに合わせて小さめに取る
    const infiniteCheckboxSize = compactInfiniteToggle ? 9 : 11;
    const infiniteLabelFontSize = Math.max(7, Math.min(9, width * .17));
    const replaySlotHeight = Math.max(24, ceilingOffset - 4);
    const replaySubVisible = replaySlotHeight >= 30;
    const replayMainHeight = replaySubVisible ? replaySlotHeight - REPLAY_SUB_ROW_HEIGHT : replaySlotHeight;
    const replayIconVisible = replayMainHeight >= 22;
    const replayBadgeVisible = replaySlotHeight >= 34 && width >= 54;
    const replayTitle = replayLoaded ? i18n.Replay.ReturnToReplay() : i18n.Replay.OpenMenu();
    const replayMainLabel = replayLoaded ? i18n.Replay.ShortLabel() : i18n.Replay.InputOpenLabel();
    const replaySubLabel = replayLoaded
        ? i18n.Replay.InputOpenLabel()
        : width >= REPLAY_OPEN_FULL_SUB_MIN_WIDTH
            ? i18n.Replay.InputOpenSubFull()
            : i18n.Replay.InputOpenSubShort();
    const replayLaunchSlot = div({
        key: 'piece-queue-replay-slot',
        style: style({
            alignItems: 'center',
            display: 'flex',
            height: px(ceilingOffset),
            justifyContent: 'center',
            left: '0',
            position: 'absolute',
            top: '0',
            width: px(width),
        }),
    }, [button({
        key: 'btn-open-replay-input',
        datatest: 'btn-open-replay-input',
        type: 'button',
        title: replayTitle,
        'aria-label': replayTitle,
        'data-replay-loaded': replayLoaded ? 'true' : 'false',
        onclick: (event: MouseEvent) => {
            openReplay();
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => event.stopPropagation(),
        style: style({
            alignItems: 'stretch',
            background: replayLoaded ? REPLAY_LOADED_BACKGROUND : '#fafafa',
            border: `1px solid ${replayLoaded ? REPLAY_LOADED_ACCENT_COLOR : '#333'}`,
            boxShadow: replayLoaded
                ? `inset 0 2px 0 ${REPLAY_LOADED_ACCENT_COLOR}, 0 2px 5px rgba(0, 0, 0, .16)`
                : '0 2px 5px rgba(0, 0, 0, .16)',
            boxSizing: 'border-box',
            color: replayLoaded ? REPLAY_LOADED_TEXT_COLOR : '#333',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            fontFamily: 'inherit',
            height: px(replaySlotHeight),
            justifyContent: 'center',
            lineHeight: '1',
            margin: '0',
            minWidth: '0',
            overflow: 'hidden',
            padding: '0',
            position: 'relative',
            width: px(width),
        }),
    }, [
        ...(replayBadgeVisible ? [span({
            key: 'btn-open-replay-input-badge',
            'aria-hidden': 'true',
            className: 'notranslate material-icons',
            style: style({
                color: replayLoaded ? REPLAY_LOADED_ACCENT_COLOR : '#757575',
                fontSize: px(9),
                lineHeight: '1',
                pointerEvents: 'none',
                position: 'absolute',
                right: '2px',
                top: '2px',
            }),
        }, 'open_in_new')] : []),
        div({
            key: 'btn-open-replay-input-main',
            style: style({
                alignItems: 'center',
                boxSizing: 'border-box',
                display: 'flex',
                flex: '1 1 auto',
                flexDirection: 'column',
                fontSize: px(Math.max(8, Math.min(10, width * .14))),
                fontWeight: '700',
                gap: '1px',
                justifyContent: 'center',
                minHeight: '0',
                overflow: 'hidden',
                padding: replayLoaded ? '3px 2px 1px' : '2px 2px 1px',
                width: '100%',
            }),
        }, [
            ...(replayIconVisible ? [span({
                key: 'btn-open-replay-input-icon',
                'aria-hidden': 'true',
                className: 'notranslate material-icons',
                style: style({
                    fontSize: px(Math.max(12, Math.min(18, replayMainHeight * .48))),
                    lineHeight: '1',
                }),
            }, replayLoaded ? 'movie' : 'folder_open')] : []),
            span({
                key: 'btn-open-replay-input-label',
                style: style({
                    maxWidth: '100%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                }),
            }, replayMainLabel),
        ]),
        ...(replaySubVisible ? [span({
            key: 'btn-open-replay-input-sub',
            style: style({
                alignItems: 'center',
                background: replayLoaded ? 'rgba(0, 121, 107, .08)' : '#f3f3f3',
                borderTop: `1px dashed ${replayLoaded ? REPLAY_LOADED_DIVIDER_COLOR : '#9e9e9e'}`,
                boxSizing: 'border-box',
                color: replayLoaded ? REPLAY_LOADED_TEXT_COLOR : '#555',
                display: 'flex',
                flex: '0 0 auto',
                fontSize: px(width >= REPLAY_OPEN_FULL_SUB_MIN_WIDTH ? 9 : 8),
                fontWeight: '700',
                height: px(REPLAY_SUB_ROW_HEIGHT),
                justifyContent: 'center',
                lineHeight: '1',
                overflow: 'hidden',
                padding: '0 2px',
                whiteSpace: 'nowrap',
                width: '100%',
            }),
        }, replaySubLabel)] : []),
    ])]);

    const inputGuideStatusText = inputAiGuideStatusText(inputAiGuide);
    const inputGuideTitle = !inputAiGuide.enabled
        ? i18n.ColdClear.InputGuideOff()
        : inputAiGuide.status === 'thinking'
            ? i18n.ColdClear.InputGuideThinking()
            : inputAiGuide.status === 'ready'
                ? i18n.ColdClear.InputGuideReady()
                : inputAiGuide.status === 'unavailable'
                    ? `${i18n.ColdClear.InputGuideUnavailable()}: ${inputGuideStatusText}`
                    : `${i18n.ColdClear.InputGuideLabel()}: ${inputGuideStatusText}`;
    const inputGuideSlotHeight = Math.max(24, ceilingOffset - 4);
    // 下段にエンジン名を出すぶん、ON/OFF ボタンは残りの高さに収める
    const inputGuideHeight = inputGuideSlotHeight - INPUT_AI_ENGINE_ROW_HEIGHT + 1;
    // 低いときはアイコンを外し、スイッチ付きラベルと状態文字の2段だけにする。さらに低ければ状態文字も外す
    // アイコン・スイッチ行・状態文字の 3 段は 42px 未満だと状態文字が欠ける（スマホ縦で約 37px）
    const inputGuideCompact = inputGuideHeight < 42;
    const inputGuideStatusVisible = inputGuideHeight >= 22 && inputGuideStatusText !== '';
    const inputGuideStatusColor = !inputAiGuide.enabled
        ? '#757575'
        : inputAiGuide.status === 'unavailable' ? EDITOR_DANGER_COLOR : EDITOR_ACTIVE_TEXT_COLOR;
    // リプレイ（押すと別画面へ移る）と見分けられるよう、ON/OFFをスイッチと状態文字で示す
    const inputGuideSwitch = span({
        key: 'btn-input-ai-guide-switch',
        style: style({
            background: inputAiGuide.enabled ? EDITOR_ACTIVE_COLOR : '#9e9e9e',
            borderRadius: '5px',
            display: 'inline-block',
            flex: '0 0 auto',
            height: '10px',
            position: 'relative',
            width: '16px',
        }),
    }, [span({
        key: 'btn-input-ai-guide-knob',
        style: style({
            background: '#fff',
            borderRadius: '50%',
            height: '6px',
            left: inputAiGuide.enabled ? '8px' : '2px',
            position: 'absolute',
            top: '2px',
            width: '6px',
        }),
    })]);
    // 下段：いま動いているエンジン。押すと切り替える（AI メニュー・リプレイ解析と共通の設定）
    const engineName = aiEngineDisplayName(inputAiEngine.engine);
    const engineLabel = width >= INPUT_AI_ENGINE_FULL_NAME_MIN_WIDTH[inputAiEngine.engine]
        ? engineName : aiEngineShortName(inputAiEngine.engine);
    const engineTitle = inputAiEngine.switchable
        ? i18n.ColdClear.EngineSwitchAria(engineName) : i18n.ColdClear.EngineCurrent(engineName);
    const engineInactive = !inputAiEngine.switchable || inputAiEngine.busy;
    const inputEngineRow = button({
        key: 'btn-input-ai-engine',
        datatest: 'btn-input-ai-engine',
        type: 'button',
        title: engineTitle,
        'aria-label': engineTitle,
        'aria-disabled': engineInactive ? 'true' : 'false',
        'data-engine': inputAiEngine.engine,
        onclick: (event: MouseEvent) => {
            if (inputAiEngine.switchable) {
                toggleAiEngine();
            }
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => event.stopPropagation(),
        style: style({
            alignItems: 'center', background: '#fafafa', border: '1px solid #333', borderTop: '1px dashed #9e9e9e',
            boxSizing: 'border-box', color: engineInactive ? '#757575' : '#333',
            cursor: inputAiEngine.switchable ? 'pointer' : 'default', display: 'flex', fontFamily: 'inherit',
            fontSize: px(9), fontWeight: '700', gap: '2px', height: px(INPUT_AI_ENGINE_ROW_HEIGHT),
            justifyContent: 'center', lineHeight: '1', margin: '-1px 0 0', minWidth: '0', overflow: 'hidden',
            padding: '0 2px', width: px(width),
        }),
    }, [
        span({
            key: 'btn-input-ai-engine-label',
            style: style({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
        }, engineLabel),
        ...(inputAiEngine.switchable ? [span({
            key: 'btn-input-ai-engine-icon', className: 'notranslate material-icons',
            style: style({
                color: engineInactive ? '#bdbdbd' : EDITOR_ACTIVE_COLOR, fontSize: px(11), lineHeight: '1',
            }),
        }, 'swap_horiz')] : []),
    ]);
    const inputGuideSlot = div({
        key: 'input-ai-guide-slot',
        datatest: 'input-ai-guide-slot',
        style: style({
            alignItems: 'center', display: 'flex', flexDirection: 'column', flexShrink: 0,
            height: px(ceilingOffset), justifyContent: 'center', width: px(width),
        }),
    }, [button({
        key: 'btn-input-ai-guide',
        datatest: 'btn-input-ai-guide',
        type: 'button',
        title: inputGuideTitle,
        'aria-label': inputGuideTitle,
        'aria-pressed': inputAiGuide.enabled ? 'true' : 'false',
        'aria-busy': inputAiGuide.status === 'thinking' ? 'true' : 'false',
        'data-status': inputAiGuide.status,
        'data-reason': inputAiGuide.status === 'unavailable' ? inputAiGuide.reason : undefined,
        onclick: (event: MouseEvent) => {
            toggleInputAiGuide();
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => event.stopPropagation(),
        style: style({
            alignItems: 'center',
            background: inputAiGuide.enabled ? EDITOR_ACTIVE_BACKGROUND : '#fafafa',
            border: '1px solid #333',
            boxShadow: inputAiGuide.enabled
                ? `inset 0 -3px 0 ${EDITOR_ACTIVE_COLOR}, 0 2px 5px rgba(0, 0, 0, .16)`
                : '0 2px 5px rgba(0, 0, 0, .16)',
            boxSizing: 'border-box', color: inputAiGuide.enabled ? EDITOR_ACTIVE_TEXT_COLOR : '#333',
            cursor: 'pointer', display: 'flex', flexDirection: 'column', fontFamily: 'inherit',
            fontSize: px(Math.max(8, Math.min(10, width * .15))), fontWeight: '700',
            gap: px(inputGuideCompact ? 2 : 3), height: px(inputGuideHeight), justifyContent: 'center',
            lineHeight: '1', margin: '0', minWidth: '0', overflow: 'hidden', padding: '2px 2px 4px',
            width: px(width),
        }),
    }, [
        ...(inputGuideCompact ? [] : [span({
            key: 'btn-input-ai-guide-icon', className: 'notranslate material-icons',
            style: style({ fontSize: px(Math.max(13, Math.min(18, ceilingOffset * .3))), lineHeight: '1' }),
        }, 'lightbulb')]),
        div({
            key: 'btn-input-ai-guide-head',
            style: style({ alignItems: 'center', display: 'flex', gap: '3px', justifyContent: 'center' }),
        }, [
            inputGuideSwitch,
            span({ key: 'btn-input-ai-guide-label', style: style({ whiteSpace: 'nowrap' }) },
                i18n.ColdClear.InputGuideLabel()),
        ]),
        span({
            key: 'btn-input-ai-guide-status',
            datatest: 'input-ai-guide-status',
            style: style({
                display: inputGuideStatusVisible ? 'block' : 'none',
                color: inputGuideStatusColor, fontSize: px(Math.max(8, Math.min(10, width * .14))),
                fontWeight: inputAiGuide.enabled ? '700' : '400', maxWidth: '100%', overflow: 'hidden',
                textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }),
        }, inputGuideStatusText),
    ]), inputEngineRow]);

    const holdPanel = div({
        key: 'piece-queue-hold-column',
        style: style({
            alignItems: 'flex-start',
            display: 'flex',
            flexDirection: 'column',
            flex: `0 0 ${px(width)}`,
            boxSizing: 'border-box',
            height: px(fieldHeight),
            marginRight: px(gap),
        }),
    }, [inputGuideSlot, queueButton({
        width,
        key: 'piece-queue-hold',
        datatest: 'piece-queue-hold',
        label: openLabel,
        onclick: () => openSettings({ focus: 'hold' }),
        onLongPress: pasteQueueFromClipboard,
        piece: hold,
        children: [
            heading('piece-queue-hold-heading', i18n.PieceQueue.HoldLabel()),
            mino(hold, width, 'piece-queue-hold-piece', guideLineColor, nextMinoHeight),
        ],
    }), ...(statsPanel === undefined ? [] : [statsPanel])]);

    const infiniteToggle = div({
        key: 'piece-queue-infinite',
        datatest: 'piece-queue-infinite',
        style: style({
            boxSizing: 'border-box', display: 'flex', flexDirection: 'column', flexShrink: 0,
            height: px(INFINITE_TOGGLE_HEIGHT), overflow: 'hidden',
            padding: compactInfiniteToggle ? '1px 0' : '1px 1px',
            width: px(width),
        }),
    }, [button({
        key: 'piece-queue-infinite-checkbox',
        datatest: 'piece-queue-infinite-checkbox',
        type: 'button',
        'aria-label': i18n.EditorUi.InfiniteBag(),
        'aria-pressed': infinitePieceQueue ? 'true' : 'false',
        onclick: (event: MouseEvent) => {
            toggleInfinitePieceQueue();
            event.preventDefault();
            event.stopPropagation();
        },
        onmousedown: (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => {
            event.preventDefault();
            event.stopPropagation();
        },
        style: style({
            alignItems: 'center', background: 'transparent', border: '0', borderRadius: '0',
            boxSizing: 'border-box', color: '#333', cursor: 'pointer', display: 'flex',
            fontFamily: 'inherit', gap: px(compactInfiniteToggle ? 1 : 2), justifyContent: 'center',
            flex: '1 1 0', margin: '0', minHeight: '0', minWidth: '0', padding: '0', width: '100%',
        }),
    }, [
        span({
            key: 'piece-queue-infinite-indicator',
            'aria-hidden': 'true',
            style: style({
                alignItems: 'center', background: infinitePieceQueue ? '#1976d2' : '#fff',
                border: '1px solid #757575', borderRadius: '2px', boxSizing: 'border-box',
                color: '#fff', display: 'flex', flex: '0 0 auto', fontSize: px(9),
                fontWeight: '700', height: px(infiniteCheckboxSize), justifyContent: 'center',
                lineHeight: '1', width: px(infiniteCheckboxSize),
            }),
        }, infinitePieceQueue ? '✓' : ''),
        small({
            key: 'piece-queue-infinite-label',
            datatest: 'piece-queue-infinite-text',
            style: style({
                flex: '0 1 auto', fontSize: px(infiniteLabelFontSize),
                lineHeight: '1', minWidth: '0', whiteSpace: 'nowrap',
            }),
        }, i18n.EditorUi.InfiniteBag()),
    ]), button({
        key: 'piece-queue-seven-bag-gray-checkbox',
        datatest: 'piece-queue-seven-bag-gray-checkbox',
        type: 'button',
        title: i18n.EditorUi.SevenBagGray(),
        'aria-label': i18n.EditorUi.SevenBagGray(),
        'aria-pressed': sevenBagGrayEnabled ? 'true' : 'false',
        'aria-disabled': infinitePieceQueue ? 'false' : 'true',
        disabled: !infinitePieceQueue,
        onclick: (event: MouseEvent) => {
            toggleSevenBagGray();
            event.preventDefault();
            event.stopPropagation();
        },
        onmousedown: (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
        },
        onpointerdown: (event: PointerEvent) => {
            event.preventDefault();
            event.stopPropagation();
        },
        style: style({
            alignItems: 'center', background: 'transparent', border: '0', borderRadius: '0',
            boxSizing: 'border-box', color: '#333',
            cursor: infinitePieceQueue ? 'pointer' : 'default', display: 'flex',
            fontFamily: 'inherit', gap: px(compactInfiniteToggle ? 1 : 2), justifyContent: 'center',
            flex: '1 1 0', margin: '0', minHeight: '0', minWidth: '0',
            opacity: infinitePieceQueue ? 1 : .35, padding: '0', width: '100%',
        }),
    }, [
        span({
            key: 'piece-queue-seven-bag-gray-indicator',
            'aria-hidden': 'true',
            style: style({
                alignItems: 'center', background: sevenBagGrayEnabled ? '#1976d2' : '#fff',
                border: '1px solid #757575', borderRadius: '2px', boxSizing: 'border-box',
                color: '#fff', display: 'flex', flex: '0 0 auto', fontSize: px(9),
                fontWeight: '700', height: px(infiniteCheckboxSize), justifyContent: 'center',
                lineHeight: '1', width: px(infiniteCheckboxSize),
            }),
        }, sevenBagGrayEnabled ? '✓' : ''),
        small({
            key: 'piece-queue-seven-bag-gray-label',
            datatest: 'piece-queue-seven-bag-gray-text',
            style: style({
                flex: '0 1 auto', fontSize: px(infiniteLabelFontSize),
                lineHeight: '1', minWidth: '0', whiteSpace: 'nowrap',
            }),
        }, i18n.EditorUi.SevenBagGray()),
    ]),
    ]);

    const nextRows = Array.from({ length: NEXT_COUNT }).map((_, index) => div({
        key: `piece-queue-next-row-${index}`,
        datatest: `piece-queue-next-${index}`,
        'data-piece': nexts[index] === undefined ? '' : pieceQueuePieceToChar(nexts[index]),
        style: style({
            borderTop: index === 0 ? '0' : '1px solid #e0e0e0',
        }),
    }, [
        mino(nexts[index], width, `piece-queue-next-piece-${index}`, guideLineColor, nextMinoHeight),
        span({
            key: `piece-queue-next-order-${index}`,
            'aria-hidden': 'true',
            style: style({ display: 'none' }),
        }, String(index + 1)),
    ]));

    // NEXT枠は右レールと同じ列の最上部に載せる（列の幅はレール側で決まる）
    const nextPanel = div({
        key: 'piece-queue-next-column',
        style: style({
            alignItems: 'flex-start',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
        }),
    }, [queueButton({
        width,
        key: 'piece-queue-next',
        datatest: 'piece-queue-next',
        label: openLabel,
        onclick: () => openSettings({ focus: 'next' }),
        onLongPress: pasteQueueFromClipboard,
        children: [
            heading('piece-queue-next-heading', i18n.PieceQueue.NextLabel()),
            ...nextRows,
        ],
    }), infiniteToggle]);

    return { holdPanel, nextPanel, replayLaunchSlot };
};
