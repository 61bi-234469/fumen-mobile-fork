import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { Piece } from '../../lib/enums';
import { rotationSystemLabel } from '../../lib/input_snapshot';
import { formatActionLabel } from '../../lib/input_stats';
import { pcFinderConditionBlock, PcFinderPlan, PcFinderPlanError } from '../../lib/pc_finder/plan';
import { getPcFinderThumbnailPages } from '../../lib/pc_finder/solution_pages';
import { PcFinderOriginKind } from '../../lib/pc_finder/start';
import {
    PC_FINDER_CONDITIONS, PC_FINDER_SOLUTION_LIMITS, PC_FINDER_TIME_LIMITS, PcFinderConditionKind, PcFinderOptions,
    pcFinderPlainClearFails, PcFinderRun, PcFinderRunOrigin, PcFinderState,
} from '../../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MAX_LINES, PC_FINDER_QUEUE_LIMIT, pcFinderPieceLetter, PcFinderSolution,
} from '../../lib/pc_finder/types';
import { generateThumbnail } from '../../lib/thumbnail';
import { i18n } from '../../locales/keys';
import { resources, RotationSystem, UserSettingsTab } from '../../states';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';
import { lazyThumbnail } from '../lazy_thumbnail';

declare const M: any;

interface PcFinderModalProps {
    pcFinder: PcFinderState;
    plan: PcFinderPlan;
    pageIndex: number;
    rotationSystem: RotationSystem;
    treeEnabled: boolean;
    importBlock: 'running' | 'ai' | 'noSelection' | null;
    guideLineColor: boolean;
    actions: {
        closePcFinderModal: () => void;
        setPcFinderOptions: (data: Partial<PcFinderOptions>) => void;
        setPcFinderQueueText: (data: { text: string }) => void;
        setPcFinderHoldPiece: (data: { piece: Piece | null }) => void;
        startPcFinderSearch: (data?: { confirmed?: boolean }) => void;
        cancelPcFinderWarning: () => void;
        stopPcFinderSearch: () => void;
        togglePcFinderSolution: (data: { id: string }) => void;
        showMorePcFinderSolutions: () => void;
        copyPcFinderFailQueues: () => void;
        importPcFinderSolutions: () => void;
        openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => void;
    };
}

const HOLD_PIECES = [Piece.I, Piece.O, Piece.T, Piece.L, Piece.J, Piece.S, Piece.Z];
const FAIL_PREVIEW = 50;
const ERROR_COLOR = '#c62828';
const MUTED_COLOR = '#666';

const count = (value: number): string => value.toLocaleString('en-US');
const percent = (part: number, whole: number): string => (whole <= 0 ? '0.00' : (part / whole * 100).toFixed(2));

const kindLabel = (kind: PcFinderOriginKind): string => {
    switch (kind) {
    case 'pending': return i18n.PcFinder.Origin.Pending();
    case 'placed': return i18n.PcFinder.Origin.Placed();
    default: return i18n.PcFinder.Origin.None();
    }
};

const errorText = (error: PcFinderPlanError): string => {
    switch (error.code) {
    case 'classic': return i18n.PcFinder.Block.Classic();
    case 'needQueue': return i18n.PcFinder.Hint.NeedQueue();
    case 'syntax': return i18n.PcFinder.Hint.Syntax(error.position + 1);
    case 'short': return i18n.PcFinder.Hint.Short(error.required, error.available);
    case 'tooMany': return i18n.PcFinder.Hint.TooMany(count(error.total), count(PC_FINDER_QUEUE_LIMIT));
    case 'conditionNeedsSrsPlus': return i18n.PcFinder.Condition.NeedsSrsPlus();
    case 'conditionNeedsSoftDrop': return i18n.PcFinder.Condition.NeedsSoftDrop();
    default:
        switch (error.reason) {
        case 'rise': return i18n.PcFinder.Block.Rise();
        case 'mirror': return i18n.PcFinder.Block.Mirror();
        case 'filledLine': return i18n.PcFinder.Block.FilledLine();
        case 'aboveLines': return i18n.PcFinder.Block.AboveLines();
        default: return i18n.PcFinder.Block.NotMultipleOfFour();
        }
    }
};

// Errors about the page itself are shown with the origin, errors about the typed queue with the input,
// and a condition the settings rule out under the condition
const isOriginError = (error: PcFinderPlanError | null): boolean => (
    error !== null && (error.code === 'classic' || error.code === 'blocked')
);

const isConditionError = (error: PcFinderPlanError | null): boolean => (
    error !== null && (error.code === 'conditionNeedsSrsPlus' || error.code === 'conditionNeedsSoftDrop')
);

