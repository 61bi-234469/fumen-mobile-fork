// Cover engine: the subset graph of one setup and the per-queue verdicts on it.
// With the set M of placements already made, the board, the rows left and the rows filled in above are the
// same whatever order they were made in. So whether placement j can be made next, and its spin and clears,
// depend on M only: they are worked out once per state, and every queue walks the same graph.
// A condition (PC Finder's T-spin / Quad / B2B) only adds a mode to the walk; the graph stays the same.
// The walker sees states by number only, so the shape graph of a Congruent run (shape_graph.ts) walks the same way.
import { Piece } from '../enums';
import { pcFinderTransitions } from '../pc_finder/transitions';
import {
    PC_FINDER_NO_CONDITION, PcFinderCondition, PcFinderHoldUse, PcFinderSpin, PcFinderStep,
} from '../pc_finder/types';
import { CoverBoard, CoverLanding, coverCellsKey } from './board';
import { CoverMemo } from './memo';
import { COVER_FULL_ROW, COVER_HEIGHT, COVER_MEMORY, COVER_TIMEOUT, COVER_WIDTH, CoverPlacement } from './types';

export interface CoverEdge {
    // Index of the placement in the graph's `placements`
    j: number;
    // State number
    to: number;
    piece: Piece;
    // Tracked cells, ascending
    cells: number[];
    landing: CoverLanding;
    cleared: number;
    // The board, origin cells included, is empty after the clear
    pc: boolean;
}

// States are numbered from 0, nothing placed; `goal` is everything placed, -1 when never reached
export interface CoverStateGraph {
    stateCount: number;
    goal: number;
    // Per state, only the edges to states that can still reach the goal
    edges: CoverEdge[][];
    canFinish: Uint8Array;
    // Placements still to make from each state; every edge lowers it by one
    remaining: Uint8Array;
    buildable: boolean;
}

// The subset graph of one setup: a state is the set of placements made
export interface CoverGraph extends CoverStateGraph {
    placements: CoverPlacement[];
    full: number;
    states: number;
}

// Called with the units of memory a step keeps (states and edges); throws COVER_TIMEOUT / COVER_MEMORY.
// Existing callers pass a deadline check that ignores the units
export type CoverPrepareCheck = (units: number) => void;

export interface CoverMoveRules {
    softdrop: boolean;
    useHold: boolean;
}

const SPIN_NAMES: PcFinderSpin[] = ['none', 'mini', 'full'];

// What a walked state still has to satisfy, as in the PC finder. A T-spin or Quad condition that is already met
// leaves the plain problem, so it shares mode 0 (and its memo entries) with the unconditional walk
const MODE_PLAIN = 0;
const MODE_UNMET = 1;
const MODE_B2B = 2;

export interface CoverConditionRules {
    // Omitted means no condition
    condition?: PcFinderCondition;
    srsPlus: boolean;
}

// The placement meets a T-spin or Quad condition: the same test as the PC finder's
export const coverEdgeMeets = (condition: PcFinderCondition, piece: Piece, edge: CoverEdge): boolean => {
    if (edge.cleared === 0) return false;
    switch (condition.kind) {
    case 'tspin':
        return piece === Piece.T && edge.landing.spin >= (condition.mini ? 1 : 2)
            && (condition.lines === 0 || edge.cleared === condition.lines);
    case 'quad':
        return edge.cleared === 4;
    default:
        return false;
    }
};

// The placement does not break B2B: the PC finder's rule (FR-B2B-01). Under SRS only T-spins have a spin here;
// under SRS+ every immobile spin counts, and so does a perfect clear
export const coverEdgeKeepsB2b = (edge: CoverEdge, srsPlus: boolean): boolean => (
    edge.cleared === 0 || edge.cleared === 4 || edge.landing.spin > 0 || (srsPlus && edge.pc)
);

const popcount = (value: number): number => {
    let count = 0;
    for (let rest = value; rest !== 0; rest &= rest - 1) count += 1;
    return count;
};

interface StateBoard {
    // Screen rows, 23 of them
    rows: number[];
    // Tracked row -> screen row, -1 when the row is cleared or does not exist yet
    screenOf: number[];
    tracked: number[];
    clearedRows: number;
}

const boardOf = (baseRows: number[], placements: CoverPlacement[], mask: number, trackedCount: number): StateBoard => {
    const tracked: number[] = [];
    for (let r = 0; r < trackedCount; r += 1) tracked.push(r < COVER_HEIGHT ? baseRows[r] : 0);
    for (let j = 0; j < placements.length; j += 1) {
        if ((mask >> j) & 1) {
            for (const cell of placements[j].cells) {
                tracked[Math.floor(cell / COVER_WIDTH)] |= 1 << (cell % COVER_WIDTH);
            }
        }
    }
    let clearedRows = 0;
    for (const row of tracked) if (row === COVER_FULL_ROW) clearedRows += 1;
    const rows: number[] = [];
    const screenOf: number[] = [];
    for (let r = 0; r < trackedCount; r += 1) {
        if (r < COVER_HEIGHT + clearedRows && tracked[r] !== COVER_FULL_ROW) {
            screenOf.push(rows.length);
            rows.push(tracked[r]);
        } else {
            screenOf.push(-1);
        }
    }
    return { rows, screenOf, tracked, clearedRows };
};

