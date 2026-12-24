// This file has no imports; mark it as a module so its top-level names stay file-scoped.
export {};

// Both reload actions restore the edit from local storage after the page comes back, so they must
// save the state that already holds the pending comment, and must not start a second reload.
jest.mock('../../actions', () => ({
    actions: {
        commitCommentText: () => (state: any) => ({
            fumen: { ...state.fumen, pages: ['committed'] },
        }),
    },
    main: {},
}));

jest.mock('../../memento', () => ({
    memento: { saveImmediately: jest.fn() },
    localStorageWrapper: {},
}));

jest.mock('../memento', () => ({
    toPagesForStorage: (state: any) => state.fumen.pages,
}));

jest.mock('../../states', () => ({
    resources: { konva: { stage: { isReady: false } }, modals: {} },
}));

jest.mock('../../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));

jest.mock('../cold_clear', () => ({
    getCurrentColdClearQueueComment: () => null,
    getColdClearQueueCommentAt: () => null,
}));

jest.mock('../../lib/toast', () => ({ showToast: jest.fn() }));

jest.mock('../../lib/force_reload', () => ({ forceReload: jest.fn(() => Promise.resolve()) }));

jest.mock('../../lib/update_screen', () => ({
    markAppUpdating: jest.fn(),
    saveScreenSnapshot: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { utilsActions } = require('../utils');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { memento } = require('../../memento');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { forceReload } = require('../../lib/force_reload');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { markAppUpdating, saveScreenSnapshot } = require('../../lib/update_screen');

const createState = (reloading: boolean) => ({
    fumen: { pages: ['uncommitted'] },
    temporary: { reloading, imagePreview: null },
}) as any;

describe('reload actions', () => {
    const globalAny = global as any;
    const originalWindow = globalAny.window;
    let reload: jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        reload = jest.fn();
        globalAny.window = { location: { reload } };
    });

    afterEach(() => {
        globalAny.window = originalWindow;
    });

    test('forceReload saves the committed state and shows the reloading overlay', () => {
        const next = utilsActions.forceReload()(createState(false)) as any;

        expect(memento.saveImmediately).toHaveBeenCalledWith(['committed']);
        // Whether this is an update is not known yet
        expect(markAppUpdating).not.toHaveBeenCalled();
        expect(forceReload).toHaveBeenCalledTimes(1);
        expect(next.temporary).toEqual({ reloading: true, imagePreview: null });
    });

    test('noteUpdateFound turns the reloading overlay into the update one', () => {
        const next = utilsActions.noteUpdateFound()(createState(true)) as any;

        expect(next.temporary).toEqual({ reloading: true, updateFound: true, imagePreview: null });
    });

    test('forceReload does nothing while a reload is already in progress', () => {
        const next = utilsActions.forceReload()(createState(true));

        expect(next).toBeUndefined();
        expect(memento.saveImmediately).not.toHaveBeenCalled();
        expect(forceReload).not.toHaveBeenCalled();
    });

    test('reloadToApplyUpdate saves the committed state before reloading', () => {
        const order: string[] = [];
        memento.saveImmediately.mockImplementation(() => order.push('save'));
        markAppUpdating.mockImplementation(() => order.push('mark'));
        saveScreenSnapshot.mockImplementation(() => order.push('snapshot'));
        reload.mockImplementation(() => order.push('reload'));

        const next = utilsActions.reloadToApplyUpdate()(createState(false)) as any;

        expect(memento.saveImmediately).toHaveBeenCalledWith(['committed']);
        expect(order).toEqual(['save', 'mark', 'snapshot', 'reload']);
        expect(next.temporary).toMatchObject({ reloading: true, updateFound: true });
    });

    test('reloadToApplyUpdate does nothing while a reload is already in progress', () => {
        const next = utilsActions.reloadToApplyUpdate()(createState(true));

        expect(next).toBeUndefined();
        expect(reload).not.toHaveBeenCalled();
    });
});
