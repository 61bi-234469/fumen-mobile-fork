import { h } from 'hyperapp';
import { ColdClearMenuQueueState } from '../../actions/cold_clear';
import { Piece } from '../../lib/enums';
import {
    formatQuizQueueText,
    parseFlexibleQueueInput,
    parsePieceHoldText,
    parsePieceQueueText,
    parseStructuredQueueInput,
    PIECE_QUEUE_ORDER,
    pieceQueuePieceToChar,
    pieceQueueToText,
} from '../../lib/piece_queue';
import { showToast } from '../../lib/toast';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { PieceQueueFocus, QueueInputMode } from '../../states';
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

interface PieceQueuePaneProps {
    currentQueueState: ColdClearMenuQueueState | null;
    canClearComment: boolean;
    initialFocus: PieceQueueFocus;
    queueInputMode: QueueInputMode;
    actions: {
        previewColdClearQueueComment: (data: PreviewQueueCommentPayload) => void;
        clearCommentForColdClearQueue: () => void;
        appendColdClearOneBagToComment: () => void;
        setQueueInputMode: (data: { mode: QueueInputMode }) => void;
    };
}

let focusTarget: QueueSlotTarget = 'next';
let paneMounted = false;
const quizDraft = createQuizInputDraftController();

const SLOT_FLASH_SELECTORS = [
    '[datatest="pane-piece-queue-hold"]',
    '[datatest="pane-piece-queue-current"]',
    '[datatest="pane-piece-queue-next"]',
];

const QUIZ_FLASH_SELECTORS = ['[datatest="pane-piece-queue-quiz"]'];

