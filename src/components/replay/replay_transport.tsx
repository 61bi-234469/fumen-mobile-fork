import { h } from 'hyperapp';
import { Actions } from '../../actions';
import { AnimationState } from '../../lib/enums';
import { px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { ReplaySpeed, REPLAY_SPEEDS, State } from '../../states';
import { formatFrameTime } from '../../lib/ttrm/timeline';
import { PlayerRoundIR } from '../../lib/ttrm/types';
import { MARKER_BAND_HEIGHT, renderReplayTimelineMarkers } from './replay_timeline_markers';

// タイムラインの当たり判定の高さ。トラックは range の縦中央に描かれるので、
// マーカー帯はその直下に重ねる。
const TIMELINE_HIT_HEIGHT = 22;
const MARKER_BAND_TOP = 13;
// タイムラインの左右に置く時刻ラベルの枠（ラベル幅 + 間隔）。評価グラフも同じだけ内側に寄せ、
// 両者の横位置（フレーム軸）を揃える。
export const TIMELINE_SIDE_RESERVE = 48;

const transportButton = (
    keyName: string, icon: string, disabled: boolean, onclick: () => void, locked: boolean = false,
) => (
    <a
        href="#"
        key={keyName}
        datatest={keyName}
        className={`btn-flat ${disabled ? 'disabled' : ''} ${locked ? 'locked' : ''}`}
        data-endpoint-locked={locked ? 'true' : undefined}
        title={locked ? i18n.Replay.Playing.UnlockEndpoints() : undefined}
        style={style({ alignItems: 'center', display: 'flex', padding: '0 6px', position: 'relative' })}
        onclick={(e: MouseEvent) => {
            e.preventDefault();
            if (!disabled) {
                onclick();
            }
        }}
    >
        <i className="material-icons">{icon}</i>
        {/* ロック切替は ⋮ メニューにあるので、効いていることはボタン側で示す */}
        {locked ? (
            <i
                key="endpoint-lock-badge"
                className="material-icons"
                aria-hidden="true"
                style={style({
                    bottom: px(-2), color: '#1565c0', fontSize: px(11), position: 'absolute', right: px(2),
                })}
            >
                lock
            </i>
        ) : undefined}
    </a>
);

interface ReplayTransportProps {
    state: State;
    actions: Actions;
    endFrame: number;
    canStepBack: boolean;
    canStepForward: boolean;
    // マーカー帯（被弾・相殺）を描くプレイヤー
    garbagePlayer: PlayerRoundIR;
    // タイムラインの実幅は取れないので、レイアウトから求めた幅を使う
    markerWidth: number;
}

const timeLabelStyle = (align: 'left' | 'right') => style({
    color: '#777',
    fontSize: px(11),
    fontVariantNumeric: 'tabular-nums',
    textAlign: align,
    whiteSpace: 'nowrap',
});

// タイムライン、再生／一時停止、速度、手番送りをまとめて持つ（FR-23/25/26/27）。
// 画面下端に固定し、スクロールしても操作できるようにする。
export const replayTransport = (
    {
        state, actions, endFrame, canStepBack, canStepForward,
        garbagePlayer, markerWidth,
    }: ReplayTransportProps,
) => {
    const { cursor, playback } = state.replay;
    const playing = playback.status === AnimationState.Play;
    const locked = state.replay.endpointJumpLocked;

    return (
        <div
            key="replay-transport"
            datatest="replay-transport"
            style={style({
                background: '#fff',
                borderTop: '1px solid #e0e0e0',
                bottom: px(0),
                margin: '6px -16px 0',
                marginTop: 'auto',
                padding: '4px 16px 6px',
                position: 'sticky',
                zIndex: 5,
            })}
        >
            <div
                key="replay-time-label"
                datatest="replay-time-label"
                style={style({
                    alignItems: 'center',
                    display: 'grid',
                    gridTemplateColumns: `${TIMELINE_SIDE_RESERVE}px minmax(0, 1fr) ${TIMELINE_SIDE_RESERVE}px`,
                })}
            >
                <span key="time-current" style={timeLabelStyle('left')}>{formatFrameTime(cursor.frame)}</span>
                {/* 素の range は高さ 5px しかなく、すぐ下のマーカー帯（PNG 画像）を掴んで
                    画像ドラッグになりやすい。range を帯ごと覆う高さにし、帯は下に敷いて
                    ポインタを素通しさせる */}
                <div
                    key="replay-timeline-area"
                    style={style({ height: px(TIMELINE_HIT_HEIGHT), position: 'relative' })}
                >
                    {/* 被弾＝赤 / 相殺＝緑。受信は描かない（§7-4）。設置マーカーは 1.7px 間隔に
                        なって帯にしか見えないため対象外（§2） */}
                    <img
                        key="replay-garbage-markers"
                        datatest="replay-garbage-markers"
                        src={renderReplayTimelineMarkers(garbagePlayer, markerWidth, endFrame)}
                        alt=""
                        draggable={false}
                        style={style({
                            display: 'block',
                            height: px(MARKER_BAND_HEIGHT),
                            left: px(0),
                            pointerEvents: 'none',
                            position: 'absolute',
                            top: px(MARKER_BAND_TOP),
                            width: '100%',
                        })}
                    />
                    <input
                        key="replay-timeline"
                        datatest="replay-timeline"
                        type="range"
                        min="0"
                        max={String(Math.max(1, endFrame))}
                        step="1"
                        value={String(Math.round(cursor.frame))}
                        aria-label={i18n.Replay.Playing.Timeline()}
                        title={i18n.Replay.Playing.Timeline()}
                        style={style({
                            // materialize が Firefox 向けに付ける白枠は、高さを持たせると箱に見える
                            border: 'none',
                            display: 'block',
                            height: px(TIMELINE_HIT_HEIGHT),
                            margin: '0',
                            width: '100%',
                        })}
                        oninput={(e: Event) => {
                            actions.seekReplayFrame({ frame: Number((e.target as HTMLInputElement).value) });
                        }}
                    />
                </div>
                <span key="time-total" style={timeLabelStyle('right')}>{formatFrameTime(endFrame)}</span>
            </div>

            <div
                key="replay-controls"
                style={style({
                    alignItems: 'center', display: 'flex', gap: px(2), justifyContent: 'center', marginTop: px(2),
                })}
            >
                {transportButton(
                    'btn-replay-first', 'first_page', !canStepBack || locked,
                    actions.replayFirstLock, locked)}
                {transportButton('btn-replay-prev-lock', 'chevron_left', !canStepBack,
                                 () => actions.stepReplayLock({ step: -1 }))}
                <a
                    href="#"
                    key="btn-replay-play-pause"
                    datatest="btn-replay-play-pause"
                    className="btn-floating waves-effect waves-light"
                    style={style({
                        backgroundColor: '#00796b',
                        boxShadow: 'none',
                        height: px(36),
                        lineHeight: px(36),
                        margin: '0 6px',
                        width: px(36),
                    })}
                    onclick={(e: MouseEvent) => {
                        e.preventDefault();
                        actions.toggleReplayPlayback();
                    }}
                >
                    <i className="material-icons" style={style({ lineHeight: px(36) })}>
                        {playing ? 'pause' : 'play_arrow'}
                    </i>
                </a>
                {transportButton('btn-replay-next-lock', 'chevron_right', !canStepForward,
                                 () => actions.stepReplayLock({ step: 1 }))}
                {transportButton(
                    'btn-replay-last', 'last_page', !canStepForward || locked,
                    actions.replayLastLock, locked)}

                <select
                    key="replay-speed-select"
                    datatest="replay-speed-select"
                    aria-label={i18n.Replay.Playing.Speed()}
                    title={i18n.Replay.Playing.Speed()}
                    value={String(playback.speed)}
                    style={style({
                        border: '1px solid #ccc',
                        borderRadius: px(4),
                        display: 'block',
                        fontSize: px(12),
                        height: px(28),
                        marginLeft: px(6),
                        padding: '0 4px',
                        width: px(60),
                    })}
                    onchange={(e: Event) => {
                        const speed = Number((e.target as HTMLSelectElement).value) as ReplaySpeed;
                        actions.setReplaySpeed({ speed });
                    }}
                >
                    {REPLAY_SPEEDS.map(speed => (
                        <option key={`replay-speed-${speed}`} value={String(speed)}>x{speed}</option>
                    ))}
                </select>
            </div>
        </div>
    );
};
