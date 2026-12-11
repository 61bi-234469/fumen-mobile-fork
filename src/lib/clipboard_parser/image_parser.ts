import { FieldConstants, Piece } from '../enums';
import { Field } from '../fumen/field';
import {
    DetectedGrid,
    ImageDataLike,
    ImageDecodeOutcome,
    ImageParseOptions,
    ImageParseOutcome,
    ManualGridClassificationResult,
} from './types';
import { detectFieldGrid } from './grid_detector';
import { classifyGridCells } from './color_classifier';

// Type declarations for OffscreenCanvas (not available in all environments)
declare const OffscreenCanvas: {
    new(width: number, height: number): HTMLCanvasElement;
} | undefined;

const EXPECTED_COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;
export const MAX_IMAGE_DECODE_DIMENSION = 2048;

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

    const field = buildFieldFromPieces(classified.pieces, grid.rows);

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

const buildFieldFromPieces = (pieces: Piece[], rows: number): Field => {
    const field = new Field({});
    for (let row = 0; row < rows; row += 1) {
        const fieldRow = rows - 1 - row;
        for (let col = 0; col < EXPECTED_COLS; col += 1) {
            const piece = pieces[row * EXPECTED_COLS + col];
            if (piece !== Piece.Empty) {
                field.setToPlayField(col + fieldRow * EXPECTED_COLS, piece);
            }
        }
    }
    return field;
};

/**
 * Clamp a manual crop grid into safe image bounds while still allowing a partial top row (y0 < 0).
 */
export const clampManualGrid = (
    grid: DetectedGrid,
    imageWidth: number,
    imageHeight: number,
): DetectedGrid => {
    const rows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(grid.rows)));
    const safeW = Math.max(EXPECTED_COLS * 2, imageWidth);
    const safeH = Math.max(2, imageHeight);
    const minCellW = Math.min(4, safeW / EXPECTED_COLS);
    const minCellH = Math.min(4, safeH / rows);

    const cellWidth = Math.max(minCellW, Math.min(safeW / EXPECTED_COLS, grid.cellWidth));
    const maxCellH = safeH / Math.max(1, rows - 0.55);
    const cellHeight = Math.max(minCellH, Math.min(maxCellH, grid.cellHeight));

    const boardW = cellWidth * EXPECTED_COLS;
    const boardH = cellHeight * rows;

    const x0 = Math.max(0, Math.min(safeW - boardW, grid.x0));
    const minY0 = -cellHeight * 0.55;
    const maxY0 = Math.max(minY0, safeH - boardH);
    const y0 = Math.max(minY0, Math.min(maxY0, grid.y0));

    return {
        x0,
        y0,
        cellWidth,
        cellHeight,
        rows,
        confidence: grid.confidence,
    };
};

/**
 * Create a centered default 10-column square-cell grid when automatic detection fails.
 */
export const createDefaultManualGrid = (width: number, height: number): DetectedGrid => {
    const safeW = Math.max(EXPECTED_COLS * 4, width);
    const safeH = Math.max(4, height);
    // Fit an initial centered 10xN square grid (up to 20 rows) inside 80% of the image
    const targetW = safeW * 0.8;
    const targetH = safeH * 0.8;
    const cellFromW = targetW / EXPECTED_COLS;
    const rowsFromH = Math.max(MIN_ROWS, Math.min(20, Math.round(targetH / Math.max(4, cellFromW))));
    const cellSize = Math.max(
        4,
        Math.min(cellFromW, targetH / rowsFromH),
    );
    const boardW = cellSize * EXPECTED_COLS;
    const boardH = cellSize * rowsFromH;
    return clampManualGrid({
        x0: (safeW - boardW) / 2,
        y0: (safeH - boardH) / 2,
        cellWidth: cellSize,
        cellHeight: cellSize,
        rows: rowsFromH,
        confidence: 0,
    }, safeW, safeH);
};

/**
 * Classify cells directly using an explicit grid (e.g., from the interactive crop/adjust modal),
 * bypassing automatic grid confidence rejection so users can always preview and confirm.
 */
export const classifyFieldWithGrid = (
    imageData: ImageDataLike,
    grid: DetectedGrid,
    options: Pick<ImageParseOptions, 'alphaThreshold' | 'includeSmallMarkers'> = {},
): ManualGridClassificationResult => {
    const alphaThreshold = options.alphaThreshold ?? DEFAULT_OPTIONS.alphaThreshold;
    const includeSmallMarkers = options.includeSmallMarkers ?? DEFAULT_OPTIONS.includeSmallMarkers;
    const clamped = clampManualGrid(grid, imageData.width, imageData.height);
    const classified = classifyGridCells(imageData, clamped, {
        alphaThreshold,
        includeSmallMarkers,
    });
    const field = buildFieldFromPieces(classified.pieces, clamped.rows);
    return {
        field,
        unknownCellCount: classified.unknownCount,
        nonEmptyCount: classified.nonEmptyCount,
        totalCells: clamped.rows * EXPECTED_COLS,
    };
};

/**
 * Decode an image Blob into ImageDataLike for parsing or interactive crop preview.
 */
export const decodeImageBlobToImageData = async (
    imageBlob: Blob,
): Promise<ImageDecodeOutcome> => {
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

    try {
        const { width: srcWidth, height: srcHeight } = imageBitmap;
        const maxDim = Math.max(srcWidth, srcHeight);
        let width = srcWidth;
        let height = srcHeight;
        if (maxDim > MAX_IMAGE_DECODE_DIMENSION) {
            const scale = MAX_IMAGE_DECODE_DIMENSION / maxDim;
            width = Math.max(1, Math.round(srcWidth * scale));
            height = Math.max(1, Math.round(srcHeight * scale));
        }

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

        ctx.drawImage(imageBitmap, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        return { imageData, success: true };
    } finally {
        if (typeof imageBitmap.close === 'function') {
            imageBitmap.close();
        }
    }
};

/**
 * Parse an image blob as a 10-column field with variable rows
 */
export const parseFieldImage = async (
    imageBlob: Blob,
    options: ImageParseOptions = {},
): Promise<ImageParseOutcome> => {
    const decoded = await decodeImageBlobToImageData(imageBlob);
    if (!decoded.success) {
        return decoded;
    }
    return parseFieldImageData(decoded.imageData, options);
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
