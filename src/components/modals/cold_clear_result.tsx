import { h } from 'hyperapp';
import { ColdClearResult } from '../../states';
import { Component, px, style } from '../../lib/types';
import { generateThumbnail } from '../../lib/thumbnail';
import { parseQueueStateComment } from '../../lib/cold_clear/queueParser';
import { pieceQueueToText } from '../../lib/piece_queue';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

export interface ColdClearResultActions {
    viewColdClearPage: (data: { index: number }) => void;
    selectColdClearBranches: (data: { index?: number, selected: boolean }) => void;
    dismissColdClearResult: () => void;
    importColdClearResult: () => void;
}

const row = style({ display: 'flex', gap: px(8), alignItems: 'center', justifyContent: 'space-between' });
const button = (active = false) => style({
    background: active ? '#e3f2fd' : '#fff', border: `1px solid ${active ? EDITOR_ACTIVE_COLOR : '#cbd5e1'}`,
    borderRadius: px(6), color: active ? EDITOR_ACTIVE_COLOR : '#374151', minHeight: px(36),
    padding: '4px 10px', fontSize: px(13), fontWeight: 600, cursor: 'pointer',
});

// One labelled slot of the queue (HOLD / CURRENT / NEXT); a sans-serif face keeps O apart from 0
const queueSlot = (key: string, label: string, pieces: string) => (
    <span key={key} style={style({
        alignItems: 'baseline', background: '#fff', border: '1px solid #dbe3ed', borderRadius: px(4),
        display: 'inline-flex', gap: px(4), maxWidth: '100%', minWidth: 0, padding: '2px 6px',
    })}>
        <span style={style({ color: '#546477', fontSize: px(10), fontWeight: 700 })}>{label}</span>
        <span style={style({
            fontSize: px(15), fontWeight: 700, letterSpacing: '1px', overflowWrap: 'anywhere',
        })}>{pieces === '' ? '–' : pieces}</span>
    </span>
);

// Bring the preview board back into view when it scrolled away, without moving the modal or the page
const revealBoard = (from: HTMLElement) => {
    const scroller = from.closest('[data-ai-scroll]') as HTMLElement | null;
    const board = scroller?.querySelector('[datatest="ai-result-board"]') as HTMLElement | null;
    if (!scroller || !board) return;
    const boardRect = board.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    if (boardRect.top < scrollerRect.top || boardRect.bottom > scrollerRect.bottom) {
        scroller.scrollTop += boardRect.top - scrollerRect.top - 8;
    }
};

