// The tilings of a small board: the ways to fill its empty cells with pieces. Each is turned into the orders its pieces
// can be placed in, and a queue clears the board when it can play one of them. The rate only asks whether a queue
// does (judgeByTilings), the list of solutions which tilings it reaches (listByTilings). PcFinderEngine gives the
// same answers by searching every queue.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import { PC_FINDER_PIECES, PC_FINDER_TIMEOUT, PcFinderEngine, pcFinderPlacementId, pcFinderSolutionId } from './engine';
import { pcFinderTransitions } from './transitions';
import { PC_FINDER_RATE_MAX_PIECES, PcFinderCondition } from './types';

const WIDTH = 10;
// The tilings lose to the engine on taller boards and with many kinds of piece sets. `*p7` is one kind on six or seven
// pieces and seven on five; `*p7,*p1` is seven on eight. Fewer pieces make more kinds, but are quick to search
const TILING_MAX_LINES = 4;
const TILING_MAX_PIECE_SETS = 7;
// Tiling costs the same however many queues there are. For the list, which walks only the queues that succeed, it pays
// off from about this many queues per piece set on eight columns (fewer on narrower boards)
export const PC_FINDER_LISTING_QUEUES_PER_SET = 48;

export interface PcFinderTilingLimits {
    tilings: number;
    // Nodes of the order tree, 32 bytes each
    nodes: number;
}

export const PC_FINDER_TILING_LIMITS: PcFinderTilingLimits = { tilings: 20000, nodes: 524288 };

export interface PcFinderListingLimits extends PcFinderTilingLimits {
    // Pairs of a piece order and a solution it builds, 8 bytes each
    entries: number;
}

export const PC_FINDER_LISTING_LIMITS: PcFinderListingLimits = { ...PC_FINDER_TILING_LIMITS, entries: 2097152 };

const TILING_LIMIT_REACHED = new Error('pc finder: tiling limit');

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

    // Returns the node the order ends at. `order`: three bits per piece, the first one lowest
    add(order: number, length: number): number {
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
        return node;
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

    // Calls back with the end of every order of `length` pieces the queue can play, more than once when it can play
    // one in several ways
    eachPlayed(hold: number, draws: Piece[], useHold: boolean, length: number, onEnd: (node: number) => void): void {
        const walk = (node: number, held: number, i: number, left: number): void => {
            if (left === 0) {
                onEnd(node);
                return;
            }
            for (const { piece, nextHold, nextI } of pcFinderTransitions(held, draws, i, useHold)) {
                const next = this.next[node * 8 + piece];
                if (next !== 0) walk(next, nextHold, nextI, left - 1);
            }
        };
        walk(0, hold, 0, length);
    }
}

// The solutions built by the orders that end at each node, as linked lists: entry n is its solution * 2 + 1 with an
// early perfect clear, and the entry before it at that node. Entry 0 ends a list
class SolutionLists {
    private readonly heads: number[] = [];
    private entries = new Int32Array(2 * 4096);
    private size = 1;

    constructor(private readonly limit: number) {}

    // All of a solution's orders are added before those of the next one
    add(node: number, solution: number, hasEarlyPc: boolean): void {
        const head = this.heads[node] || 0;
        const value = solution * 2 + (hasEarlyPc ? 1 : 0);
        if (head !== 0 && this.entries[head * 2] >> 1 === solution) {
            this.entries[head * 2] |= value;
            return;
        }
        if (this.limit <= this.size) throw TILING_LIMIT_REACHED;
        if (this.entries.length <= this.size * 2) {
            const grown = new Int32Array(this.entries.length * 2);
            grown.set(this.entries);
            this.entries = grown;
        }
        this.entries[this.size * 2] = value;
        this.entries[this.size * 2 + 1] = head;
        this.heads[node] = this.size;
        this.size += 1;
    }

    each(node: number, callback: (solution: number, hasEarlyPc: boolean) => void): void {
        for (let entry = this.heads[node] || 0; entry !== 0; entry = this.entries[entry * 2 + 1]) {
            const value = this.entries[entry * 2];
            callback(value >> 1, (value & 1) === 1);
        }
    }
}

const checkTime = (engine: PcFinderEngine): void => {
    if (engine.now() > engine.deadline) throw PC_FINDER_TIMEOUT;
};

