import { action, actions, main } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { FieldConstants } from '../lib/enums';
import { encode } from '../lib/fumen/fumen';
import {
    clampManualGrid,
    classifyFieldWithGrid,
    ClipboardImageError,
    createDefaultManualGrid,
    createPageFromClipboardField,
    decodeImageBlobToImageData,
    DetectedGrid,
    detectFieldGrid,
    getClipboardImageErrorMessage,
    getUnknownCellsWarningMessage,
    ImageDataLike,
    PERMISSION_DENIED_ERROR,
    readClipboardSnapshot,
} from '../lib/clipboard_parser';
import {
    beginImageImportRequest,
    cancelImageImportRequests,
    getImageImportImageData,
    isImageImportRequestActive,
    revokeImageImportResources,
    setImageImportResources,
} from '../lib/image_import_resources';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';
import { ImageImportState, State } from '../states';

const AUTO_CONFIDENCE_THRESHOLD = 0.25;
const COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;

export type ImageImportApplyMode = 'import' | 'add';

export interface ImageImportActions {
    openImageImportFromClipboard: () => action;
    openImageImportFromBlob: (data: { blob: Blob }) => action;
    openImageImportSession: (data: { imageUrl: string; imageData: ImageDataLike; requestToken?: number }) => action;
    closeImageImportModal: () => action;
    returnToImportFromImageImport: () => action;
    updateImageImportGrid: (data: { grid: DetectedGrid }) => action;
    nudgeImageImportGrid: (data: { dx?: number; dy?: number; dw?: number; dh?: number }) => action;
    setImageImportRows: (data: { rows: number }) => action;
    resetImageImportGridToAuto: () => action;
    snapImageImportGridSquare: () => action;
    setImageImportIncludeSmallMarkers: (data: { enabled: boolean }) => action;
    confirmImageImport: (data: { mode: ImageImportApplyMode }) => action;
}

const createObjectUrlSafe = (blob: Blob): string => {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        return URL.createObjectURL(blob);
    }
    return '';
};

const revokeObjectUrlSafe = (url: string): void => {
    if (url !== '' && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
    }
};

const hasOtherModalOpen = (modal: State['modal'] | undefined): boolean => {
    if (!modal) {
        return false;
    }
    return Object.keys(modal).some(
        key => key !== 'imageImport' && Boolean((modal as Record<string, boolean>)[key]),
    );
};

const rebuildSessionWithGrid = (
    current: ImageImportState,
    nextGrid: DetectedGrid,
    includeSmallMarkers: boolean = current.includeSmallMarkers,
): ImageImportState | null => {
    const imageData = getImageImportImageData();
    if (!imageData) {
        return null;
    }
    const clampedGrid = clampManualGrid(nextGrid, imageData.width, imageData.height);
    const classified = classifyFieldWithGrid(imageData, clampedGrid, {
        includeSmallMarkers,
    });
    return {
        ...current,
        includeSmallMarkers,
        grid: clampedGrid,
        field: classified.field,
        unknownCellCount: classified.unknownCellCount,
        nonEmptyCount: classified.nonEmptyCount,
        revision: current.revision + 1,
    };
};

const openFromBlobsAsync = async (blobs: Blob[], requestToken: number): Promise<void> => {
    if (!isImageImportRequestActive(requestToken)) {
        return;
    }
    if (blobs.length === 0) {
        showToast(i18n.ImageImport.Errors.NoClipboardImage());
        return;
    }

    let firstError: ClipboardImageError | undefined;
    for (const blob of blobs) {
        const decoded = await decodeImageBlobToImageData(blob);
        if (!isImageImportRequestActive(requestToken)) {
            return;
        }
        if (decoded.success) {
            const imageUrl = createObjectUrlSafe(blob);
            main.openImageImportSession({
                imageUrl,
                requestToken,
                imageData: decoded.imageData,
            });
            return;
        }
        if (!firstError) {
            firstError = { error: decoded.error, errorKey: decoded.errorKey };
        }
    }

    if (firstError && isImageImportRequestActive(requestToken)) {
        showToast(getClipboardImageErrorMessage(firstError));
    }
};

