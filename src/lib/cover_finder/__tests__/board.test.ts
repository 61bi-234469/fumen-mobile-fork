import { Piece, Rotation } from '../../enums';
import { evaluatePlacement } from '../../input_stats';
import { getBlocks } from '../../piece';
import { COVER_PIECES, CoverBoard, CoverBoardRules, coverCellsKey, coverShapeOf } from '../board';
import { comparePoses, refLandings, toField } from './fixtures/cover_reference';

let seed = 20261216;
const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
};

const decode = (key: number): number[] => [
    Math.floor(key / 16777216), Math.floor(key / 65536) % 256, Math.floor(key / 256) % 256, key % 256,
];

// Uneven stacks with holes and overhangs, sometimes reaching near the spawn. `height`: exactly as many rows
const randomRows = (height?: number): number[] => {
    const rows: number[] = [];
    const tall = random() < 0.25;
    const heights = Array.from({ length: 10 }, () => Math.floor(random() * (height ?? (tall ? 21 : 7))));
    for (let y = 0; y < 23; y += 1) {
        let row = 0;
        for (let x = 0; x < 10; x += 1) {
            if (y < heights[x] && random() < 0.85) row |= 1 << x;
        }
        if (row === 1023) row &= ~(1 << Math.floor(random() * 10));
        rows.push(row);
    }
    if (height !== undefined) rows[height - 1] |= 1 << Math.floor(random() * 10);
    return rows;
};

// The piece somewhere in the low rows, whatever is there
const randomCells = (piece: Piece): number => {
    for (;;) {
        const cells = getBlocks(piece, Math.floor(random() * 4) as Rotation);
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * 8);
        if (cells.every(([dx, dy]) => x + dx >= 0 && x + dx < 10 && y + dy >= 0)) {
            return coverCellsKey(cells.map(([dx, dy]) => (y + dy) * 10 + x + dx));
        }
    }
};

const RULES: CoverBoardRules[] = [
    { rotationSystem: 'srs', use180: false, softdrop: true },
    { rotationSystem: 'srs', use180: false, softdrop: false },
    { rotationSystem: 'srsPlus', use180: true, softdrop: true },
    { rotationSystem: 'srsPlus', use180: true, softdrop: false },
    { rotationSystem: 'srsPlus', use180: false, softdrop: true },
];

const compare = (rows: number[], piece: Piece, rules: CoverBoardRules) => {
    const field = toField(rows);
    const board = new CoverBoard(rules);
    const found = board.placements(rows, piece);
    const expected = refLandings(field, piece, rules);
    const preset = rules.rotationSystem === 'srsPlus' ? 'tetrioS2' : 'ppt';
    // The order is compared as well: the state numbers and the representatives follow it
    expect(Array.from(found.keys(), key => decode(key).join(','))).toEqual(
        Array.from(expected).sort(([, a], [, b]) => comparePoses(a.first, b.first)).map(([key]) => key),
    );
    found.forEach((landing, key) => {
        const ref = expected.get(decode(key).join(','))!;
        const spinName = ['none', 'mini', 'full'][landing.spin];
        expect(spinName).toBe(ref.result.spin);
        // The pose and evidence the landing reports give the same verdict through INPUT's own rules
        const move = { type: piece, rotation: landing.rotation, coordinate: { x: landing.x, y: landing.y } };
        expect(field.canPut(piece, landing.rotation, landing.x, landing.y)).toBe(true);
        expect(field.isOnGround(piece, landing.rotation, landing.x, landing.y)).toBe(true);
        expect(evaluatePlacement(field, move, preset, landing.evidence).spin).toBe(ref.result.spin);
        if (landing.spin === 0) {
            expect(landing.evidence).toBeUndefined();
        }
    });
    // Asked for some cells only, among them some that cannot be reached: the same landings in the same order
    for (const share of [0.15, 0.7]) {
        const targets = new Set(Array.from(found.keys()).filter(() => random() < share));
        for (let n = 0; n < 6; n += 1) targets.add(randomCells(piece));
        expect(Array.from(board.placements(rows, piece, targets)))
            .toEqual(Array.from(found).filter(([key]) => targets.has(key)));
    }
};

