import { Piece } from '../../enums';
import { runPcFinderSearch } from '../../pc_finder/search';
import { PcFinderCondition, PcFinderResponse } from '../../pc_finder/types';
import { CoverBoard, CoverBoardRules } from '../board';
import { congruentSetupGraph, enumerateCongruentSetups, linkCongruentMirrors } from '../congruent';
import { buildCoverGraph, CoverSuffixes, CoverWalker } from '../engine';
import { CoverMemo } from '../memo';
import { CoverShapeGraphCache, runCoverSearch } from '../search';
import { buildCoverShapeGraph, CoverPrepareBudget, CoverShapeIndex } from '../shape_graph';
import {
    COVER_MAX_SETUPS, COVER_SHAPE_NAMESPACE, CoverRequest, CoverResponse, CoverShapeRequest, coverSetupId,
} from '../types';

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
const limits = (enumerationBudget = 1e7, keep: (units: number, shape: number) => boolean = () => true) => ({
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
        const { count, setups } = enumerateCongruentSetups([{ graph, groups: 1 }], limits());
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
            const derived = congruentSetupGraph(graph, setup.source, () => undefined);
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
        const all = enumerateCongruentSetups([{ graph, groups: 1 }], limits());
        const outOfBudget = enumerateCongruentSetups([{ graph, groups: 1 }], limits(2000));
        expect(outOfBudget.count).toEqual({ kind: 'partial', found: outOfBudget.setups.length });
        expect(outOfBudget.setups.length).toBeLessThan(117);
        expect(outOfBudget.setups.map(setup => coverSetupId(setup.placements)))
            .toEqual(all.setups.slice(0, outOfBudget.setups.length).map(setup => coverSetupId(setup.placements)));
        let room = 30;
        const outOfMemory = enumerateCongruentSetups([{ graph, groups: 1 }], limits(1e7, () => {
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
            [{ graph: normal, groups: 1 }, { graph: mirrored, groups: 2 }], limits(),
        );
        expect(count).toEqual({ kind: 'exact', count: 1 });
        expect(setups[0]).toMatchObject({ groups: 1, mirror: false, mirrorOf: null });
    });

    test('a symmetric shape under Include is one graph in both groups, with mirror pairs', () => {
        const cells = rect(0, 2, 4).concat(rect(8, 2, 4)).sort((a, b) => a - b);
        const graph = shapeGraph(rows(), cells);
        const { setups } = enumerateCongruentSetups([{ graph, groups: 3 }], limits());
        linkCongruentMirrors(setups);
        expect(setups.length).toBeGreaterThan(1);
        expect(setups.every(setup => setup.groups === 3 && !setup.mirror)).toBe(true);
        setups.forEach((setup, index) => {
            if (setup.mirrorOf !== null) expect(setup.mirrorOf).toBeLessThan(index);
        });
        expect(setups.some(setup => setup.mirrorOf !== null)).toBe(true);
    });

    test('a shape out of its budget or room leaves the listing of the next shapes whole', () => {
        const shapes = [rect(0, 4, 4), rect(6, 2, 2), rect(3, 4, 4)].map(cells => ({
            graph: shapeGraph(rows(), cells), groups: 1,
        }));
        const countsOf = (setups: { shape: number }[]) => [0, 1, 2].map(shape => (
            setups.filter(setup => setup.shape === shape).length
        ));
        expect(countsOf(enumerateCongruentSetups(shapes, limits()).setups)).toEqual([117, 1, 117]);
        const outOfBudget = enumerateCongruentSetups(shapes, limits(2000));
        expect(outOfBudget.count).toEqual({ kind: 'partial', found: outOfBudget.setups.length });
        const [first, second, third] = countsOf(outOfBudget.setups);
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThan(117);
        expect(second).toBe(1);
        expect(third).toBeGreaterThan(0);
        const room = [30, 30, 200];
        const outOfRoom = enumerateCongruentSetups(shapes, limits(1e7, (_units, shape) => {
            room[shape] -= 1;
            return room[shape] >= 0;
        }));
        expect(countsOf(outOfRoom.setups)).toEqual([30, 1, 117]);
        expect(outOfRoom.count.kind).toBe('partial');
    });
});

