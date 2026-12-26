import { Piece, Rotation } from '../../enums';
import { getBlocks } from '../../piece';
import {
    buildPcFinderKicks, PC_FINDER_MEMORY, PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PC_FINDER_TIMEOUT,
    PcFinderEngine, PcFinderRules,
} from '../engine';
import { expandPcFinderPattern, parsePcFinderPattern } from '../pattern';
import { runPcFinderSearch } from '../search';
import { PcFinderRequest, PcFinderResponse, PcFinderSolution, PcFinderStep } from '../types';
import { toField } from './fixtures/spin_reference';

const LIMITS = { memoLimit: 8000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT };
const SRS: PcFinderRules = { rotationSystem: 'srs', use180: false, softdrop: true, hold: true };

// Input A of the PoC: four rows with the left four columns filled, draws *p7
const INPUT_A = [15, 15, 15, 15];

const request = (overrides: Partial<PcFinderRequest>): PcFinderRequest => ({
    runId: 1,
    rows: INPUT_A,
    hold: 0,
    condition: { kind: 'none' },
    queues: { kind: 'pattern', pattern: '*p7', length: 7 },
    rotationSystem: 'srs',
    use180: false,
    softdrop: true,
    useHold: true,
    solutionLimit: 500,
    timeLimitMs: 600000,
    enumerateTimeLimitMs: 600000,
    memoLimit: 8000000,
    ...overrides,
});

interface Outcome {
    last: PcFinderResponse;
    solutions: PcFinderSolution[];
    fails: string[];
}

const run = (overrides: Partial<PcFinderRequest>): Outcome => {
    const responses: PcFinderResponse[] = [];
    runPcFinderSearch(request(overrides), { now: () => 0, post: response => responses.push(response) });
    const solutions: PcFinderSolution[] = [];
    const fails: string[] = [];
    for (const response of responses) {
        if (response.type !== 'error') {
            solutions.push(...response.newSolutions);
            fails.push(...response.newFailQueues);
        }
    }
    return { solutions, fails, last: responses[responses.length - 1] };
};

const expand = (pattern: string, length: number): Piece[][] => {
    const elements = parsePcFinderPattern(pattern);
    if (!Array.isArray(elements)) {
        throw new Error('bad pattern');
    }
    return expandPcFinderPattern(elements, length);
};

describe('pc finder engine: values fixed by the PoC', () => {
    test('input A, SRS, soft drop, hold: every queue succeeds and there are 245 solutions', () => {
        const outcome = run({});
        expect(outcome.last).toMatchObject({
            type: 'done', enumeration: 'complete', total: 5040, success: 5040, fail: 0,
        });
        expect(outcome.solutions.length).toBe(245);
        expect(new Set(outcome.solutions.map(solution => solution.id)).size).toBe(245);
        if (outcome.last.type === 'done') {
            const counts = outcome.last.queueCounts || {};
            expect(Object.keys(counts).length).toBe(245);
            expect(Object.keys(counts).every(id => counts[id] >= 1 && counts[id] <= 5040)).toBe(true);
        }
    });

    test('input A, hard drop only: 4,932 of 5,040', () => {
        const outcome = run({ softdrop: false, solutionLimit: 1 });
        expect(outcome.last).toMatchObject({
            type: 'done', enumeration: 'limit', total: 5040, success: 4932, fail: 108,
        });
        expect(outcome.fails.length).toBe(108);
        expect(outcome.solutions.length).toBe(1);
    });

    test('input A, without hold: 1,902 of 5,040', () => {
        const outcome = run({
            useHold: false, queues: { kind: 'pattern', pattern: '*p7', length: 6 }, solutionLimit: 1,
        });
        expect(outcome.last).toMatchObject({ type: 'done', total: 5040, success: 1902, fail: 3138 });
    });
});

