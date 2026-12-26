// The shape graph of a Congruent run: a state is the set of shape cells filled so far, whatever pieces filled
// them. With the origin board and the filled cells fixed, the board after the clears is the same whatever the
// order, so the walker of engine.ts judges a queue on it exactly as on a setup's subset graph. Every edge places
// a tetromino on the diagram (tracked) cells, whole or split by rows cleared before it, so a path to the goal is
// the build of one congruent setup, and a queue builds some congruent setup exactly when it walks this graph to
// the goal.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import { CoverBoard, CoverLanding, coverCellsKey } from './board';
import { CoverEdge, CoverStateGraph } from './engine';
import { coverFullRows, coverPieceRows } from './split_rows';
import {
    COVER_FULL_ROW, COVER_HEIGHT, COVER_MEMORY, COVER_TIMEOUT, COVER_WIDTH, CoverPlacement,
} from './types';

const PIECES: Piece[] = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];
// Cells are bits of two words, 24 each, so a key hi * 2^24 + lo stays an exact number
const WORD = 24;
const WORD_SPAN = 1 << WORD;
export const COVER_SHAPE_MAX_CELLS = 2 * WORD;
// Budget units of an entry of the typed state table and of the split memo (a Map)
const TABLE_ENTRY_UNITS = 0.25;
const MEMO_ENTRY_UNITS = 0.5;

// Memory kept by the preparation of a run and its deadline, shared by every graph of the run. A unit is about
// 100 bytes: a state or an edge is one, a table entry a fraction
export class CoverPrepareBudget {
    used = 0;
    private ticks = 0;

    constructor(
        private readonly limit: number,
        private readonly deadline: number,
        private readonly now: () => number,
    ) {}

    // Units kept from now on; also a step of work
    hold(units: number): void {
        this.used += units;
        if (this.used > this.limit) throw COVER_MEMORY;
        this.tick(1);
    }

    // Room for each of `count` parts in turn, up to this share of the limit in all: a part may keep an equal part
    // of what is left when it first asks, so an early one cannot use up the room of the ones after it
    shares(share: number, count: number): (part: number) => boolean {
        const total = this.limit * share;
        const ends: number[] = [];
        return (part) => {
            if (ends[part] === undefined) ends[part] = this.used + (total - this.used) / (count - part);
            return this.used <= ends[part] && this.used <= total;
        };
    }

    tick(steps: number): void {
        this.ticks += steps;
        if (this.ticks >= 256) {
            this.ticks = 0;
            if (this.now() > this.deadline) throw COVER_TIMEOUT;
        }
    }
}

// The fixed tetrominoes: the distinct cell shapes of each piece as [dx, dy], the first one the lowest cell
// (lowest row, then leftmost), which is the cell with the smallest tracked id
const FIXED: { piece: Piece; cells: number[][] }[] = [];
for (const piece of PIECES) {
    const seen = new Set<string>();
    for (let rot = 0; rot < 4; rot += 1) {
        const blocks = getBlocks(piece, rot as Rotation)
            .map(([x, y]) => [x, y])
            .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const [ax, ay] = blocks[0];
        const cells = blocks.map(([x, y]) => [x - ax, y - ay]);
        const key = cells.map(cell => cell.join(',')).join(';');
        if (!seen.has(key)) {
            seen.add(key);
            FIXED.push({ piece, cells });
        }
    }
}

export interface CoverShapeTile {
    piece: Piece;
    // Tracked cells, ascending
    cells: number[];
    lo: number;
    hi: number;
    // Tracked rows it touches and its cells in each, as column bits
    rows: number[];
    rowBits: number[];
}

const bitOf = (index: number): { lo: number; hi: number } => (
    index < WORD ? { lo: 1 << index, hi: 0 } : { lo: 0, hi: 1 << (index - WORD) }
);

const lowestIndex = (lo: number, hi: number): number => (
    lo !== 0 ? 31 - Math.clz32(lo & -lo) : WORD + 31 - Math.clz32(hi & -hi)
);

export const coverShapeKey = (lo: number, hi: number): number => hi * WORD_SPAN + lo;

