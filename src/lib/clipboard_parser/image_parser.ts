import { FieldConstants, Piece } from '../enums';
import { Field } from '../fumen/field';
import { DetectedGrid, ImageDataLike, ImageParseOptions, ImageParseOutcome } from './types';
import { detectFieldGrid } from './grid_detector';
import { classifyGridCells } from './color_classifier';

// Type declarations for OffscreenCanvas (not available in all environments)
declare const OffscreenCanvas: {
    new(width: number, height: number): HTMLCanvasElement;
} | undefined;

const EXPECTED_COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;

const DEFAULT_OPTIONS: Required<ImageParseOptions> = {
    ratioTolerance: 0.15,
    alphaThreshold: 128,
    unknownColorThreshold: 0.10,
    enableGridCorrection: true,
    minGridConfidence: 0.25,
    includeSmallMarkers: true,
};

const inferRowCount = (
    width: number,
    height: number,
    ratioTolerance: number,
): number | null => {
    if (width <= 0 || height <= 0) {
        return null;
    }

    const ratio = height / width;
    let bestRows: number | null = null;
    let bestDiff = Number.POSITIVE_INFINITY;

    for (let rows = MIN_ROWS; rows <= MAX_ROWS; rows += 1) {
        const expectedRatio = rows / EXPECTED_COLS;
        const diff = Math.abs(ratio - expectedRatio);
        if (diff < bestDiff) {
            bestDiff = diff;
            bestRows = rows;
        }
    }

    if (bestRows === null) {
        return null;
    }

    const expectedRatio = bestRows / EXPECTED_COLS;
    if (bestDiff > ratioTolerance * expectedRatio) {
        return null;
    }

    return bestRows;
};

/**
 * Pure-function field parser operating directly on ImageDataLike (DOM/Canvas independent).
 */
export const parseFieldImageData = (
    imageData: ImageDataLike,
    options: ImageParseOptions = {},
): ImageParseOutcome => {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const { width, height } = imageData;

    let grid: DetectedGrid | null;
    if (opts.enableGridCorrection) {
        grid = detectFieldGrid(imageData, opts.alphaThreshold);
        if (grid === null) {
            const ratio = width > 0 ? height / width : 0;
            return {
                success: false,
                error: `Invalid aspect ratio or undetected grid: ${ratio.toFixed(2)}`,
                errorKey: 'Clipboard.Errors.InvalidImageRatio',
            };
        }
        if (grid.confidence < opts.minGridConfidence) {
            return {
                success: false,
                error: `Field grid not detected (confidence=${grid.confidence.toFixed(2)})`,
                errorKey: 'Clipboard.Errors.FieldNotDetected',
            };
        }
    } else {
        const inferredRows = inferRowCount(width, height, opts.ratioTolerance);
        if (inferredRows === null) {
            const ratio = width > 0 ? height / width : 0;
            return {
                success: false,
                error: `Invalid aspect ratio: ${ratio.toFixed(2)} (expected ${EXPECTED_COLS} columns, ${MIN_ROWS}-${MAX_ROWS} rows)`,
                errorKey: 'Clipboard.Errors.InvalidImageRatio',
            };
        }
        grid = {
            x0: 0,
            y0: 0,
            cellWidth: width / EXPECTED_COLS,
            cellHeight: height / inferredRows,
            rows: inferredRows,
            confidence: 1,
        };
    }

    const classified = classifyGridCells(imageData, grid, {
        alphaThreshold: opts.alphaThreshold,
        includeSmallMarkers: opts.includeSmallMarkers,
    });

    const totalCells = grid.rows * EXPECTED_COLS;
    const unknownRatio = totalCells > 0 ? classified.unknownCount / totalCells : 0;

    if (unknownRatio > opts.unknownColorThreshold) {
        return {
            success: false,
            error: `Too many unknown colors: ${(unknownRatio * 100).toFixed(1)}%`,
            errorKey: 'Clipboard.Errors.TooManyUnknownColors',
        };
    }

    if (classified.nonEmptyCount === 0) {
        return {
            success: false,
            error: 'No field blocks detected in image',
            errorKey: 'Clipboard.Errors.FieldNotDetected',
        };
    }

    const field = new Field({});
    for (let row = 0; row < grid.rows; row += 1) {
        const fieldRow = grid.rows - 1 - row;
        for (let col = 0; col < EXPECTED_COLS; col += 1) {
            const piece = classified.pieces[row * EXPECTED_COLS + col];
            if (piece !== Piece.Empty) {
                field.setToPlayField(col + fieldRow * EXPECTED_COLS, piece);
            }
        }
    }

    const result: ImageParseOutcome = {
        field,
        success: true,
        unknownCellCount: classified.unknownCount,
        detectedGrid: grid,
    };

    if (classified.unknownCount > 0) {
        result.warning = `${classified.unknownCount} cells had unknown colors (treated as empty)`;
    }

    return result;
};

/**
 * Parse an image blob as a 10-column field with variable rows
 */
export const parseFieldImage = async (
    imageBlob: Blob,
    options: ImageParseOptions = {},
): Promise<ImageParseOutcome> => {
    let imageBitmap: ImageBitmap;
    try {
        imageBitmap = await createImageBitmap(imageBlob);
    } catch (error) {
        return {
            success: false,
            error: `Failed to decode image: ${error}`,
            errorKey: 'Clipboard.Errors.ImageDecodeFailed',
        };
    }

    const { width, height } = imageBitmap;

    // Use OffscreenCanvas if available, otherwise fall back to HTMLCanvasElement
    let canvas: HTMLCanvasElement;
    if (typeof OffscreenCanvas !== 'undefined') {
        canvas = new OffscreenCanvas(width, height) as unknown as HTMLCanvasElement;
    } else {
        canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
    }

    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
    if (!ctx) {
        return {
            success: false,
            error: 'Failed to create canvas context',
            errorKey: 'Clipboard.Errors.CanvasError',
        };
    }

    ctx.drawImage(imageBitmap, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);

    return parseFieldImageData(imageData, options);
};

/**
 * Quick validation of image dimensions
 */
export const validateImageDimensions = (
    width: number,
    height: number,
    ratioTolerance: number = 0.15,
): boolean => {
    return inferRowCount(width, height, ratioTolerance) !== null;
};