const conditionName = (kind: PcFinderConditionKind): string => {
    switch (kind) {
    case 'tspin': return i18n.PcFinder.Condition.TSpin();
    case 'quad': return i18n.PcFinder.Condition.Quad();
    case 'b2b': return i18n.PcFinder.Condition.B2b();
    case 'allspin': return i18n.PcFinder.Condition.AllSpin();
    default: return i18n.PcFinder.Condition.None();
    }
};

const TSPIN_LINE_NAMES = ['', 'TSS', 'TSD', 'TST'];

// The condition with its details, as the result shows what it was computed for
const conditionLabel = (options: PcFinderOptions): string => {
    const name = conditionName(options.condition);
    if (options.condition === 'tspin') {
        const { Condition } = i18n.PcFinder;
        const lines = options.tspinLines === 0 ? Condition.AnyLines() : TSPIN_LINE_NAMES[options.tspinLines];
        const mini = options.tspinMini ? Condition.MiniIncluded() : Condition.MiniExcluded();
        return `${name} (${lines}, ${mini})`;
    }
    if (options.condition === 'allspin') {
        const target = options.allspinExcludeT ? i18n.PcFinder.Condition.NonT() : i18n.PcFinder.Condition.AllPieces();
        return `${name} (${target})`;
    }
    return name;
};

const statusOf = (run: PcFinderRun): { key: string; text: string } => {
    switch (run.status) {
    case 'running': return { key: 'running', text: i18n.PcFinder.Status.Running() };
    case 'failed': return { key: 'failed', text: i18n.PcFinder.Status.Failed(run.errorMessage || '') };
    case 'stopped':
        if (run.stopReason === 'time') {
            return { key: 'time', text: i18n.PcFinder.Status.Time() };
        }
        if (run.stopReason === 'memory') {
            return { key: 'memory', text: i18n.PcFinder.Status.Memory() };
        }
        return { key: 'cancelled', text: i18n.PcFinder.Status.Cancelled() };
    default:
        // The rate is final; only the list was cut short by the user
        return run.stopReason === 'cancel'
            ? { key: 'cancelled', text: i18n.PcFinder.Status.Cancelled() }
            : { key: 'done', text: i18n.PcFinder.Status.Done() };
    }
};

// A queue the condition failed may still clear without it; that is told apart from no clear at all
const rateText = (
    counts: { success: number; fail: number; total: number; rateFinal: boolean; clearsPlain: boolean },
    single: boolean,
): { key: string; text: string } => {
    const { success, fail, total } = counts;
    const pending = total - success - fail;
    const none = counts.clearsPlain
        ? { key: 'conditionUnmet', text: i18n.PcFinder.Rate.ConditionUnmet() }
        : { key: 'impossible', text: i18n.PcFinder.Rate.Impossible() };
    if (counts.rateFinal && success === 0) {
        return none;
    }
    if (single) {
        // One queue: there is no rate, only whether it clears
        if (0 < success) {
            return { key: 'possible', text: i18n.PcFinder.Rate.Possible() };
        }
        return 0 < fail ? none : { key: 'undetermined', text: i18n.PcFinder.Rate.Undetermined() };
    }
    if (pending <= 0) {
        return {
            key: 'final',
            text: i18n.PcFinder.Rate.Final(percent(success, total), count(success), count(total)),
        };
    }
    return {
        key: 'range',
        text: i18n.PcFinder.Rate.Range(percent(success, total), percent(total - fail, total), count(pending)),
    };
};

const rateOf = (run: PcFinderRun, origin: PcFinderRunOrigin): { key: string; text: string } => {
    const conditional = origin.options.condition !== 'none';
    return rateText({
        success: run.success, fail: run.fail, total: run.total, rateFinal: run.rateFinal,
        clearsPlain: conditional && 0 < run.pcSuccess,
    }, origin.inputKind !== 'pattern');
};

// The rate without the condition, shown under a conditional one
const plainRateOf = (run: PcFinderRun, origin: PcFinderRunOrigin): string => {
    const pcFinal = run.pcSuccess + run.pcFail >= run.total;
    return rateText({
        success: run.pcSuccess, fail: run.pcFail, total: run.total, rateFinal: pcFinal, clearsPlain: false,
    }, origin.inputKind !== 'pattern').text;
};

