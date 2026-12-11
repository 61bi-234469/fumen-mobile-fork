import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { CSSProperties } from 'typestyle/lib/types';
import { FieldConstants, Piece } from '../../lib/enums';
import { decideBackgroundColor, decidePieceColor } from '../../lib/colors';
import {
    clampManualGrid,
    DetectedGrid,
    getUnknownCellsWarningMessage,
} from '../../lib/clipboard_parser';
import { getImageImportSourceCanvas } from '../../lib/image_import_resources';
import { Field } from '../../lib/fumen/field';
import { i18n } from '../../locales/keys';
import { ImageImportState, resources } from '../../states';
import { HighlightType } from '../../state_types';
import { Icon } from '../atomics/icons';
import { ImageImportApplyMode } from '../../actions/image_import';

declare const M: any;

const COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;
const MAX_CROP_DISPLAY_W = 360;
const MAX_CROP_DISPLAY_H = 340;
const HANDLE_HIT_RADIUS = 16;

export type CropDragMode = 'move' | 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se' | 'draw';

interface ImageImportModalProps {
    session: ImageImportState;
    guideLineColor: boolean;
    preferredMode: ImageImportApplyMode;
    actions: {
        closeImageImportModal: () => void;
        returnToImportFromImageImport: () => void;
        openImageImportFromBlob: (data: { blob: Blob }) => void;
        updateImageImportGrid: (data: { grid: DetectedGrid }) => void;
        nudgeImageImportGrid: (data: { dx?: number; dy?: number; dw?: number; dh?: number }) => void;
        setImageImportRows: (data: { rows: number }) => void;
        resetImageImportGridToAuto: () => void;
        snapImageImportGridSquare: () => void;
        setImageImportIncludeSmallMarkers: (data: { enabled: boolean }) => void;
        confirmImageImport: (data: { mode: ImageImportApplyMode }) => void;
    };
}

interface ActiveDragState {
    pointerId: number;
    mode: CropDragMode;
    startImgX: number;
    startImgY: number;
    startGrid: DetectedGrid;
    latestGrid: DetectedGrid;
    rafId: number | null;
    pendingCommit: boolean;
}

let activeDrag: ActiveDragState | null = null;

const computeCropDisplaySize = (imageWidth: number, imageHeight: number): { width: number; height: number } => {
    const safeW = Math.max(1, imageWidth);
    const safeH = Math.max(1, imageHeight);
    const scale = Math.min(MAX_CROP_DISPLAY_W / safeW, MAX_CROP_DISPLAY_H / safeH, 1.5);
    return {
        width: Math.max(120, Math.round(safeW * scale)),
        height: Math.max(80, Math.round(safeH * scale)),
    };
};

export const hitTestCropHandle = (
    pxPos: number,
    pyPos: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    hitRadius: number = HANDLE_HIT_RADIUS,
): CropDragMode => {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const r2 = hitRadius * hitRadius;

    const near = (hx: number, hy: number) => {
        const dx = pxPos - hx;
        const dy = pyPos - hy;
        return dx * dx + dy * dy <= r2;
    };

    // Corners first so small boxes remain resizable from corners
    if (near(x0, y0)) return 'nw';
    if (near(x1, y0)) return 'ne';
    if (near(x0, y1)) return 'sw';
    if (near(x1, y1)) return 'se';

    // Edge midpoints or along edges
    if (near(cx, y0) || (Math.abs(pyPos - y0) <= hitRadius * 0.65 && pxPos >= x0 && pxPos <= x1)) return 'n';
    if (near(cx, y1) || (Math.abs(pyPos - y1) <= hitRadius * 0.65 && pxPos >= x0 && pxPos <= x1)) return 's';
    if (near(x0, cy) || (Math.abs(pxPos - x0) <= hitRadius * 0.65 && pyPos >= y0 && pyPos <= y1)) return 'w';
    if (near(x1, cy) || (Math.abs(pxPos - x1) <= hitRadius * 0.65 && pyPos >= y0 && pyPos <= y1)) return 'e';

    if (pxPos >= x0 && pxPos <= x1 && pyPos >= y0 && pyPos <= y1) {
        return 'move';
    }
    return 'draw';
};

