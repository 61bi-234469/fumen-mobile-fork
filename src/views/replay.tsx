import { h, View } from 'hyperapp';
import { Actions } from '../actions';
import { State } from '../states';
import { i18n } from '../locales/keys';
import { FieldConstants, Piece } from '../lib/enums';
import { CSSProperties } from 'typestyle/lib/types';
import { px, style } from '../lib/types';
import {
    getOpponentPlayerRound,
    getReplayEndFrame,
    getReplayKiller,
    getReplayOpponentGarbage,
    getReplayOpponentPoint,
    getReplayOpponentStats,
    getReplayOpponentVisual,
    getReplaySelfGarbage,
    getReplaySelfPoint,
    getReplayStats,
    getReplaySelfVisual,
    getSelectedRound,
    getSelfPlayerRound,
} from '../actions/replay';
import { canStartReplayAnalysis, getReplayAnalysis } from '../actions/replay_analysis';
import { replayInputGuideMove } from '../actions/cold_clear';
import { availableAiEngines, resolveAiEngine } from '../lib/ai_engine';
import { aiEngineDisplayName } from '../lib/ai_engine_label';
import { analysisMoveCount } from '../lib/cold_clear/replay_analysis';
import { currentEvalBadge, replayAnalysisPanel } from '../components/replay/replay_analysis_panel';
import { replaySide } from '../components/replay/replay_side';
import { replayTransport, TIMELINE_SIDE_RESERVE } from '../components/replay/replay_transport';
import { CONTAINER_SIDE_PADDING, getReplayLayout, REPLAY_WIDE_MAX_WIDTH } from './replay_layout';
import { formatFrameTime, lastPointIndex, ReplayPoint, ReplayStats } from '../lib/ttrm/timeline';
import {
    GarbageEvent, IRField, LockPoint, PlayerRoundIR, ReplayIR, ReplayVisualState, RoundIR,
} from '../lib/ttrm/types';

const ACCENT = '#00796b';
const REPLAY_HEADER_HEIGHT = 40;

// FR-14: 空ユーザ名や doesNotExist は Player N で代替する
// users を省略したリプレイでは、ラウンド内のプレイヤー情報で代替する
const displayName = (ir: ReplayIR, playerId: string): string => {
    let index = ir.meta.users.findIndex(user => user.id === playerId);
    let username = index >= 0 ? ir.meta.users[index].username : '';
    if (index < 0) {
        for (const round of ir.rounds) {
            const roundIndex = round.players.findIndex(player => player.id === playerId);
            if (roundIndex >= 0) {
                index = roundIndex;
                username = round.players[roundIndex].username;
                break;
            }
        }
    }
    if (username === '' || username === 'doesNotExist') {
        return i18n.Replay.DefaultPlayer(index + 1);
    }
    return username;
};

const framesToSeconds = (frames: number): string => (frames / 60).toFixed(1);

const clearLabel = (lock: LockPoint): string => {
    const { lines, spin, perfectClear } = lock.clear;
    if (perfectClear) {
        return 'PC';
    }
    if (lines === 0) {
        return spin !== 'none' ? 'Spin' : '';
    }
    if (lock.piece === Piece.T && spin !== 'none') {
        const suffix = ['S', 'D', 'T'][lines - 1] ?? '';
        return `${spin === 'mini' ? 'Mini ' : ''}TS${suffix}`;
    }
    return ['Single', 'Double', 'Triple', 'Quad'][lines - 1] ?? `${lines} Lines`;
};

const headerIconStyle = style({ color: '#fff', display: 'flex', alignItems: 'center' });

// 「この地点を Edit 画面で開く」は全幅ボタンだと盤面の縦幅を食うので、ヘッダーのアイコンに置く
const headerBar = (state: State, actions: Actions) => (
    <div
        key="replay-navbar"
        style={style({
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: ACCENT,
            color: '#fff',
            flex: 'none',
            gap: px(12),
            padding: '0 12px',
            height: px(REPLAY_HEADER_HEIGHT),
            fontWeight: 'bold',
        })}
    >
        <span
            key="replay-navbar-title"
            style={style({ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })}
        >
            {i18n.Replay.Title()}{state.replay.fileName ? ` — ${state.replay.fileName}` : ''}
        </span>
        <span key="replay-navbar-actions" style={style({ display: 'flex', alignItems: 'center', gap: px(16) })}>
            {state.replay.phase === 'playing' && getSelfPlayerRound(state) !== undefined ? (
                <a
                    href="#"
                    key="btn-replay-open-editor"
                    datatest="btn-replay-open-editor"
                    role="button"
                    title={i18n.Replay.Playing.OpenInEditor()}
                    aria-label={i18n.Replay.Playing.OpenInEditor()}
                    style={headerIconStyle}
                    onclick={(e: MouseEvent) => {
                        e.preventDefault();
                        actions.openReplayInEditor();
                    }}
                >
                    <i className="material-icons">edit</i>
                </a>
            ) : undefined}
            <a
                href="#"
                key="btn-replay-close"
                datatest="btn-replay-close"
                style={headerIconStyle}
                onclick={(e: MouseEvent) => {
                    e.preventDefault();
                    // 再生クロックを止めてから離れる（P2 §3-5 の明示停止経路）
                    actions.closeReplayScreen();
                }}
            >
                <i className="material-icons">close</i>
            </a>
        </span>
    </div>
);

