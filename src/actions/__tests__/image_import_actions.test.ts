/**
 * @jest-environment jsdom
 */
import { Piece } from '../../lib/enums';
import {
    makeSyntheticNegativeImage,
    renderSyntheticBoard,
} from '../../lib/clipboard_parser/__tests__/fixtures/synthetic_board';
import {
    beginImageImportRequest,
    getImageImportImageData,
    getImageImportSourceCanvas,
    revokeImageImportResources,
    setImageImportResources,
} from '../../lib/image_import_resources';

jest.mock('../../env', () => ({
    PageEnv: {
        Version: 'test',
        Debug: false,
    },
}));

jest.mock('../../states', () => ({
    resources: {
        modals: {},
    },
}));

const encodeMock = jest.fn();
jest.mock('../../lib/fumen/fumen', () => ({
    encode: (...args: any[]) => encodeMock(...args),
}));

const openImageImportSessionMock = jest.fn();
const loadPagesMock = jest.fn();
const addPagesFromClipboardMock = jest.fn();
const closeListViewMenuModalMock = jest.fn(() => () => undefined);
const openListViewMenuModalMock = jest.fn((_data?: any) => () => undefined);

jest.mock('../../actions', () => ({
    actions: {
        closeListViewMenuModal: () => closeListViewMenuModalMock(),
        openListViewMenuModal: (data: any) => openListViewMenuModalMock(data),
    },
    main: {
        openImageImportSession: (data: any) => openImageImportSessionMock(data),
        loadPages: (data: any) => loadPagesMock(data),
        addPagesFromClipboard: (data: any) => addPagesFromClipboardMock(data),
    },
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { imageImportActions } = require('../image_import');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { applyCropDrag, hitTestCropHandle } = require('../../components/modals/image_import');

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

const createState = (overrides: any = {}) => ({
    modal: {
        listViewMenu: overrides.listViewMenu ?? false,
        imageImport: overrides.imageImportOpen ?? false,
    },
    temporary: {
        listViewImportText: '',
        imageImport: overrides.imageImport ?? null,
    },
    pageStrip: { open: false },
}) as any;

const SAMPLE_5_ROWS = [
    '..........',
    'OO.......I',
    'OOZ.....LI',
    '.ZZ...JLLI',
    'GGGG.GGGGG',
];

beforeEach(() => {
    encodeMock.mockReset();
    encodeMock.mockResolvedValue('ENC');
    openImageImportSessionMock.mockReset();
    loadPagesMock.mockReset();
    addPagesFromClipboardMock.mockReset();
    closeListViewMenuModalMock.mockClear();
    openListViewMenuModalMock.mockClear();
    revokeImageImportResources();
    (global as any).M = { toast: jest.fn() };
});

afterEach(() => {
    revokeImageImportResources();
});

describe('imageImportActions', () => {
    test('openImageImportSession auto-detects valid board and populates preview state', () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
            marginLeft: 10,
            marginRight: 10,
            marginTop: 8,
            marginBottom: 8,
            marginColor: { r: 20, g: 20, b: 20 },
        });
        const state = createState({ listViewMenu: true });
        const next = imageImportActions.openImageImportSession({
            imageUrl: 'blob:test-1',
            imageData: img,
        })(state) as any;

        expect(next.modal.imageImport).toBe(true);
        expect(next.modal.listViewMenu).toBe(false);
        expect(next.temporary.imageImport.autoDetected).toBe(true);
        expect(next.temporary.imageImport.grid.rows).toBe(5);
        expect(next.temporary.imageImport.nonEmptyCount).toBeGreaterThan(10);
        expect(next.temporary.imageImport.field.get(0, 0)).toBe(Piece.Gray);
        expect(next.temporary.imageImport.field.get(0, 3)).toBe(Piece.O);
        expect(getImageImportImageData()).toBe(img);
    });

    test('openImageImportSession falls back to default manual grid for low-confidence non-board image', () => {
        const neg = makeSyntheticNegativeImage('solid');
        const state = createState();
        const next = imageImportActions.openImageImportSession({
            imageUrl: 'blob:neg',
            imageData: neg,
        })(state) as any;

        expect(next.modal.imageImport).toBe(true);
        expect(next.temporary.imageImport.autoDetected).toBe(false);
        expect(next.temporary.imageImport.autoGrid).toBeNull();
        expect(next.temporary.imageImport.grid.rows).toBeGreaterThanOrEqual(1);
    });

    test('setImageImportRows anchors bottom floor and reclassifies field', () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
        });
        const opened = imageImportActions.openImageImportSession({
            imageUrl: 'blob:rows',
            imageData: img,
        })(createState()) as any;
        const session = opened.temporary.imageImport;
        const beforeBottom = session.grid.y0 + session.grid.rows * session.grid.cellHeight;

        const reduced = imageImportActions.setImageImportRows({ rows: 4 })(opened) as any;
        const nextGrid = reduced.temporary.imageImport.grid;
        const afterBottom = nextGrid.y0 + nextGrid.rows * nextGrid.cellHeight;

        expect(nextGrid.rows).toBe(4);
        expect(Math.abs(afterBottom - beforeBottom)).toBeLessThanOrEqual(1.0);
        expect(reduced.temporary.imageImport.revision).toBe(session.revision + 1);
    });

    test('nudge, snap square, and reset to auto update grid and revision', () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
            marginLeft: 20,
            marginRight: 20,
            marginTop: 20,
            marginBottom: 20,
            marginColor: { r: 15, g: 15, b: 15 },
        });
        const opened = imageImportActions.openImageImportSession({
            imageUrl: 'blob:nudge',
            imageData: img,
        })(createState()) as any;
        const autoX0 = opened.temporary.imageImport.grid.x0;

        const nudged = imageImportActions.nudgeImageImportGrid({ dx: 4, dy: -2, dh: 20 })(opened) as any;
        expect(nudged.temporary.imageImport.grid.x0).toBeCloseTo(autoX0 + 4, 1);
        expect(nudged.temporary.imageImport.grid.cellHeight).toBeGreaterThan(
            opened.temporary.imageImport.grid.cellHeight,
        );

        const squared = imageImportActions.snapImageImportGridSquare()({
            ...opened,
            temporary: { ...opened.temporary, imageImport: nudged.temporary.imageImport },
        }) as any;
        expect(squared.temporary.imageImport.grid.cellHeight).toBeCloseTo(
            squared.temporary.imageImport.grid.cellWidth,
            1,
        );

        const reset = imageImportActions.resetImageImportGridToAuto()({
            ...opened,
            temporary: { ...opened.temporary, imageImport: squared.temporary.imageImport },
        }) as any;
        expect(reset.temporary.imageImport.grid.x0).toBeCloseTo(autoX0, 1);
    });

    test('confirmImageImport appends or replaces page and cleans up modal resources', async () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
        });

        const openedAdd = imageImportActions.openImageImportSession({
            imageUrl: 'blob:add',
            imageData: img,
        })(createState()) as any;
        const closedAdd = imageImportActions.confirmImageImport({ mode: 'add' })(openedAdd) as any;

        expect(addPagesFromClipboardMock).toHaveBeenCalledTimes(1);
        expect(closedAdd.modal.imageImport).toBe(false);
        expect(closedAdd.temporary.imageImport).toBeNull();
        expect(getImageImportImageData()).toBeNull();

        const openedReplace = imageImportActions.openImageImportSession({
            imageUrl: 'blob:replace',
            imageData: img,
        })(createState()) as any;
        const closedReplace = imageImportActions.confirmImageImport({ mode: 'import' })(openedReplace) as any;
        await flushPromises();

        expect(loadPagesMock).toHaveBeenCalledTimes(1);
        expect(loadPagesMock.mock.calls[0][0].loadedFumen).toBe('v115@ENC');
        expect(closedReplace.modal.imageImport).toBe(false);
    });

    test('openImageImportFromClipboard notifies when clipboard has no image or permission denied', async () => {
        const originalClipboard = navigator.clipboard;
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
                read: jest.fn().mockResolvedValue([
                    { types: ['text/plain'], getType: async () => ({ text: async () => 'hello' }) },
                ]),
            },
        });
        try {
            imageImportActions.openImageImportFromClipboard()(createState());
            await flushPromises();
            expect((global as any).M.toast).toHaveBeenCalledTimes(1);
            expect(openImageImportSessionMock).not.toHaveBeenCalled();

            (global as any).M.toast.mockClear();
            const deniedErr = Object.assign(new Error('Denied'), { name: 'NotAllowedError' });
            (navigator.clipboard as any).read = jest.fn().mockRejectedValue(deniedErr);
            imageImportActions.openImageImportFromClipboard()(createState());
            await flushPromises();
            expect((global as any).M.toast).toHaveBeenCalledTimes(1);
        } finally {
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: originalClipboard,
            });
        }
    });

    test('openImageImportFromBlob decodes a selected File and opens or replaces the session', async () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
        });
        const originalCreateImageBitmap = (global as any).createImageBitmap;
        const originalCreateObjectURL = (URL as any).createObjectURL;
        const originalGetContext = HTMLCanvasElement.prototype.getContext;

        (global as any).createImageBitmap = jest.fn().mockResolvedValue({
            width: img.width,
            height: img.height,
            close: jest.fn(),
        });
        (URL as any).createObjectURL = jest.fn().mockReturnValue('blob:selected-file');
        HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue({
            drawImage: jest.fn(),
            getImageData: jest.fn().mockReturnValue(img),
        }) as any;

        try {
            const file = new File(['png-bytes'], 'board.png', { type: 'image/png' });
            imageImportActions.openImageImportFromBlob({ blob: file })(createState({ listViewMenu: true }));
            await flushPromises();

            expect(openImageImportSessionMock).toHaveBeenCalledTimes(1);
            expect(openImageImportSessionMock).toHaveBeenCalledWith({
                imageUrl: 'blob:selected-file',
                imageData: img,
                requestToken: expect.any(Number),
            });
        } finally {
            if (originalCreateImageBitmap === undefined) {
                delete (global as any).createImageBitmap;
            } else {
                (global as any).createImageBitmap = originalCreateImageBitmap;
            }
            (URL as any).createObjectURL = originalCreateObjectURL;
            HTMLCanvasElement.prototype.getContext = originalGetContext;
        }
    });

    test('openImageImportFromBlob shows an error toast when file decoding fails', async () => {
        const originalCreateImageBitmap = (global as any).createImageBitmap;
        (global as any).createImageBitmap = jest.fn().mockRejectedValue(new Error('invalid image'));
        try {
            const badFile = new File(['not-an-image'], 'bad.png', { type: 'image/png' });
            imageImportActions.openImageImportFromBlob({ blob: badFile })(createState());
            await flushPromises();

            expect(openImageImportSessionMock).not.toHaveBeenCalled();
            expect((global as any).M.toast).toHaveBeenCalledTimes(1);
        } finally {
            if (originalCreateImageBitmap === undefined) {
                delete (global as any).createImageBitmap;
            } else {
                (global as any).createImageBitmap = originalCreateImageBitmap;
            }
        }
    });

    test('ignores stale async decode when modal closes or a newer decode starts mid-flight', async () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
        });
        const originalCreateImageBitmap = (global as any).createImageBitmap;
        const originalCreateObjectURL = (URL as any).createObjectURL;
        const originalRevokeObjectURL = (URL as any).revokeObjectURL;
        const originalGetContext = HTMLCanvasElement.prototype.getContext;

        let resolveFirst!: (val: any) => void;
        const firstPromise = new Promise((resolve) => { resolveFirst = resolve; });
        (global as any).createImageBitmap = jest.fn().mockReturnValueOnce(firstPromise);
        (URL as any).createObjectURL = jest.fn().mockReturnValue('blob:stale');
        const revokeSpy = jest.fn();
        (URL as any).revokeObjectURL = revokeSpy;
        HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue({
            drawImage: jest.fn(),
            getImageData: jest.fn().mockReturnValue(img),
        }) as any;

        try {
            const file = new File(['png-bytes'], 'board.png', { type: 'image/png' });
            imageImportActions.openImageImportFromBlob({ blob: file })(createState());

            // Simulate user closing/confirming before decode resolves
            imageImportActions.closeImageImportModal()(createState({ imageImportOpen: false }));
            resolveFirst({ width: img.width, height: img.height, close: jest.fn() });
            await flushPromises();

            expect(openImageImportSessionMock).not.toHaveBeenCalled();

            // Simulate openImageImportSession arriving while another modal is open
            const token = beginImageImportRequest();
            const rejected = imageImportActions.openImageImportSession({
                imageUrl: 'blob:conflict',
                imageData: img,
                requestToken: token,
            })({
                ...createState(),
                modal: { listViewMenu: false, imageImport: false, userSettings: true },
            }) as any;

            expect(rejected).toBeUndefined();
            expect(revokeSpy).toHaveBeenCalledWith('blob:conflict');
            expect(getImageImportImageData()).toBeNull();
        } finally {
            if (originalCreateImageBitmap === undefined) {
                delete (global as any).createImageBitmap;
            } else {
                (global as any).createImageBitmap = originalCreateImageBitmap;
            }
            (URL as any).createObjectURL = originalCreateObjectURL;
            (URL as any).revokeObjectURL = originalRevokeObjectURL;
            HTMLCanvasElement.prototype.getContext = originalGetContext;
        }
    });

    test('revokeImageImportResources releases cached source canvas and zeroes its dimensions', () => {
        const img = renderSyntheticBoard(SAMPLE_5_ROWS, {
            cellWidth: 20,
            gridLineColor: { r: 30, g: 30, b: 30 },
        });
        const originalGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = jest.fn().mockReturnValue({
            createImageData: (w: number, h: number) => ({
                width: w,
                height: h,
                data: new Uint8ClampedArray(w * h * 4),
            }),
            putImageData: jest.fn(),
        }) as any;

        try {
            setImageImportResources(img, 'blob:canvas-test');
            const canvas = getImageImportSourceCanvas();
            expect(canvas).not.toBeNull();
            expect(canvas!.width).toBe(img.width);
            expect(canvas!.height).toBe(img.height);

            revokeImageImportResources();
            expect(canvas!.width).toBe(0);
            expect(canvas!.height).toBe(0);
            expect(getImageImportImageData()).toBeNull();
            expect(getImageImportSourceCanvas()).toBeNull();
        } finally {
            HTMLCanvasElement.prototype.getContext = originalGetContext;
        }
    });
});

