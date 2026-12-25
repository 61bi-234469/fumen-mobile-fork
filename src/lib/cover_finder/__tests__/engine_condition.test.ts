import { Piece } from '../../enums';
import { PcFinderCondition } from '../../pc_finder/types';
import { CoverBoard } from '../board';
import { buildCoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from '../engine';
import { CoverMemo } from '../memo';
import { CoverPlacement } from '../types';
import { randomSetup, refCanBuild, RefRules } from './fixtures/cover_reference';

let seed = 4242;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

const PIECES = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];
const TSPIN_ANY: PcFinderCondition = { kind: 'tspin', lines: 0, mini: true };
const TSD: PcFinderCondition = { kind: 'tspin', lines: 2, mini: false };
const TSS: PcFinderCondition = { kind: 'tspin', lines: 1, mini: true };
const QUAD: PcFinderCondition = { kind: 'quad' };
const B2B: PcFinderCondition = { kind: 'b2b' };
const SRS: RefRules = { rotationSystem: 'srs', use180: false, softdrop: true };
const SRS_PLUS: RefRules = { rotationSystem: 'srsPlus', use180: true, softdrop: true };

const context = (): CoverWalkContext => ({
    memoLimit: 8000000, memo: new CoverMemo(), deadline: Infinity, now: () => 0, calls: 0,
});

const emptyRows = (): number[] => Array.from({ length: 23 }, () => 0);

const walkerOf = (
    base: number[], setup: CoverPlacement[], rules: RefRules, condition: PcFinderCondition, useHold = true,
): CoverWalker => {
    const graph = buildCoverGraph(base, setup, new CoverBoard(rules));
    return new CoverWalker(graph, 0, useHold, context(), {
        condition, srsPlus: rules.rotationSystem === 'srsPlus',
    });
};

const judge = (walker: CoverWalker, draws: Piece[], hold: Piece | 0 = 0, plain = false): boolean => (
    walker.canBuild(hold, draws, new CoverSuffixes(1 << 16).intern(draws), plain)
);

// A T-Spin Double slot: rows 0 and 1 open under an overhang at (3, 2); the T ends pointing down at (4, 1)
const tsdBase = (): number[] => {
    const rows = emptyRows();
    rows[0] = 1023 & ~(1 << 4);
    rows[1] = 1023 & ~(0b111 << 3);
    rows[2] = 0b1111;
    return rows;
};
const TSD_T: CoverPlacement = { piece: Piece.T, cells: [4, 13, 14, 15] };

// A well in column 0, four rows deep: an upright I clears all four
const wellBase = (): number[] => {
    const rows = emptyRows();
    for (let y = 0; y < 4; y += 1) rows[y] = 1023 & ~1;
    return rows;
};
const WELL_I: CoverPlacement = { piece: Piece.I, cells: [0, 10, 20, 30] };

