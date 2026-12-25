import { Piece } from '../../enums';
import { runPcFinderSearch } from '../../pc_finder/search';
import { PcFinderResponse } from '../../pc_finder/types';
import { CoverBoard, CoverBoardRules } from '../board';
import { congruentSetupGraph, enumerateCongruentSetups } from '../congruent';
import { buildCoverGraph, CoverSuffixes, CoverWalker } from '../engine';
import { CoverMemo } from '../memo';
import { runCoverSearch } from '../search';
import { buildCoverShapeGraph, CoverPrepareBudget, CoverShapeIndex } from '../shape_graph';
import { CoverRequest, CoverResponse, CoverShapeRequest, coverSetupId } from '../types';

const rows = (...bits: number[]): number[] => {
    const all = Array.from({ length: 23 }, () => 0);
    bits.forEach((row, y) => { all[y] = row; });
    return all;
};

const rect = (x0: number, width: number, height: number): number[] => {
    const cells: number[] = [];
    for (let y = 0; y < height; y += 1) for (let x = x0; x < x0 + width; x += 1) cells.push(y * 10 + x);
    return cells;
};

const mirrorCells = (cells: number[]): number[] => cells.map(cell => cell - (cell % 10) * 2 + 9)
    .sort((a, b) => a - b);

const SRS: CoverBoardRules = { rotationSystem: 'srs', use180: false, softdrop: true };
const budget = () => new CoverPrepareBudget(1e9, Infinity, () => 0);
const limits = (enumerationBudget = 1e7, keep: (units: number) => boolean = () => true) => ({
    enumerationBudget, keep, tick: () => undefined,
});

const shapeGraph = (base: number[], cells: number[], rules = SRS) => buildCoverShapeGraph(
    base, new CoverShapeIndex(cells, base), new CoverBoard(rules), budget(),
);

describe('enumerateCongruentSetups', () => {
    test('lists the tilings some order builds, each once, and their graphs match the setup graphs', () => {
        const base = rows();
        const cells = rect(0, 4, 4);
        const graph = shapeGraph(base, cells);
        const { count, setups } = enumerateCongruentSetups([{ graph, groups: 1 }], 'off', limits());
        expect(count).toEqual({ kind: 'exact', count: 117 });
        expect(new Set(setups.map(setup => coverSetupId(setup.placements))).size).toBe(117);
        const board = new CoverBoard(SRS);
        const memo = { memo: new CoverMemo(), memoLimit: 1e8, deadline: Infinity, now: () => 0, calls: 0 };
        const suffixes = new CoverSuffixes(1 << 20);
        const queues = [[Piece.I, Piece.O, Piece.L, Piece.J], [Piece.T, Piece.S, Piece.Z, Piece.O],
            [Piece.L, Piece.J, Piece.I, Piece.I]];
        setups.slice(0, 40).forEach((setup, index) => {
            const direct = buildCoverGraph(base, setup.placements, board);
            expect(direct.buildable).toBe(true);
            const derived = congruentSetupGraph(graph, setup.source.placements, () => undefined);
            const a = new CoverWalker(direct, index * 2, false, memo);
            const b = new CoverWalker(derived, index * 2 + 1, false, memo);
            for (const queue of queues) {
                const ids = suffixes.intern(queue);
                expect(b.canBuild(0, queue, ids)).toBe(a.canBuild(0, queue, ids));
            }
        });
    });

    test('out of budget or memory, keeps the setups listed so far as partial', () => {
        const graph = shapeGraph(rows(), rect(0, 4, 4));
        const all = enumerateCongruentSetups([{ graph, groups: 1 }], 'off', limits());
        const outOfBudget = enumerateCongruentSetups([{ graph, groups: 1 }], 'off', limits(2000));
        expect(outOfBudget.count).toEqual({ kind: 'partial', found: outOfBudget.setups.length });
        expect(outOfBudget.setups.length).toBeLessThan(117);
        expect(outOfBudget.setups.map(setup => coverSetupId(setup.placements)))
            .toEqual(all.setups.slice(0, outOfBudget.setups.length).map(setup => coverSetupId(setup.placements)));
        let room = 30;
        const outOfMemory = enumerateCongruentSetups([{ graph, groups: 1 }], 'off', limits(1e7, () => {
            room -= 1;
            return room >= 0;
        }));
        expect(outOfMemory.count).toEqual({ kind: 'partial', found: 30 });
        expect(outOfMemory.setups).toHaveLength(30);
    });

    test('a mirrored shape is judged on its own: the spawn is not symmetric', () => {
        // Grey at y=21, x=3 and x=6 keeps the base symmetric but blocks the J spawn, not the L spawn
        const base = rows();
        base[21] = (1 << 3) | (1 << 6);
        const L_CELLS = [0, 1, 2, 12];
        const shape = L_CELLS.slice().sort((a, b) => a - b);
        const rules: CoverBoardRules = { rotationSystem: 'srsPlus', use180: true, softdrop: false };
        const normal = shapeGraph(base, shape, rules);
        const mirrored = shapeGraph(base, mirrorCells(shape), rules);
        expect(normal.buildable).toBe(true);
        expect(mirrored.buildable).toBe(false);
        const { count, setups } = enumerateCongruentSetups(
            [{ graph: normal, groups: 1 }, { graph: mirrored, groups: 2 }], 'include', limits(),
        );
        expect(count).toEqual({ kind: 'exact', count: 1 });
        expect(setups[0]).toMatchObject({ groups: 1, mirror: false, mirrorOf: null });
    });

    test('a symmetric shape under Include is one graph in both groups, with mirror pairs', () => {
        const cells = rect(0, 2, 4).concat(rect(8, 2, 4)).sort((a, b) => a - b);
        const graph = shapeGraph(rows(), cells);
        const { setups } = enumerateCongruentSetups([{ graph, groups: 3 }], 'include', limits());
        expect(setups.length).toBeGreaterThan(1);
        expect(setups.every(setup => setup.groups === 3 && !setup.mirror)).toBe(true);
        setups.forEach((setup, index) => {
            if (setup.mirrorOf !== null) expect(setup.mirrorOf).toBeLessThan(index);
        });
        expect(setups.some(setup => setup.mirrorOf !== null)).toBe(true);
    });
});

