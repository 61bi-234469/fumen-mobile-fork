import { Page } from './fumen/types';
import { SerializedTree } from './fumen/tree_types';
import { generateGifBlob } from './gif_export';
import { generateListViewExportImage, ImageExportOptions } from './thumbnail';
import { generateTreeViewExportImage } from './tree_export';

export type ExportImageFormat = 'png' | 'gif';
export type ExportImageLayout = 'list' | 'tree';
export type ExportImageScope = 'all' | 'left' | 'current';

export interface GeneratedExportImage {
    format: ExportImageFormat;
    mimeType: 'image/png' | 'image/gif';
    filenamePrefix: string;
    dataURL: string | null;
    blob: Blob | null;
}

export const createTimestampedImageFileName = (
    prefix: string,
    extension: 'png' | 'gif' = 'png',
    now: Date = new Date(),
): string => {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${prefix}_${yyyy}_${mm}_${dd}_${hh}${min}${ss}.${extension}`;
};

const resolveFilenamePrefix = (format: ExportImageFormat, scope: ExportImageScope, useTreeLayout: boolean): string => {
    if (format === 'gif') {
        switch (scope) {
        case 'left':
            return 'fumen_gif_active';
        case 'current':
            return 'fumen_gif_page';
        default:
            return 'fumen_gif';
        }
    }
    if (useTreeLayout) {
        return 'fumen_tree';
    }
    switch (scope) {
    case 'left':
        return 'fumen_list_active';
    case 'current':
        return 'fumen_page';
    default:
        return 'fumen_list';
    }
};

export const generateExportImage = (params: {
    pages: Page[];
    guideLineColor: boolean;
    trimTopBlank: boolean;
    tree: SerializedTree | null;
    format: ExportImageFormat;
    layout: ExportImageLayout;
    scope: ExportImageScope;
    gifFrameDelayMs: number;
    options: ImageExportOptions;
}): GeneratedExportImage | null => {
    const {
        pages,
        guideLineColor,
        trimTopBlank,
        tree,
        format,
        layout,
        scope,
        gifFrameDelayMs,
        options,
    } = params;

    if (format === 'gif') {
        const blob = generateGifBlob(pages, guideLineColor, trimTopBlank, gifFrameDelayMs, options);
        if (!blob) {
            return null;
        }
        return {
            blob,
            format: 'gif',
            mimeType: 'image/gif',
            filenamePrefix: resolveFilenamePrefix('gif', scope, false),
            dataURL: null,
        };
    }

    const useTreeLayout = layout === 'tree'
        && scope === 'all'
        && tree !== null
        && tree.rootId !== null
        && tree.nodes.length > 0;

    if (useTreeLayout && tree) {
        const dataURL = generateTreeViewExportImage(pages, guideLineColor, tree, trimTopBlank, options);
        if (!dataURL) {
            return null;
        }
        return {
            dataURL,
            format: 'png',
            mimeType: 'image/png',
            filenamePrefix: resolveFilenamePrefix('png', scope, true),
            blob: null,
        };
    }

    const dataURL = generateListViewExportImage(pages, guideLineColor, trimTopBlank, options);
    if (!dataURL) {
        return null;
    }
    return {
        dataURL,
        format: 'png',
        mimeType: 'image/png',
        filenamePrefix: resolveFilenamePrefix('png', scope, false),
        blob: null,
    };
};