export const applyCropDrag = (
    mode: CropDragMode,
    startGrid: DetectedGrid,
    startImgX: number,
    startImgY: number,
    curImgX: number,
    curImgY: number,
    imageWidth: number,
    imageHeight: number,
): DetectedGrid => {
    const dx = curImgX - startImgX;
    const dy = curImgY - startImgY;
    const rows = startGrid.rows;
    const startX0 = startGrid.x0;
    const startY0 = startGrid.y0;
    const startX1 = startX0 + COLS * startGrid.cellWidth;
    const startY1 = startY0 + rows * startGrid.cellHeight;
    const minBoardW = Math.min(40, imageWidth * 0.5);
    const minBoardH = Math.min(4 * rows, imageHeight * 0.5);

    if (mode === 'move') {
        return clampManualGrid({
            ...startGrid,
            x0: startX0 + dx,
            y0: startY0 + dy,
        }, imageWidth, imageHeight);
    }

    if (mode === 'draw') {
        const left = Math.max(0, Math.min(startImgX, curImgX));
        const right = Math.min(imageWidth, Math.max(startImgX, curImgX));
        const top = Math.max(0, Math.min(startImgY, curImgY));
        const bottom = Math.min(imageHeight, Math.max(startImgY, curImgY));
        const spanW = Math.max(minBoardW, right - left);
        const spanH = Math.max(12, bottom - top);
        const cellWidth = spanW / COLS;
        const nextRows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, Math.round(spanH / Math.max(4, cellWidth))));
        const cellHeight = spanH / nextRows;
        return clampManualGrid({
            cellWidth,
            cellHeight,
            x0: left,
            y0: top,
            rows: nextRows,
            confidence: startGrid.confidence,
        }, imageWidth, imageHeight);
    }

    let x0 = startX0;
    let x1 = startX1;
    let y0 = startY0;
    let y1 = startY1;

    if (mode === 'w' || mode === 'nw' || mode === 'sw') {
        x0 = Math.max(0, Math.min(x1 - minBoardW, startX0 + dx));
    }
    if (mode === 'e' || mode === 'ne' || mode === 'se') {
        x1 = Math.min(imageWidth, Math.max(x0 + minBoardW, startX1 + dx));
    }
    if (mode === 'n' || mode === 'nw' || mode === 'ne') {
        const minTop = -startGrid.cellHeight * 0.55;
        y0 = Math.max(minTop, Math.min(y1 - minBoardH, startY0 + dy));
    }
    if (mode === 's' || mode === 'sw' || mode === 'se') {
        y1 = Math.min(imageHeight, Math.max(y0 + minBoardH, startY1 + dy));
    }

    return clampManualGrid({
        x0,
        y0,
        rows,
        cellWidth: (x1 - x0) / COLS,
        cellHeight: (y1 - y0) / rows,
        confidence: startGrid.confidence,
    }, imageWidth, imageHeight);
};

const cursorForDragMode = (mode: CropDragMode): string => {
    switch (mode) {
    case 'nw':
    case 'se':
        return 'nwse-resize';
    case 'ne':
    case 'sw':
        return 'nesw-resize';
    case 'n':
    case 's':
        return 'ns-resize';
    case 'w':
    case 'e':
        return 'ew-resize';
    case 'move':
        return 'move';
    case 'draw':
    default:
        return 'crosshair';
    }
};

