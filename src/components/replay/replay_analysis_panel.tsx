import { h } from 'hyperapp';
import { Actions } from '../../actions';
import { ReplayAnalysisState, ReplayMoveEval, State } from '../../states';
import { i18n } from '../../locales/keys';
import { px, style } from '../../lib/types';
import {
    ANALYSIS_THINK_MS_PRESETS,
    lossScaleOf,
    summarizeAnalysis,
} from '../../lib/cold_clear/replay_analysis';
import {
    EVAL_GRAPH_HEIGHT,
    hasDrawableEval,
    moveAtGraphX,
    renderReplayEvalGraph,
} from './replay_eval_graph';
import { AiEngineId, availableAiEngines, resolveAiEngine } from '../../lib/ai_engine';
import {
    budgetMillisOf,
    estimatedMillisPerMove,
    normalizeSoldSlearBudgetId,
    SOLD_SLEAR_BUDGET_IDS,
} from '../../lib/sold_slear/budget';
import { aiEngineDisplayName } from '../../lib/ai_engine_label';
import { TIMELINE_SIDE_RESERVE } from './replay_transport';
import { timelineAxisFrame, timelineAxisLeft } from './timeline_axis';
import { timelineImage } from './timeline_image';

const ACCENT = '#00796b';
const MUTED = '#777';

const formatLoss = (loss: number): string => {
    if (loss >= 1000) {
        return Math.round(loss).toLocaleString('en-US');
    }
    return loss >= 10 ? loss.toFixed(0) : loss.toFixed(1);
};

// グラフ上のドラッグはタイムラインと同じく自由にシークする。動かさずに離したタップは
// 最寄りの手の設置直前へ跳ぶ（lock frame へ跳ぶと評価した着手が済んだ後の盤面になる）。
// 押している間だけの一時状態なので state には持たない。
const GRAPH_DRAG_THRESHOLD = 4;
let graphDrag: { pointerId: number, startX: number, dragging: boolean } | undefined;

const graphFrameAt = (e: PointerEvent, endFrame: number): number => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return timelineAxisFrame(e.clientX - rect.left, endFrame, rect.width);
};

const currentMoveOf = (
    moves: ReplayMoveEval[], selfIndex: number,
): ReplayMoveEval | undefined => moves[selfIndex - 1];

const currentText = (move: ReplayMoveEval | undefined): string => {
    if (move === undefined || move.status === 'pending') {
        return i18n.Replay.Analysis.CurrentPending();
    }
    switch (move.status) {
    case 'unmatched':
        return i18n.Replay.Analysis.CurrentUnmatched();
    case 'skipped':
    case 'failed':
        return i18n.Replay.Analysis.CurrentSkipped();
    default:
        break;
    }
    if (move.rank === 1 || (move.loss ?? 0) <= 0) {
        return i18n.Replay.Analysis.CurrentBest();
    }
    return i18n.Replay.Analysis.CurrentLoss(formatLoss(move.loss ?? 0), move.rank ?? 0);
};

export interface ReplayEvalBadge {
    text: string;
    title: string;
    tone: 'best' | 'loss' | 'neutral';
}

// 盤面直下の情報行に出す、いまの手の評価。解析が無い・未解析の手では出さない
export const currentEvalBadge = (
    moves: ReplayMoveEval[], selfIndex: number,
): ReplayEvalBadge | undefined => {
    const move = currentMoveOf(moves, selfIndex);
    if (move === undefined || move.status === 'pending') {
        return undefined;
    }
    const title = currentText(move);
    if (move.status !== 'ok') {
        return { title, text: '—', tone: 'neutral' };
    }
    if (move.rank === 1 || (move.loss ?? 0) <= 0) {
        return { title, text: i18n.Replay.Analysis.BestBadge(), tone: 'best' };
    }
    return { title, text: `−${formatLoss(move.loss ?? 0)}`, tone: 'loss' };
};

