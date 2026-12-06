import { ColdClearMenuQueueState } from '../../actions/cold_clear';
import { copyTextToClipboard } from '../../lib/clipboard_copy';
import { Piece } from '../../lib/enums';
import {
    formatQuizQueueText,
    hasAnyQueuePiece,
    ParsedFlexibleQueueInput,
    parseFlexibleQueueInput,
    parsePieceHoldText,
    parsePieceQueueText,
    parseStructuredQueueInput,
    pieceQueuePieceToChar,
    pieceQueueToText,
} from '../../lib/piece_queue';
import { showToast } from '../../lib/toast';
import { i18n } from '../../locales/keys';

export type QueueSlotTarget = 'hold' | 'current' | 'next';

export interface PreviewQueueCommentPayload {
    hold: Piece | null;
    current: Piece | null;
    queue: Piece[];
    b2b: boolean | number;
    combo: number;
    suffix?: string;
    syncCurrentPiece?: boolean;
}

export interface QuizInputDraftController {
    getDisplayValue: (canonical: string) => string;
    hasError: () => boolean;
    setDraft: (value: string, canonical: string, valid: boolean) => void;
    clear: () => void;
}

export const createQuizInputDraftController = (): QuizInputDraftController => {
    let draftText: string | null = null;
    let lastCanonical = '';
    let error = false;

    return {
        getDisplayValue: (canonical: string) => {
            if (draftText !== null && canonical === lastCanonical) {
                return draftText;
            }
            draftText = null;
            lastCanonical = canonical;
            error = false;
            return canonical;
        },
        hasError: () => error,
        setDraft: (value: string, canonical: string, valid: boolean) => {
            draftText = value;
            lastCanonical = canonical;
            error = !valid;
        },
        clear: () => {
            draftText = null;
            error = false;
        },
    };
};

export const buildPreviewPayloadFromParsed = (
    parsed: ParsedFlexibleQueueInput,
    currentQueueState: ColdClearMenuQueueState | null,
    promoteEmptyCurrent = true,
): PreviewQueueCommentPayload => {
    const shouldPromote = promoteEmptyCurrent && parsed.current === null && parsed.queue.length > 0;
    return {
        hold: parsed.hold,
        current: shouldPromote ? parsed.queue[0] : parsed.current,
        queue: shouldPromote ? parsed.queue.slice(1) : parsed.queue,
        b2b: parsed.b2bLevel !== undefined ? parsed.b2bLevel : (currentQueueState?.b2bLevel ?? 0),
        combo: parsed.combo !== undefined ? parsed.combo : (currentQueueState?.combo ?? 0),
        suffix: parsed.suffix ?? '',
        syncCurrentPiece: true,
    };
};

export const flashQueuePanes = (selectors: string[]) => {
    for (const selector of selectors) {
        const el = document.querySelector(selector) as HTMLElement | null;
        if (!el) continue;
        const previousTransition = el.style.transition;
        const previousBoxShadow = el.style.boxShadow;
        el.style.transition = 'box-shadow 180ms ease';
        el.style.boxShadow = '0 0 0 3px rgba(25, 118, 210, 0.35)';
        setTimeout(() => {
            el.style.boxShadow = previousBoxShadow;
            el.style.transition = previousTransition;
        }, 420);
    }
};

export const notifyAppliedQueue = (parsed: ParsedFlexibleQueueInput) => {
    if (!hasAnyQueuePiece(parsed)) {
        showToast(i18n.PieceQueue.ClearedToast(), 1500);
        return;
    }
    const summary = formatQuizQueueText(parsed.hold, parsed.current, parsed.queue, parsed.suffix);
    showToast(i18n.PieceQueue.AppliedToast(summary), 2000);
};

