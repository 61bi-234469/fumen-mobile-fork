import { Piece } from '../../enums';
import { PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine, PcFinderRules } from '../engine';
import { expandPcFinderPattern, parsePcFinderPattern, resolvePcFinderLength } from '../pattern';
import { judgeByTilings, runPcFinderRate, usesTilings } from '../rate';
import { PcFinderCondition, pcFinderPieceOf, PcFinderRateRequest, PcFinderRateResponse } from '../types';

// Rows are lowest first; bit x is column x, 1 for a filled cell
const NONE: PcFinderCondition = { kind: 'none' };
const TSPIN: PcFinderCondition = { kind: 'tspin', lines: 0, mini: true };
const FULL_TSPIN: PcFinderCondition = { kind: 'tspin', lines: 0, mini: false };
const TSS: PcFinderCondition = { kind: 'tspin', lines: 1, mini: true };
const TSD: PcFinderCondition = { kind: 'tspin', lines: 2, mini: false };
const TST: PcFinderCondition = { kind: 'tspin', lines: 3, mini: false };
const QUAD: PcFinderCondition = { kind: 'quad' };
const B2B: PcFinderCondition = { kind: 'b2b' };

const SRS = { rotationSystem: 'srs' as const, use180: false };
const PLUS = { rotationSystem: 'srsPlus' as const, use180: true };
const PLUS_90 = { rotationSystem: 'srsPlus' as const, use180: false };

const rulesOf = (rules: Partial<PcFinderRules>): PcFinderRules => (
    { ...SRS, softdrop: true, hold: true, condition: NONE, ...rules }
);

const engineOf = (rules: Partial<PcFinderRules>) => new PcFinderEngine(rulesOf(rules), {
    memoLimit: 2000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT,
});

const piecesOf = (letters: string): Piece[] => letters.split('').map(letter => pcFinderPieceOf(letter)!);

const emptyCells = (rows: number[]): number => rows.reduce(
    (sum, row) => sum + Array.from({ length: 10 }, (_, x) => 1 - ((row >> x) & 1)).reduce((a, b) => a + b, 0), 0,
);

const lengthOf = (rows: number[], hold: number, useHold: boolean): number => resolvePcFinderLength({
    useHold, hasHold: hold !== 0, pieceCount: emptyCells(rows) / 4,
}).length;

const queuesOf = (pattern: string, rows: number[], hold: number, useHold: boolean): Piece[][] => {
    const elements = parsePcFinderPattern(pattern);
    if (!Array.isArray(elements)) {
        throw new Error('bad pattern');
    }
    return expandPcFinderPattern(elements, lengthOf(rows, hold, useHold));
};

// Judges every queue both ways and returns the number that clear
const compare = (rows: number[], hold: number, pattern: string, rules: Partial<PcFinderRules>): number => {
    const queues = queuesOf(pattern, rows, hold, rulesOf(rules).hold);
    const { verdicts, complete } = judgeByTilings(engineOf(rules), rows, hold, queues);
    const engine = engineOf(rules);
    expect(complete).toBe(true);
    expect(verdicts).toEqual(queues.map(draws => engine.canClear(rows, rows.length, hold, draws)));
    return verdicts.filter(cleared => cleared).length;
};

// Six pieces: every queue of `*p7` draws the same set
const OPEN_LEFT = [960, 960, 960, 960];
const HARD = { softdrop: false };
const NO_HOLD = { hold: false };