const toolbarButtonStyle = style({
    color: '#555', fontSize: px(11), padding: '0 6px', textTransform: 'none', whiteSpace: 'nowrap',
});

// 1 行に収めるため、幅が足りなければ選択欄のほうを縮める（選択中の文字は切れて見える）
const toolbarSelectStyle = style({
    border: '1px solid #ccc',
    borderRadius: px(4),
    display: 'block',
    flex: '0 1 auto',
    fontSize: px(12),
    height: px(28),
    maxWidth: px(220),
    minWidth: px(56),
    padding: '0 4px',
    width: 'auto',
});

const roundOptionLabel = (round: RoundIR, selfId: string | null): string => {
    if (round.status !== 'ok') {
        return `R${round.index + 1} ${i18n.Replay.Select.Unplayable()}`;
    }
    const result = selfId === null || round.result.winnerId === null ? '—'
        : round.result.winnerId === selfId ? i18n.Replay.Select.Win() : i18n.Replay.Select.Lose();
    const selfPlayer = round.players.find(player => player.id === selfId);
    const stats = selfPlayer !== undefined
        ? ` · ${i18n.Replay.Select.RoundStats(selfPlayer.locks.length, framesToSeconds(selfPlayer.terminal.frame))}`
        : '';
    return `R${round.index + 1} ${result}${stats}`;
};

const aiGhostStatusText = (guide: State['coldClear']['inputGuide']): string => {
    if (!guide.enabled) {
        return i18n.ColdClear.InputGuideStatus.Off();
    }
    switch (guide.status) {
    case 'thinking':
        return i18n.ColdClear.InputGuideStatus.Thinking();
    case 'ready':
        return i18n.ColdClear.InputGuideStatus.Ready();
    case 'unavailable':
        return guide.reason === 'engineError' ? i18n.ColdClear.InputGuideStatus.EngineError()
            : guide.reason === 'noMove' ? i18n.ColdClear.InputGuideStatus.NoMove()
                : i18n.Replay.Playing.AiGhostUnavailable();
    default:
        return i18n.ColdClear.InputGuideStatus.Waiting();
    }
};

// 状態表示に出うる文言をすべて列挙する。ON/OFF や計算中→表示中で幅が変わると、
// 中央寄せのツールバー全体が横に揺れるので、候補を同じグリッドセルに不可視で重ね、
// 最長の文言の幅を常に確保する。
const aiGhostStatusCandidates = (): string[] => {
    const statuses = [
        i18n.ColdClear.InputGuideStatus.Waiting(),
        i18n.ColdClear.InputGuideStatus.Thinking(),
        i18n.ColdClear.InputGuideStatus.Ready(),
        i18n.ColdClear.InputGuideStatus.EngineError(),
        i18n.ColdClear.InputGuideStatus.NoMove(),
        i18n.Replay.Playing.AiGhostUnavailable(),
    ];
    const enabledTexts = availableAiEngines().map(aiEngineDisplayName)
        .reduce<string[]>((texts, engineName) => texts.concat(
            statuses.map(status => `${engineName} · ${status}`)), []);
    return [i18n.ColdClear.InputGuideStatus.Off(), ...enabledTexts];
};

// INPUT の AI ガイドと同じ設定を切り替える。ON の間は自陣（左側）の盤面に最善手を重ねる
// compact（スマホ）では状態の文言を出さずツールチップへ回し、ツールバーを 1 行に収める
const aiGhostToggle = (state: State, actions: Actions, compact: boolean) => {
    const guide = state.coldClear.inputGuide;
    const enabled = guide.enabled;
    const engineName = aiEngineDisplayName(resolveAiEngine(state.coldClear.engine));
    const statusText = enabled ? `${engineName} · ${aiGhostStatusText(guide)}` : aiGhostStatusText(guide);
    const action = enabled ? i18n.Replay.Playing.AiGhostOff() : i18n.Replay.Playing.AiGhostOn();
    const title = compact ? `${action} (${statusText})` : action;
    return (
        <a
            href="#"
            key="btn-replay-ai-guide"
            datatest="btn-replay-ai-guide"
            className="btn-flat"
            role="button"
            title={title}
            aria-label={title}
            aria-pressed={enabled ? 'true' : 'false'}
            aria-busy={guide.status === 'thinking' ? 'true' : 'false'}
            data-status={guide.status}
            data-engine={resolveAiEngine(state.coldClear.engine)}
            style={style({
                ...toolbarButtonStyle,
                alignItems: 'center',
                background: enabled ? '#e0f2f1' : 'transparent',
                borderRadius: px(4),
                color: enabled ? '#00695c' : '#555',
                display: 'inline-flex',
                flex: 'none',
                gap: px(4),
            })}
            onclick={(e: MouseEvent) => {
                e.preventDefault();
                actions.toggleInputAiGuide();
            }}
        >
            <span
                key="btn-replay-ai-guide-switch"
                style={style({
                    background: enabled ? ACCENT : '#9e9e9e',
                    borderRadius: px(5),
                    display: 'inline-block',
                    height: px(10),
                    position: 'relative',
                    width: px(16),
                })}
            >
                <span
                    key="btn-replay-ai-guide-knob"
                    style={style({
                        background: '#fff',
                        borderRadius: '50%',
                        height: px(6),
                        left: px(enabled ? 8 : 2),
                        position: 'absolute',
                        top: px(2),
                        width: px(6),
                    })}
                />
            </span>
            {i18n.Replay.Playing.AiGhost()}
            {compact ? undefined : <span
                key="btn-replay-ai-guide-status-slot"
                style={style({ display: 'inline-grid', fontSize: px(10), textAlign: 'left' })}
            >
                {aiGhostStatusCandidates().map((candidate, index) => (
                    <span
                        key={`btn-replay-ai-guide-status-sizer-${index}`}
                        aria-hidden="true"
                        style={style({ gridArea: '1 / 1', visibility: 'hidden', whiteSpace: 'nowrap' })}
                    >
                        {candidate}
                    </span>
                ))}
                <span
                    key="btn-replay-ai-guide-status"
                    datatest="replay-ai-guide-status"
                    style={style({
                        color: enabled ? '#00796b' : '#9e9e9e', gridArea: '1 / 1', whiteSpace: 'nowrap',
                    })}
                >
                    {statusText}
                </span>
            </span>}
        </a>
    );
};

