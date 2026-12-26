import { CoverRequest, CoverResponse } from '../cover_finder/types';
import { PcFinderRateRequest, PcFinderRateResponse } from '../pc_finder/types';
import { BoardRateCondition } from './conditions';
import { BoardCoverRateKind } from './cover_source';
import { BoardRatePlan } from './plan';
import {
    BOARD_RATE_TASKS, BoardRateEntry, BoardRateKeys, BoardRateLine, BoardRatePart, BoardRateResult, BoardRateState,
    BoardRateTask, initialBoardRateState, PcRatePart,
} from './types';

export const BOARD_RATE_DELAY_MS = 300;

// The worker wrappers of the PC and Cover finders. `start` returns why it could not start; with `reuse` the worker
// left from the run before, which has ended, goes on with this one
export interface BoardRateWorker<TRequest, TResponse> {
    start: (request: TRequest, onMessage: (response: TResponse) => void, reuse?: boolean) => string | null;
    terminate: () => void;
}

export interface BoardRateSchedulerDeps {
    // Calls back once after `ms`; returns how to cancel it
    delay: (callback: () => void, ms: number) => () => void;
    // The keys of the board as it is now
    keys: () => BoardRateKeys;
    planPc: (part: PcRatePart, condition: BoardRateCondition, runId: number) => BoardRatePlan<PcFinderRateRequest>;
    planCover: (
        kind: BoardCoverRateKind, condition: BoardRateCondition, runId: number,
    ) => BoardRatePlan<CoverRequest>;
    pcWorker: () => BoardRateWorker<PcFinderRateRequest, PcFinderRateResponse>;
    // One for each kind, as both can be waiting for their next condition
    coverWorker: (kind: BoardCoverRateKind) => BoardRateWorker<CoverRequest, CoverResponse>;
    apply: (line: BoardRateLine, entry: BoardRateEntry) => void;
}

export interface BoardRateScheduler {
    // Called on every render with the keys it shows and the results so far. Lines without a key are stopped
    sync: (keys: BoardRateKeys, results: BoardRateState) => void;
    stop: () => void;
}

interface Job extends BoardRateTask {
    key: string;
}

// undefined while the calculation goes on
const pcResultOf = (response: PcFinderRateResponse): BoardRateResult | undefined => {
    switch (response.type) {
    case 'rate': return { status: 'done', success: response.success, total: response.total };
    case 'stopped': return { status: response.reason };
    default: return { status: 'error' };
    }
};

const coverResultOf = (response: CoverResponse): BoardRateResult | undefined => {
    switch (response.type) {
    case 'done': return { status: 'done', success: response.unionSuccess, total: response.total };
    case 'stopped': return { status: response.reason };
    case 'error': return { status: 'error' };
    default: return undefined;
    }
};

const COVER_KINDS: BoardCoverRateKind[] = ['cover', 'congruent'];
const coverKindOf = (part: BoardRatePart): BoardCoverRateKind | null => (
    COVER_KINDS.find(kind => kind === part) ?? null
);

const isSameJob = (a: Job, b: Job): boolean => a.line === b.line && a.key === b.key;

