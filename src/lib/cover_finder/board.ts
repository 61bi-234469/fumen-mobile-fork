// Reachability and spins on the whole 23-row board. The PC finder's flood assumes a few low rows with open air
// above them, so this is a separate implementation that shares only the kick tables and the piece shapes.
// Out of the board: columns outside 0-9 and rows outside 0-22 are walls for moving, as Field.canPut has it;
// for the T corners, rows >= 23 are empty, as INPUT's evaluatePlacement has it.
import { Piece, Rotation } from '../enums';
import { getBlocks } from '../piece';
import { buildPcFinderKicks, PcFinderKick } from '../pc_finder/engine';
import { PcFinderEvidence, PcFinderRotationSystem } from '../pc_finder/types';
import { COVER_FULL_ROW, COVER_HEIGHT, COVER_WIDTH } from './types';

export interface CoverBoardRules {
    rotationSystem: PcFinderRotationSystem;
    use180: boolean;
    softdrop: boolean;
}

export interface CoverLanding {
    // The pose behind the verdict, in screen coordinates
    rotation: Rotation;
    x: number;
    y: number;
    // 0 none, 1 mini, 2 full: the most favourable spin of any way of ending on these cells
    spin: number;
    // The spin was decided by the T corners (not by the SRS+ immobile rule)
    tCorner: boolean;
    // Only when spin > 0. The sixth 180 candidate has no kick index
    evidence?: PcFinderEvidence;
}

export const COVER_PIECES: Piece[] = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];

// Row index yi = y + 2, y from -2 to 22
const ROWS = COVER_HEIGHT + 2;
const SPAWN_X = 4;
const SPAWN_Y = 20;
const DIRECTION_ORDER: { [direction: string]: number } = { cw: 0, ccw: 1, 180: 2 };
// On a stack up to this many rows, the flood starts right above it instead of at the spawn: OPEN_ROWS row indices
// above its highest block, no cell of a pose touches the stack and no kick reaches from higher up into it. Up to 16
// rows would do, but only this many were compared with the flood from the spawn
const LOW_STACK = 12;
const OPEN_ROWS = 8;

const SHAPES: number[][][] = [];
for (const piece of COVER_PIECES) {
    SHAPES[piece] = [];
    for (let rot = 0; rot < 4; rot += 1) {
        const flat: number[] = [];
        for (const [x, y] of getBlocks(piece, rot as Rotation)) flat.push(x + 0, y + 0);
        SHAPES[piece][rot] = flat;
    }
}

const sortedKey = (a: number, b: number, c: number, d: number): number => {
    let c0 = a;
    let c1 = b;
    let c2 = c;
    let c3 = d;
    let t = 0;
    if (c0 > c1) { t = c0; c0 = c1; c1 = t; }
    if (c2 > c3) { t = c2; c2 = c3; c3 = t; }
    if (c0 > c2) { t = c0; c0 = c2; c2 = t; }
    if (c1 > c3) { t = c1; c1 = c3; c3 = t; }
    if (c1 > c2) { t = c1; c1 = c2; c2 = t; }
    // Screen cells are below 230, so eight bits each; the PC finder's six-bit key would merge distinct cells
    return ((c0 * 256 + c1) * 256 + c2) * 256 + c3;
};

// Four screen cells (y * 10 + x), in any order, as one number
export const coverCellsKey = (cells: number[]): number => sortedKey(cells[0], cells[1], cells[2], cells[3]);

const poseKey = (shape: number[], x: number, y: number): number => sortedKey(
    (y + shape[1]) * COVER_WIDTH + x + shape[0],
    (y + shape[3]) * COVER_WIDTH + x + shape[2],
    (y + shape[5]) * COVER_WIDTH + x + shape[4],
    (y + shape[7]) * COVER_WIDTH + x + shape[6],
);

// The lowest rotation in which the piece covers these cells, and where
const poseOf = (piece: Piece, cellsKey: number): { rot: number; x: number; y: number } | undefined => {
    const c0 = Math.floor(cellsKey / 16777216);
    const y0 = Math.floor(c0 / COVER_WIDTH);
    const x0 = c0 % COVER_WIDTH;
    for (let rot = 0; rot < 4; rot += 1) {
        const shape = SHAPES[piece][rot];
        for (let k = 0; k < 8; k += 2) {
            const x = x0 - shape[k];
            const y = y0 - shape[k + 1];
            if (poseKey(shape, x, y) === cellsKey) return { rot, x, y };
        }
    }
    return undefined;
};

