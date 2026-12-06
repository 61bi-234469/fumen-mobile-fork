/**
 * @jest-environment jsdom
 */

import { Piece, Rotation } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { TreeViewMode } from '../../lib/fumen/tree_types';
import {
    getImagePreviewBlobResource,
    getImagePreviewObjectUrlResource,
    revokeImagePreviewResources,
} from '../../lib/image_preview_resources';
import { Page } from '../../lib/fumen/types';
import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';

const mockDownloadImage = jest.fn();
const mockDownloadBlob = jest.fn();
const mockGenerateListViewExportImage = jest.fn();
const mockGenerateTreeViewExportImage = jest.fn();
const mockGenerateGifBlob = jest.fn();
const mockCopyImageBlobToClipboard = jest.fn();
const mockShowToast = jest.fn();

const mockSetExportScope = jest.fn(({ scope }: { scope: 'all' | 'left' }) => (state: any) => ({
    listView: { ...state.listView, exportScope: scope },
}));
const mockSetExportShowPageNumbers = jest.fn(({ enabled }: { enabled: boolean }) => (state: any) => ({
    listView: { ...state.listView, exportShowPageNumbers: enabled },
}));
const mockSetExportShowComments = jest.fn(({ enabled }: { enabled: boolean }) => (state: any) => ({
    listView: { ...state.listView, exportShowComments: enabled },
}));
const mockSetGifFrameDelay = jest.fn(({ delayMs }: { delayMs: number }) => (state: any) => ({
    mode: { ...state.mode, gifFrameDelayMs: delayMs },
}));
const mockOpenListViewMenuModal = jest.fn(({ initialTab }: { initialTab?: 'export' | 'import' } = {}) => (
    state: any,
) => ({
    modal: { ...state.modal, listViewMenu: true },
    listView: { ...state.listView, menuTab: initialTab ?? state.listView.menuTab },
}));

const mockResources = {
    modals: {},
};

jest.mock('../../actions', () => ({
    actions: {
        setExportScope: (data: any) => mockSetExportScope(data),
        setExportShowPageNumbers: (data: any) => mockSetExportShowPageNumbers(data),
        setExportShowComments: (data: any) => mockSetExportShowComments(data),
        setGifFrameDelay: (data: any) => mockSetGifFrameDelay(data),
        openListViewMenuModal: (data: any) => mockOpenListViewMenuModal(data),
    },
    main: {},
}));

jest.mock('../../states', () => ({
    resources: mockResources,
}));

jest.mock('../../lib/thumbnail', () => ({
    downloadImage: (...args: any[]) => mockDownloadImage(...args),
    downloadBlob: (...args: any[]) => mockDownloadBlob(...args),
    generateListViewExportImage: (...args: any[]) => mockGenerateListViewExportImage(...args),
}));

jest.mock('../../lib/tree_export', () => ({
    generateTreeViewExportImage: (...args: any[]) => mockGenerateTreeViewExportImage(...args),
}));

jest.mock('../../lib/gif_export', () => ({
    generateGifBlob: (...args: any[]) => mockGenerateGifBlob(...args),
}));

jest.mock('../../lib/clipboard_copy', () => {
    const actual = jest.requireActual('../../lib/clipboard_copy');
    return {
        ...actual,
        copyImageBlobToClipboard: (...args: any[]) => mockCopyImageBlobToClipboard(...args),
    };
});

