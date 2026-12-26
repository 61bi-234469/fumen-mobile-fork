// One search run: the success rate over every queue first, then the enumeration of solutions.
// Runs synchronously inside the worker; results leave through `post`.
import { Piece } from '../enums';
import {
    PC_FINDER_MEMORY, PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PC_FINDER_TIMEOUT, PcFinderEngine, PcFinderFound,
} from './engine';
import { findPcFinderMinimal, PcFinderMinimal } from './minimal';
import { expandPcFinderPattern, parsePcFinderPattern } from './pattern';
import {
    listByTilings, PC_FINDER_LISTING_QUEUES_PER_SET, PcFinderTilingSolution, usesTilings,
} from './tilings';
import {
    PcFinderDelta, PcFinderEnumeration, PcFinderQueues, PcFinderRequest, PcFinderResponse, PcFinderSolution,
    PcFinderStep, pcFinderPieceLetter, pcFinderQueueText,
} from './types';

export interface PcFinderSearchHooks {
    now: () => number;
    post: (response: PcFinderResponse) => void;
}

const PROGRESS_INTERVAL_MS = 200;
// Budget of the minimal set search once the enumeration is complete
export const PC_FINDER_MINIMAL_TIME_LIMIT_MS = 5000;

type StopReason = 'time' | 'memory';

export const stopReasonOf = (error: unknown): StopReason | undefined => {
    if (error === PC_FINDER_TIMEOUT) {
        return 'time';
    }
    if (error === PC_FINDER_MEMORY) {
        return 'memory';
    }
    return undefined;
};

const usedPieces = (steps: PcFinderStep[]): string => (
    steps.map(step => pcFinderPieceLetter(step.piece)).sort().join('')
);

export const resolvePcFinderQueues = (queues: PcFinderQueues): Piece[][] => {
    if (queues.kind === 'fixed') {
        return [queues.draws];
    }
    const elements = parsePcFinderPattern(queues.pattern);
    if (!Array.isArray(elements)) {
        throw new Error(`invalid pattern at ${elements.error}`);
    }
    return expandPcFinderPattern(elements, queues.length);
};