const REPLAY_FILE_INPUT_ID = 'replay-file-input';

const menuItemStyle = (color: string = '#333') => style({
    color,
    alignItems: 'center',
    cursor: 'pointer',
    display: 'flex',
    fontSize: px(13),
    gap: px(8),
    lineHeight: px(20),
    padding: '8px 14px',
    whiteSpace: 'nowrap',
});

const menuItem = (
    keyName: string, icon: string, label: string, onclick: () => void,
    extra: { color?: string, pressed?: boolean, title?: string, locked?: boolean } = {},
) => (
    <a
        href="#"
        key={keyName}
        datatest={keyName}
        role="menuitem"
        title={extra.title}
        aria-pressed={extra.pressed === undefined ? undefined : extra.pressed ? 'true' : 'false'}
        data-locked={extra.locked === undefined ? undefined : extra.locked ? 'true' : 'false'}
        style={menuItemStyle(extra.color)}
        onclick={(e: MouseEvent) => {
            e.preventDefault();
            onclick();
        }}
    >
        <i className="material-icons" style={style({ fontSize: px(18) })}>{icon}</i>
        {label}
    </a>
);

// 頻度の低い操作（取り込み直し・相手の表示・端点ロック・クリア）をまとめる
const replayMenu = (state: State, actions: Actions) => {
    const menu = state.replay.view.menu;
    const playing = state.replay.phase === 'playing';
    const locked = state.replay.endpointJumpLocked;
    return (
        <span key="replay-menu-anchor" style={style({ flex: 'none', position: 'relative' })}>
            <a
                href="#"
                key="btn-replay-menu"
                datatest="btn-replay-menu"
                className="btn-flat"
                role="button"
                title={i18n.Replay.Playing.MoreActions()}
                aria-label={i18n.Replay.Playing.MoreActions()}
                aria-haspopup="menu"
                aria-expanded={menu !== undefined ? 'true' : 'false'}
                style={style({ ...toolbarButtonStyle, display: 'flex', alignItems: 'center', padding: '0 2px' })}
                onclick={(e: MouseEvent) => {
                    e.preventDefault();
                    actions.toggleReplayMenu();
                }}
            >
                <i className="material-icons">more_vert</i>
            </a>
            {menu !== undefined ? (
                <div
                    key="replay-menu-backdrop"
                    style={style({ inset: '0', position: 'fixed', zIndex: 30 })}
                    onclick={() => actions.closeReplayMenu()}
                />
            ) : undefined}
            {menu !== undefined ? (
                <div
                    key="replay-menu"
                    datatest="replay-menu"
                    role="menu"
                    style={style({
                        background: '#fff',
                        borderRadius: px(6),
                        boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
                        padding: '4px 0',
                        position: 'absolute',
                        right: px(0),
                        textAlign: 'left',
                        top: px(32),
                        zIndex: 31,
                    })}
                >
                    <label
                        key="btn-replay-menu-open-file"
                        datatest="btn-replay-menu-open-file"
                        role="menuitem"
                        for={REPLAY_FILE_INPUT_ID}
                        style={menuItemStyle()}
                        onclick={() => actions.closeReplayMenu()}
                    >
                        <i className="material-icons" style={style({ fontSize: px(18) })}>folder_open</i>
                        {i18n.Replay.Import.Button()}
                    </label>
                    {menuItem(
                        'btn-replay-toggle-opponent',
                        state.replay.view.showOpponent ? 'visibility_off' : 'visibility',
                        state.replay.view.showOpponent
                            ? i18n.Replay.Playing.HideOpponent() : i18n.Replay.Playing.ShowOpponent(),
                        () => {
                            actions.closeReplayMenu();
                            actions.toggleReplayOpponent();
                        })}
                    {playing ? menuItem(
                        'btn-replay-endpoint-lock',
                        locked ? 'lock' : 'lock_open',
                        locked ? i18n.Replay.Playing.UnlockEndpoints() : i18n.Replay.Playing.LockEndpoints(),
                        () => {
                            actions.closeReplayMenu();
                            actions.toggleReplayEndpointJumpLock();
                        },
                        { locked, pressed: locked, color: locked ? '#1565c0' : undefined },
                    ) : undefined}
                    {state.replay.ir !== undefined ? menuItem(
                        'btn-replay-reset',
                        'delete_outline',
                        menu === 'confirmReset' ? i18n.Replay.Import.ConfirmClear() : i18n.Replay.Import.Clear(),
                        () => {
                            if (menu === 'confirmReset') {
                                actions.resetReplayImport();
                            } else {
                                actions.requestReplayReset();
                            }
                        },
                        {
                            color: '#b3261e',
                            title: i18n.Replay.Select.ParseTime(state.replay.ir.meta.parseMs),
                        },
                    ) : undefined}
                </div>
            ) : undefined}
        </span>
    );
};

