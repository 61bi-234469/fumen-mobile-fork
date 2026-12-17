import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { ColdClearResult, RotationSystem, SolverTool, UserSettingsTab } from '../../states';
import { Field } from '../../lib/fumen/field';
import { generateThumbnail } from '../../lib/thumbnail';
import { getPcFinderOriginThumbnailPages } from '../../lib/pc_finder/solution_pages';
import { rotationSystemLabel } from '../../lib/input_snapshot';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';
import { Piece } from '../../lib/enums';
import { i18n } from '../../locales/keys';
import {
    COLD_CLEAR_NEXT_LIMIT_DEFAULT,
    COLD_CLEAR_NEXT_LIMIT_MAX,
    COLD_CLEAR_NEXT_LIMIT_MIN,
    COLD_CLEAR_TOP_BRANCH_COUNT_MAX,
    COLD_CLEAR_TOP_BRANCH_COUNT_MIN,
    COLD_CLEAR_THINK_MS_PRESETS,
    ColdClearSearchSetupNeeds,
} from '../../actions/cold_clear';
import {
    formatQuizQueueText,
    parsePieceHoldText,
    parsePieceQueueText,
    parseStructuredQueueInput,
    PIECE_QUEUE_ORDER,
    PIECE_QUEUE_TO_CHAR,
    pieceQueueToText,
} from '../../lib/piece_queue';
import { showToast } from '../../lib/toast';
import {
    buildPreviewPayloadFromParsed,
    createQuizInputController,
    flashQueuePanes,
    handleSlotPaste,
    notifyAppliedQueue,
    pasteQueueFromClipboardIntoModal,
    PreviewQueueCommentPayload,
    QueueSlotTarget,
} from './piece_queue_helpers';
import { AiEngineId, aiEngineCapabilities } from '../../lib/ai_engine';
import { aiEngineDisplayName } from '../../lib/ai_engine_label';
import { budgetMillisOf, SOLD_SLEAR_BUDGET_IDS, SoldSlearBudgetId } from '../../lib/sold_slear/budget';
import { selectStyle, SolverContent, SolverFooter, SolverModal, WIDE_LAYOUT_MIN_WIDTH } from './solver_tabs';
import { ColdClearResultActions, ColdClearResultButtons, ColdClearViewer } from './cold_clear_result';
import {
    copySolverQueueText, queueButton, queueButtons, queueHeader, queueInput, queuePanel,
    QueueClipboardButtons, QueueFormatSelect, queueTitle, readSolverQueueFromClipboard,
} from './solver_queue';
import { parsePcFinderPattern } from '../../lib/pc_finder/pattern';
import { appendPatternToken, samplePatternQueue, SolverQueueFormat } from '../../lib/solver_queue';

interface ColdClearQueueState {
    hold: Piece | null;
    current: Piece | null;
    queue: Piece[];
    b2b: boolean;
    b2bLevel: number;
    combo: number;
    score: number | null;
    suffix?: string;
}

interface ColdClearMenuModalProps {
    result: ColdClearResult | null;
    // Narrow screens only: settings shown above the result
    resultSetupOpen: boolean;
    originField: Field | null;
    rotationSystem: RotationSystem;
    guideLineColor: boolean;
    engine: AiEngineId;
    engines: AiEngineId[];
    analyzing: boolean;
    mode: ColdClearResult['kind'];
    modeError?: string;
    displayWidth: number;
    soldSlearBudget: SoldSlearBudgetId;
    // エンジンが前提にするキックテーブルと違うときに注意と設定への導線を出す（aiEngineRotationMismatch）
    rotationSystemMismatch: boolean;
    isRunning: boolean;
    pcRunning: boolean;
    coverRunning: boolean;
    progress: { current: number; total: number } | null;
    topBranchCount: number;
    holdAllowed: boolean;
    speculate: boolean;
    nextLimit: number | null;
    weightsPreset: number;
    thinkMs: number;
    currentQueueState: ColdClearQueueState | null;
    queueFormat: SolverQueueFormat;
    patternText: string;
    // 探索できない理由のうち、メニュー内のボタンで直せるもの
    setupNeeds: ColdClearSearchSetupNeeds;
    canClearComment: boolean;
    actions: ColdClearResultActions & {
        closeColdClearMenuModal: () => void;
        toggleColdClearResultSetup: () => void;
        openPcFinderModal: () => void;
        openCoverFinderModal: () => void;
        changeLockFlag: (data: { index: number; enable: boolean }) => void;
        startColdClearSearch: () => void;
        startColdClearTopThreeSearch: () => void;
        setColdClearTopBranchCount: (data: { count: number }) => void;
        setColdClearHoldAllowed: (data: { holdAllowed: boolean }) => void;
        setColdClearSpeculate: (data: { speculate: boolean }) => void;
        setColdClearNextLimit: (data: { nextLimit: number | null }) => void;
        setColdClearWeightsPreset: (data: { weightsPreset: number }) => void;
        setColdClearThinkMs: (data: { thinkMs: number }) => void;
        setAiEngine: (data: { engine: string }) => void;
        selectColdClearMode: (data: { mode: ColdClearResult['kind'] }) => void;
        setSoldSlearBudget: (data: { budget: string }) => void;
        openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => void;
        previewColdClearQueueComment: (data: PreviewQueueCommentPayload) => void;
        commitColdClearQueueComment: () => void;
        clearCommentForColdClearQueue: () => void;
        evaluatePlacedSpawnMinoScore: () => void;
        appendColdClearOneBagToComment: () => void;
        stopColdClearSearch: () => void;
        setColdClearQueueFormat: (data: { format: SolverQueueFormat }) => void;
        setColdClearPatternText: (data: { text: string }) => void;
    };
}

type MenuItem = {
    mode: ColdClearResult['kind'];
    datatest: string;
    iconName: string;
    title: string;
    description: string;
    run: () => void;
};

const PIECE_ORDER = PIECE_QUEUE_ORDER;
const PIECE_TO_CHAR = PIECE_QUEUE_TO_CHAR;
const toQueueText = pieceQueueToText;
const parseQueueText = parsePieceQueueText;
const parseHoldText = parsePieceHoldText;

let queueFocusTarget: QueueSlotTarget = 'next';
const coldClearQuizInput = createQuizInputController();
const COLD_CLEAR_QUIZ_INPUT_SELECTOR = '[datatest="input-cold-clear-quiz"]';
const COLD_CLEAR_SLOT_FLASH_SELECTORS = [
    '[datatest="pane-cold-clear-hold"]',
    '[datatest="pane-cold-clear-current"]',
    '[datatest="pane-cold-clear-next"]',
];
const COLD_CLEAR_QUIZ_FLASH_SELECTORS = ['[datatest="pane-cold-clear-quiz"]'];

export const engineDisplayName = aiEngineDisplayName;

// Largest b2b=N the queue comment parser accepts
const B2B_LEVEL_MAX = 999999;

