import { Piece, Rotation } from '../../enums';
import { getBlocks } from '../../piece';
import { PcFinderCondition } from '../../pc_finder/types';
import { CoverBoard } from '../board';
import { buildCoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from '../engine';
import { CoverMemo } from '../memo';
import { buildCoverShapeGraph, CoverPrepareBudget, CoverShapeIndex } from '../shape_graph';
import { COVER_MEMORY, COVER_TIMEOUT, CoverPlacement } from '../types';
import { refCanBuild, RefRules } from './fixtures/cover_reference';

const PIECES = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];

// Every tiling of the cells by tetrominoes on the diagram, written apart from the module: the lowest cell
// (smallest id) goes into each piece shape that fits there
const tilings = (cells: number[]): CoverPlacement[][] => {
    const shapes: { piece: Piece; offsets: number[][] }[] = [];
    for (const piece of PIECES) {
        const seen = new Set<string>();
        for (let rot = 0; rot < 4; rot += 1) {
            const blocks = getBlocks(piece, rot as Rotation).slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
            const offsets = blocks.map(([x, y]) => [x - blocks[0][0], y - blocks[0][1]]);
            const key = JSON.stringify(offsets);
            if (!seen.has(key)) {
                seen.add(key);
                shapes.push({ piece, offsets });
            }
        }
    }
    const result: CoverPlacement[][] = [];
    const visit = (left: Set<number>, chosen: CoverPlacement[]) => {
        if (left.size === 0) {
            result.push(chosen.slice());
            return;
        }
        const first = Math.min(...Array.from(left));
        for (const { piece, offsets } of shapes) {
            const placed = offsets.map(([dx, dy]) => {
                const x = first % 10 + dx;
                const y = Math.floor(first / 10) + dy;
                return x < 0 || x > 9 ? -1 : y * 10 + x;
            });
            if (!placed.every(cell => left.has(cell))) continue;
            placed.forEach(cell => left.delete(cell));
            chosen.push({ piece, cells: placed.sort((a, b) => a - b) });
            visit(left, chosen);
            chosen.pop();
            placed.forEach(cell => left.add(cell));
        }
    };
    visit(new Set(cells), []);
    return result;
};

const context = (): CoverWalkContext => ({
    memo: new CoverMemo(), memoLimit: 8000000, deadline: Infinity, now: () => 0, calls: 0,
});

const budget = (limit = 1e9) => new CoverPrepareBudget(limit, Infinity, () => 0);

const permutations = (pieces: Piece[]): Piece[][] => {
    if (pieces.length <= 1) return [pieces.slice()];
    const out: Piece[][] = [];
    const seen = new Set<string>();
    pieces.forEach((piece, i) => {
        for (const rest of permutations(pieces.filter((_, j) => j !== i))) {
            const queue = [piece, ...rest];
            const key = queue.join(',');
            if (!seen.has(key)) {
                seen.add(key);
                out.push(queue);
            }
        }
    });
    return out;
};

let seed = 11;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

interface Case {
    name: string;
    base: number[];
    cells: number[];
    rules: RefRules;
    // Queues to judge besides the orders of each tiling's own pieces
    extra?: Piece[][];
}

const rows = (...bits: number[]): number[] => {
    const all = Array.from({ length: 23 }, () => 0);
    bits.forEach((row, y) => { all[y] = row; });
    return all;
};

const SOFT_PLUS: RefRules = { rotationSystem: 'srsPlus', use180: true, softdrop: true };
const SOFT_SRS: RefRules = { rotationSystem: 'srs', use180: false, softdrop: true };
const HARD_PLUS: RefRules = { rotationSystem: 'srsPlus', use180: true, softdrop: false };

const CASES: Case[] = [
    { name: 'a 4x2 block on the floor', base: rows(), cells: [0, 1, 2, 3, 10, 11, 12, 13], rules: SOFT_PLUS },
    { name: 'a 2x4 column', base: rows(), cells: [4, 5, 14, 15, 24, 25, 34, 35], rules: SOFT_SRS },
    {
        name: 'a block that clears garbage rows on the way',
        base: rows(1023 & ~0b1111, 1023 & ~0b1111), cells: [0, 1, 2, 3, 10, 11, 12, 13], rules: SOFT_PLUS,
    },
    {
        // Rows 0 and 1 fill only after pieces in both, so a piece split by a cleared row must not count
        name: 'cells split by cleared rows',
        base: rows(1008, 783, 768), cells: [0, 1, 2, 3, 14, 15, 16, 17, 20, 21, 22, 23, 24, 25, 26, 27],
        rules: SOFT_PLUS, extra: [[Piece.I, Piece.I, Piece.O, Piece.O], [Piece.I, Piece.O, Piece.I, Piece.O]],
    },
    {
        // The I first makes an overhang, and the T spins under it for a double
        name: 'a T slot under an overhang, hard drop only',
        base: rows(1023 & ~0b10, 1023 & ~0b111), cells: [1, 10, 11, 12, 20, 21, 22, 23], rules: HARD_PLUS,
        extra: [[Piece.I, Piece.T], [Piece.T, Piece.I]],
    },
];

