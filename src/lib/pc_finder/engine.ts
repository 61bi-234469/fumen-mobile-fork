// Perfect-clear search engine: an independent implementation. Kick tables and piece shapes come
// straight from the app's own modules so they cannot drift from the editor.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import { testLeftRotation, testRightRotation } from '../srs';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../srs_plus';
import { PcFinderHoldUse, PcFinderRotationSystem, PcFinderStep } from './types';

export interface PcFinderRules {
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
    hold: boolean;
}

export interface PcFinderLimits {
    // Number of memoised states, not array slots
    memoLimit: number;
    suffixLimit: number;
    // Visited states of one queue during enumeration
    seenLimit: number;
}

export const PC_FINDER_SUFFIX_LIMIT = 131072;
export const PC_FINDER_SEEN_LIMIT = 1000000;

export const PC_FINDER_TIMEOUT = new Error('pc finder: time limit');
export const PC_FINDER_MEMORY = new Error('pc finder: memory limit');

export const PC_FINDER_PIECES: Piece[] = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];
const FULL = 1023;
const WIDTH = 10;
const MAX_H = 6;
const MAX_ROWS = MAX_H + 5;

const SHAPES: number[][][] = [];
for (const piece of PC_FINDER_PIECES) {
    SHAPES[piece] = [];
    for (let rot = 0; rot < 4; rot += 1) {
        const flat: number[] = [];
        for (const [x, y] of getBlocks(piece, rot as Rotation)) flat.push(x + 0, y + 0);
        SHAPES[piece][rot] = flat;
    }
}

export interface PcFinderKick { toRot: number; offsets: number[][]; }

// Order per pose: clockwise, counter-clockwise, then 180 (SRS+ with 180 enabled only)
export const buildPcFinderKicks = (system: PcFinderRotationSystem, use180: boolean): PcFinderKick[][][] => {
    const table: PcFinderKick[][][] = [];
    for (const piece of PC_FINDER_PIECES) {
        table[piece] = [];
        for (let rot = 0; rot < 4; rot += 1) {
            const right = system === 'srsPlus'
                ? testRightRotationSrsPlus(piece, rot as Rotation) : testRightRotation(piece, rot as Rotation);
            const left = system === 'srsPlus'
                ? testLeftRotationSrsPlus(piece, rot as Rotation) : testLeftRotation(piece, rot as Rotation);
            const kicks: PcFinderKick[] = [
                { toRot: right.rotation, offsets: right.test },
                { toRot: left.rotation, offsets: left.test },
            ];
            if (system === 'srsPlus' && use180) {
                const half = test180Rotation(piece, rot as Rotation);
                kicks.push({ toRot: half.rotation, offsets: half.test });
            }
            table[piece][rot] = kicks;
        }
    }
    return table;
};

const POPCOUNT = new Uint8Array(1024);
for (let i = 1; i < 1024; i += 1) POPCOUNT[i] = POPCOUNT[i >> 1] + (i & 1);

export interface PcFinderPlacement {
    piece: Piece;
    // One pose that produces these cells (the first one found); enough to rebuild the page
    rotation: Rotation;
    x: number;
    y: number;
    // Four cell ids (row * 10 + column, current coordinates) sorted and packed 6 bits each
    cellsKey: number;
    rowsAfter: number[];
    cleared: number;
    // The board is empty after this placement
    empty: boolean;
    // Passes the column-wall parity check
    viable: boolean;
    order: number;
}

export const pcFinderCellsOf = (p: PcFinderPlacement): number[] => {
    const key = p.cellsKey;
    return [Math.floor(key / 262144), Math.floor(key / 4096) % 64, Math.floor(key / 64) % 64, key % 64];
};