interface ReplayAnalysisPanelProps {
    state: State;
    actions: Actions;
    analysis: ReplayAnalysisState | undefined;
    // グラフ・サマリ・損した手の欄を開いているか。見出しと進み具合は常に出す
    open: boolean;
    thinkMs: number;
    totalMoves: number;
    endFrame: number;
    canStart: boolean;
}

// 解析の起動・進捗・手評価グラフ・サマリ。グラフはフレーム軸なので、
// 直上のタイムラインおよびガベージマーカー帯と横位置が一致する。
export const replayAnalysisPanel = (
    { state, actions, analysis, open, thinkMs, totalMoves, endFrame, canStart }: ReplayAnalysisPanelProps,
) => {
    const running = analysis !== undefined && analysis.status === 'running';
    const engine: AiEngineId = resolveAiEngine(state.coldClear.engine);
    const engineSwitchable = availableAiEngines().length > 1;
    const soldSlearBudget = normalizeSoldSlearBudgetId(state.replay.analysis.soldSlearBudget);
    const millisPerMove = engine === 'soldSlear' ? estimatedMillisPerMove(soldSlearBudget) : thinkMs;
    const moves = analysis !== undefined ? analysis.moves : [];
    const hasResults = hasDrawableEval(moves);
    const drawable = hasResults && open;
    const summary = summarizeAnalysis(moves);
    const scale = lossScaleOf(moves);
    const current = analysis !== undefined
        ? currentMoveOf(moves, state.replay.cursor.selfIndex) : undefined;
    const worst = !open ? [] : moves
        .filter(move => move.status === 'ok' && (move.loss ?? 0) > 0)
        .sort((left, right) => (right.loss ?? 0) - (left.loss ?? 0))
        .slice(0, 3);

    return (
        <div
            key="replay-analysis-panel"
            datatest="replay-analysis-panel"
            style={style({ margin: '10px 0 4px', textAlign: 'left' })}
        >
            <div
                key="replay-analysis-head"
                style={style({
                    alignItems: 'center', display: 'flex', flexWrap: 'wrap',
                    fontSize: px(12), gap: px(6), justifyContent: 'space-between',
                })}
            >
                <span key="replay-analysis-title" style={style({ fontWeight: 'bold' })}>
                    {engineSwitchable
                        ? <a
                            href="#"
                            key="btn-replay-analysis-engine"
                            datatest="btn-replay-analysis-engine"
                            role="button"
                            data-engine={engine}
                            aria-label={i18n.ColdClear.EngineSwitchAria(aiEngineDisplayName(engine))}
                            aria-disabled={running || state.coldClear.isRunning ? 'true' : 'false'}
                            style={style({
                                alignItems: 'center',
                                color: running ? '#9e9e9e' : '#111827',
                                display: 'inline-flex',
                                gap: px(4),
                            })}
                            onclick={(e: MouseEvent) => {
                                e.preventDefault();
                                if (!running && !state.coldClear.isRunning) {
                                    actions.toggleAiEngine();
                                }
                            }}
                        >
                            {i18n.Replay.Analysis.Title(aiEngineDisplayName(engine))}
                            <i
                                className="material-icons"
                                style={style({ color: running ? '#bdbdbd' : ACCENT, fontSize: px(18) })}
                            >
                                swap_horiz
                            </i>
                        </a>
                        : i18n.Replay.Analysis.Title(aiEngineDisplayName(engine))}
                </span>
                <span
                    key="replay-analysis-actions"
                    style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}
                >
                    {engine === 'soldSlear' ? <select
                        key="replay-analysis-budget-select"
                        datatest="replay-analysis-budget-select"
                        aria-label={i18n.Replay.Analysis.BudgetLabel()}
                        value={soldSlearBudget}
                        disabled={running}
                        style={style({
                            border: '1px solid #ccc',
                            borderRadius: px(4),
                            display: 'block',
                            fontSize: px(12),
                            height: px(26),
                            padding: '0 4px',
                            width: px(96),
                        })}
                        onchange={(e: Event) => {
                            actions.setReplaySoldSlearBudget({
                                budget: (e.target as HTMLSelectElement).value,
                            });
                        }}
                    >
                        {SOLD_SLEAR_BUDGET_IDS.map((id) => {
                            const millis = budgetMillisOf(id);
                            return <option key={`replay-analysis-budget-${id}`} value={id}>
                                {millis === null
                                    ? i18n.ColdClear.SoldSlearBudgetStandard()
                                    : i18n.Replay.Analysis.ThinkMsOption(millis)}
                            </option>;
                        })}
                    </select> : <select
                        key="replay-analysis-think-select"
                        datatest="replay-analysis-think-select"
                        aria-label={i18n.Replay.Analysis.ThinkMs()}
                        value={String(thinkMs)}
                        disabled={running}
                        style={style({
                            border: '1px solid #ccc',
                            borderRadius: px(4),
                            display: 'block',
                            fontSize: px(12),
                            height: px(26),
                            padding: '0 4px',
                            width: px(72),
                        })}
                        onchange={(e: Event) => {
                            actions.setReplayAnalysisThinkMs({
                                thinkMs: Number((e.target as HTMLSelectElement).value),
                            });
                        }}
                    >
                        {ANALYSIS_THINK_MS_PRESETS.map(ms => (
                            <option key={`replay-analysis-think-${ms}`} value={String(ms)}>
                                {i18n.Replay.Analysis.ThinkMsOption(ms)}
                            </option>
                        ))}
                    </select>}
                    {running ? (
                        <a
                            href="#"
                            key="btn-replay-analysis-abort"
                            datatest="btn-replay-analysis-abort"
                            className="btn-flat"
                            style={style({
                                border: '1px solid #b3261e', borderRadius: px(4), color: '#b3261e',
                                fontSize: px(11), lineHeight: px(24), padding: '0 10px',
                                textTransform: 'none',
                            })}
                            onclick={(e: MouseEvent) => {
                                e.preventDefault();
                                actions.abortReplayAnalysis();
                            }}
                        >
                            {i18n.Replay.Analysis.Abort()}
                        </a>
                    ) : (
                        <a
                            href="#"
                            key="btn-replay-analysis-start"
                            datatest="btn-replay-analysis-start"
                            className={`btn-flat ${canStart ? '' : 'disabled'}`}
                            style={style({
                                border: `1px solid ${ACCENT}`, borderRadius: px(4), color: ACCENT,
                                fontSize: px(11), lineHeight: px(24), padding: '0 10px',
                                textTransform: 'none',
                            })}
                            onclick={(e: MouseEvent) => {
                                e.preventDefault();
                                if (canStart) {
                                    actions.startReplayAnalysis();
                                }
                            }}
                        >
                            {hasResults ? i18n.Replay.Analysis.Reanalyze() : i18n.Replay.Analysis.Start()}
                        </a>
                    )}
                    {hasResults ? (
                        <a
                            href="#"
                            key="btn-replay-analysis-toggle"
                            datatest="btn-replay-analysis-toggle"
                            role="button"
                            aria-expanded={open ? 'true' : 'false'}
                            aria-label={open ? i18n.Replay.Analysis.HideResults() : i18n.Replay.Analysis.ShowResults()}
                            title={open ? i18n.Replay.Analysis.HideResults() : i18n.Replay.Analysis.ShowResults()}
                            style={style({ color: '#555', display: 'flex', alignItems: 'center' })}
                            onclick={(e: MouseEvent) => {
                                e.preventDefault();
                                actions.setReplayAnalysisOpen({ open: !open });
                            }}
                        >
                            <i className="material-icons">{open ? 'expand_less' : 'expand_more'}</i>
                        </a>
                    ) : undefined}
                </span>
            </div>

            <div
                key="replay-analysis-progress"
                datatest="replay-analysis-progress"
                data-current={String(analysis !== undefined ? analysis.progress.current : 0)}
                data-total={String(analysis !== undefined ? analysis.progress.total : 0)}
                data-status={analysis !== undefined ? analysis.status : 'idle'}
                style={style({ color: MUTED, fontSize: px(11), margin: '2px 0 4px' })}
            >
                {running
                    ? i18n.Replay.Analysis.Progress(analysis!.progress.current, analysis!.progress.total)
                    : analysis !== undefined && analysis.status === 'failed'
                        ? i18n.Replay.Analysis.Failed()
                        : analysis !== undefined && analysis.status === 'aborted'
                            ? i18n.Replay.Analysis.Aborted()
                            : i18n.Replay.Analysis.Estimate(
                                totalMoves, Math.max(1, Math.round(totalMoves * millisPerMove / 1000)))}
            </div>

            {drawable ? (
                <div
                    key="replay-analysis-graph-title"
                    datatest="replay-analysis-graph-title"
                    style={style({ fontSize: px(11), margin: '2px 0' })}
                >
                    {i18n.Replay.Analysis.Graph()}
                    <span key="replay-analysis-graph-approx" style={style({ color: MUTED })}>
                        {i18n.Replay.Analysis.GraphApprox()}
                    </span>
                </div>
            ) : undefined}

            {drawable ? (
                <div
                    key="replay-analysis-graph-area"
                    style={style({
                        height: px(EVAL_GRAPH_HEIGHT),
                        margin: `0 ${TIMELINE_SIDE_RESERVE}px`,
                        cursor: 'pointer',
                        position: 'relative',
                        // 縦スクロールは残し、横のドラッグだけをシークに使う
                        touchAction: 'pan-y',
                    })}
                    onpointerdown={(e: PointerEvent) => {
                        if (e.pointerType === 'mouse' && e.button !== 0) {
                            return;
                        }
                        graphDrag = { pointerId: e.pointerId, startX: e.clientX, dragging: false };
                        // 指がグラフの外へ出てもドラッグを続ける。合成イベントなど
                        // 実在しない pointerId では例外になるが、捕捉できなくてもドラッグはできる
                        try {
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        } catch {
                            // 捕捉なしで続ける
                        }
                    }}
                    onpointermove={(e: PointerEvent) => {
                        if (graphDrag === undefined || graphDrag.pointerId !== e.pointerId) {
                            return;
                        }
                        if (!graphDrag.dragging && GRAPH_DRAG_THRESHOLD <= Math.abs(e.clientX - graphDrag.startX)) {
                            graphDrag = { ...graphDrag, dragging: true };
                        }
                        if (graphDrag.dragging) {
                            actions.seekReplayFrame({ frame: graphFrameAt(e, endFrame) });
                        }
                    }}
                    onpointerup={(e: PointerEvent) => {
                        if (graphDrag === undefined || graphDrag.pointerId !== e.pointerId) {
                            return;
                        }
                        const tapped = !graphDrag.dragging;
                        graphDrag = undefined;
                        if (!tapped) {
                            return;
                        }
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        const move = moveAtGraphX(moves, e.clientX - rect.left, rect.width, endFrame);
                        if (move !== undefined) {
                            actions.showReplayMove({ index: move.index });
                        }
                    }}
                    onpointercancel={() => {
                        graphDrag = undefined;
                    }}
                >
                    <img
                        key="replay-analysis-graph"
                        datatest="replay-analysis-graph"
                        {...timelineImage(width => renderReplayEvalGraph(moves, width, endFrame))}
                        alt={i18n.Replay.Analysis.Graph()}
                        style={style({
                            display: 'block',
                            height: px(EVAL_GRAPH_HEIGHT),
                            width: '100%',
                        })}
                    />
                    <span
                        key="replay-analysis-graph-axis"
                        datatest="replay-analysis-graph-axis"
                        style={style({
                            color: MUTED, fontSize: px(9), left: px(3), lineHeight: '1',
                            pointerEvents: 'none', position: 'absolute', top: px(3),
                        })}
                    >
                        {i18n.Replay.Analysis.LossAxis()}
                    </span>
                    <div
                        key="replay-analysis-cursor"
                        datatest="replay-analysis-cursor"
                        style={style({
                            backgroundColor: ACCENT,
                            height: px(EVAL_GRAPH_HEIGHT),
                            // 線の中心をタイムラインのつまみの中心に合わせる
                            left: timelineAxisLeft(state.replay.cursor.frame, endFrame, -1),
                            pointerEvents: 'none',
                            position: 'absolute',
                            top: px(0),
                            width: px(2),
                        })}
                    />
                </div>
            ) : undefined}

            {drawable ? (
                <div
                    key="replay-analysis-summary"
                    datatest="replay-analysis-summary"
                    data-match-rate={String(Math.round(summary.matchRate * 100))}
                    data-mean-loss={String(Math.round(summary.meanLoss))}
                    data-max-loss={String(Math.round(summary.maxLoss))}
                    data-analyzed={String(summary.analyzed)}
                    data-unmatched={String(summary.unmatched)}
                    data-skipped={String(summary.skipped)}
                    style={style({
                        color: '#555', display: 'flex', flexWrap: 'wrap', fontSize: px(11),
                        gap: px(10), margin: '4px 0',
                    })}
                >
                    <span key="analysis-match">
                        {i18n.Replay.Analysis.MatchRate(Math.round(summary.matchRate * 100))}
                    </span>
                    <span key="analysis-mean">
                        {i18n.Replay.Analysis.MeanLoss(formatLoss(summary.meanLoss))}
                    </span>
                    <span key="analysis-max">
                        {i18n.Replay.Analysis.MaxLoss(formatLoss(summary.maxLoss))}
                    </span>
                    {0 < summary.unmatched ? (
                        <span key="analysis-unmatched" style={style({ color: '#5e35b1' })}>
                            {i18n.Replay.Analysis.Unmatched(summary.unmatched)}
                        </span>
                    ) : undefined}
                    {0 < summary.skipped ? (
                        <span key="analysis-skipped" style={style({ color: MUTED })}>
                            {i18n.Replay.Analysis.Skipped(summary.skipped)}
                        </span>
                    ) : undefined}
                </div>
            ) : undefined}

            {drawable ? (
                <div
                    key="replay-analysis-current"
                    datatest="replay-analysis-current"
                    data-index={String(current !== undefined ? current.index : 0)}
                    data-status={current !== undefined ? current.status : 'pending'}
                    data-loss={String(current !== undefined && current.loss !== undefined
                        ? Math.round(current.loss) : '')}
                    style={style({ color: '#555', fontSize: px(11), margin: '2px 0' })}
                >
                    {i18n.Replay.Playing.LockLabel()} {current !== undefined ? current.index : '—'}
                    {' — '}{currentText(current)}
                </div>
            ) : undefined}

            {0 < worst.length ? (
                <div
                    key="replay-analysis-worst"
                    style={style({
                        alignItems: 'center', display: 'flex', flexWrap: 'wrap',
                        fontSize: px(11), gap: px(6), margin: '2px 0',
                    })}
                >
                    <span key="analysis-worst-label" style={style({ color: MUTED })}>
                        {i18n.Replay.Analysis.Worst()}
                    </span>
                    {worst.map((move, order) => (
                        <a
                            href="#"
                            key={`replay-analysis-worst-${order}`}
                            datatest={`replay-analysis-worst-${order}`}
                            className="btn-flat"
                            style={style({
                                border: '1px solid #ccc', borderRadius: px(4),
                                color: (move.loss ?? 0) / scale >= 0.5 ? '#b3261e' : '#e65100',
                                fontSize: px(11), lineHeight: px(20), padding: '0 8px',
                                textTransform: 'none',
                            })}
                            onclick={(e: MouseEvent) => {
                                e.preventDefault();
                                actions.showReplayMove({ index: move.index });
                            }}
                        >
                            {i18n.Replay.Analysis.WorstItem(move.index, formatLoss(move.loss ?? 0))}
                        </a>
                    ))}
                </div>
            ) : undefined}
        </div>
    );
};
