import { Piece } from '../../enums';
import {
    PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PC_FINDER_TIMEOUT, PcFinderEngine, PcFinderFound,
} from '../engine';
import { expandPcFinderPattern, parsePcFinderPattern } from '../pattern';
import { runPcFinderRate } from '../rate';
import { runPcFinderSearch } from '../search';
import { pcFinderPlainClearFails } from '../state';
import * as tilings from '../tilings';
import {
    PcFinderRateResponse, PcFinderRequest, PcFinderResponse, PcFinderSolution, pcFinderQueueText,
} from '../types';
import { lengthOf } from './fixtures/tiling_cases';

// Four rows with the left six columns filled: 16 empty cells, four pieces
const ROWS = [63, 63, 63, 63];
// 76 of these 120 queues succeed, with 8 solutions in all
const PATTERN = '[OLJSZ]p5';

const request = (overrides: Partial<PcFinderRequest>): PcFinderRequest => ({
    runId: 7,
    rows: ROWS,
    hold: 0,
    condition: { kind: 'none' },
    queues: { kind: 'pattern', pattern: PATTERN, length: 5 },
    rotationSystem: 'srs',
    use180: false,
    softdrop: true,
    useHold: true,
    solutionLimit: 500,
    timeLimitMs: 600000,
    enumerateTimeLimitMs: 30000,
    memoLimit: 8000000,
    ...overrides,
});

const collect = (overrides: Partial<PcFinderRequest>, now: () => number = () => 0): PcFinderResponse[] => {
    const responses: PcFinderResponse[] = [];
    // Copied as postMessage would, so later changes inside the search cannot reach a sent message
    const post = (response: PcFinderResponse) => responses.push(JSON.parse(JSON.stringify(response)));
    runPcFinderSearch(request(overrides), { now, post });
    return responses;
};

const solutionsOf = (responses: PcFinderResponse[]): PcFinderSolution[] => {
    const solutions: PcFinderSolution[] = [];
    for (const response of responses) {
        if (response.type !== 'error') {
            solutions.push(...response.newSolutions);
        }
    }
    return solutions;
};

const failsOf = (responses: PcFinderResponse[]): string[] => {
    const fails: string[] = [];
    for (const response of responses) {
        if (response.type !== 'error') {
            fails.push(...response.newFailQueues);
        }
    }
    return fails;
};

const queues = (): Piece[][] => {
    const elements = parsePcFinderPattern(PATTERN);
    if (!Array.isArray(elements)) {
        throw new Error('bad pattern');
    }
    return expandPcFinderPattern(elements, 5);
};

const newEngine = (): PcFinderEngine => new PcFinderEngine(
    { rotationSystem: 'srs', use180: false, softdrop: true, hold: true },
    { memoLimit: 8000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT },
);

afterEach(() => {
    jest.restoreAllMocks();
});

