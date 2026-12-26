import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { Piece } from '../../lib/enums';
import { rotationSystemLabel } from '../../lib/input_snapshot';
import { formatActionLabel } from '../../lib/input_stats';
import {
    FinderSelectMode, PC_FINDER_CONDITIONS, PC_FINDER_TIME_LIMITS, PcFinderConditionKind,
} from '../../lib/pc_finder/state';
import {
    PC_FINDER_IMPORT_LIMIT, PC_FINDER_QUEUE_LIMIT, pcFinderPieceLetter, PcFinderStep,
} from '../../lib/pc_finder/types';
import { CoverOriginStatus, CoverPlan, CoverPlanError } from '../../lib/cover_finder/plan';
import {
    congruentDisplayNumbers, COVER_FAIL_PREVIEW, COVER_FINDER_ELAPSED_ID, COVER_LIST_STEP, COVER_SOURCES,
    CoverFinderInput, CoverFinderOptions, CoverFinderState, coverImportTargets, coverListedTargets, coverListOf,
    coverPlainBuildFails, CoverRun, CoverRunOrigin, CoverSort, CoverUiState, defaultCoverUiState, sortCoverSetups,
} from '../../lib/cover_finder/state';
import {
    CoverSource, CoverTargetLabel, isCongruentSource, isMultiPageSource,
} from '../../lib/cover_finder/targets';
import { coverRunGeneration, getCoverFieldPages, getCoverStepPages } from '../../lib/cover_finder/thumbnails';
import { COVER_MAX_PIECES, COVER_MAX_SETUPS, CoverRepresentative } from '../../lib/cover_finder/types';
import { generateThumbnail } from '../../lib/thumbnail';
import { Page } from '../../lib/fumen/types';
import { i18n } from '../../locales/keys';
import { RotationSystem, SolverTool, UserSettingsTab } from '../../states';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';
import { lazyThumbnail } from '../lazy_thumbnail';
import { CoverFinderPresets } from './cover_finder_presets';
import { PatternQueue } from './solver_queue';
import {
    activeQueueTextOf, queueFormatOf, solverInputOriginOf,
} from '../../lib/solver_queue';
import { CardSelectBox, DetailControls } from './solver_detail';
import {
    conditionLabel, conditionName, FinderSelectModeSwitch, FinderShareLinks, selectStyle, SolverContent, SolverFooter,
    SolverModal, solverOptionSummary, TSPIN_LINE_NAMES, WIDE_LAYOUT_MIN_WIDTH,
} from './solver_tabs';
import type { CoverImportBlock } from '../../actions/cover_finder_import';

interface CoverFinderModalProps {
    coverFinder: CoverFinderState;
    plan: CoverPlan;
    originStatus: CoverOriginStatus;
    pageIndex: number;
    // The current page as one page to draw
    currentPages: Page[] | null;
    pageCount: number;
    rotationSystem: RotationSystem;
    treeEnabled: boolean;
    importBlock: CoverImportBlock;
    guideLineColor: boolean;
    displayWidth: number;
    isEditorScreen: boolean;
    aiRunning: boolean;
    pcRunning: boolean;
    actions: {
        closeCoverFinderModal: () => void;
        openColdClearMenuModal: () => void;
        openPcFinderModal: () => void;
        setCoverFinderOptions: (data: Partial<CoverFinderOptions>) => void;
        setCoverFinderInput: (data: Partial<CoverFinderInput>) => void;
        setCoverFinderQueueText: (data: { text: string }) => void;
        setCoverFinderHoldPiece: (data: { piece: Piece | null }) => void;
        resetCoverFinderHoldPiece: () => void;
        resetCoverFinderInput: () => void;
        saveCoverFinderPreset: () => void;
        applyCoverFinderPreset: (data: { id: string }) => void;
        deleteCoverFinderPreset: (data: { id: string }) => void;
        setCoverFinderUi: (data: Partial<CoverUiState>) => void;
        startCoverFinderSearch: (data?: { confirmed?: boolean }) => void;
        cancelCoverFinderWarning: () => void;
        stopCoverFinderSearch: () => void;
        toggleCoverFinderSetup: (data: { index: number }) => void;
        setCoverFinderSelectMode: (data: { mode: FinderSelectMode }) => void;
        clearCoverFinderSelection: () => void;
        selectCoverMinimal: () => void;
        previewCoverFinderSetup: (data: { index: number | null }) => void;
        copyCoverFinderFailQueues: () => void;
        returnToCoverFinderOrigin: () => void;
        importCoverFinderSetups: () => void;
        shareCoverFinderSetups: (data: { mode: 'open' | 'copy' }) => void;
        openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => void;
    };
}

const HOLD_PIECES = [Piece.I, Piece.O, Piece.T, Piece.L, Piece.J, Piece.S, Piece.Z];
const ERROR_COLOR = '#c62828';
const MUTED_COLOR = '#666';
const WARN_BG = '#fff8e1';
const WARN_BORDER = '#ffe082';
const SUCCESS_COLOR = '#2e7d32';
// Queues a setup builds only without the condition, as PC Finder colours queues that clear only without it
const PLAIN_BUILD_COLOR = '#ef6c00';

const count = (value: number): string => value.toLocaleString('en-US');
const percent = (part: number, whole: number): string => (whole <= 0 ? '0.00' : (part / whole * 100).toFixed(2));
const widthPct = (part: number, whole: number): string => (
    whole <= 0 ? '0%' : `${Math.max(0, Math.min(100, (part / whole) * 100)).toFixed(2)}%`
);

export const coverSourceName = (source: CoverSource): string => {
    switch (source) {
    case 'pages': return i18n.CoverFinder.Target.Pages();
    case 'multiPage': return i18n.CoverFinder.Target.MultiPage();
    case 'tree': return i18n.CoverFinder.Target.Tree();
    case 'congruent': return i18n.CoverFinder.Target.Congruent();
    case 'congruentMultiPage': return i18n.CoverFinder.Target.CongruentMultiPage();
    default: return i18n.CoverFinder.Target.Colored();
    }
};

// A Congruent setup is named by its number among the setups listed, given by the caller, and by its page when the
// run has several
export const coverLabelText = (label: CoverTargetLabel, displayNumber?: number | null): string => {
    if (label.kind === 'congruent') {
        const number = displayNumber !== undefined && displayNumber !== null ? displayNumber : label.index + 1;
        const name = label.page !== null
            ? i18n.CoverFinder.Congruent.LabelPage(number, label.page + 1)
            : i18n.CoverFinder.Congruent.Label(number);
        return label.mirror ? `${name} · ${i18n.CoverFinder.Label.Mirror()}` : name;
    }
    const base = label.kind === 'page' || label.from === label.to
        ? i18n.CoverFinder.Label.Page((label.kind === 'page' ? label.page : label.from) + 1)
        : i18n.CoverFinder.Label.Path(label.from + 1, label.to + 1);
    return label.mirror ? `${base} · ${i18n.CoverFinder.Label.Mirror()}` : base;
};

const errorText = (error: CoverPlanError, pageIndex: number): string => {
    const E = i18n.CoverFinder.Error;
    switch (error.code) {
    case 'classic': return i18n.PcFinder.Block.Classic();
    case 'needQueue': return i18n.PcFinder.Hint.NeedQueue();
    case 'syntax': return i18n.PcFinder.Hint.Syntax(error.position + 1);
    case 'short': return i18n.PcFinder.Hint.Short(error.required, error.available);
    case 'tooMany': return i18n.PcFinder.Hint.TooMany(count(error.total), count(PC_FINDER_QUEUE_LIMIT));
    case 'noColored': return E.NoColored((error.page !== null ? error.page : pageIndex) + 1);
    case 'notMultipleOfFour': return E.NotMultipleOfFour(error.page + 1, pcFinderPieceLetter(error.piece));
    case 'shape': return E.Shape(error.page + 1, pcFinderPieceLetter(error.piece));
    case 'ambiguous': return E.Ambiguous(error.page + 1, pcFinderPieceLetter(error.piece));
    case 'baseFilledLine': return E.BaseFilledLine(error.page + 1);
    case 'rise': return E.Rise(error.page + 1);
    case 'mirrorFlag': return E.MirrorFlag(error.page + 1);
    case 'baseMismatch': return E.BaseMismatch(error.page + 1);
    case 'pageNotPlaced': return E.PageNotPlaced(error.page + 1);
    case 'terrainEdited': return E.TerrainEdited(error.page + 1);
    case 'pendingLockOrigin': return E.PendingLockOrigin(error.page + 1);
    case 'noPlacedPage': return E.NoPlacedPage();
    case 'noLeaf': return E.NoLeaf();
    case 'notTree': return E.NotTree();
    case 'mirrorAsymmetric': return E.MirrorAsymmetric();
    case 'tooManyPieces': return E.TooManyPieces(error.count, COVER_MAX_PIECES);
    case 'conditionUnreachable': return error.condition === 'tspin'
        ? i18n.CoverFinder.Condition.UnreachableTSpin() : i18n.CoverFinder.Condition.UnreachableQuad();
    case 'shapeNotMultipleOfFour': return E.ShapeNotMultipleOfFour(error.page + 1, error.count);
    case 'shapeUntileable': return E.ShapeUntileable(error.page + 1);
    default: return E.TooManySetups(error.count, COVER_MAX_SETUPS);
    }
};