describe('CoverBoard', () => {
    test('matches the reference on random boards for every piece and rule set', () => {
        for (let round = 0; round < 40; round += 1) {
            const rows = randomRows();
            for (const rules of RULES) {
                for (const piece of COVER_PIECES) {
                    compare(rows, piece, rules);
                }
            }
        }
    });

    // The flood starts above the stack up to twelve rows, and at the spawn from thirteen
    test.each([11, 12, 13])('matches the reference on stacks of %i rows', (height) => {
        for (let round = 0; round < 6; round += 1) {
            const rows = randomRows(height);
            for (const rules of RULES) {
                for (const piece of COVER_PIECES) {
                    compare(rows, piece, rules);
                }
            }
        }
    });

    test('an empty board gives every floor placement and no spin', () => {
        const rows = Array.from({ length: 23 }, () => 0);
        const board = new CoverBoard({ rotationSystem: 'srsPlus', use180: true, softdrop: true });
        const landings = board.placements(rows, Piece.O);
        expect(landings.size).toBe(9);
        landings.forEach(landing => expect(landing.spin).toBe(0));
    });

    test('a blocked spawn leaves no placement', () => {
        const rows = Array.from({ length: 23 }, () => 0);
        rows[20] = 0b0000110000;
        const board = new CoverBoard({ rotationSystem: 'srs', use180: false, softdrop: true });
        expect(board.placements(rows, Piece.T).size).toBe(0);
    });

    test('a TSD slot: full T-spin with soft drop, none with hard drop only', () => {
        // Rows 0-1 filled except a T slot at columns 3-5, with an overhang at (3, 2)
        const rows = Array.from({ length: 23 }, () => 0);
        rows[0] = 1023 & ~(1 << 4);
        rows[1] = 1023 & ~((1 << 3) | (1 << 4) | (1 << 5));
        rows[2] = 1 << 3 | 1 << 2 | 1 << 1 | 1;
        const key = coverCellsKey([4, 13, 14, 15]);
        const soft = new CoverBoard({ rotationSystem: 'srs', use180: false, softdrop: true }).placements(rows, Piece.T);
        expect(soft.get(key)!.spin).toBe(2);
        expect(soft.get(key)!.tCorner).toBe(true);
        expect(soft.get(key)!.rotation).toBe(Rotation.Reverse);
        const board = new CoverBoard({ rotationSystem: 'srs', use180: false, softdrop: true });
        expect(board.placements(rows, Piece.T, new Set([key])).get(key)).toEqual(soft.get(key));
        // Without the overhang a straight drop reaches the slot, but two corners do not make a spin
        const open = [...rows.slice(0, 2), ...Array.from({ length: 21 }, () => 0)];
        expect(board.placements(open, Piece.T, new Set([key])).get(key)!.spin).toBe(0);
        const hard = new CoverBoard({ rotationSystem: 'srs', use180: false, softdrop: false })
            .placements(rows, Piece.T);
        expect(hard.has(key)).toBe(false);
    });

    test('hard drop only keeps a rotation that ends without falling', () => {
        // A stack up to row 18 with a hole at (4, 19): two clockwise turns at spawn height put a T pointing down
        // into it without falling, and (3, 21) is the third corner
        const rows = Array.from({ length: 23 }, () => 0);
        for (let y = 0; y < 19; y += 1) rows[y] = 1023;
        rows[19] = 1023 & ~(1 << 4);
        rows[21] = 1 << 3;
        const rules = { rotationSystem: 'srs' as const, use180: false, softdrop: false };
        compare(rows, Piece.T, rules);
        const landing = new CoverBoard(rules).placements(rows, Piece.T).get(coverCellsKey([194, 203, 204, 205]));
        expect(landing).toBeDefined();
        expect(landing!.spin).toBe(2);
        expect(landing!.rotation).toBe(Rotation.Reverse);
        const soft = new CoverBoard({ ...rules, softdrop: true }).placements(rows, Piece.T);
        expect(soft.get(coverCellsKey([194, 203, 204, 205]))!.spin).toBe(2);
    });

    test('SRS gives no 180 evidence', () => {
        for (let round = 0; round < 10; round += 1) {
            const rows = randomRows();
            const landings = new CoverBoard({ rotationSystem: 'srs', use180: true, softdrop: true })
                .placements(rows, Piece.T);
            landings.forEach((landing) => {
                if (landing.evidence !== undefined) expect(landing.evidence.direction).not.toBe('180');
            });
        }
    });

    test('cell keys keep cells at index 64 and above apart', () => {
        expect(coverCellsKey([0, 1, 2, 70])).not.toBe(coverCellsKey([0, 1, 3, 6]));
        expect(coverCellsKey([229, 0, 100, 64])).toBe(coverCellsKey([0, 64, 100, 229]));
        expect(coverShapeOf(Piece.I, coverCellsKey([220, 221, 222, 223]))).toBe(true);
        expect(coverShapeOf(Piece.O, coverCellsKey([0, 1, 10, 11]))).toBe(true);
        expect(coverShapeOf(Piece.O, coverCellsKey([0, 1, 2, 3]))).toBe(false);
        expect(coverShapeOf(Piece.T, coverCellsKey([4, 13, 14, 15]))).toBe(true);
    });
});
