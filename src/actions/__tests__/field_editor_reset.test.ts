import { Field } from '../../lib/fumen/field';
import { Piece } from '../../lib/enums';

jest.mock('../../actions', () => ({
    actions: {
        commitCommentText: jest.fn(() => () => undefined),
        clearFieldAndPiece: jest.fn(() => () => undefined),
        setCommentText: jest.fn(({ pageIndex, text }) => (state: any) => {
            const pages = state.fumen.pages.slice();
            pages[pageIndex] = {
                ...pages[pageIndex],
                comment: { text },
                flags: { ...pages[pageIndex].flags, quiz: text.startsWith('#Q=') },
            };
            return { fumen: { ...state.fumen, pages } };
        }),
        spawnPiece: jest.fn(() => () => undefined),
        changePieceAction: jest.fn(() => () => undefined),
        registerHistoryTask: jest.fn(() => () => undefined),
        reopenCurrentPage: jest.fn(() => () => undefined),
        resetFieldAndPiece: jest.fn(() => () => ({ resetTarget: 'field' })),
        clearPiece: jest.fn(() => () => ({ resetTarget: 'piece' })),
    },
}));

jest.mock('../../lib/toast', () => ({
    showToast: jest.fn(),
}));

jest.mock('../../lib/cold_clear/ColdClearWrapper', () => ({
    ColdClearWrapper: jest.fn().mockImplementation(() => ({})),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { fieldEditorActions } = require('../field_editor');

describe('resetFieldAndPiece', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('restarts the seven-bag gray cycle when resetting a partially completed page', () => {
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: new Field({}) },
                    comment: { text: '#Q=[](T)IOLJSZ' },
                    flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
                    internal: {
                        sevenBagGrayProgress: { bag: 3, pieces: 10, lines: 2, perfectClears: 0 },
                        sevenBagGrayDisplay: { pieces: [Piece.T], rowMap: [0] },
                    },
                }],
            },
            editorUi: { infinitePieceQueue: true, lastMino: Piece.T },
            mode: { rotationSystem: 'srs' },
        };

        const next = fieldEditorActions.resetFieldAndPiece()(state);
        expect(next.fumen.pages[0].comment.text).toMatch(/^#Q=/);
        expect(next.fumen.pages[0].internal).toBeUndefined();
    });

    test('clears a queue comment when resetting with infinite 7bag off', () => {
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: new Field({}) },
                    comment: { text: '#Q=[T](J)IOLSTZ' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                }],
            },
            editorUi: { infinitePieceQueue: false, lastMino: Piece.J },
            mode: { rotationSystem: 'srs' },
        };

        const next = fieldEditorActions.resetFieldAndPiece()(state);
        expect(next.fumen.pages[0].comment.text).toBe('');
        expect(next.fumen.pages[0].flags.quiz).toBe(false);
    });

    test('clears a ref-inherited quiz queue on a later page when resetting with infinite 7bag off', () => {
        const state: any = {
            fumen: {
                currentIndex: 1,
                pages: [
                    {
                        index: 0,
                        field: { obj: new Field({}) },
                        comment: { text: '#Q=[T](J)IOLSTZ' },
                        flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                    },
                    {
                        index: 1,
                        field: { obj: new Field({}) },
                        comment: { ref: 0 },
                        flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                    },
                ],
            },
            editorUi: { infinitePieceQueue: false, lastMino: Piece.J },
            mode: { rotationSystem: 'srs' },
        };

        const next = fieldEditorActions.resetFieldAndPiece()(state);
        expect(next.fumen.pages[0].comment.text).toBe('#Q=[T](J)IOLSTZ');
        expect(next.fumen.pages[1].comment.text).toBe('');
        expect(next.fumen.pages[1].flags.quiz).toBe(false);
    });

    test('preserves a regular non-queue comment when resetting with infinite 7bag off', () => {
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: new Field({}) },
                    comment: { text: 'TD Attack setup' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
                }],
            },
            editorUi: { infinitePieceQueue: false, lastMino: Piece.T },
            mode: { rotationSystem: 'srs' },
        };

        const { actions } = require('../../actions');
        fieldEditorActions.resetFieldAndPiece()(state);
        expect(actions.setCommentText).not.toHaveBeenCalled();
    });

    test('saves and restores field, piece, and queue on the current page when infinite 7bag is off', () => {
        const savedField = new Field({});
        savedField.setToPlayField(0, Piece.T);
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: savedField },
                    piece: { type: Piece.J, rotation: 0, coordinate: { x: 4, y: 20 } },
                    comment: { text: '#Q=[S](J)IOLTZ' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                }],
            },
            editorUi: { infinitePieceQueue: false, inputSavedState: null, lastMino: Piece.J },
            mode: { rotationSystem: 'srs' },
            events: {},
        };

        const afterSave = {
            ...state,
            ...fieldEditorActions.saveInputState()(state),
        };
        expect(afterSave.editorUi.inputSavedState).not.toBeNull();

        // Advance to page 1 with a different board and queue, then RESET (Plan B: overwrite current page).
        const modifiedField = new Field({});
        modifiedField.setToPlayField(9, Piece.O);
        const page2State: any = {
            ...afterSave,
            fumen: {
                currentIndex: 1,
                pages: [
                    afterSave.fumen.pages[0],
                    {
                        index: 1,
                        field: { obj: modifiedField },
                        piece: { type: Piece.I, rotation: 0, coordinate: { x: 4, y: 20 } },
                        comment: { text: '#Q=[](I)O' },
                        flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                    },
                ],
            },
        };

        const restored = fieldEditorActions.resetFieldAndPiece()(page2State);
        expect(restored.fumen.pages).toHaveLength(2);
        expect(restored.fumen.pages[1].comment.text).toBe('#Q=[S](J)IOLTZ');
        expect(restored.fumen.pages[1].piece).toEqual({ type: Piece.J, rotation: 0, coordinate: { x: 4, y: 20 } });
        expect(restored.fumen.pages[1].commands.pre['block-0']?.piece).toBe(Piece.T);
        expect(restored.fumen.pages[1].commands.pre['block-9']?.piece).toBe(Piece.Empty);
    });

    test('restores saved field with a fresh 7bag queue when infinite 7bag is on (Plan X)', () => {
        const savedField = new Field({});
        savedField.setToPlayField(2, Piece.L);
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: savedField },
                    piece: { type: Piece.J, rotation: 0, coordinate: { x: 4, y: 20 } },
                    comment: { text: 'b2b=2 combo=1 | #Q=[S](J)IOLTZ' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                }],
            },
            editorUi: { infinitePieceQueue: true, inputSavedState: null, lastMino: Piece.J },
            mode: { rotationSystem: 'srsPlus' },
            events: {},
        };

        const afterSave = {
            ...state,
            ...fieldEditorActions.saveInputState()(state),
        };
        const resetPageState: any = {
            ...afterSave,
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: new Field({}) },
                    piece: undefined,
                    comment: { text: '#Q=[](O)T' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                }],
            },
        };

        const restored = fieldEditorActions.resetFieldAndPiece()(resetPageState);
        expect(restored.fumen.pages[0].commands.pre['block-2']?.piece).toBe(Piece.L);
        expect(restored.fumen.pages[0].comment.text).toMatch(/^b2b=2 combo=1 \| #Q=\[\]\([IOTLJSZ]\)[IOTLJSZ]{6}$/);
        expect(restored.fumen.pages[0].piece).toBeDefined();
    });

    test('clears saved state via clearInputSavedState', () => {
        const state: any = {
            fumen: {
                currentIndex: 0,
                pages: [{
                    index: 0,
                    field: { obj: new Field({}) },
                    comment: { text: '#Q=[](T)IO' },
                    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
                }],
            },
            editorUi: { infinitePieceQueue: false, inputSavedState: null, lastMino: Piece.T },
            mode: { rotationSystem: 'srs' },
            events: {},
        };

        const afterSave = { ...state, ...fieldEditorActions.saveInputState()(state) };
        expect(afterSave.editorUi.inputSavedState).not.toBeNull();

        const afterClear = fieldEditorActions.clearInputSavedState()(afterSave);
        expect(afterClear.editorUi.inputSavedState).toBeNull();
    });
});

describe('resetPieceOrField', () => {
    test.each([
        ['play', 'field'],
        ['select', 'piece'],
    ])('uses the %s layout reset target', (pieceLayout, resetTarget) => {
        const next = fieldEditorActions.resetPieceOrField()({ editorUi: { pieceLayout } });

        expect(next).toEqual({ resetTarget });
    });
});
