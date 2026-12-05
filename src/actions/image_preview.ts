import { action, actions } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { extractRootToActiveSegmentPages } from './list_view';
import { copyImageBlobToClipboard, dataUrlToBlob } from '../lib/clipboard_copy';
import { SerializedTree, TreeViewMode } from '../lib/fumen/tree_types';
import { createTimestampedImageFileName, generateExportImage } from '../lib/image_export';
import {
    getImagePreviewBlobResource,
    revokeImagePreviewResources,
    setImagePreviewBlobResource,
} from '../lib/image_preview_resources';
import { downloadBlob, downloadImage } from '../lib/thumbnail';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';
import {
    ImagePreviewFormat,
    ImagePreviewLayout,
    ImagePreviewState,
    ImagePreviewZoomMode,
    State,
} from '../states';

export interface ImagePreviewActions {
    openImageExportPreview: (data: { format: ImagePreviewFormat }) => action;
    openPlayfieldImagePreview: (data: { dataURL: string | null }) => action;
    closeImagePreviewModal: () => action;
    returnToExportFromImagePreview: () => action;
    setImagePreviewFormat: (data: { format: ImagePreviewFormat }) => action;
    setImagePreviewLayout: (data: { layout: ImagePreviewLayout }) => action;
    setImagePreviewZoomMode: (data: { zoomMode: ImagePreviewZoomMode }) => action;
    toggleImagePreviewZoom: () => action;
    setImagePreviewScope: (data: { scope: 'all' | 'left' }) => action;
    setImagePreviewShowPageNumbers: (data: { enabled: boolean }) => action;
    setImagePreviewShowComments: (data: { enabled: boolean }) => action;
    setImagePreviewGifFrameDelay: (data: { delayMs: number }) => action;
    downloadPreviewImage: () => action;
    copyPreviewImageToClipboard: () => action;
}

const resolveExportTree = (state: Readonly<State>): SerializedTree | null => {
    if (!state.tree.enabled || state.tree.rootId === null || state.tree.nodes.length === 0) {
        return null;
    }
    return {
        nodes: state.tree.nodes,
        rootId: state.tree.rootId,
        version: 1 as const,
    };
};

const buildExportPreviewState = (
    state: Readonly<State>,
    params: {
        format: ImagePreviewFormat;
        layout: ImagePreviewLayout;
        zoomMode: ImagePreviewZoomMode;
        prevRevision: number;
    },
): ImagePreviewState => {
    revokeImagePreviewResources();

    const { format, layout, zoomMode, prevRevision } = params;
    const isLeftSegment = state.tree.enabled && state.listView.exportScope === 'left';
    const revision = prevRevision + 1;
    const defaultPrefix = format === 'gif'
        ? (isLeftSegment ? 'fumen_gif_active' : 'fumen_gif')
        : (isLeftSegment ? 'fumen_list_active' : 'fumen_list');
    const mimeType = format === 'gif' ? 'image/gif' : 'image/png';

    let pages = state.fumen.pages;
    if (isLeftSegment) {
        const segment = extractRootToActiveSegmentPages(state);
        if ('error' in segment) {
            return {
                format,
                layout,
                zoomMode,
                mimeType,
                revision,
                source: 'export',
                previewUrl: null,
                filenamePrefix: defaultPrefix,
                fixedFilename: null,
                error: segment.error,
            };
        }
        pages = segment.pages;
    }

    const generated = generateExportImage({
        pages,
        format,
        layout,
        isLeftSegment,
        guideLineColor: state.fumen.guideLineColor,
        trimTopBlank: state.listView.trimTopBlank,
        tree: resolveExportTree(state),
        gifFrameDelayMs: state.mode.gifFrameDelayMs,
        options: {
            showPageNumbers: state.listView.exportShowPageNumbers,
            showComments: state.listView.exportShowComments,
        },
    });

    if (!generated) {
        return {
            format,
            layout,
            zoomMode,
            mimeType,
            revision,
            source: 'export',
            previewUrl: null,
            filenamePrefix: defaultPrefix,
            fixedFilename: null,
            error: i18n.ImagePreview.FailedToGenerate(),
        };
    }

    if (generated.format === 'gif' && generated.blob) {
        const objectUrl = URL.createObjectURL(generated.blob);
        setImagePreviewBlobResource(generated.blob, objectUrl);
        return {
            format,
            layout,
            zoomMode,
            revision,
            source: 'export',
            previewUrl: objectUrl,
            filenamePrefix: generated.filenamePrefix,
            fixedFilename: null,
            mimeType: 'image/gif',
            error: null,
        };
    }

    return {
        format,
        layout,
        zoomMode,
        revision,
        source: 'export',
        previewUrl: generated.dataURL,
        filenamePrefix: generated.filenamePrefix,
        fixedFilename: null,
        mimeType: 'image/png',
        error: null,
    };
};

const refreshExportPreview = (state: Readonly<State>): NextState => {
    const current = state.temporary.imagePreview;
    if (!state.modal.imagePreview || !current || current.source !== 'export') {
        return undefined;
    }

    return {
        temporary: {
            ...state.temporary,
            imagePreview: buildExportPreviewState(state, {
                format: current.format,
                layout: current.layout,
                zoomMode: current.zoomMode,
                prevRevision: current.revision,
            }),
        },
    };
};