const listStatusOf = (run: PcFinderRun): { key: string; text: string } => {
    const found = count(run.solutions.length);
    if (run.status === 'running') {
        return { key: 'running', text: i18n.PcFinder.List.Running(found) };
    }
    switch (run.enumeration) {
    case 'complete': return { key: 'complete', text: i18n.PcFinder.List.Complete(found) };
    case 'limit': return { key: 'limit', text: i18n.PcFinder.List.Limit(found) };
    case 'time': return { key: 'time', text: i18n.PcFinder.List.Time(found) };
    case 'memory': return { key: 'memory', text: i18n.PcFinder.List.Memory(found) };
    default: return { key: 'stopped', text: i18n.PcFinder.List.Stopped(found) };
    }
};

// The order the pieces are placed in, with the hold presses that lead to it and the name INPUT gives
// each clear or spin (FR-OPT-12)
const orderOf = (solution: PcFinderSolution): string => (
    solution.steps
        .map((step) => {
            const action = formatActionLabel({
                clearedLines: step.cleared, spin: step.spin, perfectClear: false, piece: step.piece,
            });
            return (step.hold === 'none' ? '' : 'HOLD → ') + pcFinderPieceLetter(step.piece)
                + (action !== '' ? `(${action})` : '');
        })
        .join(' → ')
);

const queueOf = (solution: PcFinderSolution): string => (
    solution.hold !== 0 ? `[${pcFinderPieceLetter(solution.hold)}] ${solution.queue}` : solution.queue
);

const labelStyle = style({ color: MUTED_COLOR, fontSize: px(12), lineHeight: px(16) });
const rowStyle = style({ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(12), marginTop: px(8) });
const selectStyle = style({ display: 'block', fontSize: px(13), height: px(32), margin: '0', width: 'auto' });
const sectionStyle = style({ borderTop: 'solid 1px #e0e0e0', marginTop: px(12), paddingTop: px(10) });

