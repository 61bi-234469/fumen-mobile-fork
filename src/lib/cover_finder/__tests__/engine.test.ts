import { Piece } from '../../enums';
import { Field } from '../../fumen/field';
import { CoverBoard } from '../board';
import { buildCoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from '../engine';
import { CoverMemo } from '../memo';
import { COVER_MEMORY, CoverPlacement } from '../types';
import { randomSetup, refCanBuild, RefRules, toField } from './fixtures/cover_reference';

let seed = 77;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

const PIECES = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];

const context = (memoLimit = 8000000): CoverWalkContext => ({
    memoLimit, memo: new CoverMemo(), deadline: Infinity, now: () => 0, calls: 0,
});

const randomBase = (): number[] => {
    const rows = Array.from({ length: 23 }, () => 0);
    const kind = random();
    if (kind < 0.3) return rows;
    // A few nearly full rows so that setups clear lines on the way
    const height = 1 + Math.floor(random() * 4);
    for (let y = 0; y < height; y += 1) {
        let row = 1023;
        const holes = 1 + Math.floor(random() * 3);
        for (let k = 0; k < holes; k += 1) row &= ~(1 << Math.floor(random() * 10));
        rows[y] = row;
    }
    return rows;
};

const shuffle = <T>(list: T[]): T[] => {
    const result = list.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
};

// Queues around the setup's own pieces: its pieces shuffled, sometimes with a stray piece or two
const randomQueue = (setup: CoverPlacement[]): Piece[] => {
    const queue = shuffle(setup.map(p => p.piece));
    const extra = Math.floor(random() * 3);
    for (let k = 0; k < extra; k += 1) {
        queue.splice(Math.floor(random() * (queue.length + 1)), 0, PIECES[Math.floor(random() * 7)]);
    }
    if (random() < 0.2) queue.splice(Math.floor(random() * queue.length), 1);
    return queue;
};

// Every step of a witness fits, rests on the board, is reachable as the engine claims, and fills the setup
const replay = (base: number[], setup: CoverPlacement[], steps: ReturnType<CoverWalker['witness']>) => {
    let field: Field = toField(base);
    let tracked: number[] = Array.from({ length: 23 }, (_, r) => r);
    let nextId = 23;
    const ids = new Set<string>();
    for (const step of steps) {
        expect(field.canPut(step.piece, step.rotation, step.x, step.y)).toBe(true);
        expect(field.isOnGround(step.piece, step.rotation, step.x, step.y)).toBe(true);
        field.put({ type: step.piece, rotation: step.rotation, coordinate: { x: step.x, y: step.y } });
        const filled: number[] = [];
        for (let y = 0; y < 23; y += 1) {
            let full = true;
            for (let x = 0; x < 10; x += 1) if (field.get(x, y) === Piece.Empty) full = false;
            if (full) filled.push(y);
        }
        expect(step.cleared).toBe(filled.length);
        ids.add(`${step.piece}:${step.cells.join('.')}`);
        tracked = tracked.filter((_, y) => filled.indexOf(y) === -1);
        while (tracked.length < 23) {
            tracked.push(nextId);
            nextId += 1;
        }
        field.clearLine();
        field = field.copy();
    }
    expect(Array.from(ids).sort()).toEqual(setup.map(p => `${p.piece}:${p.cells.join('.')}`).sort());
};

const RULES: RefRules[] = [
    { rotationSystem: 'srsPlus', use180: true, softdrop: true },
    { rotationSystem: 'srs', use180: false, softdrop: true },
    { rotationSystem: 'srsPlus', use180: false, softdrop: false },
];

