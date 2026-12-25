// One Cover run: the graph of every setup, then every queue against every setup.
// Runs synchronously inside the worker; results leave through `post`.
import { Piece } from '../enums';
import { expandPcFinderPattern, parsePcFinderPattern } from '../pc_finder/pattern';
import { PcFinderStep, pcFinderQueueText } from '../pc_finder/types';
import { CoverBoard } from './board';
import {
    congruentGroupCount, congruentGroupShapes, congruentSetupGraph, CongruentSetup, enumerateCongruentSetups,
} from './congruent';
import { buildCoverGraph, CoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from './engine';
import { CoverMemo } from './memo';
import { buildCoverShapeGraph, CoverPrepareBudget, CoverShapeGraph, CoverShapeIndex } from './shape_graph';
import {
    COVER_ENUMERATION_BUDGET, COVER_GROUP_NAMESPACE, COVER_GROUP_NORMAL, COVER_LISTING_SHARE, COVER_MEMORY,
    COVER_PREPARE_LIMIT, COVER_SETUP_GRAPH_SHARE, COVER_TIMEOUT, CongruentCount, CongruentOutcome, CoverDelta,
    CoverMinimal, CoverRepresentative, CoverRequest, CoverResponse,
} from './types';
import { findMinimalCover } from '../pc_finder/minimal';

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

// Budget of the minimal set search once every queue is judged, as in the PC finder
const MINIMAL_TIME_LIMIT_MS = 5000;

// Pieces each setup needs, as the index of the last copy of each piece; a queue whose copies come too late
// (position counted with an initial hold as zero) cannot build it
const pieceRequirements = (placements: { piece: Piece }[]): { piece: Piece; index: number }[] => {
    const counts = new Map<Piece, number>();
    for (const { piece } of placements) counts.set(piece, (counts.get(piece) || 0) + 1);
    return Array.from(counts, ([piece, count]) => ({ piece, index: count - 1 }));
};

const search = (request: CoverRequest, hooks: CoverSearchHooks): void => {
    if (request.shape !== undefined) {
        searchCongruent(request, hooks);
        return;
    }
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
    const check = (_units: number): void => {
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
    const requirements = graphs.map(({ placements }) => pieceRequirements(placements));
    const positions: number[][] = Array.from({ length: 8 }, () => []);
    const starts = graphs.map(graph => graph.edges[0].reduce((bits, edge) => bits | (1 << edge.piece), 0));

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

// A Congruent run: the shape graph of each group judges the union, and each listed setup's own graph judges
// it too, but only for queues the union builds (a queue no setup builds fails them all). With `unionOnly` no setup is
// listed, and the shape graphs alone give the same union
const searchCongruent = (request: CoverRequest, hooks: CoverSearchHooks): void => {
    const { runId } = request;
    const shape = request.shape!;
    const queues = resolveQueues(request);
    const hold: Piece | 0 = request.useHold ? request.hold : 0;
    const total = queues.length;
    const deadline = hooks.now() + request.timeLimitMs;
    const context: CoverWalkContext = {
        deadline, memo: new CoverMemo(), memoLimit: request.memoLimit, now: hooks.now, calls: 0,
    };
    const conditional = request.condition !== undefined && request.condition.kind !== 'none';
    const groupCount = congruentGroupCount(shape.mirror);

    let processed = 0;
    let unionSuccess = 0;
    let unionFail = 0;
    let plainUnionSuccess = 0;
    let setupSuccess: number[] = [];
    let setupPlainSuccess: number[] = [];
    const groupSuccess: number[] = Array.from({ length: groupCount }, () => 0);
    let pendingFails: string[] = [];
    let pendingRepresentatives: CoverRepresentative[] = [];
    let pendingUnion: CoverRepresentative | undefined;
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
        if (pendingUnion !== undefined) delta.newUnionRepresentative = pendingUnion;
        pendingFails = [];
        pendingRepresentatives = [];
        pendingUnion = undefined;
        return delta;
    };
    const stop = (reason: StopReason): void => {
        hooks.post({ runId, reason, type: 'stopped', ...flush() });
    };
    const tick = (): void => {
        const now = hooks.now();
        if (now - lastPost >= PROGRESS_INTERVAL_MS) {
            lastPost = now;
            hooks.post({ runId, type: 'progress', ...flush() });
        }
    };

    const board = new CoverBoard({
        rotationSystem: request.rotationSystem, use180: request.use180, softdrop: request.softdrop,
    });
    const rules = { condition: request.condition, srsPlus: request.rotationSystem === 'srsPlus' };
    // Devices given the small memo get a smaller preparation too
    const budget = new CoverPrepareBudget(
        Math.min(COVER_PREPARE_LIMIT, request.memoLimit * 3 / 8), deadline, hooks.now,
    );
    const keep = (units: number) => budget.hold(units);
    const shapes = congruentGroupShapes(shape);
    let graphs: CoverShapeGraph[];
    let groupWalkers: CoverWalker[];
    let outcome: CongruentOutcome;
    let count: CongruentCount = { kind: 'exact', count: 0 };
    let setups: CongruentSetup[] = [];
    const setupGraphs: CoverGraph[] = [];
    const setupWalkers: CoverWalker[] = [];
    try {
        graphs = shapes.map(({ cells }) => buildCoverShapeGraph(
            request.baseRows, new CoverShapeIndex(cells, request.baseRows), board, budget,
        ));
        // Shape graphs get namespaces past every setup's
        groupWalkers = graphs.map((graph, index) => new CoverWalker(
            graph, COVER_GROUP_NAMESPACE + index, request.useHold, context, rules, keep,
        ));
        if (graphs[0].untileable) {
            outcome = 'untileable';
        } else if (!graphs.some(graph => graph.buildable)) {
            outcome = 'unbuildable';
        } else {
            outcome = conditional && !groupWalkers.some(walker => walker.conditionReachable)
                ? 'conditionUnreachable' : 'ok';
            if (request.unionOnly) {
                count = { kind: 'partial', found: 0 };
            } else {
                const listed = enumerateCongruentSetups(
                    graphs.map((graph, index) => ({ graph, groups: shapes[index].groups })), shape.mirror,
                    {
                        enumerationBudget: COVER_ENUMERATION_BUDGET,
                        tick: steps => budget.tick(steps),
                        keep: (units) => {
                            if (!budget.within(COVER_LISTING_SHARE)) return false;
                            budget.hold(units);
                            return true;
                        },
                    },
                );
                count = listed.count;
                setups = listed.setups;
            }
            // Each listed setup gets its own graph while they fit; the rest are left out of the list
            for (const setup of setups) {
                if (!budget.within(COVER_SETUP_GRAPH_SHARE)) break;
                const graph = congruentSetupGraph(graphs[setup.source.graph], setup.source.placements, keep);
                setupWalkers.push(new CoverWalker(graph, setupGraphs.length, request.useHold, context, rules, keep));
                setupGraphs.push(graph);
            }
            if (setupGraphs.length < setups.length) {
                setups = setups.slice(0, setupGraphs.length);
                count = { kind: 'partial', found: setups.length };
            }
        }
        budget.tick(256);
    } catch (error) {
        const reason = stopReasonOf(error);
        if (reason === undefined) throw error;
        stop(reason);
        return;
    }
    setupSuccess = setups.map(() => 0);
    setupPlainSuccess = setups.map(() => 0);
    hooks.post({
        runId,
        type: 'prepared',
        states: setupGraphs.map(graph => graph.states),
        buildable: setupGraphs.map(graph => graph.buildable),
        conditionReachable: setupWalkers.map(walker => walker.conditionReachable),
        congruent: {
            outcome,
            count,
            setups: setups.map(({ placements, groups, mirrorOf, mirror }) => ({
                placements, groups, mirrorOf, mirror,
            })),
            shapeStates: graphs.map(graph => graph.stateCount),
        },
    });

    if (outcome === 'untileable' || outcome === 'unbuildable') {
        // Every queue fails; none needs a walk
        for (const draws of queues) {
            processed += 1;
            unionFail += 1;
            pendingFails.push(pcFinderQueueText(draws));
            tick();
        }
        hooks.post({ runId, type: 'done', ...flush() });
        return;
    }

    const pieceCount = shape.cells.length / 4;
    const end = pieceCount + (request.useHold ? 1 : 0);
    const suffixes = new CoverSuffixes(SUFFIX_LIMIT);
    const requirements = setups.map(({ placements }) => pieceRequirements(placements));
    const positions: number[][] = Array.from({ length: 8 }, () => []);
    const hasRepresentative: boolean[] = setups.map(() => false);
    let unionShown = false;
    const minimalElements = new Map<string, number[]>();
    // Only the shape graphs judge the condition when some group can meet it
    const groupConditional = conditional && outcome === 'ok';

    for (const draws of queues) {
        const groupPlain: boolean[] = [];
        const groupBuilt: boolean[] = [];
        const success: boolean[] = [];
        const plainSuccess: boolean[] = [];
        const found: CoverRepresentative[] = [];
        let union: CoverRepresentative | undefined;
        const length = Math.min(draws.length, end - (hold === 0 ? 0 : 1));
        try {
            const queue = length === draws.length ? draws : draws.slice(0, length);
            const suffixIds = suffixes.intern(queue);
            groupWalkers.forEach((walker, g) => {
                const plain = walker.canBuild(hold, queue, suffixIds, true);
                groupPlain.push(plain);
                groupBuilt.push(plain
                    && (!conditional || (groupConditional && walker.canBuild(hold, queue, suffixIds))));
            });
            const anyBuilt = groupBuilt.some(built => built);
            if (setups.length > 0 && groupPlain.some(plain => plain)) {
                for (const list of positions) list.length = 0;
                if (hold !== 0) positions[hold].push(0);
                for (let i = 0; i < queue.length; i += 1) positions[queue[i]].push(i + (hold === 0 ? 0 : 1));
                setups.forEach((setup, s) => {
                    if (!groupPlain[setup.source.graph] || !requirements[s].every(({ piece, index }) => (
                        index < positions[piece].length && positions[piece][index] < end
                    ))) {
                        plainSuccess.push(false);
                        success.push(false);
                        return;
                    }
                    const plain = setupWalkers[s].canBuild(hold, queue, suffixIds, true);
                    const built = plain && (!conditional
                        || (groupBuilt[setup.source.graph] && setupWalkers[s].canBuild(hold, queue, suffixIds)));
                    plainSuccess.push(plain);
                    success.push(built);
                    if (built && !hasRepresentative[s]) {
                        const steps: PcFinderStep[] = setupWalkers[s].witness(hold, queue, suffixIds);
                        found.push({ hold, steps, setup: s, queue: pcFinderQueueText(draws) });
                    }
                });
            }
            if (setups.length === 0 && anyBuilt && !unionShown && !request.unionOnly) {
                const g = groupBuilt.indexOf(true);
                const steps = groupWalkers[g].witness(hold, queue, suffixIds);
                union = { hold, steps, setup: -1, queue: pcFinderQueueText(draws) };
            }
        } catch (error) {
            const reason = stopReasonOf(error);
            if (reason === undefined) throw error;
            stop(reason);
            return;
        }
        processed += 1;
        if (groupPlain.some(plain => plain)) plainUnionSuccess += 1;
        const groupHit: boolean[] = Array.from({ length: groupCount }, () => false);
        groupBuilt.forEach((built, g) => {
            if (!built) return;
            for (let group = 0; group < groupCount; group += 1) {
                if ((shapes[g].groups >> group) & 1) groupHit[group] = true;
            }
        });
        groupHit.forEach((hit, group) => {
            if (hit) groupSuccess[group] += 1;
        });
        if (groupBuilt.some(built => built)) {
            unionSuccess += 1;
        } else {
            unionFail += 1;
            pendingFails.push(pcFinderQueueText(draws));
        }
        const builtSetups: number[] = [];
        success.forEach((built, s) => {
            if (!built) return;
            setupSuccess[s] += 1;
            builtSetups.push(s);
        });
        plainSuccess.forEach((built, s) => {
            if (built) setupPlainSuccess[s] += 1;
        });
        if (builtSetups.length > 0) {
            const key = builtSetups.join(',');
            if (!minimalElements.has(key)) minimalElements.set(key, builtSetups);
        }
        for (const representative of found) {
            hasRepresentative[representative.setup] = true;
            pendingRepresentatives.push(representative);
        }
        if (union !== undefined) {
            unionShown = true;
            pendingUnion = union;
        }
        if (processed < total && hooks.now() > deadline) {
            stop('time');
            return;
        }
        tick();
    }

    let minimal: CoverMinimal | undefined;
    const reached = setupSuccess.filter(value => value > 0).length;
    if (request.queues.kind === 'pattern' && count.kind === 'exact' && reached >= 2) {
        const result = findMinimalCover(Array.from(minimalElements.values()), setups.length, {
            now: hooks.now,
            deadline: hooks.now() + MINIMAL_TIME_LIMIT_MS,
        });
        minimal = { setups: result.chosen, optimal: result.optimal };
    }
    hooks.post({ runId, minimal, type: 'done', ...flush() });
};
