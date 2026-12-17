// One Cover run: the graph of every setup, then every queue against every setup.
// Runs synchronously inside the worker; results leave through `post`.
import { Piece } from '../enums';
import { expandPcFinderPattern, parsePcFinderPattern } from '../pc_finder/pattern';
import { PcFinderStep, pcFinderQueueText } from '../pc_finder/types';
import { CoverBoard } from './board';
import { buildCoverGraph, CoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from './engine';
import { CoverMemo } from './memo';
import {
    COVER_GROUP_NORMAL, COVER_MEMORY, COVER_TIMEOUT, CoverDelta, CoverRepresentative, CoverRequest, CoverResponse,
} from './types';

export interface CoverSearchHooks {
    now: () => number;
    post: (response: CoverResponse) => void;
}

const PROGRESS_INTERVAL_MS = 200;
// Suffix ids go in a full 32-bit word of the memo key; this bounds the trie's memory instead
const SUFFIX_LIMIT = 1 << 22;

type StopReason = 'time' | 'memory';

const stopReasonOf = (error: unknown): StopReason | undefined => {
    if (error === COVER_TIMEOUT) return 'time';
    if (error === COVER_MEMORY) return 'memory';
    return undefined;
};

const resolveQueues = (request: CoverRequest): Piece[][] => {
    if (request.queues.kind === 'fixed') {
        return [request.queues.draws];
    }
    const elements = parsePcFinderPattern(request.queues.pattern);
    if (!Array.isArray(elements)) {
        throw new Error(`invalid pattern at ${elements.error}`);
    }
    return expandPcFinderPattern(elements, request.queues.length);
};

export const runCoverSearch = (request: CoverRequest, hooks: CoverSearchHooks): void => {
    try {
        search(request, hooks);
    } catch (error) {
        hooks.post({
            runId: request.runId, type: 'error', message: error instanceof Error ? error.message : String(error),
        });
    }
};

const search = (request: CoverRequest, hooks: CoverSearchHooks): void => {
    const { runId } = request;
    const queues = resolveQueues(request);
    const hold: Piece | 0 = request.useHold ? request.hold : 0;
    const setupCount = request.setups.length;
    const total = queues.length;
    const context: CoverWalkContext = {
        memo: new CoverMemo(),
        memoLimit: request.memoLimit,
        deadline: hooks.now() + request.timeLimitMs,
        now: hooks.now,
        calls: 0,
    };

    let processed = 0;
    let unionSuccess = 0;
    let unionFail = 0;
    let plainUnionSuccess = 0;
    const setupSuccess: number[] = request.setups.map(() => 0);
    const setupPlainSuccess: number[] = request.setups.map(() => 0);
    const conditional = request.condition !== undefined && request.condition.kind !== 'none';
    const groupCount = request.groups.reduce((max, groups) => Math.max(max, 32 - Math.clz32(groups)), 1);
    const groupSuccess: number[] = Array.from({ length: groupCount }, () => 0);
    const hasRepresentative: boolean[] = request.setups.map(() => false);
    let pendingFails: string[] = [];
    let pendingRepresentatives: CoverRepresentative[] = [];
    let lastPost = hooks.now();

    const flush = (): CoverDelta => {
        const delta: CoverDelta = {
            total, processed, unionSuccess, unionFail, plainUnionSuccess,
            setupSuccess: setupSuccess.slice(),
            setupPlainSuccess: setupPlainSuccess.slice(),
            groupSuccess: groupSuccess.slice(),
            newFailQueues: pendingFails,
            newRepresentatives: pendingRepresentatives,
        };
        pendingFails = [];
        pendingRepresentatives = [];
        return delta;
    };

    const stop = (reason: StopReason): void => {
        hooks.post({ runId, reason, type: 'stopped', ...flush() });
    };

    const board = new CoverBoard({
        rotationSystem: request.rotationSystem, use180: request.use180, softdrop: request.softdrop,
    });
    const graphs: CoverGraph[] = [];
    let builds = 0;
    const check = (): void => {
        builds += 1;
        if ((builds & 63) === 0 && hooks.now() > context.deadline) throw COVER_TIMEOUT;
    };
    try {
        for (const setup of request.setups) {
            graphs.push(buildCoverGraph(request.baseRows, setup.placements, board, check));
        }
    } catch (error) {
        const reason = stopReasonOf(error);
        if (reason === undefined) throw error;
        stop(reason);
        return;
    }
    const rules = { condition: request.condition, srsPlus: request.rotationSystem === 'srsPlus' };
    const walkers = graphs.map((graph, index) => new CoverWalker(graph, index, request.useHold, context, rules));
    hooks.post({
        runId,
        type: 'prepared',
        states: graphs.map(graph => graph.states),
        buildable: graphs.map(graph => graph.buildable),
        conditionReachable: walkers.map(walker => walker.conditionReachable),
    });
    const suffixes = new CoverSuffixes(SUFFIX_LIMIT);
    // A setup of n placements can see only the first n pieces, plus one with hold. Count an
    // initial hold as position zero. Record where the last required copy of each piece must occur.
    const requirements = graphs.map(({ placements }) => {
        const counts = new Map<Piece, number>();
        for (const { piece } of placements) counts.set(piece, (counts.get(piece) || 0) + 1);
        return Array.from(counts, ([piece, count]) => ({ piece, index: count - 1 }));
    });
    const positions: number[][] = Array.from({ length: 8 }, () => []);
    const starts = graphs.map(graph => (graph.edges.get(0) || []).reduce(
        (bits, edge) => bits | (1 << graph.placements[edge.j].piece), 0,
    ));

    for (const draws of queues) {
        // A queue counts only once every setup has its verdict; one cut short is in no count
        const success: boolean[] = [];
        const plainSuccess: boolean[] = [];
        const found: CoverRepresentative[] = [];
        try {
            for (const list of positions) list.length = 0;
            if (hold !== 0) positions[hold].push(0);
            for (let i = 0; i < draws.length; i += 1) positions[draws[i]].push(i + (hold === 0 ? 0 : 1));
            let first = draws.length > 0 ? 1 << draws[0] : 0;
            if (hold !== 0) first |= 1 << hold;
            else if (request.useHold && draws.length > 1) first |= 1 << draws[1];
            // Shorter setups cannot see the tail of a longer setup's queue. Share one prefix per length,
            // keeping the full draws for the representative's queue label.
            const prefixes: { queue: Piece[]; suffixIds: number[] }[] = [];
            for (let s = 0; s < setupCount; s += 1) {
                const end = graphs[s].placements.length + (request.useHold ? 1 : 0);
                if (!graphs[s].buildable || (graphs[s].full !== 0 && (starts[s] & first) === 0)
                    || !requirements[s].every(({ piece, index }) => (
                        index < positions[piece].length && positions[piece][index] < end
                    ))) {
                    plainSuccess.push(false);
                    success.push(false);
                    continue;
                }
                const length = Math.min(draws.length, end - (hold === 0 ? 0 : 1));
                if (prefixes[length] === undefined) {
                    const queue = length === draws.length ? draws : draws.slice(0, length);
                    prefixes[length] = { queue, suffixIds: suffixes.intern(queue) };
                }
                const { queue, suffixIds } = prefixes[length];
                // The plain walk first: a queue that cannot build the setup at all cannot meet the condition,
                // and a met condition continues in the plain walk's memo entries
                const plain = walkers[s].canBuild(hold, queue, suffixIds, true);
                const built = plain && (!conditional || walkers[s].canBuild(hold, queue, suffixIds));
                plainSuccess.push(plain);
                success.push(built);
                if (built && !hasRepresentative[s]) {
                    const steps: PcFinderStep[] = walkers[s].witness(hold, queue, suffixIds);
                    found.push({ hold, steps, setup: s, queue: pcFinderQueueText(draws) });
                }
            }
        } catch (error) {
            const reason = stopReasonOf(error);
            if (reason === undefined) throw error;
            stop(reason);
            return;
        }
        processed += 1;
        let any = false;
        const groupBuilt: boolean[] = Array.from({ length: groupCount }, () => false);
        success.forEach((built, s) => {
            if (built) {
                setupSuccess[s] += 1;
                const groups = request.groups[s] !== undefined ? request.groups[s] : COVER_GROUP_NORMAL;
                for (let group = 0; group < groupCount; group += 1) {
                    if ((groups >> group) & 1) groupBuilt[group] = true;
                }
                any = true;
            }
        });
        groupBuilt.forEach((built, group) => {
            if (built) groupSuccess[group] += 1;
        });
        plainSuccess.forEach((built, s) => {
            if (built) setupPlainSuccess[s] += 1;
        });
        if (plainSuccess.some(built => built)) plainUnionSuccess += 1;
        if (any) {
            unionSuccess += 1;
        } else {
            unionFail += 1;
            pendingFails.push(pcFinderQueueText(draws));
        }
        for (const representative of found) {
            hasRepresentative[representative.setup] = true;
            pendingRepresentatives.push(representative);
        }
        const now = hooks.now();
        // A queue rejected entirely by the piece checks never reaches the walker's clock check.
        if (processed < total && now > context.deadline) {
            stop('time');
            return;
        }
        if (now - lastPost >= PROGRESS_INTERVAL_MS) {
            lastPost = now;
            hooks.post({ runId, type: 'progress', ...flush() });
        }
    }
    hooks.post({ runId, type: 'done', ...flush() });
};
