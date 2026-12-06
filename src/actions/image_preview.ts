import { action, actions } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { extractRootToActiveSegmentPages } from './list_view';
import { copyImageBlobToClipboard, dataUrlToBlob } from '../lib/clipboard_copy';
import { SerializedTree, TreeViewMode } from '../lib/fumen/tree_types';
import { Page } from '../lib/fumen/types';
import { createTimestampedImageFileName, generateExportImage } from '../lib/image_export';
import {
    getImagePreviewBlobResource,
    revokeImagePreviewResources,
    setImagePreviewBlobResource,
} from '../lib/image_preview_resources';
import { isTextCommentResult, PageFieldOperation, Pages } from '../lib/pages';
import { downloadBlob, downloadImage } from '../lib/thumbnail';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';
import {
    ImagePreviewFormat,
    ImagePreviewLayout,
    ImagePreviewScope,
    ImagePreviewState,
    ImagePreviewZoomMode,
    State,
} from '../states';

export interface ImagePreviewActions {
    openImageExportPreview: (data: { format: ImagePreviewFormat; scope?: ImagePreviewScope }) => action;
    closeImagePreviewModal: () => action;
    returnToExportFromImagePreview: () => action;
    setImagePreviewFormat: (data: { format: ImagePreviewFormat }) => action;
    setImagePreviewLayout: (data: { layout: ImagePreviewLayout }) => action;
    setImagePreviewZoomMode: (data: { zoomMode: ImagePreviewZoomMode }) => action;
    toggleImagePreviewZoom: () => action;
    setImagePreviewScope: (data: { scope: ImagePreviewScope }) => action;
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

const extractCurrentPageForImage = (state: Readonly<State>): { page: Page; pageNumber: number } | null => {
    const pages = state.fumen.pages;
    const currentIndex = state.fumen.currentIndex;
    const currentPage = pages[currentIndex];
    if (!currentPage) {
        return null;
    }

    const pagesObj = new Pages(pages);
    const field = pagesObj.getField(currentIndex, PageFieldOperation.Command);
    const commentResult = pagesObj.getComment(currentIndex);
    const commentText = isTextCommentResult(commentResult) ? commentResult.text : commentResult.quiz;

    const standalonePage: Page = {
        index: 0,
        field: { obj: field.copy() },
        comment: { text: commentText },
        flags: {
            ...currentPage.flags,
            colorize: pages[0]?.flags.colorize ?? true,
        },
        piece: currentPage.piece,
    };

    return {
        page: standalonePage,
        pageNumber: currentIndex + 1,
    };
};

const resolveDefaultFilenamePrefix = (format: ImagePreviewFormat, scope: ImagePreviewScope): string => {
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
    switch (scope) {
    case 'left':
        return 'fumen_list_active';
    case 'current':
        return 'fumen_page';
    default:
        return 'fumen_list';
    }
};

const buildExportPreviewState = (
    state: Readonly<State>,
    params: {
        format: ImagePreviewFormat;
        layout: ImagePreviewLayout;
        scope: ImagePreviewScope;
        zoomMode: ImagePreviewZoomMode;
        prevRevision: number;
    },
): ImagePreviewState => {
    revokeImagePreviewResources();

    const { format, layout, zoomMode, prevRevision } = params;
    const effectiveScope: ImagePreviewScope = params.scope === 'left' && !state.tree.enabled
        ? 'all'
        : params.scope;
    const revision = prevRevision + 1;
    const defaultPrefix = resolveDefaultFilenamePrefix(format, effectiveScope);
    const mimeType = format === 'gif' ? 'image/gif' : 'image/png';

    let pages = state.fumen.pages;
    let pageNumbers: number[] | undefined = undefined;
    if (effectiveScope === 'left') {
        const segment = extractRootToActiveSegmentPages(state);
        if ('error' in segment) {
            return {
                format,
                layout,
                zoomMode,
                mimeType,
                revision,
                scope: effectiveScope,
                previewUrl: null,
                filenamePrefix: defaultPrefix,
                error: segment.error,
            };
        }
        pages = segment.pages;
    } else if (effectiveScope === 'current') {
        const current = extractCurrentPageForImage(state);
        if (!current) {
            return {
                format,
                layout,
                zoomMode,
                mimeType,
                revision,
                scope: effectiveScope,
                previewUrl: null,
                filenamePrefix: defaultPrefix,
                error: i18n.ImagePreview.FailedToGenerate(),
            };
        }
        pages = [current.page];
        pageNumbers = [current.pageNumber];
    }

    const generated = generateExportImage({
        pages,
        format,
        layout,
        scope: effectiveScope,
        guideLineColor: state.fumen.guideLineColor,
        trimTopBlank: state.listView.trimTopBlank,
        tree: resolveExportTree(state),
        gifFrameDelayMs: state.mode.gifFrameDelayMs,
        options: {
            showPageNumbers: state.listView.exportShowPageNumbers,
            showComments: state.listView.exportShowComments,
            ...(pageNumbers !== undefined ? { pageNumbers } : {}),
        },
    });

    if (!generated) {
        return {
            format,
            layout,
            zoomMode,
            mimeType,
            revision,
            scope: effectiveScope,
            previewUrl: null,
            filenamePrefix: defaultPrefix,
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
            scope: effectiveScope,
            previewUrl: objectUrl,
            filenamePrefix: generated.filenamePrefix,
            mimeType: 'image/gif',
            error: null,
        };
    }

    return {
        format,
        layout,
        zoomMode,
        revision,
        scope: effectiveScope,
        previewUrl: generated.dataURL,
        filenamePrefix: generated.filenamePrefix,
        mimeType: 'image/png',
        error: null,
    };
};

const refreshExportPreview = (state: Readonly<State>, scopeOverride?: ImagePreviewScope): NextState => {
    const current = state.temporary.imagePreview;
    if (!state.modal.imagePreview || !current) {
        return undefined;
    }

    return {
        temporary: {
            ...state.temporary,
            imagePreview: buildExportPreviewState(state, {
                format: current.format,
                layout: current.layout,
                scope: scopeOverride ?? current.scope,
                zoomMode: current.zoomMode,
                prevRevision: current.revision,
            }),
        },
    };
};

export const imagePreviewActions: Readonly<ImagePreviewActions> = {
    openImageExportPreview: ({ format, scope }) => (state): NextState => {
        const initialLayout: ImagePreviewLayout = state.tree.enabled && state.tree.viewMode === TreeViewMode.Tree
            ? 'tree'
            : 'list';
        const initialScope: ImagePreviewScope = scope
            ?? (state.tree.enabled && state.listView.exportScope === 'left' ? 'left' : 'all');
        const prevRevision = state.temporary.imagePreview?.revision ?? 0;
        const preview = buildExportPreviewState(state, {
            format,
            prevRevision,
            layout: initialLayout,
            scope: initialScope,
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
        if (!state.modal.imagePreview || !current || current.format === format) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imagePreview: buildExportPreviewState(state, {
                    format,
                    layout: current.layout,
                    scope: current.scope,
                    zoomMode: current.zoomMode,
                    prevRevision: current.revision,
                }),
            },
        };
    },
    setImagePreviewLayout: ({ layout }) => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current || current.layout === layout) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imagePreview: buildExportPreviewState(state, {
                    layout,
                    format: current.format,
                    scope: current.scope,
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
    setImagePreviewScope: ({ scope }) => (state): NextState => {
        const current = state.temporary.imagePreview;
        if (!state.modal.imagePreview || !current) {
            return undefined;
        }
        if (scope === 'current') {
            if (current.scope === 'current') {
                return undefined;
            }
            return refreshExportPreview(state, 'current');
        }
        return sequence(state, [
            actions.setExportScope({ scope }),
            nextState => refreshExportPreview(nextState, scope),
        ]);
    },
    setImagePreviewShowPageNumbers: ({ enabled }) => (state): NextState => sequence(state, [
        actions.setExportShowPageNumbers({ enabled }),
        nextState => refreshExportPreview(nextState),
    ]),
    setImagePreviewShowComments: ({ enabled }) => (state): NextState => sequence(state, [
        actions.setExportShowComments({ enabled }),
        nextState => refreshExportPreview(nextState),
    ]),
    setImagePreviewGifFrameDelay: ({ delayMs }) => (state): NextState => sequence(state, [
        actions.setGifFrameDelay({ delayMs }),
        nextState => refreshExportPreview(nextState),
    ]),
    downloadPreviewImage: () => (state): NextState => {
        const preview = state.temporary.imagePreview;
        if (!preview || !preview.previewUrl) {
            return undefined;
        }
        const filename = createTimestampedImageFileName(preview.filenamePrefix, preview.format);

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
