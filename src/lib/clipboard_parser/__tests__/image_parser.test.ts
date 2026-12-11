import { Piece } from '../../enums';
import {
    clampManualGrid,
    classifyFieldWithGrid,
    createDefaultManualGrid,
    decodeImageBlobToImageData,
    MAX_IMAGE_DECODE_DIMENSION,
    parseFieldImage,
    parseFieldImageData,
    validateImageDimensions,
} from '../image_parser';
import {
    drawHollowGhostCell,
    drawSmallMarkerCell,
    drawTextNoiseOverlay,
    makeSyntheticNegativeImage,
    renderSyntheticBoard,
} from './fixtures/synthetic_board';

const PIECE_CHAR: Record<Piece, string> = {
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

const fieldBottomRows = (field: { get: (x: number, y: number) => Piece }, rows: number): string[] => {
    const out: string[] = [];
    for (let r = rows - 1; r >= 0; r -= 1) {
        let line = '';
        for (let c = 0; c < 10; c += 1) {
            line += PIECE_CHAR[field.get(c, r)];
        }
        out.push(line);
    }
    return out;
};

describe('image_parser', () => {
    describe('validateImageDimensions', () => {
        test('accepts 100x200 (ratio 2.0, 20 rows)', () => {
            expect(validateImageDimensions(100, 200)).toBe(true);
        });

        test('accepts 100x50 (ratio 0.5, 5 rows)', () => {
            expect(validateImageDimensions(100, 50)).toBe(true);
        });

        test('accepts 100x230 (ratio 2.30, 23 rows)', () => {
            expect(validateImageDimensions(100, 230)).toBe(true);
        });

        test('accepts 100x170 (ratio 1.70, 17 rows)', () => {
            expect(validateImageDimensions(100, 170)).toBe(true);
        });

        test('rejects 100x270 (ratio 2.7)', () => {
            expect(validateImageDimensions(100, 270)).toBe(false);
        });

        test('rejects 100x12 (ratio 0.12)', () => {
            expect(validateImageDimensions(100, 12)).toBe(false);
        });

        test('accepts standard sizes', () => {
            expect(validateImageDimensions(200, 400)).toBe(true);
            expect(validateImageDimensions(300, 600)).toBe(true);
            expect(validateImageDimensions(150, 300)).toBe(true);
        });

        test('rejects at boundary', () => {
            // 15% of 2.3 = 0.345, so ratio must be between 1.955 and 2.645
            // ratio = 2.66 is out
            expect(validateImageDimensions(100, 266)).toBe(false);
            // ratio = 0.16 falls between 1 and 2 rows
            expect(validateImageDimensions(100, 16)).toBe(false);
        });
    });

    describe('parseFieldImageData', () => {
        test('parses bordered TETR.IO board with glowing S, hollow ghost, REPLAY badge, and JPEG-like noise', () => {
            const expected = [
                '..........',
                '....SS....',
                '...SS.....',
                '..........',
                '.T.......L',
                'TTT....LLL',
                'GGGG.GGGGG',
            ];
            const img = renderSyntheticBoard(expected, {
                cellWidth: 20,
                gridLineColor: { r: 24, g: 24, b: 24 },
                marginLeft: 6,
                marginRight: 8,
                marginTop: 4,
                marginBottom: 4,
                marginColor: { r: 180, g: 180, b: 180 },
                noiseAmplitude: 8,
                palette: {
                    [Piece.S]: { r: 183, g: 255, b: 49 },
                    [Piece.Gray]: { r: 68, g: 67, b: 68 },
                },
                customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                    if (row === 0 && col >= 6) {
                        drawTextNoiseOverlay(image, x0, y0, cw, ch, { r: 30, g: 30, b: 30 });
                        return true;
                    }
                    if ((row === 4 && (col === 4 || col === 5)) || (row === 5 && (col === 3 || col === 4))) {
                        drawHollowGhostCell(image, x0, y0, cw, ch, { r: 141, g: 191, b: 60 }, { r: 0, g: 0, b: 0 });
                        return true;
                    }
                    return false;
                },
            });

            const res = parseFieldImageData(img);
            expect(res.success).toBe(true);
            if (res.success) {
                expect(res.detectedGrid?.rows).toBe(7);
                expect(fieldBottomRows(res.field, 7)).toEqual(expected);
                expect(res.unknownCellCount).toBe(0);
            }
        });

        test('parses white-background diagram with borders, light gray garbage, and small markers', () => {
            const base = [
                '..........',
                'OO.......I',
                'GGG..JJJGG',
                'GG...SSGGG',
                'GGG.SSGGGG',
            ];
            const whiteBg = { r: 255, g: 255, b: 255 };
            const img = renderSyntheticBoard(base, {
                cellWidth: 16,
                bgColor: whiteBg,
                gridLineColor: { r: 220, g: 220, b: 220 },
                marginLeft: 3,
                marginTop: 3,
                marginColor: { r: 174, g: 201, b: 232 },
                palette: {
                    [Piece.Gray]: { r: 200, g: 200, b: 200 },
                    [Piece.I]: { r: 45, g: 195, b: 235 },
                    [Piece.J]: { r: 85, g: 100, b: 175 },
                    [Piece.O]: { r: 247, g: 211, b: 8 },
                    [Piece.S]: { r: 60, g: 185, b: 60 },
                },
                customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                    if (row === 3 && (col === 2 || col === 3 || col === 4)) {
                        drawSmallMarkerCell(image, x0, y0, cw, ch, { r: 170, g: 70, b: 160 }, whiteBg);
                        return true;
                    }
                    if (row === 4 && col === 3) {
                        drawSmallMarkerCell(image, x0, y0, cw, ch, { r: 170, g: 70, b: 160 }, whiteBg);
                        return true;
                    }
                    return false;
                },
            });

            const res = parseFieldImageData(img);
            expect(res.success).toBe(true);
            if (res.success) {
                expect(fieldBottomRows(res.field, 5)).toEqual([
                    '..........',
                    'OO.......I',
                    'GGG..JJJGG',
                    'GGTTTSSGGG',
                    'GGGTSSGGGG',
                ]);
            }
        });

        test('classifyFieldWithGrid respects explicit grid and includeSmallMarkers toggle', () => {
            const base = [
                '..........',
                'OO.......I',
                'GGG..JJJGG',
                'GG...SSGGG',
                'GGG.SSGGGG',
            ];
            const whiteBg = { r: 255, g: 255, b: 255 };
            const img = renderSyntheticBoard(base, {
                cellWidth: 20,
                bgColor: whiteBg,
                gridLineColor: { r: 220, g: 220, b: 220 },
                palette: {
                    [Piece.Gray]: { r: 200, g: 200, b: 200 },
                    [Piece.I]: { r: 45, g: 195, b: 235 },
                    [Piece.J]: { r: 85, g: 100, b: 175 },
                    [Piece.O]: { r: 247, g: 211, b: 8 },
                    [Piece.S]: { r: 60, g: 185, b: 60 },
                },
                customCellDrawer: (image, row, col, x0, y0, cw, ch) => {
                    if (row === 3 && col === 3) {
                        drawSmallMarkerCell(image, x0, y0, cw, ch, { r: 170, g: 70, b: 160 }, whiteBg);
                        return true;
                    }
                    return false;
                },
            });

            const manualGrid = { x0: 0, y0: 0, cellWidth: 20, cellHeight: 20, rows: 5, confidence: 1 };
            const withMarkers = classifyFieldWithGrid(img, manualGrid, { includeSmallMarkers: true });
            expect(withMarkers.field.get(3, 1)).toBe(Piece.T);

            const withoutMarkers = classifyFieldWithGrid(img, manualGrid, { includeSmallMarkers: false });
            expect(withoutMarkers.field.get(3, 1)).toBe(Piece.Empty);
        });

        test('createDefaultManualGrid and clampManualGrid enforce valid image bounds', () => {
            const def = createDefaultManualGrid(400, 300);
            expect(def.rows).toBeGreaterThanOrEqual(1);
            expect(def.rows).toBeLessThanOrEqual(20);
            expect(def.x0).toBeGreaterThanOrEqual(0);
            expect(def.x0 + def.cellWidth * 10).toBeLessThanOrEqual(400.01);

            const clamped = clampManualGrid({
                x0: -50,
                y0: 999,
                cellWidth: 999,
                cellHeight: 999,
                rows: 40,
                confidence: 0.5,
            }, 200, 400);
            expect(clamped.rows).toBe(23);
            expect(clamped.x0).toBeGreaterThanOrEqual(0);
            expect(clamped.cellWidth).toBeLessThanOrEqual(20);
            expect(clamped.y0 + clamped.rows * clamped.cellHeight).toBeLessThanOrEqual(400.01);

            const clampedSingleRow = clampManualGrid({
                x0: 0,
                y0: 0,
                cellWidth: 20,
                cellHeight: 9999,
                rows: 1,
                confidence: 0,
            }, 200, 100);
            expect(clampedSingleRow.rows).toBe(1);
            expect(clampedSingleRow.cellHeight).toBeLessThanOrEqual(100);
            expect(clampedSingleRow.y0 + clampedSingleRow.cellHeight).toBeLessThanOrEqual(100.01);
        });

        test('rejects all 5 negative non-board image categories', () => {
            for (const kind of ['solid', 'gradient', 'photo', 'text', 'ui'] as const) {
                const res = parseFieldImageData(makeSyntheticNegativeImage(kind));
                expect(res.success).toBe(false);
                if (!res.success) {
                    expect([
                        'Clipboard.Errors.FieldNotDetected',
                        'Clipboard.Errors.TooManyUnknownColors',
                        'Clipboard.Errors.InvalidImageRatio',
                    ]).toContain(res.errorKey);
                }
            }
        });
    });

    describe('parseFieldImage', () => {
        test('returns ImageDecodeFailed when createImageBitmap rejects', async () => {
            const originalCreateImageBitmap = (global as any).createImageBitmap;
            (global as any).createImageBitmap = jest.fn().mockRejectedValue(new Error('bad image'));
            try {
                const res = await parseFieldImage({ type: 'image/png' } as unknown as Blob);
                expect(res.success).toBe(false);
                if (!res.success) {
                    expect(res.errorKey).toBe('Clipboard.Errors.ImageDecodeFailed');
                }
            } finally {
                if (originalCreateImageBitmap === undefined) {
                    delete (global as any).createImageBitmap;
                } else {
                    (global as any).createImageBitmap = originalCreateImageBitmap;
                }
            }
        });
        test('decodeImageBlobToImageData downscales oversized images to MAX_IMAGE_DECODE_DIMENSION', async () => {
            const originalCreateImageBitmap = (global as any).createImageBitmap;
            const originalOffscreenCanvas = (global as any).OffscreenCanvas;
            const drawImage = jest.fn();
            const getImageData = jest.fn((_x: number, _y: number, w: number, h: number) => ({
                width: w,
                height: h,
                data: new Uint8ClampedArray(w * h * 4),
            }));
            const close = jest.fn();

            (global as any).createImageBitmap = jest.fn().mockResolvedValue({
                close,
                width: 4096,
                height: 3072,
            });
            (global as any).OffscreenCanvas = class {
                width: number;
                height: number;
                constructor(w: number, h: number) {
                    this.width = w;
                    this.height = h;
                }
                getContext() {
                    return { drawImage, getImageData };
                }
            };

            try {
                const res = await decodeImageBlobToImageData({ type: 'image/jpeg' } as unknown as Blob);
                expect(res.success).toBe(true);
                if (res.success) {
                    expect(res.imageData.width).toBe(MAX_IMAGE_DECODE_DIMENSION);
                    expect(res.imageData.height).toBe(Math.round(3072 * (MAX_IMAGE_DECODE_DIMENSION / 4096)));
                }
                expect(drawImage).toHaveBeenCalledWith(
                    expect.anything(),
                    0,
                    0,
                    MAX_IMAGE_DECODE_DIMENSION,
                    Math.round(3072 * (MAX_IMAGE_DECODE_DIMENSION / 4096)),
                );
                expect(close).toHaveBeenCalledTimes(1);
            } finally {
                if (originalCreateImageBitmap === undefined) {
                    delete (global as any).createImageBitmap;
                } else {
                    (global as any).createImageBitmap = originalCreateImageBitmap;
                }
                if (originalOffscreenCanvas === undefined) {
                    delete (global as any).OffscreenCanvas;
                } else {
                    (global as any).OffscreenCanvas = originalOffscreenCanvas;
                }
            }
        });
    });
});