export const ColdClearViewer: Component<{
    result: ColdClearResult;
    guideLineColor: boolean;
    engineName: string;
    // Narrow screens: the viewer sits under the settings in one scroll area and the setup bar names it
    embedded: boolean;
    actions: ColdClearResultActions;
}> = ({ result, guideLineColor, engineName, embedded, actions }) => {
    const { kind, pages, index, selected } = result;
    const branches = kind === 'top3';
    const placed = kind === 'placed';
    const title = placed ? i18n.ColdClear.EvaluatePlacedSpawnScoreLabel()
        : branches ? i18n.ColdClear.TopBranchesSearchLabel() : i18n.ColdClear.SequenceSearchLabel();
    const progress = branches ? i18n.ColdClear.BranchProgress(index + 1, pages.length)
        : i18n.PcFinder.Solution.StepProgress(index + 1, pages.length);
    const text = pages[index].comment.text || '';
    const queue = parseQueueStateComment(text);
    const score = text.split(' | ')[0];
    const count = selected.filter(Boolean).length;
    const all = count === pages.length;
    const nav = (next: boolean) => {
        const target = index + (next ? 1 : -1);
        const label = branches
            ? (next ? i18n.PcFinder.Solution.NextSolution() : i18n.PcFinder.Solution.PrevSolution())
            : (next ? i18n.PcFinder.Solution.NextStep() : i18n.PcFinder.Solution.PrevStep());
        return (
            <button key={next ? 'next' : 'prev'} type="button" aria-label={label}
                    datatest={next ? 'btn-ai-result-next' : 'btn-ai-result-prev'}
                    disabled={!pages[target]} style={style({ ...button(), opacity: pages[target] ? 1 : 0.35 })}
                    onclick={() => actions.viewColdClearPage({ index: target })}>
                <i className="material-icons notranslate" aria-hidden="true">
                    {next ? 'chevron_right' : 'chevron_left'}
                </i>
            </button>
        );
    };

    return (
        <div key="ai-viewer" datatest="ai-result-viewer" data-kind={kind} data-index={index}
             data-ai-scroll={embedded ? undefined : '1'}
             style={style(embedded
                 ? { minWidth: 0, padding: '10px 16px' }
                 : { overflowY: 'auto', minHeight: 0, minWidth: 0, padding: '10px 16px', flex: 1 })}>
            {!embedded ? (
                <div key="header" style={style({ ...row, flexWrap: 'wrap', fontSize: px(13) })}>
                    <strong>{title}</strong>
                    <span>{engineName} · {i18n.PcFinder.Origin.Page(result.pageIndex + 1)}</span>
                </div>
            ) : undefined}
            <div key="board" style={style({
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap',
                background: '#f4f7fb', borderRadius: px(8), margin: embedded ? '0 0 10px' : '10px 0',
                padding: px(12), gap: px(16),
            })}>
                <img datatest="ai-result-board" alt={placed ? title : progress}
                     src={generateThumbnail(pages, index, guideLineColor, true, 2)}
                     style={style({ width: 'min(100%, 220px)', maxHeight: '32vh', objectFit: 'contain' })}/>
                <div style={style({ flex: '1 1 208px', minWidth: 0, maxWidth: px(320), fontSize: px(13) })}>
                    {!placed ? <div key="nav" style={row}>
                        {nav(false)}
                        <strong aria-live="polite">{progress}</strong>
                        {nav(true)}
                    </div> : undefined}
                    {kind === 'single' && pages.length > 1 ? (
                        <input type="range" min={0} max={pages.length - 1} value={index} aria-label={progress}
                               datatest="input-ai-result-step"
                               oninput={(event: Event) => actions.viewColdClearPage({
                                   index: Number((event.target as HTMLInputElement).value),
                               })}/>
                    ) : undefined}
                    <div style={style({ marginTop: px(8), fontSize: px(16), fontWeight: 700 })}>
                        {score.startsWith('score=') ? i18n.ColdClear.QueueStateScore(score.slice(6))
                            : score.startsWith('outsideTop=')
                                ? i18n.ColdClear.OutsideTop(Number(score.slice(11))) : ''}
                    </div>
                    {result.rank ? <div datatest="ai-result-rank">{result.rank}</div> : undefined}
                    {queue ? (
                        <div key="queue" datatest="ai-result-queue" style={style({
                            display: 'flex', flexWrap: 'wrap', gap: px(4), padding: '6px 0 4px',
                        })}>
                            {queueSlot('hold', i18n.ColdClear.QueueHoldLabel(),
                                queue.hold === null ? '' : pieceQueueToText([queue.hold]))}
                            {queueSlot('current', i18n.ColdClear.QueueCurrentLabel(),
                                queue.current === null ? '' : pieceQueueToText([queue.current]))}
                            {queueSlot('next', i18n.ColdClear.QueuePiecesLabel(), pieceQueueToText(queue.queue))}
                        </div>
                    ) : undefined}
                    {queue ? <div style={style({ color: '#546477' })}>
                        {i18n.ColdClear.QueueB2BLabel()} {queue.b2bLevel}
                        {' · '}{i18n.ColdClear.QueueComboLabel()} {queue.combo}
                    </div> : undefined}
                </div>
            </div>
            {branches ? <div key="branches">
                <div style={row}>
                    <button type="button" datatest="btn-ai-result-select" style={button(selected[index])}
                            aria-pressed={selected[index] ? 'true' : 'false'}
                            onclick={() => actions.selectColdClearBranches({ index, selected: !selected[index] })}>
                        {selected[index] ? `✓ ${i18n.PcFinder.Solution.SelectedForImport()}`
                            : i18n.PcFinder.Solution.AddToImport()}
                    </button>
                    <button type="button" datatest="btn-ai-result-select-all" style={button()}
                            onclick={() => actions.selectColdClearBranches({ selected: !all })}>
                        {all ? i18n.PcFinder.Filter.ClearSelection(count)
                            : i18n.PcFinder.Filter.SelectAll(pages.length)}
                    </button>
                </div>
                <div style={style({
                    display: 'grid', gap: px(6), gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))',
                    marginTop: px(8),
                })}>
                    {pages.map((page, i) => (
                        <div key={i} style={style({ minWidth: 0, position: 'relative' })}>
                            <button type="button" datatest="btn-ai-result-branch"
                                    aria-current={index === i ? 'true' : 'false'}
                                    style={style({
                                        ...button(index === i),
                                        background: selected[i] ? '#e3f2fd' : '#fff',
                                        display: 'block', minWidth: 0, padding: px(4), width: '100%',
                                    })}
                                    onclick={(event: MouseEvent) => {
                                        revealBoard(event.currentTarget as HTMLElement);
                                        actions.viewColdClearPage({ index: i });
                                    }}>
                                <div style={style({ height: px(20), lineHeight: px(20), textAlign: 'left' })}>
                                    #{i + 1}
                                </div>
                                <img alt="" src={generateThumbnail(pages, i, guideLineColor, true)}
                                     style={style({ width: '100%', maxHeight: px(106), objectFit: 'contain' })}/>
                            </button>
                            <button type="button" role="checkbox" datatest={`checkbox-ai-result-branch-${i}`}
                                    aria-checked={selected[i] ? 'true' : 'false'}
                                    aria-label={i18n.ColdClear.ToggleBranch(i + 1)}
                                    title={i18n.ColdClear.ToggleBranch(i + 1)}
                                    style={style({
                                        alignItems: 'center', background: 'transparent', border: 'none',
                                        cursor: 'pointer', display: 'flex', height: px(32), justifyContent: 'center',
                                        padding: 0, position: 'absolute', right: 0, top: 0, width: px(32),
                                    })}
                                    onclick={() => actions.selectColdClearBranches({
                                        index: i, selected: !selected[i],
                                    })}>
                                <span aria-hidden="true" style={style({
                                    alignItems: 'center',
                                    background: selected[i] ? EDITOR_ACTIVE_COLOR : 'rgba(255,255,255,0.92)',
                                    border: selected[i] ? `solid 1px ${EDITOR_ACTIVE_COLOR}` : 'solid 1.5px #888',
                                    borderRadius: px(4), boxSizing: 'border-box', color: '#fff', display: 'flex',
                                    fontSize: px(12), fontWeight: 'bold', height: px(20), justifyContent: 'center',
                                    width: px(20),
                                })}>{selected[i] ? '✓' : ''}</span>
                            </button>
                        </div>
                    ))}
                </div>
            </div> : undefined}
            <p style={style({ fontSize: px(12), color: '#546477' })}>
                {placed ? i18n.ColdClear.ScoreImportHint() : i18n.ColdClear.TreeImportHint()}
            </p>
        </div>
    );
};

