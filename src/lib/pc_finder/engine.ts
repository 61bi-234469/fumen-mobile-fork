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
const MAX_H = 10;
// At most 8192 board/piece pairs per engine: against 2048, about 3 MB more heap on four open rows and up to a fifth
// less time where queues revisit boards (measured against 2048 and 16384)
const CANDIDATE_CACHE_BITS = 13;
const MAX_ROWS = MAX_H + 5;
// From this height, with at least this many pieces still to place after the next one, the search tries the
// placements that leave no hole first. Measured on seven to ten rows: long queues on open boards succeed far
// sooner, while fewer pieces gain nothing from it
const DEEP_ORDER_HEIGHT = 7;
const DEEP_ORDER_NEED = 10;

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

// Per row mask: cells in even columns minus cells in odd columns
const COLUMN_DIFF = new Int8Array(1024);
for (let i = 0; i < 1024; i += 1) COLUMN_DIFF[i] = POPCOUNT[i & 0x155] - POPCOUNT[i & 0x2AA];

// The piece whose pose covers exactly these cells, as a 4x4 mask shifted to its lowest row and column
// (bit 4 * dy + dx), or 0
const SHAPE_PIECE = new Uint8Array(65536);
for (const piece of PC_FINDER_PIECES) {
    for (const shape of SHAPES[piece]) {
        const minX = Math.min(shape[0], shape[2], shape[4], shape[6]);
        const minY = Math.min(shape[1], shape[3], shape[5], shape[7]);
        let mask = 0;
        for (let k = 0; k < 8; k += 2) mask |= 1 << (4 * (shape[k + 1] - minY) + shape[k] - minX);
        SHAPE_PIECE[mask] = piece;
    }
}

// The distinct shapes of each piece for tiling (see tilable()): flat (dx, dy) pairs measured from the cell that comes
// first column by column, bottom up, so that cell is the first one in the shape and dx >= 0. `upright` marks the
// vertical I
const TILE_SHAPES: { cells: number[]; upright: boolean }[][] = [];
for (const piece of PC_FINDER_PIECES) {
    TILE_SHAPES[piece] = [];
    const seen: string[] = [];
    for (const shape of SHAPES[piece]) {
        const pairs: number[][] = [];
        for (let k = 0; k < 8; k += 2) pairs.push([shape[k], shape[k + 1]]);
        pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cells: number[] = [];
        for (const [x, y] of pairs) cells.push(x - pairs[0][0], y - pairs[0][1]);
        const key = cells.join(',');
        if (seen.indexOf(key) !== -1) continue;
        seen.push(key);
        TILE_SHAPES[piece].push({ cells, upright: piece === Piece.I && cells[2] === 0 && cells[6] === 0 });
    }
}
// Direct-mapped cache of tiling verdicts: 2^16 boards and piece counts per engine (about 0.8 MB)
const TILE_CACHE_BITS = 16;

