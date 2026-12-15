// Conditional verdicts and solution sets of the engine against a memo-free reference that plays every
// order on Field and judges each placement with evaluatePlacement and advanceStats (NFR-ACC-03).
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { advanceStats, evaluatePlacement, InputStats, PlacementResult } from '../../input_stats';
import { getBlocks } from '../../piece';
import { PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine, PcFinderRules } from '../engine';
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
    { kind: 'allspin', excludeT: false },
    { kind: 'allspin', excludeT: true },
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
    case 'allspin':
        return results.some(r => r.clearedLines > 0 && r.spin !== 'none'
            && !(condition.excludeT && r.piece === Piece.T));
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

const decodeId = (id: string): string => (
    id.split('.').map((text) => {
        const value = parseInt(text, 36);
        const cells = [
            Math.floor(value / 262144) % 64, Math.floor(value / 4096) % 64, Math.floor(value / 64) % 64, value % 64,
        ];
        return `${Math.floor(value / 16777216)}:${cells.join(',')}`;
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
                    if (condition.kind === 'allspin' && rules.rotationSystem !== 'srsPlus') {
                        continue;
                    }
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
                        actual.add(decodeId(id));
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
                        if (!want.solutions.has(decodeId(found.id)) || typeof replayed === 'string'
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
            condition: { kind: 'allspin', excludeT: false },
        }, LIMITS);
        expect(engine.canClear(rows, 4, 0, draws, true)).toBe(true);
        expect(engine.canClear(rows, 4, 0, draws)).toBe(false);
    });
});
