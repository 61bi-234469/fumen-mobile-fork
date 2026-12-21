/**
 * @jest-environment jsdom
 */

const mockActions: { [name: string]: any } = {};
jest.mock('../../actions', () => ({ actions: mockActions, main: {} }));
jest.mock('../cold_clear', () => ({
    coldClearActions: {
        seedQueuePreviewFromSpawnedPiece: () => () => undefined,
    },
}));
jest.mock('../view_settings', () => ({
    persistViewSettings: jest.fn(),
}));
jest.mock('../../states', () => ({ resources: {} }));

import { pageActions } from '../pages';
import { modalActions } from '../modal';
import { modeActions } from '../screen';
import { Screens } from '../../lib/enums';
import { State } from '../../states';

const baseModal = {
    menu: false, userSettings: false,
    listViewReplace: false, listViewMenu: false, treeDisableConfirm: false,
    coldClearMenu: false, inputWindow: false, imagePreview: false,
};

const createState = (
    { open = false, maxPage = 3, screen = Screens.Editor, readerView = 'field' as 'field' | 'list' | 'tree' } = {},
): State => ({
    pageStrip: { open },
    fumen: { maxPage, currentIndex: 0, pages: Array.from({ length: maxPage }, (_, index) => ({ index })) },
    reader: { view: readerView, listScale: 1, treeScale: 1, session: 4 },
    tree: { enabled: true, rootId: 'v', nodes: [{ id: 'v' }], scale: 1.2 },
    modal: { ...baseModal },
    mode: { screen },
    temporary: { userSettingsTab: 'edit' },
    listView: { menuTab: 'export', scale: 0.7 },
    coldClear: { isRunning: false },
} as unknown as State);

const apply = (state: State, next: Partial<State> | undefined): State => ({ ...state, ...(next ?? {}) } as State);

describe('page strip actions', () => {
    beforeEach(() => {
        mockActions.closePageStrip = pageActions.closePageStrip;
        mockActions.cancelSpawnMinoPick = () => () => undefined;
    });

    test('openPageStrip opens when there are two or more pages and is a no-op on one page or already open', () => {
        const state = createState();
        const opened = apply(state, pageActions.openPageStrip()(state));
        expect(opened.pageStrip.open).toBe(true);
        expect(pageActions.openPageStrip()(opened)).toBeUndefined();
        expect(pageActions.openPageStrip()(createState({ maxPage: 1 }))).toBeUndefined();
    });

    test('togglePageStrip opens and closes when there are two or more pages', () => {
        const opened = apply(createState(), pageActions.togglePageStrip()(createState()));
        expect(opened.pageStrip.open).toBe(true);

        const closed = apply(opened, pageActions.togglePageStrip()(opened));
        expect(closed.pageStrip.open).toBe(false);
    });

    test('togglePageStrip does not open a single-page fumen', () => {
        expect(pageActions.togglePageStrip()(createState({ maxPage: 1 }))).toBeUndefined();
    });

    test('togglePageStrip still closes a strip left open on a single page', () => {
        const state = createState({ open: true, maxPage: 1 });
        expect(apply(state, pageActions.togglePageStrip()(state)).pageStrip.open).toBe(false);
    });

    test('closePageStrip is a no-op when the strip is already closed', () => {
        expect(pageActions.closePageStrip()(createState())).toBeUndefined();
    });

    test.each([
        ['openMenuModal', () => modalActions.openMenuModal()],
        ['openUserSettingsModal', () => modalActions.openUserSettingsModal({ initialTab: 'general' })],
        ['openListViewMenuModal', () => modalActions.openListViewMenuModal({ initialTab: 'import' })],
    ])('%s closes the strip', (_, open) => {
        const state = createState({ open: true });
        const next = apply(state, open()(state));
        expect(next.pageStrip.open).toBe(false);
    });

    test('closeAllModals closes the strip so it does not reappear afterwards', () => {
        const state = createState({ open: true });
        expect(apply(state, modalActions.closeAllModals()(state)).pageStrip.open).toBe(false);
    });

    test('closing a modal leaves the strip state alone', () => {
        const state = createState();
        expect(modalActions.closeMenuModal()(state)).not.toHaveProperty('pageStrip');
    });

    test.each([
        ['list'],
        ['tree'],
    ] as const)('Reader with %s shown neither opens nor toggles the strip', (readerView) => {
        const state = createState({ readerView, screen: Screens.Reader });
        expect(pageActions.openPageStrip()(state)).toBeUndefined();
        expect(pageActions.togglePageStrip()(state)).toBeUndefined();
    });

    test('the Editor still opens the strip whatever the stored Reader view is', () => {
        const state = createState({ readerView: 'list', screen: Screens.Editor });
        expect(apply(state, pageActions.openPageStrip()(state)).pageStrip.open).toBe(true);
        expect(apply(state, pageActions.togglePageStrip()(state)).pageStrip.open).toBe(true);
    });

    test.each([
        ['entering', Screens.Editor, Screens.Reader],
        ['leaving', Screens.Reader, Screens.ListView],
    ])('%s Reader resets the Reader view and takes the editing zoom', (_, from, to) => {
        const state = createState({ screen: from, readerView: 'tree' });
        const next = apply(state, modeActions.changeScreen({ screen: to })(state));
        expect(next.reader).toEqual({ view: 'field', listScale: 0.7, treeScale: 1.2, session: 5 });
    });

    test('a screen change that does not involve Reader leaves the Reader state alone', () => {
        const state = createState({ screen: Screens.Editor, readerView: 'list' });
        const next = apply(state, modeActions.changeScreen({ screen: Screens.ListView })(state));
        expect(next.reader).toBe(state.reader);
    });

    test('changing the screen closes the strip', () => {
        const state = createState({ open: true });
        const next = apply(state, modeActions.changeScreen({ screen: Screens.Reader })(state));
        expect(next.pageStrip.open).toBe(false);
        expect(next.mode.screen).toBe(Screens.Reader);
    });
});
