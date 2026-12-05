import { Page } from './fumen/types';
import { SerializedTree } from './fumen/tree_types';
import { generateGifBlob } from './gif_export';
import { generateListViewExportImage, ImageExportOptions } from './thumbnail';
import { generateTreeViewExportImage } from './tree_export';

export type ExportImageFormat = 'png' | 'gif';
export type ExportImageLayout = 'list' | 'tree';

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

export const generateExportImage = (params: {
    pages: Page[];
    guideLineColor: boolean;
    trimTopBlank: boolean;
    tree: SerializedTree | null;
    format: ExportImageFormat;
    layout: ExportImageLayout;
    isLeftSegment: boolean;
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
        isLeftSegment,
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
            filenamePrefix: isLeftSegment ? 'fumen_gif_active' : 'fumen_gif',
            dataURL: null,
        };
    }

    const useTreeLayout = layout === 'tree'
        && !isLeftSegment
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
            filenamePrefix: 'fumen_tree',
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
        filenamePrefix: isLeftSegment ? 'fumen_list_active' : 'fumen_list',
        blob: null,
    };
};