// Colored pages that do not split into pieces by colour can still be rated as shapes: the source that does it
const suggestedCongruent = (source: CoverSource, error: CoverPlanError | null): CoverSource | null => {
    if (error === null || ['notMultipleOfFour', 'shape', 'ambiguous'].indexOf(error.code) === -1) {
        return null;
    }
    return source === 'multiPage' ? 'congruentMultiPage' : source === 'colored' ? 'congruent' : null;
};

const congruentOutcomeText = (run: CoverRun, multiPage: boolean): string => {
    const C = i18n.CoverFinder.Congruent;
    if (run.congruent === undefined) {
        return run.status === 'running' ? C.Preparing() : '';
    }
    switch (run.congruent.outcome) {
    case 'untileable': return multiPage ? C.PagesUnbuildable() : C.Untileable();
    case 'unbuildable': return multiPage ? C.PagesUnbuildable() : C.Unbuildable();
    case 'conditionUnreachable': return multiPage ? C.PagesConditionUnreachable() : C.ConditionUnreachable();
    default: break;
    }
    // Only the setups some queue builds are counted, as only they are listed
    const shown = run.setups.filter(setup => setup.success > 0).length;
    if (run.status === 'done' && shown === 0 && 0 < run.setups.length) {
        return C.NoneForQueues();
    }
    return run.congruent.count.kind === 'exact' ? C.Count(count(shown)) : C.Partial(count(shown));
};

// Errors about the typed queue are shown under the input; every other one concerns the setups
const isQueueError = (error: CoverPlanError | null): boolean => (
    error !== null && ['needQueue', 'syntax', 'short', 'tooMany'].indexOf(error.code) !== -1
);

const statusOf = (run: CoverRun): { key: string; text: string } => {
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
    default: return { key: 'done', text: i18n.PcFinder.Status.Done() };
    }
};

// The rate of all setups together: a queue counts when at least one setup can be built from it (meeting the
// condition, if any). A queue the condition failed may still build a setup without it; that is told apart
const rateOf = (
    run: Pick<CoverRun, 'unionSuccess' | 'unionFail' | 'total' | 'plainUnionSuccess'>, origin: CoverRunOrigin,
): { key: string; text: string } => {
    const success = run.unionSuccess;
    const fail = run.unionFail;
    const total = run.total;
    const pending = total - success - fail;
    const none = origin.options.condition !== 'none' && 0 < run.plainUnionSuccess
        ? { key: 'conditionUnmet', text: i18n.CoverFinder.Rate.ConditionUnmet() }
        : { key: 'impossible', text: i18n.CoverFinder.Rate.Impossible() };
    if (origin.inputKind !== 'pattern') {
        if (0 < success) {
            return { key: 'possible', text: i18n.CoverFinder.Rate.Possible() };
        }
        return 0 < fail ? none : { key: 'undetermined', text: i18n.PcFinder.Rate.Undetermined() };
    }
    // Congruent gives its rate even when only the condition failed; the breakdown tells the rest
    if (pending <= 0 && success === 0 && none.key === 'conditionUnmet'
        && !isCongruentSource(origin.selection.source)) {
        return none;
    }
    if (pending <= 0) {
        return { key: 'final', text: i18n.PcFinder.Rate.Final(percent(success, total), count(success), count(total)) };
    }
    return {
        key: 'range',
        text: i18n.PcFinder.Rate.Range(percent(success, total), percent(total - fail, total), count(pending)),
    };
};

const stepText = (step: PcFinderStep): string => {
    const action = formatActionLabel({
        clearedLines: step.cleared, spin: step.spin, perfectClear: false, piece: step.piece,
    });
    return (step.hold === 'none' ? '' : 'HOLD → ') + pcFinderPieceLetter(step.piece)
        + (action !== '' ? `(${action})` : '');
};

const queueOf = (representative: CoverRepresentative): string => (
    representative.hold !== 0
        ? `[${pcFinderPieceLetter(representative.hold)}] ${representative.queue}` : representative.queue
);

