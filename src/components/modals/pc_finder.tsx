import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { Piece } from '../../lib/enums';
import { rotationSystemLabel } from '../../lib/input_snapshot';
import { formatActionLabel } from '../../lib/input_stats';
import {
    pcFinderConditionBlock, PcFinderOriginStatus, PcFinderPlan, PcFinderPlanError,
} from '../../lib/pc_finder/plan';
import {
    getPcFinderOriginThumbnailPages, getPcFinderStepPages, getPcFinderThumbnailPages,
} from '../../lib/pc_finder/solution_pages';
import { PcFinderOriginKind } from '../../lib/pc_finder/start';
import {
    defaultPcFinderUiState, PC_FINDER_CONDITIONS, PC_FINDER_SOLUTION_LIMITS, PC_FINDER_TIME_LIMITS,
    PcFinderConditionKind, PcFinderOptions, pcFinderPlainClearFails, PcFinderRun, PcFinderRunOrigin, PcFinderState,
    pcFinderTimeLimitSec, PcFinderUiState,
} from '../../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_MAX_LINES, PC_FINDER_QUEUE_LIMIT, pcFinderPieceLetter, pcFinderQueueText,
    PcFinderSolution, PcFinderStep,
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
    validLines: number[];
    originStatus: PcFinderOriginStatus;
    pageIndex: number;
    rotationSystem: RotationSystem;
    treeEnabled: boolean;
    importBlock: 'running' | 'ai' | 'originChanged' | 'noSelection' | null;
    guideLineColor: boolean;
    displayWidth: number;
    isEditorScreen: boolean;
    actions: {
        closePcFinderModal: () => void;
        setPcFinderOptions: (data: Partial<PcFinderOptions>) => void;
        setPcFinderQueueText: (data: { text: string }) => void;
        setPcFinderHoldPiece: (data: { piece: Piece | null }) => void;
        resetPcFinderHoldPiece: () => void;
        resetPcFinderInput: () => void;
        setPcFinderUi: (data: Partial<PcFinderUiState>) => void;
        startPcFinderSearch: (data?: { confirmed?: boolean }) => void;
        cancelPcFinderWarning: () => void;
        stopPcFinderSearch: () => void;
        togglePcFinderSolution: (data: { id: string }) => void;
        selectAllPcFinderSolutions: (data: { ids: string[] }) => void;
        clearPcFinderSelection: () => void;
        previewPcFinderSolution: (data: { id: string | null }) => void;
        showMorePcFinderSolutions: () => void;
        copyPcFinderFailQueues: () => void;
        returnToPcFinderOrigin: () => void;
        enableTreeForPcFinder: () => void;
        importPcFinderSolutions: () => void;
        openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => void;
    };
}

const HOLD_PIECES = [Piece.I, Piece.O, Piece.T, Piece.L, Piece.J, Piece.S, Piece.Z];
const FAIL_PREVIEW = 50;
const WIDE_LAYOUT_MIN_WIDTH = 820;
const ERROR_COLOR = '#c62828';
const MUTED_COLOR = '#666';
const WARN_BG = '#fff8e1';
const WARN_BORDER = '#ffe082';
const SUCCESS_COLOR = '#2e7d32';
const PLAIN_CLEAR_COLOR = '#ef6c00';

const count = (value: number): string => value.toLocaleString('en-US');
const percent = (part: number, whole: number): string => (whole <= 0 ? '0.00' : (part / whole * 100).toFixed(2));
const widthPct = (part: number, whole: number): string => (
    whole <= 0 ? '0%' : `${Math.max(0, Math.min(100, (part / whole) * 100)).toFixed(2)}%`
);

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
    error !== null && error.code === 'conditionNeedsSoftDrop'
);