// The cells of a shape numbered in tracked order, with every tetromino that fits inside it, those split by rows
// that fill up included
export class CoverShapeIndex {
    readonly indexOf = new Int32Array(COVER_WIDTH * COVER_HEIGHT).fill(-1);
    // Per cell index, the tiles whose lowest cell it is
    readonly anchored: CoverShapeTile[][] = [];
    // Tracked row and column bit of each cell index
    readonly rowOf: Int32Array;
    readonly bitOfColumn: Int32Array;
    readonly fullLo: number;
    readonly fullHi: number;
    // Tracked rows that are full once the shape is
    readonly fullRows: boolean[];

    // `cells`: tracked ids, ascending, all in rows 0-22, at most COVER_SHAPE_MAX_CELLS
    constructor(readonly cells: number[], baseRows: number[]) {
        let fullLo = 0;
        let fullHi = 0;
        cells.forEach((cell, index) => {
            this.indexOf[cell] = index;
            const bit = bitOf(index);
            fullLo |= bit.lo;
            fullHi |= bit.hi;
        });
        this.fullLo = fullLo;
        this.fullHi = fullHi;
        this.fullRows = coverFullRows(baseRows, cells);
        this.rowOf = Int32Array.from(cells, cell => Math.floor(cell / COVER_WIDTH));
        this.bitOfColumn = Int32Array.from(cells, cell => 1 << (cell % COVER_WIDTH));
        cells.forEach((cell) => {
            const x0 = cell % COVER_WIDTH;
            const y0 = Math.floor(cell / COVER_WIDTH);
            const tiles: CoverShapeTile[] = [];
            for (const fixed of FIXED) {
                for (const rows of coverPieceRows(y0, fixed.cells[3][1] + 1, this.fullRows)) {
                    const tileCells: number[] = [];
                    const rowBits: number[] = rows.map(() => 0);
                    let lo = 0;
                    let hi = 0;
                    for (const [dx, dy] of fixed.cells) {
                        const x = x0 + dx;
                        if (x < 0 || x >= COVER_WIDTH) break;
                        const index = this.indexOf[rows[dy] * COVER_WIDTH + x];
                        if (index < 0) break;
                        tileCells.push(rows[dy] * COVER_WIDTH + x);
                        rowBits[dy] |= 1 << x;
                        const bit = bitOf(index);
                        lo |= bit.lo;
                        hi |= bit.hi;
                    }
                    if (tileCells.length === 4) {
                        tiles.push({
                            lo, hi, rows, rowBits, piece: fixed.piece, cells: tileCells.sort((a, b) => a - b),
                        });
                    }
                }
            }
            this.anchored.push(tiles);
        });
    }

    // The tile of `piece` on exactly these cell indices, if they form one
    tileOf(piece: Piece, indices: number[]): CoverShapeTile | undefined {
        let lo = 0;
        let hi = 0;
        let lowest = indices[0];
        for (const index of indices) {
            const bit = bitOf(index);
            lo |= bit.lo;
            hi |= bit.hi;
            if (index < lowest) lowest = index;
        }
        return this.anchored[lowest].find(tile => tile.piece === piece && tile.lo === lo && tile.hi === hi);
    }
}

// Whether the cells left (a subset of the shape) can be split into tetrominoes. Remembers every set it decides
export class CoverTiler {
    private readonly memo = new Map<number, boolean>();
    private readonly rows = new Int32Array(COVER_HEIGHT);

    constructor(private readonly shape: CoverShapeIndex, private readonly budget: CoverPrepareBudget) {}

    tileable(lo: number, hi: number): boolean {
        if (lo === 0 && hi === 0) return true;
        return this.componentsFit(lo, hi) && this.split(lo, hi);
    }

