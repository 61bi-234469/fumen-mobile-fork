// Perfect-clear search engine: an independent implementation. Kick tables and piece shapes come
// straight from the app's own modules so they cannot drift from the editor.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import { testLeftRotation, testRightRotation } from '../srs';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../srs_plus';
import {
    PC_FINDER_NO_CONDITION, PcFinderCondition, PcFinderEvidence, PcFinderHoldUse, PcFinderRotationSystem, PcFinderSpin,
    PcFinderStep,
} from './types';
import { PcFinderTransition, pcFinderTransitions } from './transitions';

export interface PcFinderRules {
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
    hold: boolean;
    // Omitted means no condition
    condition?: PcFinderCondition;
}

// What a memoised state still has to satisfy. A "contains" condition (T-spin, quad) that is
// already met leaves the plain problem, so it shares mode 0 with the unconditional search.
const MODE_PLAIN = 0;
const MODE_UNMET = 1;
const MODE_B2B = 2;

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
const CANDIDATE_CACHE_BITS = 11;  // At most 2048 board/piece pairs per engine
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

// Per piece and rotation: the cells of each row of the pose (bit dx + 2 of entry dy + 2), and the sum of the
// cells' dy
const ROW_MASKS: number[][][] = [];
const ROW_SUMS: number[][] = [];
for (const piece of PC_FINDER_PIECES) {
    ROW_MASKS[piece] = [];
    ROW_SUMS[piece] = [];
    for (let rot = 0; rot < 4; rot += 1) {
        const shape = SHAPES[piece][rot];
        const masks = [0, 0, 0, 0, 0];
        let sum = 0;
        for (let k = 0; k < 8; k += 2) {
            masks[shape[k + 1] + 2] |= 1 << (shape[k] + 2);
            sum += shape[k + 1];
        }
        ROW_MASKS[piece][rot] = masks;
        ROW_SUMS[piece][rot] = sum;
    }
}

export type PcFinderKickDirection = PcFinderEvidence['direction'];

export interface PcFinderKick { toRot: number; offsets: number[][]; direction: PcFinderKickDirection; }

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
                { toRot: right.rotation, offsets: right.test, direction: 'cw' },
                { toRot: left.rotation, offsets: left.test, direction: 'ccw' },
            ];
            if (system === 'srsPlus' && use180) {
                const half = test180Rotation(piece, rot as Rotation);
                kicks.push({ toRot: half.rotation, offsets: half.test, direction: '180' });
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
    // 0 none, 1 mini, 2 full: the best over every rotation that ends exactly here. Only computed when
    // the condition is a T-spin or B2B one (and inside the search, only for the pieces whose spins it
    // counts); always 0 otherwise
    spin: number;
    // Passes the column-wall parity check
    viable: boolean;
    order: number;
}

export const pcFinderCellsOf = (p: PcFinderPlacement): number[] => {
    const key = p.cellsKey;
    return [Math.floor(key / 262144), Math.floor(key / 4096) % 64, Math.floor(key / 64) % 64, key % 64];
};

const wallParityOk = (rows: number[], h: number): boolean => {
    // Bit x of `shared` is set when some row is empty in both column x and column x + 1
    let shared = 0;
    let total = 0;
    for (let r = 0; r < h; r += 1) {
        const empty = ~rows[r] & FULL;
        shared |= empty & (empty >> 1);
        total += POPCOUNT[empty];
    }
    if (total % 4 !== 0) return false;
    // No piece can ever straddle a column boundary that no row crosses (line clears keep cells in their row),
    // so the columns left of it must hold whole pieces
    let walls = ~shared & 0x1FF;
    while (walls !== 0) {
        const bit = walls & -walls;
        walls ^= bit;
        const left = (bit << 1) - 1;
        let count = 0;
        for (let r = 0; r < h; r += 1) count += POPCOUNT[~rows[r] & left];
        if (count % 4 !== 0) return false;
    }
    return true;
};

// Four rows that must be cleared at once, by a vertical I as the last piece: false when that is impossible.
// No clear comes before it, so a column empty in all four rows now is the only kind the I can use. When there is
// exactly one, it stays empty to the end and no piece crosses it, so each side must hold whole pieces
const quadColumnOpen = (rows: number[]): boolean => {
    const open = ~(rows[0] | rows[1] | rows[2] | rows[3]) & FULL;
    if (open === 0) return false;
    if ((open & (open - 1)) !== 0) return true;
    const left = open - 1;
    let cells = 0;
    for (let r = 0; r < 4; r += 1) cells += POPCOUNT[~rows[r] & left];
    return cells % 4 === 0;
};

// Placements a condition rules out in some states (see `restrictions`)
const RESTRICT_PARTIAL_CLEAR = 1;  // clears one to three rows
const RESTRICT_OPEN_COLUMN = 2;    // fills the last column that is empty in all four rows
const RESTRICT_LAST_I = 4;         // spends the last I on anything but a quad
const RESTRICT_LAST_T = 8;         // spends the last T without meeting the T-spin condition
const RESTRICT_T_CLEAR = 16;       // SRS B2B needs both a quad and a T-spin clear

