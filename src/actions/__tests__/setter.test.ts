import { Piece, Rotation } from '../../lib/enums';
import { setterActions } from '../setter';
import { HighlightType } from '../../state_types';

jest.mock('../../env', () => ({
    PageEnv: {
        Version: 'test',
        Debug: false,
    },
}));

jest.mock('../../actions', () => ({
    actions: {},
    main: {},
}));

const emptyField = () => Array.from({ length: 240 }, () => ({
    piece: Piece.Empty,
    highlight: HighlightType.Normal,
}));

describe('setField ghost rendering', () => {
    test('does not render a ghost for a completed COMP mino', () => {
        const inferences = [45, 55, 65, 75];
        const next = setterActions.setField({
            inferences,
            field: emptyField(),
            filledHighlight: false,
            ghost: true,
            allowSplit: true,
        })({} as any)!;
        const field = next.field!;

        inferences.forEach((index) => {
            expect(field[index]).toEqual({
                piece: Piece.I,
                highlight: HighlightType.Highlight2,
                markable: true,
            });
        });
        expect(field.some(block => block.highlight === HighlightType.Lighter)).toBe(false);
    });

    test('keeps the ghost for a spawned mino', () => {
        const next = setterActions.setField({
            field: emptyField(),
            move: {
                type: Piece.T,
                rotation: Rotation.Spawn,
                coordinate: { x: 4, y: 5 },
            },
            filledHighlight: false,
            ghost: true,
            inferences: [],
            allowSplit: false,
        })({} as any)!;
        const field = next.field!;

        expect(field.some(block => block.highlight === HighlightType.Lighter)).toBe(true);
    });
});

describe('setField filled line highlight', () => {
    // 最下段の左4マスを空けて、残りをGrayで埋める
    const fieldWithBottomGap = () => {
        const field = emptyField();
        for (let x = 4; x < 10; x += 1) {
            field[x] = { piece: Piece.Gray, highlight: HighlightType.Normal };
        }
        return field;
    };

    test('highlights a line completed by an unsettled COMP mino', () => {
        const next = setterActions.setField({
            field: fieldWithBottomGap(),
            filledHighlight: true,
            ghost: true,
            inferences: [0, 1, 2, 3],
            allowSplit: true,
        })({} as any)!;
        const field = next.field!;

        for (let x = 0; x < 4; x += 1) {
            expect(field[x]).toEqual({ piece: Piece.I, highlight: HighlightType.Highlight2, markable: true });
        }
        for (let x = 4; x < 10; x += 1) {
            expect(field[x].highlight).toBe(HighlightType.Highlight1);
        }
    });

    test('does not highlight a line filled by COMP cells that are not a mino yet', () => {
        const field = emptyField();
        for (let x = 2; x < 10; x += 1) {
            field[x] = { piece: Piece.Gray, highlight: HighlightType.Normal };
        }
        // 最下段の2マスと離れた2マス: 分離ミノを許可しないとミノにならない
        const next = setterActions.setField({
            field,
            filledHighlight: true,
            ghost: true,
            inferences: [0, 1, 40, 41],
            allowSplit: false,
        })({} as any)!.field!;

        expect(next[0].piece).toBe('inference');
        expect(next[2].highlight).toBe(HighlightType.Normal);
    });
});
