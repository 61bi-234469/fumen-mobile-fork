// One Cover run: the graph of every setup, then every queue against every setup.
// Runs synchronously inside the worker; results leave through `post`.
import { Piece } from '../enums';
import { expandPcFinderPattern, parsePcFinderPattern } from '../pc_finder/pattern';
import { PcFinderStep, pcFinderQueueText } from '../pc_finder/types';
import { CoverBoard } from './board';
import {
    congruentSetupGraph, CongruentSetup, enumerateCongruentSetups, linkCongruentMirrors,
} from './congruent';
import { buildCoverGraph, CoverGraph, CoverSuffixes, CoverWalkContext, CoverWalker } from './engine';
import { CoverMemo } from './memo';
import { buildCoverShapeGraph, CoverPrepareBudget, CoverShapeGraph, CoverShapeIndex } from './shape_graph';
import {
    COVER_ENUMERATION_BUDGET, COVER_GROUP_NORMAL, COVER_LISTING_SHARE, COVER_MEMORY, COVER_PREPARE_LIMIT,
    COVER_SETUP_GRAPH_SHARE, COVER_SHAPE_NAMESPACE, COVER_TIMEOUT, CongruentCount, CongruentOutcome, CoverDelta,
    CoverMinimal, CoverRepresentative, CoverRequest, CoverResponse,
} from './types';
import { findMinimalCover } from '../pc_finder/minimal';

export interface CoverSearchHooks {
    now: () => number;
    post: (response: CoverResponse) => void;
}

