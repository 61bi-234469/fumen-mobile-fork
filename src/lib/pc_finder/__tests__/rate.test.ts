import { Piece } from '../../enums';
import { PcFinderEngine } from '../engine';
import { runPcFinderRate } from '../rate';
import { judgeByTilings } from '../tilings';
import { PcFinderRateRequest, PcFinderRateResponse } from '../types';
import { engineOf, NONE, OPEN_LEFT, piecesOf, queuesOf } from './fixtures/tiling_cases';

describe('runPcFinderRate', () => {
    const request = (overrides: Partial<PcFinderRateRequest>): PcFinderRateRequest => ({
        runId: 7,
        rateOnly: true,
        rows: OPEN_LEFT,
        hold: 0,
        queues: { kind: 'pattern', pattern: '*p7', length: 7 },
        condition: NONE,
        rotationSystem: 'srs',
        use180: false,
        softdrop: true,
        useHold: true,
        timeLimitMs: 10000,
        memoLimit: 2000000,
        ...overrides,
    });
    const run = (
        overrides: Partial<PcFinderRateRequest>, now: () => number = () => 0,
        limits?: { tilings: number; nodes: number },
    ): PcFinderRateResponse[] => {
        const responses: PcFinderRateResponse[] = [];
        runPcFinderRate(request(overrides), { now, post: response => responses.push(response) }, limits);
        return responses;
    };

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('sends one message with the counts, without searching a board it can tile', () => {
        const canClear = jest.spyOn(PcFinderEngine.prototype, 'canClear');
        expect(run({})).toEqual([{ type: 'rate', runId: 7, success: 5040, total: 5040 }]);
        expect(canClear).not.toHaveBeenCalled();
    });

    test('searches five rows, and a single queue of any number of pieces', () => {
        const canClear = jest.spyOn(PcFinderEngine.prototype, 'canClear');
        const queues = { kind: 'pattern' as const, pattern: '[IOT]p2,LJ,[SZ]!', length: 6 };
        expect(run({ queues, rows: [63, 63, 63, 63, 63] })).toMatchObject([{ type: 'rate', total: 12 }]);
        expect(canClear).toHaveBeenCalledTimes(12);
        canClear.mockClear();
        const single = run({ rows: [0, 0, 0, 0], queues: { kind: 'fixed', draws: piecesOf('IOTLJSZIOTL') } });
        expect(single).toMatchObject([{ type: 'rate', total: 1 }]);
        expect(canClear).toHaveBeenCalledTimes(1);
    });

    test('past the tiling limits it searches only the queues still open', () => {
        const limits = { tilings: 40, nodes: 524288 };
        const queues = queuesOf('*p7', OPEN_LEFT, 0, true);
        const { verdicts } = judgeByTilings(engineOf({}), OPEN_LEFT, 0, queues, limits);
        const canClear = jest.spyOn(PcFinderEngine.prototype, 'canClear');
        expect(run({}, () => 0, limits)).toEqual([{ type: 'rate', runId: 7, success: 5040, total: 5040 }]);
        expect(canClear).toHaveBeenCalledTimes(verdicts.filter(cleared => !cleared).length);
    });

    test('reports a rate that was finished, even past the time limit', () => {
        // The clock is past the limit at every look after the first
        const clock = [0];
        const late = () => clock.shift() ?? 10001;
        const queues = { kind: 'fixed' as const, draws: Array(5).fill(Piece.I) };
        expect(run({ queues, rows: [63, 63, 63, 63, 63], timeLimitMs: 10000 }, late))
            .toEqual([{ type: 'rate', runId: 7, success: 1, total: 1 }]);
    });

    test('reports the time limit, the memory limit and an error', () => {
        let clock = 0;
        const now = () => {
            clock += 1000;
            return clock;
        };
        expect(run({}, now)).toEqual([{ type: 'stopped', runId: 7, reason: 'time' }]);
        expect(run({ rows: [63, 63, 63, 63, 63], memoLimit: 10 }))
            .toEqual([{ type: 'stopped', runId: 7, reason: 'memory' }]);
        const queues = { kind: 'pattern' as const, pattern: '*p9', length: 5 };
        expect(run({ queues })).toMatchObject([{ type: 'error', runId: 7 }]);
    });
});