export const imageImportActions: Readonly<ImageImportActions> = {
    openImageImportFromClipboard: () => (state): NextState => {
        const requestToken = beginImageImportRequest();
        (async () => {
            try {
                const snapshot = await readClipboardSnapshot();
                if (!isImageImportRequestActive(requestToken)) {
                    return;
                }
                if (snapshot.permissionDenied) {
                    showToast(getClipboardImageErrorMessage(PERMISSION_DENIED_ERROR));
                    return;
                }
                await openFromBlobsAsync(snapshot.imageBlobs, requestToken);
            } catch (error) {
                console.error(error);
                if (isImageImportRequestActive(requestToken)) {
                    showToast(`${i18n.Toast.FailedToImport()}: ${error}`);
                }
            }
        })();

        if (!state.modal?.listViewMenu) {
            return undefined;
        }
        return sequence(state, [
            actions.closeListViewMenuModal(),
        ]);
    },
    openImageImportFromBlob: ({ blob }) => (state): NextState => {
        const requestToken = beginImageImportRequest();
        (async () => {
            try {
                await openFromBlobsAsync([blob], requestToken);
            } catch (error) {
                console.error(error);
                if (isImageImportRequestActive(requestToken)) {
                    showToast(`${i18n.Toast.FailedToImport()}: ${error}`);
                }
            }
        })();

        if (!state.modal?.listViewMenu) {
            return undefined;
        }
        return sequence(state, [
            actions.closeListViewMenuModal(),
        ]);
    },
    openImageImportSession: ({ imageUrl, imageData, requestToken }) => (state): NextState => {
        if (requestToken !== undefined) {
            if (!isImageImportRequestActive(requestToken) || hasOtherModalOpen(state.modal)) {
                revokeObjectUrlSafe(imageUrl);
                return undefined;
            }
        }
        setImageImportResources(imageData, imageUrl);
        const detected = detectFieldGrid(imageData);
        const autoDetected = detected !== null && detected.confidence >= AUTO_CONFIDENCE_THRESHOLD;
        const autoGrid = autoDetected && detected !== null
            ? clampManualGrid(detected, imageData.width, imageData.height)
            : null;
        const initialGrid = autoGrid ?? createDefaultManualGrid(imageData.width, imageData.height);
        const includeSmallMarkers = true;
        const classified = classifyFieldWithGrid(imageData, initialGrid, { includeSmallMarkers });
        const prevRevision = state.temporary.imageImport?.revision ?? 0;

        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                listViewMenu: false,
                imageImport: true,
            },
            temporary: {
                ...state.temporary,
                listViewImportText: '',
                imageImport: {
                    imageUrl,
                    autoGrid,
                    autoDetected,
                    includeSmallMarkers,
                    imageWidth: imageData.width,
                    imageHeight: imageData.height,
                    grid: initialGrid,
                    field: classified.field,
                    unknownCellCount: classified.unknownCellCount,
                    nonEmptyCount: classified.nonEmptyCount,
                    revision: prevRevision + 1,
                },
            },
        };
    },
    // 閉じるボタンと Materialize の onCloseStart の両方から呼ばれるため冪等にする。
    closeImageImportModal: () => (state): NextState => {
        cancelImageImportRequests();
        if (!state.modal.imageImport && state.temporary.imageImport === null) {
            return undefined;
        }
        revokeImageImportResources();
        return {
            modal: {
                ...state.modal,
                imageImport: false,
            },
            temporary: {
                ...state.temporary,
                imageImport: null,
            },
        };
    },
    returnToImportFromImageImport: () => (state): NextState => sequence(state, [
        imageImportActions.closeImageImportModal(),
        actions.openListViewMenuModal({ initialTab: 'import' }),
    ]),
    updateImageImportGrid: ({ grid }) => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const next = rebuildSessionWithGrid(current, grid);
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    nudgeImageImportGrid: ({ dx = 0, dy = 0, dw = 0, dh = 0 }) => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const { grid } = current;
        const nextGrid: DetectedGrid = {
            ...grid,
            x0: grid.x0 + dx,
            y0: grid.y0 + dy,
            cellWidth: grid.cellWidth + dw / COLS,
            cellHeight: grid.cellHeight + dh / Math.max(1, grid.rows),
        };
        const next = rebuildSessionWithGrid(current, nextGrid);
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    setImageImportRows: ({ rows }) => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const nextRows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(rows)));
        if (nextRows === current.grid.rows) {
            return undefined;
        }

        // Keep the bottom floor anchored when changing row count (Tetris fields stack from the bottom)
        const { grid } = current;
        const bottom = grid.y0 + grid.rows * grid.cellHeight;
        let nextCellHeight = grid.cellHeight;
        let nextY0 = bottom - nextRows * nextCellHeight;
        if (nextY0 < -nextCellHeight * 0.5) {
            nextCellHeight = Math.max(4, bottom / nextRows);
            nextY0 = bottom - nextRows * nextCellHeight;
        }

        const next = rebuildSessionWithGrid(current, {
            ...grid,
            y0: nextY0,
            cellHeight: nextCellHeight,
            rows: nextRows,
        });
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    resetImageImportGridToAuto: () => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const targetGrid = current.autoGrid
            ?? createDefaultManualGrid(current.imageWidth, current.imageHeight);
        const next = rebuildSessionWithGrid(current, targetGrid);
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    snapImageImportGridSquare: () => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const { grid } = current;
        const bottom = grid.y0 + grid.rows * grid.cellHeight;
        let nextRows = grid.rows;
        const cellHeight = grid.cellWidth;
        let nextY0 = bottom - nextRows * cellHeight;
        if (nextY0 < -cellHeight * 0.5) {
            nextRows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.floor((bottom + cellHeight * 0.45) / cellHeight)));
            nextY0 = bottom - nextRows * cellHeight;
        }
        const next = rebuildSessionWithGrid(current, {
            ...grid,
            cellHeight,
            y0: nextY0,
            rows: nextRows,
        });
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    setImageImportIncludeSmallMarkers: ({ enabled }) => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current || current.includeSmallMarkers === enabled) {
            return undefined;
        }
        const next = rebuildSessionWithGrid(current, current.grid, enabled);
        if (!next) {
            return undefined;
        }
        return {
            temporary: {
                ...state.temporary,
                imageImport: next,
            },
        };
    },
    confirmImageImport: ({ mode }) => (state): NextState => {
        const current = state.temporary.imageImport;
        if (!state.modal.imageImport || !current) {
            return undefined;
        }
        const page = createPageFromClipboardField(current.field);
        const unknownCellCount = current.unknownCellCount;
        const warningSuffix = unknownCellCount > 0
            ? ` (${getUnknownCellsWarningMessage(unknownCellCount)})`
            : '';
        const toastDuration = unknownCellCount > 0 ? 3000 : 1000;

        if (mode === 'import') {
            (async () => {
                try {
                    const encoded = await encode([page]);
                    main.loadPages({
                        pages: [page],
                        loadedFumen: `v115@${encoded}`,
                    });
                    showToast(`${i18n.Clipboard.Messages.ReplacedPages(1)}${warningSuffix}`, toastDuration);
                } catch (error) {
                    console.error(error);
                    showToast(`${i18n.Toast.FailedToImport()}: ${error}`);
                }
            })();
        } else {
            main.addPagesFromClipboard({
                pages: [page],
            });
            showToast(`${i18n.Clipboard.Messages.AddedPages(1)}${warningSuffix}`, toastDuration);
        }

        return imageImportActions.closeImageImportModal()(state);
    },
};
