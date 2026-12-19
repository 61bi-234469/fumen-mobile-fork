import { ModeTypes, Piece, Rotation, TouchTypes } from '../../lib/enums';
import { initialRectSelectState } from '../../lib/rect_selection';
import { State } from '../../states';

jest.mock('../../actions', () => ({
    actions: {
        removeUnsettledItems: () => () => undefined,
        settleRectSelectionPreview: jest.fn(() => () => undefined),
        cancelRectSelectionPreview: () => () => undefined,
        cancelSpawnMinoPick: () => () => undefined,
        convertToBlack: () => () => undefined,
        clearFieldAndPiece: () => () => undefined,
        clearPiece: () => () => undefined,
        resetPiece: () => () => undefined,
        convertToGray: () => () => undefined,
        spawnPiece: jest.fn(() => () => undefined),
        toggleInfinitePieceQueue: () => () => undefined,
        toggleBlackTransparentPaste: () => (state: State) => ({
            parts: { ...state.parts, blackTransparent: false },
        }),
    },
}));

jest.mock('../view_settings', () => ({
    persistViewSettings: jest.fn(),
}));

// tslint:disable-next-line:no-var-requires
const { editorInteractionActions } = require('../editor_interaction');
// tslint:disable-next-line:no-var-requires
const { persistViewSettings } = require('../view_settings');

const createState = (): State => ({
    mode: {
        type: ModeTypes.DrawingTool,
        touch: TouchTypes.Drawing,
        piece: undefined,
        rotationSystem: 'srs',
    },
    editorUi: {
        primaryTool: 'paint',
        paintTool: 'pen',
        pieceAction: 'spawn',
        inspector: 'none',
        paletteSelection: 'comp',
        lastMino: Piece.T,
        infinitePieceQueue: false,
        pieceLayout: 'select',
        bottomSlot: 'tray',
    },
    fumen: {
        currentIndex: 0,
        pages: [{ index: 0 }],
    },
    field: Array.from({ length: 230 }).map(() => ({ piece: Piece.Empty })),
    rectSelect: initialRectSelectState,
    parts: { items: [], selectedId: null, blackTransparent: true },
} as unknown as State);

const apply = (state: State, action: (state: State) => Partial<State> | undefined): State => {
    const next = action(state);
    return next === undefined ? state : { ...state, ...next } as State;
};

