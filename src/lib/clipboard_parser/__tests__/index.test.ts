/** @jest-environment jsdom */

import { Field } from '../../fumen/field';
import * as imageParser from '../image_parser';
import { parseClipboard, parseClipboardText, readClipboardSnapshot } from '../index';

const mockClipboardRead = (
    items: { types: string[]; text?: string; blobs?: Record<string, Blob> }[],
) => {
    const read = jest.fn().mockResolvedValue(items.map(item => ({
        types: item.types,
        getType: async (type: string) => {
            if (type === 'text/plain') {
                return { text: async () => item.text ?? '' };
            }
            return item.blobs?.[type] ?? new Blob(['img'], { type });
        },
    })));
    const readText = jest.fn();
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { read, readText },
    });
    return { read, readText };
};

const mockClipboardReadText = (text: string | null | Error) => {
    const readText = text === null
        ? jest.fn().mockRejectedValue(new Error('denied'))
        : (text instanceof Error
            ? jest.fn().mockRejectedValue(text)
            : jest.fn().mockResolvedValue(text));
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { readText },
    });
    return { readText };
};

const validFieldText = Array(20).fill('..........').join('\n');

describe('readClipboardSnapshot', () => {
    test('calls navigator.clipboard.read() once and collects text and image blobs together', async () => {
        const pngBlob = new Blob(['png'], { type: 'image/png' });
        const { read, readText } = mockClipboardRead([
            {
                types: ['text/plain', 'image/png'],
                text: 'hello',
                blobs: { 'image/png': pngBlob },
            },
        ]);

        const snapshot = await readClipboardSnapshot();

        expect(read).toHaveBeenCalledTimes(1);
        expect(readText).not.toHaveBeenCalled();
        expect(snapshot.permissionDenied).toBe(false);
        expect(snapshot.text).toBe('hello');
        expect(snapshot.imageBlobs).toEqual([pngBlob]);
    });

    test('falls back to readText() only when clipboard.read() is unavailable', async () => {
        const { readText } = mockClipboardReadText('v115@fallback');

        const snapshot = await readClipboardSnapshot();

        expect(readText).toHaveBeenCalledTimes(1);
        expect(snapshot).toEqual({
            text: 'v115@fallback',
            texts: ['v115@fallback'],
            imageBlobs: [],
            permissionDenied: false,
        });
    });

    test('marks permissionDenied on NotAllowedError', async () => {
        const err = new Error('permission denied');
        err.name = 'NotAllowedError';
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { read: jest.fn().mockRejectedValue(err) },
        });

        const snapshot = await readClipboardSnapshot();

        expect(snapshot.permissionDenied).toBe(true);
        expect(snapshot.text).toBe('');
        expect(snapshot.imageBlobs).toEqual([]);
    });
});