export const PieceQueuePane: Component<PieceQueuePaneProps> = ({
    currentQueueState,
    canClearComment,
    initialFocus,
    queueInputMode,
    actions,
}) => {
    const renderedFocusTarget: QueueSlotTarget = paneMounted ? focusTarget : initialFocus;
    const isQuizMode = queueInputMode === 'quiz';

    const focusQuizInput = () => {
        const input = document.querySelector('[datatest="input-piece-queue-quiz"]') as HTMLInputElement | null;
        input?.focus();
    };

    const setFocus = (target: QueueSlotTarget) => {
        focusTarget = target;
        const panes: QueueSlotTarget[] = ['hold', 'current', 'next'];
        for (const pane of panes) {
            const paneElement = document.querySelector(
                `[datatest="pane-piece-queue-${pane}"]`,
            ) as HTMLElement | null;
            if (paneElement) {
                paneElement.style.border = target === pane ? '2px solid #1976d2' : '2px solid #e0e0e0';
                paneElement.style.background = target === pane ? '#eff6ff' : '#fff';
            }
        }
        const oneBagButton = document.querySelector(
            '[datatest="btn-piece-queue-one-bag"]',
        ) as HTMLButtonElement | null;
        if (oneBagButton) {
            oneBagButton.disabled = !isQuizMode && target !== 'next';
        }
        const input = document.querySelector(
            `[datatest="input-piece-queue-${target}"]`,
        ) as HTMLInputElement | null;
        input?.focus();
    };

    const oncreate = () => {
        paneMounted = true;
        focusTarget = initialFocus;
        quizDraft.clear();
        // The pane is created before the window's modal opens; focus once it is displayed.
        setTimeout(() => {
            if (isQuizMode) {
                focusQuizInput();
            } else {
                setFocus(focusTarget);
            }
        }, 0);
    };

    const sectionStyle = style({
        margin: '0px',
    });
    const descriptionStyle = style({
        color: '#6b7280',
        fontSize: px(12),
        lineHeight: '1.4',
        margin: `${px(4)} 0px ${px(10)} 0px`,
    });
    const inputStyle = style({
        boxSizing: 'border-box',
        height: px(34),
        margin: '0px',
        textAlign: 'center',
        width: '100%',
    });
    const quizInputStyle = style({
        boxSizing: 'border-box',
        fontFamily: 'monospace',
        fontSize: px(14),
        height: px(36),
        margin: '0px',
        padding: `0 ${px(6)}`,
        width: '100%',
    });
    const pieceButtonStyle = style({
        background: '#fff',
        border: '1px solid #333',
        borderRadius: '0',
        cursor: 'pointer',
        fontSize: px(13),
        fontWeight: '700',
        height: px(34),
        minWidth: px(34),
        padding: `0 ${px(8)}`,
    });
    const toolbarRowStyle = style({
        alignItems: 'center',
        display: 'flex',
        gap: px(6),
        justifyContent: 'space-between',
        marginBottom: px(8),
    });
    const toolbarButtonStyle = (active: boolean, disabled = false) => style({
        alignItems: 'center',
        background: active ? '#eff6ff' : '#fff',
        border: active ? '1px solid #1976d2' : '1px solid #9e9e9e',
        borderRadius: '0',
        color: disabled ? '#9e9e9e' : active ? '#1976d2' : '#333',
        cursor: disabled ? 'default' : 'pointer',
        display: 'inline-flex',
        fontSize: px(12),
        fontWeight: '700',
        gap: px(4),
        height: px(30),
        opacity: disabled ? 0.55 : 1,
        padding: `0 ${px(8)}`,
        whiteSpace: 'nowrap',
    });
    const toolbarIconStyle = style({
        fontSize: px(16),
        lineHeight: '1',
    });

    const updateQueue = (
        updater: (queue: ColdClearMenuQueueState) => ColdClearMenuQueueState,
        syncCurrentPiece = false,
        suffix?: string,
    ) => {
        if (currentQueueState === null) {
            return;
        }
        const next = updater(currentQueueState);
        actions.previewColdClearQueueComment({
            syncCurrentPiece,
            hold: next.hold,
            current: next.current,
            queue: next.queue,
            b2b: next.b2bLevel,
            combo: next.combo,
            ...(suffix !== undefined ? { suffix } : {}),
        });
    };

    const paneStyle = (target: QueueSlotTarget, flex: string) => style({
        flex,
        background: renderedFocusTarget === target ? '#eff6ff' : '#fff',
        border: renderedFocusTarget === target ? '2px solid #1976d2' : '2px solid #e0e0e0',
        borderRadius: '0',
        boxSizing: 'border-box',
        cursor: 'pointer',
        minWidth: '0',
        padding: px(8),
    });

    const canonicalQuizText = currentQueueState === null
        ? ''
        : formatQuizQueueText(
            currentQueueState.hold,
            currentQueueState.current,
            currentQueueState.queue,
            currentQueueState.suffix ?? '',
        );
    const quizDisplayValue = quizDraft.getDisplayValue(canonicalQuizText);
    const quizHasError = quizDraft.hasError();
    const canCopy = canonicalQuizText !== '';

    const setQuizPaneErrorBorder = (hasError: boolean) => {
        const pane = document.querySelector('[datatest="pane-piece-queue-quiz"]') as HTMLElement | null;
        if (pane) {
            pane.style.border = hasError ? '2px solid #d32f2f' : '2px solid #1976d2';
            pane.style.background = hasError ? '#fef2f2' : '#eff6ff';
        }
    };

    const toggleMode = () => {
        const nextMode: QueueInputMode = isQuizMode ? 'slots' : 'quiz';
        quizDraft.clear();
        actions.setQueueInputMode({ mode: nextMode });
        setTimeout(() => {
            if (nextMode === 'quiz') {
                focusQuizInput();
            } else {
                setFocus(focusTarget);
            }
        }, 0);
    };

    return (
        <div
            key="panel-input-window-queue"
            datatest="panel-input-window-queue"
            oncreate={oncreate}
            ondestroy={() => {
                paneMounted = false;
                quizDraft.clear();
            }}
        >
            <div key="piece-queue-editor" style={sectionStyle}>
                {currentQueueState === null
                    ? <div>
                        <p style={descriptionStyle}>{i18n.ColdClear.QueueStateUnavailable()}</p>
                        {canClearComment ? <div style={style({ display: 'flex', flexDirection: 'column', gap: px(8) })}>
                            <button
                                key="btn-piece-queue-clear-comment"
                                datatest="btn-piece-queue-clear-comment"
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    actions.clearCommentForColdClearQueue();
                                }}
                                style={style({ ...pieceButtonStyle, width: '100%' })}
                            >{i18n.ColdClear.QueueStateClearAndEdit()}</button>
                            <button
                                key="btn-piece-queue-paste-overwrite"
                                datatest="btn-piece-queue-paste-overwrite"
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    pasteQueueFromClipboardIntoModal({
                                        currentQueueState: null,
                                        previewQueue: actions.previewColdClearQueueComment,
                                        requirePiece: true,
                                    });
                                }}
                                style={style({
                                    ...pieceButtonStyle,
                                    borderColor: '#1976d2',
                                    color: '#1976d2',
                                    width: '100%',
                                })}
                            >{i18n.PieceQueue.PasteOverwriteLabel()}</button>
                        </div> : undefined}
                    </div>
                    : <div>
                        <div key="piece-queue-toolbar" style={toolbarRowStyle}>
                            <button
                                key="btn-piece-queue-mode-toggle"
                                datatest="btn-piece-queue-mode-toggle"
                                type="button"
                                data-mode={queueInputMode}
                                aria-pressed={isQuizMode ? 'true' : 'false'}
                                title={isQuizMode
                                    ? i18n.PieceQueue.SwitchToSlotsModeAria()
                                    : i18n.PieceQueue.SwitchToQuizModeAria()}
                                aria-label={isQuizMode
                                    ? i18n.PieceQueue.SwitchToSlotsModeAria()
                                    : i18n.PieceQueue.SwitchToQuizModeAria()}
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    toggleMode();
                                }}
                                style={toolbarButtonStyle(isQuizMode)}
                            >
                                <i className="material-icons notranslate" style={toolbarIconStyle}>swap_horiz</i>
                                <span>{i18n.PieceQueue.QuizModeLabel()}</span>
                            </button>
                            <div style={style({ display: 'flex', gap: px(6) })}>
                                <button
                                    key="btn-piece-queue-paste"
                                    datatest="btn-piece-queue-paste"
                                    type="button"
                                    onclick={(event: MouseEvent) => {
                                        event.preventDefault();
                                        pasteQueueFromClipboardIntoModal({
                                            currentQueueState,
                                            previewQueue: (payload) => {
                                                quizDraft.clear();
                                                actions.previewColdClearQueueComment(payload);
                                            },
                                            onSuccess: () => {
                                                flashQueuePanes(
                                                    isQuizMode ? QUIZ_FLASH_SELECTORS : SLOT_FLASH_SELECTORS,
                                                );
                                            },
                                            onReadFailure: () => {
                                                if (isQuizMode) {
                                                    focusQuizInput();
                                                } else {
                                                    setFocus('next');
                                                }
                                            },
                                        });
                                    }}
                                    style={toolbarButtonStyle(false)}
                                >
                                    <i className="material-icons notranslate" style={toolbarIconStyle}>
                                        content_paste
                                    </i>
                                    <span>{i18n.PieceQueue.PasteLabel()}</span>
                                </button>
                                <button
                                    key="btn-piece-queue-copy"
                                    datatest="btn-piece-queue-copy"
                                    type="button"
                                    disabled={!canCopy}
                                    onclick={(event: MouseEvent) => {
                                        event.preventDefault();
                                        copyQuizQueueToClipboard(currentQueueState);
                                    }}
                                    style={toolbarButtonStyle(false, !canCopy)}
                                >
                                    <i className="material-icons notranslate" style={toolbarIconStyle}>
                                        content_copy
                                    </i>
                                    <span>{i18n.PieceQueue.CopyLabel()}</span>
                                </button>
                            </div>
                        </div>

                        {isQuizMode
                            ? <div
                                key="piece-queue-quiz-pane"
                                datatest="pane-piece-queue-quiz"
                                style={style({
                                    background: quizHasError ? '#fef2f2' : '#eff6ff',
                                    border: quizHasError ? '2px solid #d32f2f' : '2px solid #1976d2',
                                    borderRadius: '0',
                                    boxSizing: 'border-box',
                                    padding: px(8),
                                })}
                            >
                                <p style={style({
                                    fontSize: px(11),
                                    fontWeight: '700',
                                    margin: `0 0 ${px(4)} 0`,
                                })}>
                                    {i18n.PieceQueue.QuizModeLabel()}
                                </p>
                                <input
                                    key="input-piece-queue-quiz"
                                    datatest="input-piece-queue-quiz"
                                    type="text"
                                    placeholder={i18n.PieceQueue.QuizPlaceholder()}
                                    value={quizDisplayValue}
                                    oninput={(event: Event) => {
                                        const value = (event.target as HTMLInputElement).value;
                                        const parsed = parseFlexibleQueueInput(value);
                                        if (parsed === null) {
                                            quizDraft.setDraft(value, canonicalQuizText, false);
                                            setQuizPaneErrorBorder(true);
                                            return;
                                        }
                                        const nextCanonical = formatQuizQueueText(
                                            parsed.hold,
                                            parsed.current,
                                            parsed.queue,
                                            parsed.suffix ?? '',
                                        );
                                        quizDraft.setDraft(value, nextCanonical, true);
                                        setQuizPaneErrorBorder(false);
                                        actions.previewColdClearQueueComment(
                                            buildPreviewPayloadFromParsed(parsed, currentQueueState, false),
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
                                        quizDraft.clear();
                                        setQuizPaneErrorBorder(false);
                                        const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
                                        actions.previewColdClearQueueComment(payload);
                                        const input = event.target as HTMLInputElement;
                                        input.value = formatQuizQueueText(
                                            payload.hold,
                                            payload.current,
                                            payload.queue,
                                            payload.suffix ?? '',
                                        );
                                        flashQueuePanes(QUIZ_FLASH_SELECTORS);
                                        notifyAppliedQueue({ ...parsed, ...payload });
                                    }}
                                    onkeydown={(event: KeyboardEvent) => {
                                        if (event.key !== 'Enter') return;
                                        event.preventDefault();
                                        const input = event.target as HTMLInputElement;
                                        const parsed = parseFlexibleQueueInput(input.value);
                                        if (parsed === null) {
                                            setQuizPaneErrorBorder(true);
                                            showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                            return;
                                        }
                                        quizDraft.clear();
                                        setQuizPaneErrorBorder(false);
                                        const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
                                        actions.previewColdClearQueueComment(payload);
                                        input.value = formatQuizQueueText(
                                            payload.hold,
                                            payload.current,
                                            payload.queue,
                                            payload.suffix ?? '',
                                        );
                                        flashQueuePanes(QUIZ_FLASH_SELECTORS);
                                        notifyAppliedQueue({ ...parsed, ...payload });
                                    }}
                                    onchange={(event: Event) => {
                                        const input = event.target as HTMLInputElement;
                                        const parsed = parseFlexibleQueueInput(input.value);
                                        if (parsed === null) {
                                            setQuizPaneErrorBorder(true);
                                            showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                            return;
                                        }
                                        quizDraft.clear();
                                        setQuizPaneErrorBorder(false);
                                        const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
                                        actions.previewColdClearQueueComment(payload);
                                        input.value = formatQuizQueueText(
                                            payload.hold,
                                            payload.current,
                                            payload.queue,
                                            payload.suffix ?? '',
                                        );
                                    }}
                                    style={quizInputStyle}
                                />
                            </div>
                            : <div key="piece-queue-slots-row" style={style({ display: 'flex', gap: px(8) })}>
                                <div
                                    key="piece-queue-hold-pane"
                                    datatest="pane-piece-queue-hold"
                                    onclick={() => setFocus('hold')}
                                    style={paneStyle('hold', '1')}
                                >
                                    <p style={style({
                                        fontSize: px(11),
                                        fontWeight: '700',
                                        margin: `0 0 ${px(4)} 0`,
                                    })}>
                                        {i18n.PieceQueue.HoldLabel()}
                                    </p>
                                    <input
                                        datatest="input-piece-queue-hold"
                                        type="text"
                                        maxlength={1}
                                        value={currentQueueState.hold === null
                                            ? '' : pieceQueuePieceToChar(currentQueueState.hold)}
                                        onfocus={() => setFocus('hold')}
                                        onpaste={(event: ClipboardEvent) => {
                                            handleSlotPaste({
                                                event,
                                                currentQueueState,
                                                target: 'hold',
                                                previewQueue: actions.previewColdClearQueueComment,
                                                flashSelectors: SLOT_FLASH_SELECTORS,
                                            });
                                        }}
                                        onchange={(event: Event) => {
                                            const value = (event.target as HTMLInputElement).value;
                                            const parsed = parsePieceHoldText(value);
                                            if (parsed === undefined) {
                                                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                return;
                                            }
                                            updateQueue(queue => ({ ...queue, hold: parsed }));
                                        }}
                                        style={inputStyle}
                                    />
                                </div>
                                <div
                                    key="piece-queue-current-pane"
                                    datatest="pane-piece-queue-current"
                                    onclick={() => setFocus('current')}
                                    style={paneStyle('current', '1')}
                                >
                                    <p style={style({
                                        fontSize: px(11),
                                        fontWeight: '700',
                                        margin: `0 0 ${px(4)} 0`,
                                    })}>
                                        {i18n.PieceQueue.CurrentLabel()}
                                    </p>
                                    <input
                                        datatest="input-piece-queue-current"
                                        type="text"
                                        maxlength={1}
                                        placeholder={i18n.PieceQueue.CurrentEmpty()}
                                        value={currentQueueState.current === null
                                            ? '' : pieceQueuePieceToChar(currentQueueState.current)}
                                        onfocus={() => setFocus('current')}
                                        onpaste={(event: ClipboardEvent) => {
                                            handleSlotPaste({
                                                event,
                                                currentQueueState,
                                                target: 'current',
                                                previewQueue: actions.previewColdClearQueueComment,
                                                flashSelectors: SLOT_FLASH_SELECTORS,
                                            });
                                        }}
                                        onchange={(event: Event) => {
                                            const value = (event.target as HTMLInputElement).value;
                                            const parsed = parsePieceHoldText(value);
                                            if (parsed === undefined) {
                                                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                return;
                                            }
                                            updateQueue(queue => ({ ...queue, current: parsed }), true);
                                        }}
                                        style={inputStyle}
                                    />
                                </div>
                                <div
                                    key="piece-queue-next-pane"
                                    datatest="pane-piece-queue-next"
                                    onclick={() => setFocus('next')}
                                    style={paneStyle('next', '2')}
                                >
                                    <p style={style({
                                        fontSize: px(11),
                                        fontWeight: '700',
                                        margin: `0 0 ${px(4)} 0`,
                                    })}>
                                        {i18n.PieceQueue.NextLabel()}
                                    </p>
                                    <input
                                        datatest="input-piece-queue-next"
                                        type="text"
                                        value={pieceQueueToText(currentQueueState.queue)}
                                        onfocus={() => setFocus('next')}
                                        onpaste={(event: ClipboardEvent) => {
                                            handleSlotPaste({
                                                event,
                                                currentQueueState,
                                                target: 'next',
                                                previewQueue: actions.previewColdClearQueueComment,
                                                flashSelectors: SLOT_FLASH_SELECTORS,
                                            });
                                        }}
                                        onchange={(event: Event) => {
                                            const value = (event.target as HTMLInputElement).value;
                                            const structured = parseStructuredQueueInput(value);
                                            if (structured !== null) {
                                                const payload = buildPreviewPayloadFromParsed(
                                                    structured,
                                                    currentQueueState,
                                                );
                                                actions.previewColdClearQueueComment(payload);
                                                flashQueuePanes(SLOT_FLASH_SELECTORS);
                                                notifyAppliedQueue({ ...structured, ...payload });
                                                return;
                                            }
                                            const parsed = parsePieceQueueText(value);
                                            if (parsed === null) {
                                                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                                                return;
                                            }
                                            updateQueue(queue => ({ ...queue, queue: parsed }));
                                        }}
                                        style={inputStyle}
                                    />
                                </div>
                            </div>}

                        <div style={style({
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: px(6),
                            marginTop: px(10),
                        })}>
                            {PIECE_QUEUE_ORDER.map(piece => <button
                                key={`btn-piece-queue-add-${pieceQueuePieceToChar(piece)}`}
                                datatest={`btn-piece-queue-add-${pieceQueuePieceToChar(piece)}`}
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    quizDraft.clear();
                                    updateQueue((queue) => {
                                        if (isQuizMode) {
                                            return { ...queue, queue: queue.queue.concat(piece) };
                                        }
                                        switch (focusTarget) {
                                        case 'hold':
                                            return { ...queue, hold: piece };
                                        case 'current':
                                            return { ...queue, current: piece };
                                        default:
                                            return { ...queue, queue: queue.queue.concat(piece) };
                                        }
                                    }, !isQuizMode && focusTarget === 'current');
                                }}
                                style={pieceButtonStyle}
                            >{pieceQueuePieceToChar(piece)}</button>)}
                            <button
                                key="btn-piece-queue-clear"
                                datatest="btn-piece-queue-clear"
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    quizDraft.clear();
                                    if (isQuizMode) {
                                        updateQueue(
                                            queue => ({ ...queue, hold: null, current: null, queue: [] }),
                                            true,
                                            '',
                                        );
                                        return;
                                    }
                                    updateQueue((queue) => {
                                        switch (focusTarget) {
                                        case 'hold':
                                            return { ...queue, hold: null };
                                        case 'current':
                                            return { ...queue, current: null };
                                        default:
                                            return { ...queue, queue: [] };
                                        }
                                    }, focusTarget === 'current');
                                }}
                                style={pieceButtonStyle}
                            >{i18n.ColdClear.QueueClearLabel()}</button>
                            <button
                                key="btn-piece-queue-one-bag"
                                datatest="btn-piece-queue-one-bag"
                                disabled={!isQuizMode && renderedFocusTarget !== 'next'}
                                onclick={(event: MouseEvent) => {
                                    event.preventDefault();
                                    quizDraft.clear();
                                    actions.appendColdClearOneBagToComment();
                                }}
                                style={pieceButtonStyle}
                            >{i18n.ColdClear.OneBagAddShortLabel()}</button>
                        </div>
                    </div>}
            </div>
        </div>
    );
};