// Waits until editing pauses, then calculates the lines whose key changed, one at a time
export const createBoardRateScheduler = (deps: BoardRateSchedulerDeps): BoardRateScheduler => {
    let waiting: Job[] = [];
    let cancelDelay: (() => void) | null = null;
    // Past the delay, waiting for the one before
    let ready: Job[] = [];
    let running: { job: Job; runId: number; terminate: () => void } | null = null;
    let lastRunId = 0;
    // A COVER worker stays after a run while another condition of the same key is to come: it has the shape graphs
    const idleCoverKeys: { [kind in BoardCoverRateKind]: string | null } = { cover: null, congruent: null };

    const hasCoverOf = (kind: BoardCoverRateKind, key: string): boolean => (
        ready.concat(waiting).some(job => job.part === kind && job.key === key)
    );

    const stopIdleCover = (kind: BoardCoverRateKind): void => {
        if (idleCoverKeys[kind] !== null) {
            idleCoverKeys[kind] = null;
            deps.coverWorker(kind).terminate();
        }
    };

    const stopRunning = (): void => {
        if (running !== null) {
            running.terminate();
            running = null;
        }
    };

    const run = <TRequest, TResponse>(
        job: Job,
        plan: (runId: number) => BoardRatePlan<TRequest>,
        getWorker: () => BoardRateWorker<TRequest, TResponse>,
        resultOf: (response: TResponse) => BoardRateResult | undefined,
    ): void => {
        const { line, key, part } = job;
        const coverKind = coverKindOf(part);
        lastRunId += 1;
        const runId = lastRunId;
        const planned = plan(runId);
        if ('result' in planned) {
            deps.apply(line, { key, result: planned.result });
            return;
        }
        const worker = getWorker();
        const finish = (result: BoardRateResult): void => {
            // A message of a run stopped since then
            if (running === null || running.runId !== runId) {
                return;
            }
            if (coverKind !== null && result.status !== 'error' && hasCoverOf(coverKind, key)) {
                running = null;
                idleCoverKeys[coverKind] = key;
            } else {
                stopRunning();
            }
            deps.apply(line, { key, result });
            runNext();
        };
        const reuse = coverKind !== null && idleCoverKeys[coverKind] === key;
        if (coverKind !== null) {
            if (reuse) {
                idleCoverKeys[coverKind] = null;
            } else {
                stopIdleCover(coverKind);
            }
        }
        running = { job, runId, terminate: () => worker.terminate() };
        const startError = worker.start(planned.request, (response) => {
            const result = resultOf(response);
            if (result !== undefined) {
                finish(result);
            }
        }, reuse);
        if (startError !== null) {
            finish({ status: 'error' });
        }
    };

    const runNext = (): void => {
        while (running === null && 0 < ready.length) {
            const job = ready[0];
            ready = ready.slice(1);
            // Pages are edited in place, so the board can be another one before the next render tells
            if (deps.keys()[job.line] === job.key) {
                const { part, condition } = job;
                if (part === 'cover' || part === 'congruent') {
                    run(
                        job, runId => deps.planCover(part, condition, runId), () => deps.coverWorker(part),
                        coverResultOf,
                    );
                } else {
                    run(job, runId => deps.planPc(part, condition, runId), deps.pcWorker, pcResultOf);
                }
            }
        }
        for (const kind of COVER_KINDS) {
            const idleKey = idleCoverKeys[kind];
            if (idleKey !== null && !hasCoverOf(kind, idleKey)) {
                stopIdleCover(kind);
            }
        }
    };

    const setWaiting = (jobs: Job[]): void => {
        if (jobs.length === waiting.length && jobs.every((job, index) => isSameJob(job, waiting[index]))) {
            return;
        }
        if (cancelDelay !== null) {
            cancelDelay();
            cancelDelay = null;
        }
        waiting = jobs;
        if (jobs.length === 0) {
            return;
        }
        cancelDelay = deps.delay(() => {
            cancelDelay = null;
            const due = ready.concat(waiting);
            waiting = [];
            ready = BOARD_RATE_TASKS.flatMap(({ line }) => due.filter(job => job.line === line));
            runNext();
        }, BOARD_RATE_DELAY_MS);
    };

    const sync = (keys: BoardRateKeys, results: BoardRateState): void => {
        const wanted: Job[] = [];
        for (const task of BOARD_RATE_TASKS) {
            const key = keys[task.line];
            const known = results[task.line];
            if (typeof key === 'string' && (known === undefined || known.key !== key)) {
                wanted.push({ ...task, key });
            }
        }
        const isWanted = (job: Job): boolean => wanted.some(other => isSameJob(job, other));
        ready = ready.filter(isWanted);
        if (running !== null && !isWanted(running.job)) {
            stopRunning();
        }
        const current = running !== null ? running.job : null;
        setWaiting(wanted.filter(job => (
            !(current !== null && isSameJob(job, current)) && !ready.some(other => isSameJob(job, other))
        )));
        runNext();
    };

    return { sync, stop: () => sync({}, initialBoardRateState) };
};
