/** @jest-environment jsdom */

import { TreeViewMode } from '../fumen/tree_types';
import {
    extractClipboardImageBlob,
    looksImportableText,
    parseImportInput,
} from '../import_input';

describe('parseImportInput', () => {
    test('extracts fumen and tree params from share URLs', () => {
        expect(parseImportInput(
            'https://example.com/fumen/#?d=v115%40vhAAgH&tree=1&treeView=tree',
        )).toEqual({
            fumen: 'v115@vhAAgH',
            treeParam: true,
            treeViewMode: TreeViewMode.Tree,
        });
    });

    test('extracts fumen from query URLs such as tetgram links', () => {
        expect(parseImportInput(
            'https://tetristemplate.info/tetgram/?d=v115%40vhAAgH',
        )).toEqual({
            fumen: 'v115@vhAAgH',
            treeParam: undefined,
            treeViewMode: undefined,
        });
    });

    test.each([
        ['hash', 'https://example.com/fumen/#?d=v115@vhA+gWE/jq+5A'],
        ['query', 'https://example.com/?d=v115@vhA+gWE/jq+5A'],
        ['escaped hash', 'https://example.com/fumen/#?d=v115%40vhA%2BgWE%2Fjq%2B5A'],
        ['hash without scheme', 'example.com/fumen/#?d=v115@vhA+gWE/jq+5A'],
        ['query without scheme', '?d=v115@vhA+gWE/jq+5A'],
    ])('keeps + in the d= value (%s)', (_, input) => {
        expect(parseImportInput(input)?.fumen).toBe('v115@vhA+gWE/jq+5A');
    });

    test('extracts raw fumen strings embedded in surrounding text', () => {
        expect(parseImportInput('check this: v115@vhAAgH!')).toEqual({
            fumen: 'v115@vhAAgH',
        });
    });

    test('returns null for unrelated text and non-fumen URLs with d=', () => {
        expect(parseImportInput('hello world')).toBeNull();
        expect(parseImportInput('   ')).toBeNull();
        expect(parseImportInput('https://example.com/?d=2024-12-08')).toBeNull();
        expect(parseImportInput('https://example.com/#?d=not-a-fumen')).toBeNull();
    });
});

describe('looksImportableText', () => {
    test('recognizes fumen, URLs, tetgram raw data, and 20x10 field text', () => {
        expect(looksImportableText('v115@vhAAgH')).toBe(true);
        expect(looksImportableText('https://example.com/?d=v115%40vhAAgH')).toBe(true);
        expect(looksImportableText(JSON.stringify({
            pages: [[[0]]],
            comments: [''],
            actions: [null],
        }))).toBe(true);
        expect(looksImportableText(Array(20).fill('..........').join('\n'))).toBe(true);
    });

    test('rejects empty, unrelated plain text, and non-fumen URLs with d=', () => {
        expect(looksImportableText('')).toBe(false);
        expect(looksImportableText('   \n  ')).toBe(false);
        expect(looksImportableText('just a normal comment')).toBe(false);
        expect(looksImportableText('https://example.com/?d=2024-12-08')).toBe(false);
    });
});

describe('extractClipboardImageBlob', () => {
    test('returns the first image file from clipboard items', () => {
        const imageFile = new Blob(['img'], { type: 'image/png' });
        const clipboardData = {
            items: [
                { type: 'text/plain', getAsFile: () => null },
                { type: 'image/png', getAsFile: () => imageFile },
            ],
            files: [],
        } as unknown as DataTransfer;

        expect(extractClipboardImageBlob(clipboardData)).toBe(imageFile);
    });

    test('falls back to clipboard files when items is absent', () => {
        const imageFile = new Blob(['img'], { type: 'image/jpeg' });
        const clipboardData = {
            files: [imageFile],
        } as unknown as DataTransfer;

        expect(extractClipboardImageBlob(clipboardData)).toBe(imageFile);
    });

    test('returns null when no image is present', () => {
        expect(extractClipboardImageBlob(null)).toBeNull();
        expect(extractClipboardImageBlob({
            items: [{ type: 'text/plain', getAsFile: () => null }],
            files: [],
        } as unknown as DataTransfer)).toBeNull();
    });
});
