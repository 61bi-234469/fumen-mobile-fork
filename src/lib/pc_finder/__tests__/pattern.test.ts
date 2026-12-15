import { Piece } from '../../enums';
import {
    countPcFinderPattern,
    expandPcFinderPattern,
    parsePcFinderInput,
    parsePcFinderPattern,
    patternDrawLength,
    PcFinderPatternElement,
    resolvePcFinderLength,
} from '../pattern';
import { pcFinderQueueText } from '../types';

const { I, O, T, L, J, S, Z } = Piece;
const ALL = [I, O, T, L, J, S, Z];

const elementsOf = (pattern: string): PcFinderPatternElement[] => {
    const parsed = parsePcFinderPattern(pattern);
    if (!Array.isArray(parsed)) {
        throw new Error(`pattern error at ${parsed.error}: ${pattern}`);
    }
    return parsed;
};

const expandedText = (pattern: string, length: number): string[] => (
    expandPcFinderPattern(elementsOf(pattern), length).map(pcFinderQueueText)
);

describe('parsePcFinderInput', () => {
    test('reads empty text as the page queue', () => {
        expect(parsePcFinderInput('')).toEqual({ kind: 'page' });
        expect(parsePcFinderInput('  \n\t')).toEqual({ kind: 'page' });
    });

    test('reads structured queues as fixed draws of CURRENT followed by NEXT', () => {
        const expected = { kind: 'fixed', hold: I, holdFromInput: true, draws: [T, O] };
        expect(parsePcFinderInput('#Q=[I](T)O')).toEqual(expected);
        expect(parsePcFinderInput('[I](T)O')).toEqual(expected);
        expect(parsePcFinderInput('[I] (T)O')).toEqual(expected);
        expect(parsePcFinderInput('#q=[i]( t ) o')).toEqual(expected);
        expect(parsePcFinderInput('I:TO')).toEqual(expected);
        expect(parsePcFinderInput('i : t, o')).toEqual(expected);
    });

    test('keeps the hold written in a structured queue even when it is empty', () => {
        expect(parsePcFinderInput('#Q=[](T)IO')).toEqual({
            kind: 'fixed', hold: null, holdFromInput: true, draws: [T, I, O],
        });
        expect(parsePcFinderInput('#Q=[I]()TO')).toEqual({
            kind: 'fixed', hold: I, holdFromInput: true, draws: [T, O],
        });
    });

    test('accepts a structured queue without draws', () => {
        expect(parsePcFinderInput('#Q=[I]()')).toEqual({ kind: 'fixed', hold: I, holdFromInput: true, draws: [] });
    });

    test('ignores everything after a semicolon in a structured queue', () => {
        expect(parsePcFinderInput('#Q=[](T)IO;#Q=[](S)Z')).toEqual({
            kind: 'fixed', hold: null, holdFromInput: true, draws: [T, I, O],
        });
        expect(parsePcFinderInput('[L](J)S;anything')).toEqual({
            kind: 'fixed', hold: L, holdFromInput: true, draws: [J, S],
        });
    });

    test('reads a bare piece list as fixed draws without a hold', () => {
        const expected = { kind: 'fixed', hold: null, holdFromInput: false, draws: [T, I, O] };
        expect(parsePcFinderInput('TIO')).toEqual(expected);
        expect(parsePcFinderInput('T I O')).toEqual(expected);
        expect(parsePcFinderInput(' t,i\no ')).toEqual(expected);
        expect(parsePcFinderInput('T,I,O')).toEqual(expected);
        expect(parsePcFinderInput('I,')).toEqual({ kind: 'fixed', hold: null, holdFromInput: false, draws: [I] });
    });

    test('follows the existing loose piece list for separators alone', () => {
        expect(parsePcFinderInput(',')).toEqual({ kind: 'fixed', hold: null, holdFromInput: false, draws: [] });
    });

    test('reads anything else with the pattern grammar', () => {
        expect(parsePcFinderInput('*p7')).toEqual({
            kind: 'pattern', pattern: '*P7', elements: [{ type: 'bag', set: ALL, count: 7 }],
        });
        expect(parsePcFinderInput(' t , * p4 ')).toEqual({
            kind: 'pattern',
            pattern: 'T,*P4',
            elements: [{ type: 'pieces', pieces: [T] }, { type: 'bag', set: ALL, count: 4 }],
        });
    });

    test('keeps a pattern that collapses to one sequence as a pattern', () => {
        const parsed = parsePcFinderInput('[T]!,I');
        expect(parsed).toEqual({
            kind: 'pattern',
            pattern: '[T]!,I',
            elements: [{ type: 'bag', set: [T], count: 1 }, { type: 'pieces', pieces: [I] }],
        });
        expect(parsePcFinderInput('[t]')).toMatchObject({ kind: 'pattern', pattern: '[T]' });
        expect(countPcFinderPattern(elementsOf('[T]!,I'), 2)).toBe(1);
    });

    test('yields a normalised pattern that parses to the same elements', () => {
        for (const text of ['*p7', ' t , * p4 ', '[ i o s z ] p 2 , [^ t] !', 'io,[^sz]p3,*']) {
            const parsed = parsePcFinderInput(text);
            if (parsed.kind !== 'pattern') {
                throw new Error(`not a pattern: ${text}`);
            }
            expect(parsed.pattern).toBe(text.replace(/\s/g, '').toUpperCase());
            expect(parsePcFinderPattern(parsed.pattern)).toEqual(parsed.elements);
        }
    });

    test('reports the position in the original text', () => {
        expect(parsePcFinderInput('TXI')).toEqual({ kind: 'error', position: 1 });
        expect(parsePcFinderInput(' * p9')).toEqual({ kind: 'error', position: 4 });
        expect(parsePcFinderInput('*p7,')).toEqual({ kind: 'error', position: 4 });
        expect(parsePcFinderInput('#Q=[I](T)X')).toEqual({ kind: 'error', position: 0 });
    });
});