export const PcFinderModal: Component<PcFinderModalProps> = (props) => {
    const { pcFinder, plan, actions } = props;
    const { options, run } = pcFinder;
    const running = run.status === 'running';

    const destroy = () => {
        const modal = resources.modals.pcFinder;
        resources.modals.pcFinder = undefined;
        if (modal !== undefined) {
            modal.close();
        }
    };

    const close = () => {
        actions.closePcFinderModal();
        destroy();
    };

    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                resources.modals.pcFinder = undefined;
                actions.closePcFinderModal();
            },
        });
        instance.open();
        resources.modals.pcFinder = instance;
    };

    const prevent = (handler: () => void) => (event: Event) => {
        event.preventDefault();
        handler();
    };

    const select = <T extends string | number>(config: {
        key: string; label: string; value: T; choices: { value: T; label: string; disabled?: boolean }[];
        disabled?: boolean; onChange: (value: string) => void;
    }) => (
        <label key={config.key} style={style({ display: 'block' })}>
            <span key="label" style={labelStyle}>{config.label}</span>
            <select key="select" datatest={config.key} className="browser-default" value={`${config.value}`}
                    disabled={running || config.disabled === true} style={selectStyle}
                    onchange={(event: Event) => config.onChange((event.target as HTMLSelectElement).value)}>
                {config.choices.map(choice => (
                    <option key={`${choice.value}`} value={`${choice.value}`} disabled={choice.disabled === true}
                            selected={choice.value === config.value}>{choice.label}</option>
                ))}
            </select>
        </label>
    );

    const toggle = (config: { key: string; label: string; checked: boolean; onChange: (checked: boolean) => void }) => (
        // Materialize draws the lever only for a label inside .switch
        <div key={config.key} className="switch">
            <label key="row" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                <span key="label" style={style({ color: '#333', fontSize: px(13) })}>{config.label}</span>
                <span key="control" style={style({ whiteSpace: 'nowrap' })}>
                    <input type="checkbox" datatest={config.key} checked={config.checked} disabled={running}
                           onupdate={(element: HTMLInputElement) => {
                               if (element.checked !== config.checked) {
                                   element.checked = config.checked;
                               }
                           }}
                           onchange={(event: Event) => config.onChange((event.target as HTMLInputElement).checked)}/>
                    <span className="lever"/>
                </span>
            </label>
        </div>
    );

    const segment = (key: string, label: string, active: boolean, onSelect: () => void) => (
        <a href="#" key={key} datatest={key} aria-pressed={active ? 'true' : 'false'}
           style={style({
               background: active ? EDITOR_ACTIVE_COLOR : '#fff',
               border: `solid 1px ${EDITOR_ACTIVE_COLOR}`,
               color: active ? '#fff' : EDITOR_ACTIVE_COLOR,
               cursor: running ? 'default' : 'pointer',
               fontSize: px(13),
               lineHeight: px(28),
               opacity: running ? 0.5 : 1,
               padding: '0 10px',
               whiteSpace: 'nowrap',
           })}
           onclick={prevent(() => {
               if (!running) {
                   onSelect();
               }
           })}>
            {label}
        </a>
    );

    const originError = isOriginError(plan.error) && plan.error !== null ? plan.error : null;
    const inputError = plan.error !== null && originError === null && !isConditionError(plan.error) ? plan.error : null;
    // Checked apart from the plan, which stops at the first error it meets. The same check disables the
    // choices the settings rule out, and their reasons are shown before one is picked
    // Classic blocks the whole search, but a condition saved there must still be one SRS or SRS+ can run
    const blockOf = (kind: PcFinderConditionKind): PcFinderPlanError | null => (
        pcFinderConditionBlock({ ...options, condition: kind }, props.rotationSystem)
    );
    const conditionError = blockOf(options.condition);
    const unavailable: PcFinderPlanError[] = [];
    for (const kind of PC_FINDER_CONDITIONS) {
        const block = blockOf(kind);
        if (block !== null && unavailable.every(item => item.code !== block.code)) {
            unavailable.push(block);
        }
    }
    const conditional = options.condition !== 'none';
    const pageQueue = plan.start.pageQueue;

    const hint = (() => {
        if (inputError !== null) {
            return { color: ERROR_COLOR, text: errorText(inputError) };
        }
        const lines: string[] = [];
        if (plan.inputKind === 'page' && pageQueue !== null) {
            lines.push(i18n.PcFinder.Hint.PageQueue(plan.queueLabel));
        }
        if (plan.required !== null && plan.total !== null) {
            lines.push(i18n.PcFinder.Hint.Summary(plan.required, count(plan.total)));
        }
        return { color: MUTED_COLOR, text: lines.join(' / ') };
    })();

    const origin = run.origin;
    const selected = run.selectedIds.length === 0 ? undefined
        : run.solutions.find(solution => solution.id === run.selectedIds[run.selectedIds.length - 1]);
    const shown = run.solutions.slice(0, run.shownCount);
    const status = statusOf(run);

    const result = () => {
        if (run.status === 'idle' || origin === undefined) {
            return undefined as any;
        }
        const rate = rateOf(run, origin);
        const list = listStatusOf(run);
        const done = run.success + run.fail;
        const drop = origin.options.dropMode === 'soft' ? i18n.PcFinder.SoftDrop() : i18n.PcFinder.HardDrop();
        const with180 = origin.rotationSystem === 'srsPlus' && origin.options.use180;
        const rotation = rotationSystemLabel(origin.rotationSystem)
            + (with180 ? ` ${i18n.PcFinder.Result.With180()}` : '');
        return (
            <div key="result" style={sectionStyle}>
                <div key="status" datatest="pc-finder-status" data-status={status.key}
                     style={style({ color: run.status === 'failed' ? ERROR_COLOR : '#333', fontWeight: 'bold' })}>
                    {status.text}
                </div>
                <div key="basis" style={labelStyle}>
                    {i18n.PcFinder.Result.Basis(origin.pageIndex + 1, kindLabel(origin.kind), origin.queueLabel)}
                </div>
                <div key="options" style={labelStyle}>
                    {i18n.PcFinder.Result.Options(
                        rotation, origin.options.lines,
                        origin.options.useHold ? i18n.PcFinder.Result.On() : i18n.PcFinder.Result.Off(), drop,
                    )}
                </div>
                {origin.options.condition !== 'none' ? (
                    <div key="condition" datatest="pc-finder-result-condition" style={labelStyle}>
                        {i18n.PcFinder.Result.Condition(conditionLabel(origin.options))}
                    </div>
                ) : undefined as any}
                <div key="progress" datatest="pc-finder-progress" style={style({ fontSize: px(13), marginTop: px(6) })}>
                    <div key="queues">
                        {i18n.PcFinder.Progress.Queues(count(done), count(run.total))}
                        {' · '}
                        {i18n.PcFinder.Progress.Elapsed(Math.floor(run.elapsedMs / 1000))}
                    </div>
                    <div key="counts">
                        {i18n.PcFinder.Progress.Counts(count(run.success), count(run.fail), count(run.total - done))}
                    </div>
                </div>
                <div key="rate" datatest="pc-finder-rate" data-rate={rate.key}
                     style={style({ color: '#333', fontSize: px(18), fontWeight: 'bold', marginTop: px(6) })}>
                    {rate.text}
                </div>
                {origin.options.condition !== 'none' ? (
                    <div key="pc-rate" datatest="pc-finder-pc-rate"
                         style={style({ color: MUTED_COLOR, fontSize: px(13) })}>
                        {i18n.PcFinder.Rate.Plain(plainRateOf(run, origin))}
                    </div>
                ) : undefined as any}
                <div key="list-status" datatest="pc-finder-list-status" data-list={list.key}
                     style={style({ fontSize: px(13), marginTop: px(2) })}>
                    {list.text}
                </div>

                {0 < run.failQueues.length ? (
                    <div key="fails" style={style({ marginTop: px(8) })}>
                        <div key="head" style={style({ alignItems: 'center', display: 'flex', gap: px(8) })}>
                            <span key="title" style={style({ fontSize: px(13) })}>
                                {i18n.PcFinder.Fails.Title(count(run.failQueues.length))}
                                {origin.options.condition !== 'none' && 0 < pcFinderPlainClearFails(run)
                                    ? ` (${i18n.PcFinder.Fails.PcPossible(count(pcFinderPlainClearFails(run)))})` : ''}
                            </span>
                            <a href="#" key="copy" datatest="btn-pc-finder-copy-fails"
                               className="waves-effect waves-teal btn-flat"
                               style={style({ fontSize: px(12), height: px(28), lineHeight: px(28), padding: '0 8px' })}
                               onclick={prevent(actions.copyPcFinderFailQueues)}>
                                {i18n.PcFinder.Fails.Copy()}
                            </a>
                        </div>
                        <div key="list" style={style({
                            color: MUTED_COLOR, fontFamily: 'monospace', fontSize: px(12), wordBreak: 'break-word',
                        })}>
                            {run.failQueues.slice(0, FAIL_PREVIEW).join(' ')}
                            {FAIL_PREVIEW < run.failQueues.length
                                ? ` ${i18n.PcFinder.Fails.More(count(run.failQueues.length - FAIL_PREVIEW))}` : ''}
                        </div>
                    </div>
                ) : undefined as any}

                {0 < run.solutions.length ? (
                    <div key="import-hint" style={style({ color: MUTED_COLOR, fontSize: px(12), marginTop: px(8) })}>
                        {props.importBlock === 'running' ? i18n.PcFinder.Import.Running()
                            : props.importBlock === 'ai' ? i18n.PcFinder.Import.Ai()
                                : props.treeEnabled ? i18n.PcFinder.Import.Multiple(PC_FINDER_IMPORT_LIMIT)
                                    : i18n.PcFinder.Import.SingleOnly()}
                    </div>
                ) : undefined as any}

                {0 < shown.length ? (
                    <div key="solutions" style={style({
                        display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(10),
                    })}>
                        {shown.map((solution, index) => {
                            const isSelected = run.selectedIds.indexOf(solution.id) !== -1;
                            const share = run.queueCounts !== undefined && origin.inputKind === 'pattern'
                                ? percent(run.queueCounts[solution.id] || 0, run.total) : undefined;
                            return (
                                <a href="#" key={`solution-${solution.id}`} datatest={`pc-finder-solution-${index}`}
                                   data-selected={isSelected ? 'true' : 'false'}
                                   aria-label={i18n.PcFinder.Solution.Select(index + 1)}
                                   aria-pressed={isSelected ? 'true' : 'false'}
                                   style={style({
                                       background: isSelected ? '#e3f2fd' : '#fff',
                                       border: `solid 2px ${isSelected ? EDITOR_ACTIVE_COLOR : '#e0e0e0'}`,
                                       borderRadius: px(4),
                                       color: '#333',
                                       display: 'block',
                                       fontSize: px(11),
                                       lineHeight: px(14),
                                       padding: px(3),
                                       textAlign: 'center',
                                       width: px(72),
                                   })}
                                   onclick={prevent(() => actions.togglePcFinderSolution({ id: solution.id }))}>
                                    <img key="thumbnail" alt="" style={style({ display: 'block', width: '100%' })}
                                         {...lazyThumbnail(() => generateThumbnail(
                                             getPcFinderThumbnailPages(origin.field, solution), 0,
                                             props.guideLineColor, true,
                                         ))}/>
                                    <div key="pieces" style={style({ fontFamily: 'monospace' })}>{solution.pieces}</div>
                                    {share !== undefined ? (
                                        <div key="share">{i18n.PcFinder.Solution.Share(share)}</div>
                                    ) : undefined as any}
                                    {solution.hasEarlyPc ? (
                                        <div key="early" style={style({ color: '#ef6c00' })}>
                                            {i18n.PcFinder.Solution.EarlyPc()}
                                        </div>
                                    ) : undefined as any}
                                </a>
                            );
                        })}
                    </div>
                ) : undefined as any}

                {run.shownCount < run.solutions.length ? (
                    <a href="#" key="show-more" datatest="btn-pc-finder-show-more"
                       className="waves-effect waves-teal btn-flat" style={style({ marginTop: px(6) })}
                       onclick={prevent(actions.showMorePcFinderSolutions)}>
                        {i18n.PcFinder.Solution.ShowMore(count(run.solutions.length - run.shownCount))}
                    </a>
                ) : undefined as any}

                {selected !== undefined ? (
                    // Sticks to the bottom of the scroll area so it stays in view while the cards scroll by
                    <div key="detail" datatest="pc-finder-solution-detail" style={style({
                        background: '#fff', borderTop: 'solid 1px #e0e0e0', bottom: '0', fontSize: px(13),
                        marginTop: px(8), padding: '6px 0', position: 'sticky', wordBreak: 'break-word', zIndex: 2,
                    })}>
                        <div key="queue">{i18n.PcFinder.Solution.Queue(queueOf(selected))}</div>
                        <div key="order">{i18n.PcFinder.Solution.Order(orderOf(selected))}</div>
                    </div>
                ) : undefined as any}

            </div>
        );
    };

    const canRun = !running && plan.error === null && pcFinder.warning === null;
    const canImport = props.importBlock === null;
    const lineChoices = Array.from({ length: PC_FINDER_MAX_LINES }, (_, index) => ({
        value: index + 1, label: `${index + 1}`,
    }));
    const holdChoices = [{ value: 'none', label: i18n.PcFinder.HoldNone() }].concat(
        HOLD_PIECES.map(piece => ({ value: `${piece}`, label: pcFinderPieceLetter(piece) })),
    );

    return (
        <div key="pc-finder-modal-top">
            <div key="mdl-pc-finder" datatest="mdl-pc-finder" className="modal modal-fixed-footer"
                 oncreate={oncreate} ondestroy={destroy}
                 style={style({ height: `min(${px(640)}, 85%)`, maxHeight: '85%', maxWidth: px(480), width: '92%' })}>
                <div key="modal-content" className="modal-content"
                     style={style({ color: '#333', padding: '12px 16px' })}>
                    <div key="title" style={style({ fontSize: px(20), fontWeight: '500', lineHeight: px(28) })}>
                        {i18n.PcFinder.Title()}
                    </div>

                    <div key="origin" style={style({ fontSize: px(13), marginTop: px(6) })}>
                        <div key="summary">
                            {i18n.PcFinder.Origin.Page(props.pageIndex + 1)}
                            {' · '}
                            {kindLabel(plan.start.kind)}
                            {' · '}
                            {rotationSystemLabel(props.rotationSystem)}
                        </div>
                        {plan.start.removesOriginPiece ? (
                            <div key="removes" style={labelStyle}>{i18n.PcFinder.Origin.RemovesPiece()}</div>
                        ) : undefined as any}
                        {originError !== null ? (
                            <div key="blocked" datatest="pc-finder-blocked" style={style({ color: ERROR_COLOR })}>
                                {errorText(originError)}
                            </div>
                        ) : undefined as any}
                        {originError !== null && originError.code === 'classic' ? (
                            <a href="#" key="open-settings" datatest="btn-pc-finder-open-settings"
                               className="waves-effect waves-teal btn-flat"
                               onclick={prevent(() => {
                                   // Two Materialize modals do not stack: leave this one before opening the settings
                                   close();
                                   actions.openUserSettingsModal({ initialTab: 'input' });
                               })}>
                                {i18n.PcFinder.OpenSettings()}
                            </a>
                        ) : undefined as any}
                    </div>

                    <div key="input" style={sectionStyle}>
                        <div key="row" style={rowStyle}>
                            {select({
                                key: 'select-pc-finder-lines',
                                label: i18n.PcFinder.Lines(),
                                value: options.lines,
                                choices: lineChoices,
                                onChange: value => actions.setPcFinderOptions({ lines: Number(value) }),
                            })}
                            {select({
                                key: 'select-pc-finder-hold-piece',
                                label: i18n.PcFinder.HoldPiece(),
                                value: plan.hold !== null ? `${plan.hold}` : 'none',
                                choices: holdChoices,
                                disabled: plan.holdFromInput,
                                onChange: value => actions.setPcFinderHoldPiece({
                                    piece: value === 'none' ? null : Number(value) as Piece,
                                }),
                            })}
                        </div>
                        <label key="queue" style={style({ display: 'block', marginTop: px(8) })}>
                            <span key="label" style={labelStyle}>{i18n.PcFinder.Queue()}</span>
                            <input key="field" type="text" datatest="input-pc-finder-queue"
                                   autocomplete="off" autocapitalize="characters" spellcheck={false}
                                   placeholder={i18n.PcFinder.QueuePlaceholder()} title={i18n.PcFinder.QueueHelp()}
                                   value={pcFinder.input.queueText} disabled={running}
                                   style={style({ fontFamily: 'monospace', height: px(32), margin: '0' })}
                                   oninput={(event: Event) => actions.setPcFinderQueueText({
                                       text: (event.target as HTMLInputElement).value,
                                   })}/>
                        </label>
                        <div key="hint" datatest="pc-finder-hint"
                             data-error={inputError !== null ? inputError.code : ''}
                             style={style({
                                 color: hint.color, fontSize: px(12), minHeight: px(16), wordBreak: 'break-word',
                             })}>
                            {hint.text}
                        </div>
                    </div>

                    <div key="options" style={sectionStyle}>
                        <div key="switches" style={rowStyle}>
                            {toggle({
                                key: 'switch-pc-finder-hold',
                                label: i18n.PcFinder.UseHold(),
                                checked: options.useHold,
                                onChange: checked => actions.setPcFinderOptions({ useHold: checked }),
                            })}
                            {props.rotationSystem === 'srsPlus' ? toggle({
                                key: 'switch-pc-finder-180',
                                label: i18n.PcFinder.Use180(),
                                checked: options.use180,
                                onChange: checked => actions.setPcFinderOptions({ use180: checked }),
                            }) : undefined as any}
                            <div key="drop" role="group" aria-label={i18n.PcFinder.Drop()} style={style({ display: 'flex' })}>
                                {segment('segment-pc-finder-drop-soft', i18n.PcFinder.SoftDrop(), options.dropMode === 'soft',
                                         () => actions.setPcFinderOptions({ dropMode: 'soft' }))}
                                {segment('segment-pc-finder-drop-hard', i18n.PcFinder.HardDrop(), options.dropMode === 'hard',
                                         () => actions.setPcFinderOptions({ dropMode: 'hard' }))}
                            </div>
                        </div>
                        <div key="condition" style={rowStyle}>
                            {select({
                                key: 'select-pc-finder-condition',
                                label: i18n.PcFinder.Condition.Label(),
                                value: options.condition,
                                choices: PC_FINDER_CONDITIONS.map(kind => ({
                                    value: kind,
                                    label: conditionName(kind),
                                    disabled: blockOf(kind) !== null,
                                })),
                                onChange: value => actions.setPcFinderOptions({
                                    condition: value as PcFinderConditionKind,
                                }),
                            })}
                            {options.condition === 'tspin' ? select({
                                key: 'select-pc-finder-tspin-lines',
                                label: i18n.PcFinder.Condition.Lines(),
                                value: options.tspinLines,
                                choices: [0, 1, 2, 3].map(lines => ({
                                    value: lines,
                                    label: lines === 0 ? i18n.PcFinder.Condition.AnyLines() : TSPIN_LINE_NAMES[lines],
                                })),
                                onChange: value => actions.setPcFinderOptions({
                                    tspinLines: Number(value) as PcFinderOptions['tspinLines'],
                                }),
                            }) : undefined as any}
                            {options.condition === 'tspin' ? toggle({
                                key: 'switch-pc-finder-tspin-mini',
                                label: i18n.PcFinder.Condition.Mini(),
                                checked: options.tspinMini,
                                onChange: checked => actions.setPcFinderOptions({ tspinMini: checked }),
                            }) : undefined as any}
                            {options.condition === 'allspin' ? select({
                                key: 'select-pc-finder-allspin-target',
                                label: i18n.PcFinder.Condition.Target(),
                                value: options.allspinExcludeT ? 'nonT' : 'all',
                                choices: [
                                    { value: 'all', label: i18n.PcFinder.Condition.AllPieces() },
                                    { value: 'nonT', label: i18n.PcFinder.Condition.NonT() },
                                ],
                                onChange: value => actions.setPcFinderOptions({ allspinExcludeT: value === 'nonT' }),
                            }) : undefined as any}
                        </div>
                        {conditionError !== null || conditional || 0 < unavailable.length ? (
                            <div key="condition-note" datatest="pc-finder-condition-note"
                                 data-error={conditionError !== null ? conditionError.code : ''}
                                 data-unavailable={unavailable.map(item => item.code).join(' ')}
                                 style={style({ fontSize: px(12), marginTop: px(4) })}>
                                {conditionError !== null ? (
                                    <div key="error" style={style({ color: ERROR_COLOR })}>
                                        {errorText(conditionError)}
                                    </div>
                                ) : undefined as any}
                                {conditionError === null && conditional ? (
                                    <div key="slow" style={style({ color: MUTED_COLOR })}>
                                        {i18n.PcFinder.Condition.SlowNote()}
                                    </div>
                                ) : undefined as any}
                                {unavailable
                                    .filter(item => conditionError === null || item.code !== conditionError.code)
                                    .map(item => (
                                        <div key={item.code} style={style({ color: MUTED_COLOR })}>
                                            {errorText(item)}
                                        </div>
                                    ))}
                            </div>
                        ) : undefined as any}
                        <div key="limits" style={rowStyle}>
                            {select({
                                key: 'select-pc-finder-solution-limit',
                                label: i18n.PcFinder.SolutionLimit(),
                                value: options.solutionLimit,
                                choices: PC_FINDER_SOLUTION_LIMITS.map(value => ({ value, label: count(value) })),
                                onChange: value => actions.setPcFinderOptions({ solutionLimit: Number(value) }),
                            })}
                            {select({
                                key: 'select-pc-finder-time-limit',
                                label: i18n.PcFinder.TimeLimit(),
                                // A conditional search keeps its own, longer limit
                                value: conditional ? options.conditionTimeLimitSec : options.timeLimitSec,
                                choices: PC_FINDER_TIME_LIMITS.map(value => ({
                                    value, label: i18n.PcFinder.Seconds(value),
                                })),
                                onChange: value => actions.setPcFinderOptions(conditional
                                    ? { conditionTimeLimitSec: Number(value) } : { timeLimitSec: Number(value) }),
                            })}
                        </div>
                    </div>

                    <div key="run" style={style({ marginTop: px(12) })}>
                        {running ? (
                            <a href="#" key="btn-stop" datatest="btn-pc-finder-stop" className="waves-effect waves-light btn red"
                               onclick={prevent(actions.stopPcFinderSearch)}>
                                {i18n.PcFinder.Stop()}
                            </a>
                        ) : (
                            <a href="#" key="btn-run" datatest="btn-pc-finder-run"
                               className={`waves-effect waves-light btn${canRun ? '' : ' disabled'}`}
                               aria-disabled={canRun ? 'false' : 'true'}
                               onclick={prevent(() => {
                                   if (canRun) {
                                       actions.startPcFinderSearch();
                                   }
                               })}>
                                {i18n.PcFinder.Run()}
                            </a>
                        )}
                        {pcFinder.warning !== null ? (
                            <div key="warning" datatest="pc-finder-warning" style={style({
                                background: '#fff8e1', border: 'solid 1px #ffe082', borderRadius: px(4),
                                fontSize: px(13), marginTop: px(8), padding: px(8),
                            })}>
                                <div key="text">{i18n.PcFinder.Warning.Text(count(pcFinder.warning))}</div>
                                <a href="#" key="continue" datatest="btn-pc-finder-warning-continue"
                                   className="waves-effect waves-teal btn-flat"
                                   onclick={prevent(() => actions.startPcFinderSearch({ confirmed: true }))}>
                                    {i18n.PcFinder.Warning.Continue()}
                                </a>
                                <a href="#" key="cancel" datatest="btn-pc-finder-warning-cancel"
                                   className="waves-effect waves-teal btn-flat"
                                   onclick={prevent(actions.cancelPcFinderWarning)}>
                                    {i18n.PcFinder.Warning.Cancel()}
                                </a>
                            </div>
                        ) : undefined as any}
                    </div>

                    {result()}
                </div>

                <div key="modal-footer" className="modal-footer">
                    <a href="#" key="btn-import" datatest="btn-pc-finder-import"
                       className={`waves-effect waves-teal btn-flat${canImport ? '' : ' disabled'}`}
                       aria-disabled={canImport ? 'false' : 'true'}
                       onclick={prevent(() => {
                           if (canImport) {
                               actions.importPcFinderSolutions();
                           }
                       })}>
                        {i18n.PcFinder.Import.Button(run.selectedIds.length)}
                    </a>
                    <a href="#" key="btn-close" datatest="btn-pc-finder-close" className="waves-effect waves-teal btn-flat"
                       onclick={prevent(close)}>
                        {i18n.PcFinder.Close()}
                    </a>
                </div>
            </div>
        </div>
    );
};
