/**
 * @jest-environment jsdom
 */
import { Piece, Rotation } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../locales/en/translation';

const mockHistoryCalls: any[] = [];
jest.mock('../../actions', () => ({
    actions: {
        registerHistoryTask: (data: any) => (state: any) => {
            mockHistoryCalls.push({ data, comments: state.fumen.pages.map((page: any) => page.comment) });
            return undefined;
        },
        reopenCurrentPage: () => () => undefined,
        fixInferencePiece: () => () => undefined,
        clearInferencePiece: () => () => undefined,
        clearRectSelection: () => () => undefined,
        commitCommentText: () => () => undefined,
        cancelSpawnMinoPick: () => () => undefined,
        closeListViewMenuModal: () => () => undefined,
    },
    main: {
        loadPages: jest.fn(),
        addPagesFromClipboard: jest.fn(),
    },
}));

jest.mock('../../memento', () => ({
    localStorageWrapper: {
        saveViewSettings: jest.fn(),
    },
}));

jest.mock('../../states', () => ({
    resources: {
        konva: {
            stage: {
                isReady: false,
            },
        },
        modals: {},
    },
}));

jest.mock('../../env', () => ({
    PageEnv: {
        Version: 'test',
        Debug: false,
    },
}));

// Leaving a page loads ./pages, which pulls in the Cold Clear worker wrapper
jest.mock('../../lib/cold_clear/ColdClearWrapper', () => ({
    ColdClearWrapper: jest.fn().mockImplementation(() => ({})),
}));

