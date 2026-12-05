import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { QueueInputMode, resources, UserSettingsTab } from '../../states';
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
    parseFlexibleQueueInput,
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
    copyQuizQueueToClipboard,
    createQuizInputDraftController,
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

declare const M: any;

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
    engine: AiEngineId;
    // 選べるエンジンが 2 つ以上あるときだけ、見出しを切替ボタンにする
    engineSwitchable: boolean;
    soldSlearBudget: SoldSlearBudgetId;
    // エンジンが前提にするキックテーブルと違うときに注意と設定への導線を出す（aiEngineRotationMismatch）
    rotationSystemMismatch: boolean;
    isRunning: boolean;
    progress: { current: number; total: number } | null;
    topBranchCount: number;
    holdAllowed: boolean;
    speculate: boolean;
    nextLimit: number | null;
    weightsPreset: number;
    thinkMs: number;
    currentQueueState: ColdClearQueueState | null;
    queueInputMode: QueueInputMode;
    canSequenceSearch: boolean;
    canTopBranchesSearch: boolean;
    canPlacedSpawnScore: boolean;
    searchBlockedByHoldQueue: boolean;
    // 探索できない理由のうち、メニュー内のボタンで直せるもの
    setupNeeds: ColdClearSearchSetupNeeds;
    canClearComment: boolean;
    actions: {
        closeColdClearMenuModal: () => void;
        changeLockFlag: (data: { index: number; enable: boolean }) => void;
        startColdClearSearch: () => void;
        startColdClearTopThreeSearch: () => void;
        setColdClearTopBranchCount: (data: { count: number }) => void;
        setColdClearHoldAllowed: (data: { holdAllowed: boolean }) => void;
        setColdClearSpeculate: (data: { speculate: boolean }) => void;
        setColdClearNextLimit: (data: { nextLimit: number | null }) => void;
        setColdClearWeightsPreset: (data: { weightsPreset: number }) => void;
        setColdClearThinkMs: (data: { thinkMs: number }) => void;
        toggleAiEngine: () => void;
        setSoldSlearBudget: (data: { budget: string }) => void;
        openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => void;
        previewColdClearQueueComment: (data: PreviewQueueCommentPayload) => void;
        commitColdClearQueueComment: () => void;
        clearCommentForColdClearQueue: () => void;
        evaluatePlacedSpawnMinoScore: () => void;
        appendColdClearOneBagToComment: () => void;
        stopColdClearSearch: () => void;
        setQueueInputMode: (data: { mode: QueueInputMode }) => void;
    };
}

type MenuItem = {
    key: string;
    datatest: string;
    iconName: string;
    title: string;
    badge?: { datatest: string; text: string };
    warning?: string;
    enabled: boolean;
    danger?: boolean;
    onclick: () => void;
    onDisabledClick?: () => void;
};

const PIECE_ORDER = PIECE_QUEUE_ORDER;
const PIECE_TO_CHAR = PIECE_QUEUE_TO_CHAR;
const toQueueText = pieceQueueToText;
const parseQueueText = parsePieceQueueText;
const parseHoldText = parsePieceHoldText;

let queueFocusTarget: QueueSlotTarget = 'next';
const coldClearQuizDraft = createQuizInputDraftController();
const COLD_CLEAR_SLOT_FLASH_SELECTORS = [
    '[datatest="pane-cold-clear-hold"]',
    '[datatest="pane-cold-clear-current"]',
    '[datatest="pane-cold-clear-next"]',
];
const COLD_CLEAR_QUIZ_FLASH_SELECTORS = ['[datatest="pane-cold-clear-quiz"]'];

export const engineDisplayName = aiEngineDisplayName;

