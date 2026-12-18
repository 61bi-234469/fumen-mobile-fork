// Spins of the engine against evaluatePlacement (NFR-ACC-03): the classification built into placement
// generation, and the pose and evidence that annotate hands to the import.
import { Piece, Rotation } from '../../enums';
import { evaluatePlacement } from '../../input_stats';
import { getBlockPositions } from '../../piece';
import {
    PC_FINDER_PIECES, PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine, PcFinderRules, pcFinderCellsOf,
} from '../engine';
import { presetOf, refSpinPlacements, SPIN_RANK, toField } from './fixtures/spin_reference';

let seed = 20261216;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

const LIMITS = { memoLimit: 8000000, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT };
const SPIN_NAMES = ['none', 'mini', 'full'];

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

// T-spin double and triple slots at every column, both hands, with a random roof: random boards alone
// rarely hold a full T-spin
const slotBoards = (): number[][] => {
    const boards: number[][] = [];
    for (let c = 1; c <= 8; c += 1) {
        for (const side of [-1, 1]) {
            const roof = randomRows(1, 0.3)[0] | (1 << (c + side));
            boards.push([1023 & ~(1 << c), 1023 & ~(7 << (c - 1)), roof & ~(1 << c) & ~(1 << (c - side))]);
            // T-spin triple: a vertical slot under an overhang
            boards.push([1023 & ~(1 << c), 1023 & ~(3 << (side < 0 ? c - 1 : c)), 1023 & ~(1 << c), roof & ~(1 << c)]);
        }
    }
    return boards;
};

// B2B needs the spin of every placement, so the engine classifies them
const withSpin = (rules: PcFinderRules): PcFinderRules => ({ ...rules, condition: { kind: 'b2b' } });

const RULE_SETS: PcFinderRules[] = [
    { rotationSystem: 'srs', use180: false, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: true, softdrop: true, hold: true },
    { rotationSystem: 'srsPlus', use180: false, softdrop: true, hold: true },
];