describe('editorInteractionActions', () => {
    beforeEach(() => {
        (persistViewSettings as jest.Mock).mockClear();
        (require('../../actions').actions.settleRectSelectionPreview as jest.Mock).mockClear();
    });

    test('toggles the PIECE layout without touching the tool, the tray or the pages', () => {
        const state = createState();
        state.mode.type = ModeTypes.Piece;
        state.mode.touch = TouchTypes.MovePiece;
        state.editorUi.primaryTool = 'piece';

        const play = apply(state, editorInteractionActions.togglePieceLayout());

        expect(play.editorUi.pieceLayout).toBe('play');
        expect(play.editorUi.primaryTool).toBe('piece');
        expect(play.editorUi.bottomSlot).toBe('tray');
        expect(play.editorUi.infinitePieceQueue).toBe(false);
        expect(play.mode.type).toBe(ModeTypes.Piece);
        expect(play.mode.touch).toBe(TouchTypes.MovePiece);
        expect(play.fumen.pages).toBe(state.fumen.pages);
        expect(persistViewSettings).toHaveBeenCalledWith(state, { pieceLayout: 'play' });

        const back = apply(play, editorInteractionActions.togglePieceLayout());
        expect(back.editorUi.pieceLayout).toBe('select');
    });

    test('selects PIECE normally from Play and stays in PIECE when it is selected again', () => {
        const state = createState();
        state.mode.type = ModeTypes.Piece;
        state.mode.touch = TouchTypes.MovePiece;
        state.editorUi.primaryTool = 'piece';
        state.editorUi.pieceLayout = 'play';

        const back = apply(state, editorInteractionActions.selectPieceLayout({ layout: 'select' }));

        expect(back.editorUi.pieceLayout).toBe('select');
        expect(back.editorUi.primaryTool).toBe('piece');
        expect(back.editorUi.bottomSlot).toBe('tray');

        const repeated = apply(back, editorInteractionActions.selectPieceLayout({ layout: 'select' }));
        expect(repeated.editorUi.primaryTool).toBe('piece');
        expect(repeated.editorUi.pieceLayout).toBe('select');
    });

    test('restores a saved layout without writing it again and uses it on the generic PIECE entry', () => {
        const state = createState();

        expect(editorInteractionActions.changePieceLayout({ layout: 'select' })(state)).toBeUndefined();
        expect(persistViewSettings).not.toHaveBeenCalled();

        const restored = apply(state, editorInteractionActions.changePieceLayout({
            layout: 'play', persist: false,
        }));
        expect(restored.editorUi.pieceLayout).toBe('play');
        expect(persistViewSettings).not.toHaveBeenCalled();

        const entered = apply(restored, editorInteractionActions.togglePieceMode());
        expect(entered.editorUi.primaryTool).toBe('piece');
        expect(entered.editorUi.pieceLayout).toBe('play');
    });

    test('a mino palette shortcut always enters the PIECE layout from a saved INPUT layout', () => {
        const state = createState();
        state.editorUi.pieceLayout = 'play';

        const next = apply(state, editorInteractionActions.executeEditorPaletteShortcut({ selection: Piece.I }));

        expect(next.editorUi.primaryTool).toBe('piece');
        expect(next.editorUi.pieceLayout).toBe('select');
        expect(next.editorUi.pieceAction).toBe('drag');
        expect(persistViewSettings).toHaveBeenCalledWith(expect.anything(), { pieceLayout: 'select' });
    });

    test('opens an inspector without changing the active tool or legacy touch mode', () => {
        const state = createState();
        state.mode.type = ModeTypes.Piece;
        state.mode.touch = TouchTypes.MovePiece;
        state.editorUi.primaryTool = 'piece';

        const next = apply(state, editorInteractionActions.openEditorInspector({ inspector: 'utils' }));

        expect(next.editorUi.inspector).toBe('utils');
        expect(next.editorUi.primaryTool).toBe('piece');
        expect(next.mode.type).toBe(ModeTypes.Piece);
        expect(next.mode.touch).toBe(TouchTypes.MovePiece);
    });

    test('maps paint subtools to the existing mode and touch state', () => {
        const state = createState();
        state.editorUi.inspector = 'flags';

        const next = apply(state, editorInteractionActions.changePaintTool({ tool: 'fillRow' }));

        expect(next.editorUi.primaryTool).toBe('paint');
        expect(next.editorUi.paintTool).toBe('fillRow');
        expect(next.editorUi.inspector).toBe('none');
        expect(next.mode.type).toBe(ModeTypes.FillRow);
        expect(next.mode.touch).toBe(TouchTypes.FillRow);
    });

    test('palette selection returns to paint while retaining paintTool and lastMino', () => {
        const state = createState();
        state.editorUi.primaryTool = 'paint';
        state.editorUi.paintTool = 'fill';
        state.editorUi.lastMino = Piece.L;

        const next = apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.Gray }));

        expect(next.editorUi.primaryTool).toBe('paint');
        expect(next.editorUi.paintTool).toBe('fill');
        expect(next.editorUi.paletteSelection).toBe(Piece.Gray);
        expect(next.editorUi.lastMino).toBe(Piece.L);
        expect(next.mode.type).toBe(ModeTypes.Fill);
        expect(next.mode.touch).toBe(TouchTypes.Fill);
        expect(next.mode.piece).toBe(Piece.Gray);
    });

    test('palette selection keeps a hidden PAINT tray hidden', () => {
        const state = createState();
        state.editorUi.bottomSlot = 'sentLine';

        const next = apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.T }));

        expect(next.editorUi.bottomSlot).toBe('sentLine');
    });

    test('paint pen restores the previous palette after erasing', () => {
        const state = createState();
        const colored = apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.T }));
        const erased = apply(colored, editorInteractionActions.selectEditorPalette({ selection: Piece.Empty }));

        expect(erased.editorUi.paletteSelection).toBe(Piece.Empty);
        expect(erased.editorUi.previousPaletteSelection).toBe(Piece.T);

        const restored = apply(erased, editorInteractionActions.changePaintTool({
            tool: 'pen', restorePalette: true,
        }));
        expect(restored.editorUi.paletteSelection).toBe(Piece.T);
        expect(restored.mode.piece).toBe(Piece.T);
    });

    test('paint pen falls back to comp when no previous palette exists', () => {
        const state = createState();
        state.editorUi.paletteSelection = Piece.Empty;

        const restored = apply(state, editorInteractionActions.changePaintTool({
            tool: 'pen', restorePalette: true,
        }));

        expect(restored.editorUi.paletteSelection).toBe('comp');
        expect(restored.mode.piece).toBeUndefined();
    });

    test('piece mode chooses drag only when the current page already has a piece', () => {
        const state = createState();
        const spawn = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'piece' }));
        expect(spawn.editorUi.pieceAction).toBe('spawn');
        expect(spawn.mode.touch).toBe(TouchTypes.Piece);

        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        };
        const drag = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'piece' }));
        expect(drag.editorUi.pieceAction).toBe('drag');
        expect(drag.mode.touch).toBe(TouchTypes.MovePiece);
    });

    test('selects PIECE and Play directly from PAINT or SELECT', () => {
        const paintState = createState();
        const paintPiece = apply(paintState, editorInteractionActions.selectPieceLayout({ layout: 'select' }));
        expect(paintPiece.editorUi.previousPrimaryTool).toBe('paint');
        expect(paintPiece.editorUi.primaryTool).toBe('piece');
        expect(paintPiece.editorUi.pieceLayout).toBe('select');
        expect(apply(paintPiece, editorInteractionActions.selectPieceLayout({ layout: 'play' }))
            .editorUi.pieceLayout).toBe('play');

        const selectState = createState();
        selectState.editorUi.primaryTool = 'select';
        const selectPiece = apply(selectState, editorInteractionActions.selectPieceLayout({ layout: 'play' }));
        expect(selectPiece.editorUi.previousPrimaryTool).toBe('select');
        expect(selectPiece.editorUi.primaryTool).toBe('piece');
        expect(selectPiece.editorUi.pieceLayout).toBe('play');
        expect(apply(selectPiece, editorInteractionActions.selectPieceLayout({ layout: 'select' }))
            .editorUi.pieceLayout).toBe('select');
    });

    test('EDIT returns from INPUT to the editing screen it was entered from', () => {
        const enterAndReturn = (state: State) => {
            const input = apply(state, editorInteractionActions.selectPieceLayout({ layout: 'play' }));
            // Re-selecting INPUT inside INPUT must keep the original destination.
            const again = apply(input, editorInteractionActions.selectPieceLayout({ layout: 'play' }));
            return apply(again, editorInteractionActions.returnFromInputLayout());
        };

        const paint = enterAndReturn(createState());
        expect(paint.editorUi.primaryTool).toBe('paint');

        const selectState = createState();
        selectState.editorUi.primaryTool = 'select';
        const select = enterAndReturn(selectState);
        expect(select.editorUi.primaryTool).toBe('select');
        expect(select.mode.type).toBe(ModeTypes.Select);

        const pieceState = apply(createState(), editorInteractionActions.selectPieceLayout({ layout: 'select' }));
        const piece = enterAndReturn(pieceState);
        expect(piece.editorUi.primaryTool).toBe('piece');
        expect(piece.editorUi.pieceLayout).toBe('select');
    });

    test('EDIT falls back to PIECE when INPUT was restored without an origin', () => {
        const state = createState();
        state.mode.type = ModeTypes.Piece;
        state.mode.touch = TouchTypes.Piece;
        state.editorUi.primaryTool = 'piece';
        state.editorUi.pieceLayout = 'play';

        const back = apply(state, editorInteractionActions.returnFromInputLayout());

        expect(back.editorUi.primaryTool).toBe('piece');
        expect(back.editorUi.pieceLayout).toBe('select');
    });

    test('toggling PIECE into INPUT returns to PIECE', () => {
        const state = createState();
        state.mode.type = ModeTypes.Piece;
        state.editorUi.primaryTool = 'piece';
        state.editorUi.previousPrimaryTool = 'paint';

        const input = apply(state, editorInteractionActions.togglePieceLayout());

        expect(input.editorUi.inputReturnTool).toBe('piece');
    });

    test('clicking a mino palette entry keeps PIECE mode active', () => {
        const state = createState();
        state.editorUi.primaryTool = 'piece';

        const next = apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.T }));

        expect(next.editorUi.primaryTool).toBe('piece');
        expect(next.editorUi.paletteSelection).toBe(Piece.T);
        expect(next.editorUi.lastMino).toBe(Piece.T);
        expect(next.editorUi.pieceAction).toBe('spawn');
        expect(next.mode.type).toBe(ModeTypes.Piece);
        expect(next.mode.touch).toBe(TouchTypes.Piece);
    });

    test('pressing the active tool button again toggles the tray closed, then open', () => {
        const state = createState();
        state.editorUi.primaryTool = 'piece';
        state.editorUi.bottomSlot = 'tray';

        const closed = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'piece' }));
        expect(closed.editorUi.primaryTool).toBe('piece');
        expect(closed.editorUi.bottomSlot).toBe('sentLine');

        const reopened = apply(closed, editorInteractionActions.changePrimaryTool({ tool: 'piece' }));
        expect(reopened.editorUi.bottomSlot).toBe('tray');
    });

    test('switching to a different tool always shows the tray, even if it was hidden', () => {
        const state = createState();
        state.editorUi.primaryTool = 'piece';
        state.editorUi.bottomSlot = 'sentLine';

        const next = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'select' }));
        expect(next.editorUi.primaryTool).toBe('select');
        expect(next.editorUi.bottomSlot).toBe('tray');
    });

    test('leaving SELECT clears both the selection rectangle and active part', () => {
        const state = createState();
        state.editorUi.primaryTool = 'select';
        state.rectSelect = {
            status: 'selected',
            rect: { minX: 1, minY: 1, maxX: 2, maxY: 2 },
            anchorIndex: null,
            floating: null,
        };
        state.parts.selectedId = 'part';

        const next = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'paint' }));

        expect(next.rectSelect.status).toBe('none');
        expect(next.parts.selectedId).toBeNull();
    });

    test('pressing the active part slot again does nothing while it is floating', () => {
        const state = createState();
        state.editorUi.primaryTool = 'select';
        state.parts = {
            items: [{
                id: 'part', slot: Piece.T, width: 1, height: 1, cells: [Piece.T], pinned: false, createdAt: 1,
            }],
            selectedId: 'part',
            blackTransparent: true,
        };
        state.rectSelect = {
            status: 'floating',
            rect: null,
            anchorIndex: null,
            floating: {
                cells: [Piece.T], width: 1, height: 1, sourceRect: null,
                targetX: 4, targetY: 22, pointerOffsetX: 0, pointerOffsetY: 0,
            },
        };

        const next = editorInteractionActions.selectEditorPalette({ selection: Piece.T })(state);

        expect(next).toBeUndefined();
    });

    test('spawns a palette part three rows above the terrain it covers', () => {
        const state = createState();
        state.editorUi.primaryTool = 'select';
        state.parts = {
            items: [{
                id: 'part', slot: Piece.T, width: 2, height: 2,
                cells: [Piece.T, Piece.T, Piece.T, Piece.T], pinned: false, createdAt: 1,
            }],
            selectedId: null,
            blackTransparent: true,
        };
        for (let y = 0; y <= 2; y += 1) {
            state.field[4 + y * 10] = { piece: Piece.Gray };
        }

        const next = editorInteractionActions.selectEditorPalette({ selection: Piece.T })(state);

        expect(next.rectSelect.floating.targetX).toBe(4);
        expect(next.rectSelect.floating.targetY).toBe(6);
    });

    test('transparency changes keep the floating selection preview active', () => {
        const state = createState();
        state.editorUi.primaryTool = 'select';
        state.rectSelect = {
            status: 'floating',
            rect: { minX: 1, minY: 1, maxX: 2, maxY: 2 },
            anchorIndex: null,
            floating: {
                cells: [Piece.Empty, Piece.T, Piece.Empty, Piece.Empty],
                width: 2,
                height: 2,
                sourceRect: { minX: 1, minY: 1, maxX: 2, maxY: 2 },
                targetX: 4,
                targetY: 4,
                pointerOffsetX: 0,
                pointerOffsetY: 0,
            },
        };

        const next = apply(state, editorInteractionActions.selectEditorPalette({ selection: 'comp' }));

        expect(next.rectSelect.status).toBe('floating');
        expect(next.parts.blackTransparent).toBe(false);
        expect(next.editorUi.paletteSelection).toBe('comp');
    });

    test('pressing PAINT while in Slide/Comment mode returns to the paint tray instead of toggling it closed', () => {
        const state = createState();
        state.mode.type = ModeTypes.Slide;
        state.editorUi.primaryTool = 'paint';
        state.editorUi.bottomSlot = 'tray';

        const next = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'paint' }));
        expect(next.editorUi.bottomSlot).toBe('tray');
        expect(next.mode.type).not.toBe(ModeTypes.Slide);
    });

    test('keeps a pinned UTILS menu open when a tool or palette is selected', () => {
        const state = createState();
        state.mode.utilsMenuPinned = true;
        state.editorUi.inspector = 'utils';

        expect(apply(state, editorInteractionActions.changePaintTool({ tool: 'fill' }))
            .editorUi.inspector).toBe('utils');
        expect(apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.T }))
            .editorUi.inspector).toBe('utils');
        expect(apply(state, editorInteractionActions.changePrimaryTool({ tool: 'piece' }))
            .editorUi.inspector).toBe('utils');
    });

    test('pinning does not apply to FLAGS, and closes UTILS while it is off', () => {
        const pinnedFlags = createState();
        pinnedFlags.mode.utilsMenuPinned = true;
        pinnedFlags.editorUi.inspector = 'flags';
        expect(apply(pinnedFlags, editorInteractionActions.changePaintTool({ tool: 'fill' }))
            .editorUi.inspector).toBe('none');

        const unpinned = createState();
        unpinned.editorUi.inspector = 'utils';
        expect(apply(unpinned, editorInteractionActions.changePaintTool({ tool: 'fill' }))
            .editorUi.inspector).toBe('none');
    });

    test('palette selection clears the selection frame left by Slide mode', () => {
        const state = createState();
        state.mode.type = ModeTypes.Slide;
        state.editorUi.primaryTool = 'paint';
        state.rectSelect = {
            status: 'selected',
            rect: { minX: 0, minY: 0, maxX: 9, maxY: 22 },
            anchorIndex: null,
            floating: null,
        };

        const next = apply(state, editorInteractionActions.selectEditorPalette({ selection: Piece.T }));

        expect(next.rectSelect.status).toBe('none');
        expect(next.rectSelect.rect).toBeNull();
    });

    test('selectPieceLayout spawns queue current piece when entering play layout without a piece', () => {
        const { actions } = require('../../actions');
        (actions.spawnPiece as jest.Mock).mockClear();
        const state = createState();
        state.fumen.pages = [{
            index: 0,
            comment: { text: '#Q=[T](J)IOLSTZ' },
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: true },
        } as any];

        const next = apply(state, editorInteractionActions.selectPieceLayout({ layout: 'play' }));

        expect(actions.spawnPiece).toHaveBeenCalledWith({ piece: Piece.J, srs: true });
        expect(next.editorUi.pieceAction).toBe('drag');
        expect(next.editorUi.lastMino).toBe(Piece.J);
        expect(next.mode.touch).toBe(TouchTypes.MovePiece);
    });

    test('settles floating selection previews when transitioning to another editor mode', () => {
        const { actions } = require('../../actions');
        const floatingState = (overrides: Partial<State> = {}): State => {
            const state = createState();
            state.editorUi.primaryTool = 'select';
            state.mode.type = ModeTypes.Select;
            state.mode.touch = TouchTypes.Select;
            state.rectSelect = {
                status: 'floating',
                rect: { minX: 1, minY: 1, maxX: 1, maxY: 1 },
                anchorIndex: null,
                floating: {
                    cells: [Piece.T],
                    width: 1,
                    height: 1,
                    sourceRect: { minX: 1, minY: 1, maxX: 1, maxY: 1 },
                    targetX: 4,
                    targetY: 5,
                    pointerOffsetX: 0,
                    pointerOffsetY: 0,
                },
            };
            return { ...state, ...overrides };
        };

        const transitions = [
            editorInteractionActions.changePrimaryTool({ tool: 'paint' }),
            editorInteractionActions.changePrimaryTool({ tool: 'piece' }),
            editorInteractionActions.selectPieceLayout({ layout: 'select' }),
            editorInteractionActions.selectPieceLayout({ layout: 'play' }),
            editorInteractionActions.changePaintTool({ tool: 'pen' }),
            editorInteractionActions.changePieceAction({ pieceAction: 'drag' }),
            editorInteractionActions.executeEditorPaletteShortcut({ selection: Piece.I }),
        ];

        transitions.forEach((transition) => {
            (actions.settleRectSelectionPreview as jest.Mock).mockClear();
            const next = apply(floatingState(), transition);
            expect(actions.settleRectSelectionPreview).toHaveBeenCalledTimes(1);
            expect(next.rectSelect).toEqual(initialRectSelectState);
        });
    });

    test('settles and clears the whole-field selection frame when leaving Slide for SELECT', () => {
        const { actions } = require('../../actions');
        const state = createState();
        state.mode.type = ModeTypes.Slide;
        state.mode.touch = TouchTypes.Select;
        state.editorUi.primaryTool = 'paint';
        state.rectSelect = {
            status: 'floating',
            rect: { minX: 0, minY: 0, maxX: 9, maxY: 22 },
            anchorIndex: null,
            floating: {
                cells: Array(230).fill(Piece.Empty),
                width: 10,
                height: 23,
                sourceRect: { minX: 0, minY: 0, maxX: 9, maxY: 22 },
                targetX: 1,
                targetY: 0,
                pointerOffsetX: 0,
                pointerOffsetY: 0,
            },
        };

        const next = apply(state, editorInteractionActions.changePrimaryTool({ tool: 'select' }));

        expect(actions.settleRectSelectionPreview).toHaveBeenCalledTimes(1);
        expect(next.editorUi.primaryTool).toBe('select');
        expect(next.rectSelect).toEqual(initialRectSelectState);
    });
});