// Builds the graph from the empty set. `check` is called once a state so a deadline can stop the build.
export const buildCoverGraph = (
    baseRows: number[], placements: CoverPlacement[], board: CoverBoard, check: CoverPrepareCheck = () => undefined,
): CoverGraph => {
    const n = placements.length;
    const full = (1 << n) - 1;
    // A cleared row holds 10 filled cells, from the origin's garbage or the placements, and one placement
    // clears at most 4 rows: each clear needs one more tracked row above the screen
    let baseCells = 0;
    for (const row of baseRows) {
        for (let bits = row; bits !== 0; bits &= bits - 1) baseCells += 1;
    }
    const maxCleared = Math.min(4 * n, Math.floor((baseCells + 4 * n) / COVER_WIDTH));
    const trackedCount = COVER_HEIGHT + maxCleared;
    const edges: CoverEdge[][] = [];
    const stateOf = new Int32Array(1 << n).fill(-1);
    const order: number[] = [0];
    stateOf[0] = 0;
    for (let head = 0; head < order.length; head += 1) {
        const mask = order[head];
        const list: CoverEdge[] = [];
        edges.push(list);
        if (mask === full) {
            check(1);
            continue;
        }
        const state = boardOf(baseRows, placements, mask, trackedCount);
        if (state.rows.length !== COVER_HEIGHT) continue;
        const targets = new Map<Piece, Set<number>>();
        const keys: number[] = [];
        for (let j = 0; j < n; j += 1) {
            if ((mask >> j) & 1) continue;
            const placement = placements[j];
            const screen: number[] = [];
            let supported = false;
            for (const cell of placement.cells) {
                const y = state.screenOf[Math.floor(cell / COVER_WIDTH)];
                if (y === undefined || y < 0) break;
                if (y === 0 || (state.rows[y - 1] & (1 << (cell % COVER_WIDTH))) !== 0) supported = true;
                screen.push(y * COVER_WIDTH + cell % COVER_WIDTH);
            }
            if (!supported || screen.length !== 4) continue;
            const key = coverCellsKey(screen);
            keys[j] = key;
            const wanted = targets.get(placement.piece);
            if (wanted) wanted.add(key);
            else targets.set(placement.piece, new Set([key]));
        }
        const byPiece = new Map<Piece, Map<number, CoverLanding>>();
        targets.forEach((wanted, piece) => byPiece.set(piece, board.placements(state.rows, piece, wanted)));
        // Preserve placement order for the representative, even when several targets use the same piece.
        for (let j = 0; j < n; j += 1) {
            if (keys[j] === undefined) continue;
            const placement = placements[j];
            const landing = byPiece.get(placement.piece)?.get(keys[j]);
            if (landing === undefined) continue;

            const added: { [row: number]: number } = {};
            for (const cell of placement.cells) {
                const r = Math.floor(cell / COVER_WIDTH);
                added[r] = (added[r] || 0) | (1 << (cell % COVER_WIDTH));
            }
            let cleared = 0;
            for (const r of Object.keys(added)) {
                if ((state.tracked[Number(r)] | added[Number(r)]) === COVER_FULL_ROW) cleared += 1;
            }
            let pc = cleared > 0;
            for (let r = 0; pc && r < trackedCount; r += 1) {
                if (state.screenOf[r] < 0) continue;
                const row = state.tracked[r] | (added[r] || 0);
                if (row !== 0 && row !== COVER_FULL_ROW) pc = false;
            }
            const toMask = mask | (1 << j);
            if (stateOf[toMask] < 0) {
                stateOf[toMask] = order.length;
                order.push(toMask);
            }
            list.push({
                j, landing, cleared, pc, to: stateOf[toMask], piece: placement.piece, cells: placement.cells,
            });
        }
        check(1 + list.length);
    }

    const stateCount = order.length;
    const canFinish = new Uint8Array(stateCount);
    const remaining = new Uint8Array(stateCount);
    // Breadth-first construction appends every successor after its predecessors.
    for (let i = stateCount - 1; i >= 0; i -= 1) {
        const mask = order[i];
        remaining[i] = popcount(full & ~mask);
        if (mask === full) {
            canFinish[i] = 1;
            continue;
        }
        const list = edges[i].filter(edge => canFinish[edge.to] === 1);
        edges[i] = list;
        canFinish[i] = list.length > 0 ? 1 : 0;
    }
    return {
        placements, full, edges, canFinish, remaining, stateCount,
        goal: stateOf[full], states: stateCount, buildable: canFinish[0] === 1,
    };
};