export const ColdClearMenuModal: Component<ColdClearMenuModalProps> = (
    {
        engine,
        result,
        resultSetupOpen,
        originField,
        rotationSystem,
        guideLineColor,
        engines,
        analyzing,
        mode,
        modeError,
        displayWidth,
        soldSlearBudget,
        rotationSystemMismatch,
        isRunning,
        pcRunning,
        coverRunning,
        progress,
        topBranchCount,
        holdAllowed,
        speculate,
        nextLimit,
        weightsPreset,
        thinkMs,
        currentQueueState,
        queueFormat,
        patternText,
        setupNeeds,
        canClearComment,
        actions,
    },
) => {
    const closeMenu = () => {
        if (!isRunning) {
            actions.commitColdClearQueueComment();
            actions.closeColdClearMenuModal();
        }
    };

    const switchSolver = (tool: SolverTool) => {
        if (!isRunning && tool !== 'ai') {
            actions.commitColdClearQueueComment();
            if (tool === 'pc') {
                actions.openPcFinderModal();
            } else {
                actions.openCoverFinderModal();
            }
        }
    };

    const wide = !!result && displayWidth >= WIDE_LAYOUT_MIN_WIDTH;
    // Narrow screens stack the settings above the result in one scroll area, folded by default like PC Finder
    const narrowResult = !!result && !wide;
    const setupShown = !narrowResult || resultSetupOpen;
    const bodyStyle = style({
        flex: wide ? '0 0 330px' : narrowResult ? 'none' : '1 1 auto',
        borderRight: wide ? 'solid 1px #e0e0e0' : 'none',
        borderBottom: narrowResult ? 'solid 1px #e0e0e0' : 'none',
        minWidth: 0,
        minHeight: '0',
        overflowY: narrowResult ? 'visible' : 'auto',
        paddingBottom: px(12),
    });
    const sectionStyle = style({
        margin: '0px',
        padding: `${px(10)} ${px(16)} 0px ${px(16)}`,
    });
    const capabilities = aiEngineCapabilities(engine);
    // SRS+ (TETR.IO S2) and Sold Slear count the B2B chain; the other rules only track whether it is on
    const b2bChain = rotationSystem === 'srsPlus' || engine === 'soldSlear';
    const progressStyle = style({
        margin: '0px',
        padding: `${px(10)} ${px(16)} 0px ${px(20)}`,
        color: '#666',
        fontSize: px(12),
    });
    const sectionTitleStyle = style({
        margin: '0px',
        padding: `${px(8)} 0px`,
        fontSize: px(14),
        fontWeight: 700,
        color: '#111827',
        borderTop: '2px solid #e5e7eb',
    });
    const rowStyle = style({
        margin: `${px(8)} 0px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: px(12),
    });
    const labelStyle = style({
        margin: '0px',
        color: '#374151',
        fontSize: px(13),
        fontWeight: 700,
    });
    const settingLabel = style({ ...labelStyle, flex: '0 1 108px' });
    const branchColor = mode === 'top3' ? '#374151' : '#757575';
    const descriptionStyle = style({
        margin: `${px(2)} 0px 0px 0px`,
        color: '#6b7280',
        fontSize: px(11),
    });
    const menuItemWarningStyle = style({
        margin: `${px(2)} 0px 0px 0px`,
        color: '#e65100',
        fontSize: px(11),
        fontWeight: 600,
    });
    const numberInputStyle = style({
        width: px(84),
        margin: '0px',
        textAlign: 'center',
        height: px(32),
    });
    const nextLimitInputStyle = style({
        width: px(64),
        margin: '0px',
        textAlign: 'center',
        height: px(32),
    });
    const checkboxStyle = style({
        margin: '0px',
    });
    const menuListStyle = style({
        display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: px(6), padding: '10px 16px 0',
    });
    const summaryStyle = style({
        margin: `${px(6)} 0px`,
        color: '#4b5563',
        fontSize: px(12),
    });
    const warningStyle = style({
        margin: `${px(4)} 0px`,
        color: '#92400e',
        fontSize: px(12),
    });

    const commitTopBranchCount = (event: Event) => {
        const target = event.target as HTMLInputElement;
        const value = Number(target.value);
        // The action clamps to [MIN, MAX]; only reject non-integers here.
        if (!Number.isInteger(value)) {
            return;
        }
        actions.setColdClearTopBranchCount({ count: value });
    };

    // Reflect the typed value on every keystroke so the controlled `value`
    // never rewinds to the old state between `.type()` and the change commit
    // (the CI flake in cold_clear_spec.js:84). Skip transient empty input so
    // the field can be cleared while editing; blur normalizes it via onchange.
    const onInputTopBranchCount = (event: Event) => {
        const target = event.target as HTMLInputElement;
        if (target.value === '') {
            return;
        }
        commitTopBranchCount(event);
    };

    const applyFocusHighlight = (target: QueueSlotTarget) => {
        const panes: QueueSlotTarget[] = ['hold', 'current', 'next'];
        for (const pane of panes) {
            const paneElement = document.querySelector(
                `[datatest="pane-cold-clear-${pane}"]`,
            ) as HTMLElement | null;
            if (paneElement) {
                paneElement.style.border = target === pane ? '2px solid #1976d2' : '2px solid #e5e7eb';
                paneElement.style.background = target === pane ? '#e3f2fd' : '#fff';
                const label = paneElement.querySelector('p') as HTMLElement | null;
                if (label) {
                    label.style.color = target === pane ? '#1976d2' : '#374151';
                }
            }
        }
        const oneBagBtn = document
            .querySelector('[datatest="btn-cold-clear-append-one-bag"]') as HTMLButtonElement | null;
        if (oneBagBtn) {
            oneBagBtn.disabled = isRunning || (queueFormat !== 'quiz' && target !== 'next');
        }
    };

    const setQueueFocus = (target: QueueSlotTarget) => {
        queueFocusTarget = target;
        applyFocusHighlight(target);
    };

    const isQuizMode = queueFormat === 'quiz';
    const isPatternMode = queueFormat === 'pattern';
    const queueEditorDisabled = isRunning || currentQueueState === null;
    const coldClearQueueStateWithPageIndex = currentQueueState === null
        ? null
        : { ...currentQueueState, pageIndex: 0 };
    const canonicalQuizText = currentQueueState === null
        ? ''
        : formatQuizQueueText(
            currentQueueState.hold,
            currentQueueState.current,
            currentQueueState.queue,
            currentQueueState.suffix ?? '',
        );
    const quizDisplayValue = coldClearQuizInput.getDisplayValue(canonicalQuizText);
    const quizHasError = coldClearQuizInput.hasError();
    const copyText = isPatternMode && patternText.trim() !== '' ? patternText.trim() : canonicalQuizText;
    const canCopyQueue = !isRunning && copyText !== '';

    const setColdClearQuizErrorBorder = (hasError: boolean) => {
        const pane = document.querySelector('[datatest="pane-cold-clear-quiz"]') as HTMLElement | null;
        if (pane) {
            pane.style.border = hasError ? '2px solid #d32f2f' : '2px solid #1976d2';
            pane.style.background = hasError ? '#fef2f2' : '#e3f2fd';
        }
    };

    const focusColdClearQuizInput = (target: QueueSlotTarget = 'next', options?: { preventScroll?: boolean }) => {
        coldClearQuizInput.focusInput(COLD_CLEAR_QUIZ_INPUT_SELECTOR, target, options);
    };

    const updateQueueState = (
        updater: (current: ColdClearQueueState) => {
            hold: Piece | null;
            current: Piece | null;
            queue: Piece[];
            b2b: boolean;
            b2bLevel?: number;
            combo: number;
        },
        syncCurrentPiece = false,
        suffix?: string,
    ) => {
        if (queueEditorDisabled || currentQueueState === null) {
            return;
        }
        const next = updater(currentQueueState);
        actions.previewColdClearQueueComment({
            syncCurrentPiece,
            hold: next.hold,
            current: next.current,
            queue: next.queue,
            // Keep the chain level (b2b=N) unless the B2B checkbox or count itself changed.
            b2b: next.b2bLevel !== undefined && next.b2bLevel !== currentQueueState.b2bLevel ? next.b2bLevel
                : next.b2b === currentQueueState.b2b ? currentQueueState.b2bLevel : next.b2b,
            combo: Math.max(0, Math.floor(next.combo)),
            ...(suffix !== undefined ? { suffix } : {}),
        });
    };

    const changeQueueFormat = (format: SolverQueueFormat) => {
        coldClearQuizInput.clearAll();
        actions.setColdClearQueueFormat({ format });
        setTimeout(() => {
            if (format === 'quiz') {
                focusColdClearQuizInput(queueFocusTarget);
            } else if (format === 'slots') {
                setQueueFocus(queueFocusTarget);
            }
        }, 0);
    };

    // A pasted queue goes into the queue state; a pattern only fills the pattern box until Draw
    const pasteQueue = () => readSolverQueueFromClipboard(queueFormat, (classified) => {
        if (classified.kind === 'pattern') {
            if (!isPatternMode) {
                actions.setColdClearQueueFormat({ format: 'pattern' });
            }
            actions.setColdClearPatternText({ text: classified.text });
            showToast(i18n.SolverQueue.PatternPasted(classified.text), 2000);
            return;
        }
        if (isPatternMode) {
            actions.setColdClearQueueFormat({ format: 'quiz' });
        }
        coldClearQuizInput.clearAll();
        const payload = buildPreviewPayloadFromParsed(classified.parsed, coldClearQueueStateWithPageIndex);
        actions.previewColdClearQueueComment(payload);
        notifyAppliedQueue({ ...classified.parsed, ...payload });
        setTimeout(() => flashQueuePanes(
            queueFormat === 'slots' ? COLD_CLEAR_SLOT_FLASH_SELECTORS : COLD_CLEAR_QUIZ_FLASH_SELECTORS,
        ), 0);
    });

    // Deals one queue from the pattern into CURRENT / NEXT, like a randomizer; HOLD, B2B and Combo stay
    const drawPattern = () => {
        const elements = parsePcFinderPattern(patternText);
        if (!Array.isArray(elements) || patternText.trim() === '') {
            showToast(i18n.SolverQueue.InvalidPattern(), 2500);
            return;
        }
        const drawn = samplePatternQueue(elements);
        const current = drawn.length > 0 ? drawn[0] : null;
        updateQueueState(queueState => ({ ...queueState, current, queue: drawn.slice(1) }), true);
        const hold = currentQueueState !== null ? currentQueueState.hold : null;
        showToast(i18n.SolverQueue.Drawn(formatQuizQueueText(hold, current, drawn.slice(1))), 2000);
    };

    const patternPane = () => (
        <div key="cold-clear-pattern-pane" datatest="pane-cold-clear-pattern">
            <div style={style({
                alignItems: 'center', background: '#fff', border: '1px solid #cbd5e1', borderRadius: px(6),
                display: 'flex', gap: px(6), marginTop: px(8), padding: '0 0 0 8px',
            })}>
                <input key="input-cold-clear-pattern" datatest="input-cold-clear-pattern"
                       type="text" autocomplete="off" autocapitalize="characters" spellcheck={false}
                       aria-label={i18n.SolverQueue.Title()} title={i18n.PcFinder.QueueHelp()}
                       placeholder={i18n.SolverQueue.PatternPlaceholder()}
                       value={patternText} disabled={queueEditorDisabled}
                       oninput={(event: Event) => actions.setColdClearPatternText({
                           text: (event.target as HTMLInputElement).value,
                       })}
                       onkeydown={(event: KeyboardEvent) => {
                           if (event.key === 'Enter') {
                               event.preventDefault();
                               drawPattern();
                           }
                       }}
                       style={style({ ...queueInput, border: 'none', flex: '1 1 auto' })}/>
                <button type="button" datatest="btn-cold-clear-pattern-draw" disabled={queueEditorDisabled}
                        onclick={(event: MouseEvent) => {
                            event.preventDefault();
                            drawPattern();
                        }}
                        style={style({
                            ...queueButton, border: 'none', borderLeft: '1px solid #cbd5e1',
                            borderRadius: '0 6px 6px 0',
                            color: EDITOR_ACTIVE_COLOR, flexShrink: 0, minHeight: px(34), whiteSpace: 'nowrap',
                        })}>
                    {i18n.SolverQueue.Draw()}
                </button>
            </div>
            <div key="presets" style={queueButtons}>
                {[{ key: 'p7', token: '*p7' }, { key: 'bag', token: '*!' }].map(({ key, token }) => (
                    <button type="button" key={key} datatest={`btn-cold-clear-preset-${key}`}
                            disabled={queueEditorDisabled} style={queueButton}
                            onclick={() => actions.setColdClearPatternText({
                                text: appendPatternToken(patternText, token),
                            })}>
                        {token}
                    </button>
                ))}
            </div>
            <p key="draw-hint" style={descriptionStyle}>{i18n.SolverQueue.DrawHint()}</p>
            <p key="current-queue" datatest="txt-cold-clear-pattern-queue" style={style({
                ...descriptionStyle, color: '#334155', fontFamily: 'monospace', fontSize: px(13),
                wordBreak: 'break-all',
            })}>
                {canonicalQuizText !== '' ? canonicalQuizText : '—'}
            </p>
        </div>
    );

    const itemStyle = (selected: boolean) => style({
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        background: selected ? '#e3f2fd' : '#fff', border: `1px solid ${selected ? '#1976d2' : '#d1d5db'}`,
        color: selected ? '#1565c0' : '#455a64', borderRadius: px(5), minHeight: px(34),
        fontSize: px(12), fontWeight: selected ? 700 : 500, lineHeight: '1.2',
        padding: '4px 2px', gap: px(2), cursor: isRunning ? 'default' : 'pointer',
    });
    const itemIconStyle = style({ fontSize: px(20), lineHeight: '1' });
    const noticeChipStyle = style({
        display: 'inline-block',
        margin: `${px(8)} 0px`,
        padding: `${px(2)} ${px(10)}`,
        borderRadius: px(10),
        fontSize: px(12),
        fontWeight: 700,
        color: '#92400e',
        backgroundColor: '#fef3c7',
    });
    const rotationSettingsButtonStyle = style({
        height: px(30),
        margin: `0px 0px ${px(8)}`,
        padding: `0px ${px(12)}`,
        border: '1px solid #cbd5e1',
        borderRadius: '6px',
        background: '#fff',
        color: '#1976d2',
        fontSize: px(13),
        fontWeight: 700,
        cursor: 'pointer',
    });
    const setupRowStyle = style({
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(8),
        gridColumn: '1 / -1',
    });
    const setupButtonStyle = style({
        flex: '1 1 0',
        minWidth: px(120),
        height: px(34),
        border: '1px solid #cbd5e1',
        borderRadius: '6px',
        background: '#fff',
        color: '#1976d2',
        fontSize: px(13),
        fontWeight: 700,
        cursor: 'pointer',
    });
    // INPUTのキューモーダルへは切り替えず、このメニュー内の Queue State で編集させる
    const setupQueue = () => {
        const section = document.querySelector('[datatest="section-cold-clear-queue-state"]');
        // Keep the tab strip in place. scrollIntoView also scrolls the modal and the document.
        const body = section?.parentElement;
        if (section && body) {
            body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
        }
        if (isQuizMode) {
            focusColdClearQuizInput('next', { preventScroll: true });
            return;
        }
        const input = document.querySelector('[datatest="input-cold-clear-queue"]') as HTMLInputElement | null;
        if (input && !input.disabled) {
            setQueueFocus('next');
            input.focus({ preventScroll: true });
        }
    };
    const setupLock = () => {
        actions.changeLockFlag({ index: setupNeeds.pageIndex, enable: true });
    };
    const showSetupRow = !isRunning && (setupNeeds.queue || setupNeeds.lock);
    const effectiveTopBranchCount = Math.min(topBranchCount, capabilities.maxTopBranches);

    const items: MenuItem[] = [
        {
            mode: 'single', datatest: 'btn-cold-clear-sequence-search', iconName: 'timeline',
            title: i18n.ColdClear.SequenceSearchLabel(),
            description: i18n.ColdClear.SequenceSearchDescription(),
            run: actions.startColdClearSearch,
        },
        {
            mode: 'top3', datatest: 'btn-cold-clear-top-branches-search', iconName: 'account_tree',
            title: i18n.ColdClear.TopBranchesSearchLabel(),
            description: i18n.ColdClear.TopBranchesSearchDescription(effectiveTopBranchCount),
            run: actions.startColdClearTopThreeSearch,
        },
        {
            mode: 'placed', datatest: 'btn-cold-clear-evaluate-placed-spawn-score', iconName: 'grade',
            title: i18n.ColdClear.EvaluatePlacedSpawnScoreLabel(),
            description: i18n.ColdClear.EvaluatePlacedSpawnScoreDescription(),
            run: actions.evaluatePlacedSpawnMinoScore,
        },
    ];
    const active = items.find(item => item.mode === mode)!;
    const originThumbSrc = originField === null ? '' : generateThumbnail(
        getPcFinderOriginThumbnailPages(
            originField,
            `ai:${setupNeeds.pageIndex}:${guideLineColor ? 1 : 0}:${originField.toPlayFieldPieces().join(',')}`,
        ),
        0, guideLineColor, true,
    );
    const warning = modeError || (mode === 'single' && engine === 'coldClear'
        && thinkMs >= 5000 && speculate && nextLimit === null
        ? i18n.ColdClear.SequenceSearchCrashWarning() : undefined);

    return (
        <SolverModal active="ai" aiRunning={isRunning} onClose={closeMenu}>
                <SolverContent active="ai" onSelect={switchSolver}
                               running={{ ai: isRunning, pc: pcRunning, cover: coverRunning }}>
                    <div key="ai-layout" data-ai-scroll={narrowResult ? '1' : undefined}
                         style={style(narrowResult
                             ? { display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1, overflowY: 'auto' }
                             : { display: 'flex', minHeight: 0, flex: 1 })}>
                    {narrowResult && result ? (
                        <div key="ai-setup-bar" datatest="ai-setup-bar" style={style({
                            alignItems: 'center', background: '#f5f5f5', border: 'solid 1px #e0e0e0',
                            borderRadius: px(4), display: 'flex', flexShrink: 0, gap: px(8),
                            justifyContent: 'space-between', margin: '10px 16px 0', padding: '4px 8px',
                        })}>
                            <span key="summary" style={style({
                                color: '#444', fontSize: px(12), overflow: 'hidden', textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            })}>
                                {`${active.title} · ${engineDisplayName(engine)} · ${
                                    i18n.PcFinder.Origin.Page(result.pageIndex + 1)}`}
                            </span>
                            <a href="#" key="toggle" datatest="btn-ai-toggle-setup"
                               aria-expanded={resultSetupOpen ? 'true' : 'false'}
                               style={style({
                                   color: EDITOR_ACTIVE_COLOR, flexShrink: 0, fontSize: px(12), fontWeight: '500',
                                   whiteSpace: 'nowrap',
                               })}
                               onclick={(event: MouseEvent) => {
                                   event.preventDefault();
                                   actions.toggleColdClearResultSetup();
                               }}>
                                {resultSetupOpen ? i18n.PcFinder.HideConditions() : i18n.PcFinder.EditConditions()}
                            </a>
                        </div>
                    ) : undefined}
                    {setupShown ? (
                <div key="cold-clear-menu-body" style={bodyStyle} ondestroy={() => coldClearQuizInput.clearAll()}>
                    {originField !== null ? (
                        <div key="ai-origin" datatest="ai-origin" style={style({
                            alignItems: 'center', display: 'flex', fontSize: px(13), gap: px(10),
                            margin: '10px 16px 0',
                        })}>
                            <img key="ai-origin-thumb" alt="" src={originThumbSrc} style={style({
                                border: 'solid 1px #ccc', borderRadius: px(2), flexShrink: 0, width: px(42),
                            })}/>
                            <span key="ai-origin-text" style={style({ fontWeight: '500' })}>
                                {i18n.PcFinder.Origin.Page(setupNeeds.pageIndex + 1)}
                                {' · '}
                                {rotationSystemLabel(rotationSystem)}
                            </span>
                        </div>
                    ) : undefined}
                    <label key="engine" style={style({ ...rowStyle, margin: '10px 16px 0' })}>
                        <span style={settingLabel}>{i18n.ColdClear.EngineLabel()}</span>
                        <select className="browser-default" datatest="select-ai-engine" style={selectStyle}
                                value={engine} disabled={isRunning || analyzing || engines.length < 2}
                                onchange={(event: Event) => actions.setAiEngine({
                                    engine: (event.target as HTMLSelectElement).value,
                                })}>
                            {engines.map(id => <option key={id} value={id} selected={engine === id}>
                                {engineDisplayName(id)}
                            </option>)}
                        </select>
                    </label>
                    {isRunning && progress
                        ? <p key="cold-clear-progress" style={progressStyle}>
                            {i18n.ColdClear.Progress(progress.current, progress.total)}
                        </p>
                        : undefined}

                    <div key="cold-clear-menu-list" style={menuListStyle}>
                        {showSetupRow
                            ? <div key="cold-clear-setup-row" style={setupRowStyle}>
                                {setupNeeds.queue
                                    ? <button
                                        key="btn-cold-clear-setup-queue"
                                        datatest="btn-cold-clear-setup-queue"
                                        style={setupButtonStyle}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            setupQueue();
                                        }}
                                    >
                                        {i18n.ColdClear.SetupQueueButton()}
                                    </button>
                                    : undefined}
                                {setupNeeds.lock
                                    ? <button
                                        key="btn-cold-clear-setup-lock"
                                        datatest="btn-cold-clear-setup-lock"
                                        style={setupButtonStyle}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            setupLock();
                                        }}
                                    >
                                        {i18n.ColdClear.SetupLockButton()}
                                    </button>
                                    : undefined}
                            </div>
                            : undefined}
                        {items.map(item => (
                            <button key={item.mode} type="button" datatest={item.datatest} disabled={isRunning}
                                    style={itemStyle(mode === item.mode)} aria-pressed={mode === item.mode ? 'true' : 'false'}
                                    onclick={() => actions.selectColdClearMode({ mode: item.mode })}>
                                <i key="icon" className="material-icons notranslate" aria-hidden="true"
                                   style={itemIconStyle}>{item.iconName}</i>
                                <span key="title">{item.title}</span>
                            </button>
                        ))}
                        <p key="mode-description" datatest="txt-cold-clear-mode-description"
                           style={style({ ...descriptionStyle, gridColumn: '1 / -1' })}>
                            {active.description}
                        </p>
                        {warning ? <p role="status" style={style({ ...menuItemWarningStyle, gridColumn: '1 / -1' })}>
                            {warning}
                        </p> : undefined}
                    </div>

                    <div key="cold-clear-queue-state" datatest="section-cold-clear-queue-state"
                         style={style({ ...queuePanel, margin: '10px 16px 0' })}>
                        {!currentQueueState ? <p style={queueTitle}>{i18n.ColdClear.QueueStateSectionTitle()}</p>
                            : undefined}
                        {!currentQueueState
                            ? (canClearComment
                                ? <div>
                                    <p style={descriptionStyle}>{i18n.ColdClear.QueueStateUnavailable()}</p>
                                    <button
                                        key="btn-cold-clear-clear-comment"
                                        datatest="btn-cold-clear-clear-comment"
                                        disabled={isRunning}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            actions.clearCommentForColdClearQueue();
                                        }}
                                        style={style({
                                            width: '100%',
                                            marginTop: px(8),
                                            padding: `${px(8)} ${px(12)}`,
                                            border: '1px solid #e5e7eb',
                                            borderRadius: '6px',
                                            background: '#fff',
                                            cursor: isRunning ? 'default' : 'pointer',
                                            fontSize: px(13),
                                            color: '#1976d2',
                                        })}
                                    >
                                        {i18n.ColdClear.QueueStateClearAndEdit()}
                                    </button>
                                    <button
                                        key="btn-cold-clear-queue-paste-overwrite"
                                        datatest="btn-cold-clear-queue-paste-overwrite"
                                        disabled={isRunning}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            pasteQueueFromClipboardIntoModal({
                                                currentQueueState: null,
                                                previewQueue: actions.previewColdClearQueueComment,
                                                requirePiece: true,
                                            });
                                        }}
                                        style={style({
                                            width: '100%',
                                            marginTop: px(6),
                                            padding: `${px(8)} ${px(12)}`,
                                            border: '1px solid #1976d2',
                                            borderRadius: '6px',
                                            background: '#e3f2fd',
                                            cursor: isRunning ? 'default' : 'pointer',
                                            fontSize: px(13),
                                            fontWeight: 700,
                                            color: '#1976d2',
                                        })}
                                    >
                                        {i18n.PieceQueue.PasteOverwriteLabel()}
                                    </button>
                                </div>
                                : <p style={descriptionStyle}>{i18n.ColdClear.QueueStateUnavailable()}</p>
                            )
                            : [
                                currentQueueState.score !== null
                                    ? <p key="cold-clear-score-summary" style={summaryStyle}>
                                        {i18n.ColdClear.QueueStateScore(currentQueueState.score.toFixed(2))}
                                    </p>
                                    : undefined as any,
                                <div key="cold-clear-queue-toolbar" style={queueHeader}>
                                    <p style={queueTitle}>{i18n.ColdClear.QueueStateSectionTitle()}</p>
                                    <QueueFormatSelect datatest="select-cold-clear-queue-format" value={queueFormat}
                                                       disabled={isRunning} onChange={changeQueueFormat}/>
                                    <QueueClipboardButtons prefix="btn-cold-clear-queue" pasteDisabled={isRunning}
                                                           copyDisabled={!canCopyQueue} onPaste={pasteQueue}
                                                           onCopy={() => copySolverQueueText(copyText)}/>
                                </div>,
                                isPatternMode ? patternPane() : isQuizMode
                                    ? <div
                                        key="cold-clear-quiz-pane"
                                        datatest="pane-cold-clear-quiz"
                                        style={style({
                                            marginTop: px(8),
                                            padding: px(8),
                                            borderRadius: '6px',
                                            border: quizHasError ? '2px solid #d32f2f' : '2px solid #1976d2',
                                            background: quizHasError ? '#fef2f2' : '#e3f2fd',
                                        })}
                                    >
                                        <p style={style({
                                            margin: '0px',
                                            fontSize: px(11),
                                            fontWeight: 700,
                                            color: quizHasError ? '#d32f2f' : '#1976d2',
                                            marginBottom: px(4),
                                        })}>{i18n.PieceQueue.QuizModeLabel()}</p>
                                        <input
                                            key="input-cold-clear-quiz"
                                            datatest="input-cold-clear-quiz"
                                            autocomplete="off" autocapitalize="characters" spellcheck={false}
                                            type="text"
                                            placeholder={i18n.PieceQueue.QuizPlaceholder()}
                                            value={quizDisplayValue}
                                            disabled={queueEditorDisabled}
                                            onfocus={coldClearQuizInput.resetCursor}
                                            onblur={coldClearQuizInput.onBlur}
                                            onpointerdown={coldClearQuizInput.resetCursor}
                                            onmouseup={coldClearQuizInput.resetCursor}
                                            onkeyup={coldClearQuizInput.resetCursor}
                                            onselect={coldClearQuizInput.resetCursor}
                                            onupdate={coldClearQuizInput.syncPendingCursor}
                                            oninput={(event: Event) => {
                                                coldClearQuizInput.handleInput({
                                                    event,
                                                    canonicalQuizText,
                                                    currentQueueState: coldClearQueueStateWithPageIndex,
                                                    previewQueue: actions.previewColdClearQueueComment,
                                                    setErrorBorder: setColdClearQuizErrorBorder,
                                                });
                                            }}
                                            onpaste={(event: ClipboardEvent) => {
                                                coldClearQuizInput.handlePaste({
                                                    event,
                                                    currentQueueState: coldClearQueueStateWithPageIndex,
                                                    previewQueue: actions.previewColdClearQueueComment,
                                                    setErrorBorder: setColdClearQuizErrorBorder,
                                                    flashSelectors: COLD_CLEAR_QUIZ_FLASH_SELECTORS,
                                                });
                                            }}
                                            onkeydown={(event: KeyboardEvent) => {
                                                coldClearQuizInput.handleKeyDown({
                                                    event,
                                                    currentQueueState: coldClearQueueStateWithPageIndex,
                                                    previewQueue: actions.previewColdClearQueueComment,
                                                    setErrorBorder: setColdClearQuizErrorBorder,
                                                    flashSelectors: COLD_CLEAR_QUIZ_FLASH_SELECTORS,
                                                });
                                            }}
                                            onchange={(event: Event) => {
                                                coldClearQuizInput.handleChange({
                                                    event,
                                                    currentQueueState: coldClearQueueStateWithPageIndex,
                                                    previewQueue: actions.previewColdClearQueueComment,
                                                    setErrorBorder: setColdClearQuizErrorBorder,
                                                });
                                            }}
                                            style={queueInput}
                                        />
                                    </div>
                                    : <div key="cold-clear-hold-next-row" style={style({
                                        display: 'flex',
                                        gap: px(8),
                                        marginTop: px(8),
                                    })}>
                                        <div
                                            key="cold-clear-hold-pane"
                                            datatest="pane-cold-clear-hold"
                                            onclick={() => {
                                                setQueueFocus('hold');
                                            }}
                                            style={style({
                                                flex: '1',
                                                minWidth: '0',
                                                padding: '5px 4px',
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'hold'
                                                    ? '2px solid #1976d2'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'hold'
                                                    ? '#e3f2fd'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'hold' ? '#1976d2' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueueHoldLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue-hold"
                                                autocomplete="off" autocapitalize="characters" spellcheck={false}
                                                type="text"
                                                maxLength={1}
                                                value={
                                                    currentQueueState.hold === null
                                                        ? ''
                                                        : PIECE_TO_CHAR[currentQueueState.hold]
                                                }
                                                disabled={queueEditorDisabled}
                                                onfocus={() => {
                                                    setQueueFocus('hold');
                                                }}
                                                onpaste={(event: ClipboardEvent) => {
                                                    handleSlotPaste({
                                                        event,
                                                        target: 'hold',
                                                        currentQueueState: coldClearQueueStateWithPageIndex,
                                                        previewQueue: actions.previewColdClearQueueComment,
                                                        flashSelectors: COLD_CLEAR_SLOT_FLASH_SELECTORS,
                                                    });
                                                }}
                                                onchange={(event: Event) => {
                                                    const target = event.target as HTMLInputElement;
                                                    const parsed = parseHoldText(target.value);
                                                    if (parsed === undefined) {
                                                        showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                        return;
                                                    }
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        hold: parsed,
                                                    }));
                                                }}
                                                style={style({ ...queueInput, textAlign: 'center' })}
                                            />
                                        </div>
                                        <div
                                            key="cold-clear-current-pane"
                                            datatest="pane-cold-clear-current"
                                            onclick={() => {
                                                setQueueFocus('current');
                                            }}
                                            style={style({
                                                flex: '1',
                                                minWidth: '0',
                                                padding: '5px 4px',
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'current'
                                                    ? '2px solid #1976d2'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'current'
                                                    ? '#e3f2fd'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'current' ? '#1976d2' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueueCurrentLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue-current"
                                                autocomplete="off" autocapitalize="characters" spellcheck={false}
                                                type="text"
                                                maxLength={1}
                                                value={
                                                    currentQueueState.current === null
                                                        ? ''
                                                        : PIECE_TO_CHAR[currentQueueState.current]
                                                }
                                                disabled={queueEditorDisabled}
                                                onfocus={() => {
                                                    setQueueFocus('current');
                                                }}
                                                onpaste={(event: ClipboardEvent) => {
                                                    handleSlotPaste({
                                                        event,
                                                        target: 'current',
                                                        currentQueueState: coldClearQueueStateWithPageIndex,
                                                        previewQueue: actions.previewColdClearQueueComment,
                                                        flashSelectors: COLD_CLEAR_SLOT_FLASH_SELECTORS,
                                                    });
                                                }}
                                                onchange={(event: Event) => {
                                                    const target = event.target as HTMLInputElement;
                                                    const parsed = parseHoldText(target.value);
                                                    if (parsed === undefined) {
                                                        showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                        return;
                                                    }
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        current: parsed,
                                                    }), true);
                                                }}
                                                style={style({ ...queueInput, textAlign: 'center' })}
                                            />
                                        </div>
                                        <div
                                            key="cold-clear-next-pane"
                                            datatest="pane-cold-clear-next"
                                            onclick={() => {
                                                setQueueFocus('next');
                                            }}
                                            style={style({
                                                flex: '2',
                                                minWidth: '0',
                                                padding: '5px 4px',
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'next'
                                                    ? '2px solid #1976d2'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'next'
                                                    ? '#e3f2fd'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'next' ? '#1976d2' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueuePiecesLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue"
                                                autocomplete="off" autocapitalize="characters" spellcheck={false}
                                                type="text"
                                                value={toQueueText(currentQueueState.queue)}
                                                disabled={queueEditorDisabled}
                                                onfocus={() => {
                                                    setQueueFocus('next');
                                                }}
                                                onpaste={(event: ClipboardEvent) => {
                                                    handleSlotPaste({
                                                        event,
                                                        target: 'next',
                                                        currentQueueState: coldClearQueueStateWithPageIndex,
                                                        previewQueue: actions.previewColdClearQueueComment,
                                                        flashSelectors: COLD_CLEAR_SLOT_FLASH_SELECTORS,
                                                    });
                                                }}
                                                onchange={(event: Event) => {
                                                    const target = event.target as HTMLInputElement;
                                                    const structured = parseStructuredQueueInput(target.value);
                                                    if (structured !== null) {
                                                        const payload = buildPreviewPayloadFromParsed(
                                                            structured,
                                                            coldClearQueueStateWithPageIndex,
                                                        );
                                                        actions.previewColdClearQueueComment(payload);
                                                        flashQueuePanes(COLD_CLEAR_SLOT_FLASH_SELECTORS);
                                                        notifyAppliedQueue({ ...structured, ...payload });
                                                        return;
                                                    }
                                                    const parsed = parseQueueText(target.value);
                                                    if (parsed === null) {
                                                        showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                        return;
                                                    }
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        queue: parsed,
                                                    }));
                                                }}
                                                style={queueInput}
                                            />
                                        </div>
                                    </div>,
                                isPatternMode ? undefined as any
                                    : <div key="cold-clear-queue-buttons-row" style={queueButtons}>
                                    <div key="pieces" style={style({
                                        display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                                        flex: '1 1 224px', gap: px(4),
                                    })}>
                                        {PIECE_ORDER.map(piece => (
                                            <button
                                                key={`cold-clear-add-piece-${PIECE_TO_CHAR[piece]}`}
                                                datatest={`btn-cold-clear-queue-add-${PIECE_TO_CHAR[piece]}`}
                                                disabled={queueEditorDisabled}
                                                onmousedown={(event: MouseEvent) => {
                                                    if (isQuizMode && !queueEditorDisabled) {
                                                        event.preventDefault();
                                                    }
                                                }}
                                                onclick={(event: MouseEvent) => {
                                                    event.preventDefault();
                                                    if (queueEditorDisabled) {
                                                        return;
                                                    }
                                                    if (isQuizMode) {
                                                        coldClearQuizInput.insertPiece({
                                                            piece,
                                                            canonicalQuizText,
                                                            inputSelector: COLD_CLEAR_QUIZ_INPUT_SELECTOR,
                                                            currentQueueState: coldClearQueueStateWithPageIndex,
                                                            fallbackDisplayValue: quizDisplayValue,
                                                            previewQueue: actions.previewColdClearQueueComment,
                                                            setErrorBorder: setColdClearQuizErrorBorder,
                                                        });
                                                        return;
                                                    }
                                                    coldClearQuizInput.clearAll();
                                                    if (queueFocusTarget === 'hold') {
                                                        updateQueueState(queueState => ({
                                                            ...queueState,
                                                            hold: piece,
                                                        }));
                                                    } else if (queueFocusTarget === 'current') {
                                                        updateQueueState(queueState => ({
                                                            ...queueState,
                                                            current: piece,
                                                        }), true);
                                                    } else {
                                                        updateQueueState(queueState => ({
                                                            ...queueState,
                                                            queue: queueState.queue.concat(piece),
                                                        }));
                                                    }
                                                }}
                                                style={style({ ...queueButton, minWidth: 0, padding: 0 })}
                                            >
                                                {PIECE_TO_CHAR[piece]}
                                            </button>
                                        ))}
                                    </div>
                                    <div key="edit" style={style({ display: 'flex', gap: px(5) })}>
                                        <button
                                            key="cold-clear-clear-target"
                                            datatest="btn-cold-clear-queue-clear"
                                            disabled={queueEditorDisabled}
                                            onmousedown={(event: MouseEvent) => {
                                                if (isQuizMode && !queueEditorDisabled) {
                                                    event.preventDefault();
                                                }
                                            }}
                                            onclick={(event: MouseEvent) => {
                                                event.preventDefault();
                                                coldClearQuizInput.clearAll();
                                                if (isQuizMode) {
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        hold: null,
                                                        current: null,
                                                        queue: [],
                                                    }), true, '');
                                                    return;
                                                }
                                                if (queueFocusTarget === 'hold') {
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        hold: null,
                                                    }));
                                                } else if (queueFocusTarget === 'current') {
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        current: null,
                                                    }), true);
                                                } else {
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        queue: [],
                                                    }));
                                                }
                                            }}
                                            style={queueButton}
                                        >
                                            {i18n.ColdClear.QueueClearLabel()}
                                        </button>
                                        <button
                                            key="cold-clear-append-one-bag"
                                            datatest="btn-cold-clear-append-one-bag"
                                            disabled={isRunning || (!isQuizMode && queueFocusTarget !== 'next')}
                                            onclick={(event: MouseEvent) => {
                                                event.preventDefault();
                                                coldClearQuizInput.clearAll();
                                                actions.appendColdClearOneBagToComment();
                                            }}
                                            style={queueButton}
                                        >
                                            {i18n.ColdClear.OneBagAddShortLabel()}
                                        </button>
                                    </div>
                                </div>,
                                <div key="cold-clear-b2b-combo-row" style={rowStyle}>
                                    {b2bChain ? [
                                        <p key="b2b-label" style={labelStyle}>{i18n.ColdClear.QueueB2BLabel()}</p>,
                                        <input
                                            key="b2b-level"
                                            datatest="input-cold-clear-queue-b2b"
                                            type="number"
                                            value={currentQueueState.b2bLevel}
                                            min={0}
                                            max={B2B_LEVEL_MAX}
                                            step={1}
                                            disabled={queueEditorDisabled}
                                            onchange={(event: Event) => {
                                                const target = event.target as HTMLInputElement;
                                                const level = Number(target.value);
                                                if (Number.isNaN(level)) {
                                                    target.value = String(currentQueueState.b2bLevel);
                                                    return;
                                                }
                                                const b2bLevel = Math.min(
                                                    B2B_LEVEL_MAX, Math.max(0, Math.floor(level)),
                                                );
                                                updateQueueState(queueState => ({
                                                    ...queueState,
                                                    b2bLevel,
                                                    b2b: b2bLevel > 0,
                                                }));
                                            }}
                                            style={numberInputStyle}
                                        />,
                                    ] : <label key="b2b" style={style({
                                        alignItems: 'center', display: 'flex', gap: px(12),
                                        cursor: queueEditorDisabled ? 'default' : 'pointer',
                                    })}>
                                        <span style={labelStyle}>{i18n.ColdClear.QueueB2BLabel()}</span>
                                        <input
                                            datatest="toggle-cold-clear-queue-b2b"
                                            type="checkbox"
                                            checked={currentQueueState.b2b}
                                            disabled={queueEditorDisabled}
                                            onchange={(event: Event) => {
                                                const target = event.target as HTMLInputElement;
                                                updateQueueState(queueState => ({
                                                    ...queueState,
                                                    b2b: target.checked,
                                                }));
                                            }}
                                        />
                                        <span />
                                    </label>}
                                    <div key="b2b-combo-gap" style={style({ width: px(16) })} />
                                    <p key="combo-label" style={labelStyle}>{i18n.ColdClear.QueueComboLabel()}</p>
                                    <input
                                        key="combo"
                                        datatest="input-cold-clear-queue-combo"
                                        type="number"
                                        value={currentQueueState.combo}
                                        min={0}
                                        step={1}
                                        disabled={queueEditorDisabled}
                                        onchange={(event: Event) => {
                                            const target = event.target as HTMLInputElement;
                                            const combo = Number(target.value);
                                            if (Number.isNaN(combo)) {
                                                return;
                                            }
                                            updateQueueState(queueState => ({
                                                ...queueState,
                                                combo: Math.max(0, Math.floor(combo)),
                                            }));
                                        }}
                                        style={numberInputStyle}
                                    />
                                </div>,
                            ]}
                    </div>

                    <div key="cold-clear-settings" style={sectionStyle}>
                        <p style={sectionTitleStyle}>{i18n.ColdClear.SettingsSectionTitle()}</p>

                        {engine === 'soldSlear'
                            ? <div key="txt-ai-engine-notice" datatest="txt-ai-engine-notice">
                                <span style={noticeChipStyle}>{i18n.ColdClear.SoldSlearNotice()}</span>
                            </div>
                            : undefined}

                        {rotationSystemMismatch
                            ? <div key="txt-ai-rotation-warning" datatest="txt-ai-rotation-warning"
                                   data-engine={engine}>
                                <p style={warningStyle}>
                                    {engine === 'soldSlear'
                                        ? i18n.ColdClear.SoldSlearRotationWarning()
                                        : i18n.ColdClear.ColdClearRotationWarning()}
                                </p>
                                <button
                                    type="button"
                                    key="btn-ai-open-rotation-settings"
                                    datatest="btn-ai-open-rotation-settings"
                                    style={rotationSettingsButtonStyle}
                                    // 探索中はメニューを閉じられない（closeColdClearMenuModal が拒否する）ので、
                                    // 設定だけが重なって開き、探索中に回転法則を変えられてしまう
                                    disabled={isRunning}
                                    onclick={() => {
                                        if (isRunning) {
                                            return;
                                        }
                                        // Menu モーダルの設定ボタンと同じく、閉じてから開く（M.Modal を重ねない）。
                                        // 編集中のキューは通常の Close と同じく確定する
                                        closeMenu();
                                        actions.openUserSettingsModal({ initialTab: 'input' });
                                    }}
                                >
                                    {i18n.ColdClear.OpenRotationSettings()}
                                </button>
                            </div>
                            : undefined}

                        {capabilities.holdToggle ? <label key="cold-clear-hold-allowed-row"
                            style={style({ ...rowStyle, cursor: isRunning ? 'default' : 'pointer' })}>
                            <span style={settingLabel}>{i18n.ColdClear.HoldAllowedLabel()}</span>
                            <input
                                datatest="toggle-cold-clear-hold-allowed"
                                type="checkbox"
                                checked={holdAllowed}
                                disabled={isRunning}
                                style={checkboxStyle}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLInputElement;
                                    actions.setColdClearHoldAllowed({ holdAllowed: target.checked });
                                }}
                            />
                            <span />
                        </label> : undefined}

                        <div
                            key="cold-clear-next-limit-row"
                            style={style({
                                margin: `${px(8)} 0px`,
                                display: 'flex',
                                alignItems: 'center',
                                gap: px(8),
                            })}
                        >
                            <label>
                                <input
                                    datatest="toggle-cold-clear-next-limit-enabled"
                                    type="checkbox"
                                    checked={nextLimit !== null}
                                    disabled={isRunning}
                                    onchange={(event: Event) => {
                                        const target = event.target as HTMLInputElement;
                                        actions.setColdClearNextLimit({
                                            nextLimit: target.checked ? COLD_CLEAR_NEXT_LIMIT_DEFAULT : null,
                                        });
                                    }}
                                />
                                <span style={labelStyle}>{i18n.ColdClear.NextLimitPrefix()}</span>
                            </label>
                            <input
                                datatest="input-cold-clear-next-limit"
                                type="number"
                                value={nextLimit === null ? '' : Math.max(capabilities.minNext, nextLimit)}
                                min={Math.max(COLD_CLEAR_NEXT_LIMIT_MIN, capabilities.minNext)}
                                max={COLD_CLEAR_NEXT_LIMIT_MAX}
                                step={1}
                                disabled={isRunning || nextLimit === null}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLInputElement;
                                    const value = Number(target.value);
                                    if (Number.isNaN(value)) {
                                        return;
                                    }
                                    const normalized = Math.max(
                                        COLD_CLEAR_NEXT_LIMIT_MIN,
                                        capabilities.minNext,
                                        Math.min(COLD_CLEAR_NEXT_LIMIT_MAX, Math.floor(value)),
                                    );
                                    actions.setColdClearNextLimit({ nextLimit: normalized });
                                }}
                                style={nextLimitInputStyle}
                            />
                            <p style={labelStyle}>{i18n.ColdClear.NextLimitSuffix()}</p>
                        </div>

                        {engine === 'soldSlear' ? <div key="sold-slear-budget-row" style={rowStyle}>
                            <p style={settingLabel}>{i18n.ColdClear.SoldSlearBudgetLabel()}</p>
                            <select
                                key="select-sold-slear-budget"
                                datatest="select-sold-slear-budget"
                                value={soldSlearBudget}
                                disabled={isRunning}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLSelectElement;
                                    actions.setSoldSlearBudget({ budget: target.value });
                                }}
                                className="browser-default" style={style({ ...selectStyle, maxWidth: '65%' })}
                            >
                                {SOLD_SLEAR_BUDGET_IDS.map((id) => {
                                    const millis = budgetMillisOf(id);
                                    return <option key={`sold-slear-budget-${id}`} value={id}>
                                        {millis === null
                                            ? i18n.ColdClear.SoldSlearBudgetStandardDetail()
                                            : i18n.ColdClear.SoldSlearBudgetTime(millis)}
                                    </option>;
                                })}
                            </select>
                        </div> : undefined}

                        {engine !== 'soldSlear' ? <div key="cold-clear-think-time-row" style={rowStyle}>
                            <p style={settingLabel}>{i18n.ColdClear.ThinkTimeLabel()}</p>
                            <select
                                key="select-cold-clear-think-time"
                                datatest="select-cold-clear-think-time"
                                value={String(thinkMs)}
                                disabled={isRunning}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLSelectElement;
                                    actions.setColdClearThinkMs({
                                        thinkMs: Number(target.value),
                                    });
                                }}
                                className="browser-default" style={style({ ...selectStyle, width: px(120) })}
                            >
                                {COLD_CLEAR_THINK_MS_PRESETS.map(ms =>
                                    <option key={`think-${ms}`} value={String(ms)}>
                                        {ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`}
                                    </option>,
                                )}
                            </select>
                        </div> : undefined}

                        {capabilities.weightsPreset ? <div key="cold-clear-weights-preset-row" style={rowStyle}>
                            <p style={settingLabel}>{i18n.ColdClear.WeightsPresetLabel()}</p>
                            <select
                                key="select-cold-clear-weights-preset"
                                datatest="select-cold-clear-weights-preset"
                                value={String(weightsPreset)}
                                disabled={isRunning}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLSelectElement;
                                    actions.setColdClearWeightsPreset({
                                        weightsPreset: Number(target.value),
                                    });
                                }}
                                className="browser-default" style={style({ ...selectStyle, width: px(120) })}
                            >
                                <option value="0">{i18n.ColdClear.WeightsPresetDefault()}</option>
                                <option value="1">{i18n.ColdClear.WeightsPresetFast()}</option>
                            </select>
                        </div> : undefined}

                        {capabilities.speculateToggle ? <label key="cold-clear-speculate-row"
                            style={style({ ...rowStyle, cursor: isRunning ? 'default' : 'pointer' })}>
                            <span style={settingLabel}>{i18n.ColdClear.SpeculateLabel()}</span>
                            <input
                                datatest="toggle-cold-clear-speculate"
                                type="checkbox"
                                checked={speculate}
                                disabled={isRunning}
                                style={checkboxStyle}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLInputElement;
                                    actions.setColdClearSpeculate({ speculate: target.checked });
                                }}
                            />
                            <span />
                        </label> : undefined}

                        {capabilities.speculateToggle && speculate && nextLimit !== null
                            ? <p style={warningStyle}>{i18n.ColdClear.SpeculateNextLimitHint()}</p>
                            : undefined}

                        <div key="cold-clear-top-branch-count-row" style={rowStyle}>
                            <p style={style({ ...settingLabel, color: branchColor })}>
                                {i18n.ColdClear.TopBranchCountLabel()}
                            </p>
                            <input
                                key="input-cold-clear-top-branch-count"
                                datatest="input-cold-clear-top-branch-count"
                                type="number"
                                value={effectiveTopBranchCount}
                                min={COLD_CLEAR_TOP_BRANCH_COUNT_MIN}
                                max={Math.min(COLD_CLEAR_TOP_BRANCH_COUNT_MAX, capabilities.maxTopBranches)}
                                step={1}
                                disabled={isRunning}
                                oninput={onInputTopBranchCount}
                                onchange={commitTopBranchCount}
                                style={style({ ...numberInputStyle, color: branchColor })}
                            />
                        </div>
                    </div>
                </div>) : undefined}
                    {result ? <ColdClearViewer result={result} engineName={engineDisplayName(engine)}
                                               embedded={narrowResult}
                                               guideLineColor={guideLineColor} actions={actions}/> : undefined}
                    </div>
                </SolverContent>

                <SolverFooter>
                    <a
                        href="#"
                        key="btn-cold-clear-menu-close"
                        datatest="btn-cold-clear-menu-close"
                        className={`waves-effect waves-teal btn-flat${isRunning ? ' disabled' : ''}`}
                        aria-disabled={isRunning ? 'true' : 'false'}
                        style={style({ margin: '0', padding: '0 10px' })}
                        onclick={(event: MouseEvent) => {
                            event.preventDefault();
                            closeMenu();
                        }}
                    >
                        {i18n.ColdClear.CloseButton()}
                    </a>
                    <div key="footer-actions" style={style({ alignItems: 'center', display: 'flex', gap: px(6) })}>
                        {isRunning ? <button type="button" className="btn red"
                                             datatest="btn-cold-clear-stop-action"
                                             onclick={() => actions.stopColdClearSearch()}>
                            {i18n.ColdClear.StopSearchLabel()}
                        </button> : result ? (
                            <ColdClearResultButtons result={result} actions={actions} showClose={wide}
                                                    canRerun={!modeError} rerun={active.run}/>
                        ) : (
                            <button type="button" className="waves-effect waves-light btn"
                                    datatest="btn-ai-run"
                                    disabled={!!modeError} style={style({ margin: 0, padding: '0 14px' })}
                                    onclick={() => active.run()}>
                                {i18n.PcFinder.Run()}
                            </button>
                        )}
                    </div>
                </SolverFooter>
        </SolverModal>
    );
};