const drawCropOverlay = (
    canvas: HTMLCanvasElement,
    imageWidth: number,
    imageHeight: number,
    grid: DetectedGrid,
    displayW: number,
    displayH: number,
): void => {
    if (canvas.width !== displayW || canvas.height !== displayH) {
        canvas.width = displayW;
        canvas.height = displayH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        return;
    }

    ctx.clearRect(0, 0, displayW, displayH);
    const source = getImageImportSourceCanvas();
    if (source) {
        ctx.drawImage(source, 0, 0, displayW, displayH);
    } else {
        ctx.fillStyle = '#263238';
        ctx.fillRect(0, 0, displayW, displayH);
    }

    const sx = displayW / Math.max(1, imageWidth);
    const sy = displayH / Math.max(1, imageHeight);

    const gx0 = grid.x0 * sx;
    const gy0 = grid.y0 * sy;
    const gw = COLS * grid.cellWidth * sx;
    const gh = grid.rows * grid.cellHeight * sy;
    const gx1 = gx0 + gw;
    const gy1 = gy0 + gh;

    const maskTop = Math.max(0, gy0);
    const maskBottom = Math.min(displayH, gy1);
    const maskLeft = Math.max(0, gx0);
    const maskRight = Math.min(displayW, gx1);

    // Dimmed area outside the selected board rectangle
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    if (maskTop > 0) {
        ctx.fillRect(0, 0, displayW, maskTop);
    }
    if (maskBottom < displayH) {
        ctx.fillRect(0, maskBottom, displayW, displayH - maskBottom);
    }
    if (maskLeft > 0 && maskBottom > maskTop) {
        ctx.fillRect(0, maskTop, maskLeft, maskBottom - maskTop);
    }
    if (maskRight < displayW && maskBottom > maskTop) {
        ctx.fillRect(maskRight, maskTop, displayW - maskRight, maskBottom - maskTop);
    }

    // Internal 10 x rows grid lines
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < COLS; c += 1) {
        const x = Math.round(gx0 + c * grid.cellWidth * sx) + 0.5;
        ctx.moveTo(x, maskTop);
        ctx.lineTo(x, maskBottom);
    }
    for (let r = 1; r < grid.rows; r += 1) {
        const y = gy0 + r * grid.cellHeight * sy;
        if (y >= 0 && y <= displayH) {
            const yr = Math.round(y) + 0.5;
            ctx.moveTo(maskLeft, yr);
            ctx.lineTo(maskRight, yr);
        }
    }
    ctx.stroke();

    // Outer frame with dark halo + bright cyan stroke for contrast on both dark and white images
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(gx0, gy0, gw, gh);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.75;
    ctx.strokeRect(gx0, gy0, gw, gh);

    // 8 resize handles (4 corners + 4 edge midpoints)
    const cx = (gx0 + gx1) / 2;
    const cy = (gy0 + gy1) / 2;
    const handles: [number, number][] = [
        [gx0, gy0],
        [gx1, gy0],
        [gx0, gy1],
        [gx1, gy1],
        [cx, gy0],
        [cx, gy1],
        [gx0, cy],
        [gx1, cy],
    ];
    for (const [hx, hy] of handles) {
        const clampedY = Math.max(4, Math.min(displayH - 4, hy));
        const clampedX = Math.max(4, Math.min(displayW - 4, hx));
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#0277bd';
        ctx.stroke();
    }
    ctx.restore();
};

const drawFieldPreview = (
    canvas: HTMLCanvasElement,
    field: Field,
    rows: number,
    guideLineColor: boolean,
): void => {
    const safeRows = Math.max(MIN_ROWS, Math.min(MAX_ROWS, rows));
    const cellPx = Math.max(9, Math.min(16, Math.floor(280 / safeRows)));
    const width = COLS * cellPx;
    const height = safeRows * cellPx;

    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        return;
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    for (let r = 0; r < safeRows; r += 1) {
        const fieldRow = safeRows - 1 - r;
        for (let c = 0; c < COLS; c += 1) {
            const piece = field.get(c, fieldRow);
            const color = piece === Piece.Empty
                ? decideBackgroundColor(fieldRow)
                : decidePieceColor(piece, HighlightType.Normal, guideLineColor);
            ctx.fillStyle = color;
            ctx.fillRect(
                c * cellPx,
                r * cellPx,
                cellPx - 0.5,
                cellPx - 0.5,
            );
        }
    }
};

