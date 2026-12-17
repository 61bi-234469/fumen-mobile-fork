import { Piece } from '../../enums';
import { pcFinderTransitions } from '../transitions';

const shape = (hold: number, draws: Piece[], i: number, useHold: boolean) => (
    pcFinderTransitions(hold, draws, i, useHold).map(t => [t.piece, t.nextHold, t.nextI, t.hold])
);

describe('pcFinderTransitions', () => {
    test('without hold only the current piece is played', () => {
        expect(shape(Piece.T, [Piece.I, Piece.O], 0, false)).toEqual([[Piece.I, Piece.T, 1, 'none']]);
        expect(shape(0, [Piece.I], 1, false)).toEqual([]);
    });

    test('place, then swap with a different held piece', () => {
        expect(shape(Piece.T, [Piece.I, Piece.O], 0, true)).toEqual([
            [Piece.I, Piece.T, 1, 'none'], [Piece.T, Piece.I, 1, 'swap'],
        ]);
        // Swapping a piece for the same piece changes nothing
        expect(shape(Piece.I, [Piece.I, Piece.O], 0, true)).toEqual([[Piece.I, Piece.I, 1, 'none']]);
    });

    test('an empty hold stocks the current piece to play the next one', () => {
        expect(shape(0, [Piece.I, Piece.O], 0, true)).toEqual([
            [Piece.I, 0, 1, 'none'], [Piece.O, Piece.I, 2, 'stock'],
        ]);
        expect(shape(0, [Piece.I, Piece.I], 0, true)).toEqual([[Piece.I, 0, 1, 'none']]);
    });

    test('the held piece is played last once the draws run out', () => {
        expect(shape(Piece.S, [Piece.I], 1, true)).toEqual([[Piece.S, 0, 1, 'last']]);
    });
});