export const runPcFinderSearch = (request: PcFinderRequest, hooks: PcFinderSearchHooks): void => {
    const { runId } = request;
    try {
        search(request, hooks);
    } catch (error) {
        hooks.post({ runId, type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
};

const search = (request: PcFinderRequest, hooks: PcFinderSearchHooks): void => {
    const { runId, rows, hold } = request;
    const h = rows.length;
    const queues = resolvePcFinderQueues(request.queues);
    const engine = new PcFinderEngine(
        {
            rotationSystem: request.rotationSystem,
            use180: request.use180,
            softdrop: request.softdrop,
            hold: request.useHold,
            condition: request.condition,
        },
        { memoLimit: request.memoLimit, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT },
    );
    engine.now = hooks.now;

    const total = queues.length;
    const conditional = request.condition.kind !== 'none';
    let success = 0;
    let fail = 0;
    let pcSuccess = 0;
    let pcFail = 0;
    const solutions = new Map<string, PcFinderSolution>();
    const sent = new Set<string>();
    let pendingFails: string[] = [];
    let pendingSolutions: PcFinderSolution[] = [];
    let pendingEarly: string[] = [];
    let lastPost = hooks.now();

    const flush = (): PcFinderDelta => {
        const delta: PcFinderDelta = {
            total, success, fail, pcSuccess, pcFail,
            newFailQueues: pendingFails,
            newSolutions: pendingSolutions,
            newEarlyPcIds: pendingEarly,
        };
        for (const solution of pendingSolutions) {
            sent.add(solution.id);
        }
        pendingFails = [];
        pendingSolutions = [];
        pendingEarly = [];
        return delta;
    };

    const progress = (phase: 'rate' | 'enumerate'): void => {
        const now = hooks.now();
        if (now - lastPost < PROGRESS_INTERVAL_MS) {
            return;
        }
        lastPost = now;
        hooks.post({ runId, phase, type: 'progress', ...flush() });
    };

    const isFull = (): boolean => solutions.size >= request.solutionLimit;

    // Records a completed sequence. The first sequence found for a solution stays its representative
    const record = (draws: Piece[], id: string, earlyPc: boolean, steps: () => PcFinderStep[]): 'known' | 'added' => {
        const known = solutions.get(id);
        if (known !== undefined) {
            if (earlyPc && !known.hasEarlyPc) {
                known.hasEarlyPc = true;
                // A solution still waiting to be sent carries the mark itself
                if (sent.has(id)) {
                    pendingEarly.push(id);
                }
            }
            return 'known';
        }
        const stepList = steps();
        const solution: PcFinderSolution = {
            id,
            hold: request.useHold ? hold : 0,
            pieces: usedPieces(stepList),
            queue: pcFinderQueueText(draws),
            steps: stepList,
            hasEarlyPc: earlyPc,
        };
        solutions.set(id, solution);
        pendingSolutions.push(solution);
        return 'added';
    };

    // Phase 1: one verdict per queue, and one representative sequence per successful queue
    engine.deadline = hooks.now() + request.timeLimitMs;
    const successQueues: Piece[][] = [];
    let listStop: StopReason | undefined;
    for (const draws of queues) {
        let cleared: boolean;
        try {
            // With a condition, the plain verdict comes first: it is cheaper and drops the queues that
            // cannot clear at all, and it is shown next to the conditional rate
            const plain = engine.canClear(rows, h, hold, draws, true);
            if (plain) {
                pcSuccess += 1;
            } else {
                pcFail += 1;
            }
            cleared = plain && (!conditional || engine.canClear(rows, h, hold, draws));
        } catch (error) {
            const reason = stopReasonOf(error);
            if (reason === undefined) {
                throw error;
            }
            hooks.post({ runId, reason, type: 'stopped', ...flush() });
            return;
        }
        if (cleared) {
            // The verdict is final from here, whatever happens while extracting the sequence
            success += 1;
            successQueues.push(draws);
            if (listStop === undefined && !isFull()) {
                try {
                    const found: PcFinderFound = engine.witness(rows, h, hold, draws);
                    record(draws, found.id, found.earlyPc, found.steps);
                } catch (error) {
                    const reason = stopReasonOf(error);
                    if (reason === undefined) {
                        throw error;
                    }
                    listStop = reason;
                }
            }
        } else {
            fail += 1;
            pendingFails.push(pcFinderQueueText(draws));
        }
        progress('rate');
    }

    hooks.post({ runId, type: 'rateDone', ...flush() });
    lastPost = hooks.now();

    const finish = (
        enumeration: PcFinderEnumeration, queueCounts?: { [solutionId: string]: number }, minimal?: PcFinderMinimal,
    ): void => {
        hooks.post({ runId, enumeration, queueCounts, minimal, type: 'done', ...flush() });
    };

    if (listStop !== undefined) {
        finish(listStop);
        return;
    }
    if (success === 0) {
        finish('complete', {});
        return;
    }
    if (isFull()) {
        finish('limit');
        return;
    }

    // Phase 2: every solution of every successful queue, until the list is full or time runs out
    const enumerationStart = hooks.now();
    engine.deadline = enumerationStart + request.enumerateTimeLimitMs;
    let queueCounts: { [solutionId: string]: number } = {};
    // The successful queues each solution clears, by their index in successQueues
    const coverage = request.findMinimal && request.queues.kind === 'pattern'
        ? new Map<string, number[]>() : undefined;

    // The whole list from the tilings of a small board: a queue is walked only for the solutions it is the first to
    // reach, which gives them the order and the sequences the walk of every queue does. False when that walk has to
    // make the list after all
    const listFromTilings = (): boolean => {
        if (!usesTilings(rows, hold, successQueues, request.useHold, PC_FINDER_LISTING_QUEUES_PER_SET)) {
            return false;
        }
        // Leaves the other half to the walk of every queue
        engine.deadline = enumerationStart + request.enumerateTimeLimitMs / 2;
        const listed = listByTilings(engine, rows, hold, successQueues, {
            maxSolutions: request.solutionLimit, withQueues: coverage !== undefined,
        });
        engine.deadline = enumerationStart + request.enumerateTimeLimitMs;
        if (listed === null) {
            return false;
        }
        const byFirstQueue = new Map<number, Map<string, PcFinderTilingSolution>>();
        for (const solution of listed) {
            const { firstQueue } = solution;
            const others = byFirstQueue.get(firstQueue);
            if (others === undefined) {
                byFirstQueue.set(firstQueue, new Map([[solution.id, solution]]));
            } else {
                others.set(solution.id, solution);
            }
        }
        for (const [queueIndex, wanted] of Array.from(byFirstQueue)) {
            const draws = successQueues[queueIndex];
            const only = new Set<number>();
            wanted.forEach(({ placements }) => placements.forEach(id => only.add(id)));
            engine.enumerate(rows, h, hold, draws, (id, _, steps) => {
                const solution = wanted.get(id);
                if (solution === undefined) {
                    return false;
                }
                wanted.delete(id);
                queueCounts[id] = solution.queueCount;
                if (coverage) {
                    coverage.set(id, solution.queues);
                }
                if (record(draws, id, solution.hasEarlyPc, steps) === 'added') {
                    progress('enumerate');
                }
                return wanted.size === 0;
            }, only);
            if (wanted.size !== 0) {
                // The tilings and the engine never disagree; if they did, the engine would be the one to follow
                queueCounts = {};
                if (coverage) {
                    coverage.clear();
                }
                return false;
            }
            progress('enumerate');
        }
        return true;
    };

    try {
        const listed = listFromTilings();
        for (let queueIndex = 0; !listed && queueIndex < successQueues.length; queueIndex += 1) {
            const draws = successQueues[queueIndex];
            const inThisQueue = new Set<string>();
            const completed = engine.enumerate(rows, h, hold, draws, (id, earlyPc, steps) => {
                if (!solutions.has(id) && isFull()) {
                    return true;
                }
                if (record(draws, id, earlyPc, steps) === 'added') {
                    progress('enumerate');
                }
                // A solution counts once per queue however many orders reach it
                if (!inThisQueue.has(id)) {
                    inThisQueue.add(id);
                    queueCounts[id] = (queueCounts[id] || 0) + 1;
                    if (!coverage) return false;
                    const covered = coverage.get(id);
                    if (covered === undefined) {
                        coverage.set(id, [queueIndex]);
                    } else {
                        covered.push(queueIndex);
                    }
                }
                return false;
            });
            if (!completed) {
                finish('limit');
                return;
            }
            progress('enumerate');
        }
    } catch (error) {
        const reason = stopReasonOf(error);
        if (reason === undefined) {
            throw error;
        }
        finish(reason);
        return;
    }
    if (!coverage || coverage.size < 2) {
        finish('complete', queueCounts);
        return;
    }
    const entries: { id: string; queues: number[] }[] = [];
    coverage.forEach((queueIndices, id) => entries.push({ id, queues: queueIndices }));
    const minimal = findPcFinderMinimal(entries, {
        now: hooks.now,
        deadline: hooks.now() + PC_FINDER_MINIMAL_TIME_LIMIT_MS,
    });
    finish('complete', queueCounts, minimal);
};
