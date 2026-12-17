// Compares the engine with a slow reference written only on the editor's own modules
// (Field.canPut and the kick test functions) and with a memo-free solver and enumerator.
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { createSpawnMove, getBlockPositions } from '../../piece';
import { testLeftRotation, testRightRotation } from '../../srs';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../../srs_plus';
import {
    PC_FINDER_PIECES, PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine, PcFinderRules, pcFinderCellsOf,
} from '../engine';

let seed = 20261215;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

const LIMITS = { memoLimit: 8000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT };

const toField = (rows: number[]): Field => {
    const field = new Field({});
    rows.forEach((row, y) => {
        for (let x = 0; x < 10; x += 1) {
            if ((row >> x) & 1) {
                field.setToPlayField(x + y * 10, Piece.Gray);
            }
        }
    });
    return field;
};

interface State { rot: Rotation; x: number; y: number; }

// Resting cell sets reachable from the real spawn pose on the full board
const refPlacements = (field: Field, piece: Piece, rules: PcFinderRules): Map<string, number[]> => {
    const spawn = createSpawnMove(piece, true);
    const out = new Map<string, number[]>();
    if (!field.canPut(piece, spawn.rotation, spawn.coordinate.x, spawn.coordinate.y)) {
        return out;
    }
    const key = (s: State) => `${s.rot},${s.x},${s.y}`;
    const visited = new Set<string>();
    const states: State[] = [];
    const push = (s: State) => {
        if (!visited.has(key(s))) {
            visited.add(key(s));
            states.push(s);
        }
    };
    const srsPlus = rules.rotationSystem === 'srsPlus';
    push({ rot: spawn.rotation, x: spawn.coordinate.x, y: spawn.coordinate.y });
    for (let head = 0; head < states.length; head += 1) {
        const s = states[head];
        if (field.canPut(piece, s.rot, s.x - 1, s.y)) {
            push({ ...s, x: s.x - 1 });
        }
        if (field.canPut(piece, s.rot, s.x + 1, s.y)) {
            push({ ...s, x: s.x + 1 });
        }
        // Hard drop only: no step down while moving; the fall happens once, at the end
        if (rules.softdrop && field.canPut(piece, s.rot, s.x, s.y - 1)) {
            push({ ...s, y: s.y - 1 });
        }
        const tests = [
            srsPlus ? testRightRotationSrsPlus(piece, s.rot) : testRightRotation(piece, s.rot),
            srsPlus ? testLeftRotationSrsPlus(piece, s.rot) : testLeftRotation(piece, s.rot),
        ];
        if (srsPlus && rules.use180) {
            tests.push(test180Rotation(piece, s.rot));
        }
        for (const test of tests) {
            const kick = test.test.find(v => field.canPut(piece, test.rotation, v[0] + s.x, v[1] + s.y));
            if (kick !== undefined) {
                push({ rot: test.rotation, x: kick[0] + s.x, y: kick[1] + s.y });
            }
        }
    }
    for (const s of states) {
        let y = s.y;
        if (rules.softdrop) {
            if (field.canPut(piece, s.rot, s.x, y - 1)) {
                continue;
            }
        } else {
            while (field.canPut(piece, s.rot, s.x, y - 1)) {
                y -= 1;
            }
        }
        const cells = getBlockPositions(piece, s.rot, s.x, y).map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b);
        out.set(cells.join(','), cells);
    }
    return out;
};

const randomRows = (h: number, density: number): number[] => {
    const rows: number[] = [];
    for (let r = 0; r < h; r += 1) {
        let row = 0;
        for (let x = 0; x < 10; x += 1) {
            if (random() < density) {
                row |= 1 << x;
            }
        }
        if (row === 1023) {
            row &= ~(1 << Math.floor(random() * 10));
        }
        rows.push(row);
    }
    return rows;
};

const RULE_SETS: PcFinderRules[] = [
    { rotationSystem: 'srs', use180: false, softdrop: true, hold: true },
    { rotationSystem: 'srs', use180: false, softdrop: false, hold: true },
    { rotationSystem: 'srsPlus', use180: true, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: false, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: true, softdrop: false, hold: true },
    { rotationSystem: 'srsPlus', use180: false, softdrop: false, hold: true },
];