const decodeMock = jest.fn();
const encodeMock = jest.fn();
jest.mock('../../lib/fumen/fumen', () => ({
    encode: (...args: any[]) => encodeMock(...args),
    decode: (...args: any[]) => decodeMock(...args),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { listViewActions } = require('../list_view');

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

const defaultFlags = {
    lock: false,
    mirror: false,
    colorize: true,
    rise: false,
    quiz: false,
};

const segmentPages = (): Page[] => [
    {
        index: 0,
        field: { obj: new Field({}) },
        comment: { text: '' },
        flags: { ...defaultFlags },
    },
    {
        index: 1,
        field: { ref: 0 },
        comment: { text: 'intermediate' },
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
        comment: { text: 'active' },
        flags: { ...defaultFlags },
    },
];

const treeState = (enabled: boolean) => ({
    enabled,
    rootId: enabled ? 'vr' : null,
    activeNodeId: enabled ? 'n2' : null,
    nodes: enabled ? [
        { id: 'vr', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
        { id: 'n0', parentId: 'vr', pageIndex: 0, childrenIds: ['n1', 'n2'] },
        { id: 'n1', parentId: 'n0', pageIndex: 1, childrenIds: [] },
        { id: 'n2', parentId: 'n0', pageIndex: 2, childrenIds: [] },
    ] : [],
    viewMode: 0,
});

const createState = (overrides: any = {}) => ({
    fumen: {
        pages: overrides.pages || segmentPages(),
        currentIndex: 2,
        guideLineColor: true,
    },
    listView: {
        exportScope: overrides.exportScope || 'all',
        importMode: overrides.importMode || 'import',
        menuTab: overrides.menuTab || 'export',
        exportImageOptionsOpen: overrides.exportImageOptionsOpen ?? false,
        exportOtherSitesOpen: overrides.exportOtherSitesOpen ?? false,
        imagePreviewOptionsOpen: overrides.imagePreviewOptionsOpen ?? false,
        trimTopBlank: false,
        shortenUrls: overrides.shortenUrls ?? false,
        exportShowPageNumbers: overrides.exportShowPageNumbers ?? true,
        exportShowComments: overrides.exportShowComments ?? true,
        scale: 1.0,
        dragState: { draggingIndex: null, dropTargetIndex: null },
    },
    modal: {
        listViewMenu: overrides.listViewMenuOpen ?? false,
    },
    temporary: {
        listViewImportText: overrides.listViewImportText ?? '',
    },
    tree: treeState(overrides.treeEnabled ?? false),
    editorPanel: {
        enabled: false,
        tab: 'list',
    },
    editorUi: {
        pieceLayout: 'select',
    },
    mode: { gifFrameDelayMs: 100 },
    coldClear: {
        topBranchCount: 3,
        holdAllowed: true,
        speculate: false,
        nextLimit: null,
        weightsPreset: 0,
        thinkMs: 0,
    },
}) as any;

beforeEach(() => {
    decodeMock.mockReset();
    encodeMock.mockReset();
    encodeMock.mockResolvedValue('ENC');
    require('../../actions').main.loadPages.mockClear();
    require('../../actions').main.addPagesFromClipboard.mockClear();
    require('../../memento').localStorageWrapper.saveViewSettings.mockClear();
    (global as any).M = { toast: jest.fn() };
});

describe('setExportScope', () => {
    test('updates listView.exportScope', () => {
        const state = createState({ exportScope: 'all' });
        const next = listViewActions.setExportScope({ scope: 'left' })(state) as any;
        expect(next.listView.exportScope).toBe('left');
    });
});

describe('setImportMode', () => {
    test('updates listView.importMode and returns undefined when unchanged', () => {
        const state = createState({ importMode: 'import' });
        const next = listViewActions.setImportMode({ mode: 'add' })(state) as any;
        expect(next.listView.importMode).toBe('add');
        expect(listViewActions.setImportMode({ mode: 'import' })(state)).toBeUndefined();
    });
});

describe('activatePageInListView', () => {
    test('selects and highlights a page before navigating when tree mode is off', () => {
        const state = createState({ treeEnabled: false });

        const next = listViewActions.activatePageInListView({ pageIndex: 1 })(state) as any;

        expect(next.fumen.currentIndex).toBe(1);
        expect(next.tree).toBeUndefined();
    });

    test('selects the matching tree node before navigating when tree mode is on', () => {
        const state = createState({ treeEnabled: true });

        const next = listViewActions.activatePageInListView({ pageIndex: 1 })(state) as any;

        expect(next.fumen.currentIndex).toBe(1);
        expect(next.tree.activeNodeId).toBe('n1');
    });
});

describe('updatePageComment', () => {
    test('keeps the pages array reference so the thumbnail cache survives', () => {
        const state = createState();
        const next = listViewActions.updatePageComment({ pageIndex: 1, comment: 'edited' })(state) as any;

        expect(next.fumen.pages).toBe(state.fumen.pages);
        expect(next.fumen.pages[1].comment.text).toBe('edited');
    });

    test('registers a mergeable undo step from the edited pages without dropping thumbnails', () => {
        mockHistoryCalls.length = 0;
        const pages = segmentPages();
        pages[2].comment = { ref: 1 };
        const state = createState({ pages });

        listViewActions.updatePageComment({ pageIndex: 2, comment: 'typed' })(state);

        expect(mockHistoryCalls).toHaveLength(1);
        const { data, comments } = mockHistoryCalls[0];
        expect(comments[2]).toEqual({ text: 'typed' });
        expect(data.mergeKey).toBe('page-comment-2');
        expect(data.task.key).toBe(data.mergeKey);
        expect(data.keepThumbnails).toBe(true);

        const reverted = data.task.revert(state.fumen.pages);
        expect(reverted.pages[2].comment).toEqual({ ref: 1 });
        expect(reverted.index).toBe(2);
    });
});

describe('replaceAllComments', () => {
    test('replaces owned comments once and registers one undo step from the replaced pages', () => {
        mockHistoryCalls.length = 0;
        const pages = segmentPages();
        pages[1].comment = { text: 'a1' };
        pages[2].comment = { ref: 1 };
        const state = createState({ pages });

        const next = listViewActions.replaceAllComments({ searchText: 'a', replaceText: 'aa' })(state) as any;

        expect(next.fumen.pages.map((page: Page) => page.comment)).toEqual([
            { text: '' }, { text: 'aa1' }, { ref: 1 },
        ]);
        expect(mockHistoryCalls).toHaveLength(1);
        expect(mockHistoryCalls[0].comments[1]).toEqual({ text: 'aa1' });

        const reverted = mockHistoryCalls[0].data.task.revert(next.fumen.pages);
        expect(reverted.pages[1].comment).toEqual({ text: 'a1' });
    });

    test('changes nothing when no comment matches', () => {
        mockHistoryCalls.length = 0;
        const next = listViewActions.replaceAllComments({ searchText: 'zzz', replaceText: 'y' })(createState());

        expect(next).toBeUndefined();
        expect(mockHistoryCalls).toHaveLength(0);
    });
});

describe('reorderPage', () => {
    test('does not reorder pages while tree mode is enabled', () => {
        const state = createState({ treeEnabled: true });
        const next = listViewActions.reorderPage({ fromIndex: 0, toSlotIndex: 2 })(state) as any;

        expect(next.fumen).toBeUndefined();
        expect(next.listView.dragState).toEqual({ draggingIndex: null, dropTargetIndex: null });
    });
});

describe('setListViewShortenUrls', () => {
    test('updates the saved short URL setting', () => {
        const state = createState({ shortenUrls: false });
        const next = listViewActions.setListViewShortenUrls({ enabled: true })(state) as any;

        expect(next.listView.shortenUrls).toBe(true);
    });
});

describe('image export visibility settings', () => {
    test('updates and persists page-number visibility', () => {
        const state = createState({ exportShowPageNumbers: true });
        const next = listViewActions.setExportShowPageNumbers({ enabled: false })(state) as any;

        expect(next.listView.exportShowPageNumbers).toBe(false);
        const { localStorageWrapper } = require('../../memento');
        expect(localStorageWrapper.saveViewSettings).toHaveBeenCalledWith(
            expect.objectContaining({ exportShowPageNumbers: false, exportShowComments: true }),
        );
    });

    test('updates and persists comment visibility', () => {
        const state = createState({ exportShowComments: true });
        const next = listViewActions.setExportShowComments({ enabled: false })(state) as any;

        expect(next.listView.exportShowComments).toBe(false);
        const { localStorageWrapper } = require('../../memento');
        expect(localStorageWrapper.saveViewSettings).toHaveBeenCalledWith(
            expect.objectContaining({ exportShowPageNumbers: true, exportShowComments: false }),
        );
    });

    test('restores visibility without overwriting other saved settings', () => {
        const state = createState({ exportShowPageNumbers: true, exportShowComments: true });
        const { localStorageWrapper } = require('../../memento');

        const pageNumbers = listViewActions.setExportShowPageNumbers({
            enabled: false,
            persist: false,
        })(state) as any;
        const comments = listViewActions.setExportShowComments({
            enabled: false,
            persist: false,
        })(state) as any;

        expect(pageNumbers.listView.exportShowPageNumbers).toBe(false);
        expect(comments.listView.exportShowComments).toBe(false);
        expect(localStorageWrapper.saveViewSettings).not.toHaveBeenCalled();
    });
});

describe('export collapsible states', () => {
    test('saves the image options open state', () => {
        const state = createState();
        const next = listViewActions.setExportImageOptionsOpen({ open: true })(state) as any;

        expect(next.listView.exportImageOptionsOpen).toBe(true);
        const { localStorageWrapper } = require('../../memento');
        expect(localStorageWrapper.saveViewSettings).toHaveBeenCalledWith(
            expect.objectContaining({ exportImageOptionsOpen: true, exportOtherSitesOpen: false }),
        );
    });

    test('saves the other sites open state', () => {
        const state = createState();
        const next = listViewActions.setExportOtherSitesOpen({ open: true })(state) as any;

        expect(next.listView.exportOtherSitesOpen).toBe(true);
        const { localStorageWrapper } = require('../../memento');
        expect(localStorageWrapper.saveViewSettings).toHaveBeenCalledWith(
            expect.objectContaining({ exportOtherSitesOpen: true }),
        );
    });

    test('saves the image preview options open state', () => {
        const state = createState();
        const next = listViewActions.setImagePreviewOptionsOpen({ open: true })(state) as any;

        expect(next.listView.imagePreviewOptionsOpen).toBe(true);
        const { localStorageWrapper } = require('../../memento');
        expect(localStorageWrapper.saveViewSettings).toHaveBeenCalledWith(
            expect.objectContaining({ imagePreviewOptionsOpen: true }),
        );
    });

    test('does nothing when the state is unchanged', () => {
        const state = createState();
        expect(listViewActions.setExportImageOptionsOpen({ open: false })(state)).toBeUndefined();
        expect(listViewActions.setExportOtherSitesOpen({ open: false })(state)).toBeUndefined();
        expect(listViewActions.setImagePreviewOptionsOpen({ open: false })(state)).toBeUndefined();
    });
});

describe('openListViewInExternalSite', () => {
    test('opens fumen.zui.jp with D115@ payload for the whole fumen (scope all)', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, exportScope: 'all' });

        listViewActions.openListViewInExternalSite()(state);
        await flushPromises();

        expect(openSpy).toHaveBeenCalledWith('https://fumen.zui.jp/?D115@ENC', '_blank');
        openSpy.mockRestore();
    });

    test('encodes the active-node segment when tree is enabled and scope is left', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: true, exportScope: 'left' });

        listViewActions.openListViewInExternalSite()(state);
        await flushPromises();

        // Root..active segment of the 3-page tree (active n2) has 2 pages.
        expect(encodeMock).toHaveBeenCalledTimes(1);
        expect(encodeMock.mock.calls[0][0]).toHaveLength(2);
        expect(openSpy).toHaveBeenCalledWith('https://fumen.zui.jp/?D115@ENC', '_blank');
        openSpy.mockRestore();
    });

    test('opens TinyURL creation when short URLs are enabled', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, shortenUrls: true });

        listViewActions.openListViewInExternalSite()(state);
        await flushPromises();

        expect(openSpy).toHaveBeenCalledWith(
            'https://tinyurl.com/create.php?url=https%3A%2F%2Ffumen.zui.jp%2F%3FD115%40ENC',
            '_blank',
        );
        openSpy.mockRestore();
    });
});

