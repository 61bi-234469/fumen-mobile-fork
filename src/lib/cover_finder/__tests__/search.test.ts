import { Piece } from '../../enums';
import { runCoverSearch } from '../search';
import { CoverPlacement, CoverRequest, CoverResponse } from '../types';

// Row 0 open in columns 0-3: an I lying there clears it
const I_FLAT: CoverPlacement = { piece: Piece.I, cells: [0, 1, 2, 3] };
// An O in the air: never buildable
const O_FLOATING: CoverPlacement = { piece: Piece.O, cells: [50, 51, 60, 61] };
const T_ON_FLOOR: CoverPlacement = { piece: Piece.T, cells: [10, 11, 12, 21] };

const baseRows = (): number[] => {
    const rows = Array.from({ length: 23 }, () => 0);
    rows[0] = 1023 & ~0b1111;
    return rows;
};

const request = (overrides: Partial<CoverRequest>): CoverRequest => ({
    runId: 7,
    baseRows: baseRows(),
    setups: [{ placements: [I_FLAT] }],
    groups: [],
    hold: 0,
    queues: { kind: 'fixed', draws: [Piece.I] },
    rotationSystem: 'srsPlus',
    use180: true,
    softdrop: true,
    useHold: true,
    timeLimitMs: 60000,
    memoLimit: 8000000,
    ...overrides,
});

const run = (input: CoverRequest, now: () => number = () => 0): CoverResponse[] => {
    const responses: CoverResponse[] = [];
    runCoverSearch(input, { now, post: response => responses.push(response) });
    return responses;
};

const last = (responses: CoverResponse[]) => responses[responses.length - 1] as any;

describe('runCoverSearch', () => {
    test('counts each setup and the union per queue, with one representative per setup', () => {
        const responses = run(request({
            setups: [{ placements: [I_FLAT] }, { placements: [I_FLAT, T_ON_FLOOR] }, { placements: [O_FLOATING] }],
            queues: { kind: 'pattern', pattern: '[IOT]p2', length: 2 },
            useHold: false,
        }));
        expect(responses[0]).toEqual({
            runId: 7, type: 'prepared', states: expect.any(Array), buildable: [true, true, false],
            conditionReachable: [true, true, false],
        });
        const done = last(responses);
        expect(done.type).toBe('done');
        expect(done.total).toBe(6);
        expect(done.processed).toBe(6);
        // Setup 0 needs I first: IO, IT. Setup 1 needs I then T: IT only. Setup 2 never
        expect(done.setupSuccess).toEqual([2, 1, 0]);
        expect(done.unionSuccess).toBe(2);
        expect(done.unionFail).toBe(4);
        const fails = responses.flatMap((r: any) => r.newFailQueues || []);
        expect(fails.sort()).toEqual(['OI', 'OT', 'TI', 'TO']);
        const reps = responses.flatMap((r: any) => r.newRepresentatives || []);
        expect(reps.map((r: any) => [r.setup, r.queue])).toEqual([[0, 'IO'], [1, 'IT']]);
        expect(reps[1].steps.map((s: any) => s.piece)).toEqual([Piece.I, Piece.T]);
    });

    test('a setup in both groups counts toward both union rates', () => {
        const done = last(run(request({
            setups: [{ placements: [I_FLAT] }, { placements: [O_FLOATING] }],
            groups: [3, 2],
            queues: { kind: 'pattern', pattern: '[IO]p1', length: 1 },
            useHold: false,
        })));
        expect(done.unionSuccess).toBe(1);
        expect(done.groupSuccess).toEqual([1, 1]);
    });

    test('hold lets a later I go first', () => {
        const done = last(run(request({ queues: { kind: 'fixed', draws: [Piece.T, Piece.I] } })));
        expect(done.setupSuccess).toEqual([1]);
        const noHold = last(run(request({ queues: { kind: 'fixed', draws: [Piece.T, Piece.I] }, useHold: false })));
        // Without hold the T must be placed first, and it is not part of the setup
        expect(noHold.setupSuccess).toEqual([0]);
    });

    test('checks repeated pieces within reach, including an initial hold, before spending memo space', () => {
        const setups = [{ placements: [I_FLAT, { piece: Piece.I, cells: [10, 11, 12, 13] }] }];
        const input = request({ setups, hold: Piece.I, queues: { kind: 'fixed', draws: [Piece.T, Piece.I] } });
        expect(last(run(input)).setupSuccess).toEqual([1]);
        const missing = last(run({
            ...input, memoLimit: 0, queues: { kind: 'fixed', draws: [Piece.T, Piece.O, Piece.I] },
        }));
        expect(missing).toMatchObject({ type: 'done', setupSuccess: [0] });
    });

    test('a short setup shares a memo entry across unused tails and reports the original queue', () => {
        for (const hold of [0, Piece.I]) {
            const responses = run(request({
                hold,
                memoLimit: 1,
                setups: [{ placements: [I_FLAT] }, { placements: [I_FLAT, T_ON_FLOOR, O_FLOATING] }],
                queues: {
                    kind: 'pattern', pattern: hold === 0 ? 'TI,[LJS]p2' : 'T,[LJS]p2', length: hold === 0 ? 4 : 3,
                },
            }));
            const done = last(responses);
            expect(done).toMatchObject({ type: 'done', processed: 6, setupSuccess: [6, 0] });
            expect(done.newRepresentatives[0].queue).toHaveLength(hold === 0 ? 4 : 3);
            expect(done.newRepresentatives[0].steps[0].hold).toBe(hold === 0 ? 'stock' : 'swap');
        }
    });

    test('does not walk a setup when every possible first piece is unsupported', () => {
        const done = last(run(request({
            memoLimit: 0,
            setups: [{ placements: [I_FLAT, T_ON_FLOOR] }],
            queues: { kind: 'fixed', draws: [Piece.T, Piece.I] },
            useHold: false,
        })));
        expect(done).toMatchObject({ type: 'done', setupSuccess: [0] });
    });

    test('is deterministic', () => {
        const input = request({
            setups: [{ placements: [I_FLAT, T_ON_FLOOR] }],
            queues: { kind: 'pattern', pattern: '*p3', length: 3 },
        });
        expect(run(input)).toEqual(run(input));
    });

    test('a time limit stops between queues and leaves the rest undecided', () => {
        let clock = 0;
        const responses = run(request({
            setups: [{ placements: [I_FLAT, T_ON_FLOOR] }],
            queues: { kind: 'pattern', pattern: '*p7', length: 7 },
            timeLimitMs: 1000,
        }), () => {
            clock += 1;
            return clock;
        });
        const stopped = last(responses);
        expect(stopped.type).toBe('stopped');
        expect(stopped.reason).toBe('time');
        expect(stopped.processed).toBeLessThan(stopped.total);
        expect(stopped.unionSuccess + stopped.unionFail).toBe(stopped.processed);
        // A setup with successes always has a representative, and one without has none
        const reps = responses.flatMap((r: any) => r.newRepresentatives || []);
        expect(reps.length).toBe(stopped.setupSuccess[0] > 0 ? 1 : 0);
    });

    test('the memo limit counts every setup together', () => {
        const stopped = last(run(request({
            setups: [{ placements: [I_FLAT, T_ON_FLOOR] }, { placements: [I_FLAT] }],
            queues: { kind: 'pattern', pattern: '*p4', length: 4 },
            memoLimit: 3,
        })));
        expect(stopped.type).toBe('stopped');
        expect(stopped.reason).toBe('memory');
    });

    test('an invalid pattern is reported as an error', () => {
        const error = last(run(request({ queues: { kind: 'pattern', pattern: '[', length: 2 } })));
        expect(error.type).toBe('error');
    });
});