export const ColdClearMenuModal: Component<ColdClearMenuModalProps> = (
    {
        engine,
        engineSwitchable,
        soldSlearBudget,
        rotationSystemMismatch,
        isRunning,
        progress,
        topBranchCount,
        holdAllowed,
        speculate,
        nextLimit,
        weightsPreset,
        thinkMs,
        currentQueueState,
        queueInputMode,
        canSequenceSearch,
        canTopBranchesSearch,
        canPlacedSpawnScore,
        searchBlockedByHoldQueue,
        setupNeeds,
        canClearComment,
        actions,
    },
) => {
    const syncRunningState = (element: HTMLDivElement) => {
        element.dataset.coldClearRunning = isRunning ? '1' : '0';
    };

    const close = () => {
        const modal = resources.modals.coldClearMenu;
        if (modal !== undefined) {
            modal.close();
        }
    };

    const destroy = () => {
        resources.modals.coldClearMenu = undefined;
    };

    const closeMenu = () => {
        if (isRunning) {
            return;
        }
        actions.commitColdClearQueueComment();
        actions.closeColdClearMenuModal();
        close();
        destroy();
    };

    const oncreate = (element: HTMLDivElement) => {
        syncRunningState(element);
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                if (element.dataset.coldClearRunning === '1') {
                    const modal = resources.modals.coldClearMenu;
                    if (modal) {
                        setTimeout(() => modal.open(), 0);
                    }
                    return;
                }
                actions.commitColdClearQueueComment();
                actions.closeColdClearMenuModal();
                destroy();
            },
        });

        instance.open();
        resources.modals.coldClearMenu = instance;
    };

    const ondestroy = () => {
        coldClearQuizDraft.clear();
        close();
        destroy();
    };

    const contentStyle = style({
        padding: '0px',
    });
    const sectionStyle = style({
        margin: '0px',
        padding: `${px(10)} ${px(20)} 0px ${px(20)}`,
    });
    const headerStyle = style({
        margin: '0px',
        padding: `${px(14)} ${px(20)}`,
        borderBottom: '1px solid #eee',
        fontSize: px(20),
    });
    const engineSwitchStyle = style({
        alignItems: 'center',
        color: isRunning ? '#9e9e9e' : '#111827',
        cursor: isRunning ? 'default' : 'pointer',
        display: 'inline-flex',
        gap: px(6),
    });
    const engineSwitchIconStyle = style({
        color: isRunning ? '#bdbdbd' : '#00796b',
        fontSize: px(22),
    });
    const capabilities = aiEngineCapabilities(engine);
    const progressStyle = style({
        margin: '0px',
        padding: `${px(10)} ${px(20)} 0px ${px(20)}`,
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
        justifyContent: 'space-between',
        gap: px(12),
    });
    const labelStyle = style({
        margin: '0px',
        color: '#374151',
        fontSize: px(13),
        fontWeight: 700,
    });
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
    const textInputStyle = style({
        width: '100%',
        margin: '0px',
        height: px(34),
        boxSizing: 'border-box',
    });
    const checkboxStyle = style({
        margin: '0px',
    });
    const menuListStyle = style({
        margin: '0px',
        padding: `${px(8)} ${px(10)} ${px(12)} ${px(10)}`,
        display: 'flex',
        flexDirection: 'column',
        gap: px(8),
    });
    const queueButtonsStyle = style({
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(6),
        marginTop: px(8),
    });
    const queueButtonStyle = style({
        minWidth: px(34),
        height: px(30),
        border: '1px solid #cbd5e1',
        borderRadius: '6px',
        background: '#fff',
        cursor: isRunning ? 'not-allowed' : 'pointer',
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
                paneElement.style.border = target === pane ? '2px solid #3b82f6' : '2px solid #e5e7eb';
                paneElement.style.background = target === pane ? '#eff6ff' : '#fff';
                const label = paneElement.querySelector('p') as HTMLElement | null;
                if (label) {
                    label.style.color = target === pane ? '#2563eb' : '#374151';
                }
            }
        }
        const oneBagBtn = document
            .querySelector('[datatest="btn-cold-clear-append-one-bag"]') as HTMLButtonElement | null;
        if (oneBagBtn) {
            oneBagBtn.disabled = isRunning || (queueInputMode !== 'quiz' && target !== 'next');
        }
    };

    const setQueueFocus = (target: QueueSlotTarget) => {
        queueFocusTarget = target;
        applyFocusHighlight(target);
    };

    const isQuizMode = queueInputMode === 'quiz';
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
    const quizDisplayValue = coldClearQuizDraft.getDisplayValue(canonicalQuizText);
    const quizHasError = coldClearQuizDraft.hasError();
    const canCopyQueue = !isRunning && canonicalQuizText !== '';

    const setColdClearQuizErrorBorder = (hasError: boolean) => {
        const pane = document.querySelector('[datatest="pane-cold-clear-quiz"]') as HTMLElement | null;
        if (pane) {
            pane.style.border = hasError ? '2px solid #d32f2f' : '2px solid #3b82f6';
            pane.style.background = hasError ? '#fef2f2' : '#eff6ff';
        }
    };

    const focusColdClearQuizInput = () => {
        const input = document.querySelector('[datatest="input-cold-clear-quiz"]') as HTMLInputElement | null;
        input?.focus();
    };

    const queueToolbarStyle = style({
        alignItems: 'center',
        display: 'flex',
        gap: px(6),
        justifyContent: 'space-between',
        marginTop: px(8),
    });
    const queueToolbarButtonStyle = (active: boolean, disabled = false) => style({
        alignItems: 'center',
        background: active ? '#eff6ff' : '#fff',
        border: active ? '1px solid #3b82f6' : '1px solid #cbd5e1',
        borderRadius: '6px',
        color: disabled ? '#9ca3af' : active ? '#2563eb' : '#374151',
        cursor: disabled ? 'default' : 'pointer',
        display: 'inline-flex',
        fontSize: px(12),
        fontWeight: 700,
        gap: px(4),
        height: px(30),
        opacity: disabled ? 0.55 : 1,
        padding: `0px ${px(8)}`,
        whiteSpace: 'nowrap',
    });
    const queueToolbarIconStyle = style({
        fontSize: px(16),
        lineHeight: '1',
    });

    const updateQueueState = (
        updater: (current: ColdClearQueueState) => {
            hold: Piece | null;
            current: Piece | null;
            queue: Piece[];
            b2b: boolean;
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
            // Keep the chain level (b2b=N) unless the B2B checkbox itself changed.
            b2b: next.b2b === currentQueueState.b2b ? currentQueueState.b2bLevel : next.b2b,
            combo: Math.max(0, Math.floor(next.combo)),
            ...(suffix !== undefined ? { suffix } : {}),
        });
    };

    const itemStyle = (enabled: boolean, danger: boolean, clickable: boolean) => style({
        width: '100%',
        border: 'none',
        borderRadius: '12px',
        padding: `${px(12)} ${px(14)}`,
        display: 'flex',
        alignItems: 'center',
        gap: px(12),
        backgroundColor: enabled ? (danger ? '#ffebee' : '#f7f9fc') : '#f2f2f2',
        color: enabled ? (danger ? '#c62828' : '#1f2937') : '#9e9e9e',
        cursor: clickable ? 'pointer' : 'default',
        textAlign: 'left',
    });
    const iconStyle = (enabled: boolean, danger: boolean) => style({
        fontSize: px(32),
        width: px(32),
        color: enabled ? (danger ? '#d32f2f' : '#1565c0') : '#bdbdbd',
    });
    const titleStyle = style({
        margin: '0px',
        fontSize: px(17),
        fontWeight: 700,
        lineHeight: '1.2',
    });
    const badgeStyle = (enabled: boolean) => style({
        marginLeft: 'auto',
        padding: `${px(1)} ${px(8)}`,
        borderRadius: px(10),
        fontSize: px(12),
        fontWeight: 700,
        color: enabled ? '#1565c0' : '#9e9e9e',
        backgroundColor: enabled ? '#e3f2fd' : '#e5e7eb',
    });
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
        color: '#2563eb',
        fontSize: px(13),
        fontWeight: 700,
        cursor: 'pointer',
    });
    const setupRowStyle = style({
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(8),
        padding: `0px ${px(4)}`,
    });
    const setupButtonStyle = style({
        flex: '1 1 0',
        minWidth: px(120),
        height: px(34),
        border: '1px solid #cbd5e1',
        borderRadius: '6px',
        background: '#fff',
        color: '#2563eb',
        fontSize: px(13),
        fontWeight: 700,
        cursor: 'pointer',
    });
    // INPUTのキューモーダルへは切り替えず、このメニュー内の Queue State で編集させる
    const setupQueue = () => {
        const section = document.querySelector('[datatest="section-cold-clear-queue-state"]');
        section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const input = (document.querySelector('[datatest="input-cold-clear-queue"]')
            ?? document.querySelector('[datatest="input-cold-clear-quiz"]')) as HTMLInputElement | null;
        if (input && !input.disabled) {
            if (!isQuizMode) {
                setQueueFocus('next');
            }
            input.focus({ preventScroll: true });
        }
    };
    const setupLock = () => {
        actions.changeLockFlag({ index: setupNeeds.pageIndex, enable: true });
    };
    const showSetupRow = !isRunning && (setupNeeds.queue || setupNeeds.lock);
    const effectiveTopBranchCount = Math.min(topBranchCount, capabilities.maxTopBranches);

    const items: MenuItem[] = [
        ...(isRunning ? [{
            key: 'btn-cold-clear-stop-action',
            datatest: 'btn-cold-clear-stop-action',
            iconName: 'stop_circle',
            title: i18n.ColdClear.StopSearchLabel(),
            enabled: true,
            danger: true,
            onclick: () => {
                actions.stopColdClearSearch();
            },
        }] : []),
        {
            key: 'btn-cold-clear-sequence-search',
            datatest: 'btn-cold-clear-sequence-search',
            iconName: 'timeline',
            title: i18n.ColdClear.SequenceSearchLabel(),
            warning: (thinkMs >= 5000 && speculate && nextLimit === null)
                ? i18n.ColdClear.SequenceSearchCrashWarning() : undefined,
            enabled: !isRunning && canSequenceSearch,
            onclick: () => {
                actions.startColdClearSearch();
            },
            onDisabledClick: () => {
                if (!isRunning) {
                    if (searchBlockedByHoldQueue) {
                        const msg = i18n.ColdClear.InsufficientQueueForHold();
                        M.toast({ html: msg, classes: 'top-toast', displayLength: 1500 });
                    } else {
                        actions.startColdClearSearch();
                    }
                }
            },
        },
        {
            key: 'btn-cold-clear-top-branches-search',
            datatest: 'btn-cold-clear-top-branches-search',
            iconName: 'account_tree',
            title: i18n.ColdClear.TopBranchesSearchLabel(),
            badge: { datatest: 'badge-cold-clear-top-branch-count', text: `×${effectiveTopBranchCount}` },
            enabled: !isRunning && canTopBranchesSearch,
            onclick: () => {
                actions.startColdClearTopThreeSearch();
            },
            onDisabledClick: () => {
                if (!isRunning) {
                    if (searchBlockedByHoldQueue) {
                        const msg = i18n.ColdClear.InsufficientQueueForHold();
                        M.toast({ html: msg, classes: 'top-toast', displayLength: 1500 });
                    } else {
                        actions.startColdClearTopThreeSearch();
                    }
                }
            },
        },
        {
            key: 'btn-cold-clear-evaluate-placed-spawn-score',
            datatest: 'btn-cold-clear-evaluate-placed-spawn-score',
            iconName: 'grade',
            title: i18n.ColdClear.EvaluatePlacedSpawnScoreLabel(),
            enabled: !isRunning && canPlacedSpawnScore,
            onclick: () => {
                actions.evaluatePlacedSpawnMinoScore();
            },
            onDisabledClick: () => {
                if (!isRunning) {
                    actions.evaluatePlacedSpawnMinoScore();
                }
            },
        },
    ];

    return (
        <div key="cold-clear-menu-modal-top">
            <div
                key="mdl-cold-clear-menu"
                datatest="mdl-cold-clear-menu"
                className="modal bottom-sheet"
                oncreate={oncreate}
                onupdate={syncRunningState}
                ondestroy={ondestroy}
            >
                <div key="cold-clear-menu-content" className="modal-content" style={contentStyle}>
                    <h4 key="cold-clear-menu-title" style={headerStyle}>
                        {engineSwitchable
                            ? <a
                                href="#"
                                key="btn-ai-engine-switch"
                                datatest="btn-ai-engine-switch"
                                role="button"
                                data-engine={engine}
                                aria-label={i18n.ColdClear.EngineSwitchAria(engineDisplayName(engine))}
                                aria-disabled={isRunning ? 'true' : 'false'}
                                style={engineSwitchStyle}
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    if (!isRunning) {
                                        actions.toggleAiEngine();
                                    }
                                }}
                            >
                                {engineDisplayName(engine)}
                                <i className="material-icons" style={engineSwitchIconStyle}>swap_horiz</i>
                            </a>
                            : i18n.ColdClear.MenuTitle()}
                    </h4>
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
                        {items.map((item) => {
                            const clickable = item.enabled || item.onDisabledClick !== undefined;
                            return h('button', {
                                key: item.key,
                                datatest: item.datatest,
                                style: itemStyle(item.enabled, item.danger ?? false, clickable),
                                'aria-disabled': !item.enabled,
                                onclick: (event: MouseEvent) => {
                                    event.preventDefault();
                                    if (!item.enabled) {
                                        item.onDisabledClick?.();
                                        return;
                                    }
                                    item.onclick();
                                },
                            }, [
                                h('i', {
                                    key: `${item.key}-icon`,
                                    className: 'material-icons',
                                    style: iconStyle(item.enabled, item.danger ?? false),
                                }, item.iconName),
                                h('div', { key: `${item.key}-texts`, style: style({ flex: 1 }) }, [
                                    h('div', {
                                        key: `${item.key}-title-row`,
                                        style: style({ alignItems: 'center', display: 'flex', gap: px(8) }),
                                    }, [
                                        h('p', { key: `${item.key}-title`, style: titleStyle }, item.title),
                                        ...(item.badge ? [h('span', {
                                            key: `${item.key}-badge`,
                                            datatest: item.badge.datatest,
                                            style: badgeStyle(item.enabled),
                                        }, item.badge.text)] : []),
                                    ]),
                                    ...(item.warning ? [h('p', {
                                        key: `${item.key}-warning`,
                                        style: menuItemWarningStyle,
                                    }, `⚠ ${item.warning}`)] : []),
                                ]),
                            ]);
                        })}
                    </div>

                    <div key="cold-clear-queue-state" datatest="section-cold-clear-queue-state" style={sectionStyle}>
                        <p style={sectionTitleStyle}>{i18n.ColdClear.QueueStateSectionTitle()}</p>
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
                                            color: '#2563eb',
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
                                            border: '1px solid #3b82f6',
                                            borderRadius: '6px',
                                            background: '#eff6ff',
                                            cursor: isRunning ? 'default' : 'pointer',
                                            fontSize: px(13),
                                            fontWeight: 700,
                                            color: '#2563eb',
                                        })}
                                    >
                                        {i18n.PieceQueue.PasteOverwriteLabel()}
                                    </button>
                                </div>
                                : <p style={descriptionStyle}>{i18n.ColdClear.QueueStateUnavailable()}</p>
                            )
                            : [
                                <p key="cold-clear-queue-summary" style={summaryStyle}>
                                    {i18n.ColdClear.QueueStateSummary(
                                        currentQueueState.hold === null ? '' : PIECE_TO_CHAR[currentQueueState.hold],
                                        currentQueueState.current === null
                                            ? '' : PIECE_TO_CHAR[currentQueueState.current],
                                        toQueueText(currentQueueState.queue),
                                    )}
                                </p>,
                                currentQueueState.score !== null
                                    ? <p key="cold-clear-score-summary" style={summaryStyle}>
                                        {i18n.ColdClear.QueueStateScore(currentQueueState.score.toFixed(2))}
                                    </p>
                                    : undefined as any,
                                <div key="cold-clear-queue-toolbar" style={queueToolbarStyle}>
                                    <button
                                        key="btn-cold-clear-queue-mode-toggle"
                                        datatest="btn-cold-clear-queue-mode-toggle"
                                        type="button"
                                        data-mode={queueInputMode}
                                        aria-pressed={isQuizMode ? 'true' : 'false'}
                                        title={isQuizMode
                                            ? i18n.PieceQueue.SwitchToSlotsModeAria()
                                            : i18n.PieceQueue.SwitchToQuizModeAria()}
                                        aria-label={isQuizMode
                                            ? i18n.PieceQueue.SwitchToSlotsModeAria()
                                            : i18n.PieceQueue.SwitchToQuizModeAria()}
                                        disabled={isRunning}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            const nextMode: QueueInputMode = isQuizMode ? 'slots' : 'quiz';
                                            coldClearQuizDraft.clear();
                                            actions.setQueueInputMode({ mode: nextMode });
                                            setTimeout(() => {
                                                if (nextMode === 'quiz') {
                                                    focusColdClearQuizInput();
                                                } else {
                                                    setQueueFocus(queueFocusTarget);
                                                }
                                            }, 0);
                                        }}
                                        style={queueToolbarButtonStyle(isQuizMode, isRunning)}
                                    >
                                        <i className="material-icons notranslate" style={queueToolbarIconStyle}>
                                            swap_horiz
                                        </i>
                                        <span>{i18n.PieceQueue.QuizModeLabel()}</span>
                                    </button>
                                    <div style={style({ display: 'flex', gap: px(6) })}>
                                        <button
                                            key="btn-cold-clear-queue-paste"
                                            datatest="btn-cold-clear-queue-paste"
                                            type="button"
                                            disabled={isRunning}
                                            onclick={(event: MouseEvent) => {
                                                event.preventDefault();
                                                pasteQueueFromClipboardIntoModal({
                                                    currentQueueState: coldClearQueueStateWithPageIndex,
                                                    previewQueue: (payload) => {
                                                        coldClearQuizDraft.clear();
                                                        actions.previewColdClearQueueComment(payload);
                                                    },
                                                    onSuccess: () => {
                                                        flashQueuePanes(
                                                            isQuizMode
                                                                ? COLD_CLEAR_QUIZ_FLASH_SELECTORS
                                                                : COLD_CLEAR_SLOT_FLASH_SELECTORS,
                                                        );
                                                    },
                                                    onReadFailure: () => {
                                                        if (isQuizMode) {
                                                            focusColdClearQuizInput();
                                                        } else {
                                                            const nextInput = document.querySelector(
                                                                '[datatest="input-cold-clear-queue"]',
                                                            ) as HTMLInputElement | null;
                                                            nextInput?.focus();
                                                        }
                                                    },
                                                });
                                            }}
                                            style={queueToolbarButtonStyle(false, isRunning)}
                                        >
                                            <i className="material-icons notranslate" style={queueToolbarIconStyle}>
                                                content_paste
                                            </i>
                                            <span>{i18n.PieceQueue.PasteLabel()}</span>
                                        </button>
                                        <button
                                            key="btn-cold-clear-queue-copy"
                                            datatest="btn-cold-clear-queue-copy"
                                            type="button"
                                            disabled={!canCopyQueue}
                                            onclick={(event: MouseEvent) => {
                                                event.preventDefault();
                                                copyQuizQueueToClipboard(coldClearQueueStateWithPageIndex);
                                            }}
                                            style={queueToolbarButtonStyle(false, !canCopyQueue)}
                                        >
                                            <i className="material-icons notranslate" style={queueToolbarIconStyle}>
                                                content_copy
                                            </i>
                                            <span>{i18n.PieceQueue.CopyLabel()}</span>
                                        </button>
                                    </div>
                                </div>,
                                isQuizMode
                                    ? <div
                                        key="cold-clear-quiz-pane"
                                        datatest="pane-cold-clear-quiz"
                                        style={style({
                                            marginTop: px(8),
                                            padding: px(8),
                                            borderRadius: '6px',
                                            border: quizHasError ? '2px solid #d32f2f' : '2px solid #3b82f6',
                                            background: quizHasError ? '#fef2f2' : '#eff6ff',
                                        })}
                                    >
                                        <p style={style({
                                            margin: '0px',
                                            fontSize: px(11),
                                            fontWeight: 700,
                                            color: quizHasError ? '#d32f2f' : '#2563eb',
                                            marginBottom: px(4),
                                        })}>{i18n.PieceQueue.QuizModeLabel()}</p>
                                        <input
                                            key="input-cold-clear-quiz"
                                            datatest="input-cold-clear-quiz"
                                            type="text"
                                            placeholder={i18n.PieceQueue.QuizPlaceholder()}
                                            value={quizDisplayValue}
                                            disabled={queueEditorDisabled}
                                            oninput={(event: Event) => {
                                                const value = (event.target as HTMLInputElement).value;
                                                const parsed = parseFlexibleQueueInput(value);
                                                if (parsed === null) {
                                                    coldClearQuizDraft.setDraft(value, canonicalQuizText, false);
                                                    setColdClearQuizErrorBorder(true);
                                                    return;
                                                }
                                                const nextCanonical = formatQuizQueueText(
                                                    parsed.hold,
                                                    parsed.current,
                                                    parsed.queue,
                                                    parsed.suffix ?? '',
                                                );
                                                coldClearQuizDraft.setDraft(value, nextCanonical, true);
                                                setColdClearQuizErrorBorder(false);
                                                actions.previewColdClearQueueComment(
                                                    buildPreviewPayloadFromParsed(
                                                        parsed,
                                                        coldClearQueueStateWithPageIndex,
                                                        false,
                                                    ),
                                                );
                                            }}
                                            onpaste={(event: ClipboardEvent) => {
                                                const pasted = event.clipboardData?.getData('text') ?? '';
                                                if (pasted.length === 0) return;
                                                const parsed = parseFlexibleQueueInput(pasted);
                                                if (parsed === null) {
                                                    return;
                                                }
                                                event.preventDefault();
                                                coldClearQuizDraft.clear();
                                                setColdClearQuizErrorBorder(false);
                                                const payload = buildPreviewPayloadFromParsed(
                                                    parsed,
                                                    coldClearQueueStateWithPageIndex,
                                                );
                                                actions.previewColdClearQueueComment(payload);
                                                const input = event.target as HTMLInputElement;
                                                input.value = formatQuizQueueText(
                                                    payload.hold,
                                                    payload.current,
                                                    payload.queue,
                                                    payload.suffix ?? '',
                                                );
                                                flashQueuePanes(COLD_CLEAR_QUIZ_FLASH_SELECTORS);
                                                notifyAppliedQueue({ ...parsed, ...payload });
                                            }}
                                            onkeydown={(event: KeyboardEvent) => {
                                                if (event.key !== 'Enter') return;
                                                event.preventDefault();
                                                const input = event.target as HTMLInputElement;
                                                const parsed = parseFlexibleQueueInput(input.value);
                                                if (parsed === null) {
                                                    setColdClearQuizErrorBorder(true);
                                                    showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                    return;
                                                }
                                                coldClearQuizDraft.clear();
                                                setColdClearQuizErrorBorder(false);
                                                const payload = buildPreviewPayloadFromParsed(
                                                    parsed,
                                                    coldClearQueueStateWithPageIndex,
                                                );
                                                actions.previewColdClearQueueComment(payload);
                                                input.value = formatQuizQueueText(
                                                    payload.hold,
                                                    payload.current,
                                                    payload.queue,
                                                    payload.suffix ?? '',
                                                );
                                                flashQueuePanes(COLD_CLEAR_QUIZ_FLASH_SELECTORS);
                                                notifyAppliedQueue({ ...parsed, ...payload });
                                            }}
                                            onchange={(event: Event) => {
                                                const input = event.target as HTMLInputElement;
                                                const parsed = parseFlexibleQueueInput(input.value);
                                                if (parsed === null) {
                                                    setColdClearQuizErrorBorder(true);
                                                    showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                    return;
                                                }
                                                coldClearQuizDraft.clear();
                                                setColdClearQuizErrorBorder(false);
                                                const payload = buildPreviewPayloadFromParsed(
                                                    parsed,
                                                    coldClearQueueStateWithPageIndex,
                                                );
                                                actions.previewColdClearQueueComment(payload);
                                                input.value = formatQuizQueueText(
                                                    payload.hold,
                                                    payload.current,
                                                    payload.queue,
                                                    payload.suffix ?? '',
                                                );
                                            }}
                                            style={style({
                                                ...textInputStyle,
                                                fontFamily: 'monospace',
                                                fontSize: px(14),
                                                padding: `0px ${px(6)}`,
                                            })}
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
                                                padding: px(8),
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'hold'
                                                    ? '2px solid #3b82f6'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'hold'
                                                    ? '#eff6ff'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'hold' ? '#2563eb' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueueHoldLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue-hold"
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
                                                style={style({
                                                    width: '100%',
                                                    margin: '0px',
                                                    textAlign: 'center',
                                                    height: px(32),
                                                    boxSizing: 'border-box',
                                                })}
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
                                                padding: px(8),
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'current'
                                                    ? '2px solid #3b82f6'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'current'
                                                    ? '#eff6ff'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'current' ? '#2563eb' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueueCurrentLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue-current"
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
                                                style={style({
                                                    width: '100%',
                                                    margin: '0px',
                                                    textAlign: 'center',
                                                    height: px(32),
                                                    boxSizing: 'border-box',
                                                })}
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
                                                padding: px(8),
                                                borderRadius: '6px',
                                                cursor: queueEditorDisabled ? 'default' : 'pointer',
                                                border: queueFocusTarget === 'next'
                                                    ? '2px solid #3b82f6'
                                                    : '2px solid #e5e7eb',
                                                background: queueFocusTarget === 'next'
                                                    ? '#eff6ff'
                                                    : '#fff',
                                            })}
                                        >
                                            <p style={style({
                                                margin: '0px',
                                                fontSize: px(11),
                                                fontWeight: 700,
                                                color: queueFocusTarget === 'next' ? '#2563eb' : '#374151',
                                                marginBottom: px(4),
                                            })}>{i18n.ColdClear.QueuePiecesLabel()}</p>
                                            <input
                                                datatest="input-cold-clear-queue"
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
                                                style={textInputStyle}
                                            />
                                        </div>
                                    </div>,
                                <div key="cold-clear-queue-buttons-row" style={queueButtonsStyle}>
                                    {PIECE_ORDER.map(piece => (
                                        <button
                                            key={`cold-clear-add-piece-${PIECE_TO_CHAR[piece]}`}
                                            datatest={`btn-cold-clear-queue-add-${PIECE_TO_CHAR[piece]}`}
                                            disabled={queueEditorDisabled}
                                            onclick={(event: MouseEvent) => {
                                                event.preventDefault();
                                                coldClearQuizDraft.clear();
                                                if (isQuizMode) {
                                                    updateQueueState(queueState => ({
                                                        ...queueState,
                                                        queue: queueState.queue.concat(piece),
                                                    }));
                                                    return;
                                                }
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
                                            style={queueButtonStyle}
                                        >
                                            {PIECE_TO_CHAR[piece]}
                                        </button>
                                    ))}
                                    <button
                                        key="cold-clear-clear-target"
                                        datatest="btn-cold-clear-queue-clear"
                                        disabled={queueEditorDisabled}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            coldClearQuizDraft.clear();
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
                                        style={queueButtonStyle}
                                    >
                                        {i18n.ColdClear.QueueClearLabel()}
                                    </button>
                                    <button
                                        key="cold-clear-append-one-bag"
                                        datatest="btn-cold-clear-append-one-bag"
                                        disabled={isRunning || (!isQuizMode && queueFocusTarget !== 'next')}
                                        onclick={(event: MouseEvent) => {
                                            event.preventDefault();
                                            coldClearQuizDraft.clear();
                                            actions.appendColdClearOneBagToComment();
                                        }}
                                        style={queueButtonStyle}
                                    >
                                        {i18n.ColdClear.OneBagAddShortLabel()}
                                    </button>
                                </div>,
                                <div key="cold-clear-b2b-combo-row" style={rowStyle}>
                                    <p style={labelStyle}>{i18n.ColdClear.QueueB2BLabel()}</p>
                                    <label>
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
                                    </label>
                                    <div style={style({ width: px(16) })} />
                                    <p style={labelStyle}>{i18n.ColdClear.QueueComboLabel()}</p>
                                    <input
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
                                        // Menu モーダルの設定ボタンと同じく、閉じてから開く（M.Modal を重ねない）
                                        actions.closeColdClearMenuModal();
                                        actions.openUserSettingsModal({ initialTab: 'input' });
                                    }}
                                >
                                    {i18n.ColdClear.OpenRotationSettings()}
                                </button>
                            </div>
                            : undefined}

                        {capabilities.holdToggle ? <div key="cold-clear-hold-allowed-row" style={rowStyle}>
                            <p style={labelStyle}>{i18n.ColdClear.HoldAllowedLabel()}</p>
                            <label>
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
                            </label>
                        </div> : undefined}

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
                            <p style={labelStyle}>{i18n.ColdClear.SoldSlearBudgetLabel()}</p>
                            <select
                                key="select-sold-slear-budget"
                                datatest="select-sold-slear-budget"
                                value={soldSlearBudget}
                                disabled={isRunning}
                                onchange={(event: Event) => {
                                    const target = event.target as HTMLSelectElement;
                                    actions.setSoldSlearBudget({ budget: target.value });
                                }}
                                style={style({
                                    width: px(230),
                                    maxWidth: '65%',
                                    height: px(32),
                                    margin: '0px',
                                    fontSize: px(13),
                                    display: 'block',
                                })}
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
                            <p style={labelStyle}>{i18n.ColdClear.ThinkTimeLabel()}</p>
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
                                style={style({
                                    width: px(120),
                                    height: px(32),
                                    margin: '0px',
                                    fontSize: px(13),
                                    display: 'block',
                                })}
                            >
                                {COLD_CLEAR_THINK_MS_PRESETS.map(ms =>
                                    <option key={`think-${ms}`} value={String(ms)}>
                                        {ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`}
                                    </option>,
                                )}
                            </select>
                        </div> : undefined}

                        {capabilities.weightsPreset ? <div key="cold-clear-weights-preset-row" style={rowStyle}>
                            <p style={labelStyle}>{i18n.ColdClear.WeightsPresetLabel()}</p>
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
                                style={style({
                                    width: px(120),
                                    height: px(32),
                                    margin: '0px',
                                    fontSize: px(13),
                                    display: 'block',
                                })}
                            >
                                <option value="0">{i18n.ColdClear.WeightsPresetDefault()}</option>
                                <option value="1">{i18n.ColdClear.WeightsPresetFast()}</option>
                            </select>
                        </div> : undefined}

                        {capabilities.speculateToggle ? <div key="cold-clear-speculate-row" style={rowStyle}>
                            <p style={labelStyle}>{i18n.ColdClear.SpeculateLabel()}</p>
                            <label>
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
                            </label>
                        </div> : undefined}

                        {capabilities.speculateToggle && speculate && nextLimit !== null
                            ? <p style={warningStyle}>{i18n.ColdClear.SpeculateNextLimitHint()}</p>
                            : undefined}

                        <div key="cold-clear-top-branch-count-row" style={rowStyle}>
                            <p style={labelStyle}>{i18n.ColdClear.TopBranchCountLabel()}</p>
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
                                style={numberInputStyle}
                            />
                        </div>
                    </div>
                </div>

                <div key="cold-clear-menu-footer" className="modal-footer">
                    <a
                        href="#"
                        key="btn-cold-clear-menu-close"
                        datatest="btn-cold-clear-menu-close"
                        className="waves-effect waves-teal btn-flat"
                        disabled={isRunning}
                        onclick={(event: MouseEvent) => {
                            event.preventDefault();
                            closeMenu();
                        }}
                    >
                        {i18n.ColdClear.CloseButton()}
                    </a>
                </div>
            </div>
        </div>
    );
};