const request = (shape: CoverShapeRequest, overrides: Partial<CoverRequest> = {}): CoverRequest => ({
    shape,
    runId: 3,
    baseRows: rows(),
    setups: [],
    groups: [],
    hold: 0,
    queues: { kind: 'pattern', pattern: '*p4', length: 4 },
    rotationSystem: 'srs',
    use180: false,
    softdrop: true,
    useHold: false,
    timeLimitMs: 60000,
    memoLimit: 8000000,
    ...overrides,
});

const shapeOf = (cells: number[], mirror: CoverShapeRequest['mirror'] = 'off'): CoverShapeRequest => {
    const sorted = cells.slice().sort((a, b) => a - b);
    const mirrored = mirrorCells(sorted);
    return { mirror, cells: sorted, mirrorCells: mirrored, symmetric: sorted.join() === mirrored.join() };
};

const run = (input: CoverRequest, now: () => number = () => 0): CoverResponse[] => {
    const responses: CoverResponse[] = [];
    runCoverSearch(input, { now, post: response => responses.push(response) });
    return responses;
};

const last = (responses: CoverResponse[]) => responses[responses.length - 1] as any;

describe('runCoverSearch with a shape', () => {
    test('a 4x4 block in columns 0-3: 56 of 840, 117 setups, 24 that succeed, Minimal 15', () => {
        const responses = run(request(shapeOf(rect(0, 4, 4))));
        const prepared = responses[0] as any;
        expect(prepared.type).toBe('prepared');
        expect(prepared.congruent.outcome).toBe('ok');
        expect(prepared.congruent.count).toEqual({ kind: 'exact', count: 117 });
        expect(prepared.states).toHaveLength(117);
        const done = last(responses);
        expect(done.type).toBe('done');
        expect([done.unionSuccess, done.total, done.processed]).toEqual([56, 840, 840]);
        expect(done.setupSuccess.filter((value: number) => value > 0)).toHaveLength(24);
        expect(done.minimal).toEqual({ setups: expect.any(Array), optimal: true });
        expect(done.minimal.setups).toHaveLength(15);
        expect(done.groupSuccess).toEqual([56]);
        const representatives = responses.flatMap((r: any) => r.newRepresentatives || []);
        expect(representatives).toHaveLength(24);
    });

    test('the same block in columns 3-6: 62 of 840, Minimal 12', () => {
        const done = last(run(request(shapeOf(rect(3, 4, 4)))));
        expect(done.unionSuccess).toBe(62);
        expect(done.minimal.setups).toHaveLength(12);
    });

    test('a T split by the row the S clears: one way up for J and L is not enough, both make every queue', () => {
        // __I_____L_
        // OOI_Z___L_
        // OOIZZ__JLL
        // XXIZ___JJJ
        // XXXXXTTTXX
        // XXXXXSSXXX
        // XXXXSSTXXX
        const cells = [
            4, 5, 6, 15, 16, 25, 26, 27, 32, 33, 37, 38, 39, 40, 41, 42, 43, 44, 47, 48, 49, 50, 51, 52, 54, 58, 62, 68,
        ];
        const responses = run(request(shapeOf(cells), {
            baseRows: rows(911, 927, 799, 3), queues: { kind: 'pattern', pattern: '*p7', length: 7 }, useHold: true,
        }));
        const { congruent } = responses[0] as any;
        expect(congruent.outcome).toBe('ok');
        const done = last(responses);
        expect([done.unionSuccess, done.total]).toEqual([5040, 5040]);
        const built = congruent.setups.filter((_: any, index: number) => done.setupSuccess[index] > 0);
        expect(done.setupSuccess.filter((value: number) => value > 0)).toEqual([4200, 4200]);
        for (const setup of built) {
            expect(setup.placements).toContainEqual({ piece: Piece.T, cells: [6, 25, 26, 27] });
        }
    });

    test('filling a well to the top fails the queues the PC finder fails', () => {
        const pcRequest = {
            runId: 1, hold: 0 as const, condition: { kind: 'none' as const }, use180: false, softdrop: true,
            rotationSystem: 'srs' as const, solutionLimit: 1, timeLimitMs: 60000, enumerateTimeLimitMs: 60000,
            memoLimit: 8000000,
        };
        for (const useHold of [false, true]) {
            const queues = { kind: 'pattern' as const, pattern: useHold ? '*p5' : '*p4', length: useHold ? 5 : 4 };
            const pc: PcFinderResponse[] = [];
            runPcFinderSearch(
                { ...pcRequest, queues, useHold, rows: [1008, 1008, 1008, 1008] },
                { now: () => 0, post: response => pc.push(response) },
            );
            const cover = run(request(shapeOf(rect(0, 4, 4)), {
                queues, useHold, baseRows: rows(1008, 1008, 1008, 1008),
            }));
            const fails = (responses: any[]) => responses.flatMap(r => r.newFailQueues || []).sort();
            expect(last(cover).type).toBe('done');
            expect(last(cover).unionSuccess).toBeGreaterThan(0);
            expect(fails(cover)).toEqual(fails(pc));
        }
    });

    const sixRows = (memoLimit: number) => run(request(shapeOf(rect(0, 4, 6)), {
        memoLimit, queues: { kind: 'pattern', pattern: '*p6', length: 6 }, useHold: false,
    }));

    test('a 4x6 block: every one of its 2003 setups is listed and rated', () => {
        const responses = sixRows(8000000);
        const prepared = responses[0] as any;
        expect(prepared.congruent.count).toEqual({ kind: 'exact', count: 2003 });
        expect(prepared.congruent.setups).toHaveLength(2003);
        const done = last(responses);
        expect(done.setupSuccess).toHaveLength(2003);
        expect(done.unionSuccess).toBe(40);
        expect(done.minimal.setups.length).toBeGreaterThan(0);
        expect(responses.some((r: any) => r.newUnionRepresentative !== undefined)).toBe(false);
    });

    test('out of memory, the setups listed so far are rated; with none listed, one example is sent', () => {
        const some = sixRows(320000);
        const prepared = some[0] as any;
        expect(prepared.congruent.count.kind).toBe('partial');
        const found = prepared.congruent.count.found;
        expect(found).toBeGreaterThan(0);
        expect(found).toBeLessThan(2003);
        expect(prepared.congruent.setups).toHaveLength(found);
        expect(last(some).setupSuccess).toHaveLength(found);
        expect(last(some).minimal).toBeUndefined();

        const none = sixRows(160000);
        expect((none[0] as any).congruent.count).toEqual({ kind: 'partial', found: 0 });
        const done = last(none);
        expect(done.type).toBe('done');
        expect(done.setupSuccess).toEqual([]);
        const examples = none.map((r: any) => r.newUnionRepresentative).filter(Boolean);
        expect(examples).toHaveLength(1);
        expect(examples[0].setup).toBe(-1);
    });

    test('asked for the union alone, gives the same one and lists nothing', () => {
        const half = shapeOf([0, 1, 2, 12, 3, 4, 5, 13]);
        const cases: CoverRequest[] = [
            request(shapeOf(rect(0, 4, 4))),
            request(shapeOf(rect(3, 4, 4)), { useHold: true, queues: { kind: 'pattern', pattern: '*p5', length: 5 } }),
            request(shapeOf(rect(0, 4, 4)), { baseRows: rows(1008, 1008, 1008, 1008), condition: { kind: 'b2b' } }),
            request(shapeOf(half.cells, 'include'), { queues: { kind: 'pattern', pattern: '*p2', length: 2 } }),
            request(shapeOf([0, 1, 5, 6]), { queues: { kind: 'pattern', pattern: '*p1', length: 1 } }),
            request(shapeOf([0, 1, 2, 3]), {
                baseRows: rows(1008), queues: { kind: 'pattern', pattern: '*p1', length: 1 },
                condition: { kind: 'b2b' },
            }),
        ];
        const unions = cases.map((input) => {
            const listed = last(run(input));
            const responses = run({ ...input, unionOnly: true });
            const { type, processed, unionSuccess, unionFail, plainUnionSuccess, groupSuccess, total } = listed;
            expect(last(responses)).toMatchObject({
                type, processed, unionSuccess, unionFail, plainUnionSuccess, groupSuccess, total,
                setupSuccess: [], newRepresentatives: [],
            });
            expect(type).toBe('done');
            expect((responses[0] as any).congruent.setups).toEqual([]);
            expect(responses.some((r: any) => r.newUnionRepresentative !== undefined)).toBe(false);
            return unionSuccess;
        });
        expect(unions[0]).toBe(56);
        expect(unions.slice(0, 4).every(success => success > 0)).toBe(true);
        expect(unions.slice(4)).toEqual([0, 0]);
    });

    test('cells left over: every queue fails without a walk', () => {
        const responses = run(request(shapeOf([0, 1, 5, 6]), {
            queues: { kind: 'pattern', pattern: '*p1', length: 1 },
        }));
        expect((responses[0] as any).congruent.outcome).toBe('untileable');
        const done = last(responses);
        expect([done.processed, done.unionFail, done.unionSuccess]).toEqual([7, 7, 0]);
        expect(responses.flatMap((r: any) => r.newFailQueues || [])).toHaveLength(7);
    });

    test('a shape in the air is unbuildable', () => {
        const responses = run(request(shapeOf([50, 51, 52, 53]), {
            queues: { kind: 'pattern', pattern: '*p1', length: 1 },
        }));
        expect((responses[0] as any).congruent.outcome).toBe('unbuildable');
        expect(last(responses).unionFail).toBe(7);
    });

    test('B2B cannot be kept when the only way is a plain single', () => {
        const responses = run(request(shapeOf([0, 1, 2, 3]), {
            baseRows: rows(1008),
            queues: { kind: 'pattern', pattern: '*p1', length: 1 },
            condition: { kind: 'b2b' },
        }));
        expect((responses[0] as any).congruent.outcome).toBe('conditionUnreachable');
        const done = last(responses);
        expect([done.plainUnionSuccess, done.unionSuccess, done.unionFail]).toEqual([1, 0, 7]);
        expect(done.setupPlainSuccess).toEqual([1]);
        expect(done.setupSuccess).toEqual([0]);
    });

    test('Include on an asymmetric shape keeps two groups', () => {
        const base = rows();
        base[21] = (1 << 3) | (1 << 6);
        const responses = run(request(shapeOf([0, 1, 2, 12], 'include'), {
            baseRows: base, rotationSystem: 'srsPlus', use180: true, softdrop: false,
            queues: { kind: 'pattern', pattern: '[LJ]p1', length: 1 },
        }));
        const done = last(responses);
        expect(done.groupSuccess).toEqual([1, 0]);
        expect(done.unionSuccess).toBe(1);
    });

    test('stops before prepared when the preparation runs out of time', () => {
        let clock = 0;
        const responses = run(request(shapeOf(rect(0, 4, 4)), { timeLimitMs: 5 }), () => {
            clock += 1;
            return clock;
        });
        expect(responses.some(r => r.type === 'prepared')).toBe(false);
        expect(last(responses)).toMatchObject({ type: 'stopped', reason: 'time', processed: 0, groupSuccess: [0] });
    });
});