    // Every connected part of the cells has a multiple of four cells, cells with only full rows between them
    // counted as neighbours: a split piece joins them. Flooded a row at a time on bit masks
    private componentsFit(lo: number, hi: number): boolean {
        const rows = this.rows;
        const { rowOf, bitOfColumn, fullRows } = this.shape;
        rows.fill(0);
        let low = COVER_HEIGHT;
        let high = -1;
        for (let word = 0; word < 2; word += 1) {
            let rest = word === 0 ? lo : hi;
            while (rest !== 0) {
                const bit = rest & -rest;
                rest ^= bit;
                const index = word * WORD + 31 - Math.clz32(bit);
                const r = rowOf[index];
                rows[r] |= bitOfColumn[index];
                if (r < low) low = r;
                if (r > high) high = r;
            }
        }
        this.budget.tick(1);
        const part = this.part;
        for (let start = low; start <= high; start += 1) {
            while (rows[start] !== 0) {
                part.fill(0, low, high + 1);
                part[start] = rows[start] & -rows[start];
                let changed = true;
                while (changed) {
                    changed = false;
                    // The part in the rows next to this one, seen through full rows
                    let near = 0;
                    for (let r = start; r <= high; r += 1) {
                        if (r > start) near = part[r - 1] | (fullRows[r - 1] ? near : 0);
                        let m = part[r] | (near & rows[r]);
                        if (m === 0) continue;
                        let prev = 0;
                        do { prev = m; m |= ((m << 1) | (m >> 1)) & rows[r]; } while (m !== prev);
                        if (m !== part[r]) {
                            part[r] = m;
                            changed = true;
                        }
                    }
                    near = 0;
                    for (let r = high; r >= start; r -= 1) {
                        if (r < high) near = part[r + 1] | (fullRows[r + 1] ? near : 0);
                        let m = part[r] | (near & rows[r]);
                        if (m === 0) continue;
                        let prev = 0;
                        do { prev = m; m |= ((m << 1) | (m >> 1)) & rows[r]; } while (m !== prev);
                        if (m !== part[r]) {
                            part[r] = m;
                            changed = true;
                        }
                    }
                }
                let size = 0;
                for (let r = start; r <= high; r += 1) {
                    for (let bits = part[r]; bits !== 0; bits &= bits - 1) size += 1;
                    rows[r] &= ~part[r];
                }
                if (size % 4 !== 0) return false;
            }
        }
        return true;
    }

    private readonly part = new Int32Array(COVER_HEIGHT);

    private split(lo: number, hi: number): boolean {
        if (lo === 0 && hi === 0) return true;
        const key = coverShapeKey(lo, hi);
        const known = this.memo.get(key);
        if (known !== undefined) return known;
        this.budget.tick(1);
        let result = false;
        for (const tile of this.shape.anchored[lowestIndex(lo, hi)]) {
            if ((tile.lo & ~lo) !== 0 || (tile.hi & ~hi) !== 0) continue;
            if (this.split(lo & ~tile.lo, hi & ~tile.hi)) {
                result = true;
                break;
            }
        }
        this.budget.hold(MEMO_ENTRY_UNITS);
        this.memo.set(key, result);
        return result;
    }
}

// Open-addressing map from a set of cells (two 24-bit words) to a number, about 12 bytes an entry
class CoverShapeTable {
    private lo: Int32Array;
    private hi: Int32Array;
    private value: Int32Array;
    private mask: number;
    size = 0;

    constructor(bits: number = 12) {
        this.lo = new Int32Array(1 << bits);
        this.hi = new Int32Array(1 << bits).fill(-1);
        this.value = new Int32Array(1 << bits);
        this.mask = (1 << bits) - 1;
    }

    private slot(lo: number, hi: number): number {
        let hash = Math.imul(lo, 0x85EBCA6B) ^ Math.imul(hi + 0x9E3779B9, 0xC2B2AE35);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        hash ^= hash >>> 13;
        let index = hash & this.mask;
        while (this.hi[index] !== -1 && (this.lo[index] !== lo || this.hi[index] !== hi)) {
            index = (index + 1) & this.mask;
        }
        return index;
    }

    // `missing` when absent
    get(lo: number, hi: number, missing: number): number {
        const index = this.slot(lo, hi);
        return this.hi[index] === -1 ? missing : this.value[index];
    }

    set(lo: number, hi: number, value: number): void {
        if ((this.size + 1) * 4 > (this.mask + 1) * 3) this.grow();
        const index = this.slot(lo, hi);
        if (this.hi[index] === -1) {
            this.size += 1;
            this.lo[index] = lo;
            this.hi[index] = hi;
        }
        this.value[index] = value;
    }