// Open-addressing map from a key of three 32-bit words to 1 or 2; far smaller than Map.
// The value sits in the top two bits of the first word, whose key part is 30 bits; 0 there marks an empty slot.
// Keys: `a` below 2^30, `b` and `c` below 2^32
class MemoMap {
    private keys: Uint32Array;
    private mask: number;
    private limit: number;
    size = 0;

    constructor(bits: number = 12) {
        this.keys = new Uint32Array(3 << bits);
        this.mask = (1 << bits) - 1;
        this.limit = Math.floor((1 << bits) * 0.65);
    }

    private slot(a: number, b: number, c: number): number {
        let hash = a ^ Math.imul(b, 0x85EBCA6B) ^ Math.imul(c, 0xC2B2AE35);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        hash ^= hash >>> 13;
        const keys = this.keys;
        let index = hash & this.mask;
        for (;;) {
            const at = index * 3;
            const first = keys[at];
            if (first === 0 || ((first & 0x3FFFFFFF) === a && keys[at + 1] === b && keys[at + 2] === c)) return index;
            index = (index + 1) & this.mask;
        }
    }

    get(a: number, b: number, c: number): number {
        return this.keys[this.slot(a, b, c) * 3] >>> 30;
    }

    set(a: number, b: number, c: number, value: number): void {
        if (this.size + 1 > this.limit) this.grow();
        const at = this.slot(a, b, c) * 3;
        if (this.keys[at] === 0) { this.size += 1; this.keys[at + 1] = b; this.keys[at + 2] = c; }
        this.keys[at] = (a | (value << 30)) >>> 0;
    }

    private grow(): void {
        const keys = this.keys;
        const length = (this.mask + 1) * 2;
        this.keys = new Uint32Array(length * 3);
        this.mask = length - 1;
        this.limit = Math.floor(length * 0.65);
        this.size = 0;
        for (let at = 0; at < keys.length; at += 3) {
            if (keys[at] !== 0) this.set(keys[at] & 0x3FFFFFFF, keys[at + 1], keys[at + 2], keys[at] >>> 30);
        }
    }
}

export interface PcFinderFound {
    // Sorted placement ids in tracked coordinates
    id: string;
    // Built on the first call: the spin of each step is worked out only for a sequence that is kept
    steps: () => PcFinderStep[];
    // The board became empty before the last line was cleared
    earlyPc: boolean;
}

export interface PcFinderAnnotation {
    rotation: Rotation;
    x: number;
    y: number;
    spin: PcFinderSpin;
    evidence?: PcFinderEvidence;
}

const SPIN_NAMES: PcFinderSpin[] = ['none', 'mini', 'full'];
const DIRECTION_ORDER: { [direction: string]: number } = { cw: 0, ccw: 1, 180: 2 };

interface PathEntry { step: PcFinderStep; rows: number[]; h: number; cellsKey: number; }

const compareRank = (a: number[], b: number[]): number => {
    for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
};

// Four cell ids (row * 10 + column) of a pose, sorted and packed 6 bits each
const cellsKeyOf = (shape: number[], x: number, y: number): number => {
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
    return ((c0 * 64 + c1) * 64 + c2) * 64 + c3;
};

const solutionId = (placed: number[]): string => (
    placed.slice().sort((a, b) => a - b).map(value => value.toString(36)).join('.')
);

export class PcFinderEngine {
    private readonly kicks: PcFinderKick[][][];
    private readonly memo = new MemoMap();
    // Different queue suffixes revisit the same board. Keep a bounded, direct-mapped cache of the
    // internal candidate lists only. Public placements may ask for different spin and parity handling.
    private readonly candidateCache: ({
        lo: number; hi: number; tag: number; candidates: PcFinderPlacement[];
    } | undefined)[] = Array.from({ length: 1 << CANDIDATE_CACHE_BITS }, () => undefined);
    // Queue suffixes as a trie read from the last piece: node n's child for piece p is suffixNext[n * 8 + p].
    // Node 0 is the empty suffix, and a node's index is the suffix id
    private suffixNext = new Int32Array(8 * 1024).fill(-1);
    private suffixCount = 1;
    private readonly free = new Int32Array(4 * MAX_ROWS);
    private readonly reach = new Int32Array(4 * MAX_ROWS);
    // Poses entered by a rotation, and those entered with the fifth kick candidate (index 4)
    private readonly evidence = new Int32Array(4 * MAX_ROWS);
    private readonly evidence4 = new Int32Array(4 * MAX_ROWS);
    // Source poses whose kicks are already applied: a kick's landing depends on `free` only
    private readonly scanned = new Int32Array(4 * MAX_ROWS);
    private readonly maxDy: number[][] = [];
    private readonly condition: PcFinderCondition;
    private readonly srsPlus: boolean;
    // Per piece: whether its spins matter to the condition, how many rotations give distinct placements,
    // and whether two of those rotations can cover the same cells
    private readonly spinNeeded: boolean[] = [];
    // Spins of every piece, for the public placements(): a T-spin or B2B condition with soft drop
    private readonly anySpin: boolean;
    private readonly rotations: number[] = [];
    private readonly sharesCells: boolean[] = [];
    private readonly startMode: number;
    private solveCalls = 0;
    // Time after which the search throws PC_FINDER_TIMEOUT. The clock is injected so tests can drive it
    deadline = Infinity;
    now: () => number = Date.now;
    // The exact dead-end checks of a condition; tests turn them off to show they change no verdict
    pruning = true;