describe('openListViewInFumenZui', () => {
    test('opens fumen.zui.jp with a v115 payload', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, exportScope: 'all' });

        listViewActions.openListViewInFumenZui()(state);
        await flushPromises();

        expect(openSpy).toHaveBeenCalledWith('https://fumen.zui.jp/?v115@ENC', '_blank');
        openSpy.mockRestore();
    });
});

describe('openListViewInFumenForMobile', () => {
    test('opens Fumen for mobile with a v115 payload', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, exportScope: 'all' });

        listViewActions.openListViewInFumenForMobile()(state);
        await flushPromises();

        expect(openSpy).toHaveBeenCalledWith(
            'https://knewjade.github.io/fumen-for-mobile/#?d=v115@ENC',
            '_blank',
        );
        openSpy.mockRestore();
    });
});

describe('copyListViewUrlToClipboard', () => {
    test('copies the shared URL for the current export scope', async () => {
        const selectAllChildren = jest.fn();
        const selectionSpy = jest.spyOn(document, 'getSelection').mockReturnValue({ selectAllChildren } as any);
        document.execCommand = jest.fn(() => true);
        const state = createState({ treeEnabled: false, exportScope: 'all' });

        listViewActions.copyListViewUrlToClipboard()(state);
        await flushPromises();

        expect(document.execCommand).toHaveBeenCalledWith('copy');
        expect(selectAllChildren.mock.calls[0][0].textContent).toContain('d=v115%40ENC');
        selectionSpy.mockRestore();
    });

    test('still copies instead of opening TinyURL when short URLs are enabled', async () => {
        const selectAllChildren = jest.fn();
        const selectionSpy = jest.spyOn(document, 'getSelection').mockReturnValue({ selectAllChildren } as any);
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        document.execCommand = jest.fn(() => true);
        const state = createState({ treeEnabled: false, exportScope: 'all', shortenUrls: true });

        listViewActions.copyListViewUrlToClipboard()(state);
        await flushPromises();

        expect(document.execCommand).toHaveBeenCalledWith('copy');
        expect(openSpy).not.toHaveBeenCalled();
        openSpy.mockRestore();
        selectionSpy.mockRestore();
    });
});