describe('pc finder engine: rules', () => {
    // One row whose only empty cells are columns 3 to 6
    const oneRow = [1023 & ~(15 << 3)];

    test('a held piece with no draws is placed as the last move', () => {
        const outcome = run({ rows: oneRow, hold: Piece.I, queues: { kind: 'fixed', draws: [] } });
        expect(outcome.last).toMatchObject({ type: 'done', enumeration: 'complete', total: 1, success: 1, fail: 0 });
        expect(outcome.solutions.length).toBe(1);
        expect(outcome.solutions[0].steps).toEqual([
            expect.objectContaining({ piece: Piece.I, hold: 'last', cleared: 1, cells: [3, 4, 5, 6] }),
        ]);
        expect(outcome.solutions[0]).toMatchObject({ hold: Piece.I, queue: '', pieces: 'I', hasEarlyPc: false });
    });

    test('an empty fixed queue still counts as one queue', () => {
        const outcome = run({ rows: oneRow, hold: 0, queues: { kind: 'fixed', draws: [] } });
        expect(outcome.last).toMatchObject({ type: 'done', total: 1, success: 0, fail: 1 });
        expect(outcome.fails).toEqual(['']);
    });

    test('without hold the initial hold piece is ignored', () => {
        const ignored = run({ rows: oneRow, hold: Piece.I, useHold: false, queues: { kind: 'fixed', draws: [] } });
        expect(ignored.last).toMatchObject({ success: 0, fail: 1 });
        const drawn = run({ rows: oneRow, hold: Piece.O, useHold: false, queues: { kind: 'fixed', draws: [Piece.I] } });
        expect(drawn.last).toMatchObject({ success: 1, fail: 0 });
        expect(drawn.solutions[0]).toMatchObject({ hold: 0 });
    });

    test('an initial hold piece gives the same verdicts as the same piece at the head of the draws', () => {
        const rows = [63, 63, 63, 63];
        for (const draws of expand('[IOLJ]p4', 4)) {
            const held = new PcFinderEngine(SRS, LIMITS).canClear(rows, 4, draws[0], draws.slice(1));
            const drawn = new PcFinderEngine(SRS, LIMITS).canClear(rows, 4, 0, draws);
            expect(held).toBe(drawn);
        }
    });

    test('the same input gives the same result', () => {
        const queues = { kind: 'pattern' as const, pattern: '[OLJSZ]p5', length: 5 };
        const options = { queues, rows: [63, 63, 63, 63] };
        const first = run(options);
        const second = run(options);
        expect(second.last).toEqual(first.last);
        expect(second.solutions).toEqual(first.solutions);
        expect(second.fails).toEqual(first.fails);
        expect(first.solutions.length).toBeGreaterThan(0);
        expect(first.fails.length).toBeGreaterThan(0);
    });

    test('reusing a board across queues keeps the upper rows and target height distinct', () => {
        const engine = new PcFinderEngine(SRS, LIMITS);
        const rows = [255, 255, 255, 255, 255, 255];
        const draws = [Piece.O, Piece.O, Piece.O];
        expect(engine.canClear(rows, 6, 0, draws)).toBe(true);
        expect(engine.canClear([255, 255, 255, 255, 255, 1020], 6, 0, draws)).toBe(false);
        expect(engine.canClear(rows, 4, 0, draws)).toBe(true);
        expect(engine.witness(rows, 4, 0, draws).steps().length).toBe(2);
    });

    test('a short queue fails a condition without spending a memo entry', () => {
        const engine = new PcFinderEngine({
            ...SRS, condition: { kind: 'quad' },
        }, { ...LIMITS, memoLimit: 1 });
        expect(engine.canClear(INPUT_A, 4, 0, [Piece.I])).toBe(false);
        // The checks rule the state out, and a conditional search does not store what they rule out
        expect(engine.memoSize).toBe(0);
    });

    test('six rows can be searched', () => {
        const rows = [255, 255, 255, 255, 255, 255];
        const outcome = run({ rows, queues: { kind: 'fixed', draws: [Piece.O, Piece.O, Piece.O] } });
        expect(outcome.last).toMatchObject({ type: 'done', enumeration: 'complete', success: 1 });
        expect(outcome.solutions.length).toBe(1);
    });
});