// ラウンド・自陣・入れ替え・AI ゴーストを 1 行にまとめ、残りは ⋮ メニューへ逃がす。
// ファイル入力は読み込み前後で同じ要素を使い、読み込み前だけボタンを見せる。
const replayToolbar = (state: State, actions: Actions) => {
    const ir = state.replay.ir;
    const playing = state.replay.phase === 'playing' && ir !== undefined;
    const round = playing ? getSelectedRound(state) : undefined;
    const selfId = state.replay.selection.selfPlayerId;
    const opponent = playing ? getOpponentPlayerRound(state) : undefined;
    const compact = getReplayLayout(state, false).mode === 'narrow';

    return (
        <div
            key="replay-toolbar"
            datatest="replay-toolbar"
            style={style({
                alignItems: 'center',
                display: 'flex',
                flex: 'none',
                flexWrap: 'nowrap',
                gap: px(6),
                justifyContent: 'center',
                margin: '0 auto',
                maxWidth: px(REPLAY_WIDE_MAX_WIDTH),
                padding: '6px 12px 0',
                width: '100%',
            })}
        >
            <input
                key="replay-file-input"
                datatest="replay-file-input"
                id={REPLAY_FILE_INPUT_ID}
                type="file"
                accept=".ttrm,application/json"
                style={style({ display: 'none' })}
                onchange={(e: Event) => {
                    const target = e.target as HTMLInputElement;
                    if (target.files !== null && target.files.length > 0) {
                        actions.importTtrmFile({ file: target.files[0] });
                    }
                    target.value = '';
                }}
            />
            {ir === undefined ? (
                <label
                    key="replay-file-label"
                    datatest="replay-file-label"
                    className="btn-small"
                    for={REPLAY_FILE_INPUT_ID}
                    style={style({ backgroundColor: ACCENT, flex: 'none', textTransform: 'none' })}
                >
                    {i18n.Replay.Import.Button()}
                </label>
            ) : undefined}

            {ir !== undefined && round !== undefined ? (
                <select
                    key="replay-round-select"
                    datatest="replay-round-select"
                    aria-label={i18n.Replay.Select.Rounds()}
                    value={String(round.index)}
                    style={toolbarSelectStyle}
                    onchange={(e: Event) => {
                        const target = e.target as HTMLSelectElement;
                        // フォーカスが残ると矢印キー・Space が手番送りではなく選択の変更になる
                        target.blur();
                        actions.selectReplayRound({ roundIndex: Number(target.value) });
                    }}
                >
                    {ir.rounds.map(item => (
                        <option
                            key={`replay-round-${item.index}`}
                            datatest={`replay-round-${item.index}`}
                            value={String(item.index)}
                            disabled={item.status !== 'ok'}
                        >
                            {roundOptionLabel(item, selfId)}
                        </option>
                    ))}
                </select>
            ) : undefined}

            {ir !== undefined && round !== undefined ? (
                <select
                    key="replay-self-select"
                    datatest="replay-self-select"
                    aria-label={i18n.Replay.Select.SelfPlayer()}
                    value={selfId ?? ''}
                    style={toolbarSelectStyle}
                    onchange={(e: Event) => {
                        const target = e.target as HTMLSelectElement;
                        target.blur();
                        actions.selectReplaySelfPlayer({ playerId: target.value });
                    }}
                >
                    {round.players.map(player => (
                        <option
                            key={`replay-self-player-${player.id}`}
                            datatest={`replay-self-player-${player.id}`}
                            value={player.id}
                        >
                            {/* 狭い画面では選択欄が縮んで名前が切れるので、接頭辞を省く（aria-label で補う） */}
                            {compact ? displayName(ir, player.id)
                                : `${i18n.Replay.Playing.Self()}: ${displayName(ir, player.id)}`}
                        </option>
                    ))}
                </select>
            ) : undefined}

            {opponent !== undefined ? (
                <a
                    href="#"
                    key="btn-replay-swap-sides"
                    datatest="btn-replay-swap-sides"
                    className="btn-flat"
                    role="button"
                    title={i18n.Replay.Playing.Swap()}
                    aria-label={i18n.Replay.Playing.Swap()}
                    style={style({ ...toolbarButtonStyle, flex: 'none', fontSize: px(14) })}
                    onclick={(e: MouseEvent) => {
                        e.preventDefault();
                        actions.swapReplaySides();
                    }}
                >
                    ⇄
                </a>
            ) : undefined}
            {aiGhostToggle(state, actions, compact)}
            {replayMenu(state, actions)}
        </div>
    );
};

// 読み込み前・解析中・失敗時も盤面は出しておく。ファイルを渡せばこの場所が
// そのまま 1 ラウンド目の再生画面に置き換わる。
const EMPTY_FIELD: IRField = Array.from(
    { length: FieldConstants.Width * FieldConstants.Height }, () => Piece.Empty);