describe('Cover engine with a condition', () => {
    test('a T-Spin Double setup meets the T-Spin conditions that allow it, and B2B', () => {
        const base = tsdBase();
        for (const condition of [TSPIN_ANY, TSD, B2B]) {
            const walker = walkerOf(base, [TSD_T], SRS, condition);
            expect(walker.conditionReachable).toBe(true);
            expect(judge(walker, [Piece.T])).toBe(true);
            const steps = walker.witness(0, [Piece.T], new CoverSuffixes(16).intern([Piece.T]));
            expect(steps).toHaveLength(1);
            expect(steps[0]).toMatchObject({ spin: 'full', cleared: 2 });
            expect(steps[0].evidence).toBeDefined();
        }
        // The setup clears two lines at once: a T-Spin Single or a Quad cannot come from it
        for (const condition of [TSS, QUAD]) {
            const walker = walkerOf(base, [TSD_T], SRS, condition);
            expect(walker.conditionReachable).toBe(false);
            expect(judge(walker, [Piece.T])).toBe(false);
            expect(judge(walker, [Piece.T], 0, true)).toBe(true);
        }
    });

    test('the spin of a split T is judged on the board after the clear, not on the diagram', () => {
        // Row 1 fills first and is cleared; the T then has its stem in row 0 and its other cells in row 2, under
        // the overhang at (7, 3). On the diagram both cells beside the stem are in the full row 1 either way
        const T: CoverPlacement = { piece: Piece.T, cells: [6, 25, 26, 27] };
        const boardOf = (row0: number): number[] => {
            const rows = emptyRows();
            rows[0] = row0;
            rows[1] = 1023 & ~(0b111 << 5);
            rows[2] = 1023 & ~(0b111 << 5);
            rows[3] = 1 << 7;
            return rows;
        };
        // The J leaves (5, 0) empty: after the clear only two corners of the T are filled
        const j: CoverPlacement = { piece: Piece.J, cells: [7, 15, 16, 17] };
        const open = boardOf(1023 & ~(0b111 << 5));
        expect(judge(walkerOf(open, [j, T], SRS, TSPIN_ANY), [Piece.J, Piece.T], 0, true)).toBe(true);
        expect(walkerOf(open, [j, T], SRS, TSPIN_ANY).conditionReachable).toBe(false);
        expect(refCanBuild(open, [j, T], 0, [Piece.J, Piece.T], true, SRS, TSPIN_ANY)).toBe(false);
        // The L fills (5, 0), beside a filled (7, 0): three corners
        const l: CoverPlacement = { piece: Piece.L, cells: [5, 15, 16, 17] };
        const closed = boardOf(1023 & ~(0b11 << 5));
        const draws = [Piece.L, Piece.T];
        const walker = walkerOf(closed, [l, T], SRS, TSD);
        expect(judge(walker, draws)).toBe(true);
        expect(refCanBuild(closed, [l, T], 0, draws, true, SRS, TSD)).toBe(true);
        const steps = walker.witness(0, draws, new CoverSuffixes(16).intern(draws));
        expect(steps.map(({ spin, cleared }) => [spin, cleared])).toEqual([['none', 1], ['full', 2]]);
    });

    test('a Quad setup meets Quad and B2B, and no T-Spin condition', () => {
        const base = wellBase();
        expect(judge(walkerOf(base, [WELL_I], SRS, QUAD), [Piece.I])).toBe(true);
        expect(judge(walkerOf(base, [WELL_I], SRS, B2B), [Piece.I])).toBe(true);
        expect(walkerOf(base, [WELL_I], SRS, TSPIN_ANY).conditionReachable).toBe(false);
    });

    test('a setup that clears no lines keeps B2B and meets neither T-Spin nor Quad', () => {
        const setup: CoverPlacement[] = [{ piece: Piece.O, cells: [0, 1, 10, 11] }];
        expect(judge(walkerOf(emptyRows(), setup, SRS, B2B), [Piece.O])).toBe(true);
        expect(walkerOf(emptyRows(), setup, SRS, QUAD).conditionReachable).toBe(false);
        expect(walkerOf(emptyRows(), setup, SRS, TSPIN_ANY).conditionReachable).toBe(false);
    });

    test('B2B: a plain single breaks it, but a perfect clear keeps it under SRS+ only', () => {
        // Row 0 open in columns 0-3: a flat I clears it and empties the board
        const base = emptyRows();
        base[0] = 1023 & ~0b1111;
        const setup: CoverPlacement[] = [{ piece: Piece.I, cells: [0, 1, 2, 3] }];
        expect(judge(walkerOf(base, setup, SRS, B2B), [Piece.I])).toBe(false);
        expect(judge(walkerOf(base, setup, SRS, B2B), [Piece.I], 0, true)).toBe(true);
        expect(judge(walkerOf(base, setup, SRS_PLUS, B2B), [Piece.I])).toBe(true);
        // With garbage left above, the same clear is no perfect clear
        const dirty = base.slice();
        dirty[1] = 1 << 9;
        expect(judge(walkerOf(dirty, setup, SRS_PLUS, B2B), [Piece.I])).toBe(false);
    });

    test('the order matters: the condition holds only for queues whose order makes the spin', () => {
        // The O first fills (4, 0)... no: the T must come first, before the O seals the slot's roof
        const base = tsdBase();
        // An O on the right of the slot roof, resting on row 1: it does not cover the slot
        const setup: CoverPlacement[] = [TSD_T, { piece: Piece.O, cells: [26, 27, 36, 37] }];
        const walker = walkerOf(base, setup, SRS, TSD, false);
        const plainBoth = [judge(walker, [Piece.T, Piece.O], 0, true), judge(walker, [Piece.O, Piece.T], 0, true)];
        const withTsd = [judge(walker, [Piece.T, Piece.O]), judge(walker, [Piece.O, Piece.T])];
        // Whatever the board allows, the conditional verdict never exceeds the plain one and agrees with INPUT
        withTsd.forEach((built, index) => expect(!built || plainBoth[index]).toBe(true));
        expect(withTsd).toEqual([
            refCanBuild(base, setup, 0, [Piece.T, Piece.O], false, SRS, TSD),
            refCanBuild(base, setup, 0, [Piece.O, Piece.T], false, SRS, TSD),
        ]);
    });

    test('agrees with the reference judged by INPUT on random setups, queues and conditions', () => {
        const RULES: RefRules[] = [SRS_PLUS, SRS, { rotationSystem: 'srsPlus', use180: false, softdrop: false }];
        const CONDITIONS = [B2B, TSPIN_ANY, QUAD, B2B];
        let met = 0;
        let unmet = 0;
        for (let round = 0; round < 36; round += 1) {
            const rules = RULES[round % RULES.length];
            const condition = CONDITIONS[round % CONDITIONS.length];
            const base = emptyRows();
            const height = 1 + Math.floor(random() * 4);
            for (let y = 0; y < height; y += 1) {
                let row = 1023;
                const holes = 1 + Math.floor(random() * 3);
                for (let k = 0; k < holes; k += 1) row &= ~(1 << Math.floor(random() * 10));
                base[y] = row;
            }
            const setup = randomSetup(base, 2 + Math.floor(random() * 3), rules, random,
                round % 2 === 0 ? [Piece.T, Piece.I, Piece.O, Piece.L] : PIECES);
            if (setup.length < 2) continue;
            for (const useHold of [true, false]) {
                const walker = walkerOf(base, setup, rules, condition, useHold);
                const suffixes = new CoverSuffixes(1 << 16);
                for (let q = 0; q < 4; q += 1) {
                    const draws = setup.map(p => p.piece).sort(() => random() - 0.5);
                    if (random() < 0.3) draws.push(PIECES[Math.floor(random() * 7)]);
                    const ids = suffixes.intern(draws);
                    const plain = walker.canBuild(0, draws, ids, true);
                    const actual = walker.canBuild(0, draws, ids);
                    expect(plain).toBe(refCanBuild(base, setup, 0, draws, useHold, rules));
                    expect(actual).toBe(refCanBuild(base, setup, 0, draws, useHold, rules, condition));
                    if (actual) {
                        met += 1;
                        expect(walker.witness(0, draws, ids)).toHaveLength(setup.length);
                    } else if (plain) {
                        unmet += 1;
                    }
                }
            }
        }
        // Both "meets the condition" and "builds, but not with the condition" must occur
        expect(met).toBeGreaterThan(5);
        expect(unmet).toBeGreaterThan(5);
    });
});
