// The perfect-clear success rate alone, for the board info badge. On a small board the tilings of the empty cells come
// first: each is turned into the orders its pieces can be placed in, and a queue succeeds when it can play one of
// them. Elsewhere every queue goes through PcFinderEngine.canClear. Both give the same verdicts.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import {
    PC_FINDER_PIECES, PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PC_FINDER_TIMEOUT, PcFinderEngine,
} from './engine';
import { resolvePcFinderQueues, stopReasonOf } from './search';
import { pcFinderTransitions } from './transitions';
import { PC_FINDER_RATE_MAX_PIECES, PcFinderCondition, PcFinderRateRequest, PcFinderRateResponse } from './types';

const WIDTH = 10;
// The tilings lose to the engine on taller boards and with many kinds of piece sets. `*p7` is one kind on six or seven
// pieces and seven on five; `*p7,*p1` is seven on eight. Fewer pieces make more kinds, but are quick to search
const TILING_MAX_LINES = 4;
const TILING_MAX_PIECE_SETS = 7;

export interface PcFinderTilingLimits {
    tilings: number;
    // Nodes of the order tree, 32 bytes each
    nodes: number;
}

export const PC_FINDER_TILING_LIMITS: PcFinderTilingLimits = { tilings: 20000, nodes: 524288 };

const TILING_LIMIT_REACHED = new Error('pc finder: tiling limit');

export interface PcFinderRateHooks {
    now: () => number;
    post: (response: PcFinderRateResponse) => void;
}

const emptyCellsOf = (rows: number[]): number => {
    let count = 0;
    for (const row of rows) {
        for (let x = 0; x < WIDTH; x += 1) {
            if (((row >> x) & 1) === 0) count += 1;
        }
    }
    return count;
};

// A set of pieces as counts, four bits per kind. At most nine pieces are counted
const unitOf = (piece: Piece): number => 1 << (4 * (piece - 1));
const countOf = (set: number, piece: Piece): number => (set >>> (4 * (piece - 1))) & 15;

// The pieces each queue has for `need` placements: with hold it can leave one of the first need + 1 unused
const pieceSetsOf = (queues: Piece[][], hold: number, useHold: boolean, need: number): Set<number> => {
    const sets = new Set<number>();
    const supply = useHold ? need + 1 : need;
    for (const draws of queues) {
        const held = useHold && hold !== 0;
        let set = held ? unitOf(hold) : 0;
        const drawn = Math.min(draws.length, held ? supply - 1 : supply);
        for (let i = 0; i < drawn; i += 1) set += unitOf(draws[i]);
        sets.add(set);
    }
    return sets;
};

const sizeOf = (set: number): number => PC_FINDER_PIECES.reduce((sum, piece) => sum + countOf(set, piece), 0);

// Every part of every set that at most `need` placements can use
const usableSetsOf = (sets: Set<number>, need: number): Set<number> => {
    const usable = new Set<number>();
    const add = (set: number, size: number): void => {
        if (usable.has(set)) return;
        if (size <= need) usable.add(set);
        for (const piece of PC_FINDER_PIECES) {
            if (countOf(set, piece) !== 0) add(set - unitOf(piece), size - 1);
        }
    };
    sets.forEach(set => add(set, sizeOf(set)));
    return usable;
};

interface Tile {
    piece: Piece;
    // row * 10 + column on the starting board, ascending
    cells: number[];
    // Bit r: a cell in row r
    rows: number;
    // Rows between its cells, which have to be cleared before the piece fits
    gap: number;
    // Its cells among the empty ones, one bit each
    mask: number;
}

// The tiles that fit the empty cells, by the lowest bit of their mask. `apart`: with those whose cells meet only once
// the rows between them are cleared
const tilesOf = (rows: number[], apart: boolean): Tile[][] => {
    const bitOf: number[] = [];
    let empty = 0;
    for (let x = 0; x < WIDTH; x += 1) {
        for (let y = 0; y < rows.length; y += 1) {
            if (((rows[y] >> x) & 1) === 0) {
                bitOf[y * WIDTH + x] = empty;
                empty += 1;
            }
        }
    }
    const tiles: Tile[][] = Array.from({ length: empty }, () => []);
    const seen = new Set<string>();
    for (const piece of PC_FINDER_PIECES) {
        for (let rotation = 0; rotation < 4; rotation += 1) {
            const blocks = getBlocks(piece, rotation as Rotation);
            const bottom = Math.min(...blocks.map(block => block[1]));
            const height = Math.max(...blocks.map(block => block[1])) - bottom + 1;
            for (let used = 1; used < 1 << rows.length; used += 1) {
                const at: number[] = [];
                for (let y = 0; y < rows.length; y += 1) {
                    if ((used >> y) & 1) at.push(y);
                }
                if (at.length !== height) continue;
                const span = (2 << at[height - 1]) - (1 << at[0]);
                if (span !== used && !apart) continue;
                for (let left = -2; left < WIDTH + 2; left += 1) {
                    if (blocks.some(([dx]) => left + dx < 0 || WIDTH <= left + dx)) continue;
                    const cells = blocks.map(([dx, dy]) => at[dy - bottom] * WIDTH + left + dx).sort((a, b) => a - b);
                    const id = `${piece}:${cells.join('.')}`;
                    if (seen.has(id) || cells.some(cell => bitOf[cell] === undefined)) continue;
                    seen.add(id);
                    const mask = cells.reduce((bits, cell) => bits | (1 << bitOf[cell]), 0);
                    tiles[31 - Math.clz32(mask & -mask)].push({ piece, cells, mask, rows: used, gap: span & ~used });
                }
            }
        }
    }
    return tiles;
};

