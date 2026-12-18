import { Field } from '../../fumen/field';
import {
    applyPcFinderResponse, cancelPcFinderRun, defaultPcFinderOptions, idlePcFinderRun, initialPcFinderState,
    normalizePcFinderOptions, PcFinderRunOrigin, pcFinderRuntime, resetPcFinderForNewDocument,
    resetPcFinderStateForNewDocument, startPcFinderRun,
} from '../state';
import { PcFinderSolution } from '../types';

const origin: PcFinderRunOrigin = {
    signature: 'sig',
    includesPageQueue: false,
    pageIndex: 0,
    nodeId: null,
    kind: 'none',
    removesOriginPiece: false,
    inputKind: 'pattern',
    hold: null,
    queueLabel: '*p7',
    options: defaultPcFinderOptions,
    rotationSystem: 'srs',
    field: new Field({}),
};

const solution = (id: string): PcFinderSolution => ({
    id, pieces: 'IO', hold: 0, queue: 'IO', steps: [], hasEarlyPc: false,
});

const delta = (overrides: any = {}): any => ({
    runId: 1, total: 4, success: 0, fail: 0, pcSuccess: 0, pcFail: 0,
    newFailQueues: [], newSolutions: [], newEarlyPcIds: [], ...overrides,
});

describe('normalizePcFinderOptions', () => {
    test('keeps valid values and replaces invalid ones with the defaults', () => {
        expect(normalizePcFinderOptions({
            lines: 3, useHold: false, use180: false, dropMode: 'hard', solutionLimit: 2000, timeLimitSec: 120,
        })).toEqual({
            ...defaultPcFinderOptions,
            lines: 3, useHold: false, use180: false, dropMode: 'hard', solutionLimit: 2000, timeLimitSec: 120,
        });

        expect(normalizePcFinderOptions({
            condition: 'tspin', tspinLines: 2, tspinMini: false, conditionTimeLimitSec: 600,
        })).toEqual({
            ...defaultPcFinderOptions,
            condition: 'tspin', tspinLines: 2, tspinMini: false, conditionTimeLimitSec: 600,
        });

        // Values saved by an older or a broken build fall back to the defaults
        expect(normalizePcFinderOptions({
            condition: 'perfect' as any, tspinLines: 4 as any, tspinMini: 1 as any, conditionTimeLimitSec: 90,
        })).toEqual(defaultPcFinderOptions);
        // All-Spin was removed; an option saved by an older build carries nothing over
        expect(normalizePcFinderOptions({ condition: 'allspin' as any, allspinExcludeT: true } as any))
            .toEqual(defaultPcFinderOptions);

        expect(normalizePcFinderOptions({
            lines: 0, useHold: 'yes' as any, dropMode: 'fast' as any, solutionLimit: 50, timeLimitSec: 61,
        })).toEqual({ ...defaultPcFinderOptions, lines: 1 });
        expect(normalizePcFinderOptions({ lines: 7.9 }).lines).toBe(7);
        expect(normalizePcFinderOptions({ lines: 9.9 }).lines).toBe(9);
        expect(normalizePcFinderOptions({ lines: 10 }).lines).toBe(10);
        expect(normalizePcFinderOptions({ lines: 10.9 }).lines).toBe(10);
        expect(normalizePcFinderOptions({ lines: 11 }).lines).toBe(10);
        expect(normalizePcFinderOptions({ lines: 2.5 }).lines).toBe(2);
        expect(normalizePcFinderOptions({ lines: NaN }).lines).toBe(4);
        expect(normalizePcFinderOptions({})).toEqual(defaultPcFinderOptions);
    });
});