describe('runCoverSearch with a condition', () => {
    // A well in column 0, four rows deep: an upright I clears all four (a Quad); a flat I in row 4 clears nothing
    const wellRows = (): number[] => {
        const rows = Array.from({ length: 23 }, () => 0);
        for (let y = 0; y < 4; y += 1) rows[y] = 1023 & ~1;
        return rows;
    };
    const WELL_I: CoverPlacement = { piece: Piece.I, cells: [0, 10, 20, 30] };
    const O_ON_STACK: CoverPlacement = { piece: Piece.O, cells: [41, 42, 51, 52] };

    test('counts a queue only when the setup meets the condition, and the plain counts apart', () => {
        const responses = run(request({
            baseRows: wellRows(),
            // Setup 0 makes the Quad; setup 1 is an O on the stack, built but never a Quad
            setups: [{ placements: [WELL_I] }, { placements: [O_ON_STACK] }],
            queues: { kind: 'pattern', pattern: '[IO]p2', length: 2 },
            condition: { kind: 'quad' },
            rotationSystem: 'srs',
            use180: false,
            useHold: false,
        }));
        expect(responses[0]).toMatchObject({ type: 'prepared', conditionReachable: [true, false] });
        const done = last(responses);
        expect(done.type).toBe('done');
        // IO and OI: the I first makes the Quad; the O first builds setup 1 only
        expect(done.setupSuccess).toEqual([1, 0]);
        expect(done.setupPlainSuccess).toEqual([1, 1]);
        expect(done.unionSuccess).toBe(1);
        expect(done.plainUnionSuccess).toBe(2);
        expect(done.unionFail).toBe(1);
        const fails = responses.flatMap((r: any) => r.newFailQueues || []);
        expect(fails).toEqual(['OI']);
        const reps = responses.flatMap((r: any) => r.newRepresentatives || []);
        expect(reps).toHaveLength(1);
        expect(reps[0].setup).toBe(0);
        expect(reps[0].steps[0]).toMatchObject({ piece: Piece.I, cleared: 4 });
    });

    test('without a condition the plain counts equal the counts', () => {
        const done = last(run(request({ queues: { kind: 'pattern', pattern: '[IO]p2', length: 2 } })));
        expect(done.plainUnionSuccess).toBe(done.unionSuccess);
        expect(done.setupPlainSuccess).toEqual(done.setupSuccess);
    });
});
