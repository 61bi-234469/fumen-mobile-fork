import { ImageDataLike } from './clipboard_parser/types';

// Holds non-serializable decoded image assets (ImageDataLike, Object URL, cached source Canvas)
// and an async request generation token outside Hyperapp state, guaranteeing full cleanup and
// stale-decode cancellation on modal close, replacement, and closeAllModals.
let currentImageData: ImageDataLike | null = null;
let currentObjectUrl: string | null = null;
let cachedSourceImageData: ImageDataLike | null = null;
let cachedSourceCanvas: HTMLCanvasElement | null = null;
let activeRequestToken = 0;

const releaseSourceCanvas = (): void => {
    if (cachedSourceCanvas !== null) {
        cachedSourceCanvas.width = 0;
        cachedSourceCanvas.height = 0;
        cachedSourceCanvas = null;
    }
    cachedSourceImageData = null;
};

export const beginImageImportRequest = (): number => {
    activeRequestToken += 1;
    return activeRequestToken;
};

export const isImageImportRequestActive = (token: number): boolean => token === activeRequestToken;

export const cancelImageImportRequests = (): void => {
    activeRequestToken += 1;
};

export const setImageImportResources = (imageData: ImageDataLike, objectUrl: string): void => {
    if (currentObjectUrl !== null && currentObjectUrl !== objectUrl
        && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(currentObjectUrl);
    }
    if (cachedSourceImageData !== imageData) {
        releaseSourceCanvas();
    }
    currentImageData = imageData;
    currentObjectUrl = objectUrl;
};

export const getImageImportImageData = (): ImageDataLike | null => currentImageData;

export const getImageImportObjectUrl = (): string | null => currentObjectUrl;

export const getImageImportSourceCanvas = (): HTMLCanvasElement | null => {
    if (currentImageData === null) {
        releaseSourceCanvas();
        return null;
    }
    if (cachedSourceImageData === currentImageData && cachedSourceCanvas !== null) {
        return cachedSourceCanvas;
    }
    releaseSourceCanvas();
    if (typeof document === 'undefined') {
        return null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = currentImageData.width;
    canvas.height = currentImageData.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        return null;
    }
    const buf = ctx.createImageData(currentImageData.width, currentImageData.height);
    buf.data.set(currentImageData.data);
    ctx.putImageData(buf, 0, 0);
    cachedSourceImageData = currentImageData;
    cachedSourceCanvas = canvas;
    return canvas;
};

export const revokeImageImportResources = (): void => {
    cancelImageImportRequests();
    if (currentObjectUrl !== null && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(currentObjectUrl);
    }
    currentObjectUrl = null;
    currentImageData = null;
    releaseSourceCanvas();
};
