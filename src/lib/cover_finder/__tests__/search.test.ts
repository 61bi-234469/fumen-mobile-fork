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
