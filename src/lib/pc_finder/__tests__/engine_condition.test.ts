// Conditional verdicts and solution sets of the engine against a memo-free reference that plays every
// order on Field and judges each placement with evaluatePlacement and advanceStats (NFR-ACC-03).
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { advanceStats, evaluatePlacement, InputStats, PlacementResult } from '../../input_stats';
import { getBlocks } from '../../piece';
import {
    PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PC_FINDER_TIMEOUT, PcFinderEngine, PcFinderRules,
} from '../engine';
import { PcFinderCondition, PcFinderStep } from '../types';
import { presetOf, refSpinPlacements, toField } from './fixtures/spin_reference';

let seed = 20261217;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};
const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];

const LIMITS = { memoLimit: 8000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT };

const CONDITIONS: PcFinderCondition[] = [
    { kind: 'none' },
    { kind: 'tspin', lines: 0, mini: true },
    { kind: 'tspin', lines: 0, mini: false },
    { kind: 'tspin', lines: 1, mini: true },
    { kind: 'tspin', lines: 2, mini: false },
    { kind: 'quad' },
    { kind: 'b2b' },
];

const label = (condition: PcFinderCondition): string => JSON.stringify(condition);

// Whether one completed sequence meets the condition, judged only by the editor's own statistics
const meets = (condition: PcFinderCondition, results: PlacementResult[], rules: PcFinderRules): boolean => {
    const preset = presetOf(rules);
    switch (condition.kind) {
    case 'tspin':
        return results.some(r => r.piece === Piece.T && r.clearedLines > 0
            && (r.spin === 'full' || (condition.mini && r.spin === 'mini'))
            && (condition.lines === 0 || r.clearedLines === condition.lines));
    case 'quad':
        return results.some(r => r.clearedLines === 4);
    case 'b2b': {
        // Starting inside a chain, no placement may end it (FR-B2B-03: the start value does not matter)
        let stats: InputStats = { b2bChain: 1, renChain: 0, pieces: 0, lines: 0, perfectClears: 0 };
        for (const result of results) {
            stats = advanceStats(stats, result, preset);
            if (stats.b2bChain === 0) {
                return false;
            }
        }
        return true;
    }
    default:
        return true;
    }
};

interface Case { rows: number[]; h: number; hold: Piece | 0; draws: Piece[]; }

// Carves 2 or 3 pieces out of full rows, so most cases clear and holes under overhangs make spins
const carvedCase = (): Case | null => {
    const h = 2 + Math.floor(random() * 3);
    const rows: number[] = Array.from({ length: h }, () => 1023);
    const pieces: Piece[] = [];
    const count = 2 + Math.floor(random() * 2);
    for (let tries = 0; tries < 200 && pieces.length < count; tries += 1) {
        const piece = pick([Piece.T, Piece.T, Piece.T, Piece.S, Piece.Z, Piece.L, Piece.J, Piece.I, Piece.O]);
        const rotation = Math.floor(random() * 4) as Rotation;
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * h);
        const cells = getBlocks(piece, rotation).map(([dx, dy]) => [x + dx, y + dy]);
        if (cells.every(([cx, cy]) => cx >= 0 && cx < 10 && cy >= 0 && cy < h && ((rows[cy] >> cx) & 1) === 1)) {
            cells.forEach(([cx, cy]) => { rows[cy] &= ~(1 << cx); });
            pieces.push(piece);
        }
    }
    if (pieces.length < 2 || rows.some(row => row === 1023)) {
        return null;
    }
    const order = pieces.slice().sort(() => random() - 0.5);
    if (random() < 0.3) {
        order.push(pick([Piece.I, Piece.T, Piece.O]));
    }
    const hold: Piece | 0 = random() < 0.4 ? order.shift()! : 0;
    return { rows, h, hold, draws: order };
};

// Cases random carving rarely makes: a T-spin double under an overhang followed by an I, and a quad
// well that only clears four lines when an O goes in first
const craftedCases = (): Case[] => {
    const cases: Case[] = [];
    for (let c = 1; c <= 6; c += 1) {
        const rows = [1023 & ~(1 << c), 1023 & ~(7 << (c - 1)), 1023 & ~(15 << c)];
        cases.push({ rows, h: 3, hold: 0, draws: [Piece.T, Piece.I] });
        cases.push({ rows, h: 3, hold: Piece.I, draws: [Piece.T] });
    }
    for (const c of [0, 4, 9]) {
        const d = c < 5 ? 7 : 1;
        const rows = [0, 1, 2, 3].map(r => 1023 & ~(1 << c) & ~(r >= 2 ? 3 << d : 0));
        cases.push({ rows, h: 4, hold: 0, draws: [Piece.I, Piece.O] });
        cases.push({ rows, h: 4, hold: 0, draws: [Piece.O, Piece.I] });
    }
    return cases;
};

interface RefOutcome { verdict: boolean; solutions: Set<string>; }

