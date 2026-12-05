/** @jest-environment jsdom */

import { Piece } from '../../../lib/enums';
import {
    createQuizInputDraftController,
    handleSlotPaste,
    pasteQueueFromClipboardIntoModal,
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
});
