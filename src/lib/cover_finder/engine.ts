// Cover engine: the subset graph of one setup and the per-queue verdicts on it.
// With the set M of placements already made, the board, the rows left and the rows filled in above are the
// same whatever order they were made in. So whether placement j can be made next, and its spin and clears,
// depend on M only: they are worked out once per state, and every queue walks the same graph.
import { Piece } from '../enums';
import { pcFinderTransitions } from '../pc_finder/transitions';
import { PcFinderHoldUse, PcFinderSpin, PcFinderStep } from '../pc_finder/types';
import { CoverBoard, CoverLanding, coverCellsKey } from './board';
import { CoverMemo } from './memo';
import { COVER_FULL_ROW, COVER_HEIGHT, COVER_MEMORY, COVER_TIMEOUT, COVER_WIDTH, CoverPlacement } from './types';

export interface CoverEdge {
    j: number;
    to: number;
    landing: CoverLanding;
    cleared: number;
    // The board, origin cells included, is empty after the clear
    pc: boolean;
}

export interface CoverGraph {
    placements: CoverPlacement[];
    full: number;
    // Edges of every reached state, only those that can still lead to the full set
    edges: Map<number, CoverEdge[]>;
    canFinish: Uint8Array;
    states: number;
    buildable: boolean;
}

export interface CoverMoveRules {
    softdrop: boolean;
    useHold: boolean;
}

const SPIN_NAMES: PcFinderSpin[] = ['none', 'mini', 'full'];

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

// Builds the graph from the empty set. `check` is called now and then so a deadline can stop the build.
export const buildCoverGraph = (
    baseRows: number[], placements: CoverPlacement[], board: CoverBoard, check: () => void = () => undefined,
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
    const edges = new Map<number, CoverEdge[]>();
    const seen = new Uint8Array(1 << n);
    const order: number[] = [0];
    seen[0] = 1;
    for (let head = 0; head < order.length; head += 1) {
        check();
        const mask = order[head];
        const list: CoverEdge[] = [];
        edges.set(mask, list);
        if (mask === full) continue;
        const state = boardOf(baseRows, placements, mask, trackedCount);
        if (state.rows.length !== COVER_HEIGHT) continue;
        const byPiece = new Map<Piece, Map<number, CoverLanding>>();
        for (let j = 0; j < n; j += 1) {
            if ((mask >> j) & 1) continue;
            const placement = placements[j];
            const screen: number[] = [];
            for (const cell of placement.cells) {
                const y = state.screenOf[Math.floor(cell / COVER_WIDTH)];
                if (y === undefined || y < 0) break;
                screen.push(y * COVER_WIDTH + cell % COVER_WIDTH);
            }
            if (screen.length !== 4) continue;
            let landings = byPiece.get(placement.piece);
            if (landings === undefined) {
                landings = board.placements(state.rows, placement.piece);
                byPiece.set(placement.piece, landings);
            }
            const landing = landings.get(coverCellsKey(screen));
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
            const to = mask | (1 << j);
            list.push({ j, to, landing, cleared, pc });
            if (!seen[to]) {
                seen[to] = 1;
                order.push(to);
            }
        }
    }

    const canFinish = new Uint8Array(1 << n);
    const byCount = order.slice().sort((a, b) => popcount(b) - popcount(a));
    for (const mask of byCount) {
        if (mask === full) {
            canFinish[mask] = 1;
            continue;
        }
        const list = (edges.get(mask) || []).filter(edge => canFinish[edge.to] === 1);
        edges.set(mask, list);
        canFinish[mask] = list.length > 0 ? 1 : 0;
    }
    return { placements, full, edges, canFinish, states: order.length, buildable: canFinish[0] === 1 };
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
    private readonly placements: CoverPlacement[];

    // `setup` keeps the memo entries of setups apart; it must stay below 2^18
    constructor(
        private readonly graph: CoverGraph,
        private readonly setup: number,
        private readonly useHold: boolean,
        private readonly context: CoverWalkContext,
    ) {
        this.placements = graph.placements;
    }

    // Whether this queue builds the whole setup; draws left over are not used.
    // Throws COVER_TIMEOUT / COVER_MEMORY when cut short
    canBuild(hold: Piece | 0, draws: Piece[], suffixIds: number[]): boolean {
        if (!this.graph.buildable) return false;
        return this.solve(0, this.startHold(hold), draws, suffixIds, 0);
    }

    private startHold(hold: Piece | 0): number {
        // Without hold the initial hold piece is ignored
        return this.useHold ? hold : 0;
    }

    private solve(mask: number, hold: number, draws: Piece[], suffixIds: number[], i: number): boolean {
        const graph = this.graph;
        if (mask === graph.full) return true;
        if (graph.canFinish[mask] !== 1) return false;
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
        // The condition state (bits 0-1 of c) is always 0 until conditions arrive
        const keyA = this.setup * 4096 + mask;
        const keyB = suffixIds[keyI];
        const keyC = keyHold * 4;
        const cached = context.memo.get(keyA, keyB, keyC);
        if (cached !== 0) return cached === 2;

        const need = popcount(graph.full & ~mask);
        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        let result = false;
        if (available >= need) {
            const edges = graph.edges.get(mask) || [];
            for (const transition of pcFinderTransitions(hold, draws, i, this.useHold)) {
                for (const edge of edges) {
                    if (this.placements[edge.j].piece !== transition.piece) continue;
                    if (this.solve(edge.to, transition.nextHold, draws, suffixIds, transition.nextI)) {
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

    // One sequence for a queue canBuild accepted: at every state the first transition, and the first edge in
    // it, whose continuation succeeds
    witness(hold: Piece | 0, draws: Piece[], suffixIds: number[]): PcFinderStep[] {
        const steps: PcFinderStep[] = [];
        let mask = 0;
        let curHold = this.startHold(hold);
        let i = 0;
        while (mask !== this.graph.full) {
            let taken: { edge: CoverEdge; nextHold: number; nextI: number; hold: PcFinderHoldUse } | undefined;
            const edges = this.graph.edges.get(mask) || [];
            for (const transition of pcFinderTransitions(curHold, draws, i, this.useHold)) {
                for (const edge of edges) {
                    if (this.placements[edge.j].piece !== transition.piece) continue;
                    if (this.solve(edge.to, transition.nextHold, draws, suffixIds, transition.nextI)) {
                        taken = { edge, nextHold: transition.nextHold, nextI: transition.nextI, hold: transition.hold };
                        break;
                    }
                }
                if (taken !== undefined) break;
            }
            if (taken === undefined) throw new Error('cover finder: no sequence for a queue reported as buildable');
            const { edge } = taken;
            const placement = this.placements[edge.j];
            const step: PcFinderStep = {
                piece: placement.piece,
                rotation: edge.landing.rotation,
                x: edge.landing.x,
                y: edge.landing.y,
                cells: placement.cells.slice(),
                hold: taken.hold,
                cleared: edge.cleared,
                spin: SPIN_NAMES[edge.landing.spin],
            };
            if (edge.landing.spin > 0 && edge.landing.evidence !== undefined) step.evidence = edge.landing.evidence;
            steps.push(step);
            mask = edge.to;
            curHold = taken.nextHold;
            i = taken.nextI;
        }
        return steps;
    }
}
