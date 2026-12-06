/** @jest-environment jsdom */

import { Piece } from '../../../lib/enums';
import {
    applyPieceToQuizInput,
    createQuizInputController,
    createQuizInputDraftController,
    handleSlotPaste,
    pasteQueueFromClipboardIntoModal,
    resolveQuizInitialCursor,
} from '../piece_queue_helpers';

const showToastMock = jest.fn();
jest.mock('../../../lib/toast', () => ({
    showToast: (...args: any[]) => showToastMock(...args),
}));

const createQueueState = (overrides: Partial<{
    hold: Piece | null;
    current: Piece | null;
    queue: Piece[];
    b2b: boolean;
    b2bLevel: number;
    combo: number;
    score: number | null;
    suffix?: string;
}> = {}) => ({
    pageIndex: 0,
    hold: null,
    current: Piece.T,
    queue: [Piece.I, Piece.O],
    b2b: false,
    b2bLevel: 0,
    combo: 0,
    score: null,
    ...overrides,
});

const createPasteEvent = (text: string, target?: HTMLInputElement) => {
    const preventDefault = jest.fn();
    return {
        preventDefault,
        clipboardData: {
            getData: (type: string) => (type === 'text' ? text : ''),
        },
        target: target ?? document.createElement('input'),
    } as unknown as ClipboardEvent & { preventDefault: jest.Mock };
};