    private grow(): void {
        const lo = this.lo;
        const hi = this.hi;
        const value = this.value;
        const length = (this.mask + 1) * 2;
        this.lo = new Int32Array(length);
        this.hi = new Int32Array(length).fill(-1);
        this.value = new Int32Array(length);
        this.mask = length - 1;
        this.size = 0;
        for (let i = 0; i < hi.length; i += 1) {
            if (hi[i] !== -1) this.set(lo[i], hi[i], value[i]);
        }
    }
}

export interface CoverShapeGraph extends CoverStateGraph {
    shape: CoverShapeIndex;
    // Filled cells of each state
    lo: number[];
    hi: number[];
    // The placements of the edges; `kept` marks those on some edge left after the goal check, the only
    // placements a buildable congruent setup can use
    placements: CoverPlacement[];
    kept: boolean[];
    // The whole shape cannot be split into tetrominoes
    untileable: boolean;
    // Successor sets dropped because the cells left could not be split
    pruned: number;
}

export interface CoverShapeGraphOptions {
    // Tests only: keep states whose cells left cannot be split
    noPruning?: boolean;
}

// Throws COVER_TIMEOUT / COVER_MEMORY through the budget
export const buildCoverShapeGraph = (
    baseRows: number[], shape: CoverShapeIndex, board: CoverBoard, budget: CoverPrepareBudget,
    options: CoverShapeGraphOptions = {},
): CoverShapeGraph => {
    const pieceCount = shape.cells.length / 4;
    const tiler = new CoverTiler(shape, budget);
    const lo: number[] = [0];
    const hi: number[] = [0];
    const depth: number[] = [0];
    const edges: CoverEdge[][] = [];
    const placements: CoverPlacement[] = [];
    const placementOf = new Map<CoverShapeTile, number>();
    // Filled cells -> state number; DEAD when the cells left cannot be split, LIVE before it is reached
    const DEAD = -1;
    const LIVE = -2;
    const UNKNOWN = -3;
    const stateOf = new CoverShapeTable();
    stateOf.set(0, 0, 0);
    let pruned = 0;
    const untileable = !tiler.tileable(shape.fullLo, shape.fullHi);
    budget.hold(1);
    let goal = -1;

    const tracked: number[] = Array.from({ length: COVER_HEIGHT }, () => 0);
    const rows: number[] = Array.from({ length: COVER_HEIGHT }, () => 0);
    // Tracked row -> screen row, -1 when cleared
    const screenOf: number[] = Array.from({ length: COVER_HEIGHT }, () => -1);
    const screenCells: number[] = [0, 0, 0, 0];
    const wanted: Map<number, CoverShapeTile>[] = [];
    for (const piece of PIECES) wanted[piece] = new Map();

    for (let head = 0; head < lo.length && !untileable; head += 1) {
        const list: CoverEdge[] = [];
        edges.push(list);
        const stateLo = lo[head];
        const stateHi = hi[head];
        if (stateLo === shape.fullLo && stateHi === shape.fullHi) {
            goal = head;
            continue;
        }
        for (let r = 0; r < COVER_HEIGHT; r += 1) tracked[r] = baseRows[r];
        shape.cells.forEach((cell, index) => {
            const set = index < WORD ? (stateLo >> index) & 1 : (stateHi >> (index - WORD)) & 1;
            if (set) tracked[Math.floor(cell / COVER_WIDTH)] |= 1 << (cell % COVER_WIDTH);
        });
        let screen = 0;
        for (let r = 0; r < COVER_HEIGHT; r += 1) {
            if (tracked[r] === COVER_FULL_ROW) {
                screenOf[r] = -1;
                continue;
            }
            rows[screen] = tracked[r];
            screenOf[r] = screen;
            screen += 1;
        }
        for (; screen < COVER_HEIGHT; screen += 1) rows[screen] = 0;

        // Every tile on cells still empty, by piece and screen cells. A tile has a cell in each of its rows,
        // none of them full yet, and once every row between them is cleared it is whole on the screen: the
        // landings of these keys are exactly the placements inside the shape
        for (const piece of PIECES) wanted[piece].clear();
        for (let index = 0; index < shape.cells.length; index += 1) {
            const filled = index < WORD ? (stateLo >> index) & 1 : (stateHi >> (index - WORD)) & 1;
            if (filled) continue;
            for (const tile of shape.anchored[index]) {
                if ((tile.lo & stateLo) !== 0 || (tile.hi & stateHi) !== 0) continue;
                const height = tile.rows.length;
                if (screenOf[tile.rows[height - 1]] - screenOf[tile.rows[0]] !== height - 1) continue;
                const toLo = stateLo | tile.lo;
                const toHi = stateHi | tile.hi;
                let known = stateOf.get(toLo, toHi, UNKNOWN);
                if (known === UNKNOWN) {
                    const live = options.noPruning || tiler.tileable(shape.fullLo & ~toLo, shape.fullHi & ~toHi);
                    known = live ? LIVE : DEAD;
                    if (known === DEAD) pruned += 1;
                    stateOf.set(toLo, toHi, known);
                    budget.hold(TABLE_ENTRY_UNITS);
                }
                if (known === DEAD) continue;
                for (let k = 0; k < 4; k += 1) {
                    const cell = tile.cells[k];
                    screenCells[k] = screenOf[Math.floor(cell / COVER_WIDTH)] * COVER_WIDTH + cell % COVER_WIDTH;
                }
                wanted[tile.piece].set(coverCellsKey(screenCells), tile);
            }
        }

        for (const piece of PIECES) {
            const tiles = wanted[piece];
            if (tiles.size === 0) continue;
            const landings = board.placements(rows, piece, new Set(tiles.keys()));
            landings.forEach((landing: CoverLanding, key: number) => {
                const tile = tiles.get(key)!;
                const toLo = stateLo | tile.lo;
                const toHi = stateHi | tile.hi;
                let to = stateOf.get(toLo, toHi, UNKNOWN);
                if (to < 0) {
                    to = lo.length;
                    lo.push(toLo);
                    hi.push(toHi);
                    depth.push(depth[head] + 1);
                    stateOf.set(toLo, toHi, to);
                }
                let cleared = 0;
                for (let k = 0; k < tile.rows.length; k += 1) {
                    if ((tracked[tile.rows[k]] | tile.rowBits[k]) === COVER_FULL_ROW) cleared += 1;
                }
                let pc = cleared > 0;
                for (let r = 0; pc && r < COVER_HEIGHT; r += 1) {
                    const at = tile.rows.indexOf(r);
                    const row = tracked[r] | (at >= 0 ? tile.rowBits[at] : 0);
                    if (row !== 0 && row !== COVER_FULL_ROW) pc = false;
                }
                let j = placementOf.get(tile);
                if (j === undefined) {
                    j = placements.length;
                    placementOf.set(tile, j);
                    placements.push({ piece, cells: tile.cells });
                }
                list.push({ j, to, landing, cleared, pc, piece, cells: tile.cells });
            });
        }
        budget.hold(1 + list.length);
    }

    const stateCount = lo.length;
    // Only the start state, with no edges, when the shape cannot be split
    while (edges.length < stateCount) edges.push([]);
    const canFinish = new Uint8Array(stateCount);
    const remaining = new Uint8Array(stateCount);
    const kept: boolean[] = placements.map(() => false);
    // Every edge adds four cells, so breadth-first order puts each successor after its predecessors
    for (let state = edges.length - 1; state >= 0; state -= 1) {
        remaining[state] = pieceCount - depth[state];
        if (state === goal) {
            canFinish[state] = 1;
            continue;
        }
        const list = edges[state].filter(edge => canFinish[edge.to] === 1);
        edges[state] = list;
        canFinish[state] = list.length > 0 ? 1 : 0;
        if (canFinish[state]) {
            for (const edge of list) kept[edge.j] = true;
        }
        budget.tick(1);
    }
    return {
        shape, lo, hi, placements, kept, untileable, pruned, stateCount, goal, edges, canFinish, remaining,
        buildable: stateCount > 0 && canFinish[0] === 1,
    };
};
