// The congruent setups of a shape: the tilings by tetrominoes on the diagram that some order can build.
// Only placements left on a shape graph after its goal check can appear in a buildable tiling, so the tilings
// are listed from those, and each is checked on the graph by following only its own placements.
import { Piece } from '../enums';
import { CoverEdge, CoverGraph } from './engine';
import { CoverShapeGraph } from './shape_graph';
import {
    COVER_GROUP_MIRROR, COVER_GROUP_NORMAL, COVER_WIDTH, CongruentCount, CongruentPreparedSetup, CoverPlacement,
    CoverShapeRequest, coverSetupId,
} from './types';

type CoverMirror = CoverShapeRequest['mirror'];

export interface CongruentSetup extends CongruentPreparedSetup {
    // Where it was found: the group graph's index in the list given and its placement numbers there
    source: { graph: number; placements: number[] };
}

// The shapes to build a graph for, each with the groups it stands for
export const congruentGroupShapes = (shape: CoverShapeRequest): { cells: number[]; groups: number }[] => {
    switch (shape.mirror) {
    case 'only':
        return [{ cells: shape.mirrorCells, groups: COVER_GROUP_NORMAL }];
    case 'include':
        return shape.symmetric
            ? [{ cells: shape.cells, groups: COVER_GROUP_NORMAL | COVER_GROUP_MIRROR }]
            : [
                { cells: shape.cells, groups: COVER_GROUP_NORMAL },
                { cells: shape.mirrorCells, groups: COVER_GROUP_MIRROR },
            ];
    default:
        return [{ cells: shape.cells, groups: COVER_GROUP_NORMAL }];
    }
};

export const congruentGroupCount = (mirror: CoverMirror): number => (mirror === 'include' ? 2 : 1);

const MIRROR_PIECE: { [piece: number]: Piece } = {
    [Piece.I]: Piece.I, [Piece.O]: Piece.O, [Piece.T]: Piece.T,
    [Piece.L]: Piece.J, [Piece.J]: Piece.L, [Piece.S]: Piece.Z, [Piece.Z]: Piece.S,
};

const mirrorPlacements = (placements: CoverPlacement[]): CoverPlacement[] => placements.map(placement => ({
    piece: MIRROR_PIECE[placement.piece],
    cells: placement.cells.map((cell) => {
        const x = cell % COVER_WIDTH;
        return cell - x + (COVER_WIDTH - 1 - x);
    }).sort((a, b) => a - b),
}));

const ENUMERATION_OUT = new Error('cover finder: congruent enumeration budget');

export interface CongruentLimits {
    // Search nodes and graph steps of the listing and its checks; past it the listing stops as `partial`
    enumerationBudget: number;
    // Called now and then; throws to stop the whole preparation
    tick: (steps: number) => void;
    // Keeps the memory of one more listed setup; false when there is no room, which stops the listing too
    keep: (units: number) => boolean;
}

