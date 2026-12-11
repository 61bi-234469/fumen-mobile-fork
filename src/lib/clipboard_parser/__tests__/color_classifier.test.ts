import { Piece } from '../../enums';
import { classifyGridCells } from '../color_classifier';
import { DetectedGrid } from '../types';
import {
    drawHollowGhostCell,
    drawSmallMarkerCell,
    drawTextNoiseOverlay,
    fillRect,
    renderSyntheticBoard,
} from './fixtures/synthetic_board';

const CHAR_MAP: Record<Piece, string> = {
    [Piece.Empty]: '.',
    [Piece.I]: 'I',
    [Piece.L]: 'L',
    [Piece.O]: 'O',
    [Piece.Z]: 'Z',
    [Piece.T]: 'T',
    [Piece.J]: 'J',
    [Piece.S]: 'S',
    [Piece.Gray]: 'G',
};

const toRows = (pieces: Piece[], rows: number): string[] => {
    const out: string[] = [];
    for (let r = 0; r < rows; r += 1) {
        let line = '';
        for (let c = 0; c < 10; c += 1) {
            line += CHAR_MAP[pieces[r * 10 + c]];
        }
        out.push(line);
    }
    return out;
};

const exactGrid = (rows: number, cw: number = 20, ch: number = cw): DetectedGrid => ({
    rows,
    x0: 0,
    y0: 0,
    cellWidth: cw,
    cellHeight: ch,
    confidence: 1,
});