// Queue suffixes as a trie read from the last piece, shared by every setup of a run: node n's child for
// piece p is next[n * 8 + p]. Node 0 is the empty suffix, and a node's index is the suffix id
export class CoverSuffixes {
    private next = new Int32Array(8 * 1024).fill(-1);
    private count = 1;

    constructor(private readonly limit: number) {}

    intern(draws: Piece[]): number[] {
        const ids: number[] = [];
        let node = 0;
        ids[draws.length] = node;
        for (let i = draws.length - 1; i >= 0; i -= 1) {
            const slot = node * 8 + draws[i];
            let id = this.next[slot];
            if (id < 0) {
                if (this.count >= this.limit) throw COVER_MEMORY;
                id = this.count;
                this.count += 1;
                if (this.count * 8 > this.next.length) {
                    const grown = new Int32Array(this.next.length * 2).fill(-1);
                    grown.set(this.next);
                    this.next = grown;
                }
                this.next[slot] = id;
            }
            node = id;
            ids[i] = node;
        }
        return ids;
    }
}

// The memo and its limit and clock, shared by every setup of a run so the limit counts them all
export interface CoverWalkContext {
    memo: CoverMemo;
    memoLimit: number;
    deadline: number;
    now: () => number;
    calls: number;
}

export class CoverWalker {
    private readonly condition: PcFinderCondition;
    private readonly srsPlus: boolean;
    private readonly startMode: number;
    // Per state: some order of the remaining placements meets the condition (MODE_UNMET) or keeps B2B
    // (MODE_B2B). Independent of the queue, so a state that cannot is cut before any queue walks it
    private readonly conditionFinish: Uint8Array;
    // Some order of the whole setup meets the condition, whatever the queue
    readonly conditionReachable: boolean;

    // `namespace` keeps the memo entries of walkers apart; it must stay below 2^24
    constructor(
        private readonly graph: CoverStateGraph,
        private readonly namespace: number,
        private readonly useHold: boolean,
        private readonly context: CoverWalkContext,
        rules: CoverConditionRules = { srsPlus: false },
        check: CoverPrepareCheck = () => undefined,
    ) {
        this.condition = rules.condition || PC_FINDER_NO_CONDITION;
        this.srsPlus = rules.srsPlus;
        const kind = this.condition.kind;
        this.startMode = kind === 'none' ? MODE_PLAIN : kind === 'b2b' ? MODE_B2B : MODE_UNMET;
        this.conditionFinish = this.buildConditionFinish(check);
        this.conditionReachable = this.startMode === MODE_PLAIN
            ? graph.buildable : this.conditionFinish[0] === 1;
    }

    private buildConditionFinish(check: CoverPrepareCheck): Uint8Array {
        const graph = this.graph;
        if (this.startMode === MODE_PLAIN || !graph.buildable) return new Uint8Array(0);
        const finish = new Uint8Array(graph.stateCount);
        check(graph.stateCount / 100);
        // States with fewer placements left first: every edge leads to one of them
        const byRemaining: number[][] = [];
        for (let state = 0; state < graph.stateCount; state += 1) {
            const left = graph.remaining[state];
            (byRemaining[left] || (byRemaining[left] = [])).push(state);
        }
        for (const states of byRemaining) {
            if (states === undefined) continue;
            for (const state of states) {
                check(0);
                if (state === graph.goal) {
                    finish[state] = this.startMode === MODE_B2B ? 1 : 0;
                    continue;
                }
                for (const edge of graph.edges[state]) {
                    // Every kept edge leads to a state that can finish, so a meeting edge only needs the plain rest
                    const ok = this.startMode === MODE_B2B
                        ? coverEdgeKeepsB2b(edge, this.srsPlus) && finish[edge.to] === 1
                        : finish[edge.to] === 1 || coverEdgeMeets(this.condition, edge.piece, edge);
                    if (ok) {
                        finish[state] = 1;
                        break;
                    }
                }
            }
        }
        return finish;
    }

    // Whether this queue builds the whole setup, meeting the condition unless `plain` is set; draws left over
    // are not used. Throws COVER_TIMEOUT / COVER_MEMORY when cut short
    canBuild(hold: Piece | 0, draws: Piece[], suffixIds: number[], plain: boolean = false): boolean {
        const mode = plain ? MODE_PLAIN : this.startMode;
        if (mode === MODE_PLAIN ? !this.graph.buildable : !this.conditionReachable) return false;
        return this.solve(0, this.startHold(hold), draws, suffixIds, 0, mode);
    }