const wallParityOk = (rows: number[], h: number): boolean => {
    let acc = 0;
    for (let x = 0; x < WIDTH; x += 1) {
        for (let r = 0; r < h; r += 1) if (!((rows[r] >> x) & 1)) acc += 1;
        if (x === WIDTH - 1) break;
        let wall = true;
        for (let r = 0; r < h; r += 1) {
            if (!((rows[r] >> x) & 1) && !((rows[r] >> (x + 1)) & 1)) { wall = false; break; }
        }
        // No piece can ever straddle this column boundary (line clears keep cells in their row)
        if (wall && acc % 4 !== 0) return false;
    }
    return acc % 4 === 0;
};

// Open-addressing map from a pair of doubles to a small positive integer; far smaller than Map
class PairMap {
    private a: Float64Array;
    private b: Float64Array;
    private v: Int8Array;
    private mask: number;
    size = 0;

    constructor(bits: number = 12) {
        this.a = new Float64Array(1 << bits);
        this.b = new Float64Array(1 << bits);
        this.v = new Int8Array(1 << bits);
        this.mask = (1 << bits) - 1;
    }

    private slot(a: number, b: number): number {
        let hash = (a >>> 0) ^ Math.imul((a / 4294967296) >>> 0, 0x9E3779B1)
            ^ Math.imul(b >>> 0, 0x85EBCA6B) ^ Math.imul((b / 4294967296) >>> 0, 0xC2B2AE35);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        hash ^= hash >>> 13;
        let index = hash & this.mask;
        while (this.v[index] !== 0 && (this.a[index] !== a || this.b[index] !== b)) index = (index + 1) & this.mask;
        return index;
    }

    get(a: number, b: number): number {
        return this.v[this.slot(a, b)];
    }

    set(a: number, b: number, value: number): void {
        if ((this.size + 1) * 2 > this.mask + 1) this.grow();
        const index = this.slot(a, b);
        if (this.v[index] === 0) { this.size += 1; this.a[index] = a; this.b[index] = b; }
        this.v[index] = value;
    }

    private grow(): void {
        const a = this.a;
        const b = this.b;
        const v = this.v;
        const length = (this.mask + 1) * 2;
        this.a = new Float64Array(length);
        this.b = new Float64Array(length);
        this.v = new Int8Array(length);
        this.mask = length - 1;
        this.size = 0;
        for (let i = 0; i < v.length; i += 1) if (v[i] !== 0) this.set(a[i], b[i], v[i]);
    }
}

export interface PcFinderFound {
    // Sorted placement ids in tracked coordinates
    id: string;
    steps: PcFinderStep[];
    // The board became empty before the last line was cleared
    earlyPc: boolean;
}

interface Transition { piece: Piece; nextHold: number; nextI: number; hold: PcFinderHoldUse; }

const solutionId = (placed: number[]): string => (
    placed.slice().sort((a, b) => a - b).map(value => value.toString(36)).join('.')
);

export class PcFinderEngine {
    private readonly kicks: PcFinderKick[][][];
    private readonly memo = new PairMap();
    private readonly suffixIntern = new Map<string, number>();
    private readonly free = new Int32Array(4 * MAX_ROWS);
    private readonly reach = new Int32Array(4 * MAX_ROWS);
    private readonly maxDy: number[][] = [];
    private solveCalls = 0;
    // Time after which the search throws PC_FINDER_TIMEOUT. The clock is injected so tests can drive it
    deadline = Infinity;
    now: () => number = Date.now;

    constructor(readonly rules: PcFinderRules, private readonly limits: PcFinderLimits) {
        this.kicks = buildPcFinderKicks(rules.rotationSystem, rules.use180);
        for (const piece of PC_FINDER_PIECES) {
            this.maxDy[piece] = SHAPES[piece].map(shape => Math.max(shape[1], shape[3], shape[5], shape[7]));
        }
    }

    get memoSize(): number {
        return this.memo.size;
    }