describe('copyLeftSegmentToClipboard', () => {
    test('copies the active-node segment as v115@ without tree embedding', async () => {
        document.execCommand = jest.fn(() => true);
        const state = createState({ treeEnabled: true, exportScope: 'left' });

        listViewActions.copyLeftSegmentToClipboard()(state);
        await flushPromises();

        expect(encodeMock).toHaveBeenCalledTimes(1);
        expect(encodeMock.mock.calls[0][0]).toHaveLength(2);
        expect(document.execCommand).toHaveBeenCalledWith('copy');
    });
});

describe('exportListViewAsUrl', () => {
    test('encodes a share URL with only the d param when tree mode is disabled', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, shortenUrls: false });

        listViewActions.exportListViewAsUrl()(state);
        await flushPromises();
        await flushPromises();

        expect(openSpy).toHaveBeenCalledTimes(1);
        const url = (openSpy.mock.calls[0][0] as string);
        expect(url).toMatch(/#\?d=v115%40ENC$/);
        openSpy.mockRestore();
    });

    test('shares tree mode through #TREE embedding instead of URL params', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: true, shortenUrls: false });

        listViewActions.exportListViewAsUrl()(state);
        await flushPromises();
        await flushPromises();

        expect(openSpy).toHaveBeenCalledTimes(1);
        const url = (openSpy.mock.calls[0][0] as string);
        expect(url).toMatch(/#\?d=v115%40ENC$/);
        expect(url).not.toContain('tree=');
        expect(url).not.toContain('screen=');

        const encodedPages = encodeMock.mock.calls[0][0] as Page[];
        expect(encodedPages[0].comment.text).toContain('#TREE=');
        openSpy.mockRestore();
    });

    test('opens a TinyURL creation link when shortenUrls is enabled', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        const state = createState({ treeEnabled: false, shortenUrls: true });

        listViewActions.exportListViewAsUrl()(state);
        await flushPromises();
        await flushPromises();

        expect(openSpy).toHaveBeenCalledTimes(1);
        const url = (openSpy.mock.calls[0][0] as string);
        expect(url.startsWith('https://tinyurl.com/create.php?url=')).toBe(true);
        openSpy.mockRestore();
    });
});