// Calls `onTiling` with every way to fill the empty cells that uses the pieces of some queue and whose rows can be
// cleared in some order. The array is reused.
// Throws TILING_LIMIT_REACHED, or PC_FINDER_TIMEOUT at the engine's deadline
const eachTiling = (
    engine: PcFinderEngine, rows: number[], hold: number, queues: Piece[][], maxTilings: number,
    onTiling: (tiling: Tile[]) => void,
): void => {
    const h = rows.length;
    const empty = emptyCellsOf(rows);
    const need = empty / 4;
    const allRows = (1 << h) - 1;
    const sets = pieceSetsOf(queues, hold, engine.rules.hold, need);
    const usable = usableSetsOf(sets, need);
    let maxT = 0;
    sets.forEach((set) => { maxT = Math.max(maxT, countOf(set, Piece.T)); });
    const tiles = tilesOf(rows, !engine.clearsOnlyAtOnce(h, maxT));
    const required = engine.rules.condition !== undefined ? requiredTileOf(engine.rules.condition) : null;
    const tiling: Tile[] = [];
    let found = 0;
    let visited = 0;

    // Covers the lowest open cell with every tile that fits and leaves a piece set some queue has
    const cover = (open: number, set: number): void => {
        visited += 1;
        if ((visited & 1023) === 0) checkTime(engine);
        if (open === 0) {
            if (!canTakeTurns(tiling, allRows) || (required !== null && !tiling.some(required))) return;
            if (maxTilings <= found) throw TILING_LIMIT_REACHED;
            found += 1;
            checkTime(engine);
            onTiling(tiling);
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
    // `1 << 32` is 1, so a full 32 cells take all the bits
    cover(empty === 32 ? -1 : (1 << empty) - 1, 0);
};

// Where the placing of a tiling's pieces has got to
interface PlacingState {
    board: number[];
    // The starting rows that are not cleared yet, which are the rows of `board`
    left: number;
    // The tiles still to come, one bit each
    unplaced: number;
    mode: number;
}

// Calls `onPlaced` for every tile that can be placed next without breaking the condition
const placeNext = (
    engine: PcFinderEngine, tiling: Tile[], h: number, { board, left, unplaced, mode }: PlacingState,
    onPlaced: (piece: Piece, next: PlacingState) => void,
): void => {
    const rowAt: number[] = [];
    let height = 0;
    for (let y = 0; y < h; y += 1) {
        rowAt[y] = height;
        if ((left >> y) & 1) height += 1;
    }
    for (let k = 0; k < tiling.length; k += 1) {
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
        // Every row left has an empty cell, so a tile still to come
        let nextLeft = 0;
        for (let other = 0; other < tiling.length; other += 1) {
            if ((rest >> other) & 1) nextLeft |= tiling[other].rows;
        }
        onPlaced(tile.piece, { board: placed.rows, left: nextLeft, unplaced: rest, mode: placed.mode });
    }
};

const startOf = (engine: PcFinderEngine, rows: number[], pieces: number): PlacingState => (
    { board: rows, left: (1 << rows.length) - 1, unplaced: (1 << pieces) - 1, mode: engine.initialMode }
);

// Whether each queue clears the board, up to 32 empty cells and no filled row. Not `complete` when a limit stopped the
// tilings: a queue judged true still clears then, the others are open.
// Throws PC_FINDER_TIMEOUT at the engine's deadline
export const judgeByTilings = (
    engine: PcFinderEngine, rows: number[], hold: number, queues: Piece[][],
    limits: PcFinderTilingLimits = PC_FINDER_TILING_LIMITS,
): { verdicts: boolean[]; complete: boolean } => {
    const need = emptyCellsOf(rows) / 4;
    const useHold = engine.rules.hold;
    const tree = new OrderTree(limits.nodes);

    // The orders the tiling can be placed in that meet the condition
    const addOrders = (tiling: Tile[]): void => {
        const known: number[][][] = [];
        const ordersFrom = (state: PlacingState): number[] => {
            const { unplaced, mode } = state;
            if (unplaced === 0) return engine.isMet(mode) ? [0] : [];
            if (known[mode] === undefined) known[mode] = [];
            if (known[mode][unplaced] !== undefined) return known[mode][unplaced];
            const orders: number[] = [];
            known[mode][unplaced] = orders;
            placeNext(engine, tiling, rows.length, state, (piece, next) => {
                for (const order of ordersFrom(next)) orders.push(order * 8 + piece);
            });
            return orders;
        };
        for (const order of ordersFrom(startOf(engine, rows, need))) tree.add(order, need);
    };

    let complete = true;
    try {
        eachTiling(engine, rows, hold, queues, limits.tilings, addOrders);
    } catch (error) {
        if (error !== TILING_LIMIT_REACHED) throw error;
        complete = false;
    }
    const startHold = useHold ? hold : 0;
    return { complete, verdicts: queues.map(draws => tree.plays(0, startHold, draws, 0, useHold, need)) };
};

export interface PcFinderTilingSolution {
    // As PcFinderEngine.enumerate names it, and the ids of its placements
    id: string;
    placements: number[];
    // Index of the first queue that reaches it, and how many do
    firstQueue: number;
    queueCount: number;
    hasEarlyPc: boolean;
    // The queues that reach it, only when asked for
    queues: number[];
}

// Every solution of the queues in the order they first reach one (those of the same queue in no particular order).
// null when there are more than `maxSolutions`, or when a limit or the engine's deadline came first.
// Same boards as judgeByTilings
export const listByTilings = (
    engine: PcFinderEngine, rows: number[], hold: number, queues: Piece[][],
    options: { maxSolutions: number; withQueues: boolean }, limits: PcFinderListingLimits = PC_FINDER_LISTING_LIMITS,
): PcFinderTilingSolution[] | null => {
    const need = emptyCellsOf(rows) / 4;
    const useHold = engine.rules.hold;
    const tree = new OrderTree(limits.nodes);
    const builds = new SolutionLists(limits.entries);
    // The placements of the tilings that can be placed in some order
    const tilings: number[][] = [];

    // As in judgeByTilings, and each order (from bit 1) tells in bit 0 whether it empties the board on the way
    const addOrders = (tiling: Tile[]): void => {
        const known: (Set<number> | undefined)[] = [];
        const ordersFrom = (state: PlacingState, early: number): Iterable<number> => {
            const { unplaced, mode } = state;
            if (unplaced === 0) return engine.isMet(mode) ? [early] : [];
            const key = (mode * 2 + early) * 256 + unplaced;
            const cached = known[key];
            if (cached !== undefined) return cached;
            // Two tiles of the same piece give the same order either way round
            const orders = new Set<number>();
            known[key] = orders;
            placeNext(engine, tiling, rows.length, state, (piece, next) => {
                const emptied = next.board.length > 0 && next.board.every(row => row === 0);
                for (const order of ordersFrom(next, emptied ? 1 : early)) {
                    orders.add((((order >> 1) * 8 + piece) << 1) | (order & 1));
                }
            });
            return orders;
        };
        let added = false;
        for (const order of ordersFrom(startOf(engine, rows, need), 0)) {
            added = true;
            builds.add(tree.add(order >> 1, need), tilings.length, (order & 1) === 1);
        }
        if (added) tilings.push(tiling.map(({ piece, cells }) => pcFinderPlacementId(piece, cells)));
    };

    const reached: PcFinderTilingSolution[] = [];
    const solutionOf: (PcFinderTilingSolution | undefined)[] = [];
    const lastQueue: number[] = [];
    const reach = (tiling: number, hasEarlyPc: boolean, queue: number): void => {
        let solution = solutionOf[tiling];
        if (solution === undefined) {
            if (options.maxSolutions <= reached.length) throw TILING_LIMIT_REACHED;
            const placements = tilings[tiling];
            solution = {
                placements, id: pcFinderSolutionId(placements), firstQueue: queue, queueCount: 0, hasEarlyPc: false,
                queues: [],
            };
            solutionOf[tiling] = solution;
            reached.push(solution);
        }
        if (hasEarlyPc) solution.hasEarlyPc = true;
        // Once per queue however many orders reach it
        if (lastQueue[tiling] === queue) return;
        lastQueue[tiling] = queue;
        solution.queueCount += 1;
        if (options.withQueues) solution.queues.push(queue);
    };

    try {
        eachTiling(engine, rows, hold, queues, limits.tilings, addOrders);
        const startHold = useHold ? hold : 0;
        queues.forEach((draws, queue) => {
            if ((queue & 63) === 0) checkTime(engine);
            tree.eachPlayed(startHold, draws, useHold, need, (leaf) => {
                builds.each(leaf, (tiling, early) => reach(tiling, early, queue));
            });
        });
    } catch (error) {
        if (error !== TILING_LIMIT_REACHED && error !== PC_FINDER_TIMEOUT) throw error;
        return null;
    }
    return reached;
};

// One queue is quickest to search, and so is a board too tall, too open or with too many kinds of piece sets to tile
export const usesTilings = (
    rows: number[], hold: number, queues: Piece[][], useHold: boolean, queuesPerSet: number = 0,
): boolean => {
    const need = emptyCellsOf(rows) / 4;
    if (queues.length <= 1 || TILING_MAX_LINES < rows.length || PC_FINDER_RATE_MAX_PIECES < need) return false;
    const { size } = pieceSetsOf(queues, hold, useHold, need);
    return size <= TILING_MAX_PIECE_SETS && size * queuesPerSet <= queues.length;
};