const labelStyle = style({ color: MUTED_COLOR, fontSize: px(12), lineHeight: px(16) });
const rowStyle = style({ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(10), marginTop: px(8) });
const sectionStyle = style({ borderTop: 'solid 1px #e0e0e0', marginTop: px(10), paddingTop: px(8) });
// The cards of the setups and of the pages of a Congruent run
const cardStyle = ({ background, borderColor }: { background: string; borderColor: string }) => style({
    background,
    border: `solid 2px ${borderColor}`,
    borderRadius: px(4),
    boxSizing: 'border-box',
    color: '#333',
    display: 'block',
    flexShrink: 0,
    fontSize: px(11),
    lineHeight: px(14),
    padding: px(3),
    position: 'relative',
    textAlign: 'center',
    width: px(84),
});
const cardLabelStyle = style({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
// The same chips as PC Finder's list filters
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
export const CoverFinderModal: Component<CoverFinderModalProps> = (props) => {
    const { coverFinder, plan, actions } = props;
    const { options, run, input } = coverFinder;
    const ui = coverFinder.ui ?? defaultCoverUiState;
    const running = run.status === 'running';
    const origin = run.origin;
    const hasRun = run.status !== 'idle' && origin !== undefined;
    const wide = hasRun && props.displayWidth >= WIDE_LAYOUT_MIN_WIDTH;
    const targets = plan.targets;

    const close = actions.closeCoverFinderModal;

    const switchSolver = (tool: SolverTool) => {
        if (tool === 'cover') {
            return;
        }
        close();
        if (tool === 'pc') {
            actions.openPcFinderModal();
        } else {
            actions.openColdClearMenuModal();
        }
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

    const toggle = (config: {
        key: string; label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
    }) => (
        // Materialize draws the lever only for a label inside .switch
        <div key={config.key} className="switch">
            <label key="row" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                <span key="label" style={style({ color: '#333', fontSize: px(13) })}>{config.label}</span>
                <span key="control" style={style({ whiteSpace: 'nowrap' })}>
                    <input type="checkbox" datatest={config.key} checked={config.checked}
                           disabled={running || config.disabled === true}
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

    const queueError = isQueueError(plan.error) ? plan.error : null;
    // A condition no setup can meet is shown with the condition
    const conditionError = plan.error !== null && plan.error.code === 'conditionUnreachable' ? plan.error : null;
    const targetError = plan.error !== null && queueError === null && conditionError === null ? plan.error : null;
    const conditional = options.condition !== 'none';
    const pageQueue = targets.pageQueue;
    const canRun = !running && plan.error === null && coverFinder.warning === null;
    const canImport = props.importBlock === null;
    const source = plan.selection.source;
    const congruentSuggestion = suggestedCongruent(source, targetError);

    const hint = (() => {
        if (queueError !== null) {
            return { color: ERROR_COLOR, text: errorText(queueError, props.pageIndex) };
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

    const holdChoices = [{ value: 'none', label: i18n.PcFinder.HoldNone() }].concat(
        HOLD_PIECES.map(piece => ({ value: `${piece}`, label: pcFinderPieceLetter(piece) })),
    );
    const pageChoices = Array.from({ length: props.pageCount }, (_, index) => ({
        value: index, label: i18n.CoverFinder.Target.PageNumber(index + 1),
    }));

    // The current page as the editor shows it, whatever the source reads from it
    const baseThumbSrc = props.currentPages === null
        ? '' : generateThumbnail(props.currentPages, 0, props.guideLineColor, true);

    const queueText = activeQueueTextOf(input);
    const patternFormat = queueFormatOf(input) === 'pattern';
    const neededCount = (() => {
        if (plan.required === null) {
            return plan.maxPieces > 0 ? plan.maxPieces : null;
        }
        if (queueText.trim() === '') {
            return plan.required;
        }
        if (plan.available !== null && plan.available < plan.required) {
            return plan.required - plan.available;
        }
        return null;
    })();
    const setupSummaryText = [
        coverSourceName(source),
        plan.queueLabel !== '' ? plan.queueLabel : (queueText.trim() !== '' ? queueText.trim() : '—'),
        options.dropMode === 'hard' ? i18n.PcFinder.HardDropOnly() : '',
        options.mirror !== 'off' ? i18n.CoverFinder.Mirror.Label() : '',
        conditional ? conditionName(options.condition) : '',
    ].filter(part => part !== '').join(' · ');

    const setupExpanded = wide || !hasRun || !ui.setupCollapsed;

    const targetSection = () => (
        <div key="targets-section">
            <div key="origin" style={style({
                alignItems: 'flex-start', display: 'flex', gap: px(10), fontSize: px(13),
            })}>
                <img key="origin-thumb" alt="" src={baseThumbSrc} style={style({
                    border: 'solid 1px #ccc', borderRadius: px(2), flexShrink: 0, width: px(42),
                })}/>
                <div key="origin-text" style={style({ flex: '1 1 auto', minWidth: '0' })}>
                    <div key="summary" style={style({ fontWeight: '500' })}>
                        {i18n.PcFinder.Origin.Page(props.pageIndex + 1)}
                        {' · '}
                        {rotationSystemLabel(props.rotationSystem)}
                    </div>
                    <div key="source-row" style={rowStyle}>
                        {select({
                            key: 'select-cover-finder-source',
                            label: i18n.CoverFinder.Target.Source(),
                            value: source,
                            choices: COVER_SOURCES.map(item => ({ value: item, label: coverSourceName(item) })),
                            onChange: value => actions.setCoverFinderInput({ source: value as CoverSource }),
                        })}
                    </div>
                    {isMultiPageSource(source) ? (
                        <div key="range-row" style={rowStyle}>
                            {toggle({
                                key: 'switch-cover-finder-range-all',
                                label: i18n.CoverFinder.Target.RangeAll(),
                                checked: input.rangeAll,
                                onChange: checked => actions.setCoverFinderInput({
                                    rangeAll: checked,
                                    rangeStart: checked ? input.rangeStart : props.pageIndex,
                                    rangeEnd: checked ? input.rangeEnd : props.pageCount - 1,
                                }),
                            })}
                            {!input.rangeAll ? select({
                                key: 'select-cover-finder-range-start',
                                label: i18n.CoverFinder.Target.RangeStart(),
                                value: input.rangeStart,
                                choices: pageChoices,
                                onChange: value => actions.setCoverFinderInput({ rangeStart: Number(value) }),
                            }) : undefined as any}
                            {!input.rangeAll ? select({
                                key: 'select-cover-finder-range-end',
                                label: i18n.CoverFinder.Target.RangeEnd(),
                                value: input.rangeEnd,
                                choices: pageChoices,
                                onChange: value => actions.setCoverFinderInput({ rangeEnd: Number(value) }),
                            }) : undefined as any}
                        </div>
                    ) : undefined as any}
                    <div key="targets" datatest="cover-finder-targets"
                         data-error={targetError !== null ? targetError.code : ''}
                         data-count={`${targets.targets.length + targets.shapes.length}`}
                         style={style({
                             color: targetError !== null ? ERROR_COLOR : MUTED_COLOR, fontSize: px(12),
                             marginTop: px(6), wordBreak: 'break-word',
                         })}>
                        {targetError !== null
                            ? errorText(targetError, props.pageIndex)
                            : source === 'congruentMultiPage'
                                ? i18n.CoverFinder.Target.ShapesSummary(targets.shapes.length, plan.maxPieces)
                            : targets.shapes.length > 0
                                ? i18n.CoverFinder.Target.ShapeSummary(targets.shapes[0].cells.length, plan.maxPieces)
                                : i18n.CoverFinder.Target.Summary(targets.targets.length, plan.maxPieces)}
                        {targetError === null && targets.duplicates.length > 0
                            ? ` · ${i18n.CoverFinder.Target.Duplicates(targets.duplicates.length)}` : ''}
                    </div>
                    {congruentSuggestion !== null ? (
                        <div key="try-congruent" datatest="cover-finder-try-congruent"
                             style={style({ color: MUTED_COLOR, fontSize: px(12), marginTop: px(2) })}>
                            {i18n.CoverFinder.Error.TryCongruent(coverSourceName(congruentSuggestion))}
                        </div>
                    ) : undefined as any}
                    {targetError !== null && targetError.code === 'classic' ? (
                        <a href="#" key="open-settings" datatest="btn-cover-finder-open-settings"
                           style={quickFixStyle}
                           onclick={prevent(() => {
                               // Two Materialize modals do not stack: leave this one before opening settings
                               close();
                               actions.openUserSettingsModal({ initialTab: 'input' });
                           })}>
                            {i18n.PcFinder.OpenSettings()}
                        </a>
                    ) : undefined as any}
                    {targetError !== null && targetError.code === 'mirrorAsymmetric' ? (
                        <a href="#" key="mirror-off" datatest="btn-cover-finder-mirror-off" style={quickFixStyle}
                           onclick={prevent(() => {
                               if (!running) {
                                   actions.setCoverFinderOptions({ mirror: 'off' });
                               }
                           })}>
                            {`Mirror ${i18n.CoverFinder.Mirror.Off()}`}
                        </a>
                    ) : undefined as any}
                </div>
            </div>
        </div>
    );

    // Manual queue / hold typed on another page stays; say so and offer this page's own queue
    const inputOriginPage = solverInputOriginOf(ui, input);
    const staleInputPage = inputOriginPage !== null && inputOriginPage !== props.pageIndex ? inputOriginPage : null;

    const queueSection = () => (
        <div key="input" style={sectionStyle}>
            {staleInputPage !== null ? (
                <div key="stale-input" datatest="cover-finder-stale-input" style={style({
                    alignItems: 'center', background: '#eef6fc', border: 'solid 1px #bbdefb', borderRadius: px(4),
                    display: 'flex', flexWrap: 'wrap', fontSize: px(12), gap: px(6), justifyContent: 'space-between',
                    marginBottom: px(8), padding: '4px 8px',
                })}>
                    <span key="text">{i18n.PcFinder.StaleInputNotice(staleInputPage + 1)}</span>
                    <a href="#" key="reset" datatest="btn-cover-finder-reset-input"
                       style={style({ color: EDITOR_ACTIVE_COLOR, fontWeight: '500', whiteSpace: 'nowrap' })}
                       onclick={prevent(() => {
                           if (!running) {
                               actions.resetCoverFinderInput();
                           }
                       })}>
                        {i18n.PcFinder.ResetInput()}
                    </a>
                </div>
            ) : undefined as any}
            {patternFormat ? <div key="row" style={rowStyle}>
                {select({
                    key: 'select-cover-finder-hold-piece',
                    label: i18n.PcFinder.HoldPiece(),
                    value: plan.hold !== null ? `${plan.hold}` : 'none',
                    choices: holdChoices,
                    disabled: plan.holdFromInput,
                    extraLabel: input.holdTouched && !plan.holdFromInput && !running ? (
                        <a href="#" key="reset-hold" datatest="btn-cover-finder-reset-hold"
                           style={style({ color: EDITOR_ACTIVE_COLOR, fontSize: px(11) })}
                           onclick={prevent(actions.resetCoverFinderHoldPiece)}>
                            {i18n.PcFinder.ResetHold()}
                        </a>
                    ) : undefined,
                    onChange: value => actions.setCoverFinderHoldPiece({
                        piece: value === 'none' ? null : Number(value) as Piece,
                    }),
                })}
            </div> : undefined as any}
            <PatternQueue tool="cover" input={input} pageQueue={pageQueue}
                          neededCount={neededCount} running={running} helpOpen={ui.helpOpen}
                          toggleHelp={() => actions.setCoverFinderUi({ helpOpen: !ui.helpOpen })}
                          slotFocus={ui.queueSlotFocus ?? 'next'}
                          setSlotFocus={slot => actions.setCoverFinderUi({ queueSlotFocus: slot })}
                          onFormat={queueFormat => actions.setCoverFinderInput({ queueFormat })}
                          onInput={text => actions.setCoverFinderQueueText({ text })}
                          onRun={canRun ? () => actions.startCoverFinderSearch() : undefined}>
                <div key="hint" datatest="cover-finder-hint"
                     data-error={queueError !== null ? queueError.code : ''}
                     style={style({
                         color: hint.color, fontSize: px(12), marginTop: px(4), minHeight: px(16),
                         wordBreak: 'break-word',
                     })}>
                    {hint.text}
                </div>
            </PatternQueue>
        </div>
    );

    // What the chosen condition asks of a setup; B2B follows the rotation system as in PC Finder
    const conditionNote = (() => {
        const C = i18n.CoverFinder.Condition;
        switch (options.condition) {
        case 'tspin': return C.NoteTSpin();
        case 'quad': return C.NoteQuad();
        case 'b2b': return props.rotationSystem === 'srsPlus' ? C.NoteB2bSrsPlus() : C.NoteB2bSrs();
        default: return '';
        }
    })();

    const conditionSection = () => (
        <div key="condition">
            <div key="condition-row" style={rowStyle}>
                {select({
                    key: 'select-cover-finder-condition',
                    label: i18n.PcFinder.Condition.Label(),
                    value: options.condition,
                    choices: PC_FINDER_CONDITIONS.map(kind => ({ value: kind, label: conditionName(kind) })),
                    onChange: value => actions.setCoverFinderOptions({ condition: value as PcFinderConditionKind }),
                })}
                {options.condition === 'tspin' ? select({
                    key: 'select-cover-finder-tspin-lines',
                    label: i18n.PcFinder.Condition.Lines(),
                    value: options.tspinLines,
                    choices: [0, 1, 2, 3].map(lines => ({
                        value: lines,
                        label: lines === 0 ? i18n.PcFinder.Condition.AnyLines() : TSPIN_LINE_NAMES[lines],
                    })),
                    onChange: value => actions.setCoverFinderOptions({
                        tspinLines: Number(value) as CoverFinderOptions['tspinLines'],
                    }),
                }) : undefined as any}
                {options.condition === 'tspin' ? toggle({
                    key: 'switch-cover-finder-tspin-mini',
                    label: i18n.PcFinder.Condition.Mini(),
                    checked: options.tspinMini,
                    onChange: checked => actions.setCoverFinderOptions({ tspinMini: checked }),
                }) : undefined as any}
            </div>
            {conditional ? (
                <div key="condition-note" datatest="cover-finder-condition-note"
                     data-error={conditionError !== null ? conditionError.code : ''}
                     data-unreachable={`${conditionError === null ? plan.conditionUnreachable : 0}`}
                     style={style({ fontSize: px(12), marginTop: px(4) })}>
                    {conditionError !== null ? (
                        <div key="error" style={style({ color: ERROR_COLOR })}>
                            {errorText(conditionError, props.pageIndex)}
                        </div>
                    ) : undefined as any}
                    <div key="meaning" style={style({ color: MUTED_COLOR })}>{conditionNote}</div>
                    {conditionError === null && 0 < plan.conditionUnreachable ? (
                        <div key="unreachable" style={style({ color: MUTED_COLOR })}>
                            {i18n.CoverFinder.Condition.SomeUnreachable(plan.conditionUnreachable)}
                        </div>
                    ) : undefined as any}
                </div>
            ) : undefined as any}
        </div>
    );

    const optionsSection = () => (
        <div key="options" style={sectionStyle}>
            {conditionSection()}
            <div key="mirror" style={rowStyle}>
                {toggle({
                    key: 'switch-cover-finder-mirror',
                    label: i18n.CoverFinder.Mirror.Label(),
                    checked: options.mirror !== 'off',
                    // Kept usable while on, so it can be turned off next to the reason it cannot run
                    disabled: !targets.symmetricBase && options.mirror === 'off',
                    onChange: checked => actions.setCoverFinderOptions({ mirror: checked ? 'include' : 'off' }),
                })}
            </div>
            <details key="advanced">
                <summary datatest="btn-cover-finder-advanced-toggle">
                    {[
                        i18n.PcFinder.AdvancedOptions(), i18n.PcFinder.Seconds(options.timeLimitSec),
                        solverOptionSummary(options, props.rotationSystem === 'srsPlus'),
                    ].filter(Boolean).join(' · ')}
                </summary>
                <div key="switches" style={rowStyle}>
                    {toggle({
                        key: 'switch-cover-finder-hold',
                        label: i18n.PcFinder.UseHold(),
                        checked: options.useHold,
                        onChange: checked => actions.setCoverFinderOptions({ useHold: checked }),
                    })}
                    {props.rotationSystem === 'srsPlus' ? toggle({
                        key: 'switch-cover-finder-180',
                        label: i18n.PcFinder.Use180(),
                        checked: options.use180,
                        onChange: checked => actions.setCoverFinderOptions({ use180: checked }),
                    }) : undefined as any}
                    {toggle({
                        key: 'switch-cover-finder-hard-drop-only',
                        label: i18n.PcFinder.HardDropOnly(),
                        checked: options.dropMode === 'hard',
                        onChange: checked => actions.setCoverFinderOptions({ dropMode: checked ? 'hard' : 'soft' }),
                    })}
                </div>
                <div key="limits" style={rowStyle}>
                    {select({
                        key: 'select-cover-finder-time-limit',
                        label: i18n.PcFinder.TimeLimit(),
                        value: options.timeLimitSec,
                        choices: PC_FINDER_TIME_LIMITS.map(value => ({ value, label: i18n.PcFinder.Seconds(value) })),
                        onChange: value => actions.setCoverFinderOptions({ timeLimitSec: Number(value) }),
                    })}
                </div>
            </details>
            {!targets.symmetricBase && options.mirror === 'off'
                && (targets.targets.length > 0 || targets.shapes.length > 0) ? (
                <div key="mirror-note" datatest="cover-finder-mirror-note" style={style({
                    color: MUTED_COLOR, fontSize: px(12), marginTop: px(4),
                })}>
                    {i18n.CoverFinder.Error.MirrorAsymmetric()}
                </div>
            ) : undefined as any}
        </div>
    );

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
                    <a href="#" key="toggle" datatest="btn-cover-finder-toggle-setup"
                       style={style({
                           color: EDITOR_ACTIVE_COLOR, flexShrink: 0, fontSize: px(12), fontWeight: '500',
                           whiteSpace: 'nowrap',
                       })}
                       onclick={prevent(() => actions.setCoverFinderUi({ setupCollapsed: !ui.setupCollapsed }))}>
                        {setupExpanded ? i18n.PcFinder.HideConditions() : i18n.PcFinder.EditConditions()}
                    </a>
                </div>
            ) : undefined as any}
            {setupExpanded ? (
                <div key="setup-body">
                    {targetSection()}
                    <CoverFinderPresets coverFinder={coverFinder} running={running} actions={actions}/>
                    {queueSection()}
                    {optionsSection()}
                </div>
            ) : undefined as any}
        </div>
    );

    const runGeneration = coverRunGeneration(run.runId);
    const previewIndex = hasRun && ui.previewSetup !== null && run.setups[ui.previewSetup] !== undefined
        ? ui.previewSetup : null;
    const order = hasRun ? sortCoverSetups(run, ui.sort) : [];
    const list = coverListOf(run, ui, order);
    const congruentRun = origin !== undefined && isCongruentSource(origin.selection.source);
    // Congruent over several pages rates each page apart too, and a page can be picked to list only its setups
    const pagesRun = congruentRun && isMultiPageSource(origin!.selection.source);
    const shapeFilter = pagesRun && ui.shapeFilter !== undefined ? ui.shapeFilter : null;
    // A Congruent run that listed no setups (cut short) offers an example sequence instead
    const congruentListing = run.congruent !== undefined && 0 < run.setups.length;
    const displayNumbers = congruentRun ? congruentDisplayNumbers(run) : [];
    const shownCount = congruentRun ? displayNumbers.filter(number => number !== null).length : run.setups.length;
    // Without a setup on show there is nothing to import
    const listed = !congruentRun || (congruentListing && 0 < shownCount);
    const exampleOpen = congruentRun && ui.previewExample === true && run.unionRepresentative !== undefined;
    const pickMode = run.selectMode === 'individual';
    // The setups the import takes; in the whole mode every listed one is marked, but only faintly
    const importTargets = hasRun ? coverImportTargets(run, ui) : [];
    const importTargetSet = new Set(importTargets);

    const pickShape = (shape: number | null) => actions.setCoverFinderUi({
        shapeFilter: shape, listLimit: COVER_LIST_STEP, previewSetup: null, stepIndex: -1,
    });

    // Why no setup of the picked page is listed; a run cut short cannot tell that nothing builds it
    const emptyPageText = (shape: number): string => {
        const C = i18n.CoverFinder.Congruent;
        if (run.setups.some(setup => setup.shape === shape && 0 < setup.success)) {
            return C.NoneInMinimal();
        }
        if (0 < run.shapes[shape].success) {
            return C.PageNotListed();
        }
        return run.status === 'done' ? C.NoneForPage() : '';
    };

    // The rate of one setup or page over the queues judged so far
    const candidateRateText = (runOrigin: CoverRunOrigin, success: number): string => {
        const judged = run.processed;
        if (runOrigin.inputKind === 'pattern') {
            return `${percent(success, judged)}% (${count(success)}/${count(judged)})`;
        }
        if (0 < success) {
            return i18n.CoverFinder.Rate.Possible();
        }
        return 0 < judged ? i18n.CoverFinder.Rate.Impossible() : i18n.PcFinder.Rate.Undetermined();
    };

    // The rate of each page of a Congruent run, in page order. They come from the shapes' own graphs, so they are
    // complete even when the setups are not all listed
    const pageRates = (runOrigin: CoverRunOrigin) => (
        <div key="shapes" datatest="cover-finder-shapes" style={style({ marginTop: px(8) })}>
            <div key="head" style={style({
                alignItems: 'baseline', display: 'flex', flexWrap: 'wrap', gap: px(8),
            })}>
                <span key="title" style={style({ color: '#333', fontSize: px(12), fontWeight: '500' })}>
                    {i18n.CoverFinder.Congruent.ByPage()}
                </span>
                {shapeFilter !== null ? (
                    <a href="#" key="all" datatest="btn-cover-finder-all-shapes"
                       style={style({ color: EDITOR_ACTIVE_COLOR, fontSize: px(12), fontWeight: '500' })}
                       onclick={prevent(() => pickShape(null))}>
                        {i18n.CoverFinder.Congruent.ShowAllPages()}
                    </a>
                ) : <span key="hint" style={labelStyle}>{i18n.CoverFinder.Congruent.ByPageHint()}</span>}
            </div>
            <div key="cards" style={style({
                display: 'flex', gap: px(6), marginTop: px(4), overflowX: 'auto', paddingBottom: px(4),
            })}>
                {runOrigin.shapes.map((shape, index) => {
                    const { success, outcome } = run.shapes[index];
                    const picked = shapeFilter === index;
                    const failure = outcome === 'untileable' || outcome === 'unbuildable'
                        ? i18n.CoverFinder.Setup.Unbuildable()
                        : outcome === 'conditionUnreachable' ? i18n.CoverFinder.Setup.ConditionUnreachable() : null;
                    return (
                        <a href="#" key={`shape-${index}`} datatest={`cover-finder-shape-${index}`}
                           data-success={`${success}`} data-outcome={outcome !== undefined ? outcome : ''}
                           aria-pressed={picked ? 'true' : 'false'}
                           style={cardStyle({
                               background: picked ? '#e3f2fd' : '#fff',
                               borderColor: picked ? EDITOR_ACTIVE_COLOR : '#e0e0e0',
                           })}
                           onclick={prevent(() => pickShape(picked ? null : index))}>
                            <img key="thumbnail" alt="" style={style({ display: 'block', width: '100%' })}
                                 {...lazyThumbnail(() => generateThumbnail(
                                     getCoverFieldPages(runGeneration, `shape:${index}`, shape.preview), 0,
                                     props.guideLineColor, true,
                                 ))}/>
                            <div key="label" style={cardLabelStyle}>
                                {coverLabelText({ kind: 'page', page: shape.page, mirror: shape.mirror })}
                            </div>
                            <div key="pieces">{i18n.CoverFinder.Setup.Pieces(shape.pieceCount)}</div>
                            {failure !== null ? (
                                <div key="failure" style={style({ color: ERROR_COLOR })}>{failure}</div>
                            ) : (
                                <div key="rate" style={style({ fontWeight: 'bold' })}>
                                    {candidateRateText(runOrigin, success)}
                                </div>
                            )}
                        </a>
                    );
                })}
            </div>
        </div>
    );

    const resultSection = () => {
        if (!hasRun || origin === undefined) {
            return undefined as any;
        }
        const rate = rateOf(run, origin);
        const status = statusOf(run);
        const drop = origin.options.dropMode === 'soft' ? i18n.PcFinder.SoftDrop() : i18n.PcFinder.HardDrop();
        const with180 = origin.rotationSystem === 'srsPlus' && origin.options.use180;
        const rotation = rotationSystemLabel(origin.rotationSystem)
            + (with180 ? ` ${i18n.PcFinder.Result.With180()}` : '');
        const single = origin.targets.length === 1;
        const resultConditional = origin.options.condition !== 'none';
        const plainBuildFails = resultConditional ? coverPlainBuildFails(run) : 0;
        const trueFails = Math.max(0, run.unionFail - plainBuildFails);
        // Mirror Include also rates the setups as given and their mirrors apart, once every queue is decided
        const groupRates = origin.options.mirror === 'include' && origin.inputKind === 'pattern'
            && rate.key === 'final' && run.groupSuccess.length === 2
            ? { normal: percent(run.groupSuccess[0], run.total), mirror: percent(run.groupSuccess[1], run.total) }
            : null;
        const selectable = run.setups.filter(setup => setup.representative !== undefined).length;
        const listedTargets = coverListedTargets(run, ui).length;
        const minimalTooMany = run.minimal !== undefined && PC_FINDER_IMPORT_LIMIT < run.minimal.setups.length;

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

        const importHint = !listed ? null
            : props.importBlock === 'tooMany' ? i18n.CoverFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT)
            : props.importBlock === 'running' ? i18n.PcFinder.Import.Running()
            : props.importBlock === 'ai' ? i18n.PcFinder.Import.Ai()
                : props.importBlock === 'diagram' ? i18n.CoverFinder.Import.DiagramUnavailable()
                    : null;
        const showImportOptions = !running && props.originStatus.kind === 'match' && selectable > 0;
        const importOptionsOpen = ui.importOptionsOpen === true;
        const importOptions = [
            {
                key: 'include-steps',
                datatest: 'checkbox-cover-finder-include-steps',
                label: i18n.PcFinder.Import.IncludeSteps(),
                checked: ui.importIncludeSteps,
                onChange: (checked: boolean) => actions.setCoverFinderUi({ importIncludeSteps: checked }),
            },
            ...(props.treeEnabled && !ui.importIncludeSteps ? [{
                key: 'as-branches',
                datatest: 'checkbox-cover-finder-as-branches',
                label: i18n.PcFinder.Import.AsBranches(),
                checked: ui.importAsBranches,
                onChange: (checked: boolean) => actions.setCoverFinderUi({ importAsBranches: checked }),
            }] : []),
            ...(props.treeEnabled && props.isEditorScreen ? [{
                key: 'open-tree-after',
                datatest: 'checkbox-cover-finder-open-tree',
                label: i18n.PcFinder.Import.OpenTreeAfter(),
                checked: ui.openTreeAfterImport,
                onChange: (checked: boolean) => actions.setCoverFinderUi({ openTreeAfterImport: checked }),
            }] : []),
        ];
        const checkedImportOptions = importOptions.filter(option => option.checked);

        return (
            <div key="result" style={wide ? style({}) : sectionStyle}>
                {props.originStatus.kind !== 'match' ? (
                    <div key="origin-mismatch" datatest="cover-finder-origin-mismatch" style={style({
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
                            <a href="#" key="return" datatest="btn-cover-finder-return-origin"
                               style={style({ color: EDITOR_ACTIVE_COLOR, fontWeight: '600', whiteSpace: 'nowrap' })}
                               onclick={prevent(actions.returnToCoverFinderOrigin)}>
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
                    <div key="status" datatest="cover-finder-status" data-status={status.key}
                         style={style({ color: run.status === 'failed' ? ERROR_COLOR : '#333', fontWeight: 'bold' })}>
                        {status.text}
                    </div>
                </div>

                {resultConditional ? (
                    <div key="condition" datatest="cover-finder-result-condition" style={labelStyle}>
                        {i18n.PcFinder.Result.Condition(conditionLabel(origin.options))}
                    </div>
                ) : undefined as any}

                <div key="rate" datatest="cover-finder-rate" data-rate={rate.key}
                     style={style({
                         color: '#333', fontSize: px(19), fontWeight: 'bold',
                         marginTop: px(4),
                     })}>
                    {`${congruentRun ? i18n.CoverFinder.Congruent.Rate()
                        : single ? i18n.CoverFinder.Rate.Single() : i18n.CoverFinder.Rate.Union()}: ${rate.text}`}
                </div>
                {resultConditional ? (
                    <div key="plain-rate" datatest="cover-finder-plain-rate"
                         style={style({ color: MUTED_COLOR, fontSize: px(12) })}>
                        {i18n.PcFinder.Rate.Plain(rateOf({
                            unionSuccess: run.plainUnionSuccess,
                            unionFail: run.processed - run.plainUnionSuccess,
                            total: run.total,
                            plainUnionSuccess: run.plainUnionSuccess,
                        }, { ...origin, options: { ...origin.options, condition: 'none' } }).text)}
                    </div>
                ) : undefined as any}
                {run.total > 0 ? (
                    <div key="progress-bar" aria-hidden="true" style={style({
                        background: '#e0e0e0', borderRadius: px(3), display: 'flex', height: px(6),
                        marginTop: px(6), overflow: 'hidden', width: '100%',
                    })}>
                        <div key="bar-success" style={style({
                            background: SUCCESS_COLOR, height: '100%', width: widthPct(run.unionSuccess, run.total),
                        })}/>
                        {plainBuildFails > 0 ? (
                            <div key="bar-plain" style={style({
                                background: PLAIN_BUILD_COLOR,
                                height: '100%',
                                width: widthPct(plainBuildFails, run.total),
                            })}/>
                        ) : undefined as any}
                        <div key="bar-fail" style={style({
                            background: ERROR_COLOR, height: '100%', width: widthPct(trueFails, run.total),
                        })}/>
                    </div>
                ) : undefined as any}

                <div key="progress" datatest="cover-finder-progress"
                     style={style({ fontSize: px(12), marginTop: px(4) })}>
                    <div key="queues">
                        {i18n.PcFinder.Progress.Queues(count(run.processed), count(run.total))}
                        {' · '}
                        {/* The clock writes into this text. PC Finder and Cover share the keys around it, so the key
                            has to change with the run for the text of another run never to stay */}
                        <span key={`elapsed-cover-${run.runId}-${run.status}`} id={COVER_FINDER_ELAPSED_ID}>
                            {i18n.PcFinder.Progress.Elapsed(run.elapsedMs)}
                        </span>
                    </div>
                    <div key="counts" style={labelStyle}>
                        {i18n.PcFinder.Progress.Counts(
                            count(run.unionSuccess), count(run.unionFail), count(run.total - run.processed),
                        )}
                    </div>
                </div>

                {congruentRun && congruentOutcomeText(run, pagesRun) !== '' ? (
                    <div key="congruent-outcome" datatest="cover-finder-congruent-outcome"
                         data-outcome={run.congruent !== undefined ? run.congruent.outcome : ''}
                         data-count={run.congruent !== undefined ? run.congruent.count.kind : ''}
                         data-setups={run.congruent !== undefined ? `${shownCount}` : ''}
                         style={style({
                             alignItems: 'baseline', color: '#333', display: 'flex', flexWrap: 'wrap', fontSize: px(12),
                             gap: px(8), marginTop: px(6),
                         })}>
                        <span key="text">{congruentOutcomeText(run, pagesRun)}</span>
                        {!congruentListing && run.unionRepresentative !== undefined ? (
                            <a href="#" key="example" datatest="btn-cover-finder-show-example"
                               aria-pressed={exampleOpen ? 'true' : 'false'}
                               style={style({ color: EDITOR_ACTIVE_COLOR, fontWeight: '500', whiteSpace: 'nowrap' })}
                               onclick={prevent(() => actions.setCoverFinderUi({
                                   previewExample: !exampleOpen, previewSetup: null, stepIndex: -1,
                               }))}>
                                {i18n.CoverFinder.Congruent.ShowExample()}
                            </a>
                        ) : undefined as any}
                        {!congruentListing && run.unionRepresentative === undefined && run.status === 'done'
                            && run.congruent !== undefined ? (
                            <span key="no-example" style={labelStyle}>{i18n.CoverFinder.Congruent.NoExample()}</span>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}

                <details key="search-details">
                    <summary>{i18n.PcFinder.SearchDetails()}</summary>
                    <div key="basis" style={labelStyle}>
                        {i18n.CoverFinder.Result.Basis(
                            origin.pageIndex + 1, coverSourceName(origin.selection.source), origin.queueLabel,
                        )}
                    </div>
                    <div key="options" style={labelStyle}>
                        {i18n.CoverFinder.Result.Options(
                            rotation,
                            origin.options.useHold ? i18n.PcFinder.Result.On() : i18n.PcFinder.Result.Off(),
                            drop,
                            origin.options.mirror !== 'off' ? i18n.PcFinder.Result.On() : i18n.PcFinder.Result.Off(),
                        )}
                    </div>
                </details>
                {groupRates !== null ? (
                    <div key="group-rates" datatest="cover-finder-group-rates" style={labelStyle}>
                        {i18n.CoverFinder.Rate.Groups(groupRates.normal, groupRates.mirror)}
                    </div>
                ) : undefined as any}

                {pagesRun ? pageRates(origin) : undefined as any}

                {congruentRun && listed && run.minimal !== undefined ? (
                    <div key="filter-bar" style={style({
                        alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(4), marginTop: px(8),
                    })}>
                        <a href="#" key="minimal" datatest="btn-cover-finder-filter-minimal"
                           aria-pressed={ui.minimalOnly === true ? 'true' : 'false'}
                           title={i18n.CoverFinder.Filter.MinimalHint()}
                           style={chipStyle(ui.minimalOnly === true)}
                           onclick={prevent(() => actions.setCoverFinderUi({
                               minimalOnly: ui.minimalOnly !== true, listLimit: COVER_LIST_STEP,
                           }))}>
                            {`${i18n.CoverFinder.Filter.Minimal(run.minimal.setups.length)} ${run.minimal.optimal
                                ? i18n.CoverFinder.Filter.Optimal() : i18n.CoverFinder.Filter.Approximate()}`}
                        </a>
                        {!running ? (
                            <a href="#" key="select-minimal" datatest="btn-cover-finder-select-minimal"
                               aria-disabled={minimalTooMany ? 'true' : 'false'}
                               title={minimalTooMany ? i18n.CoverFinder.Toast.SelectLimit(PC_FINDER_IMPORT_LIMIT) : ''}
                               style={chipStyle(false, minimalTooMany)}
                               onclick={prevent(() => {
                                   if (!minimalTooMany) {
                                       actions.selectCoverMinimal();
                                   }
                               })}>
                                {i18n.CoverFinder.Filter.SelectMinimal()}
                            </a>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}

                {!congruentRun || 0 < shownCount ? <div key="list-bar" style={style({
                    alignItems: 'flex-end', display: 'flex', flexWrap: 'wrap', gap: px(8), marginTop: px(8),
                })}>
                    {select({
                        key: 'select-cover-finder-sort',
                        label: i18n.CoverFinder.Sort.Label(),
                        value: ui.sort,
                        choices: [
                            { value: 'rate' as CoverSort, label: i18n.CoverFinder.Sort.Rate() },
                            { value: 'input' as CoverSort, label: i18n.CoverFinder.Sort.Input() },
                        ],
                        onChange: value => actions.setCoverFinderUi({ sort: value as CoverSort }),
                    })}
                    {listed && 0 < selectable && !running ? (
                        <FinderSelectModeSwitch
                            datatestPrefix="cover-finder"
                            mode={run.selectMode}
                            allCount={Math.min(listedTargets, PC_FINDER_IMPORT_LIMIT)}
                            allLimited={listedTargets > PC_FINDER_IMPORT_LIMIT}
                            picked={run.selected.length}
                            onMode={mode => actions.setCoverFinderSelectMode({ mode })}
                            onClear={actions.clearCoverFinderSelection}
                        />
                    ) : undefined as any}
                </div> : undefined as any}

                <div key="setups" style={style({ display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(8) })}>
                    {list.shown.map((index) => {
                        const setup = run.setups[index];
                        const target = origin.targets[index];
                        const selectOrder = run.selected.indexOf(index);
                        const isSelected = importTargetSet.has(index);
                        const isPicked = pickMode && isSelected;
                        const isPreviewed = previewIndex === index;
                        const canSelect = pickMode && setup.representative !== undefined && !running;
                        const unbuildable = setup.buildable === false;
                        // Built, but no order of it meets the condition (e.g. it clears no lines for a T-Spin)
                        const unreachable = !unbuildable && resultConditional && setup.conditionReachable === false;
                        const number = congruentRun ? displayNumbers[index] ?? index + 1 : index + 1;
                        return (
                            <a href="#" key={`setup-${index}`} datatest={`cover-finder-setup-${index}`}
                               data-selected={isSelected ? 'true' : 'false'}
                               data-previewed={isPreviewed ? 'true' : 'false'}
                               data-success={`${setup.success}`}
                               data-buildable={unbuildable ? 'false' : 'true'}
                               data-plain-success={`${setup.plainSuccess}`}
                               data-condition-reachable={unreachable ? 'false' : 'true'}
                               aria-label={i18n.CoverFinder.Setup.Preview(number)}
                               aria-current={isPreviewed ? 'true' : 'false'}
                               style={cardStyle({
                                   background: isPicked ? '#e3f2fd' : isSelected ? '#f7fbff' : '#fff',
                                   borderColor: isPreviewed ? EDITOR_ACTIVE_COLOR
                                       : isPicked ? '#90caf9' : isSelected ? '#d6e8f8' : '#e0e0e0',
                               })}
                               onclick={prevent(() => actions.previewCoverFinderSetup({
                                   index: isPreviewed ? null : index,
                               }))}>
                                {canSelect ? (
                                    <CardSelectBox
                                        datatest={`checkbox-cover-finder-setup-${index}`}
                                        checked={isPicked}
                                        label={i18n.CoverFinder.Setup.ToggleSelect(number)}
                                        mark={isPicked ? `${selectOrder + 1}` : ''}
                                        onToggle={() => actions.toggleCoverFinderSetup({ index })}
                                    />
                                ) : undefined as any}
                                <img key="thumbnail" alt="" style={style({ display: 'block', width: '100%' })}
                                     {...lazyThumbnail(() => generateThumbnail(
                                         getCoverFieldPages(runGeneration, `setup:${index}`, target.preview), 0,
                                         props.guideLineColor, true,
                                     ))}/>
                                <div key="label" style={cardLabelStyle}>
                                    {coverLabelText(target.label, displayNumbers[index])}
                                </div>
                                <div key="pieces" style={style({ fontFamily: 'monospace' })}>
                                    {`${target.pieces} · ${i18n.CoverFinder.Setup.Pieces(target.pieceCount)}`}
                                </div>
                                {unbuildable || unreachable ? (
                                    <div key="unbuildable" style={style({ color: ERROR_COLOR })}>
                                        {unbuildable ? i18n.CoverFinder.Setup.Unbuildable()
                                            : i18n.CoverFinder.Setup.ConditionUnreachable()}
                                    </div>
                                ) : (
                                    <div key="rate" style={style({ fontWeight: 'bold' })}>
                                        {candidateRateText(origin, setup.success)}
                                    </div>
                                )}
                            </a>
                        );
                    })}
                </div>

                {shapeFilter !== null && list.matching.length === 0 && !running ? (
                    <div key="none-for-page" datatest="cover-finder-shape-empty" style={labelStyle}>
                        {emptyPageText(shapeFilter)}
                    </div>
                ) : undefined as any}

                {list.shown.length < list.matching.length ? (
                    <div key="more" style={style({
                        alignItems: 'baseline', display: 'flex', flexWrap: 'wrap', fontSize: px(12), gap: px(8),
                        marginTop: px(6),
                    })}>
                        <span key="shown" style={labelStyle}>
                            {i18n.CoverFinder.Filter.Shown(count(list.shown.length), count(list.matching.length))}
                        </span>
                        <a href="#" key="show-more" datatest="btn-cover-finder-show-more"
                           style={style({ color: EDITOR_ACTIVE_COLOR, fontWeight: '500' })}
                           onclick={prevent(() => actions.setCoverFinderUi({
                               listLimit: list.shown.length + COVER_LIST_STEP,
                           }))}>
                            {i18n.PcFinder.Solution.ShowMore(count(list.matching.length - list.shown.length))}
                        </a>
                    </div>
                ) : undefined as any}

                {importHint !== null || showImportOptions ? (
                    <div key="import-group" datatest="cover-finder-import-group" style={style({
                        borderTop: 'solid 1px #eee', marginTop: px(10), paddingTop: px(2),
                    })}>
                        {importHint !== null ? (
                            <div key="import-hint" style={style({
                                color: MUTED_COLOR, fontSize: px(12), marginTop: px(6),
                            })}>
                                {importHint}
                            </div>
                        ) : undefined as any}

                        {showImportOptions ? (
                            <div key="import-options" style={style({ marginTop: px(6) })}>
                                <a href="#" key="toggle" datatest="btn-cover-finder-toggle-import-options"
                                   aria-expanded={importOptionsOpen ? 'true' : 'false'}
                                   style={style({ color: '#333', fontSize: px(12), fontWeight: '500' })}
                                   onclick={prevent(() => actions.setCoverFinderUi({
                                       importOptionsOpen: !importOptionsOpen,
                                   }))}>
                                    {importOptionsOpen ? '▾ ' : '▸ '}
                                    {i18n.PcFinder.Import.Options()}
                                    {!importOptionsOpen && 0 < checkedImportOptions.length ? (
                                        <span key="summary" style={style({ color: MUTED_COLOR, fontWeight: 'normal' })}>
                                            {` (${checkedImportOptions.map(option => option.label).join(' · ')})`}
                                        </span>
                                    ) : undefined as any}
                                </a>
                                {importOptionsOpen ? (
                                    <div key="body" style={style({
                                        alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6),
                                        marginTop: px(6),
                                    })}>
                                        {importOptions.map(importCheckbox)}
                                    </div>
                                ) : undefined as any}
                                <FinderShareLinks openDatatest="btn-cover-finder-open-new-tab"
                                                  copyDatatest="btn-cover-finder-copy-share-link"
                                                  enabled={props.importBlock === null || props.importBlock === 'ai'}
                                                  onShare={mode => actions.shareCoverFinderSetups({ mode })}/>
                            </div>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}

                {0 < run.failQueues.length ? (
                    <div key="fails" style={style({
                        borderTop: 'solid 1px #eee', marginTop: px(10), paddingTop: px(8),
                    })}>
                        <div key="head" style={style({
                            alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6),
                        })}>
                            <a href="#" key="toggle-fails" datatest="btn-cover-finder-toggle-fails"
                               aria-expanded={ui.failsOpen ? 'true' : 'false'}
                               style={style({ color: '#333', fontSize: px(12), fontWeight: '500' })}
                               onclick={prevent(() => actions.setCoverFinderUi({ failsOpen: !ui.failsOpen }))}>
                                {ui.failsOpen ? '▾ ' : '▸ '}
                                {resultConditional
                                    ? i18n.CoverFinder.Fails.TitleCondition(count(run.failQueues.length))
                                    : i18n.CoverFinder.Fails.Title(count(run.failQueues.length))}
                                {0 < plainBuildFails
                                    ? ` (${i18n.CoverFinder.Fails.PlainBuild(count(plainBuildFails))})` : ''}
                            </a>
                            <a href="#" key="copy" datatest="btn-cover-finder-copy-fails"
                               className="waves-effect waves-teal btn-flat"
                               style={style({ fontSize: px(12), height: px(26), lineHeight: px(26), padding: '0 8px' })}
                               onclick={prevent(actions.copyCoverFinderFailQueues)}>
                                {i18n.PcFinder.Fails.Copy()}
                            </a>
                        </div>
                        {ui.failsOpen ? (
                            <div key="list" datatest="cover-finder-fails" style={style({
                                color: MUTED_COLOR, fontFamily: 'monospace', fontSize: px(12),
                                marginTop: px(4), wordBreak: 'break-word',
                            })}>
                                {run.failQueues.slice(0, COVER_FAIL_PREVIEW).join(' ')}
                                {COVER_FAIL_PREVIEW < run.failQueues.length
                                    ? ` ${i18n.PcFinder.Fails.More(count(run.failQueues.length - COVER_FAIL_PREVIEW))}`
                                    : ''}
                            </div>
                        ) : undefined as any}
                    </div>
                ) : undefined as any}
            </div>
        );
    };

    // The detail of one setup, or of the example sequence of a Congruent run that lists no setups
    const viewerSection = () => {
        if (!hasRun || origin === undefined || (previewIndex === null && !exampleOpen)) {
            return undefined as any;
        }
        const example = exampleOpen ? run.unionRepresentative! : null;
        const target = previewIndex !== null && example === null ? origin.targets[previewIndex] : null;
        const representative = example !== null ? example : run.setups[previewIndex!].representative;
        const pieces = target !== null ? target.pieces
            : example!.steps.map(step => pcFinderPieceLetter(step.piece)).sort().join('');
        const previewKey = target !== null ? `setup:${previewIndex}` : 'example';
        const previewField = target !== null ? target.preview : (() => {
            const field = origin.baseField.copy();
            for (const step of example!.steps) {
                for (const cell of step.cells) field.setToPlayField(cell, step.piece);
            }
            return field;
        })();
        const stepPages = representative !== undefined
            ? getCoverStepPages(runGeneration, origin.baseField, representative, pieces, props.guideLineColor)
            : null;
        const totalSteps = representative !== undefined ? representative.steps.length : 0;
        const activeStep = ui.stepIndex >= 0 && ui.stepIndex < totalSteps ? ui.stepIndex : -1;
        const thumbSrc = activeStep >= 0 && stepPages !== null && stepPages[activeStep] !== undefined
            ? generateThumbnail(stepPages, activeStep, props.guideLineColor, true)
            : generateThumbnail(
                getCoverFieldPages(runGeneration, previewKey, previewField), 0, props.guideLineColor, true,
            );
        // Moving between setups follows the list as filtered, or every listed setup for one the filter hides
        const listedOrder = congruentRun ? order.filter(index => displayNumbers[index] !== null) : order;
        const navOrder = previewIndex !== null && list.matching.indexOf(previewIndex) !== -1
            ? list.matching : listedOrder;
        const position = previewIndex !== null ? navOrder.indexOf(previewIndex) : -1;
        const canPrev = position > 0;
        const canNext = position >= 0 && position < navOrder.length - 1;
        const isSelected = previewIndex !== null && run.selected.indexOf(previewIndex) !== -1;
        const canSelectDetail = pickMode && representative !== undefined && !running && previewIndex !== null
            && example === null;
        const canStepPrev = activeStep >= 0;
        const canStepNext = activeStep < totalSteps - 1;

        const detailStyle = style({
            alignItems: 'flex-start',
            background: '#fff',
            borderTop: 'solid 1px #d0d0d0',
            display: 'flex',
            flexShrink: 0,
            fontSize: px(12),
            gap: wide ? px(10) : px(8),
            padding: wide ? '8px 16px' : '8px 12px',
        });
        return (
            <div key={example !== null ? 'example' : 'detail'} style={detailStyle}
                 datatest={example !== null ? 'cover-finder-example-detail' : 'cover-finder-setup-detail'}>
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
                    <img key="detail-thumb" alt="" src={thumbSrc} style={style({
                        display: 'block', maxHeight: '100%', maxWidth: '100%', objectFit: 'contain',
                        objectPosition: 'bottom', width: '100%',
                    })}/>
                </div>
                <div key="detail-body" style={style({ flex: '1 1 auto', minWidth: '0' })}>
                    <DetailControls
                        wide={wide}
                        item={{
                            position: example !== null ? i18n.CoverFinder.Congruent.Example()
                                : i18n.CoverFinder.Setup.SetupProgress(position + 1, navOrder.length),
                            navigable: example === null && navOrder.length > 1,
                            prev: {
                                datatest: 'btn-cover-finder-prev-setup',
                                label: i18n.CoverFinder.Setup.PrevSetup(),
                                enabled: canPrev,
                                onPress: () => actions.previewCoverFinderSetup({ index: navOrder[position - 1] }),
                            },
                            next: {
                                datatest: 'btn-cover-finder-next-setup',
                                label: i18n.CoverFinder.Setup.NextSetup(),
                                enabled: canNext,
                                onPress: () => actions.previewCoverFinderSetup({ index: navOrder[position + 1] }),
                            },
                        }}
                        close={{
                            datatest: 'btn-cover-finder-close-preview',
                            onClose: () => (example !== null
                                ? actions.setCoverFinderUi({ previewExample: false, stepIndex: -1 })
                                : actions.previewCoverFinderSetup({ index: null })),
                        }}
                        steps={totalSteps > 0 ? {
                            prev: {
                                datatest: 'btn-cover-finder-step-prev',
                                enabled: canStepPrev,
                                onPress: () => actions.setCoverFinderUi({ stepIndex: activeStep - 1 }),
                            },
                            next: {
                                datatest: 'btn-cover-finder-step-next',
                                enabled: canStepNext,
                                onPress: () => actions.setCoverFinderUi({ stepIndex: activeStep + 1 }),
                            },
                            overview: {
                                datatest: 'btn-cover-finder-step-overview',
                                enabled: true,
                                active: activeStep === -1,
                                text: activeStep === -1
                                    ? i18n.PcFinder.Solution.StepOverview()
                                    : i18n.PcFinder.Solution.StepProgress(activeStep + 1, totalSteps),
                                onPress: () => actions.setCoverFinderUi({ stepIndex: activeStep === -1 ? 0 : -1 }),
                            },
                        } : undefined}
                        select={canSelectDetail ? {
                            datatest: 'btn-cover-finder-detail-select',
                            selected: isSelected,
                            onToggle: () => actions.toggleCoverFinderSetup({ index: previewIndex! }),
                        } : undefined}
                    />
                    {target !== null ? (
                        <div key="label" style={style({ fontWeight: '500' })}>
                            {coverLabelText(target.label, previewIndex !== null ? displayNumbers[previewIndex] : null)}
                        </div>
                    ) : undefined as any}
                    {representative !== undefined ? (
                        <div key="sequence">
                            <div key="queue" datatest="cover-finder-detail-queue" style={style({
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            })}>
                                {i18n.PcFinder.Solution.Queue(queueOf(representative))}
                            </div>
                            <div key="order" style={style({
                                color: MUTED_COLOR, maxHeight: px(38), lineHeight: px(19), overflowY: 'auto',
                                wordBreak: 'break-word',
                            })}>
                                {i18n.PcFinder.Solution.Order('')}
                                {representative.steps.map((step, idx) => (
                                    <span key={`step-${idx}`}>
                                        {idx > 0 ? ' → ' : ''}
                                        <span style={style(activeStep === idx ? {
                                            background: '#e3f2fd', borderRadius: px(2), color: EDITOR_ACTIVE_COLOR,
                                            padding: '0 2px',
                                        } : {})}>
                                            {stepText(step)}
                                        </span>
                                    </span>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div key="no-sequence" style={labelStyle}>{i18n.CoverFinder.Setup.NoSequence()}</div>
                    )}
                </div>
            </div>
        );
    };

    return (
        <SolverModal active="cover" aiRunning={props.aiRunning} onClose={close}>
            <SolverContent active="cover" onSelect={switchSolver}
                           running={{ ai: props.aiRunning, pc: props.pcRunning, cover: running }}>
                <div key="body" style={wide ? style({
                    display: 'flex', flex: '1 1 auto', minHeight: '0', overflow: 'hidden',
                }) : style({
                    // Room for the scrollbar is kept, so a list growing past the height does not rewrap it
                    flex: '1 1 auto', minHeight: '0', overflowY: 'auto', scrollbarGutter: 'stable',
                    padding: '10px 16px',
                })}>
                    {wide ? (
                        <div key="left-col" style={style({
                            borderRight: 'solid 1px #e0e0e0', flex: '0 0 330px', overflowY: 'auto',
                            scrollbarGutter: 'stable', padding: '10px 14px',
                        })}>
                            {setupSection()}
                        </div>
                    ) : setupSection()}
                    {wide ? (
                        <div key="right-col" style={style({
                            display: 'flex', flex: '1 1 0', flexDirection: 'column', minWidth: '0', overflow: 'hidden',
                        })}>
                            <div key="right-scroll" style={style({
                                flex: '1 1 auto', minHeight: '0', overflowY: 'auto', scrollbarGutter: 'stable',
                                padding: '10px 16px',
                            })}>
                                {resultSection()}
                            </div>
                            {viewerSection()}
                        </div>
                    ) : resultSection()}
                </div>

                {!wide ? viewerSection() : undefined as any}

                {coverFinder.warning !== null ? (
                    <div key="warning" datatest="cover-finder-warning" style={style({
                        background: WARN_BG, borderTop: `solid 1px ${WARN_BORDER}`, flexShrink: 0, fontSize: px(13),
                        padding: '8px 16px',
                    })}>
                        <div key="text">{i18n.PcFinder.Warning.Text(count(coverFinder.warning))}</div>
                        <div key="warning-actions" style={style({
                            alignItems: 'center', display: 'flex', gap: px(4), justifyContent: 'flex-end',
                            marginTop: px(4),
                        })}>
                            <a href="#" key="cancel" datatest="btn-cover-finder-warning-cancel"
                               className="waves-effect waves-teal btn-flat"
                               onclick={prevent(actions.cancelCoverFinderWarning)}>
                                {i18n.PcFinder.Warning.Cancel()}
                            </a>
                            <a href="#" key="continue" datatest="btn-cover-finder-warning-continue"
                               className="waves-effect waves-light btn-small"
                               onclick={prevent(() => actions.startCoverFinderSearch({ confirmed: true }))}>
                                {i18n.PcFinder.Warning.Continue()}
                            </a>
                        </div>
                    </div>
                ) : undefined as any}
            </SolverContent>

            <SolverFooter>
                <a href="#" key="btn-close" datatest="btn-cover-finder-close"
                   className="waves-effect waves-teal btn-flat"
                   style={style({ margin: '0', padding: '0 8px' })}
                   onclick={prevent(close)}>
                    {i18n.PcFinder.Close()}
                </a>
                <div key="footer-actions" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                    {hasRun && !running && listed ? (
                        <a href="#" key="btn-import" datatest="btn-cover-finder-import"
                           className={`waves-effect waves-teal btn-flat${canImport ? '' : ' disabled'}`}
                           aria-disabled={canImport ? 'false' : 'true'}
                           style={style({ margin: '0', padding: '0 6px' })}
                           onclick={prevent(() => {
                               if (canImport) {
                                   actions.importCoverFinderSetups();
                               }
                           })}>
                            {i18n.PcFinder.Import.Button(importTargets.length)}
                        </a>
                    ) : undefined as any}
                    {running ? (
                        <a href="#" key="btn-stop" datatest="btn-cover-finder-stop"
                           className="waves-effect waves-light btn red"
                           style={style({ margin: '0', padding: '0 14px' })}
                           onclick={prevent(actions.stopCoverFinderSearch)}>
                            {i18n.PcFinder.Stop()}
                        </a>
                    ) : (
                        <a href="#" key="btn-run" datatest="btn-cover-finder-run"
                           className={`waves-effect waves-light btn${canRun ? '' : ' disabled'}`}
                           aria-disabled={canRun ? 'false' : 'true'}
                           style={style({ margin: '0', padding: '0 14px' })}
                           onclick={prevent(() => {
                               if (canRun) {
                                   actions.startCoverFinderSearch();
                               }
                           })}>
                            {hasRun ? i18n.PcFinder.Rerun() : i18n.PcFinder.Run()}
                        </a>
                    )}
                </div>
            </SolverFooter>
        </SolverModal>
    );
};