// Every cells key a piece can cover in some rotation; used to tell a wrong shape from an unreachable one
export const coverShapeOf = (piece: Piece, cellsKey: number): boolean => poseOf(piece, cellsKey) !== undefined;

const compareRank = (a: number[], b: number[]): number => {
    for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
};

export class CoverBoard {
    private readonly kicks: PcFinderKick[][][];
    private readonly srsPlus: boolean;
    private readonly free = new Int32Array(4 * ROWS);
    // Soft drop: every reachable pose. Hard drop only: poses reachable by moves and rotations without falling
    private readonly reach = new Int32Array(4 * ROWS);
    private readonly evidence = new Int32Array(4 * ROWS);
    private readonly scanned = new Int32Array(4 * ROWS);
    private rows: number[] = [];
    // Highest row index looked at. On a low stack every row above it is as open, so it stands for them
    private top = ROWS - 1;
    private fromSpawn = true;

    constructor(readonly rules: CoverBoardRules) {
        this.kicks = buildPcFinderKicks(rules.rotationSystem, rules.use180);
        this.srsPlus = rules.rotationSystem === 'srsPlus';
    }

    // Every resting placement of `piece` on the board, keyed by its cells, with the most favourable spin.
    // `rows` is the whole board, 23 rows lowest first
    placements(rows: number[], piece: Piece, targets?: Set<number>): Map<number, CoverLanding> {
        this.rows = rows;
        let height = COVER_HEIGHT;
        while (height > 0 && rows[height - 1] === 0) height -= 1;
        this.fromSpawn = height > LOW_STACK;
        this.top = this.fromSpawn ? ROWS - 1 : height + OPEN_ROWS;
        if (!this.fromSpawn && targets !== undefined) {
            const dropped = this.dropped(piece, height, targets);
            if (dropped !== undefined) return dropped;
        }
        const result = new Map<number, CoverLanding>();
        const ranks = new Map<number, number[]>();
        if (!this.flood(piece)) return result;
        const free = this.free;
        const reach = this.reach;
        const evidence = this.evidence;
        const softdrop = this.rules.softdrop;
        for (let rot = 0; rot < 4; rot += 1) {
            const shape = SHAPES[piece][rot];
            // Hard drop only: poses still falling from a higher row of the closure
            let carry = 0;
            for (let yi = this.top; yi >= 0; yi -= 1) {
                const i = rot * ROWS + yi;
                const below = yi > 0 ? free[i - 1] : 0;
                let current: number;
                let spinnable: number;
                if (softdrop) {
                    current = reach[i];
                    spinnable = current & ~below & evidence[i];
                } else {
                    current = reach[i] | (carry & free[i]);
                    // Only a pose that rotated in and does not fall keeps its rotation (FR-MOVE-05)
                    spinnable = reach[i] & ~below & evidence[i];
                    carry = current & below;
                }
                let rest = current & ~below;
                const y = yi - 2;
                while (rest !== 0) {
                    const bit = rest & -rest;
                    rest ^= bit;
                    const x = 29 - Math.clz32(bit);
                    const key = poseKey(shape, x, y);
                    if (targets !== undefined && !targets.has(key)) continue;
                    const best = (spinnable & bit) !== 0 ? this.annotate(piece, rot, x, yi) : null;
                    const landing: CoverLanding = best !== null
                        ? best.landing : { x, y, rotation: rot as Rotation, spin: 0, tCorner: false };
                    const rank = best !== null ? best.rank : [0];
                    const known = ranks.get(key);
                    if (known === undefined || compareRank(rank, known) < 0) {
                        result.set(key, landing);
                        ranks.set(key, rank);
                    }
                }
            }
        }
        return result;
    }

