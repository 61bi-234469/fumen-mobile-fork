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

export const ColdClearViewer: Component<{
    result: ColdClearResult;
    guideLineColor: boolean;
    engineName: string;
    actions: ColdClearResultActions;
}> = ({ result, guideLineColor, engineName, actions }) => {
    const { kind, pages, index, selected } = result;
    const branches = kind === 'top3';
    const placed = kind === 'placed';
    const title = placed ? i18n.ColdClear.EvaluatePlacedSpawnScoreLabel()
        : branches ? i18n.ColdClear.TopBranchesSearchLabel() : i18n.ColdClear.SequenceSearchLabel();
    const progress = branches ? i18n.ColdClear.BranchProgress(index + 1, pages.length)
        : i18n.PcFinder.Solution.StepProgress(index + 1, pages.length);
    const text = pages[index].comment.text || '';
    const queue = parseQueueStateComment(text);
    const summary = queue ? i18n.ColdClear.QueueStateSummary(
        queue.hold === null ? '' : pieceQueueToText([queue.hold]),
        queue.current === null ? '' : pieceQueueToText([queue.current]),
        pieceQueueToText(queue.queue),
    ) : '';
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
             style={style({ overflowY: 'auto', minHeight: 0, minWidth: 0, padding: '10px 16px', flex: 1 })}>
            <div style={style({ ...row, flexWrap: 'wrap', fontSize: px(13) })}>
                <strong>{title}</strong>
                <span>{engineName} · {i18n.PcFinder.Origin.Page(result.pageIndex + 1)}</span>
            </div>
            <div style={style({
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap',
                background: '#f4f7fb', borderRadius: px(8), margin: '10px 0', padding: px(12), gap: px(16),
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
                    <div title={summary} style={style({
                        fontFamily: 'monospace', fontSize: px(16), overflowX: 'auto', padding: '4px 0',
                    })}>{summary}</div>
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
                        {selected[index] ? i18n.PcFinder.Solution.SelectedForImport()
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
                        <button key={i} type="button" datatest="btn-ai-result-branch"
                                aria-current={index === i ? 'true' : 'false'}
                                style={style({ ...button(index === i), padding: px(4), minWidth: 0 })}
                                onclick={(event: MouseEvent) => {
                                    const viewer = (event.currentTarget as HTMLElement)
                                        .closest('[datatest="ai-result-viewer"]');
                                    if (viewer) viewer.scrollTop = 0;
                                    actions.viewColdClearPage({ index: i });
                                }}>
                            <div style={row}>
                                <span>#{i + 1}</span>
                                {selected[i] ? <span aria-label={i18n.PcFinder.Solution.SelectedForImport()}>✓</span>
                                    : undefined}
                            </div>
                            <img alt="" src={generateThumbnail(pages, i, guideLineColor, true)}
                                 style={style({ width: '100%', maxHeight: px(106), objectFit: 'contain' })}/>
                        </button>
                    ))}
                </div>
            </div> : undefined}
            <p style={style({ fontSize: px(12), color: '#546477' })}>
                {placed ? i18n.ColdClear.ScoreImportHint() : i18n.ColdClear.TreeImportHint()}
            </p>
        </div>
    );
};

export const ColdClearResultButtons: Component<{
    result: ColdClearResult;
    actions: ColdClearResultActions;
}> = ({ result, actions }) => {
    const count = result.selected.filter(Boolean).length;
    return (
        <div style={row}>
            <button type="button" className="btn-flat" datatest="btn-ai-result-back"
                    style={style({ padding: '0 6px', margin: 0, fontSize: px(12) })}
                    onclick={() => actions.dismissColdClearResult()}>
                {i18n.ColdClear.BackToSetup()}
            </button>
            <button type="button" className="btn" datatest="btn-ai-result-import" disabled={count === 0}
                    style={style({ padding: '0 8px', margin: 0, fontSize: px(13) })}
                    onclick={() => actions.importColdClearResult()}>
                {result.kind === 'placed' ? i18n.ColdClear.ImportScore() : i18n.PcFinder.Import.Button(count)}
            </button>
        </div>
    );
};