describe('judgeByTilings', () => {
    // Each board clears with some of the queues of `*p7` and fails with the others
    test.each<[string, number[], number, Partial<PcFinderRules>, number]>([
        ['no condition, SRS', [3, 3], 0, { ...SRS }, 360],
        ['no condition, SRS, hard drop', [919, 960, 896], Piece.O, { ...SRS, ...HARD }, 103],
        ['no condition, SRS+ with 180', [31, 31, 15, 559], Piece.T, { ...PLUS }, 469],
        ['no condition, SRS+ with 180, hard drop', [751, 15, 15, 15], 0, { ...PLUS, ...HARD, ...NO_HOLD }, 399],
        ['no condition, SRS+', [899, 771, 899], 0, { ...PLUS_90, ...NO_HOLD }, 147],
        ['no condition, SRS+, hard drop', [995, 963, 969, 961], 0, { ...PLUS_90, ...HARD }, 198],
        ['T-spin, SRS', [15, 47, 31, 63], Piece.Z, { ...SRS, condition: TSPIN }, 79],
        ['T-spin, SRS+ with 180', [967, 897, 897, 899], 0, { ...PLUS, ...NO_HOLD, condition: TSPIN }, 59],
        ['T-spin, SRS+', [775, 967, 903, 903], 0, { ...PLUS_90, condition: TSPIN }, 164],
        ['T-spin without Mini, SRS', [199, 3, 7], 0, { ...SRS, ...NO_HOLD, condition: FULL_TSPIN }, 39],
        ['T-spin without Mini, SRS+ with 180', [47, 7, 207], 0, { ...PLUS, condition: FULL_TSPIN }, 96],
        ['T-spin without Mini, SRS+', [791, 775, 783, 799], Piece.L, { ...PLUS_90, condition: FULL_TSPIN }, 62],
        ['T-spin Single, SRS', [993, 993, 993, 993], 0, { ...SRS, condition: TSS }, 240],
        ['T-spin Single, SRS+ with 180', [15, 7, 911], Piece.L, { ...PLUS, condition: TSS }, 82],
        ['T-spin Single, SRS+', [799, 15, 31, 15], 0, { ...PLUS_90, ...NO_HOLD, condition: TSS }, 64],
        ['T-spin Double, SRS', [775, 519, 775, 903], Piece.J, { ...SRS, condition: TSD }, 118],
        ['T-spin Double, SRS+ with 180', [559, 519, 519, 543], 0, { ...PLUS, ...NO_HOLD, condition: TSD }, 18],
        ['T-spin Double, SRS+', [995, 1000, 992, 994], 0, { ...PLUS_90, condition: TSD }, 72],
        ['Quad, SRS', [383, 31, 31, 63], 0, { ...SRS, condition: QUAD }, 274],
        ['Quad, SRS, hard drop', [1008, 1008, 1008, 1008], Piece.L, { ...SRS, ...HARD, condition: QUAD }, 152],
        ['Quad, SRS+ with 180', [899, 915, 771, 899], Piece.S, { ...PLUS, condition: QUAD }, 96],
        ['Quad, SRS+ with 180, hard drop', [943, 15, 15, 15], 0, { ...PLUS, ...HARD, ...NO_HOLD, condition: QUAD }, 39],
        ['Quad, SRS+', [963, 899, 771, 899], 0, { ...PLUS_90, ...NO_HOLD, condition: QUAD }, 41],
        ['Quad, SRS+, hard drop', [319, 63, 63, 31], 0, { ...PLUS_90, ...HARD, condition: QUAD }, 118],
        ['B2B, SRS', [963, 899, 771, 899], Piece.I, { ...SRS, condition: B2B }, 418],
        ['B2B, SRS, hard drop', [159, 31, 31, 15], 0, { ...SRS, ...HARD, ...NO_HOLD, condition: B2B }, 3],
        ['B2B, SRS+ with 180', [55, 3, 35], 0, { ...PLUS, ...NO_HOLD, condition: B2B }, 98],
        ['B2B, SRS+ with 180, hard drop', [807, 771, 771], 0, { ...PLUS, ...HARD, condition: B2B }, 224],
        ['B2B, SRS+', [135, 775, 527], 0, { ...PLUS_90, condition: B2B }, 272],
        ['B2B, SRS+, hard drop', [3, 3], Piece.I, { ...PLUS_90, ...HARD, condition: B2B }, 96],
    ])('agrees with the engine: %s', (_, rows, hold, rules, success) => {
        expect(compare(rows, hold, '*p7', rules)).toBe(success);
    });

    test('no T-spin Triple fits in four rows: its kick needs a block above them', () => {
        // The slot of a triple at x = 4, with its stem at x = 5
        for (const system of [SRS, PLUS, PLUS_90]) {
            expect(compare([1008 ^ 16, 1008 ^ 48, 1008 ^ 16, 1008], 0, 'T,*p5', { ...system, condition: TST })).toBe(0);
        }
    });

    test('a piece can join cells that meet only after a clear', () => {
        // Row 1 takes a flat I; an O then covers the two columns left in rows 0 and 2
        const rows = [1020, 1008, 1020];
        const queues = [piecesOf('IO'), piecesOf('OI')];
        expect(judgeByTilings(engineOf(NO_HOLD), rows, 0, queues).verdicts).toEqual([true, false]);
        expect(compare(rows, 0, '[IO]!', NO_HOLD)).toBe(1);
        expect(compare(rows, 0, '[IO]!', {})).toBe(2);
    });

    test('two pieces that wait for each other clear nothing', () => {
        // Rows 0 and 2 lack x = 0, 1 and rows 1 and 3 lack x = 5, 6: each O spans a row the other has to clear
        const rows = [1020, 1023 ^ 96, 1020, 1023 ^ 96];
        expect(judgeByTilings(engineOf({}), rows, 0, [piecesOf('OO')]).verdicts).toEqual([false]);
        expect(engineOf({}).canClear(rows, 4, 0, piecesOf('OO'))).toBe(false);
    });

    test('one to four rows, an empty board on the way, 32 empty cells and short or long patterns', () => {
        expect(compare([15], 0, '[IOT]!', {})).toBe(0);
        expect(compare([63], 0, '[IOT]!', {})).toBe(4);
        expect(compare([0, 0], 0, '[IO]!,ILL', {})).toBeGreaterThan(0);
        // The O empties the board with two of the four lines left to clear
        expect(compare([1020, 1020, 0, 0], 0, 'O,[IO]!,ILL', { ...PLUS, condition: B2B })).toBeGreaterThan(0);
        expect(compare([3, 3, 3, 3], 0, '[LJSZ]!,TIOTI', {})).toBeGreaterThan(0);
        // Four pieces to place: four draws, one more than that, and draws beyond the ones that matter
        expect(compare([3, 3], 0, '*p4', {})).toBeGreaterThan(0);
        expect(compare([3, 3], 0, '*p5', {})).toBeGreaterThan(0);
        expect(compare([3, 3], 0, '*p7,*p7', {})).toBeGreaterThan(0);
        expect(compare([3, 3], Piece.T, 'TT,*p6', {})).toBe(0);
        expect(compare([3, 3], 0, 'LJ,[IOT]p2,*p6', {})).toBeGreaterThan(0);
    });

    test('leaves out pieces across a cleared row only where a quad is the one way to clear', () => {
        const only = (rules: Partial<PcFinderRules>, h: number, maxT: number) => (
            engineOf(rules).clearsOnlyAtOnce(h, maxT)
        );
        expect(only({ condition: QUAD }, 4, 3)).toBe(true);
        expect(only({ condition: QUAD }, 3, 0)).toBe(false);
        expect(only({ condition: B2B }, 4, 1)).toBe(true);
        expect(only({ condition: B2B }, 4, 2)).toBe(false);
        expect(only({ ...PLUS, condition: B2B }, 4, 0)).toBe(false);
        expect(only({ condition: TSPIN }, 4, 0)).toBe(false);
        expect(only({}, 4, 0)).toBe(false);
        expect(compare([963, 899, 771, 899], 0, 'TTI,*p4', { condition: B2B })).toBeGreaterThan(0);
    });

    test('stops at its limits and keeps the queues proven until then', () => {
        const rows = OPEN_LEFT;
        const queues = queuesOf('*p7', rows, 0, true);
        const engine = engineOf({});
        const expected = queues.map(draws => engine.canClear(rows, 4, 0, draws));
        const total = expected.filter(cleared => cleared).length;
        for (const limits of [{ tilings: 40, nodes: 524288 }, { tilings: 20000, nodes: 100 }]) {
            const { verdicts, complete } = judgeByTilings(engineOf({}), rows, 0, queues, limits);
            expect(complete).toBe(false);
            expect(verdicts.every((cleared, index) => !cleared || expected[index])).toBe(true);
            const proven = verdicts.filter(cleared => cleared).length;
            expect(proven).toBeGreaterThan(0);
            expect(proven).toBeLessThan(total);
        }
    });
});

