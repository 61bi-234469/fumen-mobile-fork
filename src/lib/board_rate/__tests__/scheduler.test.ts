import { BoardRatePlan } from '../plan';
import { BOARD_RATE_DELAY_MS, BoardRateSchedulerDeps, createBoardRateScheduler } from '../scheduler';
import { BoardRateKeys, BoardRateLine, BoardRateResult, BoardRateState, initialBoardRateState } from '../types';

// Runs the scheduler as the badge does: every result comes back with the next render
const setup = () => {
    let keys: BoardRateKeys = {};
    let results: BoardRateState = initialBoardRateState;
    const log: string[] = [];
    const plans: { [line in BoardRateLine]: BoardRateResult | null } = { pc: null, cover: null };
    const startErrors: { [line in BoardRateLine]: string | null } = { pc: null, cover: null };
    const sends: { [line in BoardRateLine]: ((response: any) => void)[] } = { pc: [], cover: [] };
    const alive = new Set<BoardRateLine>();

    const planOf = (line: BoardRateLine) => (runId: number): BoardRatePlan<any> => {
        const result = plans[line];
        return result !== null ? { result } : { request: { runId } };
    };
    const workerOf = (line: BoardRateLine) => () => ({
        start: (_: any, onMessage: (response: any) => void) => {
            const error = startErrors[line];
            if (error !== null) {
                return error;
            }
            log.push(`start ${line}`);
            alive.add(line);
            sends[line].push(onMessage);
            return null;
        },
        terminate: () => {
            if (alive.delete(line)) {
                log.push(`end ${line}`);
            }
        },
    });
    const deps: BoardRateSchedulerDeps = {
        delay: (callback, ms) => {
            const id = setTimeout(callback, ms);
            return () => clearTimeout(id);
        },
        keys: () => keys,
        planPc: planOf('pc'),
        planCover: planOf('cover'),
        pcWorker: workerOf('pc'),
        coverWorker: workerOf('cover'),
        apply: (line, entry) => {
            results = { ...results, [line]: entry };
            scheduler.sync(keys, results);
        },
    };
    const scheduler = createBoardRateScheduler(deps);
    return {
        log, plans, startErrors, alive,
        render: (next: BoardRateKeys) => {
            keys = next;
            scheduler.sync(keys, results);
        },
        // The page was edited, but no render has told the scheduler
        edit: (next: BoardRateKeys) => {
            keys = next;
        },
        stop: () => scheduler.stop(),
        send: (line: BoardRateLine, response: any, run = sends[line].length - 1) => sends[line][run](response),
        results: () => results,
    };
};

const wait = (ms = BOARD_RATE_DELAY_MS) => jest.advanceTimersByTime(ms);
const rate = { type: 'rate', runId: 0, success: 3, total: 4 };
const done = { type: 'done', runId: 0, unionSuccess: 1, total: 2 };