// Footer buttons while a result is shown: import leads like PC Finder and Cover, re-run stays secondary
export const ColdClearResultButtons: Component<{
    result: ColdClearResult;
    actions: ColdClearResultActions;
    // Wide screens show the settings beside the result, so the result itself can be put away
    showClose: boolean;
    canRerun: boolean;
    rerun: () => void;
}> = ({ result, actions, showClose, canRerun, rerun }) => {
    const count = result.selected.filter(Boolean).length;
    return (
        <div style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
            {showClose ? (
                <button type="button" className="waves-effect waves-teal btn-flat" datatest="btn-ai-result-close"
                        style={style({ padding: '0 6px', margin: 0, fontSize: px(12) })}
                        onclick={() => actions.dismissColdClearResult()}>
                    {i18n.ColdClear.CloseResult()}
                </button>
            ) : undefined}
            <button type="button" className="waves-effect waves-light btn" datatest="btn-ai-result-import"
                    disabled={count === 0} style={style({ padding: '0 12px', margin: 0 })}
                    onclick={() => actions.importColdClearResult()}>
                {result.kind === 'placed' ? i18n.ColdClear.ImportScore() : i18n.PcFinder.Import.Button(count)}
            </button>
            <button type="button" className="waves-effect waves-teal btn-flat" datatest="btn-ai-run"
                    disabled={!canRerun} style={style({ margin: 0, padding: '0 10px' })}
                    onclick={() => rerun()}>
                {i18n.PcFinder.Rerun()}
            </button>
        </div>
    );
};