describe('parsePcFinderPattern', () => {
    test('parses bags over all seven kinds', () => {
        expect(parsePcFinderPattern('*p7')).toEqual([{ type: 'bag', set: ALL, count: 7 }]);
        expect(parsePcFinderPattern('*!')).toEqual([{ type: 'bag', set: ALL, count: 7 }]);
        expect(parsePcFinderPattern('*')).toEqual([{ type: 'bag', set: ALL, count: 1 }]);
    });

    test('keeps the listed order for a listed set', () => {
        expect(parsePcFinderPattern('[IOSZ]p2')).toEqual([{ type: 'bag', set: [I, O, S, Z], count: 2 }]);
        expect(parsePcFinderPattern('[ZSOI]!')).toEqual([{ type: 'bag', set: [Z, S, O, I], count: 4 }]);
        expect(parsePcFinderPattern('[T]')).toEqual([{ type: 'bag', set: [T], count: 1 }]);
    });

    test('uses the fixed order for an excluding set', () => {
        expect(parsePcFinderPattern('[^T]p3')).toEqual([{ type: 'bag', set: [I, O, L, J, S, Z], count: 3 }]);
        expect(parsePcFinderPattern('[^ZSJLTO]')).toEqual([{ type: 'bag', set: [I], count: 1 }]);
    });

    test('parses fixed runs and comma separated elements', () => {
        expect(parsePcFinderPattern('T,*p4')).toEqual([
            { type: 'pieces', pieces: [T] },
            { type: 'bag', set: ALL, count: 4 },
        ]);
        expect(parsePcFinderPattern('LJ,[SZ]!,O')).toEqual([
            { type: 'pieces', pieces: [L, J] },
            { type: 'bag', set: [S, Z], count: 2 },
            { type: 'pieces', pieces: [O] },
        ]);
    });

    test('ignores case and whitespace', () => {
        expect(parsePcFinderPattern(' t i ,\n[ ^ t ] P 3 , * ! ')).toEqual([
            { type: 'pieces', pieces: [T, I] },
            { type: 'bag', set: [I, O, L, J, S, Z], count: 3 },
            { type: 'bag', set: ALL, count: 7 },
        ]);
    });

    test.each([
        ['', 0],
        ['TXI', 1],
        ['T*', 1],
        ['*T', 1],
        ['*!!', 2],
        ['*p7 7', 4],
        ['[IO', 3],
        ['[IO,*', 3],
        ['[', 1],
        ['[]', 1],
        ['[^]', 2],
        ['[TT]', 2],
        ['[^TIT]', 4],
        ['[^IOTLJSZ]', 8],
        ['*p', 2],
        ['*px', 2],
        ['*p0', 2],
        ['*p07', 2],
        ['*p8', 2],
        ['*p10', 2],
        ['[IO]p3', 5],
        ['[^T]p7', 5],
        ['T,', 2],
        ['*p7,', 4],
        ['*p7, ', 5],
        [',*', 0],
        ['*,,*', 2],
        ['T,*p4,[SZ', 9],
        ['T(I)', 1],
    ])('reports the first bad character of %j at %d', (pattern, position) => {
        expect(parsePcFinderPattern(pattern)).toEqual({ error: position });
    });

    test('validates the part beyond any later cut', () => {
        expect(parsePcFinderPattern('I,*!,*p9')).toEqual({ error: 7 });
    });
});

describe('patternDrawLength', () => {
    test('sums the draws of every element', () => {
        expect(patternDrawLength(elementsOf('*p7'))).toBe(7);
        expect(patternDrawLength(elementsOf('T,*p4'))).toBe(5);
        expect(patternDrawLength(elementsOf('IO,[^T]!,[SZ],*'))).toBe(10);
    });
});