describe('Cover engine', () => {
    test('agrees with the reference on random setups and queues', () => {
        let built = 0;
        let failed = 0;
        for (let round = 0; round < 45; round += 1) {
            const rules = RULES[round % RULES.length];
            const base = randomBase();
            const setup = randomSetup(base, 3 + Math.floor(random() * 3), rules, random);
            if (setup.length < 3) continue;
            const board = new CoverBoard(rules);
            const graph = buildCoverGraph(base, setup, board);
            const suffixes = new CoverSuffixes(1 << 20);
            for (const useHold of [true, false]) {
                const walker = new CoverWalker(graph, 0, useHold, context());
                for (let q = 0; q < 5; q += 1) {
                    const draws = randomQueue(setup);
                    const hold: Piece | 0 = random() < 0.3 ? PIECES[Math.floor(random() * 7)] : 0;
                    const ids = suffixes.intern(draws);
                    const actual = walker.canBuild(hold, draws, ids);
                    expect(actual).toBe(refCanBuild(base, setup, hold, draws, useHold, rules));
                    if (actual) {
                        built += 1;
                        replay(base, setup, walker.witness(hold, draws, ids));
                    } else {
                        failed += 1;
                    }
                }
            }
        }
        // The sample must exercise both verdicts
        expect(built).toBeGreaterThan(20);
        expect(failed).toBeGreaterThan(20);
    });

    test('a setup that clears a line and builds on the filled-in row', () => {
        // Row 0 is full but for columns 0-3: an I there clears it, then an O goes on the new floor row 23
        const base = Array.from({ length: 23 }, () => 0);
        base[0] = 1023 & ~0b1111;
        const setup: CoverPlacement[] = [
            { piece: Piece.I, cells: [0, 1, 2, 3] },
            { piece: Piece.O, cells: [10, 11, 20, 21] },
        ];
        const rules: RefRules = { rotationSystem: 'srs', use180: false, softdrop: true };
        const graph = buildCoverGraph(base, setup, new CoverBoard(rules));
        expect(graph.buildable).toBe(true);
        const walker = new CoverWalker(graph, 0, false, context());
        const suffixes = new CoverSuffixes(1024);
        const io = [Piece.I, Piece.O];
        const oi = [Piece.O, Piece.I];
        expect(walker.canBuild(0, io, suffixes.intern(io))).toBe(true);
        // The O first sits on row 1 of the board: the same cells while row 0 still stands
        expect(walker.canBuild(0, oi, suffixes.intern(oi))).toBe(refCanBuild(base, setup, 0, oi, false, rules));
        const steps = walker.witness(0, io, suffixes.intern(io));
        expect(steps[0].cleared).toBe(1);
        expect(steps[1].y).toBe(0);
    });

    test('an I that clears four rows of garbage still leaves room for the pieces after it', () => {
        // Rows 0-3 are full but for column 9: the upright I clears all four, then the O sits on the new floor
        const base = Array.from({ length: 23 }, (_, r) => (r < 4 ? 0x1FF : 0));
        const rules: RefRules = { rotationSystem: 'srs', use180: false, softdrop: true };
        const io = [Piece.I, Piece.O];
        for (const oCells of [[40, 41, 50, 51], [48, 49, 58, 59]]) {
            const setup: CoverPlacement[] = [
                { piece: Piece.I, cells: [9, 19, 29, 39] },
                { piece: Piece.O, cells: oCells },
            ];
            const graph = buildCoverGraph(base, setup, new CoverBoard(rules));
            expect(graph.buildable).toBe(true);
            const walker = new CoverWalker(graph, 0, false, context());
            expect(walker.canBuild(0, io, new CoverSuffixes(1024).intern(io))).toBe(true);
            expect(refCanBuild(base, setup, 0, io, false, rules)).toBe(true);
        }
    });

    test('swapping hold and current shares the verdict but preserves the actual move', () => {
        const graph = buildCoverGraph(Array(23).fill(0), [{ piece: Piece.I, cells: [0, 1, 2, 3] }],
                                      new CoverBoard({ rotationSystem: 'srs', use180: false, softdrop: true }));
        const ctx = context(1);
        const walker = new CoverWalker(graph, 0, true, ctx);
        const suffixes = new CoverSuffixes(16);
        expect(walker.canBuild(Piece.I, [Piece.T], suffixes.intern([Piece.T]))).toBe(true);
        const ids = suffixes.intern([Piece.I]);
        expect(walker.canBuild(Piece.T, [Piece.I], ids)).toBe(true);
        expect(walker.witness(Piece.T, [Piece.I], ids)[0].hold).toBe('none');
        expect(ctx.memo.size).toBe(1);
    });

    test('an unbuildable setup has no finishing path', () => {
        // An O floating in the air can never rest there
        const base = Array.from({ length: 23 }, () => 0);
        const setup: CoverPlacement[] = [{ piece: Piece.O, cells: [50, 51, 60, 61] }];
        const graph = buildCoverGraph(base, setup, new CoverBoard({
            rotationSystem: 'srs', use180: false, softdrop: true,
        }));
        expect(graph.buildable).toBe(false);
        const walker = new CoverWalker(graph, 0, true, context());
        expect(walker.canBuild(0, [Piece.O], new CoverSuffixes(16).intern([Piece.O]))).toBe(false);
    });

    test('the memo limit stops the walk', () => {
        const base = Array.from({ length: 23 }, () => 0);
        const setup = randomSetup(base, 5, { rotationSystem: 'srs', use180: false, softdrop: true }, random);
        const graph = buildCoverGraph(base, setup, new CoverBoard({
            rotationSystem: 'srs', use180: false, softdrop: true,
        }));
        const walker = new CoverWalker(graph, 0, true, context(1));
        const draws = setup.map(p => p.piece).reverse();
        expect(() => walker.canBuild(0, draws, new CoverSuffixes(1024).intern(draws))).toThrow(COVER_MEMORY);
    });
});