// What a run can leave for the next one: the shape graphs of one board, so a worker never keeps more than one set
export interface CoverShapeGraphCache {
    // `units`: the memory of the preparation they take up. `graphs` is null when they did not fit in it
    last?: { key: string; graphs: CoverShapeGraph[] | null; units: number };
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

export const runCoverSearch = (
    request: CoverRequest, hooks: CoverSearchHooks, cache?: CoverShapeGraphCache,
): void => {
    try {
        search(request, hooks, cache);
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

interface SetupBucket {
    shape: number;
    needs: { piece: Piece; index: number }[];
    // Indices of its setups
    members: number[];
}

// The setups of a shape that need the same pieces, together: a queue has the pieces in time for all or none of them
const bucketsOf = (setups: CongruentSetup[]): SetupBucket[] => {
    const buckets = new Map<string, SetupBucket>();
    setups.forEach(({ placements, shape }, s) => {
        const needs = pieceRequirements(placements);
        const key = `${shape}:${needs.map(({ piece, index }) => piece * 16 + index).sort((a, b) => a - b).join()}`;
        const bucket = buckets.get(key);
        if (bucket === undefined) {
            buckets.set(key, { shape, needs, members: [s] });
        } else {
            bucket.members.push(s);
        }
    });
    return Array.from(buckets.values());
};

// Groups the given bits name; there is always the one of the setups or shapes as given
const groupCountOf = (groups: number[]): number => (
    groups.reduce((max, bits) => Math.max(max, 32 - Math.clz32(bits)), 1)
);

const search = (request: CoverRequest, hooks: CoverSearchHooks, cache?: CoverShapeGraphCache): void => {
    if (request.shapes !== undefined) {
        searchCongruent(request, hooks, cache);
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
    const groupCount = groupCountOf(request.groups);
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

// The best outcome of the shapes, in this order
const OUTCOMES: CongruentOutcome[] = ['ok', 'conditionUnreachable', 'unbuildable', 'untileable'];

// The graphs of the shapes. No condition is in them, so a run that wants the union alone takes those the cache has of
// the same board, and the memory they count for. It lists no setup, so nothing else of the run is any different
const shapeGraphsOf = (
    request: CoverRequest, board: CoverBoard, budget: CoverPrepareBudget, cache?: CoverShapeGraphCache,
): CoverShapeGraph[] => {
    const { baseRows, rotationSystem, use180, softdrop, memoLimit } = request;
    const shapes = request.shapes!.map(({ cells }) => cells);
    const build = () => shapes.map(cells => (
        buildCoverShapeGraph(baseRows, new CoverShapeIndex(cells, baseRows), board, budget)
    ));
    if (cache === undefined || !request.unionOnly) return build();
    const key = JSON.stringify([baseRows, shapes, rotationSystem, use180, softdrop, memoLimit]);
    const known = cache.last !== undefined && cache.last.key === key ? cache.last : undefined;
    if (known !== undefined) {
        if (known.graphs === null) throw COVER_MEMORY;
        budget.hold(known.units);
        return known.graphs;
    }
    // The old graphs go before the new ones take their memory
    cache.last = undefined;
    try {
        const graphs = build();
        cache.last = { key, graphs, units: budget.used };
        return graphs;
    } catch (error) {
        // Running out of time can be the moment's fault; running out of memory is the board's
        if (error === COVER_MEMORY) cache.last = { key, graphs: null, units: 0 };
        throw error;
    }
};

// A Congruent run: the graph of each shape judges the shape, and the union is any of them. Each listed setup's own
// graph judges it too, but only for queues its shape builds (a queue the shape fails, fails all of its setups). With
// `unionOnly` no setup is listed, and the shape graphs alone give the same rates
const searchCongruent = (request: CoverRequest, hooks: CoverSearchHooks, cache?: CoverShapeGraphCache): void => {
    const { runId } = request;
    const shapes = request.shapes!;
    const queues = resolveQueues(request);
    const hold: Piece | 0 = request.useHold ? request.hold : 0;
    const total = queues.length;
    const deadline = hooks.now() + request.timeLimitMs;
    const context: CoverWalkContext = {
        deadline, memo: new CoverMemo(), memoLimit: request.memoLimit, now: hooks.now, calls: 0,
    };
    const conditional = request.condition !== undefined && request.condition.kind !== 'none';
    const groupCount = groupCountOf(shapes.map(({ groups }) => groups));

    let processed = 0;
    let unionSuccess = 0;
    let unionFail = 0;
    let plainUnionSuccess = 0;
    let setupSuccess: number[] = [];
    let setupPlainSuccess: number[] = [];
    const groupSuccess: number[] = Array.from({ length: groupCount }, () => 0);
    const shapeSuccess: number[] = shapes.map(() => 0);
    const shapePlainSuccess: number[] = shapes.map(() => 0);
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
            shapeSuccess: shapeSuccess.slice(),
            shapePlainSuccess: shapePlainSuccess.slice(),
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
    let graphs: CoverShapeGraph[];
    let shapeWalkers: CoverWalker[];
    let shapeOutcomes: CongruentOutcome[];
    let outcome: CongruentOutcome;
    let count: CongruentCount = { kind: 'exact', count: 0 };
    const setups: CongruentSetup[] = [];
    const setupGraphs: CoverGraph[] = [];
    const setupWalkers: CoverWalker[] = [];
    try {
        graphs = shapeGraphsOf(request, board, budget, cache);
        // Shape graphs get namespaces past every setup's
        shapeWalkers = graphs.map((graph, index) => new CoverWalker(
            graph, COVER_SHAPE_NAMESPACE + index, request.useHold, context, rules, keep,
        ));
        shapeOutcomes = graphs.map((graph, index): CongruentOutcome => {
            if (graph.untileable) return 'untileable';
            if (!graph.buildable) return 'unbuildable';
            return conditional && !shapeWalkers[index].conditionReachable ? 'conditionUnreachable' : 'ok';
        });
        outcome = OUTCOMES.find(value => shapeOutcomes.indexOf(value) !== -1)!;
        if (outcome === 'ok' || outcome === 'conditionUnreachable') {
            if (request.unionOnly) {
                count = { kind: 'partial', found: 0 };
            } else {
                const listingRoom = budget.shares(COVER_LISTING_SHARE, shapes.length);
                const listed = enumerateCongruentSetups(
                    graphs.map((graph, index) => ({ graph, groups: shapes[index].groups })),
                    {
                        enumerationBudget: COVER_ENUMERATION_BUDGET,
                        tick: steps => budget.tick(steps),
                        keep: (units, shape) => {
                            if (!listingRoom(shape)) return false;
                            budget.hold(units);
                            return true;
                        },
                    },
                );
                count = listed.count;
                // Each listed setup gets its own graph while they fit; the rest are left out of the list
                const graphRoom = budget.shares(COVER_SETUP_GRAPH_SHARE, shapes.length);
                for (const setup of listed.setups) {
                    if (!graphRoom(setup.shape)) continue;
                    const graph = congruentSetupGraph(graphs[setup.shape], setup.source, keep);
                    setupWalkers.push(new CoverWalker(graph, setups.length, request.useHold, context, rules, keep));
                    setupGraphs.push(graph);
                    setups.push(setup);
                }
                if (setups.length < listed.setups.length) count = { kind: 'partial', found: setups.length };
                if (groupCount > 1) linkCongruentMirrors(setups);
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
            shapeOutcomes,
            count,
            setups: setups.map(({ placements, shape, groups, mirrorOf, mirror }) => ({
                placements, shape, groups, mirrorOf, mirror,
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

    // The pieces a shape can see: its own count, plus one with hold. An initial hold counts as position zero
    const ends = shapes.map(({ cells }) => cells.length / 4 + (request.useHold ? 1 : 0));
    const suffixes = new CoverSuffixes(SUFFIX_LIMIT);
    const buckets = bucketsOf(setups);
    const positions: number[][] = Array.from({ length: 8 }, () => []);
    const hasRepresentative: boolean[] = setups.map(() => false);
    let unionShown = false;
    const minimalElements = new Map<string, number[]>();

    for (const draws of queues) {
        const shapePlain: boolean[] = [];
        const shapeBuilt: boolean[] = [];
        // Indices of the setups the queue builds, ascending
        const builtSetups: number[] = [];
        const plainSetups: number[] = [];
        const found: CoverRepresentative[] = [];
        let union: CoverRepresentative | undefined;
        // One prefix per piece count: a shape cannot see the tail of the queue of a larger one
        const prefixes: { queue: Piece[]; suffixIds: number[] }[] = [];
        const prefixOf = (shape: number) => {
            const length = Math.min(draws.length, ends[shape] - (hold === 0 ? 0 : 1));
            if (prefixes[length] === undefined) {
                const queue = length === draws.length ? draws : draws.slice(0, length);
                prefixes[length] = { queue, suffixIds: suffixes.intern(queue) };
            }
            return prefixes[length];
        };
        try {
            shapeWalkers.forEach((walker, shape) => {
                const { queue, suffixIds } = prefixOf(shape);
                const plain = walker.canBuild(hold, queue, suffixIds, true);
                shapePlain.push(plain);
                shapeBuilt.push(plain && (!conditional || walker.canBuild(hold, queue, suffixIds)));
            });
            const anyBuilt = shapeBuilt.some(built => built);
            if (setups.length > 0 && shapePlain.some(plain => plain)) {
                for (const list of positions) list.length = 0;
                if (hold !== 0) positions[hold].push(0);
                for (let i = 0; i < draws.length; i += 1) positions[draws[i]].push(i + (hold === 0 ? 0 : 1));
                const candidates: number[] = [];
                for (const { shape, needs, members } of buckets) {
                    if (shapePlain[shape] && needs.every(({ piece, index }) => (
                        index < positions[piece].length && positions[piece][index] < ends[shape]
                    ))) {
                        for (const s of members) candidates.push(s);
                    }
                }
                for (const s of candidates.sort((a, b) => a - b)) {
                    const { shape } = setups[s];
                    const { queue, suffixIds } = prefixOf(shape);
                    const plain = setupWalkers[s].canBuild(hold, queue, suffixIds, true);
                    const built = plain && (!conditional
                        || (shapeBuilt[shape] && setupWalkers[s].canBuild(hold, queue, suffixIds)));
                    if (plain) plainSetups.push(s);
                    if (built) builtSetups.push(s);
                    if (built && !hasRepresentative[s]) {
                        const steps: PcFinderStep[] = setupWalkers[s].witness(hold, queue, suffixIds);
                        found.push({ hold, steps, setup: s, queue: pcFinderQueueText(draws) });
                    }
                }
            }
            if (setups.length === 0 && anyBuilt && !unionShown && !request.unionOnly) {
                const shape = shapeBuilt.indexOf(true);
                const { queue, suffixIds } = prefixOf(shape);
                const steps = shapeWalkers[shape].witness(hold, queue, suffixIds);
                union = { hold, steps, setup: -1, queue: pcFinderQueueText(draws) };
            }
        } catch (error) {
            const reason = stopReasonOf(error);
            if (reason === undefined) throw error;
            stop(reason);
            return;
        }
        processed += 1;
        if (shapePlain.some(plain => plain)) plainUnionSuccess += 1;
        shapePlain.forEach((built, shape) => {
            if (built) shapePlainSuccess[shape] += 1;
        });
        const groupHit: boolean[] = Array.from({ length: groupCount }, () => false);
        shapeBuilt.forEach((built, shape) => {
            if (!built) return;
            shapeSuccess[shape] += 1;
            for (let group = 0; group < groupCount; group += 1) {
                if ((shapes[shape].groups >> group) & 1) groupHit[group] = true;
            }
        });
        groupHit.forEach((hit, group) => {
            if (hit) groupSuccess[group] += 1;
        });
        if (shapeBuilt.some(built => built)) {
            unionSuccess += 1;
        } else {
            unionFail += 1;
            pendingFails.push(pcFinderQueueText(draws));
        }
        for (const s of builtSetups) setupSuccess[s] += 1;
        for (const s of plainSetups) setupPlainSuccess[s] += 1;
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