describe('pc finder engine: perfect clears on the way', () => {
    // Bottom row with the right six columns filled, three lines
    const rows = [1008, 0, 0];
    const draws = [Piece.O, Piece.I, Piece.O, Piece.O, Piece.O, Piece.O];

    test('one solution is reached both with and without emptying the board early', () => {
        const engine = new PcFinderEngine(SRS, LIMITS);
        const marks = new Map<string, Set<boolean>>();
        engine.enumerate(rows, 3, 0, draws, (id, earlyPc) => {
            const set = marks.get(id) || new Set<boolean>();
            set.add(earlyPc);
            marks.set(id, set);
        });
        const both = Array.from(marks.values()).filter(set => set.has(true) && set.has(false));
        expect(both.length).toBeGreaterThan(0);
    });

    test('the search marks such a solution', () => {
        const outcome = run({ rows, queues: { draws, kind: 'fixed' } });
        expect(outcome.last).toMatchObject({ type: 'done', enumeration: 'complete', success: 1 });
        const early = new Set(outcome.solutions.filter(solution => solution.hasEarlyPc).map(solution => solution.id));
        if (outcome.last.type === 'done') {
            outcome.last.newEarlyPcIds.forEach(id => early.add(id));
        }
        expect(early.size).toBeGreaterThan(0);
    });
});