describe('usesTilings', () => {
    const fourRows = [255, 255, 255, 255];
    const pairs = 'II,IL,IO,IZ,IT,IJ,IS,LL'.split(',').map(piecesOf);

    test('up to seven kinds of piece sets', () => {
        expect(usesTilings(fourRows, 0, pairs.slice(0, 7), false)).toBe(true);
        expect(usesTilings(fourRows, 0, pairs, false)).toBe(false);
        // Order does not make another set, and the initial hold belongs to it
        expect(usesTilings(fourRows, 0, [piecesOf('IL'), piecesOf('LI')], false)).toBe(true);
        expect(usesTilings([3, 3, 3, 3], 0, queuesOf('*p7,*p1', [3, 3, 3, 3], 0, true), true)).toBe(true);
        expect(usesTilings([3, 3, 3, 3], 0, queuesOf('[IOT]p2,*p6', [3, 3, 3, 3], 0, true), true)).toBe(false);
    });

    test('up to four rows and eight pieces, and never for a single queue', () => {
        expect(usesTilings([...fourRows, 1008 | 3], 0, pairs.slice(0, 2), false)).toBe(false);
        expect(usesTilings([3, 3, 3, 3], 0, pairs.slice(0, 2), true)).toBe(true);
        expect(usesTilings([0, 0, 3, 3], 0, pairs.slice(0, 2), true)).toBe(false);
        expect(usesTilings(fourRows, 0, pairs.slice(0, 1), false)).toBe(false);
    });
});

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