    // The landings on the targets without a flood, when all that rest have open air above every cell: a straight drop
    // then reaches each in any rotation. None has a spin, since a piece that can move up is no All-Mini and a T with
    // three corners filled is left to the flood. undefined when some target needs the flood.
    // The same poses in the same order as from the flood: they set the state numbers and the representatives
    private dropped(piece: Piece, height: number, targets: Set<number>): Map<number, CoverLanding> | undefined {
        const rows = this.rows;
        const found: { key: number; rot: number; x: number; y: number }[] = [];
        for (const key of targets) {
            const cells = [Math.floor(key / 16777216), (key >>> 16) & 255, (key >>> 8) & 255, key & 255];
            let rests = false;
            let fits = true;
            let open = true;
            for (const cell of cells) {
                const x = cell % COVER_WIDTH;
                const y = (cell - x) / COVER_WIDTH;
                if (((rows[y] >> x) & 1) === 1) fits = false;
                if (y === 0 || ((rows[y - 1] >> x) & 1) === 1) rests = true;
                for (let above = y + 1; above < height; above += 1) {
                    if (((rows[above] >> x) & 1) === 1) open = false;
                }
            }
            if (!fits || !rests) continue;
            const pose = poseOf(piece, key);
            if (pose === undefined) continue;
            if (!open || (piece === Piece.T && this.filledCorners(pose.x, pose.y) >= 3)) return undefined;
            found.push({ key, ...pose });
        }
        found.sort((a, b) => a.rot - b.rot || b.y - a.y || a.x - b.x);
        const result = new Map<number, CoverLanding>();
        for (const { key, rot, x, y } of found) {
            result.set(key, { x, y, rotation: rot as Rotation, spin: 0, tCorner: false });
        }
        return result;
    }

    // Fills `free` and `reach` from the spawn pose, or on a low stack from every pose in the top row, all of which the
    // open air connects to the spawn; false when the piece cannot spawn
    private flood(piece: Piece): boolean {
        const free = this.free;
        const reach = this.reach;
        const evidence = this.evidence;
        const scanned = this.scanned;
        const rows = this.rows;
        const shapes = SHAPES[piece];
        for (let rot = 0; rot < 4; rot += 1) {
            const shape = shapes[rot];
            for (let yi = 0; yi <= this.top; yi += 1) {
                let mask = 0x3FFF;
                for (let k = 0; k < 8; k += 2) {
                    const cy = yi - 2 + shape[k + 1];
                    const empty = cy < 0 || cy >= COVER_HEIGHT ? 0 : (~rows[cy]) & COVER_FULL_ROW;
                    mask &= empty << (2 - shape[k]);
                }
                const i = rot * ROWS + yi;
                free[i] = mask & 0x3FFF;
                reach[i] = 0;
                evidence[i] = 0;
                scanned[i] = 0;
            }
        }
        if (this.fromSpawn) {
            const spawn = 1 << (SPAWN_X + 2);
            const spawnIndex = SPAWN_Y + 2;
            if ((free[spawnIndex] & spawn) === 0) return false;
            reach[spawnIndex] = spawn;
        } else {
            for (let rot = 0; rot < 4; rot += 1) reach[rot * ROWS + this.top] = free[rot * ROWS + this.top];
        }

        const softdrop = this.rules.softdrop;
        const kicks = this.kicks[piece];
        let changed = true;
        while (changed) {
            changed = false;
            for (let rot = 0; rot < 4; rot += 1) {
                for (let yi = this.top; yi >= 0; yi -= 1) {
                    const i = rot * ROWS + yi;
                    let m = reach[i];
                    if (m === 0) continue;
                    const f = free[i];
                    let prev = 0;
                    do { prev = m; m |= ((m << 1) | (m >> 1)) & f; } while (m !== prev);
                    reach[i] = m;
                    if (softdrop && yi > 0) reach[i - 1] |= m & free[i - 1];
                }
            }
            for (let rot = 0; rot < 4; rot += 1) {
                for (let yi = 0; yi <= this.top; yi += 1) {
                    const index = rot * ROWS + yi;
                    const source = reach[index] & ~scanned[index];
                    if (source === 0) continue;
                    scanned[index] |= source;
                    for (const kick of kicks[rot]) {
                        let remaining = source;
                        const offsets = kick.offsets;
                        for (let k = 0; k < offsets.length; k += 1) {
                            const dx = offsets[k][0];
                            const ty = yi + offsets[k][1];
                            if (ty < 0 || ty >= ROWS) continue;
                            const target = kick.toRot * ROWS + Math.min(ty, this.top);
                            const success = (dx >= 0 ? remaining << dx : remaining >> -dx) & free[target];
                            if (success === 0) continue;
                            if (success & ~reach[target]) { reach[target] |= success; changed = true; }
                            evidence[target] |= success;
                            // The first candidate that fits is the only one the game takes
                            remaining &= ~(dx >= 0 ? success >> dx : success << -dx);
                            if (remaining === 0) break;
                        }
                    }
                }
            }
        }
        return true;
    }