// Whether the rows can be cleared in some order: a tile over a gap holds its rows back until the gap is cleared
const canTakeTurns = (tiling: Tile[], allRows: number): boolean => {
    let left = allRows;
    while (left !== 0) {
        let held = 0;
        for (const tile of tiling) {
            if ((tile.gap & left) !== 0) held |= tile.rows;
        }
        if ((left & held) === left) return false;
        left &= held;
    }
    return true;
};

// The piece a tiling must have for the condition, or null
const requiredTileOf = (condition: PcFinderCondition): ((tile: Tile) => boolean) | null => {
    switch (condition.kind) {
    case 'quad': return tile => tile.piece === Piece.I && tile.rows === 15;
    case 'tspin': return tile => tile.piece === Piece.T;
    default: return null;
    }
};

// Piece orders that clear the board, as a tree: node n's child for piece p is next[n * 8 + p], 0 for none
class OrderTree {
    private next = new Int32Array(8 * 4096);
    private size = 1;

    constructor(private readonly limit: number) {}

    // `order`: three bits per piece, the first one lowest
    add(order: number, length: number): void {
        let node = 0;
        let rest = order;
        for (let i = 0; i < length; i += 1) {
            const slot = node * 8 + (rest & 7);
            rest >>>= 3;
            if (this.next[slot] === 0) {
                if (this.limit <= this.size) throw TILING_LIMIT_REACHED;
                if (this.next.length <= this.size * 8) {
                    const grown = new Int32Array(this.next.length * 2);
                    grown.set(this.next);
                    this.next = grown;
                }
                this.next[slot] = this.size;
                this.size += 1;
            }
            node = this.next[slot];
        }
    }

    // Whether the queue can play some order of `left` more pieces from this node
    plays(node: number, hold: number, draws: Piece[], i: number, useHold: boolean, left: number): boolean {
        if (left === 0) return true;
        for (const { piece, nextHold, nextI } of pcFinderTransitions(hold, draws, i, useHold)) {
            const next = this.next[node * 8 + piece];
            if (next !== 0 && this.plays(next, nextHold, draws, nextI, useHold, left - 1)) return true;
        }
        return false;
    }
}

