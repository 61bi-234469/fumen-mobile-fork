import { Field } from '../fumen/field';
import { Page } from '../fumen/types';
import { ClipboardParseOutcome, ClipboardParseResult, ClipboardParseError } from './types';
import { parseFieldText, looksLikeFieldText } from './text_parser';
import { parseFieldImage } from './image_parser';

export { ClipboardParseOutcome, ClipboardParseResult, ClipboardParseError } from './types';
export { parseFieldText, looksLikeFieldText } from './text_parser';
export { parseFieldImage, validateImageDimensions } from './image_parser';
export { TETRIO_PALETTE, matchColorToPiece, isGrayColor, colorDistance } from './palette';

export type ClipboardContentType = 'fumen' | 'fieldText' | 'fieldImage' | 'none';

export interface ClipboardContent {
    type: ClipboardContentType;
    fumen?: string;
    field?: Field;
    warning?: string;
}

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
    try {
        const clipboardItems = await navigator.clipboard.read();

        // First, check for text content
        for (const item of clipboardItems) {
            if (item.types.includes('text/plain')) {
                const textBlob = await item.getType('text/plain');
                const text = await textBlob.text();

                const content = resolveTextClipboardContent(text);
                if (content) {
                    return content;
                }
            }
        }

        // Then, check for image content
        for (const item of clipboardItems) {
            for (const type of item.types) {
                if (type.startsWith('image/')) {
                    const imageBlob = await item.getType(type);
                    const result = await parseFieldImage(imageBlob);
                    if (result.success) {
                        return {
                            type: 'fieldImage',
                            field: result.field,
                            warning: result.warning,
                        };
                    }
                }
            }
        }

        return { type: 'none' };
    } catch (error) {
        console.error('Clipboard read error:', error);
        return { type: 'none' };
    }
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