describe('piece_queue_helpers', () => {
    beforeEach(() => {
        showToastMock.mockClear();
    });

    test('smart paste unpacks #Q= pasted into HOLD or CURRENT without truncation', () => {
        const previewQueue = jest.fn();
        const event = createPasteEvent('#Q=[S](J)IOLTZ');

        const handled = handleSlotPaste({
            event,
            previewQueue,
            target: 'hold',
            currentQueueState: createQueueState({ b2bLevel: 2, combo: 1 }),
            flashSelectors: [],
        });

        expect(handled).toBe(true);
        expect(event.preventDefault).toHaveBeenCalled();
        expect(previewQueue).toHaveBeenCalledWith({
            hold: Piece.S,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L, Piece.T, Piece.Z],
            b2b: 2,
            combo: 1,
            suffix: '',
            syncCurrentPiece: true,
        });
    });

    test('smart paste keeps bare piece sequences scoped to NEXT and cleans separators', () => {
        const previewQueue = jest.fn();
        const input = document.createElement('input');
        input.value = 'IO';
        input.setSelectionRange(0, 2);
        const event = createPasteEvent('J, L, S, Z', input);

        handleSlotPaste({
            event,
            previewQueue,
            target: 'next',
            currentQueueState: createQueueState({ hold: Piece.T, current: Piece.O }),
            flashSelectors: [],
        });

        expect(event.preventDefault).toHaveBeenCalled();
        expect(previewQueue).toHaveBeenCalledWith({
            hold: Piece.T,
            current: Piece.O,
            queue: [Piece.J, Piece.L, Piece.S, Piece.Z],
            b2b: 0,
            combo: 0,
        });
        expect(input.value).toBe('JLSZ');
    });

    test('smart paste shows feedback when pasting invalid text into a slot', () => {
        const previewQueue = jest.fn();
        const event = createPasteEvent('not-a-queue');

        handleSlotPaste({
            event,
            previewQueue,
            target: 'current',
            currentQueueState: createQueueState(),
            flashSelectors: [],
        });

        expect(event.preventDefault).toHaveBeenCalled();
        expect(previewQueue).not.toHaveBeenCalled();
        expect(showToastMock).toHaveBeenCalledTimes(1);
    });

    test('quiz draft controller keeps user draft while typing and resets on external change', () => {
        const controller = createQuizInputDraftController();

        expect(controller.getDisplayValue('#Q=[](J)IO')).toBe('#Q=[](J)IO');
        controller.setDraft('#q=[](j)io', '#Q=[](J)IO', true);
        expect(controller.getDisplayValue('#Q=[](J)IO')).toBe('#q=[](j)io');
        expect(controller.hasError()).toBe(false);

        controller.setDraft('#Q=[](', '#Q=[](J)IO', false);
        expect(controller.getDisplayValue('#Q=[](J)IO')).toBe('#Q=[](');
        expect(controller.hasError()).toBe(true);

        // External button update changes canonical text and clears the stale draft.
        expect(controller.getDisplayValue('#Q=[](J)IOZ')).toBe('#Q=[](J)IOZ');
        expect(controller.hasError()).toBe(false);
    });

    test('clipboard paste applies parsed queue and calls onReadFailure when clipboard read fails', async () => {
        const previewQueue = jest.fn();
        const onSuccess = jest.fn();
        const onReadFailure = jest.fn();

        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { readText: jest.fn().mockResolvedValue('b2b=3 combo=2 | #Q=[T](J)IOL') },
        });

        pasteQueueFromClipboardIntoModal({
            previewQueue,
            onSuccess,
            onReadFailure,
            currentQueueState: createQueueState(),
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(previewQueue).toHaveBeenCalledWith({
            hold: Piece.T,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L],
            b2b: 3,
            combo: 2,
            suffix: '',
            syncCurrentPiece: true,
        });
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(onReadFailure).not.toHaveBeenCalled();

        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { readText: jest.fn().mockRejectedValue(new Error('denied')) },
        });
        pasteQueueFromClipboardIntoModal({
            previewQueue,
            onReadFailure,
            currentQueueState: createQueueState(),
        });
        await Promise.resolve();
        await Promise.resolve();

        expect(onReadFailure).toHaveBeenCalledTimes(1);
    });

    test('promotes leading NEXT piece to current and syncs spawn when loading a queue with empty current', () => {
        const previewQueue = jest.fn();
        const event = createPasteEvent('T:JIOLSTZ');

        handleSlotPaste({
            event,
            previewQueue,
            target: 'next',
            currentQueueState: createQueueState(),
            flashSelectors: [],
        });

        expect(previewQueue).toHaveBeenCalledWith({
            hold: Piece.T,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L, Piece.S, Piece.T, Piece.Z],
            b2b: 0,
            combo: 0,
            suffix: '',
            syncCurrentPiece: true,
        });
    });

    test('quiz cursor insert fills current first when empty, then appends to NEXT', () => {
        const baseState = createQueueState({ hold: null, current: null, queue: [], b2bLevel: 2, combo: 1 });

        const first = applyPieceToQuizInput({
            value: '',
            selectionStart: 0,
            selectionEnd: 0,
            piece: Piece.T,
            currentQueueState: baseState,
        });
        expect(first).toEqual({
            text: '#Q=[](T)',
            cursor: 8,
            isDraft: false,
            payload: {
                hold: null,
                current: Piece.T,
                queue: [],
                b2b: 2,
                combo: 1,
                suffix: '',
                syncCurrentPiece: true,
            },
        });

        const second = applyPieceToQuizInput({
            value: first.text,
            selectionStart: first.cursor,
            selectionEnd: first.cursor,
            piece: Piece.I,
            currentQueueState: { ...baseState, current: Piece.T },
        });
        expect(second).toEqual({
            text: '#Q=[](T)I',
            cursor: 9,
            isDraft: false,
            payload: {
                hold: null,
                current: Piece.T,
                queue: [Piece.I],
                b2b: 2,
                combo: 1,
                suffix: '',
                syncCurrentPiece: false,
            },
        });

        const third = applyPieceToQuizInput({
            value: second.text,
            selectionStart: second.cursor,
            selectionEnd: second.cursor,
            piece: Piece.O,
            currentQueueState: { ...baseState, current: Piece.T, queue: [Piece.I] },
        });
        expect(third.text).toBe('#Q=[](T)IO');
        expect(third.cursor).toBe(10);
        expect(third.payload?.queue).toEqual([Piece.I, Piece.O]);
    });

    test('quiz cursor insert sets or overwrites HOLD and CURRENT at the cursor', () => {
        const state = createQueueState({ hold: null, current: Piece.J, queue: [Piece.I, Piece.O] });

        // Cursor inside empty HOLD: `#Q=[|](J)IO`
        const holdSet = applyPieceToQuizInput({
            value: '#Q=[](J)IO',
            selectionStart: 4,
            selectionEnd: 4,
            piece: Piece.S,
            currentQueueState: state,
        });
        expect(holdSet.text).toBe('#Q=[S](J)IO');
        expect(holdSet.cursor).toBe(5);
        expect(holdSet.payload?.hold).toBe(Piece.S);
        expect(holdSet.payload?.syncCurrentPiece).toBe(false);

        // Cursor inside non-empty HOLD (`#Q=[S|](J)IO`) overwrites HOLD instead of producing 2 chars.
        const holdReplace = applyPieceToQuizInput({
            value: holdSet.text,
            selectionStart: holdSet.cursor,
            selectionEnd: holdSet.cursor,
            piece: Piece.Z,
            currentQueueState: { ...state, hold: Piece.S },
        });
        expect(holdReplace.text).toBe('#Q=[Z](J)IO');
        expect(holdReplace.cursor).toBe(5);
        expect(holdReplace.payload?.hold).toBe(Piece.Z);

        // Cursor inside CURRENT (`#Q=[Z](|J)IO`) overwrites CURRENT and syncs board spawn.
        const currentReplace = applyPieceToQuizInput({
            value: holdReplace.text,
            selectionStart: 7,
            selectionEnd: 7,
            piece: Piece.T,
            currentQueueState: { ...state, hold: Piece.Z },
        });
        expect(currentReplace.text).toBe('#Q=[Z](T)IO');
        expect(currentReplace.cursor).toBe(8);
        expect(currentReplace.payload?.current).toBe(Piece.T);
        expect(currentReplace.payload?.syncCurrentPiece).toBe(true);

        // Empty HOLD + empty CURRENT: `#Q=[](|)IO` -> `#Q=[](T|)IO` (cursor at 7).
        const emptyCurrentSet = applyPieceToQuizInput({
            value: '#Q=[]()IO',
            selectionStart: 6,
            selectionEnd: 6,
            piece: Piece.T,
            currentQueueState: { ...state, current: null },
        });
        expect(emptyCurrentSet.text).toBe('#Q=[](T)IO');
        expect(emptyCurrentSet.cursor).toBe(7);
        expect(emptyCurrentSet.payload?.current).toBe(Piece.T);
        expect(emptyCurrentSet.payload?.syncCurrentPiece).toBe(true);
    });

    test('quiz cursor insert inserts and replaces inside NEXT and preserves suffix', () => {
        const state = createQueueState({ hold: Piece.T, current: Piece.J, queue: [Piece.I, Piece.O, Piece.L] });

        // Insert between I and O: `#Q=[T](J)I|OL` -> `#Q=[T](J)IS|OL`
        const midInsert = applyPieceToQuizInput({
            value: '#Q=[T](J)IOL',
            selectionStart: 10,
            selectionEnd: 10,
            piece: Piece.S,
            currentQueueState: state,
        });
        expect(midInsert.text).toBe('#Q=[T](J)ISOL');
        expect(midInsert.cursor).toBe(11);
        expect(midInsert.payload?.queue).toEqual([Piece.I, Piece.S, Piece.O, Piece.L]);

        // Consecutive insert continues at cursor 11: `#Q=[T](J)IS|OL` -> `#Q=[T](J)ISZ|OL`
        const nextInsert = applyPieceToQuizInput({
            value: midInsert.text,
            selectionStart: midInsert.cursor,
            selectionEnd: midInsert.cursor,
            piece: Piece.Z,
            currentQueueState: { ...state, queue: [Piece.I, Piece.S, Piece.O, Piece.L] },
        });
        expect(nextInsert.text).toBe('#Q=[T](J)ISZOL');
        expect(nextInsert.cursor).toBe(12);

        // Range selection inside NEXT replaces selected pieces: `#Q=[T](J)I|O|L` -> `#Q=[T](J)IS|L`
        const rangeReplace = applyPieceToQuizInput({
            value: '#Q=[T](J)IOL',
            selectionStart: 10,
            selectionEnd: 11,
            piece: Piece.S,
            currentQueueState: state,
        });
        expect(rangeReplace.text).toBe('#Q=[T](J)ISL');
        expect(rangeReplace.cursor).toBe(11);
        expect(rangeReplace.payload?.queue).toEqual([Piece.I, Piece.S, Piece.L]);

        // Insert before trailing quiz suffix keeps `;next` intact.
        const withSuffix = applyPieceToQuizInput({
            value: '#Q=[T](J)IO;next',
            selectionStart: 11,
            selectionEnd: 11,
            piece: Piece.S,
            currentQueueState: { ...state, queue: [Piece.I, Piece.O], suffix: ';next' },
        });
        expect(withSuffix.text).toBe('#Q=[T](J)IOS;next');
        expect(withSuffix.cursor).toBe(12);
        expect(withSuffix.payload?.suffix).toBe(';next');
    });

    test('quiz cursor insert handles full selection, non-editable positions, and drafts safely', () => {
        const state = createQueueState({ hold: Piece.T, current: Piece.J, queue: [Piece.I, Piece.O] });

        // Selecting all text and pressing a piece replaces the whole queue starting at CURRENT.
        const selectAll = applyPieceToQuizInput({
            value: '#Q=[T](J)IO',
            selectionStart: 0,
            selectionEnd: 11,
            piece: Piece.S,
            currentQueueState: state,
        });
        expect(selectAll.text).toBe('#Q=[](S)');
        expect(selectAll.cursor).toBe(8);
        expect(selectAll.payload?.hold).toBeNull();
        expect(selectAll.payload?.current).toBe(Piece.S);
        expect(selectAll.payload?.queue).toEqual([]);
        expect(selectAll.payload?.syncCurrentPiece).toBe(true);

        // Cursor on `#Q=` prefix falls back to appending to NEXT instead of breaking syntax.
        const onPrefix = applyPieceToQuizInput({
            value: '#Q=[T](J)IO;tail',
            selectionStart: 1,
            selectionEnd: 1,
            piece: Piece.Z,
            currentQueueState: { ...state, suffix: ';tail' },
        });
        expect(onPrefix.text).toBe('#Q=[T](J)IOZ;tail');
        expect(onPrefix.cursor).toBe(12);
        expect(onPrefix.payload?.queue).toEqual([Piece.I, Piece.O, Piece.Z]);

        // Bare piece draft inserts at cursor without jumping.
        const bareDraft = applyPieceToQuizInput({
            value: 'IO',
            selectionStart: 1,
            selectionEnd: 1,
            piece: Piece.T,
            currentQueueState: createQueueState({ current: Piece.I, queue: [Piece.O] }),
        });
        expect(bareDraft.text).toBe('ITO');
        expect(bareDraft.cursor).toBe(2);
        expect(bareDraft.isDraft).toBe(true);
        expect(bareDraft.payload?.current).toBe(Piece.I);
        expect(bareDraft.payload?.queue).toEqual([Piece.T, Piece.O]);

        // Incomplete bracket draft inserts character at cursor as an invalid draft.
        const incompleteDraft = applyPieceToQuizInput({
            value: '#Q=[](',
            selectionStart: 6,
            selectionEnd: 6,
            piece: Piece.T,
            currentQueueState: state,
        });
        expect(incompleteDraft.text).toBe('#Q=[](T');
        expect(incompleteDraft.cursor).toBe(7);
        expect(incompleteDraft.isDraft).toBe(true);
        expect(incompleteDraft.payload).toBeNull();
    });

    test('resolveQuizInitialCursor places caret inside matching quiz section', () => {
        expect(resolveQuizInitialCursor('', 'hold')).toBe(0);
        expect(resolveQuizInitialCursor('#Q=[T](J)IO;tail', 'hold')).toBe(5);
        expect(resolveQuizInitialCursor('#Q=[](J)IO;tail', 'hold')).toBe(4);
        expect(resolveQuizInitialCursor('#Q=[T](J)IO;tail', 'current')).toBe(8);
        expect(resolveQuizInitialCursor('#Q=[T](J)IO;tail', 'next')).toBe(11);
    });

    test('createQuizInputController tracks cursor across consecutive inserts even when unfocused', () => {
        const input = document.createElement('input');
        input.setAttribute('datatest', 'input-test-quiz');
        input.value = '';
        document.body.appendChild(input);

        try {
            const controller = createQuizInputController();
            const previewQueue = jest.fn();
            const setErrorBorder = jest.fn();
            let state = createQueueState({ hold: null, current: null, queue: [] });

            // Input is not focused (e.g. AI menu opened without focusing the field):
            // first tap fills CURRENT, next taps insert into NEXT.
            controller.insertPiece({
                previewQueue,
                setErrorBorder,
                inputSelector: '[datatest="input-test-quiz"]',
                piece: Piece.T,
                currentQueueState: state,
                canonicalQuizText: '',
                fallbackDisplayValue: '',
            });
            expect(input.value).toBe('#Q=[](T)');
            expect(previewQueue).toHaveBeenLastCalledWith(expect.objectContaining({
                hold: null,
                current: Piece.T,
                queue: [],
                syncCurrentPiece: true,
            }));

            state = { ...state, current: Piece.T };
            controller.insertPiece({
                previewQueue,
                setErrorBorder,
                inputSelector: '[datatest="input-test-quiz"]',
                piece: Piece.I,
                currentQueueState: state,
                canonicalQuizText: '#Q=[](T)',
                fallbackDisplayValue: '#Q=[](T)',
            });
            expect(input.value).toBe('#Q=[](T)I');

            // Focused cursor inside HOLD updates HOLD and restores caret on Hyperapp update.
            input.focus();
            controller.resetCursor();
            input.setSelectionRange(4, 4);
            state = { ...state, queue: [Piece.I] };
            controller.insertPiece({
                previewQueue,
                setErrorBorder,
                inputSelector: '[datatest="input-test-quiz"]',
                piece: Piece.S,
                currentQueueState: state,
                canonicalQuizText: '#Q=[](T)I',
                fallbackDisplayValue: '#Q=[](T)I',
            });
            expect(input.value).toBe('#Q=[S](T)I');
            expect(input.selectionStart).toBe(5);
            // Simulate DOM value reset before Hyperapp onupdate restores the caret.
            input.setSelectionRange(input.value.length, input.value.length);
            controller.syncPendingCursor(input);
            expect(input.selectionStart).toBe(5);
        } finally {
            input.remove();
        }
    });
});
