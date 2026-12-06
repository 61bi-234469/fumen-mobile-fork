// navigator.clipboard を優先し、使えない・拒否された環境では選択範囲 + execCommand にフォールバックする。
export const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // Fall back to the legacy selection API below.
        }
    }

    const element = document.createElement('pre');
    element.style.position = 'fixed';
    element.style.left = '-100%';
    element.textContent = text;
    document.body.appendChild(element);

    try {
        const selection = typeof document.getSelection === 'function'
            ? document.getSelection()
            : window.getSelection();
        if (!selection || typeof document.execCommand !== 'function') {
            return false;
        }
        selection.selectAllChildren(element);
        return document.execCommand('copy');
    } finally {
        document.body.removeChild(element);
    }
};

type ClipboardItemConstructor = new (items: Record<string, Blob | PromiseLike<Blob>>) => unknown;

const getClipboardItemConstructor = (): ClipboardItemConstructor | undefined => {
    const scope = typeof window !== 'undefined' ? window : globalThis;
    const ctor = (scope as unknown as { ClipboardItem?: ClipboardItemConstructor }).ClipboardItem;
    return typeof ctor === 'function' ? ctor : undefined;
};

// Base64 data URL を同期的に Blob 化する（Safari のユーザージェスチャ制約を避けるため fetch を使わない）。
export const dataUrlToBlob = (dataURL: string): Blob | null => {
    const match = /^data:([^;,]+);base64,(.+)$/.exec(dataURL);
    if (!match) {
        return null;
    }

    const mimeType = match[1];
    try {
        const binary = atob(match[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
        }
        return new Blob([bytes], { type: mimeType });
    } catch {
        return null;
    }
};

export const canCopyImageToClipboard = (): boolean => {
    return typeof navigator !== 'undefined'
        && Boolean(navigator.clipboard)
        && typeof (navigator.clipboard as { write?: unknown }).write === 'function'
        && getClipboardItemConstructor() !== undefined;
};

export const copyImageBlobToClipboard = async (blob: Blob): Promise<boolean> => {
    if (!canCopyImageToClipboard()) {
        return false;
    }

    const ClipboardItemCtor = getClipboardItemConstructor();
    if (!ClipboardItemCtor) {
        return false;
    }

    const clipboard = navigator.clipboard as unknown as {
        write: (items: unknown[]) => Promise<void>;
    };
    const mimeType = blob.type || 'image/png';

    try {
        const item = new ClipboardItemCtor({ [mimeType]: blob });
        await clipboard.write([item]);
        return true;
    } catch {
        return false;
    }
};
