/**
 * @jest-environment jsdom
 */

import {
    canCopyImageToClipboard,
    copyImageBlobToClipboard,
    dataUrlToBlob,
} from '../clipboard_copy';

describe('clipboard_copy image helpers', () => {
    const originalClipboard = navigator.clipboard;
    const originalClipboardItem = (window as any).ClipboardItem;

    afterEach(() => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: originalClipboard,
        });
        (window as any).ClipboardItem = originalClipboardItem;
    });

    describe('dataUrlToBlob', () => {
        test('converts a base64 PNG data URL into a Blob with matching MIME type and bytes', () => {
            // "hello" in base64 = "aGVsbG8="
            const blob = dataUrlToBlob('data:image/png;base64,aGVsbG8=');
            expect(blob).not.toBeNull();
            expect(blob!.type).toBe('image/png');
            expect(blob!.size).toBe(5);
        });

        test('returns null for non-base64 or invalid data URLs', () => {
            expect(dataUrlToBlob('')).toBeNull();
            expect(dataUrlToBlob('https://example.com/a.png')).toBeNull();
            expect(dataUrlToBlob('data:image/png;base64,%%%invalid%%%')).toBeNull();
        });
    });

    describe('canCopyImageToClipboard & copyImageBlobToClipboard', () => {
        test('writes a ClipboardItem with image/png when supported', async () => {
            const write = jest.fn().mockResolvedValue(undefined);
            const createdItems: Record<string, Blob>[] = [];
            class MockClipboardItem {
                constructor(items: Record<string, Blob>) {
                    createdItems.push(items);
                }
            }
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { write },
            });
            (window as any).ClipboardItem = MockClipboardItem;

            expect(canCopyImageToClipboard()).toBe(true);

            const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
            const result = await copyImageBlobToClipboard(blob);

            expect(result).toBe(true);
            expect(write).toHaveBeenCalledTimes(1);
            expect(createdItems).toHaveLength(1);
            expect(createdItems[0]['image/png']).toBe(blob);
        });

        test('returns false when ClipboardItem or clipboard.write is unavailable', async () => {
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: undefined,
            });
            (window as any).ClipboardItem = undefined;

            expect(canCopyImageToClipboard()).toBe(false);

            const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
            await expect(copyImageBlobToClipboard(blob)).resolves.toBe(false);
        });

        test('returns false when clipboard.write rejects', async () => {
            const write = jest.fn().mockRejectedValue(new Error('denied'));
            class MockClipboardItem {
                constructor(public readonly items: Record<string, Blob>) {}
            }
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: { write },
            });
            (window as any).ClipboardItem = MockClipboardItem;

            const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
            await expect(copyImageBlobToClipboard(blob)).resolves.toBe(false);
        });
    });
});