export const imagePreviewActions: Readonly<ImagePreviewActions> = {
    openImageExportPreview: ({ format }) => (state): NextState => {
        const initialLayout: ImagePreviewLayout = state.tree.enabled && state.tree.viewMode === TreeViewMode.Tree
            ? 'tree'
            : 'list';
        const prevRevision = state.temporary.imagePreview?.revision ?? 0;
        const preview = buildExportPreviewState(state, {
            format,
            prevRevision,
            layout: initialLayout,
            zoomMode: 'fit',
        });

        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                imagePreview: true,
            },
            temporary: {
                ...state.temporary,
                imagePreview: preview,
            },
        };
    },
    openPlayfieldImagePreview: ({ dataURL }) => (state): NextState => {
        if (!dataURL) {
            showToast(i18n.Toast.FailedToDownloadImage(), 5000);
            return undefined;
        }

        revokeImagePreviewResources();
        const prevRevision = state.temporary.imagePreview?.revision ?? 0;

        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                imagePreview: true,
            },
            temporary: {
                ...state.temporary,
                imagePreview: {
                    source: 'playfield',
                    format: 'png',
                    layout: 'list',
                    zoomMode: 'fit',
                    previewUrl: dataURL,
                    filenamePrefix: 'playfield_fumen',
                    fixedFilename: 'playfield_fumen.png',
                    mimeType: 'image/png',
                    error: null,
                    revision: prevRevision + 1,
                },
            },
        };
    },
    // 閉じるボタンと Materialize の onCloseStart の両方から呼ばれるため冪等にする。
    closeImagePreviewModal: () => (state): NextState => {
        if (!state.modal.imagePreview && state.temporary.imagePreview === null) {
            return undefined;
        }
        revokeImagePreviewResources();
        return {
            modal: {
                ...state.modal,
                imagePreview: false,
            },
            temporary: {
                ...state.temporary,
                imagePreview: null,
            },
        };
    },
    returnToExportFromImagePreview: () => (state): NextState => sequence(state, [
        imagePreviewActions.closeImagePreviewModal(),
        actions.openListViewMenuModal({ initialTab: 'export' }),
    ]),
    setImagePreviewFormat: ({ format }) => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current || current.source !== 'export' || current.format === format) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imagePreview: buildExportPreviewState(state, {
                    format,
                    layout: current.layout,
                    zoomMode: current.zoomMode,
                    prevRevision: current.revision,
                }),
            },
        };
    },
    setImagePreviewLayout: ({ layout }) => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current || current.source !== 'export' || current.layout === layout) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imagePreview: buildExportPreviewState(state, {
                    layout,
                    format: current.format,
                    zoomMode: current.zoomMode,
                    prevRevision: current.revision,
                }),
            },
        };
    },
    setImagePreviewZoomMode: ({ zoomMode }) => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current || current.zoomMode === zoomMode) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imagePreview: {
                    ...current,
                    zoomMode,
                },
            },
        };
    },
    toggleImagePreviewZoom: () => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current) {
            return undefined;
        }
        const zoomMode: ImagePreviewZoomMode = current.zoomMode === 'fit' ? 'actual' : 'fit';
        return imagePreviewActions.setImagePreviewZoomMode({ zoomMode })(state);
    },
    setImagePreviewScope: ({ scope }) => (state): NextState => sequence(state, [
        actions.setExportScope({ scope }),
        refreshExportPreview,
    ]),
    setImagePreviewShowPageNumbers: ({ enabled }) => (state): NextState => sequence(state, [
        actions.setExportShowPageNumbers({ enabled }),
        refreshExportPreview,
    ]),
    setImagePreviewShowComments: ({ enabled }) => (state): NextState => sequence(state, [
        actions.setExportShowComments({ enabled }),
        refreshExportPreview,
    ]),
    setImagePreviewGifFrameDelay: ({ delayMs }) => (state): NextState => sequence(state, [
        actions.setGifFrameDelay({ delayMs }),
        refreshExportPreview,
    ]),
    downloadPreviewImage: () => (state): NextState => {
        const preview = state.temporary.imagePreview;
        if (!preview || !preview.previewUrl) {
            return undefined;
        }
        const filename = preview.fixedFilename
            ?? createTimestampedImageFileName(preview.filenamePrefix, preview.format);

        if (preview.format === 'gif') {
            const blob = getImagePreviewBlobResource();
            if (blob) {
                downloadBlob(blob, filename);
            }
            return undefined;
        }

        downloadImage(preview.previewUrl, filename);
        return undefined;
    },
    copyPreviewImageToClipboard: () => (state): NextState => {
        const preview = state.temporary.imagePreview;
        if (!preview || !preview.previewUrl || preview.mimeType !== 'image/png') {
            return undefined;
        }

        const blob = dataUrlToBlob(preview.previewUrl);
        if (!blob) {
            showToast(i18n.Toast.FailedToCopyImage(), 3000);
            return undefined;
        }

        // Safari のユーザージェスチャ制約を満たすため、同期イベント内で直接 write を開始する。
        copyImageBlobToClipboard(blob).then((copied) => {
            if (copied) {
                showToast(i18n.Toast.CopiedImageToClipboard(), 1500);
            } else {
                showToast(i18n.Toast.FailedToCopyImage(), 3000);
            }
        });

        return undefined;
    },
};