describe('image_import crop geometry helpers', () => {
    test('hitTestCropHandle distinguishes corners, edges, interior move, and outside draw', () => {
        expect(hitTestCropHandle(20, 40, 20, 40, 220, 240)).toBe('nw');
        expect(hitTestCropHandle(220, 240, 20, 40, 220, 240)).toBe('se');
        expect(hitTestCropHandle(120, 40, 20, 40, 220, 240)).toBe('n');
        expect(hitTestCropHandle(20, 140, 20, 40, 220, 240)).toBe('w');
        expect(hitTestCropHandle(120, 140, 20, 40, 220, 240)).toBe('move');
        expect(hitTestCropHandle(260, 280, 20, 40, 220, 240)).toBe('draw');
    });

    test('applyCropDrag translates on move and resizes on edge/corner handles', () => {
        const start = { x0: 40, y0: 40, cellWidth: 20, cellHeight: 20, rows: 10, confidence: 0.9 };
        const moved = applyCropDrag('move', start, 100, 100, 115, 110, 400, 400);
        expect(moved.x0).toBeCloseTo(55, 2);
        expect(moved.y0).toBeCloseTo(50, 2);
        expect(moved.cellWidth).toBeCloseTo(20, 2);

        const resized = applyCropDrag('e', start, 240, 140, 290, 140, 400, 400);
        expect(resized.x0).toBeCloseTo(40, 2);
        expect(resized.cellWidth).toBeCloseTo(25, 2);

        const drawn = applyCropDrag('draw', start, 50, 60, 250, 260, 400, 400);
        expect(drawn.x0).toBeCloseTo(50, 2);
        expect(drawn.y0).toBeCloseTo(60, 2);
        expect(drawn.cellWidth).toBeCloseTo(20, 2);
        expect(drawn.rows).toBe(10);
    });
});
