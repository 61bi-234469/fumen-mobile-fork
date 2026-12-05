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