const refSolve = (rules: PcFinderRules, target: Case): Map<string, RefOutcome> => {
    const outcomes = new Map<string, RefOutcome>();
    for (const condition of CONDITIONS) {
        outcomes.set(label(condition), { verdict: false, solutions: new Set() });
    }
    const placed: string[] = [];
    const results: PlacementResult[] = [];
    const visit = (field: Field, h: number, hold: Piece | 0, i: number, map: number[]): void => {
        if (h === 0) {
            const id = placed.slice().sort().join(';');
            for (const condition of CONDITIONS) {
                if (meets(condition, results, rules)) {
                    const outcome = outcomes.get(label(condition))!;
                    outcome.verdict = true;
                    outcome.solutions.add(id);
                }
            }
            return;
        }
        const attempt = (piece: Piece, nextHold: Piece | 0, nextI: number): void => {
            refSpinPlacements(field, h, piece, rules).forEach((ref) => {
                const next = field.copy();
                const move = { type: piece, rotation: ref.rotation, coordinate: { x: ref.x, y: ref.y } };
                next.put(move);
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
                const tracked = ref.cells.map(c => map[Math.floor(c / 10)] * 10 + c % 10).sort((a, b) => a - b);
                placed.push(`${piece}:${tracked.join(',')}`);
                results.push(ref.result);
                visit(next, nextMap.length, nextHold, nextI, nextMap);
                placed.pop();
                results.pop();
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
    visit(toField(target.rows), target.h, rules.hold ? target.hold : 0, 0, target.rows.map((_, r) => r));
    return outcomes;
};

// Cell ids take 6 bits each up to six rows (as before ten rows were allowed) and 7 bits on seven to ten
const decodeId = (id: string, h: number): string => (
    id.split('.').map((text) => {
        const value = parseInt(text, 36);
        const base = h <= 6 ? 64 : 128;
        const cells = [
            Math.floor(value / (base * base * base)) % base, Math.floor(value / (base * base)) % base,
            Math.floor(value / base) % base, value % base,
        ];
        return `${Math.floor(value / (base * base * base * base))}:${cells.join(',')}`;
    }).sort().join(';')
);

// Plays steps on Field as the import would: every step must fit, and INPUT must judge it as the step says
const replaySteps = (rules: PcFinderRules, rows: number[], steps: PcFinderStep[]): PlacementResult[] | string => {
    const field = toField(rows);
    const out: PlacementResult[] = [];
    for (const step of steps) {
        if (!field.canPut(step.piece, step.rotation, step.x, step.y)
            || !field.isOnGround(step.piece, step.rotation, step.x, step.y)) {
            return 'does not fit';
        }
        const move = { type: step.piece, rotation: step.rotation, coordinate: { x: step.x, y: step.y } };
        const result = evaluatePlacement(field, move, presetOf(rules), step.evidence);
        if (result.spin !== step.spin || result.clearedLines !== step.cleared) {
            return `judged ${result.spin}/${result.clearedLines}, step says ${step.spin}/${step.cleared}`;
        }
        out.push(result);
        field.put(move);
        field.clearLine();
    }
    return out;
};

const RULE_SETS: PcFinderRules[] = [
    { rotationSystem: 'srs', use180: false, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: true, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: false, softdrop: true, hold: false },
];

describe('pc finder conditions against the memo-free reference', () => {
    for (const rules of RULE_SETS) {
        const name = `${rules.rotationSystem} 180=${rules.use180} hold=${rules.hold}`;
        test(`verdicts, solutions and witnesses (${name})`, () => {
            const mismatches: string[] = [];
            const successes = new Map<string, number>();
            const targets = craftedCases();
            while (targets.length < 120) {
                const target = carvedCase();
                if (target !== null) {
                    targets.push(target);
                }
            }
            for (const target of targets) {
                const { rows, h, hold, draws } = target;
                const where = `rows=${rows} hold=${hold} draws=${draws}`;
                const expected = refSolve(rules, target);
                for (const condition of CONDITIONS) {
                    const name = label(condition);
                    const want = expected.get(name)!;
                    const engine = new PcFinderEngine({ ...rules, condition }, LIMITS);
                    const verdict = engine.canClear(rows, h, hold, draws);
                    const unpruned = new PcFinderEngine({ ...rules, condition }, LIMITS);
                    unpruned.pruning = false;
                    if (verdict !== want.verdict || unpruned.canClear(rows, h, hold, draws) !== want.verdict) {
                        mismatches.push(`verdict ${name} ${where} ref=${want.verdict} got=${verdict}`);
                        continue;
                    }
                    // The plain verdict asked of the same engine is not changed by the conditional memo
                    const plainVerdict = expected.get(label({ kind: 'none' }))!.verdict;
                    if (engine.canClear(rows, h, hold, draws, true) !== plainVerdict) {
                        mismatches.push(`plain after ${name} ${where}`);
                    }
                    const actual = new Set<string>();
                    engine.enumerate(rows, h, hold, draws, (id, _, steps) => {
                        actual.add(decodeId(id, h));
                        const replayed = replaySteps(rules, rows, steps());
                        if (typeof replayed === 'string' || !meets(condition, replayed, rules)) {
                            mismatches.push(`enumerated ${name} ${where} ${replayed}`);
                        }
                    });
                    if (actual.size !== want.solutions.size || Array.from(want.solutions).some(id => !actual.has(id))) {
                        mismatches.push(`solutions ${name} ${where} ref=${want.solutions.size} got=${actual.size}`);
                    }
                    if (verdict) {
                        successes.set(name, (successes.get(name) || 0) + 1);
                        const found = engine.witness(rows, h, hold, draws);
                        const replayed = replaySteps(rules, rows, found.steps());
                        if (!want.solutions.has(decodeId(found.id, h)) || typeof replayed === 'string'
                            || !meets(condition, replayed, rules)) {
                            mismatches.push(`witness ${name} ${where} ${replayed}`);
                        }
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Guards against a vacuous run: spins and B2B do succeed somewhere
            expect(successes.get(label({ kind: 'none' })) || 0).toBeGreaterThan(10);
            expect(successes.get(label({ kind: 'tspin', lines: 2, mini: false })) || 0).toBeGreaterThan(1);
            expect(successes.get(label({ kind: 'quad' })) || 0).toBeGreaterThan(1);
            expect(successes.get(label({ kind: 'b2b' })) || 0).toBeGreaterThan(1);
        });
    }
});

describe('pc finder conditions on the PoC input A', () => {
    // Four rows with the left four columns filled; SRS keeps B2B only with T-spins and quads (PoC 3.3)
    test('B2B with SRS fails for a queue of one of each piece although it clears', () => {
        const rows = [15, 15, 15, 15];
        const draws = [Piece.T, Piece.I, Piece.L, Piece.J, Piece.S, Piece.Z, Piece.O];
        const srs = new PcFinderEngine(
            { rotationSystem: 'srs', use180: false, softdrop: true, hold: true, condition: { kind: 'b2b' } }, LIMITS,
        );
        expect(srs.canClear(rows, 4, 0, draws, true)).toBe(true);
        expect(srs.canClear(rows, 4, 0, draws)).toBe(false);
    });

    test('hard drop only never meets a spin condition in a perfect clear search', () => {
        const rows = [15, 15, 15, 15];
        const draws = [Piece.T, Piece.I, Piece.L, Piece.J, Piece.S, Piece.Z, Piece.O];
        const engine = new PcFinderEngine({
            rotationSystem: 'srsPlus', use180: true, softdrop: false, hold: true,
            condition: { kind: 'tspin', lines: 0, mini: true },
        }, LIMITS);
        expect(engine.canClear(rows, 4, 0, draws, true)).toBe(true);
        expect(engine.canClear(rows, 4, 0, draws)).toBe(false);
    });
});

describe('pc finder condition pruning at its boundaries', () => {
    // Four rows with one column empty in all of them and pieces carved out on either side of it: the quad
    // (and, with at most one T, the SRS B2B) search keeps that column for the last I, so it acts as a wall
    const openColumnCase = (column: number): Case | null => {
        const h = 4;
        const rows: number[] = Array.from({ length: h }, () => 1023 & ~(1 << column));
        const pieces: Piece[] = [];
        const count = 1 + Math.floor(random() * 2);
        for (let tries = 0; tries < 300 && pieces.length < count; tries += 1) {
            const piece = pick([Piece.T, Piece.T, Piece.S, Piece.Z, Piece.L, Piece.J, Piece.I, Piece.O]);
            const rotation = Math.floor(random() * 4) as Rotation;
            const x = Math.floor(random() * 10);
            const y = Math.floor(random() * h);
            const cells = getBlocks(piece, rotation).map(([dx, dy]) => [x + dx, y + dy]);
            if (cells.every(([cx, cy]) => cx >= 0 && cx < 10 && cy >= 0 && cy < h && ((rows[cy] >> cx) & 1) === 1)) {
                cells.forEach(([cx, cy]) => { rows[cy] &= ~(1 << cx); });
                pieces.push(piece);
            }
        }
        if (pieces.length < count) {
            return null;
        }
        const order = [...pieces, Piece.I].sort(() => random() - 0.5);
        if (random() < 0.3) {
            order.push(pick([Piece.I, Piece.T]));
        }
        const hold: Piece | 0 = random() < 0.4 ? order.shift()! : 0;
        return { rows, h, hold, draws: order };
    };

    // SRS B2B on five and six rows with no T: a quad leaves one or two rows that no I can clear as a quad
    const noTCases: Case[] = [
        // Column 9 empty in rows 0-3, columns 0-3 empty in row 4: a vertical then a horizontal I clear it
        { rows: [511, 511, 511, 511, 1023 & ~15], h: 5, hold: 0, draws: [Piece.I, Piece.I] },
        { rows: [511, 511, 511, 511, 1023 & ~15, 1023 & ~15], h: 6, hold: 0, draws: [Piece.I, Piece.I, Piece.I] },
        { rows: [511, 511, 511, 511, 1023 & ~15, 1023 & ~15], h: 6, hold: Piece.I, draws: [Piece.I, Piece.I] },
    ];

    // Found by search: one column empty in all four rows, a left side whose empty cells are not a multiple
    // of four, and a plain perfect clear that fills part of that column. No quad can exist there
    const unevenCases: Case[] = [
        { rows: [1017, 499, 499, 243], h: 4, hold: 0, draws: [Piece.L, Piece.O, Piece.I, Piece.S] },
        { rows: [1011, 1017, 1017, 1011], h: 4, hold: 0, draws: [Piece.S, Piece.Z, Piece.I] },
        { rows: [975, 935, 935, 903], h: 4, hold: 0, draws: [Piece.Z, Piece.L, Piece.O, Piece.I] },
        { rows: [255, 255, 767, 127], h: 4, hold: 0, draws: [Piece.O, Piece.T, Piece.I] },
        { rows: [239, 207, 975, 967], h: 4, hold: 0, draws: [Piece.Z, Piece.O, Piece.T, Piece.I] },
        { rows: [903, 991, 961, 927], h: 4, hold: 0, draws: [Piece.I, Piece.J, Piece.I, Piece.I] },
    ];

    // Found by search: SRS B2B on five rows, kept by a quad and a T-spin
    const b2bFiveRows: Case[] = [
        { rows: [991, 783, 799, 831, 831], h: 5, hold: 0, draws: [Piece.I, Piece.T, Piece.I] },
        { rows: [1007, 911, 911, 911, 927], h: 5, hold: 0, draws: [Piece.T, Piece.T, Piece.I] },
    ];

    const PRUNED_CONDITIONS: PcFinderCondition[] = [
        { kind: 'quad' }, { kind: 'b2b' }, { kind: 'tspin', lines: 0, mini: true },
    ];

    for (const rules of RULE_SETS.slice(0, 2)) {
        const name = `${rules.rotationSystem} 180=${rules.use180}`;
        test(`pruned and unpruned verdicts and solutions match the reference (${name})`, () => {
            const mismatches: string[] = [];
            const targets: Case[] = [...noTCases, ...unevenCases, ...b2bFiveRows];
            for (const column of [0, 1, 4, 5, 8, 9]) {
                for (let made = 0, tries = 0; made < 5 && tries < 50; tries += 1) {
                    const target = openColumnCase(column);
                    if (target !== null) {
                        targets.push(target);
                        made += 1;
                    }
                }
            }
            let quadSuccess = 0;
            let quadOnlyFailure = 0;
            for (const target of targets) {
                const { rows, h, hold, draws } = target;
                const where = `rows=${rows} hold=${hold} draws=${draws}`;
                const expected = refSolve(rules, target);
                for (const condition of PRUNED_CONDITIONS) {
                    const name = label(condition);
                    const want = expected.get(name)!;
                    for (const pruning of [true, false]) {
                        const engine = new PcFinderEngine({ ...rules, condition }, LIMITS);
                        engine.pruning = pruning;
                        const verdict = engine.canClear(rows, h, hold, draws);
                        const actual = new Set<string>();
                        engine.enumerate(rows, h, hold, draws, (id) => {
                            actual.add(decodeId(id, h));
                        });
                        if (verdict !== want.verdict || actual.size !== want.solutions.size
                            || Array.from(want.solutions).some(id => !actual.has(id))) {
                            mismatches.push(`${name} pruning=${pruning} ${where} ref=${want.verdict}/${want.solutions.size}`
                                + ` got=${verdict}/${actual.size}`);
                        }
                    }
                }
                if (expected.get(label({ kind: 'quad' }))!.verdict) {
                    quadSuccess += 1;
                } else if (expected.get(label({ kind: 'none' }))!.verdict) {
                    quadOnlyFailure += 1;
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Guards against a vacuous run: the pruned states occur both where a quad exists and where only a
            // plain perfect clear does
            expect(quadSuccess).toBeGreaterThan(3);
            expect(quadOnlyFailure).toBeGreaterThan(3);
        });
    }

    test('the boards found for the boundaries are what they were found as', () => {
        const rules: PcFinderRules = { rotationSystem: 'srs', use180: false, softdrop: true, hold: true };
        for (const target of unevenCases) {
            const expected = refSolve(rules, target);
            expect(expected.get(label({ kind: 'none' }))!.verdict).toBe(true);
            expect(expected.get(label({ kind: 'quad' }))!.verdict).toBe(false);
        }
        for (const target of b2bFiveRows) {
            expect(refSolve(rules, target).get(label({ kind: 'b2b' }))!.verdict).toBe(true);
        }
    });

    // A regression check of the verdict; the pruning itself is compared with the reference above
    test('SRS B2B on five or six rows needs a T even with two I pieces', () => {
        const rules: PcFinderRules = { rotationSystem: 'srs', use180: false, softdrop: true, hold: true };
        for (const { rows, h, hold, draws } of noTCases) {
            const engine = new PcFinderEngine({ ...rules, condition: { kind: 'b2b' } }, LIMITS);
            expect(engine.canClear(rows, h, hold, draws, true)).toBe(true);
            expect(engine.canClear(rows, h, hold, draws)).toBe(false);
        }
    });
});

// The two five-row boards of the boundary tests, kept by a quad and a T-spin under SRS B2B
const b2bFiveRowsOf = (index: number): number[] => (
    index === 0 ? [991, 783, 799, 831, 831] : [1007, 911, 911, 911, 927]
);

describe('pc finder SRS B2B on seven to ten rows', () => {
    // Column 0 empty in four rows below a five-row board of the boundary tests above: the top part keeps B2B
    // with a quad and a T-spin single (or two T-spins), and its clears open the well for one more quad
    const W4 = [1022, 1022, 1022, 1022];
    const positives: Case[] = [
        { rows: [...W4, ...b2bFiveRowsOf(0)], h: 9, hold: 0, draws: [Piece.I, Piece.T, Piece.I, Piece.I] },
        { rows: [...W4, ...b2bFiveRowsOf(1)], h: 9, hold: 0, draws: [Piece.T, Piece.T, Piece.I, Piece.I] },
        // Found by search: eight rows cleared by two quads, with no T and with a T placed without a clear
        { rows: [983, 791, 631, 823, 991, 991, 991, 991], h: 8, hold: 0, draws: [Piece.L, Piece.I, Piece.Z, Piece.I] },
        {
            rows: [895, 895, 879, 839, 1019, 1019, 995, 995], h: 8, hold: 0,
            draws: [Piece.O, Piece.T, Piece.I, Piece.I],
        },
        // Column 9 empty in all eight rows and a T placed upside down on top
        { rows: [511, 511, 511, 511, 511, 511, 509, 504], h: 8, hold: 0, draws: [Piece.T, Piece.I, Piece.I] },
        { rows: [511, 511, 511, 511, 511, 511, 509, 504], h: 8, hold: Piece.I, draws: [Piece.I, Piece.T] },
    ];
    // Found by search: a plain perfect clear exists, but B2B cannot be kept with these T and I pieces
    const negatives: Case[] = [
        {
            rows: [767, 639, 103, 15, 511, 505, 1017], h: 7, hold: 0,
            draws: [Piece.I, Piece.O, Piece.I, Piece.L, Piece.S],
        },
        { rows: [767, 575, 511, 511, 511, 383, 519, 991], h: 8, hold: 0, draws: [Piece.T, Piece.L, Piece.J, Piece.I] },
        {
            rows: [895, 893, 893, 888, 1022, 1022, 1018, 1009], h: 8, hold: 0,
            draws: [Piece.T, Piece.J, Piece.I, Piece.I],
        },
        {
            rows: [959, 927, 799, 983, 983, 997, 1009, 1009, 1021], h: 9, hold: 0,
            draws: [Piece.O, Piece.I, Piece.J, Piece.I, Piece.J],
        },
        {
            rows: [895, 895, 799, 991, 991, 799, 319, 511, 463, 463], h: 10, hold: 0,
            draws: [Piece.I, Piece.O, Piece.O, Piece.I, Piece.L],
        },
        {
            rows: [895, 575, 511, 511, 511, 511, 1022, 1022, 1022, 1022], h: 10, hold: 0,
            draws: [Piece.I, Piece.T, Piece.I],
        },
        {
            rows: [1019, 1019, 1019, 1019, 831, 639, 1007, 967, 767, 575], h: 10, hold: 0,
            draws: [Piece.T, Piece.J, Piece.S, Piece.I],
        },
        // The two five-row boards stacked: each part keeps B2B alone, but not in this order
        {
            rows: [...b2bFiveRowsOf(1), ...b2bFiveRowsOf(0)], h: 10, hold: 0,
            draws: [Piece.T, Piece.T, Piece.I, Piece.I, Piece.T, Piece.I],
        },
    ];

    for (const rules of RULE_SETS.slice(0, 2)) {
        const name = `${rules.rotationSystem} 180=${rules.use180}`;
        test(`pruned and unpruned verdicts and solutions match the reference (${name})`, () => {
            const mismatches: string[] = [];
            const verdicts: boolean[] = [];
            for (const target of [...positives, ...negatives]) {
                const { rows, h, hold, draws } = target;
                const where = `rows=${rows} hold=${hold} draws=${draws}`;
                const expected = refSolve(rules, target);
                if (rules.rotationSystem === 'srs') {
                    verdicts.push(expected.get(label({ kind: 'b2b' }))!.verdict);
                    if (!expected.get(label({ kind: 'none' }))!.verdict) {
                        mismatches.push(`no plain perfect clear ${where}`);
                    }
                }
                for (const condition of [{ kind: 'b2b' }, { kind: 'quad' }] as PcFinderCondition[]) {
                    const name = label(condition);
                    const want = expected.get(name)!;
                    for (const pruning of [true, false]) {
                        const engine = new PcFinderEngine({ ...rules, condition }, LIMITS);
                        engine.pruning = pruning;
                        const verdict = engine.canClear(rows, h, hold, draws);
                        const actual = new Set<string>();
                        engine.enumerate(rows, h, hold, draws, (id) => {
                            actual.add(decodeId(id, h));
                        });
                        if (verdict !== want.verdict || actual.size !== want.solutions.size
                            || Array.from(want.solutions).some(id => !actual.has(id))) {
                            mismatches.push(`${name} pruning=${pruning} ${where} ref=${want.verdict}/${want.solutions.size}`
                                + ` got=${verdict}/${actual.size}`);
                        }
                        if (verdict) {
                            const replayed = replaySteps(rules, rows, engine.witness(rows, h, hold, draws).steps());
                            if (typeof replayed === 'string' || !meets(condition, replayed, rules)) {
                                mismatches.push(`witness ${name} pruning=${pruning} ${where} ${replayed}`);
                            }
                        }
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            if (rules.rotationSystem === 'srs') {
                expect(verdicts).toEqual([...positives.map(() => true), ...negatives.map(() => false)]);
            }
        });
    }
});

describe('pc finder with one piece left and checks that hold only without T-spin doubles', () => {
    // One piece carved out of full rows: often under an overhang, so soft drop and spins decide
    const lastPieceCase = (): Case | null => {
        const h = 1 + Math.floor(random() * 4);
        const rows: number[] = Array.from({ length: h }, () => 1023);
        const piece = pick([Piece.T, Piece.T, Piece.T, Piece.I, Piece.I, Piece.L, Piece.J, Piece.S, Piece.Z, Piece.O]);
        const rotation = Math.floor(random() * 4) as Rotation;
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * h);
        const cells = getBlocks(piece, rotation).map(([dx, dy]) => [x + dx, y + dy]);
        if (!cells.every(([cx, cy]) => cx >= 0 && cx < 10 && cy >= 0 && cy < h)) {
            return null;
        }
        cells.forEach(([cx, cy]) => { rows[cy] &= ~(1 << cx); });
        if (rows.some(row => row === 1023)) {
            return null;
        }
        const other = pick([Piece.T, Piece.I, Piece.O, piece]);
        const shape = Math.floor(random() * 4);
        const draws = shape === 0 ? [piece] : shape === 1 ? [other, piece] : shape === 2 ? [piece, other] : [other];
        const hold: Piece | 0 = shape === 3 ? piece : 0;
        return { rows, h, hold, draws };
    };

    // The spin reference walks soft-drop moves only; hard drop is compared without a condition elsewhere
    const rules: PcFinderRules[] = [
        ...RULE_SETS, { rotationSystem: 'srsPlus', use180: false, softdrop: true, hold: true },
    ];
    for (const rule of rules) {
        const name = `${rule.rotationSystem} 180=${rule.use180} softdrop=${rule.softdrop} hold=${rule.hold}`;
        test(`the last piece agrees with the reference under every condition (${name})`, () => {
            const mismatches: string[] = [];
            const successes = new Map<string, number>();
            for (let made = 0; made < 60;) {
                const target = lastPieceCase();
                if (target === null) {
                    continue;
                }
                made += 1;
                const { rows, h, hold, draws } = target;
                const where = `rows=${rows} hold=${hold} draws=${draws}`;
                const expected = refSolve(rule, target);
                for (const condition of CONDITIONS) {
                    const want = expected.get(label(condition))!;
                    for (const pruning of [true, false]) {
                        const engine = new PcFinderEngine({ ...rule, condition }, LIMITS);
                        engine.pruning = pruning;
                        const verdict = engine.canClear(rows, h, hold, draws);
                        const actual = new Set<string>();
                        engine.enumerate(rows, h, hold, draws, (id) => {
                            actual.add(decodeId(id, h));
                        });
                        if (verdict !== want.verdict || actual.size !== want.solutions.size) {
                            mismatches.push(`${label(condition)} pruning=${pruning} ${where} ref=${want.verdict}`);
                        }
                    }
                    if (want.verdict) {
                        successes.set(label(condition), (successes.get(label(condition)) || 0) + 1);
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Guards against a vacuous run. A T-spin needs an overhang, and with one piece left nothing is
            // open under one, so the conditions succeed by quads and (SRS+ B2B) perfect clears only
            expect(successes.get(label({ kind: 'none' })) || 0).toBeGreaterThan(10);
            expect(successes.get(label({ kind: 'quad' })) || 0).toBeGreaterThan(0);
            expect(successes.get(label({ kind: 'b2b' })) || 0).toBeGreaterThan(0);
        });
    }

    test('a T-spin double that clears two rows apart is not pruned by the checkerboard', () => {
        // Found by review: SRS B2B on six rows. A T-spin double into column 6 clears rows 1 and 3 and lowers row 2
        // by one, so its cells change colour; O, J and J follow and an upright I in column 7 makes the quad
        const target: Case = {
            rows: [895, 959, 799, 959, 11, 104], h: 6, hold: 0, draws: [Piece.T, Piece.O, Piece.J, Piece.J, Piece.I],
        };
        const rules: PcFinderRules = {
            rotationSystem: 'srs', use180: false, softdrop: true, hold: true, condition: { kind: 'b2b' },
        };
        expect(refSolve(rules, target).get(label({ kind: 'b2b' }))!.verdict).toBe(true);
        for (const pruning of [true, false]) {
            const engine = new PcFinderEngine(rules, LIMITS);
            engine.pruning = pruning;
            expect(engine.canClear(target.rows, 6, 0, target.draws)).toBe(true);
        }
    });
});

describe('pc finder tiling of four rows that only a last upright I may clear', () => {
    // Found by search: the open column, checkerboard and region checks pass and a plain perfect clear exists,
    // but the pieces cannot tile the empty cells with an upright I among them
    const untileable: Case[] = [
        { rows: [638, 574, 758, 582], h: 4, hold: 0, draws: [Piece.L, Piece.L, Piece.I, Piece.O] },
        { rows: [1007, 1004, 992, 1001], h: 4, hold: 0, draws: [Piece.S, Piece.I, Piece.I, Piece.O] },
        { rows: [895, 867, 867, 871], h: 4, hold: 0, draws: [Piece.S, Piece.I, Piece.J, Piece.I] },
        { rows: [1022, 974, 910, 966], h: 4, hold: 0, draws: [Piece.I, Piece.T, Piece.O, Piece.T] },
    ];
    // Column 9 empty in all four rows and columns 7-8 in the top two: an O and an upright I. Which pieces the
    // queue can still supply: with hold, two placements take two of the next three pieces (the held one first)
    const WELL = [511, 511, 127, 127];
    const supply: Case[] = [
        { rows: WELL, h: 4, hold: 0, draws: [Piece.O, Piece.I] },
        { rows: WELL, h: 4, hold: 0, draws: [Piece.Z, Piece.O, Piece.I] },
        { rows: WELL, h: 4, hold: 0, draws: [Piece.Z, Piece.S, Piece.O, Piece.I] },
        { rows: WELL, h: 4, hold: Piece.I, draws: [Piece.O] },
        { rows: WELL, h: 4, hold: Piece.Z, draws: [Piece.O, Piece.I] },
        { rows: WELL, h: 4, hold: Piece.Z, draws: [Piece.S, Piece.O, Piece.I] },
    ];
    const rulesOf = (hold: boolean): PcFinderRules => ({ hold, rotationSystem: 'srs', use180: false, softdrop: true });

    for (const hold of [true, false]) {
        test(`pruned and unpruned verdicts and solutions match the reference (srs hold=${hold})`, () => {
            const rules = rulesOf(hold);
            const mismatches: string[] = [];
            const verdicts: boolean[] = [];
            for (const target of [...untileable, ...supply]) {
                const { rows, h, draws } = target;
                const start = hold ? target.hold : 0;
                const where = `rows=${rows} hold=${start} draws=${draws}`;
                const expected = refSolve(rules, { ...target, hold: start });
                for (const condition of [{ kind: 'quad' }, { kind: 'b2b' }] as PcFinderCondition[]) {
                    const want = expected.get(label(condition))!;
                    verdicts.push(want.verdict);
                    for (const pruning of [true, false]) {
                        const engine = new PcFinderEngine({ ...rules, condition }, LIMITS);
                        engine.pruning = pruning;
                        const verdict = engine.canClear(rows, h, start, draws);
                        const actual = new Set<string>();
                        engine.enumerate(rows, h, start, draws, (id) => {
                            actual.add(decodeId(id, h));
                        });
                        if (verdict !== want.verdict || actual.size !== want.solutions.size
                            || Array.from(want.solutions).some(id => !actual.has(id))) {
                            mismatches.push(`${label(condition)} pruning=${pruning} ${where}`
                                + ` ref=${want.verdict}/${want.solutions.size} got=${verdict}/${actual.size}`);
                        }
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Guards against a vacuous run: both outcomes occur
            expect(verdicts.filter(v => v).length).toBeGreaterThan(2);
            expect(verdicts.filter(v => !v).length).toBeGreaterThan(2);
        });
    }

    test('the boards found by search are what they were found as', () => {
        for (const target of untileable) {
            const expected = refSolve(rulesOf(true), target);
            expect(expected.get(label({ kind: 'none' }))!.verdict).toBe(true);
            expect(expected.get(label({ kind: 'quad' }))!.verdict).toBe(false);
        }
    });

    // The tiling check itself, with its cache and its clock
    interface Internals {
        tileNodes: number;
        tileKeys?: Uint32Array;
        tileValues?: Uint8Array;
        tilable(rows: number[], hold: number, draws: Piece[], i: number, need: number): boolean;
    }
    const internals = (engine: PcFinderEngine): Internals => engine as unknown as Internals;
    const quadEngine = (): PcFinderEngine => (
        new PcFinderEngine({ ...rulesOf(true), condition: { kind: 'quad' } }, LIMITS)
    );

    test('the same board with other pieces gets its own answer', () => {
        const engine = internals(quadEngine());
        for (let pass = 0; pass < 2; pass += 1) {
            expect(engine.tilable(WELL, 0, [Piece.O, Piece.I], 0, 2)).toBe(true);
            expect(engine.tilable(WELL, 0, [Piece.S, Piece.I], 0, 2)).toBe(false);
            expect(engine.tilable(WELL, 0, [Piece.Z, Piece.S, Piece.O, Piece.I], 0, 2)).toBe(false);
            expect(engine.tilable(WELL, 0, [Piece.Z, Piece.S, Piece.O, Piece.I], 1, 2)).toBe(true);
        }
    });

    test('a cached answer is not taken for a key one bit away', () => {
        // Pairs of tilings one bit apart in each part of the key, with opposite answers: a cell of row 0 and of
        // row 3, an O (piece counts kept with row 3) and the I count (kept on its own)
        type Call = [number[], Piece[], number];
        // Columns 7-9 empty: three upright I pieces fill them
        const OPEN3 = [127, 127, 127, 127];
        const pairs: [Call, Call][] = [
            [[WELL, [Piece.O, Piece.I], 2], [[510, 511, 127, 127], [Piece.O, Piece.I], 2]],
            [[WELL, [Piece.O, Piece.I], 2], [[511, 511, 127, 126], [Piece.O, Piece.I], 2]],
            [[WELL, [Piece.S, Piece.I], 2], [WELL, [Piece.S, Piece.I, Piece.O], 2]],
            [[OPEN3, [Piece.I, Piece.O], 2], [OPEN3, [Piece.I, Piece.I, Piece.I, Piece.O], 3]],
        ];
        const slotOf = (engine: Internals): number => engine.tileValues!.findIndex(v => v !== 0);
        for (const [[rowsA, drawsA, needA], [rowsB, drawsB, needB]] of pairs) {
            const first = internals(quadEngine());
            const answerA = first.tilable(rowsA, 0, drawsA, 0, needA);
            const slotA = slotOf(first);
            const second = internals(quadEngine());
            const answerB = second.tilable(rowsB, 0, drawsB, 0, needB);
            const slotB = slotOf(second);
            expect(answerA).not.toBe(answerB);
            let differing = 0;
            for (let w = 0; w < 3; w += 1) {
                let x = first.tileKeys![slotA * 3 + w] ^ second.tileKeys![slotB * 3 + w];
                for (; x !== 0; x &= x - 1) differing += 1;
            }
            expect(differing).toBe(1);
            // Moves the first key and its answer into the slot of the second, as a collision would leave them
            const engine = internals(quadEngine());
            expect(engine.tilable(rowsB, 0, drawsB, 0, needB)).toBe(answerB);
            for (let w = 0; w < 3; w += 1) engine.tileKeys![slotB * 3 + w] = first.tileKeys![slotA * 3 + w];
            engine.tileValues![slotB] = first.tileValues![slotA];
            expect(engine.tilable(rowsB, 0, drawsB, 0, needB)).toBe(answerB);
        }
    });

    test('a tiling cut short by the time limit is not kept', () => {
        const engine = quadEngine();
        const empty = [0, 0, 0, 0];
        // The pieces of the B input: any ten of them tile the empty four rows
        const draws = [
            Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S, Piece.I, Piece.O, Piece.T, Piece.L,
        ];
        engine.now = () => 1;
        engine.deadline = 0;
        // The next node checks the clock
        internals(engine).tileNodes = 4095;
        expect(() => internals(engine).tilable(empty, 0, draws, 0, 10)).toThrow(PC_FINDER_TIMEOUT);
        engine.deadline = Infinity;
        const fresh = internals(quadEngine()).tilable(empty, 0, draws, 0, 10);
        expect(fresh).toBe(true);
        expect(internals(engine).tilable(empty, 0, draws, 0, 10)).toBe(fresh);
    });
});