describe('pc finder search', () => {
    test('a short search sends everything in the closing messages, tagged with the run id', () => {
        const responses = collect({});
        expect(responses.map(response => response.type)).toEqual(['rateDone', 'done']);
        expect(responses.every(response => response.runId === 7)).toBe(true);
        const done = responses[1];
        expect(done).toMatchObject({ type: 'done', enumeration: 'complete', total: 120 });
        if (done.type === 'done') {
            expect(done.success + done.fail).toBe(120);
            expect(failsOf(responses).length).toBe(done.fail);
            expect(done.success).toBeGreaterThan(0);
            expect(done.fail).toBeGreaterThan(0);
        }
    });

    test.each<[string, Partial<PcFinderRequest>]>([
        ['six pieces, tiled first', {
            rows: [960, 960, 960, 960], queues: { kind: 'pattern', pattern: '*p7', length: 7 },
        }],
        ['a condition', {
            rows: [963, 899, 771, 899], hold: Piece.I, condition: { kind: 'b2b' },
            queues: { kind: 'pattern', pattern: '*p7', length: 5 },
        }],
        ['four pieces, searched', {}],
        ['one queue', { queues: { kind: 'fixed', draws: [Piece.O, Piece.L, Piece.J, Piece.S, Piece.Z] } }],
    ])('the rate alone has the same counts: %s', (_, overrides) => {
        // The first closing message has every verdict; the enumeration after it is cut short
        const [closing] = collect({ ...overrides, solutionLimit: 1, enumerateTimeLimitMs: 0 })
            .filter(response => response.type === 'rateDone');
        const rates: PcFinderRateResponse[] = [];
        runPcFinderRate(
            { ...request(overrides), rateOnly: true }, { now: () => 0, post: response => rates.push(response) },
        );
        if (closing === undefined || closing.type !== 'rateDone') {
            throw new Error('no rate');
        }
        expect(rates).toEqual([{ type: 'rate', runId: 7, success: closing.success, total: closing.total }]);
    });

    test('a complete enumeration counts each solution once per queue', () => {
        const responses = collect({});
        const done = responses[responses.length - 1];
        const expected: { [id: string]: number } = {};
        for (const draws of queues()) {
            const engine = newEngine();
            if (!engine.canClear(ROWS, 4, 0, draws)) {
                continue;
            }
            const ids = new Set<string>();
            engine.enumerate(ROWS, 4, 0, draws, (id) => {
                ids.add(id);
            });
            ids.forEach((id) => {
                expected[id] = (expected[id] || 0) + 1;
            });
        }
        expect(done.type === 'done' && done.queueCounts).toEqual(expected);
        expect(done.type === 'done' && done.minimal).toBeUndefined();
        const ids = solutionsOf(responses).map(solution => solution.id);
        expect(ids.slice().sort()).toEqual(Object.keys(expected).sort());
        // No solution is sent twice, so the representative sequence never changes
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('an opted-in enumeration sends the smallest set that covers every successful queue', () => {
        const responses = collect({ findMinimal: true });
        const done = responses[responses.length - 1];
        const reached: Set<string>[] = [];
        for (const draws of queues()) {
            const engine = newEngine();
            if (!engine.canClear(ROWS, 4, 0, draws)) {
                continue;
            }
            const ids = new Set<string>();
            engine.enumerate(ROWS, 4, 0, draws, (id) => {
                ids.add(id);
            });
            reached.push(ids);
        }
        const coversAll = (ids: string[]) => reached.every(queue => ids.some(id => queue.has(id)));
        if (done.type !== 'done' || done.minimal === undefined) {
            throw new Error('no minimal set');
        }
        expect(done.minimal.optimal).toBe(true);
        expect(coversAll(done.minimal.ids)).toBe(true);
        const all = solutionsOf(responses).map(solution => solution.id);
        for (let mask = 1; mask < 1 << all.length; mask += 1) {
            const subset = all.filter((_, index) => (mask & (1 << index)) !== 0);
            if (subset.length < done.minimal.ids.length) {
                expect(coversAll(subset)).toBe(false);
            }
        }
    });

    test('every solution carries a sequence that matches its queue', () => {
        for (const solution of solutionsOf(collect({}))) {
            expect(solution.steps.length).toBe(4);
            expect(solution.queue.length).toBe(5);
            expect(solution.pieces.length).toBe(4);
            expect(solution.steps.reduce((sum, step) => sum + step.cleared, 0)).toBe(4);
        }
    });

    test('a list filled by the representatives skips the enumeration but finishes the rate', () => {
        const full = collect({});
        const responses = collect({ solutionLimit: 2, findMinimal: true });
        expect(responses.map(response => response.type)).toEqual(['rateDone', 'done']);
        const done = responses[1];
        const reference = full[full.length - 1];
        expect(done).toMatchObject({ type: 'done', enumeration: 'limit' });
        if (done.type === 'done' && reference.type === 'done') {
            expect(done.queueCounts).toBeUndefined();
            expect(done.minimal).toBeUndefined();
            expect(done.success).toBe(reference.success);
            expect(done.fail).toBe(reference.fail);
        }
        expect(failsOf(responses)).toEqual(failsOf(full));
        expect(solutionsOf(responses).length).toBe(2);
    });

    test('an enumeration that finds more than the limit stops with the list full', () => {
        const wide = { queues: { kind: 'pattern' as const, pattern: '[ILJSZ]p5', length: 5 } };
        const all = solutionsOf(collect(wide)).length;
        // More than the representatives need, fewer than exist
        const representatives = solutionsOf(collect({ ...wide, solutionLimit: 100000 }).slice(0, 1)).length;
        expect(all).toBeGreaterThan(representatives + 1);
        const responses = collect({ ...wide, solutionLimit: representatives + 1 });
        expect(responses[responses.length - 1]).toMatchObject({ type: 'done', enumeration: 'limit' });
        expect(solutionsOf(responses).length).toBe(representatives + 1);
    });

    test('the rate time limit stops with a partial result', () => {
        let clock = 0;
        const responses = collect(
            { rows: [15, 15, 15, 15], queues: { kind: 'pattern', pattern: '*p7', length: 7 }, timeLimitMs: 5000 },
            () => { clock += 1000; return clock; },
        );
        const last = responses[responses.length - 1];
        expect(last).toMatchObject({ type: 'stopped', reason: 'time', total: 5040 });
        if (last.type === 'stopped') {
            expect(last.success + last.fail).toBeLessThan(5040);
        }
        expect(responses.some(response => response.type === 'rateDone')).toBe(false);
        // Progress was sent on the way, and the closing message adds what it had not sent
        expect(responses.some(response => response.type === 'progress')).toBe(true);
        expect(failsOf(responses).length).toBe(last.type === 'stopped' ? last.fail : -1);
    });

    test('the enumeration time limit is measured from the start of the enumeration', () => {
        let clock = 0;
        let enumerating = false;
        const responses: PcFinderResponse[] = [];
        runPcFinderSearch(request({ timeLimitMs: 1e12, enumerateTimeLimitMs: 30000 }), {
            // A long rate phase on the clock, then an enumeration during which no time passes
            now: () => { clock += enumerating ? 0 : 100000; return clock; },
            post: (response) => {
                responses.push(response);
                if (response.type === 'rateDone') {
                    enumerating = true;
                }
            },
        });
        expect(responses[responses.length - 1]).toMatchObject({ type: 'done', enumeration: 'complete' });
    });

    test('the enumeration time limit stops the list and keeps the rate', () => {
        let clock = 0;
        let enumerating = false;
        const responses: PcFinderResponse[] = [];
        runPcFinderSearch(
            request({
                rows: [15, 15, 15, 15], queues: { kind: 'pattern', pattern: '[IOLJT]p5,[SZ]p2', length: 7 },
                timeLimitMs: 1e12, enumerateTimeLimitMs: 50,
            }),
            {
                now: () => { clock += enumerating ? 10 : 0; return clock; },
                post: (response) => {
                    responses.push(response);
                    if (response.type === 'rateDone') {
                        enumerating = true;
                    }
                },
            },
        );
        const rateDone = responses.find(response => response.type === 'rateDone');
        const last = responses[responses.length - 1];
        expect(last).toMatchObject({ type: 'done', enumeration: 'time', total: 240 });
        if (last.type === 'done' && rateDone !== undefined && rateDone.type === 'rateDone') {
            expect(last.queueCounts).toBeUndefined();
            expect(last.success).toBe(rateDone.success);
            expect(last.fail).toBe(rateDone.fail);
            expect(last.success).toBeGreaterThan(0);
        }
    });

    test('a sequence extraction cut short keeps the verdict and stops only the list', () => {
        jest.spyOn(PcFinderEngine.prototype, 'witness').mockImplementation(() => { throw PC_FINDER_TIMEOUT; });
        const draws = [Piece.I, Piece.I, Piece.I, Piece.I];
        const responses = collect({ queues: { draws, kind: 'fixed' } });
        expect(responses.map(response => response.type)).toEqual(['rateDone', 'done']);
        expect(responses[0]).toMatchObject({ total: 1, success: 1, fail: 0 });
        expect(responses[1]).toMatchObject({ type: 'done', enumeration: 'time', success: 1, fail: 0 });
        expect(solutionsOf(responses)).toEqual([]);
    });

    test('an early perfect clear found later is sent as an increment', () => {
        const rows = [1008, 0, 0];
        const draws = [Piece.I, Piece.O, Piece.O, Piece.O, Piece.O, Piece.O];
        const real = PcFinderEngine.prototype.witness;
        // The real representative empties the board with its first piece; hide that from the first phase
        jest.spyOn(PcFinderEngine.prototype, 'witness').mockImplementation(function (this: PcFinderEngine, ...args) {
            const found: PcFinderFound = real.apply(this, args);
            expect(found.earlyPc).toBe(true);
            return { ...found, earlyPc: false };
        });
        const responses = collect({ rows, queues: { draws, kind: 'fixed' } });
        const first = responses[0];
        const last = responses[responses.length - 1];
        expect(first.type === 'rateDone' && first.newSolutions.map(solution => solution.hasEarlyPc)).toEqual([false]);
        const id = first.type === 'rateDone' ? first.newSolutions[0].id : '';
        expect(last.type === 'done' && last.newEarlyPcIds).toContain(id);
    });

    test('an invalid pattern is reported as an error', () => {
        const responses = collect({ queues: { kind: 'pattern', pattern: '*p9', length: 7 } });
        expect(responses).toEqual([expect.objectContaining({ type: 'error', runId: 7 })]);
    });

    test('fail queues are listed as draw letters', () => {
        const fails = failsOf(collect({}));
        const all = new Set(queues().map(pcFinderQueueText));
        expect(fails.every(text => all.has(text))).toBe(true);
    });

    test('without a condition the plain counts equal the rate counts', () => {
        const done = collect({}).pop()!;
        expect(done.type).toBe('done');
        if (done.type === 'done') {
            expect(done.pcSuccess).toBe(done.success);
            expect(done.pcFail).toBe(done.fail);
        }
    });

    test('a condition judges the plain clear first and counts the rest as failures', () => {
        // SRS+ keeps B2B through All-Mini spins and perfect clears, so some queues meet it
        const plain = collect({ rotationSystem: 'srsPlus' }).pop()!;
        const responses = collect({ rotationSystem: 'srsPlus', condition: { kind: 'b2b' } });
        const done = responses[responses.length - 1];
        expect(done.type).toBe('done');
        if (done.type !== 'done' || plain.type !== 'done') {
            return;
        }
        expect(done.pcSuccess).toBe(plain.success);
        expect(done.pcFail).toBe(plain.fail);
        expect(done.success + done.fail).toBe(120);
        expect(done.success).toBeLessThan(done.pcSuccess);
        // The fail list is every queue the condition failed, including those that clear without it
        expect(failsOf(responses).length).toBe(done.fail);
        expect(done.fail).toBeGreaterThan(done.pcFail);
        // Before the last step, which is the perfect clear, every clear is a quad or a spin
        const solutions = solutionsOf(responses);
        expect(solutions.length).toBeGreaterThan(0);
        for (const solution of solutions.filter(item => !item.hasEarlyPc)) {
            for (const step of solution.steps.slice(0, -1)) {
                expect(step.cleared === 0 || step.cleared === 4 || step.spin !== 'none').toBe(true);
            }
        }
    });

    test('a conditional search cut short leaves the queues it had not judged undetermined', () => {
        let clock = 0;
        const responses = collect(
            {
                rows: [15, 15, 15, 15], queues: { kind: 'pattern', pattern: '*p7', length: 7 }, timeLimitMs: 5000,
                condition: { kind: 'tspin', lines: 0, mini: true },
            },
            () => { clock += 1000; return clock; },
        );
        const last = responses[responses.length - 1];
        expect(last).toMatchObject({ type: 'stopped', reason: 'time', total: 5040 });
        if (last.type === 'stopped') {
            expect(last.success + last.fail).toBeLessThan(5040);
            // A queue can be known to clear and still wait for its conditional verdict, never the reverse
            expect(last.success).toBeLessThanOrEqual(last.pcSuccess);
            expect(last.pcFail).toBeLessThanOrEqual(last.fail);
            expect(last.success + last.fail).toBeLessThanOrEqual(last.pcSuccess + last.pcFail);
        }
    });

    test('a queue cut short before its conditional verdict is not counted among the failures', () => {
        // The plain verdict of the second queue is reached, then the memo limit stops its Quad verdict (states the
        // Quad checks rule out take no memo entry, so the first queue's verdict fits in the same limit)
        const responses = collect({
            queues: { kind: 'pattern', pattern: 'IJL,[TO]', length: 4 },
            condition: { kind: 'quad' }, memoLimit: 12,
        });
        const last = responses[responses.length - 1];
        expect(last).toMatchObject({ type: 'stopped', reason: 'memory' });
        if (last.type !== 'stopped') {
            return;
        }
        expect(failsOf(responses)).toEqual(['IJLT']);
        // The modal's breakdown counts IJLT only: IJLO is waiting for its Quad verdict
        expect(pcFinderPlainClearFails(last)).toBe(1);
        expect(last.pcSuccess - last.success).toBe(2);
    });
});

describe('pc finder search: the list from the tilings', () => {
    // What the results view holds once every message is applied. The times the messages leave at may differ
    const finalOf = (responses: PcFinderResponse[]) => {
        const last = responses[responses.length - 1];
        if (last.type !== 'done') {
            throw new Error('not done');
        }
        const solutions = solutionsOf(responses);
        for (const response of responses) {
            if (response.type !== 'error') {
                response.newEarlyPcIds.forEach((id) => {
                    solutions.find(solution => solution.id === id)!.hasEarlyPc = true;
                });
            }
        }
        const { newSolutions, newEarlyPcIds, newFailQueues, queueCounts, ...rest } = last;
        // The order of the counts is compared as well
        return { ...rest, solutions, fails: failsOf(responses), queueCounts: Object.entries(queueCounts || {}) };
    };

    // The same search from the tilings and by walking every queue. `listed`: whether the tilings made the list.
    // Small patterns are quick to walk, so most of these would not be tiled by themselves
    const both = (overrides: Partial<PcFinderRequest>) => {
        jest.spyOn(tilings, 'usesTilings').mockReturnValue(true);
        const walked = jest.spyOn(tilings, 'listByTilings').mockReturnValue(null);
        const expected = finalOf(collect(overrides));
        expect(walked).toHaveBeenCalledTimes(1);
        walked.mockRestore();
        const list = jest.spyOn(tilings, 'listByTilings');
        const actual = finalOf(collect(overrides));
        expect(list).toHaveBeenCalledTimes(1);
        const listed = list.mock.results[0].value !== null;
        list.mockRestore();
        expect(actual).toEqual(expected);
        return { listed, final: actual };
    };

    // The queues of a pattern on this board, as long as the search needs them
    const on = (rows: number[], text: string, overrides: Partial<PcFinderRequest> = {}) => {
        const { hold = 0, useHold = true } = overrides;
        const queues = { kind: 'pattern' as const, pattern: text, length: lengthOf(rows, hold, useHold) };
        return { ...overrides, rows, queues };
    };
    const PLUS = { rotationSystem: 'srsPlus' as const, use180: true };

    test.each<[string, Partial<PcFinderRequest>]>([
        ['no condition', on([960, 960, 960, 960], '[IOTL]!,[JSZ]!')],
        ['an initial hold', on([919, 960, 896], '*p7', { hold: Piece.O })],
        ['no hold', on([899, 771, 899], '*p7', { ...PLUS, useHold: false })],
        ['hard drop only', on([995, 963, 969, 961], '*p7', { ...PLUS, softdrop: false })],
        ['T-spin', on([15, 47, 31, 63], '*p7', {
            hold: Piece.Z, condition: { kind: 'tspin', lines: 0, mini: true },
        })],
        ['Quad', on([383, 31, 31, 63], '*p7', { condition: { kind: 'quad' } })],
        ['B2B', on([135, 775, 527], '*p7', { ...PLUS, condition: { kind: 'b2b' } })],
        ['the smallest set', { findMinimal: true }],
        ['the smallest set of many solutions', on([31, 31, 31, 31], '[IOTLJ]!,SZ', { findMinimal: true })],
    ])('is the same: %s', (_, overrides) => {
        const { listed, final } = both(overrides);
        expect(listed).toBe(true);
        expect(final.enumeration).toBe('complete');
        expect(final.solutions.length).toBeGreaterThan(1);
        expect(final.minimal !== undefined).toBe(overrides.findMinimal === true);
    });

    test('marks the solutions that empty the board on the way, also those sent before', () => {
        const overrides = on([1020, 1020, 0, 0], 'O,[IO]!,ILL');
        const { final } = both(overrides);
        const marks = final.solutions.map(solution => solution.hasEarlyPc);
        expect(marks).toContain(true);
        expect(marks).toContain(false);
        // The representatives hide it, so each mark of theirs has to come later
        const real = PcFinderEngine.prototype.witness;
        jest.spyOn(PcFinderEngine.prototype, 'witness').mockImplementation(function (this: PcFinderEngine, ...args) {
            return { ...real.apply(this, args), earlyPc: false };
        });
        const hidden = both(overrides);
        expect(hidden.final.solutions.map(solution => solution.hasEarlyPc)).toEqual(marks);
    });

    test('lists as many solutions as the limit, and leaves more to the walk of every queue', () => {
        const all = both({}).final.solutions.length;
        const full = both({ solutionLimit: all });
        expect(full.listed).toBe(true);
        expect(full.final.enumeration).toBe('complete');
        const over = both({ solutionLimit: all - 1 });
        expect(over.listed).toBe(false);
        expect(over.final.enumeration).toBe('limit');
        expect(over.final.solutions).toHaveLength(all - 1);
    });

    test('is used from enough successful queues on', () => {
        const list = jest.spyOn(tilings, 'listByTilings');
        collect({});
        expect(list).toHaveBeenCalledTimes(1);
        collect(on(ROWS, '[OL]!,JSZ'));
        expect(list).toHaveBeenCalledTimes(1);
    });

    test('walks every queue when the tilings take half of the time', () => {
        const real = PcFinderEngine.prototype.enumerate;
        const deadlines: number[] = [];
        jest.spyOn(PcFinderEngine.prototype, 'enumerate').mockImplementation(function (
            this: PcFinderEngine, ...args
        ) {
            deadlines.push(this.deadline);
            return real.apply(this, args);
        });
        let listing = 0;
        const list = tilings.listByTilings;
        jest.spyOn(tilings, 'listByTilings').mockImplementation((engine, ...args) => {
            listing = engine.deadline;
            // Past the half from the first look at the clock
            const late = Object.assign(Object.create(engine), { now: () => 15001 });
            return list(late, ...args);
        });
        const responses = collect({});
        expect(listing).toBe(15000);
        expect(deadlines.length).toBeGreaterThan(1);
        expect(new Set(deadlines)).toEqual(new Set([30000]));
        expect(responses[responses.length - 1]).toMatchObject({ type: 'done', enumeration: 'complete' });
    });

    test('follows the engine if the tilings ever name a solution it does not find', () => {
        const expected = finalOf(collect({ findMinimal: true }));
        const real = tilings.listByTilings;
        jest.spyOn(tilings, 'listByTilings').mockImplementation((...args) => {
            const [first, ...others] = real(...args)!;
            return [first, { ...others[0], id: 'x', placements: [0] }, ...others];
        });
        expect(finalOf(collect({ findMinimal: true }))).toEqual(expected);
    });
});