    // Every resting placement of `piece` that lies inside the bottom `h` rows.
    // Reachability is flooded one board row at a time: bit (x + 2) of a row mask is the pose at column x.
    placements(rows: number[], h: number, piece: Piece): PcFinderPlacement[] {
        const H = h + 5;               // row index yi = y + 2; the top index is the open-air row y = h + 2
        const top = H - 1;
        const free = this.free;
        const reach = this.reach;
        const shapes = SHAPES[piece];
        for (let rot = 0; rot < 4; rot += 1) {
            const shape = shapes[rot];
            for (let yi = 0; yi < H; yi += 1) {
                let mask = 0x3FFF;
                for (let k = 0; k < 8; k += 2) {
                    const cy = yi - 2 + shape[k + 1];
                    const empty = cy < 0 ? 0 : cy >= h ? FULL : (~rows[cy]) & FULL;
                    mask &= empty << (2 - shape[k]);
                }
                const i = rot * H + yi;
                free[i] = mask & 0x3FFF;
                reach[i] = 0;
            }
        }

        if (this.rules.softdrop) {
            // Rows >= h are empty, so every pose in the open-air row is reachable from the spawn
            for (let rot = 0; rot < 4; rot += 1) reach[rot * H + top] = free[rot * H + top];
            const kicks = this.kicks[piece];
            // The move/drop sweep is complete in one top-down pass, so only kick growth needs another round
            let changed = true;
            while (changed) {
                changed = false;
                for (let rot = 0; rot < 4; rot += 1) {
                    for (let yi = top; yi >= 0; yi -= 1) {
                        const i = rot * H + yi;
                        let m = reach[i];
                        if (m === 0) continue;
                        const f = free[i];
                        let prev = 0;
                        do { prev = m; m |= ((m << 1) | (m >> 1)) & f; } while (m !== prev);
                        reach[i] = m;
                        if (yi > 0) reach[i - 1] |= m & free[i - 1];
                    }
                }
                for (let rot = 0; rot < 4; rot += 1) {
                    for (let yi = 0; yi < H; yi += 1) {
                        const source = reach[rot * H + yi];
                        if (source === 0) continue;
                        for (const kick of kicks[rot]) {
                            let remaining = source;
                            const offsets = kick.offsets;
                            for (let k = 0; k < offsets.length; k += 1) {
                                const dx = offsets[k][0];
                                const ty = yi + offsets[k][1];
                                if (ty < 0) continue;
                                const success = (dx >= 0 ? remaining << dx : remaining >> -dx)
                                    & free[kick.toRot * H + (ty > top ? top : ty)];
                                if (success === 0) continue;
                                if (ty < top) {
                                    const target = kick.toRot * H + ty;
                                    if (success & ~reach[target]) { reach[target] |= success; changed = true; }
                                }
                                // The first candidate that fits is the only one the game takes
                                remaining &= ~(dx >= 0 ? success >> dx : success << -dx);
                                if (remaining === 0) break;
                            }
                        }
                    }
                }
            }
        }

        const result: PcFinderPlacement[] = [];
        for (let rot = 0; rot < 4; rot += 1) {
            const shape = shapes[rot];
            let falling = this.rules.softdrop ? 0 : free[rot * H + top];
            for (let yi = top; yi >= 0; yi -= 1) {
                const i = rot * H + yi;
                const below = yi > 0 ? free[i - 1] : 0;
                // Hard drop only: move and rotate before falling, then drop straight down
                let rest = (this.rules.softdrop ? reach[i] : falling) & ~below;
                falling &= below;
                const y = yi - 2;
                if (rest === 0 || y + this.maxDy[piece][rot] >= h) continue;
                while (rest !== 0) {
                    const bit = rest & -rest;
                    rest ^= bit;
                    const x = 29 - Math.clz32(bit);  // bit index - 2
                    let c0 = (y + shape[1]) * WIDTH + x + shape[0];
                    let c1 = (y + shape[3]) * WIDTH + x + shape[2];
                    let c2 = (y + shape[5]) * WIDTH + x + shape[4];
                    let c3 = (y + shape[7]) * WIDTH + x + shape[6];
                    let t = 0;
                    if (c0 > c1) { t = c0; c0 = c1; c1 = t; }
                    if (c2 > c3) { t = c2; c2 = c3; c3 = t; }
                    if (c0 > c2) { t = c0; c0 = c2; c2 = t; }
                    if (c1 > c3) { t = c1; c1 = c3; c3 = t; }
                    if (c1 > c2) { t = c1; c1 = c2; c2 = t; }
                    const cellsKey = ((c0 * 64 + c1) * 64 + c2) * 64 + c3;
                    let known = false;
                    for (let n = 0; n < result.length; n += 1) {
                        if (result[n].cellsKey === cellsKey) { known = true; break; }
                    }
                    if (known) continue;
                    const rowsAfter: number[] = [];
                    let empty = true;
                    let rowSum = 0;
                    for (let r = 0; r < h; r += 1) {
                        let row = rows[r];
                        if (Math.floor(c0 / WIDTH) === r) { row |= 1 << (c0 % WIDTH); rowSum += r; }
                        if (Math.floor(c1 / WIDTH) === r) { row |= 1 << (c1 % WIDTH); rowSum += r; }
                        if (Math.floor(c2 / WIDTH) === r) { row |= 1 << (c2 % WIDTH); rowSum += r; }
                        if (Math.floor(c3 / WIDTH) === r) { row |= 1 << (c3 % WIDTH); rowSum += r; }
                        if (row !== FULL) { rowsAfter.push(row); if (row !== 0) empty = false; }
                    }
                    const cleared = h - rowsAfter.length;
                    result.push({
                        piece,
                        x,
                        y,
                        cellsKey,
                        rowsAfter,
                        cleared,
                        empty,
                        rotation: rot as Rotation,
                        viable: wallParityOk(rowsAfter, rowsAfter.length),
                        order: rowSum - cleared * 16,
                    });
                }
            }
        }
        // Low and line-clearing placements first; the tie-break keeps the order deterministic
        result.sort((p, q) => p.order - q.order || p.cellsKey - q.cellsKey);
        return result;
    }

