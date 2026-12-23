import { Field } from '../../lib/fumen/field';
import { decode } from '../../lib/fumen/fumen';
import { Page } from '../../lib/fumen/types';
import { resources } from '../../states';

const mockMain = { loadNewFumen: jest.fn(), finishCutCurrentPage: jest.fn(), undo: jest.fn() };
const mockCopy = jest.fn();
const mockShowToast = jest.fn();
const mockShowUndoToast = jest.fn();

jest.mock('../../actions', () => {
    const noop = () => () => undefined;
    return { main: mockMain, actions: new Proxy({}, { get: () => noop }) };
});
jest.mock('../../states', () => ({ resources: {} }));
jest.mock('../memento', () => ({ mementoActions: { registerHistoryTask: () => () => undefined } }));
jest.mock('../../lib/clipboard_copy', () => ({
    copyTextToClipboard: (...args: unknown[]) => mockCopy(...args),
}));
jest.mock('../../lib/toast', () => ({ showToast: (...args: unknown[]) => mockShowToast(...args) }));
jest.mock('../../lib/undo_toast', () => ({
    getUndoToastBottomOffset: () => 0,
    showUndoToast: (...args: unknown[]) => mockShowUndoToast(...args),
}));

// tslint:disable-next-line:no-var-requires
const { pageActions } = require('../pages');

const flags = { lock: false, mirror: false, colorize: true, rise: false, quiz: false };

const createState = (texts: string[], currentIndex = 0) => {
    const pages: Page[] = texts.map((text, index) => ({
        index, field: { obj: new Field({}) }, comment: { text }, flags: { ...flags },
    }));
    return {
        fumen: { pages, currentIndex, maxPage: pages.length },
        history: { undoCount: 0, redoCount: 0 },
        tree: { enabled: false, nodes: [], rootId: null },
    } as any;
};

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));
const textsOf = (next: any) => next.fumen.pages.map((page: Page) => page.comment.text);

beforeEach(() => {
    jest.clearAllMocks();
    resources.comment = undefined;
    mockCopy.mockResolvedValue(true);
});

const cut = async (state: any) => {
    const next = pageActions.cutCurrentPage()(state);
    await flushPromises();
    return next;
};

describe('pageActions.cutCurrentPage', () => {
    test('leaves the page in place until the copy has finished', async () => {
        const state = createState(['a', 'b', 'c'], 1);
        const next = await cut(state);

        expect(next?.fumen).toBeUndefined();
        const { copied, index } = mockMain.finishCutCurrentPage.mock.calls[0][0];
        expect(index).toBe(1);
        expect((await decode(copied)).map(page => page.comment.text)).toEqual(['b']);

        expect(textsOf(pageActions.finishCutCurrentPage({ copied, index })(state))).toEqual(['a', 'c']);
    });

    test('keeps the page when the copy fails', async () => {
        mockCopy.mockResolvedValue(false);
        const next = await cut(createState(['a', 'b']));

        expect(next?.fumen).toBeUndefined();
        expect(mockMain.finishCutCurrentPage).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('keeps the page when it was edited or left while the copy was pending', async () => {
        await cut(createState(['a', 'b']));
        const data = mockMain.finishCutCurrentPage.mock.calls[0][0];

        expect(pageActions.finishCutCurrentPage(data)(createState(['edited', 'b']))).toBeUndefined();
        expect(pageActions.finishCutCurrentPage(data)(createState(['a', 'a'], 1))).toBeUndefined();
        resources.comment = { pageIndex: 0, text: 'typing' };
        expect(pageActions.finishCutCurrentPage(data)(createState(['a', 'b']))).toBeUndefined();
    });

    test('loads a new fumen after cutting the only page', async () => {
        const state = createState(['a']);
        await cut(state);
        expect(mockMain.loadNewFumen).not.toHaveBeenCalled();

        pageActions.finishCutCurrentPage(mockMain.finishCutCurrentPage.mock.calls[0][0])(state);
        expect(mockMain.loadNewFumen).toHaveBeenCalledTimes(1);
    });
});

describe('pageActions.removeCurrentPage', () => {
    test('removes the page without touching the clipboard and offers a single-step undo', () => {
        expect(textsOf(pageActions.removeCurrentPage()(createState(['a', 'b', 'c'], 1)))).toEqual(['a', 'c']);
        expect(mockCopy).not.toHaveBeenCalled();

        mockShowUndoToast.mock.calls[0][0].onUndo();
        expect(mockMain.undo).toHaveBeenCalledWith({ single: true });
    });

    test('does nothing on the only page', () => {
        expect(pageActions.removeCurrentPage()(createState(['a']))).toBeUndefined();
        expect(mockShowUndoToast).not.toHaveBeenCalled();
    });
});
