import { TreeViewMode } from './fumen/tree_types';
import { looksLikeFieldText, parseFieldText } from './clipboard_parser';
import { looksLikeTetgramRawData } from './tetgram';
import { parseFumenUrlParams } from '../params';

export interface ParsedImportInput {
    fumen: string;
    treeParam?: boolean;
    treeViewMode?: TreeViewMode;
}

const parseBooleanParam = (value: string | undefined): boolean | undefined => {
    if (value === undefined) {
        return undefined;
    }
    const normalized = value.toLowerCase();
    if (normalized === '1' || normalized === 'true') {
        return true;
    }
    if (normalized === '0' || normalized === 'false') {
        return false;
    }
    return undefined;
};

const parseTreeViewModeParam = (value: string | undefined): TreeViewMode | undefined => {
    if (!value) {
        return undefined;
    }
    const normalized = value.toLowerCase();
    if (normalized === 'tree') {
        return TreeViewMode.Tree;
    }
    if (normalized === 'list') {
        return TreeViewMode.List;
    }
    return undefined;
};

const safeDecodeURIComponent = (value: string): string => {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

const FUMEN_PREFIX_PATTERN = /^[vdVDmM](?:110|115)@/;

const decodeFumenParam = (value: string | null): string | null => {
    if (!value) {
        return null;
    }
    const decoded = safeDecodeURIComponent(value).trim();
    return FUMEN_PREFIX_PATTERN.test(decoded) ? decoded : null;
};

const parseImportParams = (raw: string): ParsedImportInput | null => {
    if (!/[?#].*d=/.test(raw)) {
        return null;
    }
    const parseParams = (paramString: string): ParsedImportInput | null => {
        const params = parseFumenUrlParams(paramString);
        const fumen = decodeFumenParam(params.get('d'));
        if (!fumen) {
            return null;
        }
        return {
            fumen,
            treeParam: parseBooleanParam(params.get('tree') ?? undefined),
            treeViewMode: parseTreeViewModeParam(params.get('treeView') ?? undefined),
        };
    };

    const hashIndex = raw.indexOf('#');
    if (hashIndex >= 0) {
        let hash = raw.slice(hashIndex + 1);
        if (hash.startsWith('?')) {
            hash = hash.slice(1);
        }
        const parsed = parseParams(hash);
        if (parsed) {
            return parsed;
        }
    }

    const queryIndex = raw.indexOf('?');
    if (queryIndex >= 0) {
        const query = raw.slice(queryIndex + 1);
        return parseParams(query);
    }

    return null;
};

export const parseImportInput = (value: string): ParsedImportInput | null => {
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }

    try {
        const url = new URL(trimmed);
        const hash = url.hash.startsWith('#?') ? url.hash.slice(2) : url.hash.replace(/^#/, '');
        const hashParams = parseFumenUrlParams(hash);
        const searchParams = parseFumenUrlParams(url.search);
        const getParam = (key: string) => hashParams.get(key) ?? searchParams.get(key);
        const fumen = decodeFumenParam(getParam('d'));
        if (fumen) {
            return {
                fumen,
                treeParam: parseBooleanParam(getParam('tree') ?? undefined),
                treeViewMode: parseTreeViewModeParam(getParam('treeView') ?? undefined),
            };
        }
    } catch {
        // Not a URL; fall through
    }

    const parsedParams = parseImportParams(trimmed);
    if (parsedParams) {
        return parsedParams;
    }

    const fumenMatch = trimmed.match(/[vdVDmM](?:110|115)@[a-zA-Z0-9+/?]+/);
    if (!fumenMatch) {
        return null;
    }

    return { fumen: fumenMatch[0] };
};

// Returns true when pasted text looks like a fumen, URL with d=, tetgram raw data, or 20x10 field.
export const looksImportableText = (text: string): boolean => {
    if (!text.trim()) {
        return false;
    }
    if (looksLikeTetgramRawData(text)) {
        return true;
    }
    if (parseImportInput(text) !== null) {
        return true;
    }
    return looksLikeFieldText(text) && parseFieldText(text).success;
};

export const extractClipboardImageBlob = (clipboardData: DataTransfer | null): Blob | null => {
    if (!clipboardData) {
        return null;
    }
    if (clipboardData.items) {
        for (let i = 0; i < clipboardData.items.length; i += 1) {
            const item = clipboardData.items[i];
            if (item && item.type && item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                    return file;
                }
            }
        }
    }
    if (clipboardData.files) {
        for (let i = 0; i < clipboardData.files.length; i += 1) {
            const file = clipboardData.files[i];
            if (file && file.type && file.type.startsWith('image/')) {
                return file;
            }
        }
    }
    return null;
};