describe('copyListViewUrlToClipboard toast', () => {
    beforeAll(async () => {
        await i18next.init({ lng: 'en', resources: { en: { translation: resourcesEn } } });
    });

    test('shows the "Copied share URL" toast when tree mode is disabled', async () => {
        const selectAllChildren = jest.fn();
        const selectionSpy = jest.spyOn(document, 'getSelection').mockReturnValue({ selectAllChildren } as any);
        document.execCommand = jest.fn(() => true);
        const state = createState({ treeEnabled: false, exportScope: 'all' });

        listViewActions.copyListViewUrlToClipboard()(state);
        await flushPromises();
        await flushPromises();

        expect(document.execCommand).toHaveBeenCalledWith('copy');
        expect((global as any).M.toast).toHaveBeenCalledWith(
            expect.objectContaining({ html: 'Copied share URL' }),
        );
        selectionSpy.mockRestore();
    });
});

describe('copyTetgramRawToClipboard', () => {
    test('copies parseable RawData and exposes it for UI verification', async () => {
        const selectAllChildren = jest.fn();
        const selectionSpy = jest.spyOn(document, 'getSelection').mockReturnValue({ selectAllChildren } as any);
        document.execCommand = jest.fn(() => true);

        listViewActions.copyTetgramRawToClipboard()(createState({ treeEnabled: false }));
        await flushPromises();

        expect(document.execCommand).toHaveBeenCalledWith('copy');
        expect(document.body.getAttribute('datatest')).toBe('copied-tetgram-raw');
        expect(JSON.parse(document.body.getAttribute('data')!)).toMatchObject({
            pages: expect.any(Array),
            comments: expect.any(Array),
            actions: expect.any(Array),
            listLayout: { perPage: {}, cols: 5 },
        });
        selectionSpy.mockRestore();
    });
});

describe('openListViewInTetgram', () => {
    test('opens a URLSearchParams-encoded v115 URL', async () => {
        const openSpy = jest.spyOn(window, 'open').mockImplementation(() => null);
        encodeMock.mockResolvedValue('A+/@');

        listViewActions.openListViewInTetgram()(createState({ treeEnabled: false }));
        await flushPromises();

        expect(openSpy).toHaveBeenCalledWith(
            'https://tetristemplate.info/tetgram/?d=v115%40A%2B%2F%40',
            '_blank',
        );
        openSpy.mockRestore();
    });
});