describe('applyPcFinderResponse', () => {
    const running = () => startPcFinderRun(1, origin, 4, 1000);

    test('accumulates deltas and keeps the running totals the worker sends', () => {
        let run = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', success: 1, fail: 1, newFailQueues: ['TT'], newSolutions: [solution('a')],
        }), 1500);
        expect(run).toMatchObject({ status: 'running', success: 1, fail: 1, elapsedMs: 500, rateFinal: false });

        run = applyPcFinderResponse(run, delta({
            type: 'progress', phase: 'rate', success: 2, fail: 2, newFailQueues: ['SS'], newSolutions: [solution('b')],
        }), 1700);
        expect(run.failQueues).toEqual(['TT', 'SS']);
        expect(run.solutions.map(item => item.id)).toEqual(['a', 'b']);
        expect(run.success).toBe(2);
    });

    test('keeps the plain counts of a conditional search next to its own', () => {
        const run = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', success: 1, fail: 2, pcSuccess: 3, pcFail: 0,
        }), 1200);
        expect(run).toMatchObject({ success: 1, fail: 2, pcSuccess: 3, pcFail: 0 });
    });

    test('rateDone makes the rate final and starts the list phase', () => {
        const run = applyPcFinderResponse(running(), delta({ type: 'rateDone', success: 3, fail: 1 }), 1000);
        expect(run).toMatchObject({ phase: 'enumerate', rateFinal: true, enumeration: 'running', status: 'running' });
    });

    test('marks early perfect clears on solutions already listed', () => {
        let run = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', newSolutions: [solution('a'), solution('b')],
        }), 1000);
        run = applyPcFinderResponse(run, delta({ type: 'progress', phase: 'enumerate', newEarlyPcIds: ['b'] }), 1000);
        expect(run.solutions.map(item => item.hasEarlyPc)).toEqual([false, true]);
    });

    test('a complete list is sorted by share, ties by id', () => {
        let run = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', newSolutions: [solution('c'), solution('a'), solution('b')],
        }), 1000);
        run = applyPcFinderResponse(run, delta({
            type: 'done', enumeration: 'complete', success: 4, queueCounts: { a: 1, b: 3, c: 1 },
            minimal: { ids: ['b', 'a'], optimal: true },
        }), 1000);
        expect(run.solutions.map(item => item.id)).toEqual(['b', 'a', 'c']);
        expect(run).toMatchObject({ status: 'done', rateFinal: true, enumeration: 'complete' });
        expect(run.queueCounts).toEqual({ a: 1, b: 3, c: 1 });
        expect(run.minimal).toEqual({ ids: ['b', 'a'], optimal: true });
    });

    test('a list cut short keeps the order found and has no shares', () => {
        let run = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', newSolutions: [solution('c'), solution('a')],
        }), 1000);
        run = applyPcFinderResponse(run, delta({ type: 'done', enumeration: 'limit', success: 4 }), 1000);
        expect(run.solutions.map(item => item.id)).toEqual(['c', 'a']);
        expect(run.queueCounts).toBeUndefined();
        expect(run.minimal).toBeUndefined();
        expect(run.enumeration).toBe('limit');
    });

    test('stopped and error end the run and keep what was found', () => {
        const found = applyPcFinderResponse(running(), delta({
            type: 'progress', phase: 'rate', success: 1, newSolutions: [solution('a')],
        }), 1000);

        const stopped = applyPcFinderResponse(found, delta({ type: 'stopped', reason: 'memory', success: 1 }), 2000);
        expect(stopped).toMatchObject({ status: 'stopped', stopReason: 'memory', enumeration: 'stopped' });
        expect(stopped.solutions).toHaveLength(1);

        const failed = applyPcFinderResponse(found, { type: 'error', runId: 1, message: 'x' }, 2000);
        expect(failed).toMatchObject({ status: 'failed', errorMessage: 'x', enumeration: 'stopped', elapsedMs: 1000 });
        expect(failed.solutions).toHaveLength(1);
    });
});

describe('cancelPcFinderRun', () => {
    test('stops a running search; a final rate stays final', () => {
        const run = startPcFinderRun(1, origin, 4, 0);
        expect(cancelPcFinderRun(run, 10)).toMatchObject({ status: 'stopped', stopReason: 'cancel', elapsedMs: 10 });

        const listing = applyPcFinderResponse(run, delta({ type: 'rateDone', success: 4 }), 5);
        expect(cancelPcFinderRun(listing, 10)).toMatchObject({
            status: 'done', stopReason: 'cancel', rateFinal: true, enumeration: 'stopped',
        });

        const idle = idlePcFinderRun(0);
        expect(cancelPcFinderRun(idle, 10)).toBe(idle);
    });
});

describe('resetting for a new document', () => {
    afterEach(() => {
        pcFinderRuntime.stop = () => undefined;
    });

    test('stops the runtime and starts a fresh run with a new id', () => {
        const stop = jest.fn();
        pcFinderRuntime.stop = stop;
        const state = { ...initialPcFinderState, warning: 6000, run: startPcFinderRun(5, origin, 4, 0) };

        const reset = resetPcFinderForNewDocument(state);

        expect(stop).toHaveBeenCalledTimes(1);
        expect(reset.run).toEqual(idlePcFinderRun(6));
        expect(reset.warning).toBeNull();
        expect(reset.options).toBe(state.options);
    });

    test('leaves an idle state alone and tolerates a state without the search part', () => {
        expect(resetPcFinderForNewDocument(initialPcFinderState)).toBe(initialPcFinderState);
        expect(resetPcFinderStateForNewDocument({ pcFinder: initialPcFinderState })).toBeUndefined();
        expect(resetPcFinderStateForNewDocument({})).toBeUndefined();

        const busy = { ...initialPcFinderState, run: startPcFinderRun(1, origin, 4, 0) };
        expect(resetPcFinderStateForNewDocument({ pcFinder: busy })!.pcFinder.run.status).toBe('idle');
    });
});