    private accepts(edge: CoverEdge, mode: number): boolean {
        return mode !== MODE_B2B || coverEdgeKeepsB2b(edge, this.srsPlus);
    }

    private nextMode(edge: CoverEdge, mode: number): number {
        return mode === MODE_UNMET && coverEdgeMeets(this.condition, edge.piece, edge)
            ? MODE_PLAIN : mode;
    }

    private canFinish(state: number, mode: number): boolean {
        return mode === MODE_PLAIN ? this.graph.canFinish[state] === 1 : this.conditionFinish[state] === 1;
    }

    private startHold(hold: Piece | 0): number {
        // Without hold the initial hold piece is ignored
        return this.useHold ? hold : 0;
    }

    private solve(state: number, hold: number, draws: Piece[], suffixIds: number[], i: number, mode: number): boolean {
        const graph = this.graph;
        // MODE_UNMET never reaches the goal: the last placement either meets the condition or is not taken
        if (state === graph.goal) return mode !== MODE_UNMET;
        if (!this.canFinish(state, mode)) return false;
        const context = this.context;
        context.calls += 1;
        if ((context.calls & 2047) === 0 && context.now() > context.deadline) throw COVER_TIMEOUT;
        // With hold, an empty hold before [A, ...rest] plays exactly like A held before rest
        let keyHold = hold;
        let keyI = i;
        if (keyHold === 0 && this.useHold && keyI < draws.length) {
            keyHold = draws[keyI];
            keyI += 1;
        }
        // Either piece can be played, leaving the other held before the same suffix. Only the
        // verdict is shared: witness() still follows the actual current/hold order.
        let other = 0;
        if (keyHold !== 0 && keyI < draws.length) {
            const current = draws[keyI];
            keyI += 1;
            other = Math.max(keyHold, current);
            keyHold = Math.min(keyHold, current);
        }
        const keyA = state;
        const keyB = suffixIds[keyI];
        const keyC = ((this.namespace * 64 + keyHold * 8 + other) * 4 + mode) >>> 0;
        const cached = context.memo.get(keyA, keyB, keyC);
        if (cached !== 0) return cached === 2;

        const need = graph.remaining[state];
        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        let result = false;
        if (available >= need) {
            const edges = graph.edges[state];
            for (const transition of pcFinderTransitions(hold, draws, i, this.useHold)) {
                for (const edge of edges) {
                    if (edge.piece !== transition.piece || !this.accepts(edge, mode)) continue;
                    const next = this.nextMode(edge, mode);
                    if (this.solve(edge.to, transition.nextHold, draws, suffixIds, transition.nextI, next)) {
                        result = true;
                        break;
                    }
                }
                if (result) break;
            }
        }
        // Only finished states are stored, so an interrupted search never records a wrong answer
        if (context.memo.size >= context.memoLimit) throw COVER_MEMORY;
        context.memo.set(keyA, keyB, keyC, result ? 2 : 1);
        return result;
    }

    // One sequence for a queue canBuild accepted (with the condition): at every state the first transition, and
    // the first edge in it, whose continuation succeeds
    witness(hold: Piece | 0, draws: Piece[], suffixIds: number[]): PcFinderStep[] {
        const steps: PcFinderStep[] = [];
        let state = 0;
        let mode = this.startMode;
        let curHold = this.startHold(hold);
        let i = 0;
        while (state !== this.graph.goal) {
            let taken: {
                edge: CoverEdge; nextHold: number; nextI: number; hold: PcFinderHoldUse; mode: number;
            } | undefined;
            const edges = this.graph.edges[state];
            for (const transition of pcFinderTransitions(curHold, draws, i, this.useHold)) {
                for (const edge of edges) {
                    if (edge.piece !== transition.piece || !this.accepts(edge, mode)) continue;
                    const next = this.nextMode(edge, mode);
                    if (this.solve(edge.to, transition.nextHold, draws, suffixIds, transition.nextI, next)) {
                        taken = {
                            edge, nextHold: transition.nextHold, nextI: transition.nextI, hold: transition.hold,
                            mode: next,
                        };
                        break;
                    }
                }
                if (taken !== undefined) break;
            }
            if (taken === undefined) throw new Error('cover finder: no sequence for a queue reported as buildable');
            const { edge } = taken;
            const step: PcFinderStep = {
                piece: edge.piece,
                rotation: edge.landing.rotation,
                x: edge.landing.x,
                y: edge.landing.y,
                cells: edge.cells.slice(),
                hold: taken.hold,
                cleared: edge.cleared,
                spin: SPIN_NAMES[edge.landing.spin],
            };
            if (edge.landing.spin > 0 && edge.landing.evidence !== undefined) step.evidence = edge.landing.evidence;
            steps.push(step);
            state = edge.to;
            mode = taken.mode;
            curHold = taken.nextHold;
            i = taken.nextI;
        }
        return steps;
    }
}