jest.mock('../../lib/toast', () => ({
    showToast: (...args: any[]) => mockShowToast(...args),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { imagePreviewActions } = require('../image_preview');

const defaultFlags = {
    lock: false,
    mirror: false,
    colorize: true,
    rise: false,
    quiz: false,
};

const samplePages = (): Page[] => [
    {
        index: 0,
        field: { obj: new Field({}) },
        comment: { text: 'p1' },
        flags: { ...defaultFlags },
    },
    {
        index: 1,
        field: { ref: 0 },
        comment: { text: 'p2' },
        piece: {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 3, y: 0 },
        },
        flags: { ...defaultFlags, lock: true },
    },
    {
        index: 2,
        field: { ref: 0 },
        comment: { text: 'p3' },
        flags: { ...defaultFlags },
    },
];

const createState = (overrides: {
    treeEnabled?: boolean;
    treeViewMode?: TreeViewMode;
    exportScope?: 'all' | 'left';
    exportShowPageNumbers?: boolean;
    exportShowComments?: boolean;
    gifFrameDelayMs?: number;
    imagePreviewModal?: boolean;
    imagePreview?: any;
} = {}): any => ({
    fumen: {
        pages: samplePages(),
        currentIndex: 2,
        guideLineColor: true,
    },
    listView: {
        trimTopBlank: false,
        exportScope: overrides.exportScope ?? 'all',
        exportShowPageNumbers: overrides.exportShowPageNumbers ?? true,
        exportShowComments: overrides.exportShowComments ?? true,
        menuTab: 'export',
    },
    mode: {
        gifFrameDelayMs: overrides.gifFrameDelayMs ?? 500,
    },
    tree: overrides.treeEnabled ? {
        enabled: true,
        viewMode: overrides.treeViewMode ?? TreeViewMode.Tree,
        rootId: 'vr',
        activeNodeId: 'n2',
        nodes: [
            { id: 'vr', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
            { id: 'n0', parentId: 'vr', pageIndex: 0, childrenIds: ['n1', 'n2'] },
            { id: 'n1', parentId: 'n0', pageIndex: 1, childrenIds: [] },
            { id: 'n2', parentId: 'n0', pageIndex: 2, childrenIds: [] },
        ],
    } : {
        enabled: false,
        viewMode: TreeViewMode.List,
        rootId: null,
        activeNodeId: null,
        nodes: [],
    },
    modal: {
        listViewMenu: false,
        imagePreview: overrides.imagePreviewModal ?? false,
    },
    temporary: {
        imagePreview: overrides.imagePreview ?? null,
    },
    pageStrip: {
        open: false,
    },
});

const mergeState = (state: any, patch: any) => ({
    ...state,
    ...patch,
    modal: patch?.modal ? { ...state.modal, ...patch.modal } : state.modal,
    temporary: patch?.temporary ? { ...state.temporary, ...patch.temporary } : state.temporary,
    listView: patch?.listView ? { ...state.listView, ...patch.listView } : state.listView,
    mode: patch?.mode ? { ...state.mode, ...patch.mode } : state.mode,
});

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

beforeAll(async () => {
    await i18next.init({
        lng: 'en',
        resources: { en: { translation: resourcesEn } },
    });
});

let objectUrlSeq = 0;
const mockCreateObjectURL = jest.fn(() => {
    objectUrlSeq += 1;
    return `blob:mock-${objectUrlSeq}`;
});
const mockRevokeObjectURL = jest.fn();

beforeEach(() => {
    objectUrlSeq = 0;
    revokeImagePreviewResources();

    (URL as any).createObjectURL = mockCreateObjectURL;
    (URL as any).revokeObjectURL = mockRevokeObjectURL;

    mockCreateObjectURL.mockClear();
    mockRevokeObjectURL.mockClear();
    mockDownloadImage.mockReset();
    mockDownloadBlob.mockReset();
    mockGenerateListViewExportImage.mockReset().mockReturnValue('data:image/png;base64,aGVsbG8=');
    mockGenerateTreeViewExportImage.mockReset().mockReturnValue('data:image/png;base64,dHJlZQ==');
    mockGenerateGifBlob.mockReset().mockReturnValue(new Blob([new Uint8Array([71, 73, 70])], { type: 'image/gif' }));
    mockCopyImageBlobToClipboard.mockReset().mockResolvedValue(true);
    mockShowToast.mockReset();
    mockSetExportScope.mockClear();
    mockSetExportShowPageNumbers.mockClear();
    mockSetExportShowComments.mockClear();
    mockSetGifFrameDelay.mockClear();
    mockOpenListViewMenuModal.mockClear();
});

describe('imagePreviewActions', () => {
    test('opens list PNG preview when tree mode is off', () => {
        const state = createState({ treeEnabled: false });
        const next = imagePreviewActions.openImageExportPreview({ format: 'png' })(state);

        expect(next.modal.imagePreview).toBe(true);
        expect(next.temporary.imagePreview).toMatchObject({
            format: 'png',
            layout: 'list',
            scope: 'all',
            zoomMode: 'fit',
            previewUrl: 'data:image/png;base64,aGVsbG8=',
            filenamePrefix: 'fumen_list',
            mimeType: 'image/png',
            error: null,
        });
        expect(mockGenerateListViewExportImage).toHaveBeenCalledTimes(1);
        expect(mockGenerateTreeViewExportImage).not.toHaveBeenCalled();
    });

    test('opens tree PNG preview when tree mode is enabled in tree view', () => {
        const state = createState({ treeEnabled: true, treeViewMode: TreeViewMode.Tree });
        const next = imagePreviewActions.openImageExportPreview({ format: 'png' })(state);

        expect(next.temporary.imagePreview).toMatchObject({
            format: 'png',
            layout: 'tree',
            previewUrl: 'data:image/png;base64,dHJlZQ==',
            filenamePrefix: 'fumen_tree',
        });
        expect(mockGenerateTreeViewExportImage).toHaveBeenCalledTimes(1);
    });

    test('switches between tree and list layout without mutating state.tree.viewMode', () => {
        const initial = createState({ treeEnabled: true, treeViewMode: TreeViewMode.Tree });
        const opened = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));

        const switched = mergeState(
            opened,
            imagePreviewActions.setImagePreviewLayout({ layout: 'list' })(opened),
        );

        expect(switched.temporary.imagePreview.layout).toBe('list');
        expect(switched.temporary.imagePreview.filenamePrefix).toBe('fumen_list');
        expect(switched.tree.viewMode).toBe(TreeViewMode.Tree);
        expect(mockGenerateListViewExportImage).toHaveBeenCalledTimes(1);
    });

    test('preserves tree layout preference across scope left -> all transitions', () => {
        const initial = createState({ treeEnabled: true, treeViewMode: TreeViewMode.Tree });
        const opened = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));
        expect(opened.temporary.imagePreview.layout).toBe('tree');

        const leftState = mergeState(
            opened,
            imagePreviewActions.setImagePreviewScope({ scope: 'left' })(opened),
        );
        // Left segment uses list export (2 pages: root->n0->n2)
        expect(leftState.temporary.imagePreview.filenamePrefix).toBe('fumen_list_active');
        expect(mockGenerateListViewExportImage).toHaveBeenCalledTimes(1);
        expect(mockGenerateListViewExportImage.mock.calls[0][0]).toHaveLength(2);

        const allAgain = mergeState(
            leftState,
            imagePreviewActions.setImagePreviewScope({ scope: 'all' })(leftState),
        );
        expect(allAgain.temporary.imagePreview.filenamePrefix).toBe('fumen_tree');
        expect(mockGenerateTreeViewExportImage).toHaveBeenCalledTimes(2);
    });

    test('creates and revokes Object URLs across GIF regeneration and modal close', () => {
        const initial = createState();
        const gif1 = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'gif' })(initial));

        expect(gif1.temporary.imagePreview).toMatchObject({
            format: 'gif',
            mimeType: 'image/gif',
            previewUrl: 'blob:mock-1',
            filenamePrefix: 'fumen_gif',
        });
        expect(getImagePreviewObjectUrlResource()).toBe('blob:mock-1');
        expect(getImagePreviewBlobResource()).not.toBeNull();

        const gif2 = mergeState(
            gif1,
            imagePreviewActions.setImagePreviewGifFrameDelay({ delayMs: 800 })(gif1),
        );
        expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-1');
        expect(gif2.temporary.imagePreview.previewUrl).toBe('blob:mock-2');
        expect(gif2.temporary.imagePreview.revision).toBe(gif1.temporary.imagePreview.revision + 1);

        const closed = mergeState(gif2, imagePreviewActions.closeImagePreviewModal()(gif2));
        expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-2');
        expect(closed.modal.imagePreview).toBe(false);
        expect(closed.temporary.imagePreview).toBeNull();
        expect(getImagePreviewObjectUrlResource()).toBeNull();
        expect(getImagePreviewBlobResource()).toBeNull();
    });

    test('regenerates preview when page numbers or comments visibility toggles', () => {
        const initial = createState();
        const opened = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));

        const noNumbers = mergeState(
            opened,
            imagePreviewActions.setImagePreviewShowPageNumbers({ enabled: false })(opened),
        );
        expect(mockSetExportShowPageNumbers).toHaveBeenCalledWith({ enabled: false });
        expect(noNumbers.temporary.imagePreview.revision).toBe(opened.temporary.imagePreview.revision + 1);
        expect(mockGenerateListViewExportImage).toHaveBeenLastCalledWith(
            expect.any(Array),
            true,
            false,
            { showPageNumbers: false, showComments: true },
        );

        const noComments = mergeState(
            noNumbers,
            imagePreviewActions.setImagePreviewShowComments({ enabled: false })(noNumbers),
        );
        expect(mockSetExportShowComments).toHaveBeenCalledWith({ enabled: false });
        expect(noComments.temporary.imagePreview.revision).toBe(noNumbers.temporary.imagePreview.revision + 1);
        expect(mockGenerateListViewExportImage).toHaveBeenLastCalledWith(
            expect.any(Array),
            true,
            false,
            { showPageNumbers: false, showComments: false },
        );
    });

    test('toggles zoom mode without regenerating the image', () => {
        const initial = createState();
        const opened = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));
        mockGenerateListViewExportImage.mockClear();

        const actual = mergeState(opened, imagePreviewActions.toggleImagePreviewZoom()(opened));
        expect(actual.temporary.imagePreview.zoomMode).toBe('actual');
        expect(actual.temporary.imagePreview.revision).toBe(opened.temporary.imagePreview.revision);
        expect(mockGenerateListViewExportImage).not.toHaveBeenCalled();

        const fit = mergeState(actual, imagePreviewActions.toggleImagePreviewZoom()(actual));
        expect(fit.temporary.imagePreview.zoomMode).toBe('fit');
    });

    test('switches to current page scope without mutating exportScope and renders resolved standalone page', () => {
        const initial = createState({ treeEnabled: true, treeViewMode: TreeViewMode.Tree });
        const opened = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));
        expect(opened.temporary.imagePreview.scope).toBe('all');

        const currentPage = mergeState(
            opened,
            imagePreviewActions.setImagePreviewScope({ scope: 'current' })(opened),
        );
        expect(currentPage.temporary.imagePreview).toMatchObject({
            format: 'png',
            scope: 'current',
            filenamePrefix: 'fumen_page',
            previewUrl: 'data:image/png;base64,aGVsbG8=',
            error: null,
        });
        expect(mockSetExportScope).not.toHaveBeenCalled();
        expect(mockGenerateListViewExportImage).toHaveBeenCalledTimes(1);
        const [exportedPages, , , exportOptions] = mockGenerateListViewExportImage.mock.calls[0];
        expect(exportedPages).toHaveLength(1);
        expect(exportedPages[0].field.obj).toBeDefined();
        expect(exportedPages[0].comment.text).toBe('p3');
        expect(exportOptions).toEqual({
            showPageNumbers: true,
            showComments: true,
            pageNumbers: [3],
        });

        // Switching back to all restores tree layout and preserves page count
        const backToAll = mergeState(
            currentPage,
            imagePreviewActions.setImagePreviewScope({ scope: 'all' })(currentPage),
        );
        expect(backToAll.temporary.imagePreview.scope).toBe('all');
        expect(backToAll.temporary.imagePreview.filenamePrefix).toBe('fumen_tree');
        expect(mockGenerateTreeViewExportImage).toHaveBeenCalledTimes(2);
    });

    test('downloads PNG or GIF without closing the modal', () => {
        const initial = createState();
        const pngCurrent = mergeState(
            initial,
            imagePreviewActions.openImageExportPreview({ format: 'png', scope: 'current' })(initial),
        );

        expect(imagePreviewActions.downloadPreviewImage()(pngCurrent)).toBeUndefined();
        expect(mockDownloadImage).toHaveBeenCalledWith(
            'data:image/png;base64,aGVsbG8=',
            expect.stringMatching(/^fumen_page_\d{4}_\d{2}_\d{2}_\d{6}\.png$/),
        );

        const gif = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'gif' })(initial));
        expect(imagePreviewActions.downloadPreviewImage()(gif)).toBeUndefined();
        expect(mockDownloadBlob).toHaveBeenCalledWith(
            expect.any(Blob),
            expect.stringMatching(/^fumen_gif_\d{4}_\d{2}_\d{2}_\d{6}\.gif$/),
        );
    });

    test('copies PNG to clipboard and ignores copy on GIF', async () => {
        const initial = createState();
        const png = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'png' })(initial));

        imagePreviewActions.copyPreviewImageToClipboard()(png);
        await flushPromises();
        expect(mockCopyImageBlobToClipboard).toHaveBeenCalledTimes(1);
        expect(mockShowToast).toHaveBeenCalledWith(resourcesEn.Toast.CopiedImageToClipboard, 1500);

        mockCopyImageBlobToClipboard.mockResolvedValueOnce(false);
        imagePreviewActions.copyPreviewImageToClipboard()(png);
        await flushPromises();
        expect(mockShowToast).toHaveBeenCalledWith(resourcesEn.Toast.FailedToCopyImage, 3000);

        mockCopyImageBlobToClipboard.mockClear();
        const gif = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'gif' })(initial));
        imagePreviewActions.copyPreviewImageToClipboard()(gif);
        await flushPromises();
        expect(mockCopyImageBlobToClipboard).not.toHaveBeenCalled();
    });

    test('returns to export modal and revokes object URL', () => {
        const initial = createState();
        const gif = mergeState(initial, imagePreviewActions.openImageExportPreview({ format: 'gif' })(initial));

        const returned = mergeState(gif, imagePreviewActions.returnToExportFromImagePreview()(gif));
        expect(returned.modal.imagePreview).toBe(false);
        expect(returned.modal.listViewMenu).toBe(true);
        expect(returned.listView.menuTab).toBe('export');
        expect(mockRevokeObjectURL).toHaveBeenCalledWith('blob:mock-1');
    });
});