export const handleSlotPaste = ({
    event,
    target,
    currentQueueState,
    previewQueue,
    flashSelectors,
}: {
    event: ClipboardEvent;
    target: QueueSlotTarget;
    currentQueueState: ColdClearMenuQueueState | null;
    previewQueue: (payload: PreviewQueueCommentPayload) => void;
    flashSelectors: string[];
}): boolean => {
    if (currentQueueState === null) {
        return false;
    }
    const pasted = event.clipboardData?.getData('text') ?? '';
    if (pasted.length === 0) {
        return false;
    }

    const structured = parseStructuredQueueInput(pasted);
    if (structured !== null) {
        event.preventDefault();
        const payload = buildPreviewPayloadFromParsed(structured, currentQueueState);
        previewQueue(payload);
        flashQueuePanes(flashSelectors);
        notifyAppliedQueue({ ...structured, ...payload });
        return true;
    }

    if (target === 'next') {
        const input = event.target as HTMLInputElement;
        const currentValue = input.value;
        const start = input.selectionStart ?? currentValue.length;
        const end = input.selectionEnd ?? currentValue.length;
        const nextRaw = `${currentValue.slice(0, start)}${pasted}${currentValue.slice(end)}`;
        const parsedQueue = parsePieceQueueText(nextRaw);
        if (parsedQueue === null) {
            event.preventDefault();
            showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
            return true;
        }
        event.preventDefault();
        previewQueue({
            hold: currentQueueState.hold,
            current: currentQueueState.current,
            queue: parsedQueue,
            b2b: currentQueueState.b2bLevel,
            combo: currentQueueState.combo,
        });
        input.value = pieceQueueToText(parsedQueue);
        return true;
    }

    const parsedSingle = parsePieceHoldText(pasted);
    if (parsedSingle === undefined) {
        event.preventDefault();
        showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
        return true;
    }
    event.preventDefault();
    previewQueue({
        hold: target === 'hold' ? parsedSingle : currentQueueState.hold,
        current: target === 'current' ? parsedSingle : currentQueueState.current,
        queue: currentQueueState.queue,
        b2b: currentQueueState.b2bLevel,
        combo: currentQueueState.combo,
        syncCurrentPiece: target === 'current',
    });
    return true;
};

export const pasteQueueFromClipboardIntoModal = ({
    currentQueueState,
    previewQueue,
    onSuccess,
    onReadFailure,
    requirePiece = false,
}: {
    currentQueueState: ColdClearMenuQueueState | null;
    previewQueue: (payload: PreviewQueueCommentPayload) => void;
    onSuccess?: (parsed: ParsedFlexibleQueueInput) => void;
    onReadFailure?: () => void;
    requirePiece?: boolean;
}) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.readText) {
        showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500);
        onReadFailure?.();
        return;
    }

    navigator.clipboard.readText().then((text) => {
        const parsed = parseFlexibleQueueInput(text);
        if (parsed === null || (requirePiece && !hasAnyQueuePiece(parsed))) {
            showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
            return;
        }
        const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
        previewQueue(payload);
        notifyAppliedQueue({ ...parsed, ...payload });
        onSuccess?.({ ...parsed, ...payload });
    }).catch(() => {
        showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500);
        onReadFailure?.();
    });
};

export interface QuizPieceInsertResult {
    text: string;
    cursor: number;
    payload: PreviewQueueCommentPayload | null;
    isDraft: boolean;
}

