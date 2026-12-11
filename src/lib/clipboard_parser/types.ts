import { Piece } from '../enums';
import { Field } from '../fumen/field';

export interface ImageDataLike {
    width: number;
    height: number;
    data: Uint8ClampedArray;
}

export interface DetectedGrid {
    x0: number;
    y0: number;
    cellWidth: number;
    cellHeight: number;
    rows: number;
    confidence: number;
}

export type ClipboardImageErrorKey =
    | 'Clipboard.Errors.InvalidImageRatio'
    | 'Clipboard.Errors.TooManyUnknownColors'
    | 'Clipboard.Errors.CanvasError'
    | 'Clipboard.Errors.ImageDecodeFailed'
    | 'Clipboard.Errors.PermissionDenied'
    | 'Clipboard.Errors.FieldNotDetected';

export interface ClipboardImageError {
    error: string;
    errorKey: ClipboardImageErrorKey;
}

export interface ClipboardParseResult {
    success: true;
    field: Field;
    warning?: string;
    unknownCellCount?: number;
    detectedGrid?: DetectedGrid;
}

export interface ClipboardParseError {
    success: false;
    error: string;
    errorKey: string;
}

export interface ImageParseError extends ClipboardParseError {
    errorKey: ClipboardImageErrorKey;
}

export type ClipboardParseOutcome = ClipboardParseResult | ClipboardParseError;
export type ImageParseOutcome = ClipboardParseResult | ImageParseError;

export type ImageDecodeOutcome =
    | { success: true; imageData: ImageDataLike }
    | ImageParseError;

export interface ManualGridClassificationResult {
    field: Field;
    unknownCellCount: number;
    nonEmptyCount: number;
    totalCells: number;
}

export interface TextParseOptions {
    expectedRows?: number;
    expectedCols?: number;
}

export interface ImageParseOptions {
    /** @deprecated Kept for backwards compatibility; ignored by the adaptive grid pipeline. */
    ratioTolerance?: number;
    alphaThreshold?: number;
    unknownColorThreshold?: number;
    enableGridCorrection?: boolean;
    minGridConfidence?: number;
    includeSmallMarkers?: boolean;
}

export const VALID_PIECE_SYMBOLS = new Set(['.', '_', ' ', 'I', 'O', 'T', 'L', 'J', 'S', 'Z', 'G', 'X']);

export const symbolToPiece = (symbol: string): Piece | null => {
    switch (symbol.toUpperCase()) {
    case '.':
    case '_':
    case ' ':
        return Piece.Empty;
    case 'I':
        return Piece.I;
    case 'O':
        return Piece.O;
    case 'T':
        return Piece.T;
    case 'L':
        return Piece.L;
    case 'J':
        return Piece.J;
    case 'S':
        return Piece.S;
    case 'Z':
        return Piece.Z;
    case 'G':
    case 'X':
        return Piece.Gray;
    default:
        return null;
    }
};
