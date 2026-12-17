import { Field } from '../fumen/field';
import { Page } from '../fumen/types';
import {
    ClipboardImageError,
    ClipboardParseError,
    ClipboardParseOutcome,
    ClipboardParseResult,
    DetectedGrid,
    ImageDataLike,
    ImageParseError,
    ImageParseOutcome,
} from './types';
import { parseFieldText, looksLikeFieldText } from './text_parser';
import { parseFieldImage } from './image_parser';

// `export type` keeps the transpile-only development build from looking for these at runtime.
export type {
    ClipboardImageError,
    ClipboardImageErrorKey,
    ClipboardParseError,
    ClipboardParseOutcome,
    ClipboardParseResult,
    DetectedGrid,
    ImageDataLike,
    ImageDecodeOutcome,
    ImageParseError,
    ImageParseOutcome,
    ManualGridClassificationResult,
} from './types';
export { parseFieldText, looksLikeFieldText } from './text_parser';
export {
    clampManualGrid,
    classifyFieldWithGrid,
    createDefaultManualGrid,
    decodeImageBlobToImageData,
    parseFieldImage,
    parseFieldImageData,
    validateImageDimensions,
} from './image_parser';
export { detectFieldGrid } from './grid_detector';
export { classifyGridCells, rgbToHsv, rgbToOklab, oklabDistance } from './color_classifier';
export { TETRIO_PALETTE, matchColorToPiece, isGrayColor, colorDistance } from './palette';
export { getClipboardImageErrorMessage, getUnknownCellsWarningMessage } from './error_messages';

export type ClipboardContentType = 'fumen' | 'fieldText' | 'fieldImage' | 'none';

export interface ClipboardContent {
    type: ClipboardContentType;
    fumen?: string;
    field?: Field;
    warning?: string;
    unknownCellCount?: number;
    imageError?: ClipboardImageError;
}

export interface ClipboardSnapshot {
    text: string;
    texts: string[];
    imageBlobs: Blob[];
    permissionDenied: boolean;
}

const isPermissionDeniedError = (error: unknown): boolean => {
    return typeof error === 'object'
        && error !== null
        && (error as { name?: unknown }).name === 'NotAllowedError';
};

export const PERMISSION_DENIED_ERROR: ClipboardImageError = {
    error: 'Clipboard access was denied',
    errorKey: 'Clipboard.Errors.PermissionDenied',
};

/**
 * Reads clipboard text and image blobs in a single navigator.clipboard.read() call
 * when supported, avoiding double permission prompts on mobile browsers.
 * Falls back to navigator.clipboard.readText() only when read() is unavailable.
 */
export const readClipboardSnapshot = async (): Promise<ClipboardSnapshot> => {
    const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (!clipboard) {
        return { text: '', texts: [], imageBlobs: [], permissionDenied: false };
    }

    if (typeof clipboard.read === 'function') {
        try {
            const clipboardItems = await clipboard.read();
            const texts: string[] = [];
            const imageBlobs: Blob[] = [];

            for (const item of clipboardItems) {
                if (item.types.includes('text/plain')) {
                    const textBlob = await item.getType('text/plain');
                    const itemText = await textBlob.text();
                    texts.push(itemText);
                }
                for (const type of item.types) {
                    if (type.startsWith('image/')) {
                        const imageBlob = await item.getType(type);
                        imageBlobs.push(imageBlob);
                    }
                }
            }

            const primaryText = texts.find(t => t.length > 0) ?? (texts[0] ?? '');
            return {
                imageBlobs,
                texts,
                text: primaryText,
                permissionDenied: false,
            };
        } catch (error) {
            if (isPermissionDeniedError(error)) {
                return { text: '', texts: [], imageBlobs: [], permissionDenied: true };
            }
            console.error('Clipboard read error:', error);
            return { text: '', texts: [], imageBlobs: [], permissionDenied: false };
        }
    }

    if (typeof clipboard.readText === 'function') {
        try {
            const text = await clipboard.readText();
            return {
                text,
                texts: text ? [text] : [],
                imageBlobs: [],
                permissionDenied: false,
            };
        } catch (error) {
            if (isPermissionDeniedError(error)) {
                return { text: '', texts: [], imageBlobs: [], permissionDenied: true };
            }
            console.error('Clipboard read error:', error);
            return { text: '', texts: [], imageBlobs: [], permissionDenied: false };
        }
    }

    return { text: '', texts: [], imageBlobs: [], permissionDenied: false };
};