    constructor(readonly rules: PcFinderRules, private readonly limits: PcFinderLimits) {
        this.kicks = buildPcFinderKicks(rules.rotationSystem, rules.use180);
        this.condition = rules.condition || PC_FINDER_NO_CONDITION;
        this.srsPlus = rules.rotationSystem === 'srsPlus';
        const kind = this.condition.kind;
        this.startMode = kind === 'none' ? MODE_PLAIN : kind === 'b2b' ? MODE_B2B : MODE_UNMET;
        // Hard drop only cannot end on a rotation inside the cleared rows, so no spin exists there
        this.anySpin = rules.softdrop && (kind === 'tspin' || kind === 'b2b');
        for (const piece of PC_FINDER_PIECES) {
            this.maxDy[piece] = SHAPES[piece].map(shape => Math.max(shape[1], shape[3], shape[5], shape[7]));
            // A T-spin condition looks at the T only, and so does SRS B2B (no other piece spins under SRS).
            // SRS+ B2B counts All-Mini of every piece but O: O keeps its cells when it rotates, so a rotated O
            // was also reached by a move and can always move back
            const spinCounts = kind === 'tspin' || (kind === 'b2b' && !this.srsPlus)
                ? piece === Piece.T : kind === 'b2b' && piece !== Piece.O;
            this.spinNeeded[piece] = rules.softdrop && spinCounts;
            // O's rotations cover the same cells (its offsets cancel the shift of its origin), so rotation 0
            // alone reaches them all. Dropped straight down, I/S/Z rotations r and r + 2 do the same
            const halfTurn = piece === Piece.I || piece === Piece.S || piece === Piece.Z;
            this.rotations[piece] = piece === Piece.O ? 1 : !rules.softdrop && halfTurn ? 2 : 4;
            this.sharesCells[piece] = halfTurn && this.rotations[piece] === 4;
        }
    }

    get memoSize(): number {
        return this.memo.size;
    }

    // Every resting placement of `piece` that lies inside the bottom `h` rows
    placements(rows: number[], h: number, piece: Piece): PcFinderPlacement[] {
        return this.generate(rows, h, piece, this.anySpin, false);
    }

    // The placements the search tries: viable ones only, with spins only where the condition counts them
    private candidates(rows: number[], h: number, piece: Piece): PcFinderPlacement[] {
        // Three 10-bit rows per word. Check the entire key on a hit, including empty top rows.
        let lo = 0;
        let hi = 0;
        for (let r = 0; r < h; r += 1) {
            if (r < 3) lo = (lo << 10) | rows[r];
            else hi = (hi << 10) | rows[r];
        }
        const tag = h * 8 + piece;
        const hash = lo ^ Math.imul(hi, 0x85EBCA6B) ^ Math.imul(tag, 0xC2B2AE35);
        const slot = Math.imul(hash ^ (hash >>> 16), 0x27D4EB2F) >>> (32 - CANDIDATE_CACHE_BITS);
        const entry = this.candidateCache[slot];
        if (entry && entry.lo === lo && entry.hi === hi && entry.tag === tag) return entry.candidates;
        const candidates = this.generate(rows, h, piece, this.spinNeeded[piece], true);
        this.candidateCache[slot] = { lo, hi, tag, candidates };
        return candidates;
    }