const EMPTY_POINT: ReplayPoint = {
    kind: 'initial',
    index: 0,
    frame: 0,
    field: EMPTY_FIELD,
    hold: null,
    current: null,
    next: [],
    clippedRowCount: 0,
};

const EMPTY_VISUAL: ReplayVisualState = {
    frame: 0,
    field: EMPTY_FIELD,
    sourceHeight: FieldConstants.Height,
    clippedRowCount: 0,
    hold: null,
    current: null,
    next: [],
};

const EMPTY_STATS: ReplayStats = {
    placed: 0,
    totalLocks: 0,
    frame: 0,
    seconds: 0,
    pps: 0,
    apm: 0,
    app: 0,
    vs: 0,
    area: 0,
    b2b: 0,
    ren: 0,
    attack: 0,
    garbageCleared: 0,
    gauge: 0,
    tanked: 0,
};

const emptyStatus = (state: State) => {
    if (state.replay.phase === 'parsing') {
        return (
            <div
                key="replay-parsing-phase"
                datatest="replay-parsing-phase"
                style={style({
                    alignItems: 'center', display: 'flex', gap: px(8), justifyContent: 'center', margin: '4px 0',
                })}
            >
                <div
                    key="spinner"
                    className="preloader-wrapper small active"
                    style={style({ height: px(20), width: px(20) })}
                >
                    <div className="spinner-layer spinner-teal-only">
                        <div className="circle-clipper left"><div className="circle" /></div>
                        <div className="gap-patch"><div className="circle" /></div>
                        <div className="circle-clipper right"><div className="circle" /></div>
                    </div>
                </div>
                <span key="parsing-text">{i18n.Replay.Parsing()}</span>
            </div>
        );
    }
    if (state.replay.phase === 'failed' && state.replay.error !== undefined) {
        return (
            <div
                key="replay-error"
                datatest="replay-error"
                style={style({
                    border: '1px solid #b3261e',
                    borderRadius: px(6),
                    color: '#b3261e',
                    margin: '0 auto 8px',
                    maxWidth: px(480),
                    padding: '6px 12px',
                    textAlign: 'left',
                })}
            >
                <div style={style({ fontWeight: 'bold' })}>{i18n.Replay.Error.Title()}</div>
                <div style={style({ fontSize: px(12), marginTop: px(2) })}>
                    [{state.replay.error.stage}] {state.replay.error.message}
                </div>
            </div>
        );
    }
    return (
        <div key="replay-import-hint" style={style({ color: '#777', fontSize: px(12), margin: '4px 0' })}>
            <div key="import-prompt">{i18n.Replay.Import.Prompt()}</div>
        </div>
    );
};

const emptyStage = (state: State) => {
    const layout = getReplayLayout(state, state.replay.view.showOpponent);
    const isWide = layout.mode === 'wide';
    const guideLineColor = state.fumen.guideLineColor;
    return (
        <div
            key="replay-import-phase"
            datatest="replay-import-phase"
            style={style({
                margin: '0 auto',
                maxWidth: px(layout.containerMaxWidth),
                padding: '8px 16px 12px',
                textAlign: 'center',
            })}
        >
            {emptyStatus(state)}
            <div
                key="board-row"
                style={style({
                    alignItems: 'flex-start',
                    display: 'flex',
                    gap: px(isWide ? 24 : 8),
                    justifyContent: 'center',
                })}
            >
                {replaySide({
                    guideLineColor,
                    variant: 'self',
                    size: 'full',
                    point: EMPTY_POINT,
                    visual: EMPTY_VISUAL,
                    blockSize: layout.blockSize,
                    label: i18n.Replay.Playing.Self(),
                    counterText: '—',
                    queueWidth: layout.queueWidth,
                    stats: EMPTY_STATS,
                })}
                {layout.showOpponent ? replaySide({
                    guideLineColor,
                    variant: 'opponent',
                    size: isWide ? 'full' : 'compact',
                    point: EMPTY_POINT,
                    visual: EMPTY_VISUAL,
                    blockSize: layout.opponentBlockSize,
                    label: i18n.Replay.Playing.Opponent(),
                    counterText: '—',
                    queueWidth: layout.queueWidth,
                    stats: EMPTY_STATS,
                }) : undefined}
            </div>
        </div>
    );
};

// ポイントの表示ラベル。「開始」→「手番 1..L」→「終了」（§7-4）。
// 終了理由は長く、手番欄が折り返して下の要素を押し下げるので、結果行（resultRow）に出す。
// 手番は「これから確定する手番」を指す。手番送りで止めた側は停止 index をそのまま、
// フリーカーソル側は確定済み + 1（＝いま落ちているミノ）を出すので、停止と再生で数字が連続する。
const pointCounterText = (
    player: PlayerRoundIR, point: ReplayPoint, parked: boolean, frame: number,
): string => {
    const total = player.locks.length;
    if (point.kind === 'terminal') {
        return i18n.Replay.Playing.Terminal();
    }
    // 開始地点そのもの（手番送りで止めた、または先頭へシークした）は「開始」のまま
    if (point.kind === 'initial' && (parked || total === 0 || frame <= 0)) {
        return i18n.Replay.Playing.Start();
    }
    const turn = point.kind === 'initial' ? 1
        : parked ? point.index
        : Math.min(total, point.index + 1);
    return `${turn} / ${total}`;
};

