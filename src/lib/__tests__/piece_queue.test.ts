import { Piece } from '../enums';
import {
    formatQuizQueueText,
    hasAnyQueuePiece,
    parseExplicitQuizQueueInput,
    parseFlexibleQueueInput,
    parsePieceHoldText,
    parsePieceQueueText,
    parseStructuredQueueInput,
    pieceQueuePieceToChar,
    pieceQueueToText,
} from '../piece_queue';

describe('piece queue input', () => {
    test('parses queue text in displayed order and tolerates spaces and commas', () => {
        expect(parsePieceQueueText('tiOL')).toEqual([Piece.T, Piece.I, Piece.O, Piece.L]);
        expect(parsePieceQueueText('J, I, O\nL S T Z')).toEqual([
            Piece.J, Piece.I, Piece.O, Piece.L, Piece.S, Piece.T, Piece.Z,
        ]);
        expect(parsePieceQueueText('')).toEqual([]);
        expect(parsePieceQueueText('TX')).toBeNull();
    });

    test('parses an optional hold piece', () => {
        expect(parsePieceHoldText('s')).toBe(Piece.S);
        expect(parsePieceHoldText('')).toBeNull();
        expect(parsePieceHoldText('IO')).toBeUndefined();
        expect(parsePieceHoldText('X')).toBeUndefined();
    });

    test('serializes hold and queue pieces for the shared editors', () => {
        expect(pieceQueuePieceToChar(Piece.Z)).toBe('Z');
        expect(pieceQueueToText([Piece.J, Piece.L, Piece.S])).toBe('JLS');
        expect(formatQuizQueueText(null, Piece.J, [Piece.I, Piece.O])).toBe('#Q=[](J)IO');
        expect(formatQuizQueueText(null, null, [])).toBe('');
    });

    test('parses explicit #Q= quiz queues including metadata, separators, and embedded text', () => {
        expect(parseExplicitQuizQueueInput('#Q=[](J)IOLSTZ')).toEqual({
            hold: null,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L, Piece.S, Piece.T, Piece.Z],
            suffix: '',
            structured: true,
        });

        expect(parseExplicitQuizQueueInput('score=1.20 | b2b=2 combo=3 | #Q=[T](J)IO;next')).toEqual({
            hold: Piece.T,
            current: Piece.J,
            queue: [Piece.I, Piece.O],
            b2bLevel: 2,
            combo: 3,
            suffix: ';next',
            structured: true,
        });

        expect(parseExplicitQuizQueueInput('#q=[t](j) I, O, L')).toEqual({
            hold: Piece.T,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L],
            suffix: '',
            structured: true,
        });

        // Embedded in surrounding prose without swallowing trailing words starting with piece letters.
        expect(parseExplicitQuizQueueInput('PC setup: #Q=[S](J)IOLT is great')).toEqual({
            hold: Piece.S,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L, Piece.T],
            suffix: '',
            structured: true,
        });

        expect(parseExplicitQuizQueueInput('JIOLSTZ')).toBeNull();
        expect(parseExplicitQuizQueueInput('hello world')).toBeNull();
        // Invalid trailing letter in #Q= must not silently truncate to the valid prefix.
        expect(parseExplicitQuizQueueInput('#Q=[](T)IOXL')).toBeNull();
        expect(parseExplicitQuizQueueInput('setup #Q=[](T)IOXL note')).toBeNull();
    });

    test('parses bracket and colon shorthand as structured queues', () => {
        expect(parseStructuredQueueInput('[T](J)IOL')).toEqual({
            hold: Piece.T,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L],
            suffix: '',
            structured: true,
        });

        expect(parseStructuredQueueInput('T: J, I, O')).toEqual({
            hold: Piece.T,
            current: null,
            queue: [Piece.J, Piece.I, Piece.O],
            suffix: '',
            structured: true,
        });

        expect(parseStructuredQueueInput('IOLSTZ')).toBeNull();
    });

    test('parses bare piece sequences and empty strings in flexible mode', () => {
        expect(parseFlexibleQueueInput('J, I, O, L')).toEqual({
            hold: null,
            current: Piece.J,
            queue: [Piece.I, Piece.O, Piece.L],
            suffix: '',
            structured: false,
        });

        const cleared = parseFlexibleQueueInput('   ');
        expect(cleared).toEqual({
            hold: null,
            current: null,
            queue: [],
            suffix: '',
            structured: false,
        });
        expect(hasAnyQueuePiece(cleared!)).toBe(false);

        expect(parseFlexibleQueueInput('not a queue')).toBeNull();
    });
});