export const ImageImportModal: Component<ImageImportModalProps> = (
    {
        session,
        guideLineColor,
        preferredMode,
        actions,
    },
) => {
    const cancelDrag = () => {
        if (activeDrag && activeDrag.rafId !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(activeDrag.rafId);
        }
        activeDrag = null;
    };

    const destroy = () => {
        cancelDrag();
        const modal = resources.modals.imageImport;
        resources.modals.imageImport = undefined;
        if (modal !== undefined) {
            modal.close();
        }
    };

    const close = (event?: Event) => {
        if (event !== undefined) {
            event.preventDefault();
        }
        actions.closeImageImportModal();
        destroy();
    };

    const backToImport = (event: Event) => {
        event.preventDefault();
        destroy();
        actions.returnToImportFromImageImport();
    };

    const confirm = (mode: ImageImportApplyMode) => (event: Event) => {
        event.preventDefault();
        if (session.nonEmptyCount === 0) {
            return;
        }
        actions.confirmImageImport({ mode });
        destroy();
    };

    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                cancelDrag();
                resources.modals.imageImport = undefined;
                actions.closeImageImportModal();
            },
        });
        instance.open();
        resources.modals.imageImport = instance;
    };

    const ondestroy = () => {
        destroy();
    };

    const displaySize = computeCropDisplaySize(session.imageWidth, session.imageHeight);
    const sx = displaySize.width / Math.max(1, session.imageWidth);
    const sy = displaySize.height / Math.max(1, session.imageHeight);

    const pointerToCanvas = (canvas: HTMLCanvasElement, event: PointerEvent): { x: number; y: number } => {
        const rect = canvas.getBoundingClientRect();
        const scaleX = rect.width > 0 ? displaySize.width / rect.width : 1;
        const scaleY = rect.height > 0 ? displaySize.height / rect.height : 1;
        return {
            x: (event.clientX - rect.left) * scaleX,
            y: (event.clientY - rect.top) * scaleY,
        };
    };

    const syncCropCanvas = (canvas: HTMLCanvasElement) => {
        const gridToDraw = activeDrag ? activeDrag.latestGrid : session.grid;
        drawCropOverlay(
            canvas,
            session.imageWidth,
            session.imageHeight,
            gridToDraw,
            displaySize.width,
            displaySize.height,
        );
    };

    const onCropPointerDown = (event: PointerEvent) => {
        const canvas = event.currentTarget as HTMLCanvasElement;
        const pos = pointerToCanvas(canvas, event);
        const grid = session.grid;
        const gx0 = grid.x0 * sx;
        const gy0 = grid.y0 * sy;
        const gx1 = gx0 + COLS * grid.cellWidth * sx;
        const gy1 = gy0 + grid.rows * grid.cellHeight * sy;
        const mode = hitTestCropHandle(pos.x, pos.y, gx0, gy0, gx1, gy1);

        activeDrag = {
            mode,
            pointerId: event.pointerId,
            startImgX: pos.x / sx,
            startImgY: pos.y / sy,
            startGrid: { ...grid },
            latestGrid: { ...grid },
            rafId: null,
            pendingCommit: false,
        };

        if (typeof canvas.setPointerCapture === 'function') {
            try {
                canvas.setPointerCapture(event.pointerId);
            } catch {
                // Ignore environments where pointer capture is unavailable
            }
        }
        event.preventDefault();
    };

    const onCropPointerMove = (event: PointerEvent) => {
        const canvas = event.currentTarget as HTMLCanvasElement;
        const pos = pointerToCanvas(canvas, event);

        if (!activeDrag || activeDrag.pointerId !== event.pointerId) {
            const grid = session.grid;
            const gx0 = grid.x0 * sx;
            const gy0 = grid.y0 * sy;
            const gx1 = gx0 + COLS * grid.cellWidth * sx;
            const gy1 = gy0 + grid.rows * grid.cellHeight * sy;
            const hoverMode = hitTestCropHandle(pos.x, pos.y, gx0, gy0, gx1, gy1);
            canvas.style.cursor = cursorForDragMode(hoverMode);
            return;
        }

        const nextGrid = applyCropDrag(
            activeDrag.mode,
            activeDrag.startGrid,
            activeDrag.startImgX,
            activeDrag.startImgY,
            pos.x / sx,
            pos.y / sy,
            session.imageWidth,
            session.imageHeight,
        );
        activeDrag.latestGrid = nextGrid;
        activeDrag.pendingCommit = true;

        drawCropOverlay(
            canvas,
            session.imageWidth,
            session.imageHeight,
            nextGrid,
            displaySize.width,
            displaySize.height,
        );

        if (activeDrag.rafId === null && typeof requestAnimationFrame === 'function') {
            activeDrag.rafId = requestAnimationFrame(() => {
                if (!activeDrag) return;
                activeDrag.rafId = null;
                if (activeDrag.pendingCommit) {
                    activeDrag.pendingCommit = false;
                    actions.updateImageImportGrid({ grid: activeDrag.latestGrid });
                }
            });
        }
        event.preventDefault();
    };

    const finishDrag = (event: PointerEvent) => {
        if (!activeDrag || activeDrag.pointerId !== event.pointerId) {
            return;
        }
        const finalGrid = activeDrag.latestGrid;
        const needsCommit = activeDrag.pendingCommit;
        cancelDrag();
        if (needsCommit) {
            actions.updateImageImportGrid({ grid: finalGrid });
        }
    };

    const syncPreviewCanvas = (canvas: HTMLCanvasElement) => {
        drawFieldPreview(canvas, session.field, session.grid.rows, guideLineColor);
    };

    const nudgeStep = (event: MouseEvent): number => (event.shiftKey ? 5 : 1);
    const onNudge = (field: 'dx' | 'dy' | 'dw' | 'dh', sign: 1 | -1) => (event: MouseEvent) => {
        actions.nudgeImageImportGrid({ [field]: sign * nudgeStep(event) });
    };

    const onSelectAnotherFile = (event: Event) => {
        const target = event.target as HTMLInputElement;
        const file = target.files !== null && target.files.length > 0 ? target.files[0] : null;
        target.value = '';
        if (file !== null) {
            actions.openImageImportFromBlob({ blob: file });
        }
    };

    const canConfirm = session.nonEmptyCount > 0;
    const statusText = session.autoDetected
        ? i18n.ImageImport.StatusAuto(session.grid.rows)
        : i18n.ImageImport.StatusManual(session.grid.rows);

    const modalStyle = style({
        maxHeight: '92%',
        maxWidth: px(680),
        width: `calc(100% - ${px(24)})`,
    });

    const contentStyle = style({
        padding: '16px 16px 8px 16px',
        textAlign: 'left',
    });

    const headerStyle = style({
        alignItems: 'center',
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(8),
        justifyContent: 'space-between',
        margin: '0px 0px 8px 0px',
    });

    const titleStyle = style({
        fontSize: px(19),
        fontWeight: 'bold',
        margin: '0px',
        whiteSpace: 'nowrap',
    });

    const statusBadgeStyle = style({
        backgroundColor: session.autoDetected ? '#e3f2fd' : '#fff3e0',
        borderRadius: px(12),
        color: session.autoDetected ? '#1565c0' : '#e65100',
        fontSize: px(12),
        fontWeight: 'bold',
        padding: '3px 10px',
        whiteSpace: 'nowrap',
    });

    const hintStyle = style({
        color: '#616161',
        fontSize: px(12),
        lineHeight: px(16),
        margin: '0px 0px 10px 0px',
    });

    const stageRowStyle = style({
        alignItems: 'flex-start',
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(12),
        justifyContent: 'center',
    });

    const cropPaneStyle = style({
        alignItems: 'center',
        backgroundColor: '#eceff1',
        border: '1px solid #cfd8dc',
        borderRadius: px(4),
        display: 'flex',
        flex: '1 1 280px',
        justifyContent: 'center',
        overflow: 'hidden',
        padding: px(8),
    });

    const cropCanvasStyle = style({
        display: 'block',
        maxWidth: '100%',
        touchAction: 'none',
        userSelect: 'none',
    });

    const previewPaneStyle = style({
        alignItems: 'center',
        backgroundColor: '#fafafa',
        border: '1px solid #e0e0e0',
        borderRadius: px(4),
        display: 'flex',
        flex: '0 0 auto',
        flexDirection: 'column',
        gap: px(6),
        minWidth: px(164),
        padding: px(8),
    });

    const previewHeadingStyle = style({
        color: '#616161',
        fontSize: px(12),
        fontWeight: 'bold',
        margin: '0px',
    });

    const warningStyle = style({
        color: '#e65100',
        fontSize: px(12),
        lineHeight: px(16),
        margin: '6px 0px 0px 0px',
    });

    const toolbarStyle = style({
        alignItems: 'center',
        borderTop: '1px solid #eeeeee',
        display: 'flex',
        flexWrap: 'wrap',
        gap: px(8),
        justifyContent: 'space-between',
        marginTop: px(10),
        paddingTop: px(10),
    });

    const groupRowStyle = style({
        alignItems: 'center',
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: px(6),
    });

    const labelTextStyle = style({
        color: '#424242',
        fontSize: px(12),
        fontWeight: 'bold',
        whiteSpace: 'nowrap',
    });

    const miniButtonStyle = style({
        alignItems: 'center',
        backgroundColor: '#fff',
        border: '1px solid #cfd8dc',
        borderRadius: px(4),
        boxSizing: 'border-box',
        color: '#37474f',
        cursor: 'pointer',
        display: 'inline-flex',
        fontSize: px(12),
        gap: px(4),
        height: px(28),
        justifyContent: 'center',
        minWidth: px(28),
        padding: '0px 8px',
        whiteSpace: 'nowrap',
    });

    const rowsValueStyle = style({
        color: '#212121',
        display: 'inline-block',
        fontSize: px(13),
        fontWeight: 'bold',
        minWidth: px(24),
        textAlign: 'center',
    });

    const detailsStyle = style({
        borderTop: '1px solid #eeeeee',
        marginTop: px(8),
        paddingTop: px(8),
    });

    const summaryStyle = style({
        color: '#616161',
        cursor: 'pointer',
        fontSize: px(12),
        fontWeight: 'bold',
        outline: 'none',
        userSelect: 'none',
    });

    const fineTuneBodyStyle = style({
        display: 'grid',
        gap: px(8),
        paddingTop: px(8),
    });

    const actionRowStyle = style({
        display: 'flex',
        gap: px(8),
        marginTop: px(12),
    });

    const buttonBase: CSSProperties = {
        alignItems: 'center',
        display: 'flex',
        flex: '1 1 0',
        gap: px(6),
        height: px(38),
        justifyContent: 'center',
        lineHeight: px(18),
        margin: '0px',
        minWidth: '0',
        padding: '0px 10px',
        textTransform: 'none',
        whiteSpace: 'nowrap',
    };

    const primaryButtonStyle = style(buttonBase);

    const outlineButtonStyle = style({
        ...buttonBase,
        backgroundColor: '#fff',
        border: '1px solid #d0d0d0',
        borderRadius: px(2),
        color: '#424242',
        cursor: 'pointer',
    });

    const disabledOutlineButtonStyle = style({
        ...buttonBase,
        backgroundColor: '#f5f5f5',
        border: '1px solid #e0e0e0',
        borderRadius: px(2),
        color: '#9e9e9e',
        cursor: 'not-allowed',
        opacity: 0.75,
    });

    const footerStyle = style({
        alignItems: 'center',
        display: 'flex',
        justifyContent: 'space-between',
        padding: '4px 12px',
    });

    return (
        <div key="image-import-modal-top">
            <div key="mdl-image-import" datatest="mdl-image-import"
                 className="modal" style={modalStyle} oncreate={oncreate} ondestroy={ondestroy}>
                <div key="modal-content" className="modal-content" style={contentStyle}>
                    <div key="image-import-header" style={headerStyle}>
                        <h4 key="image-import-title" datatest="image-import-title" style={titleStyle}>
                            {i18n.ImageImport.Title()}
                        </h4>
                        <span key="image-import-status" datatest="image-import-status" style={statusBadgeStyle}>
                            {statusText}
                        </span>
                    </div>

                    <p key="image-import-hint" style={hintStyle}>
                        {i18n.ImageImport.DragHint()}
                    </p>

                    <div key="image-import-stage" style={stageRowStyle}>
                        <div key="image-import-crop-pane" style={cropPaneStyle}>
                            <canvas
                                key="canvas-image-import-crop"
                                datatest="canvas-image-import-crop"
                                data-revision={session.revision}
                                width={displaySize.width}
                                height={displaySize.height}
                                style={cropCanvasStyle}
                                oncreate={syncCropCanvas}
                                onupdate={syncCropCanvas}
                                onpointerdown={onCropPointerDown}
                                onpointermove={onCropPointerMove}
                                onpointerup={finishDrag}
                                onpointercancel={finishDrag}
                            />
                        </div>

                        <div key="image-import-preview-pane" style={previewPaneStyle}>
                            <div style={previewHeadingStyle}>{i18n.ImageImport.PreviewLabel()}</div>
                            <canvas
                                key="canvas-image-import-preview"
                                datatest="canvas-image-import-preview"
                                data-rows={session.grid.rows}
                                data-non-empty={session.nonEmptyCount}
                                oncreate={syncPreviewCanvas}
                                onupdate={syncPreviewCanvas}
                            />
                        </div>
                    </div>

                    {session.nonEmptyCount === 0 ? (
                        <p key="image-import-empty-warning" datatest="image-import-empty-warning" style={warningStyle}>
                            {i18n.ImageImport.NoBlocksWarning()}
                        </p>
                    ) : undefined}
                    {session.unknownCellCount > 0 ? (
                        <p key="image-import-unknown-warning" datatest="image-import-unknown-warning"
                           style={warningStyle}>
                            {getUnknownCellsWarningMessage(session.unknownCellCount)}
                        </p>
                    ) : undefined}

                    <div key="image-import-toolbar" style={toolbarStyle}>
                        <div style={groupRowStyle}>
                            <span style={labelTextStyle}>{i18n.ImageImport.RowsLabel()}</span>
                            <button key="btn-image-import-rows-dec" datatest="btn-image-import-rows-dec"
                                    type="button" style={miniButtonStyle}
                                    disabled={session.grid.rows <= MIN_ROWS}
                                    onclick={() => actions.setImageImportRows({ rows: session.grid.rows - 1 })}>
                                -
                            </button>
                            <span key="image-import-rows-value" datatest="image-import-rows-value"
                                  style={rowsValueStyle}>
                                {session.grid.rows}
                            </span>
                            <button key="btn-image-import-rows-inc" datatest="btn-image-import-rows-inc"
                                    type="button" style={miniButtonStyle}
                                    disabled={session.grid.rows >= MAX_ROWS}
                                    onclick={() => actions.setImageImportRows({ rows: session.grid.rows + 1 })}>
                                +
                            </button>
                        </div>

                        <div style={groupRowStyle}>
                            <button key="btn-image-import-auto" datatest="btn-image-import-auto"
                                    type="button" style={miniButtonStyle}
                                    onclick={() => actions.resetImageImportGridToAuto()}>
                                <Icon key="btn-image-import-auto-icon" iconSize={15}>center_focus_strong</Icon>
                                {i18n.ImageImport.Buttons.Auto()}
                            </button>
                            <button key="btn-image-import-square" datatest="btn-image-import-square"
                                    type="button" style={miniButtonStyle}
                                    onclick={() => actions.snapImageImportGridSquare()}>
                                <Icon key="btn-image-import-square-icon" iconSize={15}>crop_square</Icon>
                                {i18n.ImageImport.Buttons.Square()}
                            </button>
                            <label key="btn-image-import-select-file" datatest="btn-image-import-select-file"
                                   style={miniButtonStyle}>
                                <Icon key="btn-image-import-select-file-icon" iconSize={15}>image</Icon>
                                {i18n.ImageImport.Buttons.SelectFile()}
                                <input
                                    key="input-image-import-file"
                                    datatest="input-image-import-file"
                                    type="file"
                                    accept="image/*"
                                    style={style({ display: 'none' })}
                                    onchange={onSelectAnotherFile}
                                />
                            </label>
                        </div>
                    </div>

                    <details key="image-import-fine-tune" datatest="image-import-fine-tune" style={detailsStyle}>
                        <summary style={summaryStyle}>{i18n.ImageImport.FineTune()}</summary>
                        <div style={fineTuneBodyStyle}>
                            <div style={groupRowStyle}>
                                <span style={labelTextStyle}>{i18n.ImageImport.PositionLabel()}</span>
                                <button key="btn-image-import-move-left" datatest="btn-image-import-move-left"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dx', -1)}>
                                    ←
                                </button>
                                <button key="btn-image-import-move-right" datatest="btn-image-import-move-right"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dx', 1)}>
                                    →
                                </button>
                                <button key="btn-image-import-move-up" datatest="btn-image-import-move-up"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dy', -1)}>
                                    ↑
                                </button>
                                <button key="btn-image-import-move-down" datatest="btn-image-import-move-down"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dy', 1)}>
                                    ↓
                                </button>
                            </div>

                            <div style={groupRowStyle}>
                                <span style={labelTextStyle}>{i18n.ImageImport.WidthLabel()}</span>
                                <button key="btn-image-import-width-dec" datatest="btn-image-import-width-dec"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dw', -1)}>
                                    -
                                </button>
                                <button key="btn-image-import-width-inc" datatest="btn-image-import-width-inc"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dw', 1)}>
                                    +
                                </button>
                                <span style={labelTextStyle}>{i18n.ImageImport.HeightLabel()}</span>
                                <button key="btn-image-import-height-dec" datatest="btn-image-import-height-dec"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dh', -1)}>
                                    -
                                </button>
                                <button key="btn-image-import-height-inc" datatest="btn-image-import-height-inc"
                                        type="button" style={miniButtonStyle}
                                        onclick={onNudge('dh', 1)}>
                                    +
                                </button>
                            </div>

                            <label key="label-image-import-small-markers">
                                <input
                                    key="toggle-image-import-small-markers"
                                    datatest="toggle-image-import-small-markers"
                                    type="checkbox"
                                    checked={session.includeSmallMarkers}
                                    onchange={(event: Event) => actions.setImageImportIncludeSmallMarkers({
                                        enabled: (event.target as HTMLInputElement).checked,
                                    })}
                                />
                                <span>{i18n.ImageImport.IncludeSmallMarkers()}</span>
                            </label>
                        </div>
                    </details>

                    <div key="image-import-actions" style={actionRowStyle}>
                        <button key="btn-image-import-replace" datatest="btn-image-import-replace" type="button"
                                disabled={!canConfirm} aria-disabled={!canConfirm ? 'true' : 'false'}
                                className={preferredMode === 'import'
                                    ? `waves-effect waves-light btn red${!canConfirm ? ' disabled' : ''}`
                                    : undefined}
                                style={preferredMode === 'import'
                                    ? primaryButtonStyle
                                    : (canConfirm ? outlineButtonStyle : disabledOutlineButtonStyle)}
                                onclick={confirm('import')}>
                            <Icon key="btn-image-import-replace-icon" iconSize={18}>move_to_inbox</Icon>
                            {i18n.ImageImport.Buttons.Replace()}
                        </button>
                        <button key="btn-image-import-append" datatest="btn-image-import-append" type="button"
                                disabled={!canConfirm} aria-disabled={!canConfirm ? 'true' : 'false'}
                                className={preferredMode === 'add'
                                    ? `waves-effect waves-light btn red${!canConfirm ? ' disabled' : ''}`
                                    : undefined}
                                style={preferredMode === 'add'
                                    ? primaryButtonStyle
                                    : (canConfirm ? outlineButtonStyle : disabledOutlineButtonStyle)}
                                onclick={confirm('add')}>
                            <Icon key="btn-image-import-append-icon" iconSize={18}>add</Icon>
                            {i18n.ImageImport.Buttons.Append()}
                        </button>
                    </div>
                </div>

                <div key="modal-footer" className="modal-footer" style={footerStyle}>
                    <a href="#" key="btn-image-import-back" datatest="btn-image-import-back"
                       className="waves-effect waves-teal btn-flat" onclick={backToImport}>
                        {i18n.ImageImport.Buttons.BackToImport()}
                    </a>
                    <a href="#" key="btn-image-import-close" datatest="btn-image-import-close"
                       className="waves-effect waves-teal btn-flat" onclick={close}>
                        {i18n.ImageImport.Buttons.Close()}
                    </a>
                </div>
            </div>
        </div>
    );
};