const CONDITIONS: (PcFinderCondition | undefined)[] = [
    undefined,
    { kind: 'tspin', lines: 0, mini: true },
    { kind: 'quad' },
    { kind: 'b2b' },
];

describe('buildCoverShapeGraph', () => {
    for (const shapeCase of CASES) {
        test(`the shape graph builds exactly what some tiling builds: ${shapeCase.name}`, () => {
            const cells = shapeCase.cells.slice().sort((a, b) => a - b);
            const all = tilings(cells);
            expect(all.length).toBeGreaterThan(0);
            const board = new CoverBoard(shapeCase.rules);
            const graph = buildCoverShapeGraph(shapeCase.base, new CoverShapeIndex(cells), board, budget());
            const queues = new Map<string, Piece[]>();
            for (const tiling of all) {
                for (const queue of permutations(tiling.map(p => p.piece))) queues.set(queue.join(','), queue);
            }
            for (const queue of shapeCase.extra || []) queues.set(queue.join(','), queue);
            for (const condition of CONDITIONS) {
                for (const useHold of [false, true]) {
                    const ctx = context();
                    const walker = new CoverWalker(graph, 1000, useHold, ctx, {
                        condition, srsPlus: shapeCase.rules.rotationSystem === 'srsPlus',
                    });
                    const suffixes = new CoverSuffixes(1 << 20);
                    queues.forEach((draws) => {
                        const holdPiece = useHold && random() < 0.3 ? PIECES[Math.floor(random() * 7)] : 0;
                        const got = walker.canBuild(holdPiece, draws, suffixes.intern(draws));
                        const want = all.some(tiling => refCanBuild(
                            shapeCase.base, tiling, holdPiece, draws, useHold, shapeCase.rules, condition,
                        ));
                        if (got !== want) {
                            throw new Error(`${JSON.stringify({ condition, useHold, holdPiece, draws })}: ${got} vs ${want}`);
                        }
                    });
                }
            }
        });
    }

    test('pruning by the cells left changes no verdict', () => {
        const cells = [0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23];
        const board = new CoverBoard(SOFT_PLUS);
        const pruned = buildCoverShapeGraph(rows(), new CoverShapeIndex(cells), board, budget());
        const full = buildCoverShapeGraph(rows(), new CoverShapeIndex(cells), board, budget(), { noPruning: true });
        expect(pruned.pruned).toBeGreaterThan(0);
        expect(full.stateCount).toBeGreaterThan(pruned.stateCount);
        const a = new CoverWalker(pruned, 1, true, context());
        const b = new CoverWalker(full, 2, true, context());
        const suffixes = new CoverSuffixes(1 << 20);
        for (const queue of permutations([Piece.I, Piece.O, Piece.L, Piece.J])) {
            const ids = suffixes.intern(queue);
            expect(a.canBuild(0, queue, ids)).toBe(b.canBuild(0, queue, ids));
        }
    });

    test('a shape that cannot be split stops before the search', () => {
        // Two separate pairs of cells: each part has two cells
        const graph = buildCoverShapeGraph(
            rows(), new CoverShapeIndex([0, 1, 5, 6]), new CoverBoard(SOFT_PLUS), budget(),
        );
        expect(graph.untileable).toBe(true);
        expect(graph.buildable).toBe(false);
        expect(graph.stateCount).toBe(1);
    });

    test('a shape in the air can be split but not built', () => {
        const graph = buildCoverShapeGraph(
            rows(), new CoverShapeIndex([50, 51, 52, 53]), new CoverBoard(SOFT_PLUS), budget(),
        );
        expect(graph.untileable).toBe(false);
        expect(graph.buildable).toBe(false);
    });

    test('the shape graph of a single tiling matches the setup graph', () => {
        const cells = [0, 1, 2, 3, 10, 11, 12, 13];
        const board = new CoverBoard(SOFT_PLUS);
        const graph = buildCoverShapeGraph(rows(), new CoverShapeIndex(cells), board, budget());
        for (const tiling of tilings(cells)) {
            const setup = buildCoverGraph(rows(), tiling, board);
            const ids = tiling.map(p => `${p.piece}:${p.cells.join('.')}`);
            const onGraph = graph.placements.some((p, j) => graph.kept[j] && ids.includes(`${p.piece}:${p.cells.join('.')}`));
            if (setup.buildable) expect(onGraph).toBe(true);
        }
    });

    test('stops on the memory budget and on the deadline', () => {
        const cells = [0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23, 30, 31, 32, 33];
        const board = new CoverBoard(SOFT_PLUS);
        expect(() => buildCoverShapeGraph(rows(), new CoverShapeIndex(cells), board, budget(50)))
            .toThrow(COVER_MEMORY);
        let clock = 0;
        const late = new CoverPrepareBudget(1e9, 10, () => {
            clock += 1;
            return clock;
        });
        expect(() => buildCoverShapeGraph(rows(), new CoverShapeIndex(cells), board, late)).toThrow(COVER_TIMEOUT);
    });
});