// Whether each queue clears the board, up to 32 empty cells and no filled row. Not `complete` when a limit stopped the
// tilings: a queue judged true still clears then, the others are open.
// Throws PC_FINDER_TIMEOUT at the engine's deadline
export const judgeByTilings = (
    engine: PcFinderEngine, rows: number[], hold: number, queues: Piece[][],
    limits: PcFinderTilingLimits = PC_FINDER_TILING_LIMITS,
): { verdicts: boolean[]; complete: boolean } => {
    const h = rows.length;
    const empty = emptyCellsOf(rows);
    const need = empty / 4;
    const allRows = (1 << h) - 1;
    const useHold = engine.rules.hold;
    const sets = pieceSetsOf(queues, hold, useHold, need);
    const usable = usableSetsOf(sets, need);
    let maxT = 0;
    sets.forEach((set) => { maxT = Math.max(maxT, countOf(set, Piece.T)); });
    const tiles = tilesOf(rows, !engine.clearsOnlyAtOnce(h, maxT));
    const required = engine.rules.condition !== undefined ? requiredTileOf(engine.rules.condition) : null;
    const tree = new OrderTree(limits.nodes);
    const tiling: Tile[] = [];
    let found = 0;
    let visited = 0;

    const checkTime = (): void => {
        if (engine.now() > engine.deadline) throw PC_FINDER_TIMEOUT;
    };

    // The orders the tiling can be placed in that meet the condition
    const addOrders = (): void => {
        const known: number[][][] = [];
        // `unplaced`: the tiles still to come; `left`: the rows they have cells in, which are the rows of `board`
        const ordersFrom = (board: number[], left: number, unplaced: number, mode: number): number[] => {
            if (unplaced === 0) return engine.isMet(mode) ? [0] : [];
            if (known[mode] === undefined) known[mode] = [];
            if (known[mode][unplaced] !== undefined) return known[mode][unplaced];
            const orders: number[] = [];
            known[mode][unplaced] = orders;
            const rowAt: number[] = [];
            let height = 0;
            for (let y = 0; y < h; y += 1) {
                rowAt[y] = height;
                if ((left >> y) & 1) height += 1;
            }
            for (let k = 0; k < need; k += 1) {
                const tile = tiling[k];
                if (((unplaced >> k) & 1) === 0 || (tile.gap & left) !== 0) continue;
                let cellsKey = 0;
                let rests = false;
                for (const cell of tile.cells) {
                    const x = cell % WIDTH;
                    const y = rowAt[(cell - x) / WIDTH];
                    if (y === 0 || ((board[y - 1] >> x) & 1) === 1) rests = true;
                    cellsKey = (cellsKey << 7) | (y * WIDTH + x);
                }
                // The engine lists resting placements only; this saves looking
                if (!rests) continue;
                const placed = engine.place(board, height, tile.piece, cellsKey, mode);
                if (placed === undefined) continue;
                const rest = unplaced ^ (1 << k);
                let nextLeft = 0;
                for (let other = 0; other < need; other += 1) {
                    if ((rest >> other) & 1) nextLeft |= tiling[other].rows;
                }
                for (const order of ordersFrom(placed.rows, nextLeft, rest, placed.mode)) {
                    orders.push(order * 8 + tile.piece);
                }
            }
            return orders;
        };
        for (const order of ordersFrom(rows, allRows, (1 << need) - 1, engine.initialMode)) tree.add(order, need);
    };

    // Covers the lowest open cell with every tile that fits and leaves a piece set some queue has
    const cover = (open: number, set: number): void => {
        visited += 1;
        if ((visited & 1023) === 0) checkTime();
        if (open === 0) {
            if (!canTakeTurns(tiling, allRows) || (required !== null && !tiling.some(required))) return;
            if (limits.tilings <= found) throw TILING_LIMIT_REACHED;
            found += 1;
            checkTime();
            addOrders();
            return;
        }
        for (const tile of tiles[31 - Math.clz32(open & -open)]) {
            if ((open & tile.mask) !== tile.mask) continue;
            const nextSet = set + unitOf(tile.piece);
            if (!usable.has(nextSet)) continue;
            tiling.push(tile);
            cover(open ^ tile.mask, nextSet);
            tiling.pop();
        }
    };

    let complete = true;
    try {
        // `1 << 32` is 1, so a full 32 cells take all the bits
        cover(empty === 32 ? -1 : (1 << empty) - 1, 0);
    } catch (error) {
        if (error !== TILING_LIMIT_REACHED) throw error;
        complete = false;
    }
    const startHold = useHold ? hold : 0;
    return { complete, verdicts: queues.map(draws => tree.plays(0, startHold, draws, 0, useHold, need)) };
};

// One queue is quickest to search, and so is a board too tall, too open or with too many kinds of piece sets to tile
export const usesTilings = (rows: number[], hold: number, queues: Piece[][], useHold: boolean): boolean => {
    const need = emptyCellsOf(rows) / 4;
    return queues.length > 1 && rows.length <= TILING_MAX_LINES && need <= PC_FINDER_RATE_MAX_PIECES
        && pieceSetsOf(queues, hold, useHold, need).size <= TILING_MAX_PIECE_SETS;
};

export const runPcFinderRate = (
    request: PcFinderRateRequest, hooks: PcFinderRateHooks, limits?: PcFinderTilingLimits,
): void => {
    const { runId, rows, hold, useHold } = request;
    try {
        const engine = new PcFinderEngine(
            {
                rotationSystem: request.rotationSystem,
                use180: request.use180,
                softdrop: request.softdrop,
                hold: useHold,
                condition: request.condition,
            },
            { memoLimit: request.memoLimit, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT },
        );
        engine.now = hooks.now;
        engine.deadline = hooks.now() + request.timeLimitMs;
        const queues = resolvePcFinderQueues(request.queues);
        const tiled = usesTilings(rows, hold, queues, useHold)
            ? judgeByTilings(engine, rows, hold, queues, limits) : null;
        let success = 0;
        queues.forEach((draws, index) => {
            const cleared = tiled !== null && (tiled.complete || tiled.verdicts[index])
                ? tiled.verdicts[index] : engine.canClear(rows, rows.length, hold, draws);
            if (cleared) success += 1;
        });
        // Every queue has its verdict, so the rate stands even if the last one ended past the deadline
        hooks.post({ runId, success, type: 'rate', total: queues.length });
    } catch (error) {
        const reason = stopReasonOf(error);
        hooks.post(reason !== undefined
            ? { runId, reason, type: 'stopped' }
            : { runId, type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
};