describe('CoverPrepareBudget.shares', () => {
    test('gives each part an equal part of what is left, and one part all of it', () => {
        const memory = new CoverPrepareBudget(1000, Infinity, () => 0);
        memory.hold(100);
        const room = memory.shares(0.5, 2);
        // 400 left for two parts
        expect(room(0)).toBe(true);
        memory.hold(200);
        expect(room(0)).toBe(true);
        memory.hold(1);
        expect(room(0)).toBe(false);
        // What the first part left goes to the second
        expect(room(1)).toBe(true);
        memory.hold(199);
        expect(room(1)).toBe(true);
        memory.hold(1);
        expect(room(1)).toBe(false);
        expect(memory.shares(0.5, 1)(0)).toBe(false);
        expect(memory.shares(0.75, 1)(0)).toBe(true);
    });
});

const request = (shapes: CoverShapeRequest[], overrides: Partial<CoverRequest> = {}): CoverRequest => ({
    shapes,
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

// The shape of one page, with its mirror apart when it is not symmetric
const shapeOf = (cells: number[], mirror: 'off' | 'include' = 'off'): CoverShapeRequest[] => {
    const sorted = cells.slice().sort((a, b) => a - b);
    const mirrored = mirrorCells(sorted);
    if (mirror === 'off') return [{ cells: sorted, groups: 1 }];
    return sorted.join() === mirrored.join()
        ? [{ cells: sorted, groups: 3 }] : [{ cells: sorted, groups: 1 }, { cells: mirrored, groups: 2 }];
};

const run = (
    input: CoverRequest, now: () => number = () => 0, cache?: CoverShapeGraphCache,
): CoverResponse[] => {
    const responses: CoverResponse[] = [];
    runCoverSearch(input, { now, post: response => responses.push(response) }, cache);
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
        const half = [0, 1, 2, 12, 3, 4, 5, 13];
        const cases: CoverRequest[] = [
            request(shapeOf(rect(0, 4, 4))),
            request(shapeOf(rect(3, 4, 4)), { useHold: true, queues: { kind: 'pattern', pattern: '*p5', length: 5 } }),
            request(shapeOf(rect(0, 4, 4)), { baseRows: rows(1008, 1008, 1008, 1008), condition: { kind: 'b2b' } }),
            request(shapeOf(half, 'include'), { queues: { kind: 'pattern', pattern: '*p2', length: 2 } }),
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

    describe('several shapes', () => {
        const failsOf = (responses: CoverResponse[]): string[] => (
            responses.flatMap((r: any) => r.newFailQueues || [])
        );
        const queues = { kind: 'pattern' as const, pattern: '*p5', length: 5 };
        const shapes = [rect(0, 4, 4), rect(4, 2, 2), rect(3, 4, 4), rect(0, 4, 2), rect(6, 4, 4)];

        test('each shape keeps the rates it has alone, and the union is any of them', () => {
            for (const overrides of [
                { queues, useHold: true }, { queues, useHold: false }, { queues, useHold: true, hold: Piece.O },
                { queues, useHold: true, baseRows: rows(1), condition: { kind: 'b2b' as const } },
            ]) {
                const base = overrides.baseRows !== undefined ? overrides.baseRows[0] : 0;
                const cells = shapes.map(shape => shape.filter(cell => cell > 9 || !((base >> cell) & 1)))
                    .filter(shape => shape.length % 4 === 0);
                const alone = cells.map(shape => run(request(shapeOf(shape), overrides)));
                const together = run(request(cells.flatMap(shape => shapeOf(shape)), overrides));
                const done = last(together);
                expect(done.type).toBe('done');
                expect(done.shapeSuccess).toEqual(alone.map(responses => last(responses).unionSuccess));
                expect(done.shapePlainSuccess).toEqual(alone.map(responses => last(responses).plainUnionSuccess));
                expect(done.shapeSuccess.some((value: number) => value > 0)).toBe(true);
                // Every setup keeps its own rate too, shape by shape
                expect(done.setupSuccess).toEqual(alone.flatMap(responses => last(responses).setupSuccess));
                const failSets = alone.map(responses => new Set(failsOf(responses)));
                expect(failsOf(together))
                    .toEqual(failsOf(alone[0]).filter(queue => failSets.every(fails => fails.has(queue))));
                const { setups, count } = (together[0] as any).congruent;
                expect(count).toEqual({ kind: 'exact', count: setups.length });
                expect(setups.map((setup: any) => setup.shape))
                    .toEqual(alone.flatMap((responses, shape) => (
                        (responses[0] as any).congruent.setups.map(() => shape)
                    )));
            }
        });

        test('every setup has the rates and the first queue of a run that is given the setups drawn', () => {
            const two = shapeOf(rect(0, 4, 4)).concat(shapeOf(rect(3, 4, 3).map(cell => cell + 10)));
            const baseRows = rows(1008);
            for (const overrides of [
                { baseRows, queues, useHold: true, hold: Piece.O }, { baseRows, queues, useHold: false },
                { baseRows, queues, useHold: true, hold: Piece.T, condition: { kind: 'b2b' as const } },
            ]) {
                const responses = run(request(two, overrides));
                const { setups } = (responses[0] as any).congruent;
                expect(new Set(setups.map((setup: any) => setup.shape)).size).toBe(2);
                const drawn = run(request([], {
                    ...overrides, shapes: undefined, groups: setups.map(() => 1),
                    setups: setups.map(({ placements }: any) => ({ placements })),
                }));
                const done = last(responses);
                expect(done.setupPlainSuccess.filter((value: number) => value > 0).length).toBeGreaterThan(20);
                expect(done.setupSuccess.some((value: number) => value > 0)).toBe(true);
                expect(done.setupPlainSuccess).toEqual(last(drawn).setupPlainSuccess);
                expect(done.setupSuccess).toEqual(last(drawn).setupSuccess);
                const firsts = (list: CoverResponse[]) => list.flatMap((r: any) => r.newRepresentatives || [])
                    .map(({ setup, queue }: any) => `${setup} ${queue}`);
                expect(firsts(responses)).toEqual(firsts(drawn));
            }
        });

        test('the Minimal set reaches over the shapes', () => {
            const done = last(run(request(shapeOf(rect(0, 4, 4)).concat(shapeOf(rect(3, 4, 4))))));
            const alone = [rect(0, 4, 4), rect(3, 4, 4)].map(cells => last(run(request(shapeOf(cells)))));
            expect(done.minimal.optimal).toBe(true);
            expect(done.minimal.setups.some((index: number) => index < 117)).toBe(true);
            expect(done.minimal.setups.some((index: number) => index >= 117)).toBe(true);
            expect(done.minimal.setups.length).toBeLessThan(
                alone[0].minimal.setups.length + alone[1].minimal.setups.length,
            );
        });

        test('a shape nothing builds fails alone, and tells why', () => {
            const responses = run(request([
                ...shapeOf([0, 1, 5, 6]), ...shapeOf([50, 51, 52, 53]), ...shapeOf([0, 1, 2, 3]),
            ], { queues: { kind: 'pattern', pattern: '*p1', length: 1 } }));
            expect((responses[0] as any).congruent).toMatchObject({
                outcome: 'ok', shapeOutcomes: ['untileable', 'unbuildable', 'ok'],
            });
            expect(last(responses)).toMatchObject({ shapeSuccess: [0, 0, 1], unionSuccess: 1, unionFail: 6 });
            const none = run(request([...shapeOf([0, 1, 5, 6]), ...shapeOf([50, 51, 52, 53])], {
                queues: { kind: 'pattern', pattern: '*p1', length: 1 },
            }));
            expect((none[0] as any).congruent).toMatchObject({
                outcome: 'unbuildable', shapeOutcomes: ['untileable', 'unbuildable'],
            });
            expect(last(none)).toMatchObject({ type: 'done', shapeSuccess: [0, 0], unionFail: 7 });
        });

        test('a large shape before a small one leaves it room to be listed, and no rate depends on the lists', () => {
            const large = shapeOf(rect(0, 4, 6));
            const small = shapeOf(rect(3, 4, 4));
            const overrides = { queues: { kind: 'pattern' as const, pattern: '*p6', length: 6 } };
            const whole = last(run(request(large.concat(small), overrides)));
            const responses = run(request(large.concat(small), { ...overrides, memoLimit: 320000 }));
            const { count, setups } = (responses[0] as any).congruent;
            expect(count).toEqual({ kind: 'partial', found: setups.length });
            const listed = [0, 1].map(shape => setups.filter((setup: any) => setup.shape === shape).length);
            expect(listed[0]).toBeGreaterThan(0);
            expect(listed[0]).toBeLessThan(2003);
            expect(listed[1]).toBe(117);
            expect(last(responses).shapeSuccess).toEqual(whole.shapeSuccess);
            expect(last(responses).unionSuccess).toBe(whole.unionSuccess);
        });

        test('every shape a run can have fits below the namespace limit of the memo', () => {
            expect(COVER_SHAPE_NAMESPACE + COVER_MAX_SETUPS).toBeLessThanOrEqual(1 << 24);
        });
    });

    describe('the graphs kept for the next condition', () => {
        const conditions: PcFinderCondition[] = [
            { kind: 'none' }, { kind: 'tspin', lines: 0, mini: true }, { kind: 'tspin', lines: 1, mini: true },
            { kind: 'tspin', lines: 2, mini: true }, { kind: 'tspin', lines: 3, mini: true }, { kind: 'quad' },
            { kind: 'b2b' },
        ];
        const queues = { kind: 'pattern' as const, pattern: '*p5', length: 5 };
        const board = request(shapeOf(rect(0, 4, 4)).concat(shapeOf([14, 15, 16, 17], 'include')), {
            queues, baseRows: rows(1008), useHold: true, unionOnly: true,
        });

        test('every condition gives what a run of its own gives, with the graphs built once', () => {
            const cache: CoverShapeGraphCache = {};
            const kept = new Set<unknown>();
            const unions = conditions.map((condition) => {
                const responses = run({ ...board, condition }, undefined, cache);
                expect(responses).toEqual(run({ ...board, condition }));
                kept.add(cache.last!.graphs);
                return last(responses).unionSuccess;
            });
            expect(kept.size).toBe(1);
            expect(new Set(unions).size).toBeGreaterThan(2);
        });

        test('another board, rule or memory limit builds its own', () => {
            const cache: CoverShapeGraphCache = {};
            for (const overrides of [
                {}, { baseRows: rows(1008, 1) }, { shapes: shapeOf(rect(0, 4, 4)) },
                { rotationSystem: 'srsPlus' as const }, { use180: true }, { softdrop: false }, { memoLimit: 4000000 },
            ]) {
                const input = { ...board, ...overrides };
                const before = cache.last;
                expect(run(input, undefined, cache)).toEqual(run(input));
                expect(cache.last!.graphs).not.toBeNull();
                expect(cache.last!.graphs).not.toBe(before && before.graphs);
            }
        });

        test('a board out of memory stops the next conditions too, one out of time does not', () => {
            const cache: CoverShapeGraphCache = {};
            const small = { ...board, memoLimit: 200 };
            const stopped = run(small, undefined, cache);
            expect(stopped).toEqual([expect.objectContaining({ type: 'stopped', reason: 'memory', processed: 0 })]);
            expect(cache.last!.graphs).toBeNull();
            const next = { ...small, condition: conditions[6] };
            expect(run(next, undefined, cache)).toEqual(run(next));
            let clock = 0;
            const late = run({ ...board, timeLimitMs: 5 }, () => {
                clock += 1;
                return clock;
            }, cache);
            expect(last(late)).toMatchObject({ type: 'stopped', reason: 'time', processed: 0 });
            expect(cache.last).toBeUndefined();
            expect(run(board, undefined, cache)).toEqual(run(board));
        });

        test('a run that lists the setups neither takes the graphs nor leaves any', () => {
            const cache: CoverShapeGraphCache = {};
            const listing = { ...board, unionOnly: undefined };
            expect(run(listing, undefined, cache)).toEqual(run(listing));
            expect(cache.last).toBeUndefined();
            run(board, undefined, cache);
            const { last: kept } = cache;
            expect(run(listing, undefined, cache)).toEqual(run(listing));
            expect(cache.last).toBe(kept);
        });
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