    private internSuffixes(draws: Piece[]): number[] {
        const ids: number[] = [];
        let text = '';
        for (let i = draws.length; i >= 0; i -= 1) {
            if (i < draws.length) text = draws[i] + text;
            let id = this.suffixIntern.get(text);
            if (id === undefined) {
                // The id must fit the 17 bits the memo key gives it
                if (this.suffixIntern.size >= this.limits.suffixLimit) throw PC_FINDER_MEMORY;
                id = this.suffixIntern.size;
                this.suffixIntern.set(text, id);
            }
            ids[i] = id;
        }
        return ids;
    }

    // Whether the remaining draws (from index i) can clear the bottom h rows
    private solve(rows: number[], h: number, hold: number, draws: Piece[], suffixIds: number[], i: number): boolean {
        if (h === 0) return true;
        this.solveCalls += 1;
        if ((this.solveCalls & 2047) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
        let lo = 0;
        for (let r = Math.min(h, 3) - 1; r >= 0; r -= 1) lo = lo * 1024 + rows[r];
        let hi = 0;
        for (let r = h - 1; r >= 3; r -= 1) hi = hi * 1024 + rows[r];
        let keySuffix = suffixIds[i];
        let keyHold = hold;
        if (hold !== 0 && i < draws.length) {
            // (hold A, current B) and (hold B, current A) offer the same two pieces and the same continuations
            const current = draws[i];
            keySuffix = suffixIds[i + 1];
            keyHold = hold < current ? hold : current;
            hi += (hold < current ? current : hold) * 1073741824;
        }
        // 17 bits of suffix id, 3 of hold, 3 of height and 30 of rows stay below 2^53
        const keyA = ((keySuffix * 8 + keyHold) * 8 + h) * 1073741824 + lo;
        const cached = this.memo.get(keyA, hi);
        if (cached !== 0) return cached === 2;

        let filledCells = 0;
        for (let r = 0; r < h; r += 1) filledCells += POPCOUNT[rows[r]];
        const need = (h * WIDTH - filledCells) / 4;
        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        let result = false;
        if (available >= need) {
            for (const transition of this.transitions(hold, draws, i)) {
                if (this.tryPiece(rows, h, transition, draws, suffixIds)) { result = true; break; }
            }
        }
        // Only finished states are stored, so an interrupted search never records a wrong answer
        if (this.memo.size >= this.limits.memoLimit) throw PC_FINDER_MEMORY;
        this.memo.set(keyA, hi, result ? 2 : 1);
        return result;
    }

    // Order: place the current piece, swap with hold, stock into an empty hold, place the last held piece
    private transitions(hold: number, draws: Piece[], i: number): Transition[] {
        const result: Transition[] = [];
        const len = draws.length;
        if (i < len) result.push({ piece: draws[i], nextHold: hold, nextI: i + 1, hold: 'none' });
        if (!this.rules.hold) return result;
        if (hold !== 0) {
            if (i >= len) {
                result.push({ piece: hold, nextHold: 0, nextI: i, hold: 'last' });
            } else if (hold !== draws[i]) {
                result.push({ piece: hold, nextHold: draws[i], nextI: i + 1, hold: 'swap' });
            }
        } else if (i + 1 < len) {
            result.push({ piece: draws[i + 1], nextHold: draws[i], nextI: i + 2, hold: 'stock' });
        }
        return result;
    }

    private tryPiece(rows: number[], h: number, transition: Transition, draws: Piece[], suffixIds: number[]): boolean {
        for (const p of this.placements(rows, h, transition.piece)) {
            if (!p.viable) continue;
            if (this.solve(p.rowsAfter, h - p.cleared, transition.nextHold, draws, suffixIds, transition.nextI)) {
                return true;
            }
        }
        return false;
    }

    private startHold(hold: number): number {
        // Without hold the initial hold piece is ignored
        return this.rules.hold ? hold : 0;
    }

    // Whether this queue can clear the bottom h rows. Throws PC_FINDER_TIMEOUT / PC_FINDER_MEMORY when cut short
    canClear(rows: number[], h: number, hold: number, draws: Piece[]): boolean {
        return this.solve(rows, h, this.startHold(hold), draws, this.internSuffixes(draws), 0);
    }

    // One sequence for a queue that canClear accepted: at every state the first transition, and the first
    // placement in it, whose continuation succeeds. Walks real states, so hold use stays in the steps.
    witness(rows: number[], h: number, hold: number, draws: Piece[]): PcFinderFound {
        const suffixIds = this.internSuffixes(draws);
        let curRows = rows.slice(0, h);
        let curH = h;
        let curHold = this.startHold(hold);
        let i = 0;
        let map: number[] = [];
        for (let r = 0; r < h; r += 1) map.push(r);
        const placed: number[] = [];
        const steps: PcFinderStep[] = [];
        let earlyPc = false;
        while (curH > 0) {
            let taken: { p: PcFinderPlacement; transition: Transition } | undefined;
            for (const transition of this.transitions(curHold, draws, i)) {
                for (const p of this.placements(curRows, curH, transition.piece)) {
                    if (!p.viable) continue;
                    const nextH = curH - p.cleared;
                    if (this.solve(p.rowsAfter, nextH, transition.nextHold, draws, suffixIds, transition.nextI)) {
                        taken = { p, transition };
                        break;
                    }
                }
                if (taken !== undefined) break;
            }
            if (taken === undefined) throw new Error('pc finder: no sequence for a queue reported as clearable');
            const { p, transition } = taken;
            const tracked = this.track(p, curRows, curH, map);
            placed.push(tracked.id);
            steps.push({
                piece: p.piece, rotation: p.rotation, x: p.x, y: p.y,
                cells: tracked.cells, hold: transition.hold, cleared: p.cleared,
            });
            if (p.empty && p.rowsAfter.length > 0) earlyPc = true;
            map = tracked.nextMap;
            curRows = p.rowsAfter;
            curH -= p.cleared;
            curHold = transition.nextHold;
            i = transition.nextI;
        }
        return { steps, earlyPc, id: solutionId(placed) };
    }

    private track(
        p: PcFinderPlacement, rows: number[], h: number, map: number[],
    ): { id: number; cells: number[]; nextMap: number[] } {
        const cells = pcFinderCellsOf(p);
        const tracked = cells.map(cell => map[Math.floor(cell / WIDTH)] * WIDTH + cell % WIDTH).sort((a, b) => a - b);
        let id = p.piece;
        for (const cell of tracked) id = id * 64 + cell;
        let nextMap = map;
        if (p.cleared > 0) {
            const placedRows = rows.slice(0, h);
            for (const cell of cells) placedRows[Math.floor(cell / WIDTH)] |= 1 << (cell % WIDTH);
            nextMap = map.filter((_, r) => placedRows[r] !== FULL);
        }
        return { id, nextMap, cells: tracked };
    }

    // Every solution of one queue. `onSolution` is called each time a sequence completes (the same solution
    // can arrive more than once, with or without an early perfect clear); returning true stops the walk.
    // Returns false when stopped by the callback. Throws PC_FINDER_TIMEOUT / PC_FINDER_MEMORY when cut short.
    enumerate(
        rows: number[], h: number, hold: number, draws: Piece[],
        onSolution: (id: string, earlyPc: boolean, steps: () => PcFinderStep[]) => boolean | void,
    ): boolean {
        const suffixIds = this.internSuffixes(draws);
        const seen = new Set<string>();
        const rowMap: number[] = [];
        for (let r = 0; r < h; r += 1) rowMap.push(r);
        const placed: number[] = [];
        const path: PcFinderStep[] = [];
        let stopped = false;
        let counter = 0;
        const visit = (
            curRows: number[], curH: number, curHold: number, i: number, map: number[], earlyPc: boolean,
        ): void => {
            if (stopped) return;
            counter += 1;
            if ((counter & 255) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
            if (curH === 0) {
                if (onSolution(solutionId(placed), earlyPc, () => path.map(step => ({ ...step }))) === true) {
                    stopped = true;
                }
                return;
            }
            // Whether the board was emptied on the way is part of the state: paths that differ only in
            // that must both be walked, or the early-PC mark of a solution is lost
            const stateKey = `${suffixIds[i]}|${curHold}|${earlyPc ? 1 : 0}|${solutionId(placed)}`;
            if (seen.has(stateKey)) return;
            if (seen.size >= this.limits.seenLimit) throw PC_FINDER_MEMORY;
            seen.add(stateKey);
            for (const transition of this.transitions(curHold, draws, i)) {
                for (const p of this.placements(curRows, curH, transition.piece)) {
                    if (stopped) return;
                    if (!p.viable) continue;
                    const nextH = curH - p.cleared;
                    if (!this.solve(p.rowsAfter, nextH, transition.nextHold, draws, suffixIds, transition.nextI)) {
                        continue;
                    }
                    const tracked = this.track(p, curRows, curH, map);
                    placed.push(tracked.id);
                    path.push({
                        piece: p.piece, rotation: p.rotation, x: p.x, y: p.y,
                        cells: tracked.cells, hold: transition.hold, cleared: p.cleared,
                    });
                    visit(
                        p.rowsAfter, nextH, transition.nextHold, transition.nextI, tracked.nextMap,
                        earlyPc || (p.empty && nextH > 0),
                    );
                    placed.pop();
                    path.pop();
                }
            }
        };
        visit(rows.slice(0, h), h, this.startHold(hold), 0, rowMap, false);
        return !stopped;
    }
}