export const enumerateCongruentSetups = (
    groups: { graph: CoverShapeGraph; groups: number }[], mirror: CoverMirror, limits: CongruentLimits,
): { count: CongruentCount; setups: CongruentSetup[] } => {
    const setups: CongruentSetup[] = [];
    const indexOf = new Map<string, number>();
    let spent = 0;
    const spend = (steps: number) => {
        spent += steps;
        limits.tick(steps);
        if (spent > limits.enumerationBudget) throw ENUMERATION_OUT;
    };

    const listGroup = (graph: CoverShapeGraph, bits: number, graphIndex: number): void => {
        if (!graph.buildable) return;
        const { shape, placements } = graph;
        // Placements on kept edges, by the index of their lowest cell
        const byAnchor: { j: number; lo: number; hi: number }[][] = shape.cells.map(() => []);
        placements.forEach((placement, j) => {
            if (!graph.kept[j]) return;
            const indices = placement.cells.map(cell => shape.indexOf[cell]);
            const tile = shape.tileOf(placement.piece, indices)!;
            byAnchor[Math.min(...indices)].push({ j, lo: tile.lo, hi: tile.hi });
        });
        const chosen: number[] = [];
        const inSet = new Uint8Array(placements.length);
        const seen = new Int32Array(graph.stateCount);
        let stamp = 0;

        // Whether the chosen placements alone lead from the start to the goal
        const buildable = (): boolean => {
            stamp += 1;
            const stack = [0];
            seen[0] = stamp;
            while (stack.length > 0) {
                const state = stack.pop()!;
                if (state === graph.goal) return true;
                const edges = graph.edges[state];
                spend(1 + edges.length);
                for (const edge of edges) {
                    if (!inSet[edge.j] || seen[edge.to] === stamp) continue;
                    seen[edge.to] = stamp;
                    stack.push(edge.to);
                }
            }
            return false;
        };

        const found = (): void => {
            for (const j of chosen) inSet[j] = 1;
            const ok = buildable();
            for (const j of chosen) inSet[j] = 0;
            if (!ok) return;
            const list = chosen.map(j => placements[j]);
            const id = coverSetupId(list);
            const known = indexOf.get(id);
            if (known !== undefined) {
                setups[known].groups |= bits;
                return;
            }
            if (!limits.keep(list.length + 1)) throw ENUMERATION_OUT;
            indexOf.set(id, setups.length);
            setups.push({
                placements: list, groups: bits, mirrorOf: null,
                source: { graph: graphIndex, placements: chosen.slice() },
                mirror: mirror === 'only' || (mirror === 'include' && bits === COVER_GROUP_MIRROR),
            });
        };

        const visit = (lo: number, hi: number): void => {
            spend(1);
            if (lo === 0 && hi === 0) {
                found();
                return;
            }
            const anchor = lo !== 0 ? 31 - Math.clz32(lo & -lo) : 24 + 31 - Math.clz32(hi & -hi);
            for (const tile of byAnchor[anchor]) {
                if ((tile.lo & ~lo) !== 0 || (tile.hi & ~hi) !== 0) continue;
                chosen.push(tile.j);
                visit(lo & ~tile.lo, hi & ~tile.hi);
                chosen.pop();
            }
        };
        visit(shape.fullLo, shape.fullHi);
    };

    let complete = true;
    try {
        groups.forEach((group, index) => listGroup(group.graph, group.groups, index));
    } catch (error) {
        if (error !== ENUMERATION_OUT) throw error;
        complete = false;
    }

    if (mirror === 'include') {
        setups.forEach((setup, index) => {
            const other = indexOf.get(coverSetupId(mirrorPlacements(setup.placements)));
            if (other !== undefined && other < index) setup.mirrorOf = other;
        });
    }
    return {
        setups,
        count: complete ? { kind: 'exact', count: setups.length } : { kind: 'partial', found: setups.length },
    };
};

// The subset graph of a setup found on `graph`: the states reached by its own placements. Equal to the graph
// buildCoverGraph makes from the board, without asking the board again: the shape graph already holds every
// landing of these placements from every state they reach (`states` counts only states that can still finish)
export const congruentSetupGraph = (
    graph: CoverShapeGraph, placementNumbers: number[], tick: (steps: number) => void,
): CoverGraph => {
    const n = placementNumbers.length;
    const position = new Map<number, number>();
    placementNumbers.forEach((j, index) => position.set(j, index));
    const stateOf = new Map<number, number>([[0, 0]]);
    const order: number[] = [0];
    const edges: CoverEdge[][] = [];
    let goal = -1;
    for (let head = 0; head < order.length; head += 1) {
        const list: CoverEdge[] = [];
        edges.push(list);
        const from = order[head];
        if (from === graph.goal) goal = head;
        for (const edge of graph.edges[from]) {
            const j = position.get(edge.j);
            if (j === undefined) continue;
            let to = stateOf.get(edge.to);
            if (to === undefined) {
                to = order.length;
                stateOf.set(edge.to, to);
                order.push(edge.to);
            }
            list.push({ ...edge, j, to });
        }
        tick(1 + list.length);
    }
    const stateCount = order.length;
    const canFinish = new Uint8Array(stateCount);
    const remaining = new Uint8Array(stateCount);
    for (let state = stateCount - 1; state >= 0; state -= 1) {
        remaining[state] = graph.remaining[order[state]];
        if (state === goal) {
            canFinish[state] = 1;
            continue;
        }
        edges[state] = edges[state].filter(edge => canFinish[edge.to] === 1);
        canFinish[state] = edges[state].length > 0 ? 1 : 0;
    }
    return {
        stateCount, goal, edges, canFinish, remaining,
        placements: placementNumbers.map(j => graph.placements[j]),
        full: (1 << n) - 1,
        states: stateCount,
        buildable: canFinish[0] === 1,
    };
};