describe('pc finder engine: equivalent states and rotations', () => {
    test('an empty hold before A shares its memo entry with A held', () => {
        const queues = expand('*p7', 7);
        for (const draws of queues.slice(0, 40)) {
            const engine = new PcFinderEngine(SRS, LIMITS);
            const verdict = engine.canClear(INPUT_A, 4, 0, draws);
            const size = engine.memoSize;
            // The first lookup of the held form is a hit, so nothing new is stored
            expect(engine.canClear(INPUT_A, 4, draws[0], draws.slice(1))).toBe(verdict);
            expect(engine.memoSize).toBe(size);
            const separate = new PcFinderEngine(SRS, LIMITS);
            expect(separate.canClear(INPUT_A, 4, draws[0], draws.slice(1))).toBe(verdict);
        }
    });

    // Equal to the memo-free reference (with its redundant stock) is checked in engine_reference.test.ts
    test('the same piece twice in a row gives the solutions of that piece held', () => {
        const engine = new PcFinderEngine(SRS, LIMITS);
        const solutions = (hold: Piece | 0, draws: Piece[]): string[] => {
            const ids = new Set<string>();
            engine.enumerate(INPUT_A, 4, hold, draws, (id) => {
                ids.add(id);
            });
            return Array.from(ids).sort();
        };
        // Stocking the first I to play the second one reaches the state that placing the first one reaches
        const twice = [Piece.I, Piece.I, Piece.L, Piece.J, Piece.O, Piece.T];
        expect(engine.canClear(INPUT_A, 4, 0, twice)).toBe(true);
        expect(solutions(0, twice)).toEqual(solutions(Piece.I, twice.slice(1)));
    });

    const translation = (piece: Piece, from: number, to: number): number[] | undefined => {
        const a = getBlocks(piece, from as Rotation).map(([x, y]) => [x, y]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        const b = getBlocks(piece, to as Rotation).map(([x, y]) => [x, y]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
        const dx = b[0][0] - a[0][0];
        const dy = b[0][1] - a[0][1];
        return a.every((cell, k) => b[k][0] - cell[0] === dx && b[k][1] - cell[1] === dy) ? [dx, dy] : undefined;
    };

    test('a rotated O keeps its cells, so rotation 0 gives every O placement', () => {
        for (const [system, use180] of [['srs', false], ['srsPlus', true]] as const) {
            const kicks = buildPcFinderKicks(system, use180)[Piece.O];
            for (let rot = 0; rot < 4; rot += 1) {
                for (const kick of kicks[rot]) {
                    // One candidate, whose offset cancels the shift of the origin
                    expect(kick.offsets).toHaveLength(1);
                    const shift = translation(Piece.O, rot, kick.toRot);
                    expect(shift).toBeDefined();
                    expect([kick.offsets[0][0] + shift![0], kick.offsets[0][1] + shift![1]]).toEqual([0, 0]);
                }
            }
        }
    });

    test('rotations r and r + 2 of I, S and Z cover the same cells when dropped straight down', () => {
        for (const piece of [Piece.I, Piece.S, Piece.Z]) {
            expect(translation(piece, 0, 2)).toBeDefined();
            expect(translation(piece, 1, 3)).toBeDefined();
        }
        for (const piece of [Piece.L, Piece.J, Piece.T]) {
            expect(translation(piece, 0, 2)).toBeUndefined();
            expect(translation(piece, 1, 3)).toBeUndefined();
        }
    });
});

describe('pc finder engine: limits', () => {
    test('the memo limit stops the search instead of failing', () => {
        const outcome = run({ memoLimit: 50 });
        expect(outcome.last).toMatchObject({ type: 'stopped', reason: 'memory', total: 5040 });
        if (outcome.last.type === 'stopped') {
            expect(outcome.last.success + outcome.last.fail).toBeLessThan(5040);
        }
    });

    test('the memo limit counts stored states', () => {
        const engine = new PcFinderEngine(SRS, { ...LIMITS, memoLimit: 30 });
        try {
            for (const draws of expand('*p7', 7)) {
                engine.canClear(INPUT_A, 4, 0, draws);
            }
            throw new Error('expected the memory limit');
        } catch (error) {
            expect(error).toBe(PC_FINDER_MEMORY);
        }
        expect(engine.memoSize).toBe(30);
    });

    test('too many distinct queue suffixes stop the search', () => {
        const engine = new PcFinderEngine(SRS, { ...LIMITS, suffixLimit: 3 });
        expect(() => engine.canClear(INPUT_A, 4, 0, [Piece.I, Piece.O, Piece.T])).toThrow(PC_FINDER_MEMORY);
    });

    test('too many visited states stop the enumeration', () => {
        const engine = new PcFinderEngine(SRS, { ...LIMITS, seenLimit: 3 });
        const draws = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];
        expect(engine.canClear(INPUT_A, 4, 0, draws)).toBe(true);
        expect(() => engine.enumerate(INPUT_A, 4, 0, draws, () => undefined)).toThrow(PC_FINDER_MEMORY);
    });

    test('a verdict cut short by the deadline is not stored as a failure', () => {
        const rules = { ...SRS, hold: false };
        const engine = new PcFinderEngine(rules, LIMITS);
        engine.now = () => 1;
        let interrupted = 0;
        for (const draws of expand('*p7', 6).slice(0, 400)) {
            engine.deadline = 0;
            let cut = false;
            try {
                engine.canClear(INPUT_A, 4, 0, draws);
            } catch (error) {
                expect(error).toBe(PC_FINDER_TIMEOUT);
                cut = true;
            }
            if (!cut) {
                continue;
            }
            interrupted += 1;
            engine.deadline = Infinity;
            const resumed = engine.canClear(INPUT_A, 4, 0, draws);
            expect(resumed).toBe(new PcFinderEngine(rules, LIMITS).canClear(INPUT_A, 4, 0, draws));
        }
        expect(interrupted).toBeGreaterThan(0);
    });
});

// Plays steps on Field as the import would; true when every step rests on the board and the board ends empty
const replaysToEmpty = (rows: number[], steps: PcFinderStep[]): boolean => {
    const field = toField(rows);
    for (const step of steps) {
        if (!field.canPut(step.piece, step.rotation, step.x, step.y)
            || !field.isOnGround(step.piece, step.rotation, step.x, step.y)) {
            return false;
        }
        field.put({ type: step.piece, rotation: step.rotation, coordinate: { x: step.x, y: step.y } });
        field.clearLine();
    }
    for (let y = 0; y < rows.length; y += 1) {
        for (let x = 0; x < 10; x += 1) {
            if (field.get(x, y) !== Piece.Empty) {
                return false;
            }
        }
    }
    return true;
};

describe('pc finder engine: a walk of some placements only', () => {
    // Every arrival of a solution: its id, the early mark and the sequence
    const arrivals = (rows: number[], draws: Piece[], only?: ReadonlySet<number>): string[] => {
        const found: string[] = [];
        new PcFinderEngine(SRS, LIMITS).enumerate(rows, rows.length, 0, draws, (id, early, steps) => {
            found.push(JSON.stringify([id, early, steps()]));
        }, only);
        return found;
    };
    const placementsOf = (id: string): number[] => id.split('.').map(value => parseInt(value, 36));

    test.each<[string, number[], Piece[]]>([
        ['six pieces', INPUT_A, expand('TILJSZO', 7)[0]],
        ['an early perfect clear in some', [1020, 1020, 0, 0], expand('OIOILL', 6)[0]],
    ])('gives the solutions made of them in the same order and with the same sequences: %s', (_, rows, draws) => {
        const all = arrivals(rows, draws);
        const ids = Array.from(new Set(all.map(text => JSON.parse(text)[0] as string)));
        expect(ids.length).toBeGreaterThan(2);
        const pairs = ids.map((id, index) => [id, ids[(index + 1) % ids.length]]);
        for (const wanted of [...ids.map(id => [id]), ...pairs]) {
            const only = new Set(wanted.flatMap(placementsOf));
            const made = all.filter(text => (
                placementsOf(JSON.parse(text)[0]).every(placement => only.has(placement))
            ));
            expect(made.length).toBeGreaterThan(0);
            expect(arrivals(rows, draws, only)).toEqual(made);
        }
        expect(arrivals(rows, draws, new Set())).toEqual([]);
    });
});

describe('pc finder engine: seven to ten rows', () => {
    // Pieces in the order of the enum letters: I=1 L=2 O=3 Z=4 T=5 J=6 S=7
    const queue = (text: string): Piece[] => text.split('').map(letter => 'ILOZTJS'.indexOf(letter) + 1 as Piece);

    test('solution ids up to six rows keep their 6-bit packing', () => {
        // Recorded with the engine of 0eb0ebe, before ten rows were allowed
        const engine = new PcFinderEngine(SRS, LIMITS);
        const draws = queue('TILJSZO');
        expect(engine.canClear(INPUT_A, 4, 0, draws)).toBe(true);
        expect(engine.witness(INPUT_A, 4, 0, draws).id).toBe('cj0cz.l4xel.v8ko7.1ekw3z.1q6dnn.21vyg5');
        const ids: string[] = [];
        engine.enumerate(INPUT_A, 4, 0, draws, (id) => {
            if (ids.indexOf(id) === -1) {
                ids.push(id);
            }
        });
        expect(ids.length).toBe(15);
        expect(ids.slice(0, 4)).toEqual([
            'cj0cz.l4xel.v8ko7.1ekw3z.1q6dnn.21vyg5', 'cj0cz.lgcrr.v2uos.1ekw3z.1q6dnn.21vyg5',
            'fp607.mob8d.1585i4.1eqllc.1om6xv.205656', 'c7le9.n0jhj.ulqqr.188l5x.1f20k2.1oxf16',
        ]);
        const six = [15, 15, 15, 15, 15, 15];
        expect(engine.witness(six, 6, 0, queue('IOTLJSZIOT')).id)
            .toBe('amikn.dthkm.mp44d.v8jo3.11kuyj.1g5yxl.1l9c1l.1tsuen.222d65');
        expect(engine.witness(six, 6, 0, queue('LJIOTSZIOT')).id)
            .toBe('bfvc7.gytv3.km3yo.w6sk9.zcypj.1a060r.1juut6.1p1me4.20mztw');
    });

    test('a 26-piece queue clears ten empty rows, and its steps replay with 7-bit ids', () => {
        const rows = Array.from({ length: 10 }, () => 0);
        const draws = queue('IOTLJSZTLIOJZSITOLJSZIOTLJ');
        const engine = new PcFinderEngine(SRS, LIMITS);
        expect(engine.canClear(rows, 10, 0, draws)).toBe(true);
        const found = engine.witness(rows, 10, 0, draws);
        const steps = found.steps();
        expect(steps.length).toBe(25);
        expect(replaysToEmpty(rows, steps)).toBe(true);
        // Every id is the piece and its four tracked cells, 7 bits each
        const expected = steps.map(step => (
            (step.piece * 268435456 + ((step.cells[0] * 128 + step.cells[1]) * 128 + step.cells[2]) * 128
                + step.cells[3]).toString(36)
        ));
        expect(found.id.split('.').sort()).toEqual(expected.sort());
        expect(steps.some(step => step.cells.some(cell => cell >= 64))).toBe(true);
    });

    test('boards that differ in one of rows 6 to 9 share no memo or candidate entry', () => {
        // Column 9 empty in every row but row k, which has three empty cells from column b: with I, I and L (or
        // J) only b = 7 next to the right wall can clear
        const boards: number[][] = [];
        for (let k = 6; k < 10; k += 1) {
            for (let b = 0; b <= 7; b += 1) {
                boards.push(Array.from({ length: 10 }, (_, r) => (r === k ? 1023 & ~(7 << b) : 511)));
            }
        }
        for (const draws of [queue('IIL'), queue('IIJ'), queue('LII')]) {
            const expected = boards.map(rows => new PcFinderEngine(SRS, LIMITS).canClear(rows, 10, 0, draws));
            expect(expected.some(v => v)).toBe(true);
            expect(expected.some(v => !v)).toBe(true);
            for (const order of [boards, boards.slice().reverse()]) {
                const shared = new PcFinderEngine(SRS, LIMITS);
                const verdicts = order.map(rows => shared.canClear(rows, 10, 0, draws));
                expect(order === boards ? verdicts : verdicts.reverse()).toEqual(expected);
            }
        }
    });

    test('seven to nine rows are told apart from ten rows whose row 9 holds the same number', () => {
        for (const h of [7, 8, 9]) {
            // Column 0 empty in four rows, then columns 0-3 empty: I pieces clear it
            const rows = Array.from({ length: h }, (_, r) => (r < 4 ? 1022 : 1008));
            const draws = Array.from({ length: h }, () => Piece.I);
            // The same rows padded with empty rows up to row 8, and row 9 holding the height as cells
            const padded = Array.from({ length: 10 }, (_, r) => (r < h ? rows[r] : r < 9 ? 0 : h));
            const engine = new PcFinderEngine(SRS, LIMITS);
            expect(engine.canClear(rows, h, 0, draws)).toBe(true);
            expect(engine.canClear(padded, 10, 0, draws)).toBe(false);
            expect(engine.canClear(rows, h, 0, draws)).toBe(true);
        }
    });

    test('the memo limit counts the states of both memo layers together', () => {
        // Eight rows that pass through six rows and fewer after the first clears
        const rows = Array.from({ length: 8 }, (_, r) => (r < 4 ? 255 : 127));
        const draws = expand('*p7', 7);
        const fill = (limit: number): number => {
            const engine = new PcFinderEngine(SRS, { ...LIMITS, memoLimit: limit });
            for (const queueDraws of draws.slice(0, 200)) {
                engine.canClear(rows, 8, 0, queueDraws);
            }
            return engine.memoSize;
        };
        const size = fill(LIMITS.memoLimit);
        expect(size).toBeGreaterThan(100);
        expect(fill(size)).toBe(size);
        expect(() => fill(size - 1)).toThrow(PC_FINDER_MEMORY);
    });

    test('ten rows can be searched', () => {
        const rows = Array.from({ length: 10 }, () => 255);
        const outcome = run({ rows, queues: { kind: 'fixed', draws: queue('IIIIO') } });
        expect(outcome.last).toMatchObject({ type: 'done', enumeration: 'complete', success: 1 });
        expect(outcome.solutions.length).toBeGreaterThan(0);
        expect(outcome.solutions.every(solution => replaysToEmpty(rows, solution.steps))).toBe(true);
    });
});