const withMockClipboard = async (clipboard: any, run: () => Promise<void>) => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: clipboard,
    });
    try {
        await run();
    } finally {
        if (originalClipboard) {
            Object.defineProperty(navigator, 'clipboard', originalClipboard);
        } else {
            delete (navigator as any).clipboard;
        }
    }
};

describe('importPagesFromClipboard with tetgram RawData', () => {
    test('routes RawData through the existing replace flow', async () => {
        const actionsModule = require('../../actions');
        const rawData = JSON.stringify({
            pages: [[[8]]],
            comments: ['imported'],
            actions: [null],
            listLayout: { perPage: {}, cols: 5 },
        });
        await withMockClipboard({ readText: jest.fn().mockResolvedValue(rawData) }, async () => {
            listViewActions.importPagesFromClipboard({ mode: 'import' })(createState());
            await flushPromises();
            await flushPromises();

            expect(actionsModule.main.loadPages).toHaveBeenCalledWith(expect.objectContaining({
                loadedFumen: 'v115@ENC',
                pages: expect.any(Array),
            }));
        });
    });

    test('keeps field text support when using the shared add flow', async () => {
        const actionsModule = require('../../actions');
        const fieldText = Array(20).fill('..........').join('\n');
        await withMockClipboard({ readText: jest.fn().mockResolvedValue(fieldText) }, async () => {
            listViewActions.importPagesFromClipboard({ mode: 'add' })(createState());
            await flushPromises();
            await flushPromises();

            expect(actionsModule.main.addPagesFromClipboard).toHaveBeenCalledWith(expect.objectContaining({
                pages: [expect.objectContaining({ field: { obj: expect.any(Field) } })],
            }));
        });
    });
});

