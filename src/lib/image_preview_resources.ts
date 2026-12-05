// プレビュー用の非シリアライズ資産（GIF の Blob と Object URL）を保持し、
// 再生成・モーダルクローズ・closeAllModals の全経路で確実に解放する。
let currentBlob: Blob | null = null;
let currentObjectUrl: string | null = null;

export const setImagePreviewBlobResource = (blob: Blob, objectUrl: string): void => {
    currentBlob = blob;
    currentObjectUrl = objectUrl;
};

export const getImagePreviewBlobResource = (): Blob | null => currentBlob;

export const getImagePreviewObjectUrlResource = (): string | null => currentObjectUrl;

export const revokeImagePreviewResources = (): void => {
    if (currentObjectUrl !== null && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(currentObjectUrl);
    }
    currentObjectUrl = null;
    currentBlob = null;
};