const QUIZ_BRACKET_STRUCTURE_REGEX = /^(\s*(?:#Q=\s*)?)\[([^\]]*)\](\s*)\(([^)]*)\)([\s\S]*)$/i;
const QUIZ_PIECE_CHAR_REGEX = /[IOTLJSZ]/gi;

interface QuizBracketPositions {
    holdOpen: number;
    holdClose: number;
    currentOpen: number;
    currentClose: number;
    nextStart: number;
    nextEnd: number;
}

const locateQuizBracketPositions = (value: string): QuizBracketPositions | null => {
    const match = QUIZ_BRACKET_STRUCTURE_REGEX.exec(value);
    if (!match) {
        return null;
    }
    const holdOpen = match[1].length;
    const holdClose = holdOpen + 1 + match[2].length;
    const currentOpen = holdClose + 1 + match[3].length;
    const currentClose = currentOpen + 1 + match[4].length;
    const nextStart = currentClose + 1;
    const semiIndex = match[5].indexOf(';');
    const nextEnd = semiIndex === -1 ? value.length : nextStart + semiIndex;
    return { holdOpen, holdClose, currentOpen, currentClose, nextStart, nextEnd };
};

const countQueuePieceChars = (segment: string): number => {
    const matches = segment.match(QUIZ_PIECE_CHAR_REGEX);
    return matches ? matches.length : 0;
};

const canonicalNextStartOffset = (hold: Piece | null, current: Piece | null): number => (
    7 + (hold !== null ? 1 : 0) + (current !== null ? 1 : 0)
);

export const resolveQuizInitialCursor = (value: string, focus: QueueSlotTarget): number => {
    if (value.trim() === '') {
        return value.length;
    }
    const pos = locateQuizBracketPositions(value);
    if (pos === null) {
        return value.length;
    }
    switch (focus) {
    case 'hold':
        return pos.holdClose;
    case 'current':
        return pos.currentClose;
    default:
        return pos.nextEnd;
    }
};

export const applyPieceToQuizInput = ({
    value,
    selectionStart,
    selectionEnd,
    piece,
    currentQueueState,
}: {
    value: string;
    selectionStart: number | null;
    selectionEnd: number | null;
    piece: Piece;
    currentQueueState: ColdClearMenuQueueState;
}): QuizPieceInsertResult => {
    const len = value.length;
    const rawStart = selectionStart === null ? len : Math.max(0, Math.min(len, selectionStart));
    const rawEnd = selectionEnd === null ? rawStart : Math.max(rawStart, Math.min(len, selectionEnd));
    const pieceChar = pieceQueuePieceToChar(piece);

    const buildPayload = (
        hold: Piece | null,
        current: Piece | null,
        queue: Piece[],
        suffix: string,
        syncCurrentPiece: boolean,
        b2bLevel?: number,
        combo?: number,
    ): PreviewQueueCommentPayload => ({
        hold,
        current,
        queue,
        suffix,
        syncCurrentPiece,
        b2b: b2bLevel !== undefined ? b2bLevel : currentQueueState.b2bLevel,
        combo: combo !== undefined ? combo : currentQueueState.combo,
    });

    // Empty input (or whole-text replacement): first piece fills CURRENT, then caret lands at NEXT.
    if (value.trim() === '' || (rawStart === 0 && rawEnd === len && len > 0)) {
        const text = formatQuizQueueText(null, piece, [], '');
        return {
            text,
            cursor: text.length,
            payload: buildPayload(null, piece, [], '', true),
            isDraft: false,
        };
    }

    const pos = locateQuizBracketPositions(value);
    if (pos !== null) {
        // Inside [...] (HOLD): set or replace the single HOLD piece.
        if (rawStart > pos.holdOpen && rawEnd <= pos.holdClose) {
            const candidate = `${value.slice(0, pos.holdOpen + 1)}${pieceChar}${value.slice(pos.holdClose)}`;
            const parsed = parseFlexibleQueueInput(candidate);
            if (parsed !== null) {
                const suffix = parsed.suffix ?? '';
                const text = formatQuizQueueText(parsed.hold, parsed.current, parsed.queue, suffix);
                return {
                    text,
                    cursor: 5,
                    payload: buildPayload(
                        parsed.hold, parsed.current, parsed.queue, suffix, false, parsed.b2bLevel, parsed.combo,
                    ),
                    isDraft: false,
                };
            }
            return {
                text: candidate,
                cursor: pos.holdOpen + 2,
                payload: null,
                isDraft: true,
            };
        }

        // Inside (...) (CURRENT): set or replace the single CURRENT piece and sync board spawn.
        if (rawStart > pos.currentOpen && rawEnd <= pos.currentClose) {
            const candidate = `${value.slice(0, pos.currentOpen + 1)}${pieceChar}${value.slice(pos.currentClose)}`;
            const parsed = parseFlexibleQueueInput(candidate);
            if (parsed !== null) {
                const suffix = parsed.suffix ?? '';
                const text = formatQuizQueueText(parsed.hold, parsed.current, parsed.queue, suffix);
                const cursor = 7 + (parsed.hold !== null ? 1 : 0);
                return {
                    text,
                    cursor,
                    payload: buildPayload(
                        parsed.hold, parsed.current, parsed.queue, suffix, true, parsed.b2bLevel, parsed.combo,
                    ),
                    isDraft: false,
                };
            }
            return {
                text: candidate,
                cursor: pos.currentOpen + 2,
                payload: null,
                isDraft: true,
            };
        }

        // Inside NEXT (after `)` and up to `;` or end): insert or replace at cursor position.
        if (rawStart >= pos.nextStart && rawEnd <= pos.nextEnd) {
            const candidate = `${value.slice(0, rawStart)}${pieceChar}${value.slice(rawEnd)}`;
            const parsed = parseFlexibleQueueInput(candidate);
            if (parsed !== null) {
                const suffix = parsed.suffix ?? '';
                const text = formatQuizQueueText(parsed.hold, parsed.current, parsed.queue, suffix);
                const prefixPieces = countQueuePieceChars(value.slice(pos.nextStart, rawStart));
                const cursor = canonicalNextStartOffset(parsed.hold, parsed.current) + prefixPieces + 1;
                return {
                    text,
                    cursor,
                    payload: buildPayload(
                        parsed.hold, parsed.current, parsed.queue, suffix, false, parsed.b2bLevel, parsed.combo,
                    ),
                    isDraft: false,
                };
            }
            return {
                text: candidate,
                cursor: rawStart + 1,
                payload: null,
                isDraft: true,
            };
        }

        // Outside the editable slots (e.g. `#Q=`, between `]` and `(`, after `;`, or cross-slot selection):
        // append to NEXT without breaking quiz syntax.
        const existingParsed = parseFlexibleQueueInput(value);
        const hold = existingParsed !== null ? existingParsed.hold : currentQueueState.hold;
        const current = existingParsed !== null ? existingParsed.current : currentQueueState.current;
        const queue = (existingParsed !== null ? existingParsed.queue : currentQueueState.queue).concat(piece);
        const suffix = existingParsed !== null ? (existingParsed.suffix ?? '') : (currentQueueState.suffix ?? '');
        const text = formatQuizQueueText(hold, current, queue, suffix);
        return {
            text,
            cursor: canonicalNextStartOffset(hold, current) + queue.length,
            payload: buildPayload(
                hold,
                current,
                queue,
                suffix,
                false,
                existingParsed?.b2bLevel,
                existingParsed?.combo,
            ),
            isDraft: false,
        };
    }

    // Non-bracket draft (bare sequence like `IOL`, `H:NEXT`, or incomplete `#Q=[](`): insert at cursor.
    const nextRaw = `${value.slice(0, rawStart)}${pieceChar}${value.slice(rawEnd)}`;
    const parsed = parseFlexibleQueueInput(nextRaw);
    if (parsed !== null) {
        const suffix = parsed.suffix ?? '';
        return {
            text: nextRaw,
            cursor: rawStart + 1,
            payload: buildPayload(
                parsed.hold,
                parsed.current,
                parsed.queue,
                suffix,
                parsed.current !== currentQueueState.current,
                parsed.b2bLevel,
                parsed.combo,
            ),
            isDraft: true,
        };
    }
    return {
        text: nextRaw,
        cursor: rawStart + 1,
        payload: null,
        isDraft: true,
    };
};

export interface QuizInputController {
    getDisplayValue: (canonical: string) => string;
    hasError: () => boolean;
    clearAll: () => void;
    resetCursor: () => void;
    onBlur: () => void;
    syncPendingCursor: (element: HTMLInputElement) => void;
    focusInput: (
        inputSelector: string,
        target?: QueueSlotTarget,
        options?: { preventScroll?: boolean },
    ) => void;
    handleInput: (params: {
        event: Event;
        canonicalQuizText: string;
        currentQueueState: ColdClearMenuQueueState | null;
        previewQueue: (payload: PreviewQueueCommentPayload) => void;
        setErrorBorder: (hasError: boolean) => void;
    }) => void;
    handlePaste: (params: {
        event: ClipboardEvent;
        currentQueueState: ColdClearMenuQueueState | null;
        previewQueue: (payload: PreviewQueueCommentPayload) => void;
        setErrorBorder: (hasError: boolean) => void;
        flashSelectors: string[];
    }) => void;
    handleKeyDown: (params: {
        event: KeyboardEvent;
        currentQueueState: ColdClearMenuQueueState | null;
        previewQueue: (payload: PreviewQueueCommentPayload) => void;
        setErrorBorder: (hasError: boolean) => void;
        flashSelectors: string[];
    }) => void;
    handleChange: (params: {
        event: Event;
        currentQueueState: ColdClearMenuQueueState | null;
        previewQueue: (payload: PreviewQueueCommentPayload) => void;
        setErrorBorder: (hasError: boolean) => void;
    }) => void;
    insertPiece: (params: {
        inputSelector: string;
        piece: Piece;
        currentQueueState: ColdClearMenuQueueState | null;
        canonicalQuizText: string;
        fallbackDisplayValue: string;
        previewQueue: (payload: PreviewQueueCommentPayload) => void;
        setErrorBorder: (hasError: boolean) => void;
    }) => void;
}

export const createQuizInputController = (): QuizInputController => {
    const draft = createQuizInputDraftController();
    let unfocusedCursor: { value: string; cursor: number } | null = null;
    let pendingCursor: { value: string; cursor: number } | null = null;

    const resetCursor = () => {
        unfocusedCursor = null;
        pendingCursor = null;
    };

    const clearAll = () => {
        draft.clear();
        resetCursor();
    };

    return {
        resetCursor,
        clearAll,
        getDisplayValue: canonical => draft.getDisplayValue(canonical),
        hasError: () => draft.hasError(),
        onBlur: () => {
            pendingCursor = null;
        },
        syncPendingCursor: (element: HTMLInputElement) => {
            if (pendingCursor !== null && element.value === pendingCursor.value) {
                const { cursor } = pendingCursor;
                pendingCursor = null;
                if (document.activeElement === element) {
                    element.setSelectionRange(cursor, cursor);
                }
            }
        },
        focusInput: (inputSelector, target = 'next', options) => {
            const input = document.querySelector(inputSelector) as HTMLInputElement | null;
            if (!input || input.disabled) {
                return;
            }
            resetCursor();
            input.focus(options);
            const cursor = resolveQuizInitialCursor(input.value, target);
            input.setSelectionRange(cursor, cursor);
        },
        handleInput: ({ event, canonicalQuizText, currentQueueState, previewQueue, setErrorBorder }) => {
            resetCursor();
            const value = (event.target as HTMLInputElement).value;
            const parsed = parseFlexibleQueueInput(value);
            if (parsed === null) {
                draft.setDraft(value, canonicalQuizText, false);
                setErrorBorder(true);
                return;
            }
            const nextCanonical = formatQuizQueueText(
                parsed.hold,
                parsed.current,
                parsed.queue,
                parsed.suffix ?? '',
            );
            draft.setDraft(value, nextCanonical, true);
            setErrorBorder(false);
            previewQueue(buildPreviewPayloadFromParsed(parsed, currentQueueState, false));
        },
        handlePaste: ({ event, currentQueueState, previewQueue, setErrorBorder, flashSelectors }) => {
            const pasted = event.clipboardData?.getData('text') ?? '';
            if (pasted.length === 0) {
                return;
            }
            const parsed = parseFlexibleQueueInput(pasted);
            if (parsed === null) {
                return;
            }
            event.preventDefault();
            clearAll();
            setErrorBorder(false);
            const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
            previewQueue(payload);
            const input = event.target as HTMLInputElement;
            input.value = formatQuizQueueText(
                payload.hold,
                payload.current,
                payload.queue,
                payload.suffix ?? '',
            );
            flashQueuePanes(flashSelectors);
            notifyAppliedQueue({ ...parsed, ...payload });
        },
        handleKeyDown: ({ event, currentQueueState, previewQueue, setErrorBorder, flashSelectors }) => {
            if (event.key !== 'Enter') {
                return;
            }
            event.preventDefault();
            const input = event.target as HTMLInputElement;
            const parsed = parseFlexibleQueueInput(input.value);
            if (parsed === null) {
                setErrorBorder(true);
                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                return;
            }
            clearAll();
            setErrorBorder(false);
            const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
            previewQueue(payload);
            input.value = formatQuizQueueText(
                payload.hold,
                payload.current,
                payload.queue,
                payload.suffix ?? '',
            );
            flashQueuePanes(flashSelectors);
            notifyAppliedQueue({ ...parsed, ...payload });
        },
        handleChange: ({ event, currentQueueState, previewQueue, setErrorBorder }) => {
            const input = event.target as HTMLInputElement;
            const parsed = parseFlexibleQueueInput(input.value);
            if (parsed === null) {
                setErrorBorder(true);
                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                return;
            }
            clearAll();
            setErrorBorder(false);
            const payload = buildPreviewPayloadFromParsed(parsed, currentQueueState);
            previewQueue(payload);
            input.value = formatQuizQueueText(
                payload.hold,
                payload.current,
                payload.queue,
                payload.suffix ?? '',
            );
        },
        insertPiece: ({
            inputSelector,
            piece,
            currentQueueState,
            canonicalQuizText,
            fallbackDisplayValue,
            previewQueue,
            setErrorBorder,
        }) => {
            if (currentQueueState === null) {
                return;
            }
            const input = document.querySelector(inputSelector) as HTMLInputElement | null;
            const currentValue = input ? input.value : fallbackDisplayValue;
            const isInputFocused = input !== null && document.activeElement === input;
            const useUnfocusedCursor = !isInputFocused
                && unfocusedCursor !== null
                && unfocusedCursor.value === currentValue;
            const selectionStart = useUnfocusedCursor
                ? unfocusedCursor!.cursor
                : (input ? input.selectionStart : currentValue.length);
            const selectionEnd = useUnfocusedCursor
                ? unfocusedCursor!.cursor
                : (input ? input.selectionEnd : currentValue.length);

            const result = applyPieceToQuizInput({
                piece,
                currentQueueState,
                selectionStart,
                selectionEnd,
                value: currentValue,
            });

            if (result.payload !== null) {
                const nextCanonical = formatQuizQueueText(
                    result.payload.hold,
                    result.payload.current,
                    result.payload.queue,
                    result.payload.suffix ?? '',
                );
                if (result.isDraft) {
                    draft.setDraft(result.text, nextCanonical, true);
                } else {
                    draft.clear();
                }
                setErrorBorder(false);
                previewQueue(result.payload);
            } else {
                draft.setDraft(result.text, canonicalQuizText, false);
                setErrorBorder(true);
            }

            if (input) {
                const valueChanged = input.value !== result.text;
                if (valueChanged) {
                    input.value = result.text;
                }
                if (document.activeElement === input) {
                    unfocusedCursor = null;
                    pendingCursor = valueChanged
                        ? { value: result.text, cursor: result.cursor }
                        : null;
                    input.setSelectionRange(result.cursor, result.cursor);
                } else {
                    pendingCursor = null;
                    unfocusedCursor = { value: result.text, cursor: result.cursor };
                }
            }
        },
    };
};

export const copyQuizQueueToClipboard = (currentQueueState: ColdClearMenuQueueState | null) => {
    if (currentQueueState === null) {
        return;
    }
    const quizText = formatQuizQueueText(
        currentQueueState.hold,
        currentQueueState.current,
        currentQueueState.queue,
        currentQueueState.suffix ?? '',
    );
    if (quizText === '') {
        return;
    }
    copyTextToClipboard(quizText).then((copied) => {
        showToast(copied ? i18n.PieceQueue.CopiedToast() : i18n.PieceQueue.CopyFailedToast(), 1500);
    });
};