describe('setListViewImportText and importPagesFromText', () => {
    test('setListViewImportText updates temporary text and skips no-op updates', () => {
        const state = createState({ listViewImportText: '' });
        const next = listViewActions.setListViewImportText({ text: 'v115@vhAAgH' })(state) as any;

        expect(next.temporary.listViewImportText).toBe('v115@vhAAgH');
        expect(listViewActions.setListViewImportText({ text: '' })(state)).toBeUndefined();
    });

    test('imports fumen URL directly from text without calling navigator.clipboard', async () => {
        const actionsModule = require('../../actions');
        const readText = jest.fn();
        const decoded = [segmentPages()[0]];
        decodeMock.mockResolvedValue(decoded);

        await withMockClipboard({ readText }, async () => {
            listViewActions.importPagesFromText({
                mode: 'import',
                text: 'https://example.com/#?d=v115%40vhAAgH',
            })(createState({ listViewMenuOpen: true }));
            await flushPromises();
            await flushPromises();

            expect(readText).not.toHaveBeenCalled();
            expect(decodeMock).toHaveBeenCalledWith('v115@vhAAgH');
            expect(actionsModule.main.loadPages).toHaveBeenCalledWith(expect.objectContaining({
                loadedFumen: 'v115@vhAAgH',
                pages: decoded,
            }));
        });
    });

    test('appends 20x10 field text directly from text input', async () => {
        const actionsModule = require('../../actions');
        const fieldText = Array(20).fill('..........').join('\n');

        listViewActions.importPagesFromText({
            mode: 'add',
            text: fieldText,
        })(createState());
        await flushPromises();
        await flushPromises();

        expect(actionsModule.main.addPagesFromClipboard).toHaveBeenCalledWith(expect.objectContaining({
            pages: [expect.objectContaining({ field: { obj: expect.any(Field) } })],
        }));
    });

    test('shows a text-specific toast when text is not importable', async () => {
        const actionsModule = require('../../actions');

        listViewActions.importPagesFromText({
            mode: 'import',
            text: 'not valid fumen',
        })(createState());
        await flushPromises();
        await flushPromises();

        expect(actionsModule.main.loadPages).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(
            expect.objectContaining({ html: 'No fumen / tetgram / field data found in text' }),
        );
    });

    test('shows the clipboard toast when a paste or image import is not importable', async () => {
        const read = jest.fn();
        await withMockClipboard({ read }, async () => {
            listViewActions.importPagesFromText({
                mode: 'add',
                text: 'not valid fumen',
                source: 'clipboard',
            })(createState());
            await flushPromises();
            await flushPromises();

            expect(read).not.toHaveBeenCalled();
            expect((global as any).M.toast).toHaveBeenCalledWith(
                expect.objectContaining({ html: 'No fumen / tetgram / field data in clipboard' }),
            );
        });
    });

    test('imports image-only clipboard via a single clipboard.read() call without readText()', async () => {
        const actionsModule = require('../../actions');
        const imageParser = require('../../lib/clipboard_parser/image_parser');
        const blob = new Blob(['img'], { type: 'image/png' });
        const read = jest.fn().mockResolvedValue([{
            types: ['image/png'],
            getType: jest.fn().mockResolvedValue(blob),
        }]);
        const readText = jest.fn();
        const parseSpy = jest.spyOn(imageParser, 'parseFieldImage').mockResolvedValue({
            success: true,
            field: new Field({}),
            unknownCellCount: 0,
        });

        try {
            await withMockClipboard({ read, readText }, async () => {
                listViewActions.importPagesFromClipboard({ mode: 'add' })(createState());
                await flushPromises();
                await flushPromises();

                expect(read).toHaveBeenCalledTimes(1);
                expect(readText).not.toHaveBeenCalled();
                expect(parseSpy).toHaveBeenCalledWith(blob);
                expect(actionsModule.main.addPagesFromClipboard).toHaveBeenCalledWith(expect.objectContaining({
                    pages: [expect.objectContaining({ field: { obj: expect.any(Field) } })],
                }));
            });
        } finally {
            parseSpy.mockRestore();
        }
    });

    test('shows PermissionDenied toast when clipboard.read() throws NotAllowedError', async () => {
        const err = new Error('not allowed');
        err.name = 'NotAllowedError';
        const read = jest.fn().mockRejectedValue(err);

        await withMockClipboard({ read }, async () => {
            listViewActions.importPagesFromClipboard({ mode: 'import' })(createState());
            await flushPromises();
            await flushPromises();

            expect((global as any).M.toast).toHaveBeenCalledWith(
                expect.objectContaining({ html: 'Clipboard access was denied' }),
            );
        });
    });

    test('shows specific image error toast instead of NoImportableTextData when pasted image fails', async () => {
        const imageParser = require('../../lib/clipboard_parser/image_parser');
        const blob = new Blob(['not-a-board'], { type: 'image/png' });
        const parseSpy = jest.spyOn(imageParser, 'parseFieldImage').mockResolvedValue({
            success: false,
            error: 'grid not detected',
            errorKey: 'Clipboard.Errors.FieldNotDetected',
        });

        try {
            listViewActions.importPagesFromText({
                mode: 'add',
                text: '',
                imageBlob: blob,
            })(createState());
            await flushPromises();
            await flushPromises();

            expect((global as any).M.toast).toHaveBeenCalledWith(
                expect.objectContaining({ html: 'Could not detect a Tetris field in the image' }),
            );
        } finally {
            parseSpy.mockRestore();
        }
    });

    test('includes translated unknown-cell warning toast when pasted image succeeds with unknown cells', async () => {
        const actionsModule = require('../../actions');
        const imageParser = require('../../lib/clipboard_parser/image_parser');
        const blob = new Blob(['board'], { type: 'image/png' });
        const parseSpy = jest.spyOn(imageParser, 'parseFieldImage').mockResolvedValue({
            success: true,
            field: new Field({}),
            unknownCellCount: 3,
        });

        try {
            listViewActions.importPagesFromText({
                mode: 'add',
                text: '',
                imageBlob: blob,
            })(createState());
            await flushPromises();
            await flushPromises();

            expect(actionsModule.main.addPagesFromClipboard).toHaveBeenCalled();
            expect((global as any).M.toast).toHaveBeenCalledWith(
                expect.objectContaining({
                    html: expect.stringContaining('3 cell(s) had unknown colors (treated as empty)'),
                }),
            );
        } finally {
            parseSpy.mockRestore();
        }
    });
});
