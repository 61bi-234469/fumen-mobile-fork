import { BoardRatePlan } from '../plan';
import { BOARD_RATE_DELAY_MS, BoardRateSchedulerDeps, createBoardRateScheduler } from '../scheduler';
import {
    BoardRateKeys, BoardRateLine, boardRateLineOf, BoardRateResult, BoardRateState, initialBoardRateState,
} from '../types';

// Runs the scheduler as the badge does: every result comes back with the next render
const setup = () => {
    let keys: BoardRateKeys = {};
    let results: BoardRateState = initialBoardRateState;
    const log: string[] = [];
    const plans: { [line in BoardRateLine]?: BoardRateResult } = {};
    const startErrors: { [line in BoardRateLine]?: string } = {};
    const sends: { [line in BoardRateLine]?: ((response: any) => void)[] } = {};
    const alive = new Set<BoardRateLine>();

    const planOf = (line: BoardRateLine) => (runId: number): BoardRatePlan<any> => {
        const result = plans[line];
        return result !== undefined ? { result } : { request: { runId, line } };
    };
    const newWorker = () => {
        let current: BoardRateLine | null = null;
        return {
            start: ({ line }: any, onMessage: (response: any) => void, reuse = false) => {
                const error = startErrors[line as BoardRateLine];
                if (error !== undefined) {
                    return error;
                }
                if (reuse) {
                    // Only a worker that is still there can go on
                    expect(current !== null && alive.delete(current)).toBe(true);
                }
                log.push(`${reuse ? 'reuse' : 'start'} ${line}`);
                current = line as BoardRateLine;
                alive.add(current);
                sends[current] = [...sends[current] ?? [], onMessage];
                return null;
            },
            terminate: () => {
                if (current !== null && alive.delete(current)) {
                    log.push(`end ${current}`);
                }
            },
        };
    };
    // One for the PC rates, like the actions keep
    const pcWorker = newWorker();
    const coverWorkers = { cover: newWorker(), congruent: newWorker() };
    const deps: BoardRateSchedulerDeps = {
        delay: (callback, ms) => {
            const id = setTimeout(callback, ms);
            return () => clearTimeout(id);
        },
        keys: () => keys,
        planPc: (part, condition, runId) => planOf(boardRateLineOf(part, condition))(runId),
        planCover: (kind, condition, runId) => planOf(boardRateLineOf(kind, condition))(runId),
        pcWorker: () => pcWorker,
        coverWorker: kind => coverWorkers[kind],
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
        send: (line: BoardRateLine, response: any, run = sends[line]!.length - 1) => (
            sends[line]![run](response)
        ),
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
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        wait(200);
        render({ 'pc:none': 'b', 'cover:none': 'b' });
        wait(200);
        // The same keys again, as on any other render, do not start the wait over
        render({ 'pc:none': 'b', 'cover:none': 'b' });
        expect(log).toEqual([]);
        wait(100);
        expect(log).toEqual(['start pc:none']);
        send('pc:none', rate);
        expect(log).toEqual(['start pc:none', 'end pc:none', 'start cover:none']);
        // Neither message ends a COVER run, and the render the PC result caused did not restart it
        send('cover:none', { type: 'prepared', runId: 0 });
        send('cover:none', { type: 'progress', runId: 0, unionSuccess: 0, total: 2 });
        expect(results()['cover:none']).toBeUndefined();
        send('cover:none', done);
        expect(log).toEqual(['start pc:none', 'end pc:none', 'start cover:none', 'end cover:none']);
        expect(results()).toEqual({
            'pc:none': { key: 'b', result: { status: 'done', success: 3, total: 4 } },
            'cover:none': { key: 'b', result: { status: 'done', success: 1, total: 2 } },
        });
        expect(alive.size).toBe(0);
        render({ 'pc:none': 'b', 'cover:none': 'b' });
        wait();
        expect(log).toHaveLength(4);
    });

    test('runs both PC rates on one worker, the fewest lines first', () => {
        const { log, render, send, results } = setup();
        render({ 'pc:none': 'a', 'pcMin:none': 'a', 'cover:none': 'a' });
        wait();
        send('pcMin:none', rate);
        send('pc:none', { ...rate, success: 1 });
        expect(log).toEqual(['start pcMin:none', 'end pcMin:none', 'start pc:none', 'end pc:none', 'start cover:none']);
        const entries = [results()['pcMin:none'], results()['pc:none']];
        expect(entries.map(entry => (entry!.result as any).success)).toEqual([3, 1]);
        send('cover:none', done);
    });

    test('runs every condition, one after the other, and COVER before the next condition of PC', () => {
        const { log, render, send, results } = setup();
        const keys: BoardRateKeys = { 'cover:b2b': 'a', 'pc:tsd': 'a', 'pc:none': 'a', 'cover:none': 'a' };
        render(keys);
        wait();
        send('pc:none', rate);
        send('cover:none', done);
        send('pc:tsd', { ...rate, success: 1 });
        // The COVER worker waits through the PC run for the next condition
        expect(log).toEqual([
            'start pc:none', 'end pc:none', 'start cover:none', 'start pc:tsd', 'end pc:tsd', 'reuse cover:b2b',
        ]);
        send('cover:b2b', done);
        expect(log.slice(6)).toEqual(['end cover:b2b']);
        expect(results()['pc:tsd']).toEqual({ key: 'a', result: { status: 'done', success: 1, total: 4 } });
        // One condition more leaves the others as they are
        render({ ...keys, 'pc:b2b': 'a' });
        wait();
        expect(log.slice(7)).toEqual(['start pc:b2b']);
        send('pc:b2b', rate);
    });

    test('keeps the COVER worker for a condition that still waits for the delay, also after TIME and MEM', () => {
        const { log, render, send, alive } = setup();
        render({ 'cover:none': 'a' });
        wait();
        render({ 'cover:none': 'a', 'cover:tsd': 'a', 'cover:b2b': 'a' });
        send('cover:none', { type: 'stopped', runId: 0, reason: 'time' });
        expect(alive.has('cover:none')).toBe(true);
        wait();
        send('cover:tsd', { type: 'stopped', runId: 0, reason: 'memory' });
        send('cover:b2b', done);
        expect(log).toEqual(['start cover:none', 'reuse cover:tsd', 'reuse cover:b2b', 'end cover:b2b']);
        expect(alive.size).toBe(0);
    });

    test('COVER and CONGRUENT take turns, and each keeps its own worker', () => {
        const { log, render, send, results, alive } = setup();
        // The keys can be the same text
        const keys: BoardRateKeys = {
            'cover:none': 'a', 'congruent:none': 'a', 'cover:tsd': 'a', 'congruent:tsd': 'a', 'congruent:b2b': 'a',
        };
        render(keys);
        wait();
        send('cover:none', done);
        send('congruent:none', { ...done, unionSuccess: 2 });
        send('cover:tsd', done);
        expect(log).toEqual([
            'start cover:none', 'start congruent:none', 'reuse cover:tsd', 'end cover:tsd', 'reuse congruent:tsd',
        ]);
        expect(results()['congruent:none']).toEqual({ key: 'a', result: { status: 'done', success: 2, total: 2 } });
        // Another colour is another board for COVER only
        render({ ...keys, 'cover:none': 'b', 'cover:tsd': 'b' });
        expect(alive.has('congruent:tsd')).toBe(true);
        send('congruent:tsd', done);
        expect(log.slice(5)).toEqual(['reuse congruent:b2b']);
        // Both can wait at once, and turning one off leaves the other
        wait();
        send('congruent:b2b', done);
        expect(log.slice(6)).toEqual(['end congruent:b2b', 'start cover:none']);
        render({});
        expect(alive.size).toBe(0);
    });

    test('ends only the waiting worker of the line that was turned off', () => {
        const { render, send, alive } = setup();
        const cover: BoardRateKeys = { 'cover:none': 'a', 'cover:tsd': 'a' };
        const congruent: BoardRateKeys = { 'congruent:none': 'a', 'congruent:tsd': 'a' };
        render({ ...cover, ...congruent, 'pc:tsd': 'a' });
        wait();
        send('cover:none', done);
        send('congruent:none', done);
        expect([...alive].sort()).toEqual(['congruent:none', 'cover:none', 'pc:tsd']);
        render({ ...congruent, 'pc:tsd': 'a' });
        expect([...alive].sort()).toEqual(['congruent:none', 'pc:tsd']);
        render({});
        expect(alive.size).toBe(0);
    });

    test('a COVER worker that failed is not used again', () => {
        const { log, startErrors, render, send, results } = setup();
        startErrors['cover:quad'] = 'no worker';
        render({ 'cover:none': 'a', 'cover:tsd': 'a', 'cover:quad': 'a', 'cover:b2b': 'a' });
        wait();
        send('cover:none', { type: 'error', runId: 0, message: 'x' });
        send('cover:tsd', done);
        expect(results()['cover:quad']!.result).toEqual({ status: 'error' });
        send('cover:b2b', done);
        expect(log).toEqual([
            'start cover:none', 'end cover:none', 'start cover:tsd', 'end cover:tsd',
            'start cover:b2b', 'end cover:b2b',
        ]);
    });

    test('ends the waiting COVER worker once no condition of its key is left', () => {
        const start = () => {
            const board = setup();
            board.render({ 'cover:none': 'a', 'pc:tsd': 'a', 'cover:tsd': 'a' });
            wait();
            board.send('cover:none', done);
            expect(board.log).toEqual(['start cover:none', 'start pc:tsd']);
            expect(board.alive.has('cover:none')).toBe(true);
            return board;
        };
        // The board changed: the worker goes at once, and the next one starts afresh
        const changed = start();
        changed.render({ 'cover:none': 'b', 'pc:tsd': 'a', 'cover:tsd': 'b' });
        expect(changed.log.slice(2)).toEqual(['end cover:none']);
        expect(changed.alive.has('pc:tsd')).toBe(true);
        wait();
        changed.send('pc:tsd', rate);
        expect(changed.log.slice(4)).toEqual(['start cover:none']);
        changed.send('cover:none', done);
        changed.send('cover:tsd', done);
        expect(changed.log.slice(5)).toEqual(['reuse cover:tsd', 'end cover:tsd']);
        // The line was turned off
        const off = start();
        off.render({ 'cover:none': 'a', 'pc:tsd': 'a' });
        expect(off.log.slice(2)).toEqual(['end cover:none']);
        off.send('pc:tsd', rate);
        // Paused, and stopped
        for (const end of [(board: typeof off) => board.render({}), (board: typeof off) => board.stop()]) {
            const board = start();
            end(board);
            expect(board.alive.size).toBe(0);
        }
        // Edited, but no render has told
        const edited = start();
        edited.edit({ 'cover:none': 'b', 'pc:tsd': 'b', 'cover:tsd': 'b' });
        edited.send('pc:tsd', rate);
        expect(edited.alive.size).toBe(0);
        edited.stop();
    });

    test('calculates only the line whose key changed and lets the other go on', () => {
        const { log, render, send, results } = setup();
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        wait();
        render({ 'pc:none': 'a', 'cover:none': 'b' });
        wait();
        expect(log).toEqual(['start pc:none']);
        send('pc:none', rate);
        expect(log).toEqual(['start pc:none', 'end pc:none', 'start cover:none']);
        render({ 'pc:none': 'c', 'cover:none': 'b' });
        wait();
        expect(log).toHaveLength(3);
        send('cover:none', done);
        expect(log.slice(3)).toEqual(['end cover:none', 'start pc:none']);
        send('pc:none', { ...rate, success: 0 });
        expect(results()['pc:none']).toEqual({ key: 'c', result: { status: 'done', success: 0, total: 4 } });
        expect(results()['cover:none']!.key).toBe('b');
    });

    test('drops a run whose key changed, along with its late messages', () => {
        const { log, render, send, results } = setup();
        render({ 'pc:none': 'a' });
        wait();
        render({ 'pc:none': 'b' });
        expect(log).toEqual(['start pc:none', 'end pc:none']);
        send('pc:none', rate, 0);
        expect(results()['pc:none']).toBeUndefined();
        wait();
        send('pc:none', rate, 0);
        expect(results()['pc:none']).toBeUndefined();
        send('pc:none', rate, 1);
        expect(results()['pc:none']!.key).toBe('b');
    });

    test.each<[string, BoardRateKeys]>([
        ['both lines are off, or it is paused', {}], ['there is no key', { 'pc:none': null, 'pcMin:none': null, 'cover:none': null }],
    ])('stops the wait and the worker while %s, and keeps the results', (_, keys) => {
        const { log, render, send, results, alive } = setup();
        render({ 'pc:none': 'a' });
        render(keys);
        wait();
        expect(log).toEqual([]);
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        wait();
        send('pc:none', rate);
        expect(alive.has('cover:none')).toBe(true);
        render(keys);
        expect(alive.size).toBe(0);
        wait();
        // Only the run cut short starts again
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        expect(results()['pc:none']!.key).toBe('a');
        wait();
        expect(log).toEqual(['start pc:none', 'end pc:none', 'start cover:none', 'end cover:none', 'start cover:none']);
        send('cover:none', done);
    });

    test('stop leaves neither a timer nor a worker', () => {
        const { render, stop, alive, results, send } = setup();
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        wait();
        render({ 'pc:none': 'a', 'cover:none': 'b' });
        stop();
        expect(alive.size).toBe(0);
        expect(jest.getTimerCount()).toBe(0);
        send('pc:none', rate);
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
            render({ 'pc:none': key, 'cover:none': key });
            wait();
            send('pc:none', message);
            send('cover:none', message);
            expect(results()).toEqual({ 'pc:none': { key, result }, 'cover:none': { key, result } });
            const { length } = log;
            render({ 'pc:none': key, 'cover:none': key });
            wait();
            expect(log).toHaveLength(length);
        });
    });

    test('goes on to COVER when PC has nothing to run or cannot start', () => {
        const { log, plans, startErrors, render, send, results } = setup();
        plans['pc:none'] = { status: 'need', required: 9 };
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        wait();
        expect(results()['pc:none']).toEqual({ key: 'a', result: { status: 'need', required: 9 } });
        expect(log).toEqual(['start cover:none']);
        send('cover:none', done);
        delete plans['pc:none'];
        startErrors['pc:none'] = 'no worker';
        render({ 'pc:none': 'b', 'cover:none': 'b' });
        wait();
        expect(results()['pc:none']).toEqual({ key: 'b', result: { status: 'error' } });
        expect(log.slice(2)).toEqual(['start cover:none']);
        send('cover:none', done);
    });

    test('leaves out a board edited since the last render', () => {
        const { log, render, edit, send } = setup();
        render({ 'pc:none': 'a', 'cover:none': 'a' });
        edit({ 'pc:none': 'b', 'cover:none': 'a' });
        wait();
        expect(log).toEqual(['start cover:none']);
        render({ 'pc:none': 'b', 'cover:none': 'a' });
        send('cover:none', done);
        wait();
        expect(log).toEqual(['start cover:none', 'end cover:none', 'start pc:none']);
        send('pc:none', rate);
    });
});