/**
 * Extract fumen string from text (URL or raw)
 */
const extractFumenFromText = (text: string): string | null => {
    const trimmed = text.trim();

    // Try URL first
    try {
        const url = new URL(trimmed);
        const hash = url.hash.startsWith('#?') ? url.hash.slice(2) : url.hash.replace(/^#/, '');
        const hashParams = new URLSearchParams(hash);
        const searchParams = url.searchParams;
        const dParam = hashParams.get('d') ?? searchParams.get('d');
        if (dParam) {
            let decoded: string;
            try {
                decoded = decodeURIComponent(dParam);
            } catch {
                decoded = dParam;
            }
            if (/^[vdVDmM](?:110|115)@/.test(decoded.trim())) {
                return decoded.trim();
            }
        }
    } catch {
        // Not a URL
    }

    // Direct fumen match
    const fumenMatch = trimmed.match(/[vdVDmM]115@[a-zA-Z0-9+/?]+/);
    return fumenMatch ? fumenMatch[0] : null;
};

/**
 * Try interpreting text as a fumen string, then as a 20x10 field.
 * Returns null when neither matches so callers can decide the fallback.
 */
export const resolveTextClipboardContent = (text: string): ClipboardContent | null => {
    const fumen = extractFumenFromText(text);
    if (fumen) {
        return { fumen, type: 'fumen' };
    }

    if (looksLikeFieldText(text)) {
        const result = parseFieldText(text);
        if (result.success) {
            return {
                type: 'fieldText',
                field: result.field,
                warning: result.warning,
            };
        }
    }

    return null;
};

export const createPageFromClipboardField = (field: Field): Page => ({
    index: 0,
    field: { obj: field.copy() },
    comment: { text: '' },
    flags: {
        lock: true,
        mirror: false,
        colorize: true,
        rise: false,
        quiz: false,
    },
});

/**
 * Parse clipboard contents with detection order:
 * text -> fumen -> 20x10 text -> image -> none
 */
export const parseClipboard = async (): Promise<ClipboardContent> => {
    const snapshot = await readClipboardSnapshot();
    if (snapshot.permissionDenied) {
        return { type: 'none', imageError: PERMISSION_DENIED_ERROR };
    }

    for (const text of snapshot.texts) {
        const content = resolveTextClipboardContent(text);
        if (content) {
            return content;
        }
    }

    let firstImageError: ClipboardImageError | undefined;
    for (const imageBlob of snapshot.imageBlobs) {
        const result = await parseFieldImage(imageBlob);
        if (result.success) {
            return {
                type: 'fieldImage',
                field: result.field,
                warning: result.warning,
                unknownCellCount: result.unknownCellCount,
            };
        }
        if (!firstImageError) {
            firstImageError = { error: result.error, errorKey: result.errorKey };
        }
    }

    return firstImageError ? { type: 'none', imageError: firstImageError } : { type: 'none' };
};

/**
 * Simpler version using legacy clipboard API (text only)
 * Fallback for browsers that don't support Clipboard.read()
 */
export const parseClipboardText = async (): Promise<ClipboardContent> => {
    try {
        const text = await navigator.clipboard.readText();
        return resolveTextClipboardContent(text) ?? { type: 'none' };
    } catch (error) {
        console.error('Clipboard read error:', error);
        return { type: 'none' };
    }
};