    // Reachability is flooded one board row at a time: bit (x + 2) of a row mask is the pose at column x
    private generate(
        rows: number[], h: number, piece: Piece, needSpin: boolean, viableOnly: boolean,
    ): PcFinderPlacement[] {
        const H = h + 5;               // row index yi = y + 2; the top index is the open-air row y = h + 2
        const top = H - 1;
        const free = this.free;
        const reach = this.reach;
        const evidence = this.evidence;
        const evidence4 = this.evidence4;
        const shapes = SHAPES[piece];
        const rotations = this.rotations[piece];
        const sharesCells = this.sharesCells[piece];
        this.flood(rows, h, piece, needSpin, rotations);
        const result: PcFinderPlacement[] = [];
        for (let rot = 0; rot < rotations; rot += 1) {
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
                    const cellsKey = cellsKeyOf(shape, x, y);
                    let existing: PcFinderPlacement | undefined;
                    // Only rotations r and r + 2 of I/S/Z can cover the cells of an earlier pose
                    if (sharesCells && rot >= 2) {
                        for (let n = 0; n < result.length; n += 1) {
                            if (result[n].cellsKey === cellsKey) { existing = result[n]; break; }
                        }
                    }
                    if (existing !== undefined) {
                        // Keep the pose that gives the best spin, so the steps and the verdict agree
                        const spin = needSpin && (evidence[i] & bit) !== 0
                            ? this.spinClass(rows, h, piece, rot, x, y, (evidence4[i] & bit) !== 0) : 0;
                        if (existing.spin < spin) {
                            existing.spin = spin;
                            existing.rotation = rot as Rotation;
                            existing.x = x;
                            existing.y = y;
                        }
                        continue;
                    }
                    // The cells of this pose, row by row: bit (dx + 2) of masks[dy + 2] is the cell at (x + dx, y + dy)
                    const masks = ROW_MASKS[piece][rot];
                    const rowsAfter: number[] = [];
                    let empty = true;
                    for (let r = 0; r < h; r += 1) {
                        let row = rows[r];
                        const dy = r - y;
                        if (dy >= -2 && dy <= 2) {
                            const mask = masks[dy + 2];
                            row |= x >= 2 ? mask << (x - 2) : mask >> (2 - x);
                        }
                        if (row !== FULL) { rowsAfter.push(row); if (row !== 0) empty = false; }
                    }
                    const parityOk = wallParityOk(rowsAfter, rowsAfter.length);
                    // accepts() rejects these anyway; the search skips them before working out a spin
                    if (viableOnly && !parityOk) continue;
                    const spin = needSpin && (evidence[i] & bit) !== 0
                        ? this.spinClass(rows, h, piece, rot, x, y, (evidence4[i] & bit) !== 0) : 0;
                    const cleared = h - rowsAfter.length;
                    result.push({
                        piece,
                        x,
                        y,
                        cellsKey,
                        rowsAfter,
                        cleared,
                        empty,
                        spin,
                        rotation: rot as Rotation,
                        viable: parityOk,
                        order: 4 * y + ROW_SUMS[piece][rot] - cleared * 16,
                    });
                }
            }
        }
        // Low and line-clearing placements first; the tie-break keeps the order deterministic
        result.sort((p, q) => p.order - q.order || p.cellsKey - q.cellsKey);
        return result;
    }

    // Fills `free` and, with soft drop, `reach` (and the rotation evidence when asked) for one piece, in the
    // first `rotations` rotations. Fewer than four only when the others add no cells (see `rotations`),
    // so the kicks between rotations are then left out
    private flood(rows: number[], h: number, piece: Piece, withEvidence: boolean, rotations: number): void {
        const H = h + 5;
        const top = H - 1;
        const free = this.free;
        const reach = this.reach;
        const evidence = this.evidence;
        const evidence4 = this.evidence4;
        const scanned = this.scanned;
        const shapes = SHAPES[piece];
        const size = rotations * H;
        for (let rot = 0; rot < rotations; rot += 1) {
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
                evidence[i] = 0;
                evidence4[i] = 0;
                scanned[i] = 0;
            }
        }

        if (this.rules.softdrop) {
            // Rows >= h are empty, so every pose in the open-air row is reachable from the spawn
            for (let rot = 0; rot < rotations; rot += 1) reach[rot * H + top] = free[rot * H + top];
            const kicks = this.kicks[piece];
            // The move/drop sweep is complete in one top-down pass, so only kick growth needs another round
            let changed = true;
            while (changed) {
                changed = false;
                for (let rot = 0; rot < rotations; rot += 1) {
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
                if (rotations < 4) break;
                if (!withEvidence) {
                    // Kicks can only add poses that are free and not reached yet
                    let unreached = 0;
                    for (let i = 0; i < size; i += 1) unreached |= free[i] & ~reach[i];
                    if (unreached === 0) break;
                }
                for (let rot = 0; rot < 4; rot += 1) {
                    for (let yi = 0; yi < H; yi += 1) {
                        const index = rot * H + yi;
                        const source = reach[index] & ~scanned[index];
                        if (source === 0) continue;
                        scanned[index] |= source;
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
                                    // Every source is scanned once, and its landings do not change later
                                    if (withEvidence) {
                                        evidence[target] |= success;
                                        if (k === 4) evidence4[target] |= success;
                                    }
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
    }

    private filled(rows: number[], h: number, x: number, y: number): boolean {
        if (x < 0 || x >= WIDTH || y < 0) return true;
        if (y >= h) return false;
        return ((rows[y] >> x) & 1) === 1;
    }

    private fits(rows: number[], h: number, shape: number[], x: number, y: number): boolean {
        for (let k = 0; k < 8; k += 2) {
            if (this.filled(rows, h, x + shape[k], y + shape[k + 1])) return false;
        }
        return true;
    }

    // evaluatePlacement's rules for a piece that rotated into (rot, x, y): 0 none, 1 mini, 2 full
    private spinClass(
        rows: number[], h: number, piece: Piece, rot: number, x: number, y: number, kick4: boolean,
    ): number {
        let spin = 0;
        if (piece === Piece.T) {
            const c0 = this.filled(rows, h, x - 1, y - 1);
            const c1 = this.filled(rows, h, x + 1, y - 1);
            const c2 = this.filled(rows, h, x - 1, y + 1);
            const c3 = this.filled(rows, h, x + 1, y + 1);
            if ((c0 ? 1 : 0) + (c1 ? 1 : 0) + (c2 ? 1 : 0) + (c3 ? 1 : 0) >= 3) {
                const front = rot === Rotation.Spawn ? c2 && c3
                    : rot === Rotation.Right ? c1 && c3
                        : rot === Rotation.Reverse ? c0 && c1 : c0 && c2;
                spin = front || kick4 ? 2 : 1;
            }
        }
        if (this.srsPlus && spin === 0) {
            // SRS+ All-Mini: a rotated piece that cannot move in any direction
            const shape = SHAPES[piece][rot];
            if (!this.fits(rows, h, shape, x - 1, y) && !this.fits(rows, h, shape, x + 1, y)
                && !this.fits(rows, h, shape, x, y - 1) && !this.fits(rows, h, shape, x, y + 1)) {
                spin = 1;
            }
        }
        return spin;
    }

    // The pose and rotation behind the most favourable spin of the placement with these cells.
    // Ties: the fifth kick candidate first, then cw, ccw, 180, then the lower candidate index, then the
    // pose order. Without any rotation ending there, the given pose is kept with no spin.
    annotate(rows: number[], h: number, piece: Piece, cellsKey: number, pose: Rotation, px: number, py: number)
        : PcFinderAnnotation {
        const plain: PcFinderAnnotation = { rotation: pose, x: px, y: py, spin: 'none' };
        if (!this.rules.softdrop) return plain;
        this.flood(rows, h, piece, false, 4);
        const H = h + 5;
        const top = H - 1;
        const free = this.free;
        const reach = this.reach;
        const shapes = SHAPES[piece];
        const kicks = this.kicks[piece];
        let best: { spin: number; rank: number[]; result: PcFinderAnnotation } | undefined;
        for (let rot = 0; rot < 4; rot += 1) {
            for (let yi = top - 1; yi >= 0; yi -= 1) {
                const i = rot * H + yi;
                const below = yi > 0 ? free[i - 1] : 0;
                const rest = reach[i] & ~below;
                const y = yi - 2;
                if (rest === 0 || y + this.maxDy[piece][rot] >= h) continue;
                for (let x = -2; x < WIDTH + 2; x += 1) {
                    if (!((rest >> (x + 2)) & 1) || cellsKeyOf(shapes[rot], x, y) !== cellsKey) continue;
                    // Every reachable pose whose kick test enters exactly this one: candidate k of a kick can
                    // only come from this pose minus its offset, and only if no earlier candidate fits there
                    for (let from = 0; from < 4; from += 1) {
                        for (const kick of kicks[from]) {
                            if (kick.toRot !== rot) continue;
                            for (let k = 0; k < kick.offsets.length; k += 1) {
                                const fx = x - kick.offsets[k][0];
                                const fyi = yi - kick.offsets[k][1];
                                if (fyi < 0 || fyi >= H || fx < -2 || fx >= WIDTH + 2) continue;
                                if (!((reach[from * H + fyi] >> (fx + 2)) & 1)) continue;
                                if (this.firstKick(kick, fx, fyi, H) !== k) continue;
                                // SRS (PPT) T-spins come from 90-degree rotations only
                                const allowT = this.srsPlus || kick.direction !== '180';
                                const spin = allowT || piece !== Piece.T
                                    ? this.spinClass(rows, h, piece, rot, x, y, k === 4) : 0;
                                if (spin === 0) continue;
                                const rank = [
                                    -spin, k === 4 ? 0 : 1, DIRECTION_ORDER[kick.direction], k, rot, -yi, x,
                                ];
                                if (best === undefined || compareRank(rank, best.rank) < 0) {
                                    const { direction } = kick;
                                    const evidence: PcFinderEvidence = k <= 4
                                        ? { direction, kickIndex: k } : { direction };
                                    const rotation = rot as Rotation;
                                    best = {
                                        spin, rank,
                                        result: { x, y, evidence, rotation, spin: SPIN_NAMES[spin] },
                                    };
                                }
                            }
                        }
                    }
                }
            }
        }
        return best !== undefined ? best.result : plain;
    }

    // Index of the kick candidate the game takes from (fx, fyi), or -1 when none fits
    private firstKick(kick: PcFinderKick, fx: number, fyi: number, H: number): number {
        const top = H - 1;
        for (let k = 0; k < kick.offsets.length; k += 1) {
            const tx = fx + kick.offsets[k][0];
            const ty = fyi + kick.offsets[k][1];
            if (ty < 0 || tx < -2 || tx >= WIDTH + 2) continue;
            if ((this.free[kick.toRot * H + (ty > top ? top : ty)] >> (tx + 2)) & 1) return k;
        }
        return -1;
    }

    private internSuffixes(draws: Piece[]): number[] {
        const ids: number[] = [];
        let node = 0;
        ids[draws.length] = node;
        for (let i = draws.length - 1; i >= 0; i -= 1) {
            const slot = node * 8 + draws[i];
            let next = this.suffixNext[slot];
            if (next < 0) {
                // The id must fit the 17 bits the memo key gives it
                if (this.suffixCount >= this.limits.suffixLimit) throw PC_FINDER_MEMORY;
                next = this.suffixCount;
                this.suffixCount += 1;
                if (this.suffixCount * 8 > this.suffixNext.length) {
                    const grown = new Int32Array(this.suffixNext.length * 2).fill(-1);
                    grown.set(this.suffixNext);
                    this.suffixNext = grown;
                }
                this.suffixNext[slot] = next;
            }
            node = next;
            ids[i] = node;
        }
        return ids;
    }

    // Whether the remaining draws (from index i) can clear the bottom h rows while meeting what `mode`
    // still asks for
    private solve(
        rows: number[], h: number, hold: number, draws: Piece[], suffixIds: number[], i: number, mode: number,
    ): boolean {
        if (h === 0) return mode !== MODE_UNMET;
        this.solveCalls += 1;
        if ((this.solveCalls & 2047) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
        let lo = 0;
        for (let r = Math.min(h, 3) - 1; r >= 0; r -= 1) lo = lo * 1024 + rows[r];
        let hi = 0;
        for (let r = h - 1; r >= 3; r -= 1) hi = hi * 1024 + rows[r];
        // With hold, an empty hold before [A, ...rest] plays exactly like A held before rest
        let keyI = i;
        let keyHold = hold;
        if (keyHold === 0 && this.rules.hold && keyI < draws.length) {
            keyHold = draws[keyI];
            keyI += 1;
        }
        let keySuffix = suffixIds[keyI];
        let swapped = 0;
        if (keyHold !== 0 && keyI < draws.length) {
            // (hold A, current B) and (hold B, current A) offer the same two pieces and the same continuations
            const current = draws[keyI];
            keySuffix = suffixIds[keyI + 1];
            swapped = keyHold < current ? current : keyHold;
            keyHold = keyHold < current ? keyHold : current;
        }
        // Rows 0-2 (30 bits); rows 3-5 (30 bits) and the mode (2); 17 bits of suffix id, 3 of hold, 3 of height
        // and 3 of the swapped piece
        const keyB = (hi + mode * 1073741824) >>> 0;
        const keyC = ((keySuffix * 8 + keyHold) * 8 + h) * 8 + swapped;
        const cached = this.memo.get(lo, keyB, keyC);
        if (cached !== 0) return cached === 2;

        let filledCells = 0;
        for (let r = 0; r < h; r += 1) filledCells += POPCOUNT[rows[r]];
        const need = (h * WIDTH - filledCells) / 4;
        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        let result = false;
        let hopeless = available < need;
        let restrict = 0;
        if (!hopeless && mode !== MODE_PLAIN && this.pruning) {
            let remT = hold === Piece.T ? 1 : 0;
            let remI = hold === Piece.I ? 1 : 0;
            for (let k = i; k < draws.length; k += 1) {
                if (draws[k] === Piece.T) remT += 1;
                else if (draws[k] === Piece.I) remI += 1;
            }
            // A condition can only hold where a perfect clear exists at all; both checks are exact
            hopeless = this.cannotMeetCondition(rows, h, remT, remI, mode)
                || !this.solve(rows, h, hold, draws, suffixIds, i, MODE_PLAIN);
            if (!hopeless) restrict = this.restrictions(h, remT, remI, mode);
        }
        if (!hopeless) {
            for (const transition of this.transitions(hold, draws, i)) {
                if (this.tryPiece(rows, h, transition, draws, suffixIds, mode, restrict)) { result = true; break; }
            }
        }
        // Only finished states are stored, so an interrupted search never records a wrong answer
        if (this.memo.size >= this.limits.memoLimit) throw PC_FINDER_MEMORY;
        this.memo.set(lo, keyB, keyC, result ? 2 : 1);
        return result;
    }

    // True only when no continuation can meet the condition, given the T and I pieces still to come
    // (the held one included)
    private cannotMeetCondition(rows: number[], h: number, remT: number, remI: number, mode: number): boolean {
        const condition = this.condition;
        if (mode === MODE_B2B) {
            if (this.srsPlus) return false;
            // SRS: every clear is a T-spin (one T, three rows at most) or a quad (one I, four rows), and six rows
            // leave room for one quad at most
            if (3 * remT < h && !(h >= 4 && remI >= 1 && 3 * remT >= h - 4)) return true;
            // Four rows and at most one T: a single quad is the only way, as for the quad condition
            return h === 4 && remT <= 1 && !quadColumnOpen(rows);
        }
        switch (condition.kind) {
        case 'tspin':
            return remT === 0 || h < condition.lines;
        case 'quad':
            return h < 4 || remI === 0 || (h === 4 && !quadColumnOpen(rows));
        default:
            return false;
        }
    }

    // Placements that cannot lead to the condition in this state (RESTRICT_* bits); each is exact
    private restrictions(h: number, remT: number, remI: number, mode: number): number {
        const quadOnly = mode === MODE_B2B
            ? !this.srsPlus && h === 4 && remT <= 1
            : this.condition.kind === 'quad';
        if (quadOnly) {
            let restrict = remI === 1 ? RESTRICT_LAST_I : 0;
            // With four rows, clearing one to three of them leaves no room for a quad
            if (h === 4) restrict |= RESTRICT_PARTIAL_CLEAR | RESTRICT_OPEN_COLUMN;
            return restrict;
        }
        if (mode === MODE_B2B && !this.srsPlus && h > 4 && 3 * remT < h) {
            // T-spins alone cannot cover these rows, and a quad still leaves at least one row.
            return (remI === 1 ? RESTRICT_LAST_I : 0) | (remT === 1 ? RESTRICT_T_CLEAR : 0);
        }
        return mode === MODE_UNMET && this.condition.kind === 'tspin' && remT === 1 ? RESTRICT_LAST_T : 0;
    }

    private accepts(p: PcFinderPlacement, mode: number): boolean {
        if (!p.viable) return false;
        if (mode !== MODE_B2B) return true;
        // FR-B2B-01: no clear, exactly four lines, a spin clear, or a perfect clear under SRS+
        return p.cleared === 0 || p.cleared === 4 || p.spin > 0 || (this.srsPlus && p.empty);
    }

    private nextMode(p: PcFinderPlacement, mode: number): number {
        if (mode !== MODE_UNMET || p.cleared === 0) return mode;
        const condition = this.condition;
        switch (condition.kind) {
        case 'tspin': {
            const met = p.piece === Piece.T && p.spin >= (condition.mini ? 1 : 2)
                && (condition.lines === 0 || p.cleared === condition.lines);
            return met ? MODE_PLAIN : mode;
        }
        case 'quad':
            return p.cleared === 4 ? MODE_PLAIN : mode;
        default:
            return mode;
        }
    }

    private transitions(hold: number, draws: Piece[], i: number): PcFinderTransition[] {
        return pcFinderTransitions(hold, draws, i, this.rules.hold);
    }

    private tryPiece(
        rows: number[], h: number, transition: PcFinderTransition, draws: Piece[], suffixIds: number[], mode: number,
        restrict: number,
    ): boolean {
        for (const p of this.candidates(rows, h, transition.piece)) {
            if (!this.accepts(p, mode)) continue;
            const next = this.nextMode(p, mode);
            if (next === MODE_UNMET && this.pruning) {
                const condition = this.condition;
                const minimum = condition.kind === 'quad' ? 4 : condition.kind === 'tspin' ? condition.lines : 0;
                if (h - p.cleared < minimum) continue;
            }
            if (restrict !== 0 && this.restricted(p, next, restrict)) continue;
            if (this.solve(p.rowsAfter, h - p.cleared, transition.nextHold, draws, suffixIds, transition.nextI, next)) {
                return true;
            }
        }
        return false;
    }

    private restricted(p: PcFinderPlacement, next: number, restrict: number): boolean {
        if ((restrict & RESTRICT_PARTIAL_CLEAR) !== 0 && p.cleared > 0 && p.cleared < 4) return true;
        if ((restrict & RESTRICT_OPEN_COLUMN) !== 0 && p.cleared === 0) {
            const after = p.rowsAfter;
            if ((after[0] | after[1] | after[2] | after[3]) === FULL) return true;
        }
        if ((restrict & RESTRICT_LAST_I) !== 0 && p.piece === Piece.I && p.cleared !== 4) return true;
        if ((restrict & RESTRICT_T_CLEAR) !== 0 && p.piece === Piece.T && p.cleared === 0) return true;
        return (restrict & RESTRICT_LAST_T) !== 0 && p.piece === Piece.T && next === MODE_UNMET;
    }

    private startHold(hold: number): number {
        // Without hold the initial hold piece is ignored
        return this.rules.hold ? hold : 0;
    }

    // Whether this queue can clear the bottom h rows, meeting the condition unless `plain` is set.
    // Throws PC_FINDER_TIMEOUT / PC_FINDER_MEMORY when cut short
    canClear(rows: number[], h: number, hold: number, draws: Piece[], plain: boolean = false): boolean {
        return this.solve(
            rows, h, this.startHold(hold), draws, this.internSuffixes(draws), 0, plain ? MODE_PLAIN : this.startMode,
        );
    }

    private stepOf(
        p: PcFinderPlacement, rows: number[], h: number, tracked: { cells: number[] }, hold: PcFinderHoldUse,
    ): PcFinderStep {
        const note = this.annotate(rows, h, p.piece, p.cellsKey, p.rotation, p.x, p.y);
        const step: PcFinderStep = {
            hold,
            piece: p.piece, rotation: note.rotation, x: note.x, y: note.y,
            cells: tracked.cells, cleared: p.cleared, spin: note.spin,
        };
        if (note.evidence !== undefined) step.evidence = note.evidence;
        return step;
    }

    // One sequence for a queue that canClear accepted: at every state the first transition, and the first
    // placement in it, whose continuation succeeds. Walks real states, so hold use stays in the steps.
    witness(rows: number[], h: number, hold: number, draws: Piece[]): PcFinderFound {
        const suffixIds = this.internSuffixes(draws);
        let curRows = rows.slice(0, h);
        let curH = h;
        let curHold = this.startHold(hold);
        let i = 0;
        let mode = this.startMode;
        let map: number[] = [];
        for (let r = 0; r < h; r += 1) map.push(r);
        const placed: number[] = [];
        const path: {
            p: PcFinderPlacement; rows: number[]; h: number; tracked: { cells: number[] }; hold: PcFinderHoldUse;
        }[] = [];
        let earlyPc = false;
        while (curH > 0) {
            let taken: { p: PcFinderPlacement; transition: PcFinderTransition; next: number } | undefined;
            for (const transition of this.transitions(curHold, draws, i)) {
                for (const p of this.candidates(curRows, curH, transition.piece)) {
                    if (!this.accepts(p, mode)) continue;
                    const nextH = curH - p.cleared;
                    const next = this.nextMode(p, mode);
                    if (this.solve(p.rowsAfter, nextH, transition.nextHold, draws, suffixIds, transition.nextI, next)) {
                        taken = { p, transition, next };
                        break;
                    }
                }
                if (taken !== undefined) break;
            }
            if (taken === undefined) throw new Error('pc finder: no sequence for a queue reported as clearable');
            const { p, transition } = taken;
            const tracked = this.track(p, curRows, curH, map);
            placed.push(tracked.id);
            path.push({ p, tracked, rows: curRows, h: curH, hold: transition.hold });
            if (p.empty && p.rowsAfter.length > 0) earlyPc = true;
            map = tracked.nextMap;
            curRows = p.rowsAfter;
            curH -= p.cleared;
            curHold = transition.nextHold;
            i = transition.nextI;
            mode = taken.next;
        }
        let steps: PcFinderStep[] | undefined;
        return {
            earlyPc,
            id: solutionId(placed),
            steps: () => {
                if (steps === undefined) {
                    steps = path.map(entry => this.stepOf(entry.p, entry.rows, entry.h, entry.tracked, entry.hold));
                }
                return steps;
            },
        };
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

    // Every solution of one queue that meets the condition. `onSolution` is called each time a sequence
    // completes (the same solution can arrive more than once, with or without an early perfect clear);
    // returning true stops the walk. Returns false when stopped by the callback.
    // Throws PC_FINDER_TIMEOUT / PC_FINDER_MEMORY when cut short.
    enumerate(
        rows: number[], h: number, hold: number, draws: Piece[],
        onSolution: (id: string, earlyPc: boolean, steps: () => PcFinderStep[]) => boolean | void,
    ): boolean {
        const suffixIds = this.internSuffixes(draws);
        const seen = new Set<string>();
        const rowMap: number[] = [];
        for (let r = 0; r < h; r += 1) rowMap.push(r);
        const placed: number[] = [];
        const path: PathEntry[] = [];
        let stopped = false;
        let counter = 0;
        // Spins are looked up only for the sequences that become a new solution
        const steps = (): PcFinderStep[] => path.map(({ step, rows: at, h: atH, cellsKey }) => {
            const note = this.annotate(at, atH, step.piece, cellsKey, step.rotation, step.x, step.y);
            const result: PcFinderStep = {
                ...step, rotation: note.rotation, x: note.x, y: note.y, spin: note.spin, cells: step.cells.slice(),
            };
            if (note.evidence !== undefined) result.evidence = note.evidence;
            return result;
        });
        const visit = (
            curRows: number[], curH: number, curHold: number, i: number, map: number[], earlyPc: boolean, mode: number,
        ): void => {
            if (stopped) return;
            counter += 1;
            if ((counter & 255) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
            if (curH === 0) {
                if (mode !== MODE_UNMET && onSolution(solutionId(placed), earlyPc, steps) === true) {
                    stopped = true;
                }
                return;
            }
            // Whether the board was emptied on the way is part of the state: paths that differ only in
            // that must both be walked, or the early-PC mark of a solution is lost. So is the condition's
            // progress, or a path that met it could be dropped as a repeat of one that did not
            // seen belongs to one queue. After k placements with hold enabled, the first k+1
            // available pieces minus the placed pieces determine the one left over (held or
            // current); the rest of the queue is fixed. Without hold, k alone fixes the suffix.
            // Each sorted placement id fits in 27 bits, so two code units encode it exactly.
            let stateKey = String.fromCharCode(mode * 2 + (earlyPc ? 1 : 0));
            for (const id of placed) stateKey += String.fromCharCode(id >>> 16, id & 0xFFFF);
            if (seen.has(stateKey)) return;
            if (seen.size >= this.limits.seenLimit) throw PC_FINDER_MEMORY;
            seen.add(stateKey);
            for (const transition of this.transitions(curHold, draws, i)) {
                for (const p of this.candidates(curRows, curH, transition.piece)) {
                    if (stopped) return;
                    if (!this.accepts(p, mode)) continue;
                    const nextH = curH - p.cleared;
                    const next = this.nextMode(p, mode);
                    const { nextHold, nextI } = transition;
                    if (!this.solve(p.rowsAfter, nextH, nextHold, draws, suffixIds, nextI, next)) {
                        continue;
                    }
                    const tracked = this.track(p, curRows, curH, map);
                    let at = placed.length;
                    while (at > 0 && placed[at - 1] > tracked.id) at -= 1;
                    placed.splice(at, 0, tracked.id);
                    path.push({
                        rows: curRows,
                        h: curH,
                        cellsKey: p.cellsKey,
                        step: {
                            piece: p.piece, rotation: p.rotation, x: p.x, y: p.y,
                            cells: tracked.cells, hold: transition.hold, cleared: p.cleared, spin: 'none',
                        },
                    });
                    visit(
                        p.rowsAfter, nextH, transition.nextHold, transition.nextI, tracked.nextMap,
                        earlyPc || (p.empty && nextH > 0), next,
                    );
                    placed.splice(at, 1);
                    path.pop();
                }
            }
        };
        visit(rows.slice(0, h), h, this.startHold(hold), 0, rowMap, false, this.startMode);
        return !stopped;
    }
}