describe('parseClipboard', () => {
    test('returns a fumen when a text item contains a v115@ string', async () => {
        mockClipboardRead([{ types: ['text/plain'], text: 'see v115@abc123 for detail' }]);
        const result = await parseClipboard();
        expect(result).toEqual({ type: 'fumen', fumen: 'v115@abc123' });
    });

    test.each([
        'https://example.com/fumen/#?d=v115@vhA+gWE/jq+5A',
        'https://example.com/?d=v115@vhA+gWE/jq+5A',
        'https://example.com/fumen/#?d=v115%40vhA%2BgWE%2Fjq%2B5A',
    ])('keeps + in the d= value of %s', async (text) => {
        mockClipboardRead([{ text, types: ['text/plain'] }]);
        expect(await parseClipboard()).toEqual({ type: 'fumen', fumen: 'v115@vhA+gWE/jq+5A' });
    });

    test('returns a parsed field when text looks like a 20x10 field', async () => {
        mockClipboardRead([{ types: ['text/plain'], text: validFieldText }]);
        const result = await parseClipboard();
        expect(result.type).toBe('fieldText');
        expect(result.warning).toBeUndefined();
    });

    test('returns none when no clipboard item matches', async () => {
        mockClipboardRead([{ types: ['text/plain'], text: 'random unrelated text' }]);
        const result = await parseClipboard();
        expect(result).toEqual({ type: 'none' });
    });

    test('returns none and logs when clipboard.read rejects with non-permission error', async () => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { read: jest.fn().mockRejectedValue(new Error('denied')) },
        });
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        const result = await parseClipboard();

        expect(result).toEqual({ type: 'none' });
        errorSpy.mockRestore();
    });

    test('returns PermissionDenied imageError when clipboard.read throws NotAllowedError', async () => {
        const err = new Error('not allowed');
        err.name = 'NotAllowedError';
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { read: jest.fn().mockRejectedValue(err) },
        });

        const result = await parseClipboard();

        expect(result.type).toBe('none');
        expect(result.imageError?.errorKey).toBe('Clipboard.Errors.PermissionDenied');
    });

    test('tries multiple image items sequentially and returns first success', async () => {
        const blob1 = new Blob(['bad'], { type: 'image/png' });
        const blob2 = new Blob(['good'], { type: 'image/jpeg' });
        mockClipboardRead([
            { types: ['image/png', 'image/jpeg'], blobs: { 'image/png': blob1, 'image/jpeg': blob2 } },
        ]);
        const goodField = new Field({});
        const parseSpy = jest.spyOn(imageParser, 'parseFieldImage')
            .mockResolvedValueOnce({
                success: false,
                error: 'decode fail',
                errorKey: 'Clipboard.Errors.ImageDecodeFailed',
            })
            .mockResolvedValueOnce({
                success: true,
                field: goodField,
                unknownCellCount: 2,
            });

        const result = await parseClipboard();

        expect(parseSpy).toHaveBeenCalledTimes(2);
        expect(result.type).toBe('fieldImage');
        expect(result.field).toBe(goodField);
        expect(result.unknownCellCount).toBe(2);
        parseSpy.mockRestore();
    });

    test('returns the first imageError when all image items fail', async () => {
        const blob1 = new Blob(['bad1'], { type: 'image/png' });
        const blob2 = new Blob(['bad2'], { type: 'image/jpeg' });
        mockClipboardRead([
            { types: ['image/png', 'image/jpeg'], blobs: { 'image/png': blob1, 'image/jpeg': blob2 } },
        ]);
        const parseSpy = jest.spyOn(imageParser, 'parseFieldImage')
            .mockResolvedValueOnce({
                success: false,
                error: 'no grid',
                errorKey: 'Clipboard.Errors.FieldNotDetected',
            })
            .mockResolvedValueOnce({
                success: false,
                error: 'too many unknown',
                errorKey: 'Clipboard.Errors.TooManyUnknownColors',
            });

        const result = await parseClipboard();

        expect(result).toEqual({
            type: 'none',
            imageError: {
                error: 'no grid',
                errorKey: 'Clipboard.Errors.FieldNotDetected',
            },
        });
        parseSpy.mockRestore();
    });
});

describe('parseClipboardText', () => {
    test('returns a fumen when text contains a v115@ string', async () => {
        mockClipboardReadText('v115@xyz789');
        const result = await parseClipboardText();
        expect(result).toEqual({ type: 'fumen', fumen: 'v115@xyz789' });
    });

    test('returns a parsed field when text looks like a 20x10 field', async () => {
        mockClipboardReadText(validFieldText);
        const result = await parseClipboardText();
        expect(result.type).toBe('fieldText');
    });

    test('returns none for unrelated text', async () => {
        mockClipboardReadText('nothing here');
        const result = await parseClipboardText();
        expect(result).toEqual({ type: 'none' });
    });

    test('returns none when readText rejects', async () => {
        mockClipboardReadText(null);
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        const result = await parseClipboardText();

        expect(result).toEqual({ type: 'none' });
        errorSpy.mockRestore();
    });
});
