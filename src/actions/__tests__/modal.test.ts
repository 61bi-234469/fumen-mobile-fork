/**
 * @jest-environment jsdom
 */

jest.mock('../../actions', () => ({ actions: {}, main: {} }));
jest.mock('../cold_clear', () => ({
    coldClearActions: {
        // openColdClearMenuModal calls this first in its sequence. No-op it.
        seedQueuePreviewFromSpawnedPiece: () => () => undefined,
    },
}));
jest.mock('../view_settings', () => ({
    persistViewSettings: jest.fn(),
}));

import { modalActions } from '../modal';
import { State } from '../../states';
import { setImagePreviewBlobResource } from '../../lib/image_preview_resources';
import { setImageImportResources } from '../../lib/image_import_resources';

const baseModal = {
    menu: false, userSettings: false,
    listViewReplace: false, listViewMenu: false, treeDisableConfirm: false,
    coldClearMenu: false, inputWindow: false, imagePreview: false, imageImport: false,
    pcFinder: false, coverFinder: false,
};

const createState = (overrides: {
    modal?: Partial<typeof baseModal>;
    coldClearRunning?: boolean;
    listViewMenuTab?: 'export' | 'import';
} = {}): State => ({
    modal: { ...baseModal, ...(overrides.modal ?? {}) },
    temporary: { userSettingsTab: 'edit', pieceQueueFocus: 'next' },
    listView: { menuTab: overrides.listViewMenuTab ?? 'export' },
    coldClear: { isRunning: overrides.coldClearRunning ?? false },
} as unknown as State);

describe('modalActions characterization tests', () => {
    describe('simple open actions', () => {
        const cases: [string, keyof State['modal']][] = [
            ['openMenuModal', 'menu'],
            ['openListViewReplaceModal', 'listViewReplace'],
            ['openListViewMenuModal', 'listViewMenu'],
            ['openTreeDisableConfirmModal', 'treeDisableConfirm'],
        ];

        test.each(cases)('%s sets only its own modal flag to true', (actionName, flag) => {
            const state = createState();
            const action = (modalActions as any)[actionName]();
            const result = action(state);

            expect(result.modal).toEqual({ ...baseModal, [flag]: true });
        });
    });

    describe('openUserSettingsModal', () => {
        test('no argument defaults userSettingsTab to edit', () => {
            const state = createState();
            const result = (modalActions.openUserSettingsModal as any)()(state);

            expect(result.modal).toEqual({ ...baseModal, userSettings: true });
            expect(result.temporary.userSettingsTab).toBe('edit');
        });

        test('initialTab argument sets userSettingsTab', () => {
            const state = createState();
            const result = (modalActions.openUserSettingsModal as any)({ initialTab: 'input' })(state);

            expect(result.modal).toEqual({ ...baseModal, userSettings: true });
            expect(result.temporary.userSettingsTab).toBe('input');
        });
    });

    describe('openListViewMenuModal', () => {
        test('initialTab selects the requested tab before opening', () => {
            const state = createState({ listViewMenuTab: 'export' });
            const result = modalActions.openListViewMenuModal({ initialTab: 'import' })(state) as any;

            expect(result.modal).toEqual({ ...baseModal, listViewMenu: true });
            expect(result.listView.menuTab).toBe('import');
            // どちらの窓を出すかは入口で決まるので保存しない
            expect(require('../view_settings').persistViewSettings).not.toHaveBeenCalled();
        });

        test('without initialTab preserves the current tab', () => {
            const state = createState({ listViewMenuTab: 'import' });
            const result = modalActions.openListViewMenuModal()(state) as any;

            expect(result.modal).toEqual({ ...baseModal, listViewMenu: true });
            expect(result.listView).toBeUndefined();
        });
    });

    test('openColdClearMenuModal sets coldClearMenu true', () => {
        const state = createState();
        const result = (modalActions.openColdClearMenuModal as any)()(state);

        expect(result.modal.coldClearMenu).toBe(true);
    });

    test('openColdClearMenuModal lowers both finder flags', () => {
        const state = createState({ modal: { pcFinder: true, coverFinder: true } });
        const result = (modalActions.openColdClearMenuModal as any)()(state);

        expect(result.modal).toEqual({ ...baseModal, coldClearMenu: true });
    });

    describe('simple close actions', () => {
        const cases: [string, keyof State['modal']][] = [
            ['closeMenuModal', 'menu'],
            ['closeUserSettingsModal', 'userSettings'],
            ['closeListViewReplaceModal', 'listViewReplace'],
            ['closeListViewMenuModal', 'listViewMenu'],
            ['closeTreeDisableConfirmModal', 'treeDisableConfirm'],
        ];

        test.each(cases)('%s sets only its own modal flag to false', (actionName, flag) => {
            const state = createState({ modal: { [flag]: true } });
            const action = (modalActions as any)[actionName]();
            const result = action(state);

            expect(result.modal).toEqual({ ...baseModal, [flag]: false });
        });
    });

    describe('closeColdClearMenuModal', () => {
        test('closes coldClearMenu when Cold Clear is not running', () => {
            const state = createState({ modal: { coldClearMenu: true }, coldClearRunning: false });
            const result = (modalActions.closeColdClearMenuModal as any)()(state);

            expect(result.modal.coldClearMenu).toBe(false);
        });

        test('keeps the result so reopening can resume it, like PC Finder and Cover', () => {
            const state = createState({ modal: { coldClearMenu: true }, coldClearRunning: false });
            const result = (modalActions.closeColdClearMenuModal as any)()(state);

            expect(result.coldClear).toBeUndefined();
        });

        test('returns undefined (no-op) when Cold Clear is running', () => {
            const state = createState({ modal: { coldClearMenu: true }, coldClearRunning: true });
            const result = (modalActions.closeColdClearMenuModal as any)()(state);

            expect(result).toBeUndefined();
        });
    });

    describe('closeAllModals', () => {
        test('sets all flags false when Cold Clear is not running', () => {
            const revokeSpy = jest.fn();
            (URL as any).revokeObjectURL = revokeSpy;
            setImagePreviewBlobResource(new Blob(['gif'], { type: 'image/gif' }), 'blob:preview-close-all');
            setImageImportResources({ width: 10, height: 10, data: new Uint8ClampedArray(400) }, 'blob:import-close');

            const state = createState({
                modal: {
                    menu: true, userSettings: true,
                    listViewReplace: true, listViewMenu: true, treeDisableConfirm: true,
                    coldClearMenu: true, inputWindow: true, imagePreview: true, imageImport: true,
                    pcFinder: true, coverFinder: true,
                },
                coldClearRunning: false,
            });
            const result = (modalActions.closeAllModals as any)()(state);

            expect(result.modal).toEqual(baseModal);
            expect(result.temporary.imagePreview).toBeNull();
            expect(result.temporary.imageImport).toBeNull();
            expect(revokeSpy).toHaveBeenCalledWith('blob:preview-close-all');
            expect(revokeSpy).toHaveBeenCalledWith('blob:import-close');
        });

        test('keeps coldClearMenu true when Cold Clear is running', () => {
            const state = createState({
                modal: {
                    menu: true, userSettings: true,
                    listViewReplace: true, listViewMenu: true, treeDisableConfirm: true,
                    coldClearMenu: true, inputWindow: true, imagePreview: true, imageImport: true,
                    pcFinder: true, coverFinder: true,
                },
                coldClearRunning: true,
            });
            const result = (modalActions.closeAllModals as any)()(state);

            expect(result.modal).toEqual({ ...baseModal, coldClearMenu: true });
        });
    });
});