describe('resolvePcFinderLength', () => {
    test('counts an initial hold as one piece when hold is used', () => {
        expect(resolvePcFinderLength({ pieceCount: 10, useHold: true, hasHold: true }))
            .toEqual({ required: 9, length: 10 });
    });

    test('looks one draw past the placed pieces when hold starts empty', () => {
        expect(resolvePcFinderLength({ pieceCount: 10, useHold: true, hasHold: false }))
            .toEqual({ required: 10, length: 11 });
    });

    test('ignores the initial hold when hold is not used', () => {
        expect(resolvePcFinderLength({ pieceCount: 10, useHold: false, hasHold: true }))
            .toEqual({ required: 10, length: 10 });
        expect(resolvePcFinderLength({ pieceCount: 10, useHold: false, hasHold: false }))
            .toEqual({ required: 10, length: 10 });
    });
});

describe('countPcFinderPattern', () => {
    test('counts whole patterns', () => {
        expect(countPcFinderPattern(elementsOf('*p7'), 7)).toBe(5040);
        expect(countPcFinderPattern(elementsOf('*p7,*'), 8)).toBe(35280);
        expect(countPcFinderPattern(elementsOf('[IOSZ]p2'), 2)).toBe(12);
        expect(countPcFinderPattern(elementsOf('TIO'), 3)).toBe(1);
    });

    test('counts only the first draws up to the cut', () => {
        const elements = elementsOf('I,*!,*!');
        expect(countPcFinderPattern(elements, 0)).toBe(1);
        expect(countPcFinderPattern(elements, 1)).toBe(1);
        expect(countPcFinderPattern(elements, 2)).toBe(7);
        expect(countPcFinderPattern(elements, 3)).toBe(42);
        expect(countPcFinderPattern(elements, 8)).toBe(5040);
        expect(countPcFinderPattern(elements, 9)).toBe(35280);
        expect(countPcFinderPattern(elementsOf('TIO,*p4'), 2)).toBe(1);
        expect(countPcFinderPattern(elementsOf('[^T]p3'), 2)).toBe(30);
    });

    test('counts all of a pattern shorter than the cut', () => {
        expect(countPcFinderPattern(elementsOf('T,*p4'), 11)).toBe(840);
    });

    test('returns Infinity instead of an inexact product', () => {
        expect(countPcFinderPattern(elementsOf('*!,*!,*!,*!'), 28)).toBe(5040 ** 4);
        expect(countPcFinderPattern(elementsOf('*!,*!,*!,*!,*!'), 35)).toBe(Infinity);
        expect(countPcFinderPattern(elementsOf('*!,*!,*!,*!,*!,*!,*!,*!'), 56)).toBe(Infinity);
        expect(countPcFinderPattern(elementsOf('*!,*!,*!,*!,*!'), 28)).toBe(5040 ** 4);
    });
});

describe('expandPcFinderPattern', () => {
    test('varies earlier elements slowest and orders a bag by position in its set', () => {
        expect(expandedText('[TIO]p2,[SZ]', 3)).toEqual([
            'TIS', 'TIZ', 'TOS', 'TOZ',
            'ITS', 'ITZ', 'IOS', 'IOZ',
            'OTS', 'OTZ', 'OIS', 'OIZ',
        ]);
        expect(expandedText('[^IOLJ]!', 3)).toEqual(['TSZ', 'TZS', 'STZ', 'SZT', 'ZTS', 'ZST']);
    });

    test('draws only the remaining pieces from a bag at the cut', () => {
        expect(expandedText('[TIO]p2,[SZ]', 2)).toEqual(['TI', 'TO', 'IT', 'IO', 'OT', 'OI']);
        expect(expandedText('[TIO]p2,[SZ]', 1)).toEqual(['T', 'I', 'O']);
        expect(expandedText('L,[TIO]!', 2)).toEqual(['LT', 'LI', 'LO']);
        expect(expandedText('I,*!,*!', 1)).toEqual(['I']);
        expect(expandedText('JLS,*', 2)).toEqual(['JL']);
    });

    test('gives one empty sequence for a cut at zero', () => {
        expect(expandPcFinderPattern(elementsOf('*p7'), 0)).toEqual([[]]);
    });

    test('expands all of a pattern shorter than the cut', () => {
        expect(expandedText('T,[SZ]!', 11)).toEqual(['TSZ', 'TZS']);
    });

    test('returns the same order on every call', () => {
        const elements = elementsOf('*p3,[SZ]!');
        expect(expandPcFinderPattern(elements, 4)).toEqual(expandPcFinderPattern(elements, 4));
    });

    test('matches the count without duplicates', () => {
        const patterns = ['*p7', '*p7,*', 'I,*!,*!', 'T,*p4', '[IOSZ]p2,[^T]p3', 'TIO', '[T]!,I', '*,*,*,LJ'];
        for (const pattern of patterns) {
            const elements = elementsOf(pattern);
            for (let length = 0; length <= patternDrawLength(elements) + 1; length += 1) {
                const count = countPcFinderPattern(elements, length);
                if (count <= 50000) {
                    const texts = expandPcFinderPattern(elements, length).map(pcFinderQueueText);
                    expect(texts).toHaveLength(count);
                    expect(new Set(texts).size).toBe(count);
                    const expectedLength = Math.min(length, patternDrawLength(elements));
                    expect(texts.every(text => text.length === expectedLength)).toBe(true);
                }
            }
        }
    });
});