const conditionName = (kind: PcFinderConditionKind): string => {
    switch (kind) {
    case 'tspin': return i18n.PcFinder.Condition.TSpin();
    case 'quad': return i18n.PcFinder.Condition.Quad();
    case 'b2b': return i18n.PcFinder.Condition.B2b();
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
    return name;
};

const statusOf = (run: PcFinderRun): { key: string; text: string } => {
    switch (run.status) {
    case 'running':
        return run.phase === 'enumerate'
            ? { key: 'running', text: i18n.PcFinder.Status.Enumerating() }
            : { key: 'running', text: i18n.PcFinder.Status.Running() };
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

const stepText = (step: PcFinderStep): string => {
    const action = formatActionLabel({
        clearedLines: step.cleared, spin: step.spin, perfectClear: false, piece: step.piece,
    });
    return (step.hold === 'none' ? '' : 'HOLD → ') + pcFinderPieceLetter(step.piece)
        + (action !== '' ? `(${action})` : '');
};

const queueOf = (solution: PcFinderSolution): string => (
    solution.hold !== 0 ? `[${pcFinderPieceLetter(solution.hold)}] ${solution.queue}` : solution.queue
);

const appendPatternToken = (current: string, token: string): string => {
    const trimmed = current.trim();
    if (trimmed === '') {
        return token;
    }
    return trimmed.endsWith(',') ? `${trimmed}${token}` : `${trimmed},${token}`;
};

const labelStyle = style({ color: MUTED_COLOR, fontSize: px(12), lineHeight: px(16) });
const rowStyle = style({ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(10), marginTop: px(8) });
const selectStyle = style({ display: 'block', fontSize: px(13), height: px(30), margin: '0', width: 'auto' });
const sectionStyle = style({ borderTop: 'solid 1px #e0e0e0', marginTop: px(10), paddingTop: px(8) });
const chipStyle = (active: boolean, disabled = false) => style({
    alignItems: 'center',
    background: active ? EDITOR_ACTIVE_COLOR : '#f5f5f5',
    border: `solid 1px ${active ? EDITOR_ACTIVE_COLOR : '#d0d0d0'}`,
    borderRadius: px(12),
    color: active ? '#fff' : '#333',
    cursor: disabled ? 'default' : 'pointer',
    display: 'inline-flex',
    fontSize: px(11),
    lineHeight: px(20),
    opacity: disabled ? 0.5 : 1,
    padding: '0 8px',
    whiteSpace: 'nowrap',
});
const quickFixStyle = style({
    background: '#fff',
    border: `solid 1px ${EDITOR_ACTIVE_COLOR}`,
    borderRadius: px(4),
    color: EDITOR_ACTIVE_COLOR,
    cursor: 'pointer',
    display: 'inline-block',
    fontSize: px(12),
    lineHeight: px(24),
    marginRight: px(6),
    marginTop: px(4),
    padding: '0 8px',
    whiteSpace: 'nowrap',
});

export const PcFinderModal: Component<PcFinderModalProps> = (props) => {
    const { pcFinder, plan, actions } = props;
    const { options, run } = pcFinder;
    const ui = pcFinder.ui ?? defaultPcFinderUiState;
    const running = run.status === 'running';
    const origin = run.origin;
    const hasRun = run.status !== 'idle' && origin !== undefined;
    const wide = hasRun && props.displayWidth >= WIDE_LAYOUT_MIN_WIDTH;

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
        disabled?: boolean; extraLabel?: any; onChange: (value: string) => void;
    }) => (
        <label key={config.key} style={style({ display: 'block' })}>
            <span key="label-row" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                <span key="label" style={labelStyle}>{config.label}</span>
                {config.extraLabel}
            </span>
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

    const originError = isOriginError(plan.error) && plan.error !== null ? plan.error : null;
    const inputError = plan.error !== null && originError === null && !isConditionError(plan.error) ? plan.error : null;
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
    const canRun = !running && plan.error === null && pcFinder.warning === null;
    const canImport = props.importBlock === null;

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

    const lineChoices = Array.from({ length: PC_FINDER_MAX_LINES }, (_, index) => ({
        value: index + 1, label: `${index + 1}`,
    }));
    const holdChoices = [{ value: 'none', label: i18n.PcFinder.HoldNone() }].concat(
        HOLD_PIECES.map(piece => ({ value: `${piece}`, label: pcFinderPieceLetter(piece) })),
    );

    // Quick-fix line choices when Lines height / empty cell count blocks the search
    const showLineFixes = originError !== null
        && originError.code === 'blocked'
        && (originError.reason === 'aboveLines' || originError.reason === 'notMultipleOfFour')
        && props.validLines.length > 0;

    // Detect stale manual queue/hold carried over from a different page
    const hasManualInput = pcFinder.input.queueText !== '' || pcFinder.input.holdTouched;
    const staleInputPage = hasManualInput
        && ui.inputOriginPageIndex !== null
        && ui.inputOriginPageIndex !== props.pageIndex
        ? ui.inputOriginPageIndex : null;

    const originThumbKey = `${props.pageIndex}:${plan.start.kind}:${plan.start.rows.join(',')}`
        + `:${props.guideLineColor ? 1 : 0}`;
    const originThumbSrc = generateThumbnail(
        getPcFinderOriginThumbnailPages(plan.start.field, originThumbKey), 0, props.guideLineColor, true,
    );

    // Dynamic quick-insert pattern chips
    const neededCount = (() => {
        if (plan.required === null) {
            return plan.start.pieceCount > 0 ? plan.start.pieceCount : null;
        }
        if (pcFinder.input.queueText.trim() === '') {
            return plan.required;
        }
        if (plan.available !== null && plan.available < plan.required) {
            return plan.required - plan.available;
        }
        return null;
    })();
    const presetChips: { key: string; label: string; token: string }[] = [];
    if (neededCount !== null && 1 <= neededCount && neededCount < 7) {
        presetChips.push({ key: 'need', label: `*p${neededCount}`, token: `*p${neededCount}` });
    }
    presetChips.push({ key: 'p7', label: '*p7', token: '*p7' });
    presetChips.push({ key: 'bag', label: '*!', token: '*!' });

    const setupSummaryText = (() => {
        const parts: string[] = [
            `Lines ${options.lines}`,
            plan.queueLabel !== '' ? plan.queueLabel
                : (pcFinder.input.queueText.trim() !== '' ? pcFinder.input.queueText.trim() : '—'),
        ];
        if (options.dropMode === 'hard') {
            parts.push(i18n.PcFinder.HardDropOnly());
        }
        if (options.condition !== 'none') {
            parts.push(conditionName(options.condition));
        }
        return parts.join(' · ');
    })();

    const setupExpanded = wide || !hasRun || !ui.setupCollapsed;

    const setupSection = () => (
        <div key="setup">
            {hasRun && !wide ? (
                <div key="setup-bar" style={style({
                    alignItems: 'center',
                    background: '#f5f5f5',
                    border: 'solid 1px #e0e0e0',
                    borderRadius: px(4),
                    display: 'flex',
                    gap: px(8),
                    justifyContent: 'space-between',
                    marginBottom: setupExpanded ? px(8) : '0',
                    padding: '4px 8px',
                })}>
                    <span key="summary" style={style({
                        color: '#444', fontSize: px(12), overflow: 'hidden', textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    })}>
                        {setupSummaryText}
                    </span>
                    <a href="#" key="toggle" datatest="btn-pc-finder-toggle-setup"
                       style={style({
                           color: EDITOR_ACTIVE_COLOR, flexShrink: 0, fontSize: px(12), fontWeight: '500',
                           whiteSpace: 'nowrap',
                       })}
                       onclick={prevent(() => actions.setPcFinderUi({ setupCollapsed: !ui.setupCollapsed }))}>
                        {setupExpanded ? i18n.PcFinder.HideConditions() : i18n.PcFinder.EditConditions()}
                    </a>
                </div>
            ) : undefined as any}

            {setupExpanded ? (
                <div key="setup-body">
                    <div key="origin" style={style({
                        alignItems: 'flex-start', display: 'flex', gap: px(10), fontSize: px(13),
                    })}>
                        <img key="origin-thumb" alt="" src={originThumbSrc} style={style({
                            border: 'solid 1px #ccc', borderRadius: px(2), flexShrink: 0, width: px(42),
                        })}/>
                        <div key="origin-text" style={style({ flex: '1 1 auto', minWidth: '0' })}>
                            <div key="summary" style={style({ fontWeight: '500' })}>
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
                                <div key="blocked" datatest="pc-finder-blocked"
                                     style={style({ color: ERROR_COLOR, fontSize: px(12), marginTop: px(2) })}>
                                    {errorText(originError)}
                                </div>
                            ) : undefined as any}
                            {showLineFixes ? (
                                <div key="line-fixes">
                                    {props.validLines.map(lines => (
                                        <a href="#" key={`fix-lines-${lines}`}
                                           datatest={`btn-pc-finder-fix-lines-${lines}`}
                                           style={quickFixStyle}
                                           onclick={prevent(() => {
                                               if (!running) {
                                                   actions.setPcFinderOptions({ lines });
                                               }
                                           })}>
                                            {i18n.PcFinder.FixLines(lines)}
                                        </a>
                                    ))}
                                </div>
                            ) : undefined as any}
                            {originError !== null && originError.code === 'classic' ? (
                                <a href="#" key="open-settings" datatest="btn-pc-finder-open-settings"
                                   style={quickFixStyle}
                                   onclick={prevent(() => {
                                       // Two Materialize modals do not stack: leave this one before opening settings
                                       close();
                                       actions.openUserSettingsModal({ initialTab: 'input' });
                                   })}>
                                    {i18n.PcFinder.OpenSettings()}
                                </a>
                            ) : undefined as any}
                        </div>
                    </div>

                    {staleInputPage !== null ? (
                        <div key="stale-input" datatest="pc-finder-stale-input" style={style({
                            alignItems: 'center',
                            background: '#eef6fc',
                            border: 'solid 1px #bbdefb',
                            borderRadius: px(4),
                            display: 'flex',
                            flexWrap: 'wrap',
                            fontSize: px(12),
                            gap: px(6),
                            justifyContent: 'space-between',
                            marginTop: px(8),
                            padding: '4px 8px',
                        })}>
                            <span key="text">{i18n.PcFinder.StaleInputNotice(staleInputPage + 1)}</span>
                            <a href="#" key="reset" datatest="btn-pc-finder-reset-input"
                               style={style({ color: EDITOR_ACTIVE_COLOR, fontWeight: '500', whiteSpace: 'nowrap' })}
                               onclick={prevent(() => {
                                   if (!running) {
                                       actions.resetPcFinderInput();
                                   }
                               })}>
                                {i18n.PcFinder.ResetInput()}
                            </a>
                        </div>
                    ) : undefined as any}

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
                                extraLabel: pcFinder.input.holdTouched && !plan.holdFromInput && !running ? (
                                    <a href="#" key="reset-hold" datatest="btn-pc-finder-reset-hold"
                                       style={style({ color: EDITOR_ACTIVE_COLOR, fontSize: px(11) })}
                                       onclick={prevent(actions.resetPcFinderHoldPiece)}>
                                        {i18n.PcFinder.ResetHold()}
                                    </a>
                                ) : undefined,
                                onChange: value => actions.setPcFinderHoldPiece({
                                    piece: value === 'none' ? null : Number(value) as Piece,
                                }),
                            })}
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
                        </div>

                        {options.condition === 'tspin' ? (
                            <div key="tspin-details" style={rowStyle}>
                                {select({
                                    key: 'select-pc-finder-tspin-lines',
                                    label: i18n.PcFinder.Condition.Lines(),
                                    value: options.tspinLines,
                                    choices: [0, 1, 2, 3].map(lines => ({
                                        value: lines,
                                        label: lines === 0 ? i18n.PcFinder.Condition.AnyLines()
                                            : TSPIN_LINE_NAMES[lines],
                                    })),
                                    onChange: value => actions.setPcFinderOptions({
                                        tspinLines: Number(value) as PcFinderOptions['tspinLines'],
                                    }),
                                })}
                                {toggle({
                                    key: 'switch-pc-finder-tspin-mini',
                                    label: i18n.PcFinder.Condition.Mini(),
                                    checked: options.tspinMini,
                                    onChange: checked => actions.setPcFinderOptions({ tspinMini: checked }),
                                })}
                            </div>
                        ) : undefined as any}

                        <div key="queue-wrap" style={style({ marginTop: px(8) })}>
                            <div key="queue-head" style={style({
                                alignItems: 'center', display: 'flex', justifyContent: 'space-between',
                            })}>
                                <span key="label" style={labelStyle}>{i18n.PcFinder.Queue()}</span>
                                <a href="#" key="help-toggle" datatest="btn-pc-finder-queue-help"
                                   aria-expanded={ui.helpOpen ? 'true' : 'false'}
                                   style={style({ color: EDITOR_ACTIVE_COLOR, fontSize: px(11) })}
                                   onclick={prevent(() => actions.setPcFinderUi({ helpOpen: !ui.helpOpen }))}>
                                    {`? ${i18n.PcFinder.QueueHelpToggle()}`}
                                </a>
                            </div>
                            <div key="queue-input-row" style={style({ position: 'relative' })}>
                                <input key="field" type="text" datatest="input-pc-finder-queue"
                                       autocomplete="off" autocapitalize="characters" spellcheck={false}
                                       placeholder={i18n.PcFinder.QueuePlaceholder()} title={i18n.PcFinder.QueueHelp()}
                                       value={pcFinder.input.queueText} disabled={running}
                                       style={style({
                                           boxSizing: 'border-box', fontFamily: 'monospace', height: px(32),
                                           margin: '0', paddingRight: pcFinder.input.queueText !== '' ? px(26) : '0',
                                       })}
                                       onkeydown={(event: KeyboardEvent) => {
                                           if (event.key === 'Enter' && canRun) {
                                               event.preventDefault();
                                               actions.startPcFinderSearch();
                                           }
                                       }}
                                       oninput={(event: Event) => actions.setPcFinderQueueText({
                                           text: (event.target as HTMLInputElement).value,
                                       })}/>
                                {pcFinder.input.queueText !== '' && !running ? (
                                    <a href="#" key="clear" datatest="btn-pc-finder-queue-clear"
                                       aria-label={i18n.PcFinder.QueueClear()}
                                       style={style({
                                           alignItems: 'center', color: '#777', display: 'flex', fontSize: px(16),
                                           height: px(28), justifyContent: 'center', position: 'absolute',
                                           right: '0', top: '2px', width: px(24),
                                       })}
                                       onclick={prevent(() => actions.setPcFinderQueueText({ text: '' }))}>
                                        ×
                                    </a>
                                ) : undefined as any}
                            </div>

                            {ui.helpOpen ? (
                                <div key="help-box" datatest="pc-finder-queue-help-box" style={style({
                                    background: '#f5f5f5', border: 'solid 1px #e0e0e0', borderRadius: px(4),
                                    color: '#444', fontSize: px(11), lineHeight: px(16), marginTop: px(4),
                                    padding: '4px 8px',
                                })}>
                                    {i18n.PcFinder.QueueHelp()}
                                </div>
                            ) : undefined as any}

                            <div key="presets" style={style({
                                alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(4), marginTop: px(4),
                            })}>
                                {pageQueue !== null && pageQueue.draws.length > 0 ? (
                                    <a href="#" key="use-page-queue" datatest="btn-pc-finder-use-page-queue"
                                       style={chipStyle(false, running)}
                                       onclick={prevent(() => {
                                           if (!running) {
                                               actions.setPcFinderQueueText({
                                                   text: pcFinderQueueText(pageQueue.draws),
                                               });
                                           }
                                       })}>
                                        {i18n.PcFinder.UsePageQueue()}
                                    </a>
                                ) : undefined as any}
                                {presetChips.map(chip => (
                                    <a href="#" key={chip.key} datatest={`btn-pc-finder-preset-${chip.key}`}
                                       style={chipStyle(false, running)}
                                       onclick={prevent(() => {
                                           if (!running) {
                                               actions.setPcFinderQueueText({
                                                   text: appendPatternToken(pcFinder.input.queueText, chip.token),
                                               });
                                           }
                                       })}>
                                        {chip.label}
                                    </a>
                                ))}
                            </div>

                            <div key="hint" datatest="pc-finder-hint"
                                 data-error={inputError !== null ? inputError.code : ''}
                                 style={style({
                                     color: hint.color, fontSize: px(12), marginTop: px(4), minHeight: px(16),
                                     wordBreak: 'break-word',
                                 })}>
                                {hint.text}
                            </div>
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
                            {toggle({
                                key: 'switch-pc-finder-hard-drop-only',
                                label: i18n.PcFinder.HardDropOnly(),
                                checked: options.dropMode === 'hard',
                                onChange: checked => actions.setPcFinderOptions({
                                    dropMode: checked ? 'hard' : 'soft',
                                }),
                            })}
                        </div>

                        {conditionError !== null || conditional || 0 < unavailable.length ? (
                            <div key="condition-note" datatest="pc-finder-condition-note"
                                 data-error={conditionError !== null ? conditionError.code : ''}
                                 data-unavailable={unavailable.map(item => item.code).join(' ')}
                                 style={style({ fontSize: px(12), marginTop: px(6) })}>
                                {conditionError !== null ? (
                                    <div key="error" style={style({ color: ERROR_COLOR })}>
                                        <div>{errorText(conditionError)}</div>
                                        {conditionError.code === 'conditionNeedsSoftDrop' ? (
                                            <a href="#" key="fix-softdrop" datatest="btn-pc-finder-fix-softdrop"
                                               style={quickFixStyle}
                                               onclick={prevent(() => {
                                                   if (!running) {
                                                       actions.setPcFinderOptions({ dropMode: 'soft' });
                                                   }
                                               })}>
                                                {i18n.PcFinder.FixSoftDrop()}
                                            </a>
                                        ) : undefined as any}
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

                        <div key="advanced-wrap" style={style({ marginTop: px(8) })}>
                            <a href="#" key="advanced-toggle" datatest="btn-pc-finder-advanced-toggle"
                               aria-expanded={ui.advancedOpen ? 'true' : 'false'}
                               style={style({
                                   alignItems: 'center', color: '#444', display: 'inline-flex', fontSize: px(12),
                                   gap: px(6),
                               })}
                               onclick={prevent(() => actions.setPcFinderUi({ advancedOpen: !ui.advancedOpen }))}>
                                <span key="caret">{ui.advancedOpen ? '▾' : '▸'}</span>
                                <span key="title" style={style({ fontWeight: '500' })}>
                                    {i18n.PcFinder.AdvancedOptions()}
                                </span>
                                <span key="summary" style={labelStyle}>
                                    {i18n.PcFinder.AdvancedSummary(
                                        count(options.solutionLimit), pcFinderTimeLimitSec(options),
                                    )}
                                </span>
                            </a>
                            {ui.advancedOpen ? (
                                <div key="limits" style={rowStyle}>
                                    {select({
                                        key: 'select-pc-finder-solution-limit',
                                        label: i18n.PcFinder.SolutionLimit(),
                                        value: options.solutionLimit,
                                        choices: PC_FINDER_SOLUTION_LIMITS.map(value => ({
                                            value, label: count(value),
                                        })),
                                        onChange: value => actions.setPcFinderOptions({
                                            solutionLimit: Number(value),
                                        }),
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
                                            ? { conditionTimeLimitSec: Number(value) }
                                            : { timeLimitSec: Number(value) }),
                                    })}
                                </div>
                            ) : undefined as any}
                        </div>
                    </div>
                </div>
            ) : undefined as any}
        </div>
    );

    // Filter solutions (early PC + piece subset) shared between the list and viewer
    const filterLetters = ui.pieceFilter.map(pcFinderPieceLetter);
    const filtered = hasRun ? run.solutions.filter((solution) => {
        if (ui.hideEarlyPc && solution.hasEarlyPc) {
            return false;
        }
        for (const letter of filterLetters) {
            if (solution.pieces.indexOf(letter) === -1) {
                return false;
            }
        }
        return true;
    }) : [];
    const isFiltered = ui.hideEarlyPc || filterLetters.length > 0;
    const previewed = hasRun && ui.previewId !== null
        ? run.solutions.find(solution => solution.id === ui.previewId)
        : undefined;

    const resultSection = () => {
        if (!hasRun || origin === undefined) {
            return undefined as any;
        }
        const rate = rateOf(run, origin);
        const list = listStatusOf(run);
        const status = statusOf(run);
        const done = run.success + run.fail;
        const drop = origin.options.dropMode === 'soft' ? i18n.PcFinder.SoftDrop() : i18n.PcFinder.HardDrop();
        const with180 = origin.rotationSystem === 'srsPlus' && origin.options.use180;
        const rotation = rotationSystemLabel(origin.rotationSystem)
            + (with180 ? ` ${i18n.PcFinder.Result.With180()}` : '');
        const plainClearFails = origin.options.condition !== 'none' ? pcFinderPlainClearFails(run) : 0;
        const trueFails = Math.max(0, run.fail - plainClearFails);

        const hasAnyEarlyPc = run.solutions.some(solution => solution.hasEarlyPc);
        const distinctPieceSets = new Set(run.solutions.map(solution => solution.pieces));
        const showPieceFilter = distinctPieceSets.size > 1;
        const shown = filtered.slice(0, run.shownCount);
        const selectableIds = filtered.slice(0, PC_FINDER_IMPORT_LIMIT).map(solution => solution.id);
        const allSelectableSelected = selectableIds.length > 0
            && selectableIds.every(id => run.selectedIds.indexOf(id) !== -1);

        const togglePieceFilter = (piece: Piece) => {
            const exists = ui.pieceFilter.indexOf(piece) !== -1;
            const next = exists
                ? ui.pieceFilter.filter(item => item !== piece)
                : ui.pieceFilter.concat([piece]);
            actions.setPcFinderUi({ pieceFilter: next });
        };

        const importCheckbox = (config: {
            key: string; datatest: string; label: string; checked: boolean; onChange: (checked: boolean) => void;
        }) => (
            <label key={config.key} className="pc-finder-checkbox-pill" style={style({
                alignItems: 'center',
                background: config.checked ? '#e3f2fd' : '#f5f7fa',
                border: `solid 1px ${config.checked ? EDITOR_ACTIVE_COLOR : '#cfd8dc'}`,
                borderRadius: px(6),
                color: config.checked ? '#0d47a1' : '#263238',
                cursor: 'pointer',
                display: 'inline-flex',
                gap: px(6),
                padding: '4px 10px 4px 8px',
                userSelect: 'none',
            })}>
                {/* Wrapped so <input> has no sibling <span>, preventing Materialize's duplicate pseudo-checkbox */}
                <span key="box" style={style({
                    alignItems: 'center',
                    background: config.checked ? EDITOR_ACTIVE_COLOR : '#fff',
                    border: `solid 2px ${config.checked ? EDITOR_ACTIVE_COLOR : '#78909c'}`,
                    borderRadius: px(3),
                    boxSizing: 'border-box',
                    display: 'inline-flex',
                    flexShrink: 0,
                    height: px(16),
                    justifyContent: 'center',
                    position: 'relative',
                    width: px(16),
                })}>
                    <input type="checkbox" datatest={config.datatest} className="pc-finder-checkbox-input"
                           checked={config.checked}
                           onupdate={(element: HTMLInputElement) => {
                               if (element.checked !== config.checked) {
                                   element.checked = config.checked;
                               }
                           }}
                           onchange={(event: Event) => config.onChange((event.target as HTMLInputElement).checked)}/>
                    {config.checked ? (
                        <svg key="check" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"
                             style={style({ display: 'block', pointerEvents: 'none' })}>
                            <path d="M2 6.2L4.8 9L10 3.2" fill="none" stroke="#fff" stroke-width="2.2"
                                  stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                    ) : undefined as any}
                </span>
                <span key="label" style={style({
                    fontSize: px(12),
                    fontWeight: config.checked ? '600' : '500',
                    lineHeight: px(18),
                    whiteSpace: 'nowrap',
                })}>{config.label}</span>
            </label>
        );

        return (
            <div key="result" style={wide ? style({}) : sectionStyle}>
                {props.originStatus.kind !== 'match' ? (
                    <div key="origin-mismatch" datatest="pc-finder-origin-mismatch" style={style({
                        alignItems: 'center',
                        background: WARN_BG,
                        border: `solid 1px ${WARN_BORDER}`,
                        borderRadius: px(4),
                        display: 'flex',
                        flexWrap: 'wrap',
                        fontSize: px(12),
                        gap: px(8),
                        justifyContent: 'space-between',
                        marginBottom: px(8),
                        padding: '6px 8px',
                    })}>
                        <span key="msg">
                            {props.originStatus.kind === 'moved'
                                ? i18n.PcFinder.OriginMismatch.Moved(
                                    props.originStatus.pageIndex + 1, props.pageIndex + 1,
                                )
                                : i18n.PcFinder.OriginMismatch.Changed()}
                        </span>
                        {props.originStatus.kind === 'moved' ? (
                            <a href="#" key="return" datatest="btn-pc-finder-return-origin"
                               style={style({
                                   color: EDITOR_ACTIVE_COLOR, fontWeight: '600', whiteSpace: 'nowrap',
                               })}
                               onclick={prevent(actions.returnToPcFinderOrigin)}>
                                {i18n.PcFinder.OriginMismatch.Return(props.originStatus.pageIndex + 1)}
                            </a>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}

                <div key="status-row" style={style({ alignItems: 'center', display: 'flex', gap: px(8) })}>
                    {running ? (
                        <div key="spinner" className="preloader-wrapper active"
                             style={style({ flexShrink: 0, height: px(16), width: px(16) })}>
                            <div className="spinner-layer spinner-blue-only">
                                <div className="circle-clipper left"><div className="circle"/></div>
                                <div className="gap-patch"><div className="circle"/></div>
                                <div className="circle-clipper right"><div className="circle"/></div>
                            </div>
                        </div>
                    ) : undefined as any}
                    <div key="status" datatest="pc-finder-status" data-status={status.key}
                         style={style({ color: run.status === 'failed' ? ERROR_COLOR : '#333', fontWeight: 'bold' })}>
                        {status.text}
                    </div>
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

                {run.total > 0 ? (
                    <div key="progress-bar" aria-hidden="true" style={style({
                        background: '#e0e0e0',
                        borderRadius: px(3),
                        display: 'flex',
                        height: px(6),
                        marginTop: px(6),
                        overflow: 'hidden',
                        width: '100%',
                    })}>
                        <div key="bar-success" style={style({
                            background: SUCCESS_COLOR, height: '100%', width: widthPct(run.success, run.total),
                        })}/>
                        {plainClearFails > 0 ? (
                            <div key="bar-plain" style={style({
                                background: PLAIN_CLEAR_COLOR,
                                height: '100%',
                                width: widthPct(plainClearFails, run.total),
                            })}/>
                        ) : undefined as any}
                        <div key="bar-fail" style={style({
                            background: ERROR_COLOR, height: '100%', width: widthPct(trueFails, run.total),
                        })}/>
                    </div>
                ) : undefined as any}

                <div key="progress" datatest="pc-finder-progress" style={style({ fontSize: px(12), marginTop: px(4) })}>
                    <div key="queues">
                        {i18n.PcFinder.Progress.Queues(count(done), count(run.total))}
                        {' · '}
                        {i18n.PcFinder.Progress.Elapsed(Math.floor(run.elapsedMs / 1000))}
                    </div>
                    <div key="counts" style={labelStyle}>
                        {i18n.PcFinder.Progress.Counts(count(run.success), count(run.fail), count(run.total - done))}
                    </div>
                </div>

                <div key="rate" datatest="pc-finder-rate" data-rate={rate.key}
                     style={style({ color: '#333', fontSize: px(17), fontWeight: 'bold', marginTop: px(6) })}>
                    {rate.text}
                </div>
                {origin.options.condition !== 'none' ? (
                    <div key="pc-rate" datatest="pc-finder-pc-rate"
                         style={style({ color: MUTED_COLOR, fontSize: px(12) })}>
                        {i18n.PcFinder.Rate.Plain(plainRateOf(run, origin))}
                    </div>
                ) : undefined as any}
                <div key="list-status" datatest="pc-finder-list-status" data-list={list.key}
                     style={style({ fontSize: px(12), marginTop: px(2) })}>
                    {list.text}
                    {isFiltered ? ` (${i18n.PcFinder.List.Filtered(
                        count(filtered.length), count(run.solutions.length),
                    )})` : ''}
                </div>

                {0 < run.solutions.length ? (
                    <div key="import-hint" style={style({
                        alignItems: 'center', color: MUTED_COLOR, display: 'flex', flexWrap: 'wrap',
                        fontSize: px(12), gap: px(8), marginTop: px(6),
                    })}>
                        <span key="text">
                            {props.importBlock === 'running' ? i18n.PcFinder.Import.Running()
                                : props.importBlock === 'ai' ? i18n.PcFinder.Import.Ai()
                                    : props.importBlock === 'originChanged' ? i18n.PcFinder.Import.OriginChanged()
                                        : props.treeEnabled
                                            ? (!ui.importIncludeSteps && ui.importLinearLane
                                                ? i18n.PcFinder.Import.MultipleLinear(PC_FINDER_IMPORT_LIMIT)
                                                : i18n.PcFinder.Import.Multiple(PC_FINDER_IMPORT_LIMIT))
                                            : i18n.PcFinder.Import.SingleOnly()}
                        </span>
                        {!props.treeEnabled && !running && run.solutions.length > 1
                            && props.originStatus.kind === 'match' ? (
                                <a href="#" key="enable-tree" datatest="btn-pc-finder-enable-tree"
                                   style={style({
                                       color: EDITOR_ACTIVE_COLOR, fontWeight: '500', whiteSpace: 'nowrap',
                                   })}
                                   onclick={prevent(actions.enableTreeForPcFinder)}>
                                    {i18n.PcFinder.Import.EnableTree()}
                                </a>
                            ) : undefined as any}
                    </div>
                ) : undefined as any}

                {0 < run.solutions.length && !running && props.originStatus.kind === 'match' ? (
                    <div key="import-options" style={style({
                        alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(6),
                    })}>
                        {importCheckbox({
                            key: 'include-steps',
                            datatest: 'checkbox-pc-finder-include-steps',
                            label: i18n.PcFinder.Import.IncludeSteps(),
                            checked: ui.importIncludeSteps,
                            onChange: checked => actions.setPcFinderUi({ importIncludeSteps: checked }),
                        })}
                        {props.treeEnabled && !ui.importIncludeSteps ? importCheckbox({
                            key: 'linear-lane',
                            datatest: 'checkbox-pc-finder-linear-lane',
                            label: i18n.PcFinder.Import.LinearLane(),
                            checked: ui.importLinearLane,
                            onChange: checked => actions.setPcFinderUi({ importLinearLane: checked }),
                        }) : undefined as any}
                        {props.treeEnabled && props.isEditorScreen ? importCheckbox({
                            key: 'open-tree-after',
                            datatest: 'checkbox-pc-finder-open-tree',
                            label: i18n.PcFinder.Import.OpenTreeAfter(),
                            checked: ui.openTreeAfterImport,
                            onChange: checked => actions.setPcFinderUi({ openTreeAfterImport: checked }),
                        }) : undefined as any}
                    </div>
                ) : undefined as any}

                {0 < run.solutions.length
                    && (hasAnyEarlyPc || showPieceFilter || props.treeEnabled || run.selectedIds.length > 0) ? (
                    <div key="filter-bar" style={style({
                        alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(4), marginTop: px(8),
                    })}>
                        {hasAnyEarlyPc ? (
                            <a href="#" key="hide-early" datatest="btn-pc-finder-filter-no-early"
                               aria-pressed={ui.hideEarlyPc ? 'true' : 'false'}
                               style={chipStyle(ui.hideEarlyPc)}
                               onclick={prevent(() => actions.setPcFinderUi({ hideEarlyPc: !ui.hideEarlyPc }))}>
                                {i18n.PcFinder.Filter.HideEarlyPc()}
                            </a>
                        ) : undefined as any}
                        {showPieceFilter ? (
                            <span key="piece-filter-label" style={style({ color: MUTED_COLOR, fontSize: px(11) })}>
                                {i18n.PcFinder.Filter.UsesPiece()}:
                            </span>
                        ) : undefined as any}
                        {showPieceFilter ? HOLD_PIECES.map((piece) => {
                            const letter = pcFinderPieceLetter(piece);
                            const active = ui.pieceFilter.indexOf(piece) !== -1;
                            return (
                                <a href="#" key={`filter-${letter}`} datatest={`btn-pc-finder-filter-piece-${letter}`}
                                   aria-pressed={active ? 'true' : 'false'}
                                   style={chipStyle(active)}
                                   onclick={prevent(() => togglePieceFilter(piece))}>
                                    {letter}
                                </a>
                            );
                        }) : undefined as any}
                        {(props.treeEnabled && 0 < filtered.length) || run.selectedIds.length > 0 ? (
                            <span key="selection-actions" style={style({
                                alignItems: 'center', display: 'inline-flex', gap: px(8), marginLeft: 'auto',
                            })}>
                                {props.treeEnabled && 0 < filtered.length ? (
                                    <a href="#" key="select-all" datatest="btn-pc-finder-select-all"
                                       aria-disabled={allSelectableSelected ? 'true' : 'false'}
                                       style={style({
                                           color: allSelectableSelected ? '#999' : EDITOR_ACTIVE_COLOR,
                                           cursor: allSelectableSelected ? 'default' : 'pointer',
                                           fontSize: px(11),
                                           fontWeight: '500',
                                           whiteSpace: 'nowrap',
                                       })}
                                       onclick={prevent(() => {
                                           if (!allSelectableSelected) {
                                               actions.selectAllPcFinderSolutions({
                                                   ids: filtered.map(solution => solution.id),
                                               });
                                           }
                                       })}>
                                        {filtered.length > PC_FINDER_IMPORT_LIMIT
                                            ? i18n.PcFinder.Filter.SelectAllLimit(PC_FINDER_IMPORT_LIMIT)
                                            : i18n.PcFinder.Filter.SelectAll(filtered.length)}
                                    </a>
                                ) : undefined as any}
                                {run.selectedIds.length > 0 ? (
                                    <a href="#" key="clear-sel" datatest="btn-pc-finder-clear-selection"
                                       style={style({
                                           color: EDITOR_ACTIVE_COLOR, fontSize: px(11), fontWeight: '500',
                                           whiteSpace: 'nowrap',
                                       })}
                                       onclick={prevent(actions.clearPcFinderSelection)}>
                                        {i18n.PcFinder.Filter.ClearSelection(run.selectedIds.length)}
                                    </a>
                                ) : undefined as any}
                            </span>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}

                {0 < run.solutions.length && shown.length === 0 ? (
                    <div key="no-match" style={style({ color: MUTED_COLOR, fontSize: px(12), marginTop: px(8) })}>
                        {i18n.PcFinder.List.NoMatch()}
                    </div>
                ) : undefined as any}

                {0 < shown.length ? (
                    <div key="solutions" style={style({
                        display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(8),
                    })}>
                        {shown.map((solution, index) => {
                            const selectOrder = run.selectedIds.indexOf(solution.id);
                            const isSelected = selectOrder !== -1;
                            const isPreviewed = previewed !== undefined && previewed.id === solution.id;
                            const share = run.queueCounts !== undefined && origin.inputKind === 'pattern'
                                ? percent(run.queueCounts[solution.id] || 0, run.total) : undefined;
                            return (
                                <a href="#" key={`solution-${solution.id}`} datatest={`pc-finder-solution-${index}`}
                                   data-selected={isSelected ? 'true' : 'false'}
                                   data-previewed={isPreviewed ? 'true' : 'false'}
                                   aria-label={i18n.PcFinder.Solution.Preview(index + 1)}
                                   aria-current={isPreviewed ? 'true' : 'false'}
                                   style={style({
                                       background: isSelected ? '#e3f2fd' : '#fff',
                                       border: `solid 2px ${isPreviewed ? EDITOR_ACTIVE_COLOR
                                           : isSelected ? '#90caf9' : '#e0e0e0'}`,
                                       borderRadius: px(4),
                                       boxShadow: isPreviewed ? '0 0 0 1px rgba(25, 118, 210, 0.35)' : 'none',
                                       color: '#333',
                                       display: 'block',
                                       fontSize: px(11),
                                       lineHeight: px(14),
                                       padding: px(3),
                                       position: 'relative',
                                       textAlign: 'center',
                                       width: px(72),
                                   })}
                                   onclick={prevent(() => actions.previewPcFinderSolution({ id: solution.id }))}>
                                    <span key="select-box" role="checkbox"
                                          datatest={`checkbox-pc-finder-solution-${index}`}
                                          aria-checked={isSelected ? 'true' : 'false'}
                                          aria-label={i18n.PcFinder.Solution.ToggleSelect(index + 1)}
                                          title={i18n.PcFinder.Solution.ToggleSelect(index + 1)}
                                          style={style({
                                              alignItems: 'center',
                                              background: isSelected ? EDITOR_ACTIVE_COLOR : 'rgba(255,255,255,0.92)',
                                              border: isSelected ? `solid 1px ${EDITOR_ACTIVE_COLOR}`
                                                  : 'solid 1.5px #888',
                                              borderRadius: px(4),
                                              boxSizing: 'border-box',
                                              color: '#fff',
                                              cursor: 'pointer',
                                              display: 'inline-flex',
                                              fontSize: px(10),
                                              fontWeight: 'bold',
                                              height: px(18),
                                              justifyContent: 'center',
                                              lineHeight: px(16),
                                              minWidth: px(18),
                                              padding: '0 3px',
                                              position: 'absolute',
                                              right: px(2),
                                              top: px(2),
                                          })}
                                          onclick={(event: Event) => {
                                              event.preventDefault();
                                              event.stopPropagation();
                                              actions.togglePcFinderSolution({ id: solution.id });
                                          }}>
                                        {isSelected ? (props.treeEnabled ? `${selectOrder + 1}` : '✓') : ''}
                                    </span>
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
                                        <div key="early" style={style({ color: PLAIN_CLEAR_COLOR })}>
                                            {i18n.PcFinder.Solution.EarlyPc()}
                                        </div>
                                    ) : undefined as any}
                                </a>
                            );
                        })}
                    </div>
                ) : undefined as any}

                {run.shownCount < filtered.length ? (
                    <a href="#" key="show-more" datatest="btn-pc-finder-show-more"
                       className="waves-effect waves-teal btn-flat" style={style({ marginTop: px(6) })}
                       onclick={prevent(actions.showMorePcFinderSolutions)}>
                        {i18n.PcFinder.Solution.ShowMore(count(filtered.length - run.shownCount))}
                    </a>
                ) : undefined as any}

                {0 < run.failQueues.length ? (
                    <div key="fails" style={style({
                        borderTop: 'solid 1px #eee', marginTop: px(10), paddingTop: px(8),
                    })}>
                        <div key="head" style={style({
                            alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6),
                        })}>
                            <a href="#" key="toggle-fails" datatest="btn-pc-finder-toggle-fails"
                               aria-expanded={ui.failsOpen ? 'true' : 'false'}
                               style={style({ color: '#333', fontSize: px(12), fontWeight: '500' })}
                               onclick={prevent(() => actions.setPcFinderUi({ failsOpen: !ui.failsOpen }))}>
                                {ui.failsOpen ? '▾ ' : '▸ '}
                                {i18n.PcFinder.Fails.Title(count(run.failQueues.length))}
                                {origin.options.condition !== 'none' && 0 < plainClearFails
                                    ? ` (${i18n.PcFinder.Fails.PcPossible(count(plainClearFails))})` : ''}
                            </a>
                            <a href="#" key="copy" datatest="btn-pc-finder-copy-fails"
                               className="waves-effect waves-teal btn-flat"
                               style={style({
                                   fontSize: px(12), height: px(26), lineHeight: px(26), padding: '0 8px',
                               })}
                               onclick={prevent(actions.copyPcFinderFailQueues)}>
                                {i18n.PcFinder.Fails.Copy()}
                            </a>
                        </div>
                        {ui.failsOpen ? (
                            <div key="list" style={style({
                                color: MUTED_COLOR, fontFamily: 'monospace', fontSize: px(12),
                                marginTop: px(4), wordBreak: 'break-word',
                            })}>
                                {run.failQueues.slice(0, FAIL_PREVIEW).join(' ')}
                                {FAIL_PREVIEW < run.failQueues.length
                                    ? ` ${i18n.PcFinder.Fails.More(count(run.failQueues.length - FAIL_PREVIEW))}` : ''}
                            </div>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}
            </div>
        );
    };

    const viewerSection = () => {
        if (!hasRun || origin === undefined || previewed === undefined) {
            return undefined as any;
        }
        const previewListIndex = filtered.findIndex(solution => solution.id === previewed.id);
        const stepPages = getPcFinderStepPages(origin.field, previewed, props.guideLineColor);
        const totalSteps = previewed.steps.length;
        const activeStep = ui.stepIndex >= 0 && ui.stepIndex < totalSteps ? ui.stepIndex : -1;
        const previewThumbSrc = activeStep >= 0 && stepPages !== null && stepPages[activeStep] !== undefined
            ? generateThumbnail(stepPages, activeStep, props.guideLineColor, true)
            : generateThumbnail(
                getPcFinderThumbnailPages(origin.field, previewed), 0, props.guideLineColor, true,
            );
        const isPreviewSelected = run.selectedIds.indexOf(previewed.id) !== -1;
        const canStepPrev = activeStep >= 0;
        const canStepNext = activeStep < totalSteps - 1;
        const canPrevSol = previewListIndex > 0;
        const canNextSol = previewListIndex >= 0 && previewListIndex < filtered.length - 1;
        const queueLine = i18n.PcFinder.Solution.Queue(queueOf(previewed));
        const navChipStyle = (active: boolean, disabled = false, extra: { [key: string]: string | number } = {}) => (
            style({
                alignItems: 'center',
                background: active ? EDITOR_ACTIVE_COLOR : '#f5f5f5',
                border: `solid 1px ${active ? EDITOR_ACTIVE_COLOR : '#d0d0d0'}`,
                borderRadius: px(12),
                boxSizing: 'border-box',
                color: active ? '#fff' : '#333',
                cursor: disabled ? 'default' : 'pointer',
                display: 'inline-flex',
                fontSize: px(11),
                height: px(22),
                justifyContent: 'center',
                lineHeight: px(20),
                opacity: disabled ? 0.5 : 1,
                padding: '0 6px',
                whiteSpace: 'nowrap',
                ...extra,
            })
        );

        return (
            <div key="detail" datatest="pc-finder-solution-detail" style={style({
                alignItems: 'flex-start',
                background: '#fff',
                borderTop: 'solid 1px #d0d0d0',
                display: 'flex',
                flexShrink: 0,
                fontSize: px(12),
                gap: wide ? px(10) : px(8),
                padding: wide ? '8px 16px' : '8px 12px',
            })}>
                <div key="detail-thumb-box" style={style({
                    alignItems: 'flex-end',
                    background: '#000',
                    border: 'solid 1px #ccc',
                    borderRadius: px(3),
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexShrink: 0,
                    height: px(84),
                    justifyContent: 'center',
                    overflow: 'hidden',
                    width: wide ? px(56) : px(50),
                })}>
                    <img key="detail-thumb" alt="" src={previewThumbSrc} style={style({
                        display: 'block', maxHeight: '100%', maxWidth: '100%', objectFit: 'contain',
                        objectPosition: 'bottom', width: '100%',
                    })}/>
                </div>
                <div key="detail-body" style={style({ flex: '1 1 auto', minWidth: '0' })}>
                    <div key="detail-controls" style={style({
                        alignItems: 'center', display: 'flex', flexWrap: 'nowrap', gap: px(4),
                        height: px(24), marginBottom: px(4),
                    })}>
                        {totalSteps > 0 ? (
                            <span key="step-nav" style={style({
                                alignItems: 'center', display: 'inline-flex', flexShrink: 0, gap: px(2),
                            })}>
                                <a href="#" key="step-prev" datatest="btn-pc-finder-step-prev"
                                   aria-label={i18n.PcFinder.Solution.PrevStep()}
                                   style={navChipStyle(false, !canStepPrev, { width: px(22), padding: '0' })}
                                   onclick={prevent(() => {
                                       if (canStepPrev) {
                                           actions.setPcFinderUi({ stepIndex: activeStep - 1 });
                                       }
                                   })}>
                                    ◀
                                </a>
                                <a href="#" key="step-overview" datatest="btn-pc-finder-step-overview"
                                   style={navChipStyle(activeStep === -1, false, {
                                       fontVariantNumeric: 'tabular-nums',
                                       minWidth: wide ? px(82) : px(72),
                                   })}
                                   onclick={prevent(() => actions.setPcFinderUi({
                                       stepIndex: activeStep === -1 ? 0 : -1,
                                   }))}>
                                    {activeStep === -1
                                        ? i18n.PcFinder.Solution.StepOverview()
                                        : i18n.PcFinder.Solution.StepProgress(activeStep + 1, totalSteps)}
                                </a>
                                <a href="#" key="step-next" datatest="btn-pc-finder-step-next"
                                   aria-label={i18n.PcFinder.Solution.NextStep()}
                                   style={navChipStyle(false, !canStepNext, { width: px(22), padding: '0' })}
                                   onclick={prevent(() => {
                                       if (canStepNext) {
                                           actions.setPcFinderUi({ stepIndex: activeStep + 1 });
                                       }
                                   })}>
                                    ▶
                                </a>
                            </span>
                        ) : undefined as any}
                        <span key="right-controls" style={style({
                            alignItems: 'center', display: 'inline-flex', flexShrink: 0, gap: px(4),
                            marginLeft: 'auto',
                        })}>
                            {filtered.length > 1 ? (
                                <span key="sol-nav" style={style({
                                    alignItems: 'center', display: 'inline-flex', gap: px(2),
                                })}>
                                    <a href="#" key="prev-sol" datatest="btn-pc-finder-prev-solution"
                                       aria-label={i18n.PcFinder.Solution.PrevSolution()}
                                       style={navChipStyle(false, !canPrevSol, { width: px(22), padding: '0' })}
                                       onclick={prevent(() => {
                                           if (canPrevSol) {
                                               actions.previewPcFinderSolution({
                                                   id: filtered[previewListIndex - 1].id,
                                               });
                                           }
                                       })}>
                                        ‹
                                    </a>
                                    <a href="#" key="next-sol" datatest="btn-pc-finder-next-solution"
                                       aria-label={i18n.PcFinder.Solution.NextSolution()}
                                       style={navChipStyle(false, !canNextSol, { width: px(22), padding: '0' })}
                                       onclick={prevent(() => {
                                           if (canNextSol) {
                                               actions.previewPcFinderSolution({
                                                   id: filtered[previewListIndex + 1].id,
                                               });
                                           }
                                       })}>
                                        ›
                                    </a>
                                </span>
                            ) : undefined as any}
                            <a href="#" key="detail-select" datatest="btn-pc-finder-detail-select"
                               style={navChipStyle(isPreviewSelected, false, { minWidth: wide ? px(68) : px(60) })}
                               onclick={prevent(() => actions.togglePcFinderSolution({ id: previewed.id }))}>
                                {isPreviewSelected
                                    ? `✓ ${i18n.PcFinder.Solution.SelectedForImport()}`
                                    : i18n.PcFinder.Solution.AddToImport()}
                            </a>
                            <a href="#" key="close-preview" datatest="btn-pc-finder-close-preview"
                               aria-label={i18n.PcFinder.Solution.ClosePreview()}
                               title={i18n.PcFinder.Solution.ClosePreview()}
                               style={style({
                                   alignItems: 'center', color: '#777', display: 'inline-flex', fontSize: px(15),
                                   height: px(22), justifyContent: 'center', width: px(18),
                               })}
                               onclick={prevent(() => actions.previewPcFinderSolution({ id: null }))}>
                                ×
                            </a>
                        </span>
                    </div>
                    <div key="queue" title={queueLine} style={style({
                        height: px(18), lineHeight: px(18), overflow: 'hidden', textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                    })}>
                        {queueLine}
                    </div>
                    <div key="order" style={style({
                        height: px(38), lineHeight: px(19), overflowY: 'auto', wordBreak: 'break-word',
                    })}>
                        {i18n.PcFinder.Solution.Order('')}
                        {previewed.steps.map((step, idx) => (
                            <span key={`step-${idx}`}>
                                {idx > 0 ? ' → ' : ''}
                                <span style={style(activeStep === idx ? {
                                    background: '#e3f2fd',
                                    borderRadius: px(2),
                                    color: EDITOR_ACTIVE_COLOR,
                                    padding: '0 2px',
                                } : {})}>
                                    {stepText(step)}
                                </span>
                            </span>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    const prioritizeImport = hasRun && !running && run.solutions.length > 0 && props.originStatus.kind === 'match';

    return (
        <div key="pc-finder-modal-top">
            <div key="mdl-pc-finder" datatest="mdl-pc-finder" className="modal modal-fixed-footer"
                 oncreate={oncreate} ondestroy={destroy}
                 style={style({
                     height: wide ? `min(${px(680)}, 88%)` : `min(${px(640)}, 85%)`,
                     maxHeight: wide ? '88%' : '85%',
                     maxWidth: wide ? px(840) : px(480),
                     width: '92%',
                 })}>
                <div key="modal-content" className="modal-content" style={style({
                    color: '#333',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    padding: '0',
                })}>
                    <div key="header" style={style({
                        background: '#fff',
                        borderBottom: 'solid 1px #eee',
                        flexShrink: 0,
                        fontSize: px(18),
                        fontWeight: '500',
                        lineHeight: px(24),
                        padding: '10px 16px',
                    })}>
                        {i18n.PcFinder.Title()}
                    </div>

                    <div key="body" style={wide ? style({
                        display: 'flex',
                        flex: '1 1 auto',
                        minHeight: '0',
                        overflow: 'hidden',
                    }) : style({
                        flex: '1 1 auto',
                        minHeight: '0',
                        overflowY: 'auto',
                        padding: '10px 16px',
                    })}>
                        {wide ? (
                            <div key="left-col" style={style({
                                borderRight: 'solid 1px #e0e0e0',
                                flex: '0 0 330px',
                                overflowY: 'auto',
                                padding: '10px 14px',
                            })}>
                                {setupSection()}
                            </div>
                        ) : setupSection()}
                        {wide ? (
                            <div key="right-col" style={style({
                                display: 'flex',
                                flex: '1 1 0',
                                flexDirection: 'column',
                                minWidth: '0',
                                overflow: 'hidden',
                            })}>
                                <div key="right-scroll" style={style({
                                    flex: '1 1 auto',
                                    minHeight: '0',
                                    overflowY: 'auto',
                                    padding: '10px 16px',
                                })}>
                                    {resultSection()}
                                </div>
                                {viewerSection()}
                            </div>
                        ) : resultSection()}
                    </div>

                    {!wide ? viewerSection() : undefined as any}

                    {pcFinder.warning !== null ? (
                        <div key="warning" datatest="pc-finder-warning" style={style({
                            background: WARN_BG,
                            borderTop: `solid 1px ${WARN_BORDER}`,
                            flexShrink: 0,
                            fontSize: px(13),
                            padding: '8px 16px',
                        })}>
                            <div key="text">{i18n.PcFinder.Warning.Text(count(pcFinder.warning))}</div>
                            <div key="warning-actions" style={style({ display: 'flex', gap: px(4), marginTop: px(4) })}>
                                <a href="#" key="continue" datatest="btn-pc-finder-warning-continue"
                                   className="waves-effect waves-light btn-small"
                                   onclick={prevent(() => actions.startPcFinderSearch({ confirmed: true }))}>
                                    {i18n.PcFinder.Warning.Continue()}
                                </a>
                                <a href="#" key="cancel" datatest="btn-pc-finder-warning-cancel"
                                   className="waves-effect waves-teal btn-flat"
                                   onclick={prevent(actions.cancelPcFinderWarning)}>
                                    {i18n.PcFinder.Warning.Cancel()}
                                </a>
                            </div>
                        </div>
                    ) : undefined as any}
                </div>

                <div key="modal-footer" className="modal-footer" style={style({
                    alignItems: 'center',
                    display: 'flex',
                    gap: px(6),
                    justifyContent: 'space-between',
                    padding: '6px 12px',
                })}>
                    <a href="#" key="btn-close" datatest="btn-pc-finder-close"
                       className="waves-effect waves-teal btn-flat"
                       style={style({ margin: '0', padding: '0 10px' })}
                       onclick={prevent(close)}>
                        {i18n.PcFinder.Close()}
                    </a>
                    <div key="footer-actions" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                        {hasRun && !running ? (
                            <a href="#" key="btn-import" datatest="btn-pc-finder-import"
                               className={prioritizeImport && canImport
                                   ? 'waves-effect waves-light btn'
                                   : `waves-effect waves-teal btn-flat${canImport ? '' : ' disabled'}`}
                               aria-disabled={canImport ? 'false' : 'true'}
                               style={style({
                                   margin: '0',
                                   padding: prioritizeImport && canImport ? '0 12px' : '0 8px',
                               })}
                               onclick={prevent(() => {
                                   if (canImport) {
                                       actions.importPcFinderSolutions();
                                   }
                               })}>
                                {i18n.PcFinder.Import.Button(run.selectedIds.length)}
                            </a>
                        ) : undefined as any}
                        {running ? (
                            <a href="#" key="btn-stop" datatest="btn-pc-finder-stop"
                               className="waves-effect waves-light btn red"
                               style={style({ margin: '0', padding: '0 14px' })}
                               onclick={prevent(actions.stopPcFinderSearch)}>
                                {i18n.PcFinder.Stop()}
                            </a>
                        ) : (
                            <a href="#" key="btn-run" datatest="btn-pc-finder-run"
                               className={prioritizeImport
                                   ? `waves-effect waves-teal btn-flat${canRun ? '' : ' disabled'}`
                                   : `waves-effect waves-light btn${canRun ? '' : ' disabled'}`}
                               aria-disabled={canRun ? 'false' : 'true'}
                               style={style({ margin: '0', padding: prioritizeImport ? '0 10px' : '0 14px' })}
                               onclick={prevent(() => {
                                   if (canRun) {
                                       actions.startPcFinderSearch();
                                   }
                               })}>
                                {hasRun ? i18n.PcFinder.Rerun() : i18n.PcFinder.Run()}
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