export interface PcFinderPlacement {
    piece: Piece;
    // One pose that produces these cells (the first one found); enough to rebuild the page
    rotation: Rotation;
    x: number;
    y: number;
    // Four cell ids (row * 10 + column, current coordinates) sorted and packed 7 bits each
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

// The board after one placement, and what the condition still asks for from there (an opaque value to pass back)
export interface PcFinderPlaced { rows: number[]; mode: number; }

export const pcFinderCellsOf = (p: PcFinderPlacement): number[] => {
    const key = p.cellsKey;
    return [(key >>> 21) & 127, (key >>> 14) & 127, (key >>> 7) & 127, key & 127];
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

// Colour balance of the empty cells on a checkerboard, for states whose clears can only be quads (each leaves the
// rows above four lower, so a cell keeps its colour). Every piece but T covers two cells of each colour and a T
// covers three of one, so each part between column walls needs a T per two cells of imbalance; with every piece
// used, the Ts must also add up to the whole imbalance. False when that is impossible
const checkerboardOk = (rows: number[], h: number, remT: number, allUsed: boolean): boolean => {
    let shared = 0;
    for (let r = 0; r < h; r += 1) {
        const empty = ~rows[r] & FULL;
        shared |= empty & (empty >> 1);
    }
    let total = 0;
    let sum = 0;
    let from = 0;
    // A wall after column c where bit c of `shared` is clear; the last part ends at the right edge
    let walls = (~shared & 0x1FF) | 0x200;
    while (walls !== 0) {
        const bit = walls & -walls;
        walls ^= bit;
        const part = ((bit << 1) - 1) & ~((1 << from) - 1);
        from = 31 - Math.clz32(bit) + 1;
        let diff = 0;
        for (let r = 0; r < h; r += 1) {
            const empty = ~rows[r] & part;
            diff += (r & 1) === 0 ? COLUMN_DIFF[empty] : -COLUMN_DIFF[empty];
        }
        total += diff;
        sum += diff < 0 ? -diff : diff;
    }
    if (sum > 2 * remT) return false;
    // Each T adds one or takes one from (white - black) / 2
    return !allUsed || (((total / 2) - remT) & 1) === 0;
};

// Four rows that no clear may touch before the last piece: every piece lies inside one 4-connected region of
// empty cells, so each region holds a multiple of four cells
const regionsOk = (rows: number[]): boolean => {
    const empty = [~rows[0] & FULL, ~rows[1] & FULL, ~rows[2] & FULL, ~rows[3] & FULL];
    for (let r = 0; r < 4; r += 1) {
        while (empty[r] !== 0) {
            const region = [0, 0, 0, 0];
            region[r] = empty[r] & -empty[r];
            let changed = true;
            while (changed) {
                changed = false;
                for (let y = 0; y < 4; y += 1) {
                    let m = region[y];
                    m |= (m << 1) | (m >> 1);
                    if (y > 0) m |= region[y - 1];
                    if (y < 3) m |= region[y + 1];
                    m &= empty[y];
                    if (m !== region[y]) { region[y] = m; changed = true; }
                }
            }
            let cells = 0;
            for (let y = 0; y < 4; y += 1) {
                cells += POPCOUNT[region[y]];
                empty[y] &= ~region[y];
            }
            if ((cells & 3) !== 0) return false;
        }
    }
    return true;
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

// The same map with a fourth key word, for the states of seven to ten rows. `a` below 2^30, `b` to `d` below 2^32
class MemoMap4 {
    private keys: Uint32Array;
    private mask: number;
    private limit: number;
    size = 0;

    constructor(bits: number = 12) {
        this.keys = new Uint32Array(4 << bits);
        this.mask = (1 << bits) - 1;
        this.limit = Math.floor((1 << bits) * 0.65);
    }

    private slot(a: number, b: number, c: number, d: number): number {
        let hash = a ^ Math.imul(b, 0x85EBCA6B) ^ Math.imul(c, 0xC2B2AE35) ^ Math.imul(d, 0x165667B1);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        hash ^= hash >>> 13;
        const keys = this.keys;
        let index = hash & this.mask;
        for (;;) {
            const at = index * 4;
            const first = keys[at];
            if (first === 0 || ((first & 0x3FFFFFFF) === a && keys[at + 1] === b && keys[at + 2] === c
                && keys[at + 3] === d)) {
                return index;
            }
            index = (index + 1) & this.mask;
        }
    }

    get(a: number, b: number, c: number, d: number): number {
        return this.keys[this.slot(a, b, c, d) * 4] >>> 30;
    }

    set(a: number, b: number, c: number, d: number, value: number): void {
        if (this.size + 1 > this.limit) this.grow();
        const at = this.slot(a, b, c, d) * 4;
        if (this.keys[at] === 0) {
            this.size += 1;
            this.keys[at + 1] = b;
            this.keys[at + 2] = c;
            this.keys[at + 3] = d;
        }
        this.keys[at] = (a | (value << 30)) >>> 0;
    }

    private grow(): void {
        const keys = this.keys;
        const length = (this.mask + 1) * 2;
        this.keys = new Uint32Array(length * 4);
        this.mask = length - 1;
        this.limit = Math.floor(length * 0.65);
        this.size = 0;
        for (let at = 0; at < keys.length; at += 4) {
            if (keys[at] !== 0) {
                this.set(keys[at] & 0x3FFFFFFF, keys[at + 1], keys[at + 2], keys[at + 3], keys[at] >>> 30);
            }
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

// Four cell ids (row * 10 + column) of a pose, sorted and packed 7 bits each (ids up to 99 on ten rows)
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
    return (((((c0 << 7) | c1) << 7) | c2) << 7) | c3;
};

// Pieces the empty cells of the bottom h rows take (not a whole number when no perfect clear fits)
const needOf = (rows: number[], h: number): number => {
    let filled = 0;
    for (let r = 0; r < h; r += 1) filled += POPCOUNT[rows[r]];
    return (h * WIDTH - filled) / 4;
};

// One number per placement, from its cells on the starting board in ascending order. `idBits` per cell id: 6 is enough
// up to six rows
export const pcFinderPlacementId = (piece: Piece, cells: number[], idBits: number = 6): number => {
    if (idBits === 6) {
        let id = piece as number;
        for (const cell of cells) id = id * 64 + cell;
        return id;
    }
    // 3 + 28 bits: below 2^31, so the id stays a positive integer
    return (piece << 28) | (((((cells[0] << 7) | cells[1]) << 7) | cells[2]) << 7) | cells[3];
};

export const pcFinderSolutionId = (placed: number[]): string => (
    placed.slice().sort((a, b) => a - b).map(value => value.toString(36)).join('.')
);

export class PcFinderEngine {
    private readonly kicks: PcFinderKick[][][];
    // States of up to six rows, and (made on first use) those of seven to ten rows
    private readonly memo6 = new MemoMap();
    private memo10: MemoMap4 | undefined;
    // Bits per cell id in the solution ids of the running walk: 6 up to six rows keeps the ids (and the order
    // of tied solutions, which sorts them as strings) as they were before ten rows; 7 above
    private idBits = 6;
    // Different queue suffixes revisit the same board. Keep a bounded, direct-mapped cache of the
    // internal candidate lists only. Public placements may ask for different spin and parity handling.
    private readonly candidateCache: ({
        lo: number; hi: number; mid: number; tag: number; candidates: PcFinderPlacement[];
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
    // Scratch of the shape-first pass of the search's candidates: per row, the cells of every row above it; one
    // board after a placement; and the poses that pass the shape checks (rotation, x, y, cells)
    private readonly above = new Int32Array(MAX_H);
    private readonly scratchRows: number[] = Array.from({ length: MAX_H }, () => 0);
    private readonly shapePoses = new Int32Array(4 * 4 * 16 * MAX_ROWS);
    // State of tilable(): the board being tiled, the pieces left per kind, and (made on first use) its cache:
    // three key words per slot, and 0 for an empty slot, 1 for no tiling, 2 for one
    private readonly tileGrid = new Int32Array(4);
    private readonly tileLeft = new Int32Array(8);
    private tileKeys: Uint32Array | undefined;
    private tileValues: Uint8Array | undefined;
    private tileNodes = 0;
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
    // The search's candidates skip the reachability flood where the shapes alone decide them (see byShape());
    // tests turn it off to compare the lists
    shapeFirst = true;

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
        return this.memo6.size + (this.memo10 !== undefined ? this.memo10.size : 0);
    }

    // Every resting placement of `piece` that lies inside the bottom `h` rows
    placements(rows: number[], h: number, piece: Piece): PcFinderPlacement[] {
        return this.generate(rows, h, piece, this.anySpin, false);
    }

    // For callers that place pieces by their cells (tilings.ts): the state every queue starts in, whether a cleared
    // board in this state meets the condition, and one placement
    get initialMode(): number {
        return this.startMode;
    }

    isMet(mode: number): boolean {
        return mode !== MODE_UNMET;
    }

    // undefined when the piece cannot be brought to these cells (packed as in PcFinderPlacement.cellsKey), or when
    // placing it there breaks the condition for good
    place(rows: number[], h: number, piece: Piece, cellsKey: number, mode: number): PcFinderPlaced | undefined {
        for (const p of this.candidates(rows, h, piece)) {
            if (p.cellsKey === cellsKey) {
                return this.accepts(p, mode) ? { rows: p.rowsAfter, mode: this.nextMode(p, mode) } : undefined;
            }
        }
        return undefined;
    }

    // Whether h rows can only be cleared by one quad when at most `maxT` T pieces are placed in them
    clearsOnlyAtOnce(h: number, maxT: number): boolean {
        return h === 4 && this.quadOnly(h, maxT, this.startMode);
    }

    // The placements the search tries: viable ones only, with spins only where the condition counts them
    private candidates(rows: number[], h: number, piece: Piece): PcFinderPlacement[] {
        // Three 10-bit rows per word, and row 9 beside the height and piece. Check the entire key on a hit,
        // including empty top rows.
        let lo = 0;
        let hi = 0;
        let mid = 0;
        for (let r = 0; r < h && r < 9; r += 1) {
            if (r < 3) lo = (lo << 10) | rows[r];
            else if (r < 6) hi = (hi << 10) | rows[r];
            else mid = (mid << 10) | rows[r];
        }
        const tag = (((h > 9 ? rows[9] : 0) << 7) | (h * 8 + piece)) >>> 0;
        const hash = lo ^ Math.imul(hi, 0x85EBCA6B) ^ Math.imul(tag, 0xC2B2AE35) ^ Math.imul(mid, 0x165667B1);
        const slot = Math.imul(hash ^ (hash >>> 16), 0x27D4EB2F) >>> (32 - CANDIDATE_CACHE_BITS);
        const entry = this.candidateCache[slot];
        if (entry && entry.lo === lo && entry.hi === hi && entry.mid === mid && entry.tag === tag) {
            return entry.candidates;
        }
        const quick = this.shapeFirst ? this.byShape(rows, h, piece, this.spinNeeded[piece]) : undefined;
        const candidates = quick !== undefined ? quick : this.generate(rows, h, piece, this.spinNeeded[piece], true);
        this.candidateCache[slot] = { lo, hi, mid, tag, candidates };
        return candidates;
    }

    // The search's candidates without the reachability flood, when the shapes alone decide them: undefined when they
    // do not. A pose that rests inside the bottom h rows and passes the wall parity is a candidate if some move
    // reaches it. With no board cell above any of its cells, a straight drop does, from the open air where every
    // pose is reached; and a spin needs a T with three corners filled (a piece that can still move up is no
    // All-Mini). So with no candidate pose at all, or with every one of them dropped straight in and no T of
    // three corners where spins count, the list is known: the same poses, found in the order generate() finds
    // them, with no spin.
    private byShape(rows: number[], h: number, piece: Piece, needSpin: boolean): PcFinderPlacement[] | undefined {
        const H = h + 5;
        const free = this.free;
        const above = this.above;
        const after = this.scratchRows;
        const poses = this.shapePoses;
        const shapes = SHAPES[piece];
        const rotations = this.rotations[piece];
        const sharesCells = this.sharesCells[piece];
        above[h - 1] = 0;
        for (let r = h - 2; r >= 0; r -= 1) above[r] = above[r + 1] | rows[r + 1];
        let count = 0;
        for (let rot = 0; rot < rotations; rot += 1) {
            const shape = shapes[rot];
            const masks = ROW_MASKS[piece][rot];
            // Highest row index whose pose stays inside the bottom h rows (y + maxDy < h)
            const highest = h + 1 - this.maxDy[piece][rot];
            for (let yi = 0; yi <= highest; yi += 1) {
                let mask = 0x3FFF;
                for (let k = 0; k < 8; k += 2) {
                    const cy = yi - 2 + shape[k + 1];
                    mask &= (cy < 0 ? 0 : (~rows[cy]) & FULL) << (2 - shape[k]);
                }
                free[rot * H + yi] = mask & 0x3FFF;
            }
            for (let yi = highest; yi >= 0; yi -= 1) {
                const i = rot * H + yi;
                let rest = free[i] & ~(yi > 0 ? free[i - 1] : 0);
                const y = yi - 2;
                while (rest !== 0) {
                    const bit = rest & -rest;
                    rest ^= bit;
                    const x = 29 - Math.clz32(bit);
                    const cellsKey = cellsKeyOf(shape, x, y);
                    if (sharesCells && rot >= 2) {
                        let known = false;
                        for (let n = 0; n < count; n += 1) {
                            if (poses[n * 4 + 3] === cellsKey) { known = true; break; }
                        }
                        // The pose found first stands for these cells; it was checked already
                        if (known) continue;
                    }
                    let length = 0;
                    let dropped = true;
                    for (let r = 0; r < h; r += 1) {
                        let row = rows[r];
                        const dy = r - y;
                        if (dy >= -2 && dy <= 2) {
                            const mask = masks[dy + 2];
                            const cells = x >= 2 ? mask << (x - 2) : mask >> (2 - x);
                            if ((cells & above[r]) !== 0) dropped = false;
                            row |= cells;
                        }
                        if (row !== FULL) { after[length] = row; length += 1; }
                    }
                    if (!wallParityOk(after, length)) continue;
                    if (!dropped) return undefined;
                    if (needSpin && piece === Piece.T) {
                        const corners = (this.filled(rows, h, x - 1, y - 1) ? 1 : 0)
                            + (this.filled(rows, h, x + 1, y - 1) ? 1 : 0)
                            + (this.filled(rows, h, x - 1, y + 1) ? 1 : 0)
                            + (this.filled(rows, h, x + 1, y + 1) ? 1 : 0);
                        if (corners >= 3) return undefined;
                    }
                    poses[count * 4] = rot;
                    poses[count * 4 + 1] = x;
                    poses[count * 4 + 2] = y;
                    poses[count * 4 + 3] = cellsKey;
                    count += 1;
                }
            }
        }
        const result: PcFinderPlacement[] = [];
        for (let n = 0; n < count; n += 1) {
            const rot = poses[n * 4];
            const x = poses[n * 4 + 1];
            const y = poses[n * 4 + 2];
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
            const cleared = h - rowsAfter.length;
            const cellsKey = poses[n * 4 + 3];
            // The fields in generate()'s order, so both lists share one object shape
            result.push({
                piece,
                x,
                y,
                cellsKey,
                rowsAfter,
                cleared,
                empty,
                spin: 0,
                rotation: rot as Rotation,
                viable: true,
                order: 4 * y + ROW_SUMS[piece][rot] - cleared * 16,
            });
        }
        result.sort((p, q) => p.order - q.order || p.cellsKey - q.cellsKey);
        return result;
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

    // Counts of T, I and J/L/T among draws[k..] for the queue being searched (see prepareQueue)
    private remTs = new Uint32Array(32);
    private remIs = new Uint32Array(32);
    private remJLTs = new Uint32Array(32);

    private prepareQueue(draws: Piece[]): number[] {
        const length = draws.length + 1;
        if (this.remTs.length < length) {
            this.remTs = new Uint32Array(length * 2);
            this.remIs = new Uint32Array(length * 2);
            this.remJLTs = new Uint32Array(length * 2);
        }
        const remTs = this.remTs;
        const remIs = this.remIs;
        const remJLTs = this.remJLTs;
        remTs[draws.length] = 0;
        remIs[draws.length] = 0;
        remJLTs[draws.length] = 0;
        for (let k = draws.length - 1; k >= 0; k -= 1) {
            const piece = draws[k];
            remTs[k] = remTs[k + 1] + (piece === Piece.T ? 1 : 0);
            remIs[k] = remIs[k + 1] + (piece === Piece.I ? 1 : 0);
            remJLTs[k] = remJLTs[k + 1] + (piece === Piece.T || piece === Piece.J || piece === Piece.L ? 1 : 0);
        }
        return this.internSuffixes(draws);
    }

    // Exact dead ends of any mode, from the board and the pieces left (the held one included)
    private boardHopeless(rows: number[], h: number, remI: number, remJLT: number, need: number): boolean {
        // One row: only a flat I fits
        if (h === 1) return remI < need;
        // Bit x of `shared` is set when some row is empty in both column x and column x + 1
        let shared = 0;
        let columns = 0;
        for (let r = 0; r < h; r += 1) {
            const empty = ~rows[r] & FULL;
            shared |= empty & (empty >> 1);
            columns += COLUMN_DIFF[empty];
        }
        // Rows keep their cells' columns through clears. O, S, Z and flat pieces cover as many even columns as odd
        // ones, J, L and T can tip that by two, and only an upright I by four
        if (columns < 0) columns = -columns;
        if (columns > 4 * remI + 2 * remJLT || (remJLT === 0 && (columns & 3) !== 0)) return true;
        // A column with no row empty next to it on either side takes upright I pieces only: any other piece puts
        // two cells side by side in one row, and those cells are empty in that row from the start
        const lone = ~(shared | (shared << 1)) & FULL;
        if (lone === 0 || remI >= need) return false;
        let cells = 0;
        for (let r = 0; r < h; r += 1) cells += POPCOUNT[~rows[r] & lone];
        return cells > 4 * remI;
    }

    // need === 1: the four empty cells are exactly the cells of the last piece. Gives what the general search
    // would, without its memo entry
    private solveLast(rows: number[], h: number, hold: number, draws: Piece[], i: number, mode: number): boolean {
        if (h > 4) return false;
        let minX = WIDTH;
        let maxX = -1;
        let minY = -1;
        let maxY = -1;
        for (let r = 0; r < h; r += 1) {
            const empty = ~rows[r] & FULL;
            if (empty === 0) continue;
            if (minY < 0) minY = r;
            maxY = r;
            const low = 31 - Math.clz32(empty & -empty);
            const high = 31 - Math.clz32(empty);
            if (low < minX) minX = low;
            if (high > maxX) maxX = high;
        }
        if (minY < 0 || maxX - minX >= 4 || maxY - minY >= 4) return false;
        let mask = 0;
        for (let r = minY; r <= maxY; r += 1) mask |= ((~rows[r] & FULL) >> minX) << (4 * (r - minY));
        const piece = SHAPE_PIECE[mask];
        if (piece === 0) return false;
        // The same choices as pcFinderTransitions
        const length = draws.length;
        let playable = i < length && draws[i] === piece;
        if (!playable && this.rules.hold) {
            playable = hold !== 0 ? hold === piece : i + 1 < length && draws[i + 1] === piece;
        }
        if (!playable) return false;
        const condition = this.condition;
        if (mode === MODE_UNMET) {
            // Four rows with one empty cell each: an upright I drops straight in and clears them all
            if (condition.kind === 'quad') return h === 4 && piece === Piece.I;
            if (piece !== Piece.T || !this.rules.softdrop) return false;
            if (condition.kind === 'tspin' && condition.lines !== 0 && h !== condition.lines) return false;
        } else if (mode === MODE_B2B && !this.srsPlus && h !== 4) {
            // Fewer than four rows under SRS: only a T-spin keeps B2B
            if (piece !== Piece.T || !this.rules.softdrop) return false;
        }
        // Nothing above the empty cells: the piece drops straight into them
        let covered = 0;
        let open = true;
        for (let r = h - 1; r >= 0; r -= 1) {
            if ((~rows[r] & covered & FULL) !== 0) { open = false; break; }
            covered |= rows[r];
        }
        // Without a spin to check, a clear of four rows (B2B) or a perfect clear (SRS+ B2B) is accepted
        if (open && (mode === MODE_PLAIN || (mode === MODE_B2B && (h === 4 || this.srsPlus)))) return true;
        for (const p of this.candidates(rows, h, piece)) {
            if (p.rowsAfter.length === 0) return this.accepts(p, mode) && this.nextMode(p, mode) !== MODE_UNMET;
        }
        return false;
    }

    // Whether the remaining draws (from index i) can clear the bottom h rows while meeting what `mode`
    // still asks for. `need` is the number of pieces the empty cells take
    private solve(
        rows: number[], h: number, hold: number, draws: Piece[], suffixIds: number[], i: number, mode: number,
        need: number,
    ): boolean {
        if (h === 0) return mode !== MODE_UNMET;
        this.solveCalls += 1;
        if ((this.solveCalls & 2047) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
        if (need === 1) return this.solveLast(rows, h, hold, draws, i, mode);
        let lo = 0;
        for (let r = Math.min(h, 3) - 1; r >= 0; r -= 1) lo = lo * 1024 + rows[r];
        let hi = 0;
        for (let r = Math.min(h, 6) - 1; r >= 3; r -= 1) hi = hi * 1024 + rows[r];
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
        // Rows 0-2 (30 bits); rows 3-5 (30 bits) and the mode (2); up to six rows, 17 bits of suffix id, 3 of
        // hold, 3 of height and 3 of the swapped piece
        const keyB = (hi + mode * 1073741824) >>> 0;
        let keyC = 0;
        let keyD = 0;
        let deep: MemoMap4 | undefined;
        if (h <= 6) {
            keyC = ((keySuffix * 8 + keyHold) * 8 + h) * 8 + swapped;
            const cached = this.memo6.get(lo, keyB, keyC);
            if (cached !== 0) return cached === 2;
        } else {
            // Seven to ten rows: rows 6-8 (30 bits) and `top`, which is row 9 on ten rows and the height below
            // (bit 8 of keyD tells them apart), then 3 bits of hold, 3 of the swapped piece and 17 of suffix id
            let mid = 0;
            for (let r = Math.min(h, 9) - 1; r >= 6; r -= 1) mid = mid * 1024 + rows[r];
            const top = h === 10 ? rows[9] : h;
            keyC = (mid + (top & 3) * 1073741824) >>> 0;
            keyD = ((top >>> 2) | (h === 10 ? 256 : 0) | (keyHold << 9) | (swapped << 12) | (keySuffix << 15)) >>> 0;
            if (this.memo10 === undefined) this.memo10 = new MemoMap4();
            deep = this.memo10;
            const cached = deep.get(lo, keyB, keyC, keyD);
            if (cached !== 0) return cached === 2;
        }

        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        let hopeless = available < need;
        let restrict = 0;
        if (!hopeless && this.pruning) {
            const remT = this.remTs[i] + (hold === Piece.T ? 1 : 0);
            const remI = this.remIs[i] + (hold === Piece.I ? 1 : 0);
            const remJLT = this.remJLTs[i] + (hold === Piece.T || hold === Piece.J || hold === Piece.L ? 1 : 0);
            hopeless = this.boardHopeless(rows, h, remI, remJLT, need);
            if (!hopeless && mode !== MODE_PLAIN) {
                // Every check is exact. Asking first whether the same state clears without the condition is exact
                // too, but its states fill most of the memo of a conditional search for little gain
                hopeless = this.cannotMeetCondition(rows, h, remT, remI, mode)
                    || this.quadOnlyHopeless(rows, h, remT, mode, hold, draws, i, need);
                if (!hopeless) restrict = this.restrictions(h, remT, remI, mode);
            }
        }
        // A conditional search stops on the memo, not the clock, and the states its checks rule out would fill most
        // of it: checking them again costs little. A plain search stops on the clock, so it keeps them
        if (hopeless && mode !== MODE_PLAIN) return false;
        let result = false;
        if (!hopeless) {
            // The choices of pcFinderTransitions, in its order, without building them
            const length = draws.length;
            const next = need - 1;
            if (i < length) {
                result = this.tryPiece(rows, h, draws[i], hold, i + 1, draws, suffixIds, mode, restrict, next);
            }
            if (!result && this.rules.hold) {
                if (hold !== 0) {
                    if (i >= length) {
                        result = this.tryPiece(rows, h, hold, 0, i, draws, suffixIds, mode, restrict, next);
                    } else if (hold !== draws[i]) {
                        result = this.tryPiece(rows, h, hold, draws[i], i + 1, draws, suffixIds, mode, restrict, next);
                    }
                } else if (i + 1 < length && draws[i] !== draws[i + 1]) {
                    const stocked = draws[i + 1];
                    result = this.tryPiece(rows, h, stocked, draws[i], i + 2, draws, suffixIds, mode, restrict, next);
                }
            }
        }
        // Only finished states are stored, so an interrupted search never records a wrong answer
        if (this.memoSize >= this.limits.memoLimit) throw PC_FINDER_MEMORY;
        if (deep === undefined) this.memo6.set(lo, keyB, keyC, result ? 2 : 1);
        else deep.set(lo, keyB, keyC, keyD, result ? 2 : 1);
        return result;
    }

    // True only when no continuation can meet the condition, given the T and I pieces still to come
    // (the held one included)
    private cannotMeetCondition(rows: number[], h: number, remT: number, remI: number, mode: number): boolean {
        const condition = this.condition;
        if (mode === MODE_B2B) {
            if (this.srsPlus) return false;
            // SRS: every clear is a T-spin (one T, three rows at most) or a quad (one I, four rows)
            const maxQuads = Math.min(remI, h >> 2);
            if (3 * remT < h - 4 * maxQuads) return true;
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

    // States whose clears can only be quads: the quad condition on four rows (no clear may come before it), and
    // SRS B2B on four or eight rows with at most one T (a T-spin would leave a number of rows no quad divides).
    // Not six or ten rows: their T-spin double can clear two rows that are not adjacent, which moves the row
    // between them by one and swaps the colours of its cells
    private quadOnlyHopeless(
        rows: number[], h: number, remT: number, mode: number, hold: number, draws: Piece[], i: number, need: number,
    ): boolean {
        const noPartial = mode === MODE_UNMET && this.condition.kind === 'quad' && h === 4;
        const quadsOnly = noPartial || (mode === MODE_B2B && !this.srsPlus && (h === 4 || h === 8) && remT <= 1);
        if (!quadsOnly) return false;
        const available = draws.length - i + (hold !== 0 ? 1 : 0);
        if (!checkerboardOk(rows, h, remT, available === need)) return true;
        return h === 4 && (!regionsOk(rows) || !this.tilable(rows, hold, draws, i, need));
    }

    // Four rows that no clear may touch before the last piece, an upright I: no piece moves once placed, so the
    // pieces must tile the empty cells exactly, the upright I among them. Only which pieces the queue can still
    // supply matters, not their order or how they get there. With hold, `need` placements take `need` of the next
    // `need + 1` pieces (the held one first); without, exactly the next `need`. False when no such tiling exists
    private tilable(rows: number[], hold: number, draws: Piece[], i: number, need: number): boolean {
        const left = this.tileLeft;
        left.fill(0);
        const supply = this.rules.hold ? need + 1 : need;
        let supplied = 0;
        if (hold !== 0) { left[hold] += 1; supplied += 1; }
        for (let k = i; k < draws.length && supplied < supply; k += 1) { left[draws[k]] += 1; supplied += 1; }
        if (supplied < need || left[Piece.I] === 0) return false;
        // Each count is at most 11 (ten pieces fill four rows), so four bits each
        let counts = 0;
        for (let piece = 1; piece <= 7; piece += 1) counts = counts * 16 + left[piece];
        const a = rows[0] | (rows[1] << 10) | (rows[2] << 20);
        const b = (rows[3] | ((counts & 0x3FFFFF) << 10)) >>> 0;
        const c = counts >>> 22;
        if (this.tileKeys === undefined || this.tileValues === undefined) {
            this.tileKeys = new Uint32Array(3 << TILE_CACHE_BITS);
            this.tileValues = new Uint8Array(1 << TILE_CACHE_BITS);
        }
        let hash = a ^ Math.imul(b, 0x85EBCA6B) ^ Math.imul(c, 0xC2B2AE35);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        const slot = (hash ^ (hash >>> 13)) >>> (32 - TILE_CACHE_BITS);
        const keys = this.tileKeys;
        const values = this.tileValues;
        if (values[slot] !== 0 && keys[slot * 3] === a && keys[slot * 3 + 1] === b && keys[slot * 3 + 2] === c) {
            return values[slot] === 2;
        }
        const grid = this.tileGrid;
        for (let r = 0; r < 4; r += 1) grid[r] = rows[r];
        // A time-out leaves the slot as it was
        const result = this.tile(false);
        keys[slot * 3] = a;
        keys[slot * 3 + 1] = b;
        keys[slot * 3 + 2] = c;
        values[slot] = result ? 2 : 1;
        return result;
    }

    // Fills the first empty cell, column by column and bottom up, with every shape of every piece left that fits
    private tile(upright: boolean): boolean {
        this.tileNodes += 1;
        if ((this.tileNodes & 4095) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
        const grid = this.tileGrid;
        const left = this.tileLeft;
        const open = ~(grid[0] & grid[1] & grid[2] & grid[3]) & FULL;
        if (open === 0) return upright;
        if (!upright && left[Piece.I] === 0) return false;
        const x = 31 - Math.clz32(open & -open);
        let y = 0;
        while (((grid[y] >> x) & 1) !== 0) y += 1;
        for (const piece of PC_FINDER_PIECES) {
            if (left[piece] === 0) continue;
            for (const shape of TILE_SHAPES[piece]) {
                const cells = shape.cells;
                let fits = true;
                for (let k = 0; k < 8; k += 2) {
                    const cx = x + cells[k];
                    const cy = y + cells[k + 1];
                    if (cx > 9 || cy < 0 || cy > 3 || ((grid[cy] >> cx) & 1) !== 0) { fits = false; break; }
                }
                if (!fits) continue;
                for (let k = 0; k < 8; k += 2) grid[y + cells[k + 1]] |= 1 << (x + cells[k]);
                left[piece] -= 1;
                const found = this.tile(upright || shape.upright);
                left[piece] += 1;
                for (let k = 0; k < 8; k += 2) grid[y + cells[k + 1]] &= ~(1 << (x + cells[k]));
                if (found) return true;
            }
        }
        return false;
    }

    // Only a quad meets the condition: the quad condition, or SRS B2B on four rows with at most one T
    private quadOnly(h: number, remT: number, mode: number): boolean {
        return mode === MODE_B2B ? !this.srsPlus && h === 4 && remT <= 1 : this.condition.kind === 'quad';
    }

    // Placements that cannot lead to the condition in this state (RESTRICT_* bits); each is exact
    private restrictions(h: number, remT: number, remI: number, mode: number): number {
        if (this.quadOnly(h, remT, mode)) {
            let restrict = remI === 1 ? RESTRICT_LAST_I : 0;
            // With four rows, clearing one to three of them leaves no room for a quad
            if (h === 4) restrict |= RESTRICT_PARTIAL_CLEAR | RESTRICT_OPEN_COLUMN;
            return restrict;
        }
        if (mode === MODE_B2B && !this.srsPlus && h > 4) {
            // Eight rows and at most one T: a T-spin would leave five to seven rows and no T, so two quads are
            // the only way. Exact without this too; it saves trying every T-spin
            if (h === 8 && remT <= 1) return RESTRICT_PARTIAL_CLEAR | (remI === 2 ? RESTRICT_LAST_I : 0);
            // The fewest quads the T-spins leave to do, and the fewest T-spins the quads leave: when exactly that
            // many I (or T) pieces remain, every one of them must clear that way
            const maxQuads = Math.min(remI, h >> 2);
            const minQuads = Math.ceil(Math.max(0, h - 3 * remT) / 4);
            const minT = Math.ceil(Math.max(0, h - 4 * maxQuads) / 3);
            return (minQuads > 0 && remI === minQuads ? RESTRICT_LAST_I : 0)
                | (minT > 0 && remT === minT ? RESTRICT_T_CLEAR : 0);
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
        rows: number[], h: number, piece: Piece, nextHold: number, nextI: number, draws: Piece[], suffixIds: number[],
        mode: number, restrict: number, need: number,
    ): boolean {
        const list = this.candidates(rows, h, piece);
        // `need` is what is left after this placement. The order changes which state is searched first, never a
        // verdict; the walks of witness() and enumerate() keep the candidate order
        const reorder = h >= DEEP_ORDER_HEIGHT && need >= DEEP_ORDER_NEED;
        for (let pass = reorder ? 0 : 1; pass < 2; pass += 1) {
            const clean = pass === 0;
            if (this.tryList(list, rows, h, nextHold, nextI, draws, suffixIds, mode, restrict, need, reorder, clean)) {
                return true;
            }
        }
        return false;
    }

    // One pass of tryPiece: with `reorder`, only the placements that leave no hole (first) or the others
    private tryList(
        list: PcFinderPlacement[], rows: number[], h: number, nextHold: number, nextI: number, draws: Piece[],
        suffixIds: number[], mode: number, restrict: number, need: number, reorder: boolean, clean: boolean,
    ): boolean {
        for (const p of list) {
            if (reorder && clean !== this.leavesNoHole(p, rows)) continue;
            if (!this.accepts(p, mode)) continue;
            const next = this.nextMode(p, mode);
            if (next === MODE_UNMET && this.pruning) {
                const condition = this.condition;
                const minimum = condition.kind === 'quad' ? 4 : condition.kind === 'tspin' ? condition.lines : 0;
                if (h - p.cleared < minimum) continue;
            }
            if (restrict !== 0 && this.restricted(p, next, restrict)) continue;
            if (this.solve(p.rowsAfter, h - p.cleared, nextHold, draws, suffixIds, nextI, next, need)) return true;
        }
        return false;
    }

    // Whether every cell of the placement rests on a filled cell, the floor or another of its cells
    private leavesNoHole(p: PcFinderPlacement, rows: number[]): boolean {
        const key = p.cellsKey;
        const cells = [(key >>> 21) & 127, (key >>> 14) & 127, (key >>> 7) & 127, key & 127];
        for (const cell of cells) {
            const below = cell - WIDTH;
            if (below < 0) continue;
            if (((rows[Math.floor(below / WIDTH)] >> (below % WIDTH)) & 1) === 1) continue;
            if (cells.indexOf(below) === -1) return false;
        }
        return true;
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
        const suffixIds = this.prepareQueue(draws);
        return this.solve(
            rows, h, this.startHold(hold), draws, suffixIds, 0, plain ? MODE_PLAIN : this.startMode, needOf(rows, h),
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
        const suffixIds = this.prepareQueue(draws);
        let need = needOf(rows, h);
        this.idBits = h <= 6 ? 6 : 7;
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
                    if (this.solve(
                        p.rowsAfter, nextH, transition.nextHold, draws, suffixIds, transition.nextI, next, need - 1,
                    )) {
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
            need -= 1;
        }
        let steps: PcFinderStep[] | undefined;
        return {
            earlyPc,
            id: pcFinderSolutionId(placed),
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
        const id = pcFinderPlacementId(p.piece, tracked, this.idBits);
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
    // returning true stops the walk. Returns false when stopped by the callback. `only`: the ids of the placements
    // to walk; the solutions made of them arrive as they would without it, in the same order.
    // Throws PC_FINDER_TIMEOUT / PC_FINDER_MEMORY when cut short.
    enumerate(
        rows: number[], h: number, hold: number, draws: Piece[],
        onSolution: (id: string, earlyPc: boolean, steps: () => PcFinderStep[]) => boolean | void,
        only?: ReadonlySet<number>,
    ): boolean {
        const suffixIds = this.prepareQueue(draws);
        this.idBits = h <= 6 ? 6 : 7;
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
            need: number,
        ): void => {
            if (stopped) return;
            counter += 1;
            if ((counter & 255) === 0 && this.now() > this.deadline) throw PC_FINDER_TIMEOUT;
            if (curH === 0) {
                if (mode !== MODE_UNMET && onSolution(pcFinderSolutionId(placed), earlyPc, steps) === true) {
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
            // Each sorted placement id fits in 31 bits, so two code units encode it exactly.
            let stateKey = String.fromCharCode(mode * 2 + (earlyPc ? 1 : 0));
            for (const id of placed) stateKey += String.fromCharCode(id >>> 16, id & 0xFFFF);
            if (seen.has(stateKey)) return;
            if (seen.size >= this.limits.seenLimit) throw PC_FINDER_MEMORY;
            seen.add(stateKey);
            for (const transition of this.transitions(curHold, draws, i)) {
                for (const p of this.candidates(curRows, curH, transition.piece)) {
                    if (stopped) return;
                    if (!this.accepts(p, mode)) continue;
                    let tracked = only !== undefined ? this.track(p, curRows, curH, map) : undefined;
                    if (only !== undefined && tracked !== undefined && !only.has(tracked.id)) continue;
                    const nextH = curH - p.cleared;
                    const next = this.nextMode(p, mode);
                    const { nextHold, nextI } = transition;
                    if (!this.solve(p.rowsAfter, nextH, nextHold, draws, suffixIds, nextI, next, need - 1)) {
                        continue;
                    }
                    if (tracked === undefined) tracked = this.track(p, curRows, curH, map);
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
                        earlyPc || (p.empty && nextH > 0), next, need - 1,
                    );
                    placed.splice(at, 1);
                    path.pop();
                }
            }
        };
        visit(rows.slice(0, h), h, this.startHold(hold), 0, rowMap, false, this.startMode, needOf(rows, h));
        return !stopped;
    }
}