describe('board rate scheduler', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        expect(jest.getTimerCount()).toBe(0);
        jest.useRealTimers();
    });

    test('waits until the keys rest, then runs PC and after it COVER', () => {
        const { log, render, send, results, alive } = setup();
        render({ pc: 'a', cover: 'a' });
        wait(200);
        render({ pc: 'b', cover: 'b' });
        wait(200);
        // The same keys again, as on any other render, do not start the wait over
        render({ pc: 'b', cover: 'b' });
        expect(log).toEqual([]);
        wait(100);
        expect(log).toEqual(['start pc']);
        send('pc', rate);
        expect(log).toEqual(['start pc', 'end pc', 'start cover']);
        // Neither message ends a COVER run, and the render the PC result caused did not restart it
        send('cover', { type: 'prepared', runId: 0 });
        send('cover', { type: 'progress', runId: 0, unionSuccess: 0, total: 2 });
        expect(results().cover).toBeNull();
        send('cover', done);
        expect(log).toEqual(['start pc', 'end pc', 'start cover', 'end cover']);
        expect(results()).toEqual({
            pc: { key: 'b', result: { status: 'done', success: 3, total: 4 } },
            cover: { key: 'b', result: { status: 'done', success: 1, total: 2 } },
        });
        expect(alive.size).toBe(0);
        render({ pc: 'b', cover: 'b' });
        wait();
        expect(log).toHaveLength(4);
    });

    test('calculates only the line whose key changed and lets the other go on', () => {
        const { log, render, send, results } = setup();
        render({ pc: 'a', cover: 'a' });
        wait();
        render({ pc: 'a', cover: 'b' });
        wait();
        expect(log).toEqual(['start pc']);
        send('pc', rate);
        expect(log).toEqual(['start pc', 'end pc', 'start cover']);
        render({ pc: 'c', cover: 'b' });
        wait();
        expect(log).toHaveLength(3);
        send('cover', done);
        expect(log.slice(3)).toEqual(['end cover', 'start pc']);
        send('pc', { ...rate, success: 0 });
        expect(results().pc).toEqual({ key: 'c', result: { status: 'done', success: 0, total: 4 } });
        expect(results().cover!.key).toBe('b');
    });

    test('drops a run whose key changed, along with its late messages', () => {
        const { log, render, send, results } = setup();
        render({ pc: 'a' });
        wait();
        render({ pc: 'b' });
        expect(log).toEqual(['start pc', 'end pc']);
        send('pc', rate, 0);
        expect(results().pc).toBeNull();
        wait();
        send('pc', rate, 0);
        expect(results().pc).toBeNull();
        send('pc', rate, 1);
        expect(results().pc!.key).toBe('b');
    });

    test.each<[string, BoardRateKeys]>([
        ['both lines are off, or it is paused', {}], ['there is no key', { pc: null, cover: null }],
    ])('stops the wait and the worker while %s, and keeps the results', (_, keys) => {
        const { log, render, send, results, alive } = setup();
        render({ pc: 'a' });
        render(keys);
        wait();
        expect(log).toEqual([]);
        render({ pc: 'a', cover: 'a' });
        wait();
        send('pc', rate);
        expect(alive.has('cover')).toBe(true);
        render(keys);
        expect(alive.size).toBe(0);
        wait();
        // Only the run cut short starts again
        render({ pc: 'a', cover: 'a' });
        expect(results().pc!.key).toBe('a');
        wait();
        expect(log).toEqual(['start pc', 'end pc', 'start cover', 'end cover', 'start cover']);
        send('cover', done);
    });

    test('stop leaves neither a timer nor a worker', () => {
        const { render, stop, alive, results, send } = setup();
        render({ pc: 'a', cover: 'a' });
        wait();
        render({ pc: 'a', cover: 'b' });
        stop();
        expect(alive.size).toBe(0);
        expect(jest.getTimerCount()).toBe(0);
        send('pc', rate);
        expect(results()).toEqual(initialBoardRateState);
    });

    test('ends a run on every closing message and does not repeat it for the same key', () => {
        const { log, render, send, results } = setup();
        const closings: [any, BoardRateResult][] = [
            [{ type: 'stopped', runId: 0, reason: 'time' }, { status: 'time' }],
            [{ type: 'stopped', runId: 0, reason: 'memory' }, { status: 'memory' }],
            [{ type: 'error', runId: 0, message: 'x' }, { status: 'error' }],
        ];
        closings.forEach(([message, result], index) => {
            const key = `${index}`;
            render({ pc: key, cover: key });
            wait();
            send('pc', message);
            send('cover', message);
            expect(results()).toEqual({ pc: { key, result }, cover: { key, result } });
            const { length } = log;
            render({ pc: key, cover: key });
            wait();
            expect(log).toHaveLength(length);
        });
    });

    test('goes on to COVER when PC has nothing to run or cannot start', () => {
        const { log, plans, startErrors, render, send, results } = setup();
        plans.pc = { status: 'need', required: 9 };
        render({ pc: 'a', cover: 'a' });
        wait();
        expect(results().pc).toEqual({ key: 'a', result: { status: 'need', required: 9 } });
        expect(log).toEqual(['start cover']);
        send('cover', done);
        plans.pc = null;
        startErrors.pc = 'no worker';
        render({ pc: 'b', cover: 'b' });
        wait();
        expect(results().pc).toEqual({ key: 'b', result: { status: 'error' } });
        expect(log.slice(2)).toEqual(['start cover']);
        send('cover', done);
    });

    test('leaves out a board edited since the last render', () => {
        const { log, render, edit, send } = setup();
        render({ pc: 'a', cover: 'a' });
        edit({ pc: 'b', cover: 'a' });
        wait();
        expect(log).toEqual(['start cover']);
        render({ pc: 'b', cover: 'a' });
        send('cover', done);
        wait();
        expect(log).toEqual(['start cover', 'end cover', 'start pc']);
        send('pc', rate);
    });
});
