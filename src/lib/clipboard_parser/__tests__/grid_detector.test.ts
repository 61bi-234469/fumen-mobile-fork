import { detectFieldGrid } from '../grid_detector';
import {
    fillRect,
    makeSyntheticNegativeImage,
    renderSyntheticBoard,
} from './fixtures/synthetic_board';

const STANDARD_20_ROWS = [
    '..........',
    '....SS....',
    '...SS.....',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    '..........',
    'ZZ..OO..LL',
    '.ZZ.OO..L.',
    'TTT.JJ..LI',
    '.T..J..SSI',
    'GGGG.GGGGG',
];

describe('grid_detector', () => {
    test('detects exact 10x20 grid with grid lines accurately', () => {
        const img = renderSyntheticBoard(STANDARD_20_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 28, g: 28, b: 28 },
        });
        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(20);
        expect(Math.abs(grid!.x0)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(grid!.y0)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(grid!.cellWidth - 20)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(grid!.cellHeight - 20)).toBeLessThanOrEqual(0.5);
        expect(grid!.confidence).toBeGreaterThan(0.7);
    });

    test('detects exact 10x20 grid without grid lines', () => {
        const img = renderSyntheticBoard(STANDARD_20_ROWS, {
            cellWidth: 22,
            gridLineColor: null,
        });
        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(20);
        expect(Math.abs(grid!.cellWidth - 22)).toBeLessThanOrEqual(0.6);
        expect(Math.abs(grid!.cellHeight - 22)).toBeLessThanOrEqual(0.6);
        expect(grid!.confidence).toBeGreaterThan(0.7);
    });

    test('strips asymmetric borders and top/bottom margins cleanly', () => {
        const rows7 = [
            '..........',
            '..SS......',
            '.SS.......',
            '.ZJ......I',
            'ZZJ..T.LLI',
            'ZJJ.TTOOLI',
            'IIII.TOOLI',
        ];
        const img = renderSyntheticBoard(rows7, {
            cellWidth: 20,
            gridLineColor: { r: 45, g: 45, b: 45 },
            marginLeft: 12,
            marginRight: 10,
            marginTop: 10,
            marginBottom: 8,
            marginColor: { r: 60, g: 60, b: 60 },
        });
        // Add a white top bar over the top margin like fumen exports
        fillRect(img, 0, 0, img.width, 5, { r: 255, g: 255, b: 255 });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(7);
        expect(Math.abs(grid!.x0 - 12)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(grid!.y0 - 10)).toBeLessThanOrEqual(1.5);
        expect(Math.abs(grid!.cellWidth - 20)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(grid!.cellHeight - 20)).toBeLessThanOrEqual(0.5);
    });

    test('includes clipped top partial row when visible portion >= 45% without stretching cellHeight', () => {
        const rows10 = [
            'OO.......I',
            'OOZ......I',
            'GZZ.....LI',
            'GZ...JLLLI',
            'GGG..JJJGG',
            'GGG...GGGG',
            'GGTTTSSGGG',
            'GGGTSSGGGG',
            'GGGG.GGGGG',
            'GGGG.GGGGG',
        ];
        // Crop 8px off a 20px top row -> 12px visible (60% >= 45%)
        const img = renderSyntheticBoard(rows10, {
            cellWidth: 20,
            bgColor: { r: 255, g: 255, b: 255 },
            gridLineColor: { r: 215, g: 215, b: 215 },
            palette: { [1]: { r: 0, g: 190, b: 240 }, [8]: { r: 200, g: 200, b: 200 } },
            topCropPx: 8,
        });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(10);
        expect(grid!.y0).toBeLessThan(0);
        expect(Math.abs(grid!.cellHeight - 20)).toBeLessThanOrEqual(0.6);
    });

    test('discards clipped top partial row when visible portion < 45%', () => {
        const rows10 = [
            '...Z......',
            '..........',
            'OO.......I',
            'OOZ......I',
            'GZZ.....LI',
            'GZ...JLLLI',
            'GGG..JJJGG',
            'GGG...GGGG',
            'GGTTTSSGGG',
            'GGGTSSGGGG',
        ];
        // Crop 14px off a 20px top row -> only 6px visible (30% < 45%)
        const img = renderSyntheticBoard(rows10, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
            topCropPx: 14,
        });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(9);
        expect(Math.abs(grid!.cellHeight - 20)).toBeLessThanOrEqual(0.6);
    });

    test('does not shrink 10 columns to 9 on gridless board with empty middle columns and margins', () => {
        const rows5 = [
            '..T.....LL',
            'ITTT.....L',
            'IJJ.....SL',
            'IJOO..ZZSS',
            'IJOO...ZZS',
        ];
        const img = renderSyntheticBoard(rows5, {
            cellWidth: 36,
            gridLineColor: null,
            marginLeft: 18,
            marginRight: 20,
            marginTop: 20,
            marginBottom: 18,
            marginColor: { r: 0, g: 0, b: 0 },
        });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(Math.abs(grid!.cellWidth - 36)).toBeLessThanOrEqual(1.0);
        expect(Math.abs(grid!.x0 - 18)).toBeLessThanOrEqual(2.0);
        expect(grid!.rows).toBeGreaterThanOrEqual(5);
    });

    test('does not trim solid gray edge column on full-filled board', () => {
        const rows5 = [
            'OOJJJILLLG',
            'OOZZJILGGG',
            'GGGZZIGGGG',
            'GGTTTIGGGG',
            'GGGTGGGGGG',
        ];
        const img = renderSyntheticBoard(rows5, {
            cellWidth: 12,
            gridLineColor: { r: 170, g: 170, b: 170 },
            palette: { [8]: { r: 202, g: 204, b: 204 } },
        });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(5);
        expect(Math.abs(grid!.cellWidth - 12)).toBeLessThanOrEqual(0.5);
    });

    test('detects ultra-low-resolution 93x47 (5 rows, ~8.5px/cell) board', () => {
        const rows5 = [
            '..........',
            '....OO...I',
            '.SS.OO..JI',
            'SSLZZTTTJI',
            'LLL.ZZTJJI',
        ];
        const img = renderSyntheticBoard(rows5, {
            cellWidth: 8,
            cellHeight: 8,
            gridLineColor: { r: 40, g: 40, b: 40 },
            marginLeft: 4,
            marginRight: 4,
            marginTop: 3,
            marginBottom: 2,
            marginColor: { r: 55, g: 55, b: 55 },
        });

        const grid = detectFieldGrid(img);
        expect(grid).not.toBeNull();
        expect(grid!.rows).toBe(5);
        expect(Math.abs(grid!.cellWidth - 8)).toBeLessThanOrEqual(0.5);
    });

    test('produces low confidence or null for negative non-board images', () => {
        for (const kind of ['solid', 'gradient', 'photo', 'text', 'ui'] as const) {
            const img = makeSyntheticNegativeImage(kind);
            const grid = detectFieldGrid(img);
            if (grid !== null) {
                expect(grid.confidence).toBeLessThan(0.25);
            }
        }
        // Too narrow for 10 columns (min cell width = 6px => min width 60px)
        const tiny = { width: 40, height: 80, data: new Uint8ClampedArray(40 * 80 * 4) };
        expect(detectFieldGrid(tiny)).toBeNull();
    });
});