const describeRules = (rules: PcFinderRules): string => (
    `${rules.rotationSystem} 180=${rules.use180} softdrop=${rules.softdrop}`
);

describe('pc finder engine against the reference', () => {
    for (const rules of RULE_SETS) {
        test(`placements match Field and the kick functions (${describeRules(rules)})`, () => {
            const mismatches: string[] = [];
            let compared = 0;
            let found = 0;
            for (let n = 0; n < 120; n += 1) {
                // Cycle the height so every value from 1 to 6 is covered
                const h = 1 + (n % 6);
                const rows = randomRows(h, 0.35 + random() * 0.45);
                const field = toField(rows);
                const engine = new PcFinderEngine(rules, LIMITS);
                for (const piece of PC_FINDER_PIECES) {
                    const inside = new Set<string>();
                    refPlacements(field, piece, rules).forEach((cells, cellsKey) => {
                        if (cells.every(c => c < h * 10)) {
                            inside.add(cellsKey);
                        }
                    });
                    const actual = new Set<string>();
                    for (const p of engine.placements(rows, h, piece)) {
                        const cellsKey = pcFinderCellsOf(p).join(',');
                        actual.add(cellsKey);
                        // The pose handed to the import must rest on the real board and cover the same cells
                        const pose = getBlockPositions(piece, p.rotation, p.x, p.y)
                            .map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b).join(',');
                        if (pose !== cellsKey || !field.canPut(piece, p.rotation, p.x, p.y)
                            || !field.isOnGround(piece, p.rotation, p.x, p.y)) {
                            mismatches.push(`pose piece=${piece} rows=${rows} cells=${cellsKey}`);
                        }
                    }
                    compared += 1;
                    found += inside.size;
                    inside.forEach((cellsKey) => {
                        if (!actual.has(cellsKey)) {
                            mismatches.push(`missing piece=${piece} rows=${rows} cells=${cellsKey}`);
                        }
                    });
                    actual.forEach((cellsKey) => {
                        if (!inside.has(cellsKey)) {
                            mismatches.push(`extra piece=${piece} rows=${rows} cells=${cellsKey}`);
                        }
                    });
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            expect(compared).toBe(840);
            expect(found).toBeGreaterThan(300);
        });
    }
});

// ---- memo-free solver and enumerator on Field ----

interface Case { rows: number[]; h: number; hold: Piece | 0; draws: Piece[]; }

const refEnumerate = (rules: PcFinderRules, target: Case): Set<string> => {
    const out = new Set<string>();
    const placed: string[] = [];
    const visit = (field: Field, h: number, hold: Piece | 0, i: number, map: number[]): void => {
        if (h === 0) {
            out.add(placed.slice().sort().join(';'));
            return;
        }
        const attempt = (piece: Piece, nextHold: Piece | 0, nextI: number): void => {
            refPlacements(field, piece, rules).forEach((cells) => {
                if (!cells.every(c => c < h * 10)) {
                    return;
                }
                const next = field.copy();
                cells.forEach(c => next.setToPlayField(c, Piece.Gray));
                const nextMap: number[] = [];
                for (let y = 0; y < h; y += 1) {
                    let full = true;
                    for (let x = 0; x < 10; x += 1) {
                        if (next.get(x, y) === Piece.Empty) {
                            full = false;
                            break;
                        }
                    }
                    if (!full) {
                        nextMap.push(map[y]);
                    }
                }
                next.clearLine();
                const tracked = cells.map(c => map[Math.floor(c / 10)] * 10 + c % 10).sort((a, b) => a - b);
                placed.push(`${piece}:${tracked.join(',')}`);
                visit(next, nextMap.length, nextHold, nextI, nextMap);
                placed.pop();
            });
        };
        const { draws } = target;
        if (i < draws.length) {
            attempt(draws[i], hold, i + 1);
        }
        if (!rules.hold) {
            return;
        }
        if (hold !== 0) {
            if (i >= draws.length) {
                attempt(hold, 0, i);
            } else {
                attempt(hold, draws[i], i + 1);
            }
        } else if (i + 1 < draws.length) {
            attempt(draws[i + 1], draws[i], i + 2);
        }
    };
    const rowMap = target.rows.map((_, r) => r);
    visit(toField(target.rows), target.h, rules.hold ? target.hold : 0, 0, rowMap);
    return out;
};

// The engine's id is the sorted placement ids in base 36; turn it into the reference's notation
const decodeId = (id: string): string => (
    id.split('.').map((text) => {
        const value = parseInt(text, 36);
        const cells = [
            Math.floor(value / 262144) % 64, Math.floor(value / 4096) % 64, Math.floor(value / 64) % 64, value % 64,
        ];
        return `${Math.floor(value / 16777216)}:${cells.join(',')}`;
    }).sort().join(';')
);

// Boards with 3 or 4 pieces left: four rows with the left columns filled, or two rows with four filled
const smallCase = (): Case => {
    const shape = Math.floor(random() * 3);
    const h = shape === 2 ? 2 : 4;
    const filledColumns = shape === 0 ? 7 : shape === 1 ? 6 : 4;
    const need = h * (10 - filledColumns) / 4;
    const rows: number[] = [];
    for (let r = 0; r < h; r += 1) {
        rows.push((1 << filledColumns) - 1);
    }
    // Lean towards pieces that fit these boards so that successes are common
    const pool = [Piece.I, Piece.I, Piece.O, Piece.L, Piece.J, Piece.L, Piece.J, Piece.T, Piece.S, Piece.Z];
    const hold: Piece | 0 = random() < 0.4 ? pool[Math.floor(random() * pool.length)] : 0;
    const length = need - (hold !== 0 ? 1 : 0) + Math.floor(random() * 2);
    const draws: Piece[] = [];
    for (let k = 0; k < length; k += 1) {
        draws.push(pool[Math.floor(random() * pool.length)]);
    }
    return { rows, h, hold, draws };
};

describe('pc finder solver against the memo-free reference', () => {
    const solverRules: PcFinderRules[] = [
        { rotationSystem: 'srs', use180: false, softdrop: true, hold: true },
        { rotationSystem: 'srs', use180: false, softdrop: true, hold: false },
        { rotationSystem: 'srs', use180: false, softdrop: false, hold: true },
        { rotationSystem: 'srsPlus', use180: true, softdrop: true, hold: true },
        { rotationSystem: 'srsPlus', use180: false, softdrop: true, hold: false },
    ];
    for (const rules of solverRules) {
        test(`verdicts, solution sets and witnesses match (${describeRules(rules)} hold=${rules.hold})`, () => {
            const mismatches: string[] = [];
            let successes = 0;
            let solutions = 0;
            // The memo-free reference is slow once hold triples the branching
            const cases = rules.hold ? 14 : 40;
            for (let n = 0; n < cases; n += 1) {
                const target = smallCase();
                const { rows, h, hold, draws } = target;
                const label = `rows=${rows} hold=${hold} draws=${draws}`;
                const expected = refEnumerate(rules, target);
                const engine = new PcFinderEngine(rules, LIMITS);
                const verdict = engine.canClear(rows, h, hold, draws);
                if (verdict !== (expected.size > 0)) {
                    mismatches.push(`verdict ${label} ref=${expected.size} got=${verdict}`);
                    continue;
                }
                const actual = new Set<string>();
                engine.enumerate(rows, h, hold, draws, (id) => {
                    actual.add(decodeId(id));
                });
                if (actual.size !== expected.size || Array.from(expected).some(id => !actual.has(id))) {
                    mismatches.push(`solutions ${label} ref=${expected.size} got=${actual.size}`);
                }
                if (verdict) {
                    successes += 1;
                    solutions += expected.size;
                    const found = engine.witness(rows, h, hold, draws);
                    if (!expected.has(decodeId(found.id))) {
                        mismatches.push(`witness ${label} id=${found.id}`);
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Guards against a vacuous run in which nothing was solvable
            expect(successes).toBeGreaterThan(2);
            expect(solutions).toBeGreaterThan(successes);
        });
    }
});