describe('pc finder spins against evaluatePlacement', () => {
    for (const rules of RULE_SETS) {
        test(`classification and annotation (${rules.rotationSystem} 180=${rules.use180})`, () => {
            const mismatches: string[] = [];
            const tally = [0, 0, 0];
            let otherSpins = 0;
            const preset = presetOf(rules);
            const boards: number[][] = slotBoards();
            for (let n = 0; n < 150; n += 1) {
                boards.push(randomRows(1 + (n % 10), 0.45 + random() * 0.4));
            }
            for (const rows of boards) {
                const h = rows.length;
                const field = toField(rows);
                const engine = new PcFinderEngine(withSpin(rules), LIMITS);
                const plain = new PcFinderEngine(rules, LIMITS);
                for (const piece of PC_FINDER_PIECES) {
                    const expected = refSpinPlacements(field, h, piece, rules);
                    const placements = engine.placements(rows, h, piece);
                    // Without a condition that needs it, no spin is computed
                    if (plain.placements(rows, h, piece).some(p => p.spin !== 0)) {
                        mismatches.push(`plain spin piece=${piece} rows=${rows}`);
                    }
                    for (const p of placements) {
                        const cellsKey = pcFinderCellsOf(p).join(',');
                        const label = `piece=${piece} rows=${rows} cells=${cellsKey}`;
                        const ref = expected.get(cellsKey);
                        if (ref === undefined) {
                            mismatches.push(`extra ${label}`);
                            continue;
                        }
                        const want = SPIN_RANK[ref.result.spin];
                        tally[want] += 1;
                        if (want > 0 && piece !== Piece.T) {
                            otherSpins += 1;
                        }
                        if (p.spin !== want) {
                            mismatches.push(`spin ${label} ref=${ref.result.spin} got=${SPIN_NAMES[p.spin]}`);
                        }
                        // The pose kept for the best spin covers the same cells
                        const pose = getBlockPositions(piece, p.rotation, p.x, p.y)
                            .map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b).join(',');
                        if (pose !== cellsKey) {
                            mismatches.push(`pose ${label}`);
                        }
                        const note = plain.annotate(rows, h, piece, p.cellsKey, p.rotation, p.x, p.y);
                        if (SPIN_RANK[note.spin] !== want) {
                            mismatches.push(`annotate ${label} ref=${ref.result.spin} got=${note.spin}`);
                            continue;
                        }
                        const notePose = getBlockPositions(piece, note.rotation, note.x, note.y)
                            .map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b).join(',');
                        if (notePose !== cellsKey || (note.spin === 'none') !== (note.evidence === undefined)) {
                            mismatches.push(`annotate pose ${label}`);
                            continue;
                        }
                        // What the import writes makes INPUT see the same spin
                        const move = { type: piece, rotation: note.rotation, coordinate: { x: note.x, y: note.y } };
                        const replayed = evaluatePlacement(field, move, preset, note.evidence);
                        if (replayed.spin !== note.spin) {
                            mismatches.push(`replay ${label} annotate=${note.spin} input=${replayed.spin}`);
                        }
                    }
                    if (placements.length !== expected.size) {
                        mismatches.push(`count piece=${piece} rows=${rows} ref=${expected.size} got=${placements.length}`);
                    }
                }
            }
            expect(mismatches.slice(0, 10)).toEqual([]);
            // Both kinds of spin occur, so the comparison is not vacuous
            expect(tally[1]).toBeGreaterThan(10);
            expect(tally[2]).toBeGreaterThan(10);
            // SRS+ All-Mini spins every piece; SRS spins only T
            if (rules.rotationSystem === 'srsPlus') {
                expect(otherSpins).toBeGreaterThan(20);
            } else {
                expect(otherSpins).toBe(0);
            }
        });
    }

    // A T-spin double slot: T pointing down into column 4 of row 0, overhang at column 3 of row 2
    const TSD_ROWS = [1023 & ~(1 << 4), 1023 & ~(7 << 3), (1 << 3) | 0b1100000111];

    test('a T-spin double slot is full with SRS and with SRS+', () => {
        for (const rules of RULE_SETS) {
            const engine = new PcFinderEngine(rules, LIMITS);
            const note = engine.annotate(TSD_ROWS, 3, Piece.T, cellsKeyOf([4, 13, 14, 15]), Rotation.Reverse, 4, 1);
            expect(note.spin).toBe('full');
            expect(note.rotation).toBe(Rotation.Reverse);
            expect(note.evidence).toBeDefined();
        }
    });

    test('a spin from the sixth 180 kick carries the direction alone, and INPUT still finds it', () => {
        const rules = RULE_SETS[1];
        const rows = [144, 578, 180, 29, 352, 114];
        const cells = '31,40,41,42';
        const field = toField(rows);
        // The reference reaches this T only through the 180 kick with index 5
        const ref = refSpinPlacements(field, 6, Piece.T, rules).get(cells)!;
        expect(ref.result.spin).toBe('mini');
        expect(ref.evidence).toEqual({ direction: '180', kickIndex: 5 });

        const engine = new PcFinderEngine(withSpin(rules), LIMITS);
        const p = engine.placements(rows, 6, Piece.T).find(item => pcFinderCellsOf(item).join(',') === cells)!;
        expect(p.spin).toBe(1);
        const note = engine.annotate(rows, 6, Piece.T, p.cellsKey, p.rotation, p.x, p.y);
        // The token keeps kick indexes 0 to 4 only, so the sixth is written without one
        expect(note.spin).toBe('mini');
        expect(note.evidence).toEqual({ direction: '180' });
        const move = { type: Piece.T, rotation: note.rotation, coordinate: { x: note.x, y: note.y } };
        expect(evaluatePlacement(field, move, presetOf(rules), note.evidence).spin).toBe('mini');
    });

    test('SRS keeps 180 out of the kick table, so no evidence is a 180 rotation', () => {
        const engine = new PcFinderEngine({ ...RULE_SETS[0], use180: true }, LIMITS);
        for (let n = 0; n < 40; n += 1) {
            const h = 2 + (n % 4);
            const rows = randomRows(h, 0.6);
            for (const piece of PC_FINDER_PIECES) {
                for (const p of new PcFinderEngine(withSpin(RULE_SETS[0]), LIMITS).placements(rows, h, piece)) {
                    const note = engine.annotate(rows, h, piece, p.cellsKey, p.rotation, p.x, p.y);
                    expect(note.evidence === undefined || note.evidence.direction !== '180').toBe(true);
                }
            }
        }
    });
});

function cellsKeyOf(cells: number[]): number {
    const sorted = cells.slice().sort((a, b) => a - b);
    return (((((sorted[0] << 7) | sorted[1]) << 7) | sorted[2]) << 7) | sorted[3];
}