    private fitsAt(rot: number, x: number, yi: number): boolean {
        if (yi < 0 || yi >= ROWS || x < -2 || x > COVER_WIDTH + 1) return false;
        return ((this.free[rot * ROWS + Math.min(yi, this.top)] >> (x + 2)) & 1) === 1;
    }

    // evaluatePlacement's T corners: walls and the floor are filled, the space above row 22 is empty
    private corner(x: number, y: number): boolean {
        if (x < 0 || x >= COVER_WIDTH || y < 0) return true;
        if (y >= COVER_HEIGHT) return false;
        return ((this.rows[y] >> x) & 1) === 1;
    }

    private filledCorners(x: number, y: number): number {
        return (this.corner(x - 1, y - 1) ? 1 : 0) + (this.corner(x + 1, y - 1) ? 1 : 0)
            + (this.corner(x - 1, y + 1) ? 1 : 0) + (this.corner(x + 1, y + 1) ? 1 : 0);
    }

    private spinClass(piece: Piece, rot: number, x: number, yi: number, kick4: boolean, allowT: boolean)
        : { spin: number; tCorner: boolean } {
        const y = yi - 2;
        if (piece === Piece.T && allowT) {
            const c0 = this.corner(x - 1, y - 1);
            const c1 = this.corner(x + 1, y - 1);
            const c2 = this.corner(x - 1, y + 1);
            const c3 = this.corner(x + 1, y + 1);
            if ((c0 ? 1 : 0) + (c1 ? 1 : 0) + (c2 ? 1 : 0) + (c3 ? 1 : 0) >= 3) {
                const front = rot === Rotation.Spawn ? c2 && c3
                    : rot === Rotation.Right ? c1 && c3
                        : rot === Rotation.Reverse ? c0 && c1 : c0 && c2;
                return { spin: front || kick4 ? 2 : 1, tCorner: true };
            }
        }
        if (this.srsPlus && !this.fitsAt(rot, x - 1, yi) && !this.fitsAt(rot, x + 1, yi)
            && !this.fitsAt(rot, x, yi - 1) && !this.fitsAt(rot, x, yi + 1)) {
            // SRS+ All-Mini: a rotated piece that cannot move in any direction
            return { spin: 1, tCorner: false };
        }
        return { spin: 0, tCorner: false };
    }

    // The most favourable spin over every rotation that enters exactly (rot, x, yi) from a reachable pose.
    // Ties: the fifth kick candidate first, then cw, ccw, 180, then the lower candidate index, then the pose
    private annotate(piece: Piece, rot: number, x: number, yi: number)
        : { landing: CoverLanding; rank: number[] } | null {
        const kicks = this.kicks[piece];
        const reach = this.reach;
        let best: { landing: CoverLanding; rank: number[] } | null = null;
        for (let from = 0; from < 4; from += 1) {
            for (const kick of kicks[from]) {
                if (kick.toRot !== rot) continue;
                for (let k = 0; k < kick.offsets.length; k += 1) {
                    const fx = x - kick.offsets[k][0];
                    const fyi = yi - kick.offsets[k][1];
                    if (fyi < 0 || fyi > this.top || fx < -2 || fx > COVER_WIDTH + 1) continue;
                    if (!((reach[from * ROWS + fyi] >> (fx + 2)) & 1)) continue;
                    if (this.firstKick(kick, fx, fyi) !== k) continue;
                    // SRS (PPT) T-spins come from 90-degree rotations only
                    const allowT = this.srsPlus || kick.direction !== '180';
                    const { spin, tCorner } = this.spinClass(piece, rot, x, yi, k === 4, allowT);
                    if (spin === 0) continue;
                    const rank = [-spin, k === 4 ? 0 : 1, DIRECTION_ORDER[kick.direction], k, rot, -yi, x];
                    if (best === null || compareRank(rank, best.rank) < 0) {
                        const { direction } = kick;
                        const evidence: PcFinderEvidence = k <= 4 ? { direction, kickIndex: k } : { direction };
                        best = {
                            rank,
                            landing: { x, spin, tCorner, evidence, rotation: rot as Rotation, y: yi - 2 },
                        };
                    }
                }
            }
        }
        return best;
    }

    // Index of the kick candidate the game takes from (fx, fyi), or -1 when none fits
    private firstKick(kick: PcFinderKick, fx: number, fyi: number): number {
        for (let k = 0; k < kick.offsets.length; k += 1) {
            if (this.fitsAt(kick.toRot, fx + kick.offsets[k][0], fyi + kick.offsets[k][1])) return k;
        }
        return -1;
    }
}