// FR-41 の直近イベント。受信は必ず被弾か相殺に解決されるが、直近 1 件の表示では
// 「いま何が起きたか」を示すため 3 種とも出す。
const recentGarbageText = (event: GarbageEvent): string => {
    if (event.kind === 'tank') {
        return i18n.Replay.Playing.GarbageTank(event.amount);
    }
    if (event.kind === 'cancel') {
        return i18n.Replay.Playing.GarbageCancel(event.amount);
    }
    return i18n.Replay.Playing.GarbageReceive(event.amount);
};

// 決着の結果行。中身は自陣の終端でだけ出すが、高さは常に確保しておく。
// 決着の瞬間に行が差し込まれると、解析パネル以下が押し下げられて画面が跳ねる。
const RESULT_ROW_HEIGHT = 24;

// 再現不可のラウンドは選べないので飛ばす
const nextPlayableRoundIndex = (ir: ReplayIR, currentIndex: number): number | undefined => {
    const index = ir.rounds.findIndex((round, i) => currentIndex < i
        && round.status === 'ok' && 0 < round.players.length);
    return index >= 0 ? index : undefined;
};

interface ResultRowProps {
    state: State;
    actions: Actions;
    round: RoundIR;
    player: PlayerRoundIR;
    opponent: PlayerRoundIR | undefined;
    terminal: boolean;
    // wide では情報行の右に並べる（左寄せ・余白なし）
    inline: boolean;
}

const resultRow = ({ state, actions, round, player, opponent, terminal, inline }: ResultRowProps) => {
    const content = (() => {
        if (!terminal) {
            return undefined;
        }
        const { winnerId } = round.result;
        const outcome = winnerId === null ? undefined : winnerId === player.id ? 'win' : 'lose';
        const killer = outcome === 'lose' ? getReplayKiller(state) : undefined;
        const nextRoundIndex = nextPlayableRoundIndex(state.replay.ir!, state.replay.selection.roundIndex);
        const ellipsis: CSSProperties = {
            minWidth: px(0), overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        };

        const chip = outcome !== undefined ? (
            <span
                key="replay-result-outcome"
                datatest="replay-result-outcome"
                data-outcome={outcome}
                title={player.terminal.reason}
                style={style({
                    background: outcome === 'win' ? ACCENT : '#b3261e',
                    borderRadius: px(3),
                    color: '#fff',
                    flex: 'none',
                    fontWeight: 'bold',
                    padding: '0 6px',
                })}
            >
                {outcome === 'win' ? i18n.Replay.Select.Win() : i18n.Replay.Select.Lose()}
            </span>
        ) : undefined;

        // 負け: 死因の攻撃（押すとその地点へ跳ぶ）か、特定できなければ理由（§7-4 / FR-45）。
        // 勝ち: 相手の終了理由。どちらも長いので 1 行に省略し、全文は title に残す。
        let detail;
        if (outcome === 'lose' && killer !== undefined) {
            const killerFrame = killer.senderFrame ?? killer.frame;
            const text = i18n.Replay.Playing.KillerGarbage(formatFrameTime(killerFrame), killer.amount,
                                                           killer.column + 1);
            detail = (
                <a
                    href="#"
                    key="btn-replay-killer-seek"
                    datatest="btn-replay-killer-seek"
                    title={`${i18n.Replay.Playing.Killer()}: ${text} — ${i18n.Replay.Playing.KillerSeek()}`}
                    style={style({ ...ellipsis, color: '#b3261e', textDecoration: 'underline dotted' })}
                    onclick={(e: MouseEvent) => {
                        e.preventDefault();
                        // V-01 の共通フレーム軸により、相手の攻撃フレームへそのまま跳べる
                        actions.seekReplayFrame({ frame: killerFrame });
                    }}
                >
                    ▸ {text}
                </a>
            );
        } else {
            const text = outcome === 'lose' ? `${i18n.Replay.Playing.Killer()}: ${player.terminal.reason}`
                : outcome === 'win' && opponent !== undefined && opponent.terminal.reason !== 'winner'
                    ? i18n.Replay.Playing.OpponentEnded(opponent.terminal.reason)
                    : outcome === undefined ? player.terminal.reason : '';
            detail = text !== '' ? (
                <span
                    key="replay-result-reason"
                    title={text}
                    style={style({ ...ellipsis, color: outcome === 'lose' ? '#b3261e' : '#555' })}
                >
                    {text}
                </span>
            ) : undefined;
        }

        return [
            <span
                key="replay-result-summary"
                datatest={outcome === 'lose' ? 'replay-killer' : 'replay-result-summary'}
                style={style({
                    alignItems: 'center', display: 'flex', flex: '0 1 auto', gap: px(6), minWidth: px(0),
                })}
            >
                {chip}
                {detail}
            </span>,
            nextRoundIndex !== undefined ? (
                <a
                    href="#"
                    key="btn-replay-next-round"
                    datatest="btn-replay-next-round"
                    className="btn-flat"
                    style={style({
                        alignItems: 'center',
                        border: `1px solid ${ACCENT}`,
                        borderRadius: px(4),
                        color: ACCENT,
                        display: 'inline-flex',
                        flex: 'none',
                        fontSize: px(12),
                        gap: px(2),
                        height: px(22),
                        lineHeight: px(22),
                        padding: '0 4px 0 8px',
                        textTransform: 'none',
                    })}
                    onclick={(e: MouseEvent) => {
                        e.preventDefault();
                        actions.selectReplayRound({ roundIndex: nextRoundIndex });
                    }}
                >
                    {i18n.Replay.Playing.NextRound()}
                    <i className="material-icons" style={style({ fontSize: px(18) })}>skip_next</i>
                </a>
            ) : undefined,
        ];
    })();

    return (
        <div
            key="replay-result-row"
            datatest="replay-result-row"
            style={style({
                alignItems: 'center',
                display: 'flex',
                fontSize: px(12),
                gap: px(10),
                height: px(RESULT_ROW_HEIGHT),
                justifyContent: inline ? 'flex-start' : 'center',
                minWidth: px(0),
            })}
        >
            {content}
        </div>
    );
};