describe('color_classifier', () => {
    test('classifies TETR.IO 7 pieces including glowing active S and dark gray garbage (68,67,68)', () => {
        const expected = [
            '....SS....',
            '...SS.....',
            'IOTLJZ....',
            'GGGG.GGGGG',
        ];
        const img = renderSyntheticBoard(expected, {
            cellWidth: 20,
            palette: {
                [Piece.S]: { r: 183, g: 255, b: 49 }, // glowing active S (H=81°)
                [Piece.Gray]: { r: 68, g: 67, b: 68 },
                [Piece.I]: { r: 60, g: 191, b: 143 },
                [Piece.J]: { r: 88, g: 71, b: 173 },
            },
        });
        const res = classifyGridCells(img, exactGrid(4));
        expect(toRows(res.pieces, 4)).toEqual(expected);
        expect(res.unknownCount).toBe(0);
    });

    test('separates top #333333 secondary dark background from bottom dark gray garbage (68,67,68)', () => {
        const expected = [
            '..........',
            '..........',
            'TTT..Z....',
            'GGGG.GGGGG',
            'GGGG.GGGGG',
        ];
        const img = renderSyntheticBoard(expected, {
            cellWidth: 20,
            bgColor: { r: 0, g: 0, b: 0 },
            palette: {
                [Piece.Gray]: { r: 68, g: 67, b: 68 },
            },
            customCellDrawer: (image, row, _col, x0, y0, cw, ch) => {
                if (row === 0) {
                    fillRect(image, x0, y0, cw, ch, { r: 51, g: 51, b: 51 }); // #333333 top band
                    return true;
                }
                return false;
            },
        });
        const res = classifyGridCells(img, exactGrid(5));
        expect(toRows(res.pieces, 5)).toEqual(expected);
        expect(res.unknownCount).toBe(0);
    });

    test('classifies Puyo Puyo Tetris translucent bg, white garbage, glossy highlights, and trail', () => {
        const expected = [
            '.....LLL..',
            '..........',
            '..........',
            'IOTLJZS...',
            'GGGG.GGGGG',
        ];
        const navyBg = { r: 22, g: 42, b: 69 };
        const img = renderSyntheticBoard(expected, {
            cellWidth: 20,
            bgColor: navyBg,
            glossHighlight: true,
            palette: {
                [Piece.I]: { r: 0, g: 175, b: 245 },
                [Piece.J]: { r: 0, g: 95, b: 225 },
                [Piece.O]: { r: 255, g: 215, b: 0 },
                [Piece.L]: { r: 255, g: 135, b: 0 },
                [Piece.S]: { r: 105, g: 205, b: 20 },
                [Piece.Z]: { r: 245, g: 45, b: 45 },
                [Piece.T]: { r: 185, g: 60, b: 195 },
                [Piece.Gray]: { r: 230, g: 226, b: 231 }, // near-white garbage
            },
            customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                // White hard-drop trail over navy background
                if ((row === 1 || row === 2) && col === 7) {
                    fillRect(image, x0, y0, cw, ch, { r: 59, g: 77, b: 106 });
                    return true;
                }
                return false;
            },
        });
        const res = classifyGridCells(img, exactGrid(5));
        expect(toRows(res.pieces, 5)).toEqual(expected);
        expect(res.unknownCount).toBe(0);
    });

    test('does not split normal vs highlighted I into I/J and keeps highlighted L as L (fumen style)', () => {
        const expected = [
            '....OO...I',
            '.SS.OO...I',
            'SSLZZTTT.I',
            'LLL.ZZT..I',
        ];
        const img = renderSyntheticBoard(expected, {
            cellWidth: 16,
            palette: {
                [Piece.I]: { r: 0, g: 153, b: 153 },   // fumen normal I (#009999)
                [Piece.L]: { r: 151, g: 103, b: 8 },   // fumen dark L (H=39.9°)
                [Piece.O]: { r: 153, g: 153, b: 0 },   // fumen O (H=60°)
                [Piece.S]: { r: 0, g: 153, b: 0 },
                [Piece.Z]: { r: 153, g: 0, b: 0 },
                [Piece.T]: { r: 153, g: 0, b: 153 },
            },
            customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                // Highlighted line clear row (row 2): bright cyan I (#00ffff) & bright orange L (H=40.9°)
                if (row === 2 && col === 9) {
                    fillRect(image, x0, y0, cw, ch, { r: 0, g: 255, b: 255 });
                    return true;
                }
                if (row === 2 && col === 2) {
                    fillRect(image, x0, y0, cw, ch, { r: 202, g: 155, b: 54 });
                    return true;
                }
                return false;
            },
        });
        const res = classifyGridCells(img, exactGrid(4, 16));
        expect(toRows(res.pieces, 4)).toEqual(expected);
    });

    test('separates close blue pair I (65,175,220) and J (25,131,193) in flat diagrams', () => {
        const expectedBoth = [
            'II..JJ....',
            'II..JJ....',
        ];
        const palette = {
            [Piece.I]: { r: 65, g: 175, b: 220 },
            [Piece.J]: { r: 25, g: 131, b: 193 },
        };
        const imgBoth = renderSyntheticBoard(expectedBoth, { palette, cellWidth: 20 });
        expect(toRows(classifyGridCells(imgBoth, exactGrid(2)).pieces, 2)).toEqual(expectedBoth);

        // Single-piece appearances using single-cell fallback rule
        const imgOnlyI = renderSyntheticBoard(['IIII......', '..........'], { palette, cellWidth: 20 });
        expect(toRows(classifyGridCells(imgOnlyI, exactGrid(2)).pieces, 2)).toEqual(['IIII......', '..........']);

        const imgOnlyJ = renderSyntheticBoard(['JJJJ......', '..........'], { palette, cellWidth: 20 });
        expect(toRows(classifyGridCells(imgOnlyJ, exactGrid(2)).pieces, 2)).toEqual(['JJJJ......', '..........']);
    });

    test('preserves light gray garbage on white background and on full-filled boards with zero empty cells', () => {
        const whiteExpected = [
            '..........',
            'OO.......I',
            'GGG..JJJGG',
        ];
        const imgWhite = renderSyntheticBoard(whiteExpected, {
            cellWidth: 20,
            bgColor: { r: 255, g: 255, b: 255 },
            palette: {
                [Piece.Gray]: { r: 200, g: 200, b: 200 },
                [Piece.I]: { r: 45, g: 195, b: 235 },
                [Piece.J]: { r: 85, g: 100, b: 175 },
                [Piece.O]: { r: 247, g: 211, b: 8 },
            },
        });
        expect(toRows(classifyGridCells(imgWhite, exactGrid(3)).pieces, 3)).toEqual(whiteExpected);

        const fullExpected = [
            'OOJJJILLLG',
            'OOZZJILGGG',
            'GGGZZIGGGG',
            'GGTTTIGGGG',
            'GGGTGGGGGG',
        ];
        const imgFull = renderSyntheticBoard(fullExpected, {
            cellWidth: 16,
            palette: {
                [Piece.Gray]: { r: 202, g: 204, b: 204 },
                [Piece.I]: { r: 45, g: 195, b: 235 },
                [Piece.J]: { r: 85, g: 100, b: 175 },
                [Piece.O]: { r: 247, g: 211, b: 8 },
                [Piece.L]: { r: 235, g: 130, b: 30 },
                [Piece.Z]: { r: 225, g: 35, b: 45 },
                [Piece.T]: { r: 170, g: 70, b: 160 },
            },
        });
        expect(toRows(classifyGridCells(imgFull, exactGrid(5, 16)).pieces, 5)).toEqual(fullExpected);
    });

    test('excludes hollow ghosts (colored frame and white frame on dark background) as Piece.Empty', () => {
        const expected = [
            '..........',
            '....SS....',
            '.T.......L',
            'TTT....LLL',
        ];
        const img = renderSyntheticBoard(expected, {
            cellWidth: 20,
            customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                // Colored S hollow ghost
                if ((row === 2 && (col === 4 || col === 5)) || (row === 3 && (col === 3 || col === 4))) {
                    drawHollowGhostCell(image, x0, y0, cw, ch, { r: 141, g: 191, b: 60 }, { r: 0, g: 0, b: 0 });
                    return true;
                }
                // White I hollow ghost
                if (row === 0 && col === 0) {
                    drawHollowGhostCell(image, x0, y0, cw, ch, { r: 230, g: 230, b: 230 }, { r: 0, g: 0, b: 0 });
                    return true;
                }
                return false;
            },
        });
        const res = classifyGridCells(img, exactGrid(4));
        expect(toRows(res.pieces, 4)).toEqual(expected);
        expect(res.unknownCount).toBe(0);
    });

    test('imports small colored markers on white bg as blocks (respects includeSmallMarkers=false)', () => {
        const base = [
            '..........',
            'GG...SSGGG',
            'GGG.SSGGGG',
        ];
        const whiteBg = { r: 255, g: 255, b: 255 };
        const img = renderSyntheticBoard(base, {
            cellWidth: 20,
            bgColor: whiteBg,
            palette: {
                [Piece.Gray]: { r: 200, g: 200, b: 200 },
                [Piece.S]: { r: 60, g: 185, b: 60 },
            },
            customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                if (row === 1 && (col === 2 || col === 3 || col === 4)) {
                    drawSmallMarkerCell(image, x0, y0, cw, ch, { r: 170, g: 70, b: 160 }, whiteBg);
                    return true;
                }
                if (row === 2 && col === 3) {
                    drawSmallMarkerCell(image, x0, y0, cw, ch, { r: 225, g: 35, b: 45 }, whiteBg);
                    return true;
                }
                return false;
            },
        });

        const included = classifyGridCells(img, exactGrid(3), { includeSmallMarkers: true });
        expect(toRows(included.pieces, 3)).toEqual([
            '..........',
            'GGTTTSSGGG',
            'GGGZSSGGGG',
        ]);

        const excluded = classifyGridCells(img, exactGrid(3), { includeSmallMarkers: false });
        expect(toRows(excluded.pieces, 3)).toEqual(base);
    });

    test('suppresses isolated REPLAY text overlay while keeping overlaid digits on Gray garbage', () => {
        const expected = [
            '..........',
            '..........',
            'GGGGGGGGGG',
            'GGGGGGGGGG',
        ];
        const img = renderSyntheticBoard(expected, {
            cellWidth: 20,
            palette: { [Piece.Gray]: { r: 80, g: 80, b: 80 } },
            customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                // Isolated REPLAY text over empty top-right cells
                if (row === 0 && col >= 6) {
                    drawTextNoiseOverlay(image, x0, y0, cw, ch, { r: 30, g: 30, b: 30 });
                    return true;
                }
                // Digit overlay on top of solid Gray garbage cell (surrounded by stable Gray)
                if (row === 2 && col === 7) {
                    drawTextNoiseOverlay(image, x0, y0, cw, ch, { r: 80, g: 80, b: 80 });
                    return true;
                }
                return false;
            },
        });
        const res = classifyGridCells(img, exactGrid(4));
        expect(toRows(res.pieces, 4)).toEqual(expected);
        expect(res.unknownCount).toBe(0);
    });
});