const playingPhase = (state: State, actions: Actions) => {
    const ir = state.replay.ir!;
    const player = getSelfPlayerRound(state)!;
    const round = getSelectedRound(state)!;
    const opponent = getOpponentPlayerRound(state);
    const selfPoint = getReplaySelfPoint(state)!;
    const opponentPoint = getReplayOpponentPoint(state);
    const selfVisual = getReplaySelfVisual(state)!;
    const opponentVisual = getReplayOpponentVisual(state);
    const stats = getReplayStats(state)!;
    const opponentStats = getReplayOpponentStats(state);
    const lock = selfPoint.kind === 'lock' ? player.locks[selfPoint.index - 1] : undefined;
    const opponentLock = opponent !== undefined && opponentPoint !== undefined
        && opponentPoint.kind === 'lock'
        ? opponent.locks[opponentPoint.index - 1] : undefined;
    const guideLineColor = state.fumen.guideLineColor;

    // ガベージ情報は常時表示する。Replay→INPUT切り出しの内容とも独立している。
    const selfGarbage = getReplaySelfGarbage(state);
    const opponentGarbage = getReplayOpponentGarbage(state);

    // レイアウトは state に持たず毎描画で導出する。幅が足りなければ相手は描かれない（§3-6）。
    const layout = getReplayLayout(
        state, state.replay.view.showOpponent && opponentPoint !== undefined);
    const showOpponent = layout.showOpponent && opponentPoint !== undefined;
    const isWide = layout.mode === 'wide';

    const basisPointIndex = state.replay.cursor.selfIndex;
    const analysis = getReplayAnalysis(state);
    const evalBadge = analysis !== undefined
        ? currentEvalBadge(analysis.moves, state.replay.cursor.selfIndex) : undefined;
    // タイムラインは左右に時刻を置くぶん狭い。評価グラフもこの幅に揃える
    const timelineWidth = layout.containerMaxWidth - CONTAINER_SIDE_PADDING * 2 - TIMELINE_SIDE_RESERVE * 2;
    // 手番停止（接地直前）は常に自陣側だけに適用する。
    const selfParked = state.replay.cursor.turnStop;
    const opponentParked = false;

    const terminal = selfPoint.kind === 'terminal';
    // 手番・攻撃/ゲージ・直近のガベージ・手の評価を 1 行にまとめる。
    // 時刻はタイムラインの両端に出すので、ここには置かない
    const infoRow = (
        <div
            key="replay-info-row"
            datatest="replay-info-row"
            style={style({
                alignItems: 'baseline',
                color: '#555',
                columnGap: px(10),
                display: 'flex',
                flexWrap: 'wrap',
                fontSize: px(12),
                justifyContent: 'center',
                margin: isWide ? '0' : '6px 0 4px',
                rowGap: px(2),
            })}
        >
            <span key="replay-lock-counter" datatest="replay-lock-counter">
                <span key="lock-label" style={style({ color: '#777' })}>
                    {i18n.Replay.Playing.LockLabel()}
                </span>
                {' '}
                <span key="lock-value" style={style({ color: '#222', fontSize: px(13), fontWeight: 'bold' })}>
                    {pointCounterText(player, selfPoint, selfParked, state.replay.cursor.frame)}
                </span>
            </span>
            <span
                key="replay-stats"
                datatest="replay-stats"
                style={style({ display: 'inline-flex', gap: px(8) })}
            >
                <span key="stat-attack">↑ {stats.attack}</span>
                {/* ☢ は TETR.IO の集計ではなくエンジン基準であることを示す印（§3-8） */}
                <span key="stat-gauge" datatest="replay-stat-gauge">☢ {stats.gauge}</span>
                <span key="stat-tanked" datatest="replay-stat-tanked">☢↓ {stats.tanked}</span>
            </span>
            {selfGarbage !== undefined && selfGarbage.recent !== undefined ? (
                <span
                    key="replay-garbage-recent"
                    datatest="replay-garbage-recent"
                    style={style({ color: '#b3261e' })}
                >
                    {recentGarbageText(selfGarbage.recent)}
                </span>
            ) : undefined}
            {evalBadge !== undefined ? (
                <span
                    key="replay-current-eval"
                    datatest="replay-current-eval"
                    data-tone={evalBadge.tone}
                    title={evalBadge.title}
                    style={style({
                        background: evalBadge.tone === 'best' ? '#e0f2f1'
                            : evalBadge.tone === 'loss' ? '#fdecea' : '#eeeeee',
                        borderRadius: px(4),
                        color: evalBadge.tone === 'best' ? '#00695c'
                            : evalBadge.tone === 'loss' ? '#b3261e' : '#616161',
                        padding: '0 5px',
                    })}
                >
                    {evalBadge.text}
                </span>
            ) : undefined}
        </div>
    );

    return (
        <div
            key="replay-playing-phase"
            datatest="replay-playing-phase"
            style={style({
                display: 'flex',
                flex: '1 0 auto',
                flexDirection: 'column',
                margin: '0 auto',
                maxWidth: px(layout.containerMaxWidth),
                padding: `8px ${CONTAINER_SIDE_PADDING}px 0`,
                textAlign: 'center',
                width: '100%',
            })}
        >
            <div
                key="board-row"
                style={style({
                    alignItems: 'flex-start',
                    display: 'flex',
                    gap: px(isWide ? 24 : 8),
                    justifyContent: 'center',
                })}
            >
                {replaySide({
                    guideLineColor,
                    stats,
                    variant: 'self',
                    size: 'full',
                    point: selfPoint,
                    visual: selfVisual,
                    blockSize: layout.blockSize,
                    label: i18n.Replay.Playing.Self(),
                    counterText: pointCounterText(player, selfPoint, selfParked, state.replay.cursor.frame),
                    // PC は 2 盤面が対等なので、どちらの側かはプレイヤー名で示す（§3-6-2）
                    heading: isWide ? displayName(ir, player.id) : undefined,
                    garbage: selfGarbage,
                    queueWidth: layout.queueWidth,
                    clearText: lock !== undefined && clearLabel(lock) !== ''
                        ? clearLabel(lock) : undefined,
                    aiGuide: replayInputGuideMove(state),
                })}
                {showOpponent && opponentPoint !== undefined && opponentVisual !== undefined
                    && opponentStats !== undefined ? replaySide({
                        guideLineColor,
                        variant: 'opponent',
                        size: isWide ? 'full' : 'compact',
                        point: opponentPoint,
                        visual: opponentVisual,
                        blockSize: layout.opponentBlockSize,
                        label: i18n.Replay.Playing.Opponent(),
                        counterText: pointCounterText(
                            opponent!, opponentPoint, opponentParked, state.replay.cursor.frame),
                        heading: isWide ? displayName(ir, opponent!.id) : undefined,
                        garbage: opponentGarbage,
                        queueWidth: layout.queueWidth,
                        stats: opponentStats,
                        clearText: opponentLock !== undefined && clearLabel(opponentLock) !== ''
                            ? clearLabel(opponentLock) : undefined,
                    }) : undefined}
            </div>

            {/* 結果行は高さを常に確保する。wide は横幅に余裕があるので情報行の右に並べ、
                縦の予約を増やさない。中央の情報行が左右へずれないよう 3 列のグリッドに置く */}
            {isWide ? (
                <div
                    key="replay-info-line"
                    style={style({
                        alignItems: 'center',
                        columnGap: px(16),
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
                        margin: '6px 0 4px',
                    })}
                >
                    <span key="replay-info-line-spacer" />
                    {infoRow}
                    {resultRow({ state, actions, round, player, opponent, terminal, inline: true })}
                </div>
            ) : [
                infoRow,
                resultRow({ state, actions, round, player, opponent, terminal, inline: false }),
            ]}

            {/* 手評価グラフはタイムラインと同じ横幅・同じフレーム軸で敷く */}
            {replayAnalysisPanel({
                state,
                actions,
                analysis,
                open: state.replay.view.analysisOpen ?? isWide,
                thinkMs: state.replay.analysis.thinkMs,
                totalMoves: analysisMoveCount(player),
                endFrame: getReplayEndFrame(state),
                width: timelineWidth,
                canStart: canStartReplayAnalysis(state),
            })}

            {/* 下端に固定する。スクロールしても再生操作は親指の届く位置に残る */}
            {replayTransport({
                state, actions,
                endFrame: getReplayEndFrame(state),
                canStepBack: 0 < basisPointIndex,
                canStepForward: basisPointIndex < lastPointIndex(player),
                garbagePlayer: player,
                markerWidth: timelineWidth,
            })}
        </div>
    );
};

export const view: View<State, Actions> = (state, actions) => {
    const body = state.replay.phase === 'playing' && getSelfPlayerRound(state) !== undefined
        ? playingPhase(state, actions)
        : emptyStage(state);

    return (
        <div
            key="replay-screen"
            datatest="replay-screen"
            oncreate={() => actions.syncInputAiGuide()}
            onupdate={() => actions.syncInputAiGuide()}
            ondestroy={() => actions.cancelInputAiGuide()}
            // 盤面・マーカー帯・評価グラフはどれも PNG 画像。掴むと画像ドラッグが始まり、
            // 離した位置でリプレイファイルのドロップとして読まれてしまう。
            // この画面にアプリ内のドラッグ操作は無いので、まとめて止める。
            ondragstart={(e: DragEvent) => e.preventDefault()}
            style={style({
                display: 'flex',
                flexDirection: 'column',
                height: px(state.display.height),
                overflowY: 'auto',
            })}
        >
            {headerBar(state, actions)}
            {replayToolbar(state, actions)}
            {body}
        </div>
    );
};
