import { closePageStripState, NextState, sequence } from './commons';
import { action } from '../actions';
import { State, UserSettingsTab } from '../states';
import { coldClearActions } from './cold_clear';
import { revokeImagePreviewResources } from '../lib/image_preview_resources';
import { revokeImageImportResources } from '../lib/image_import_resources';

export interface ModalActions {
    openMenuModal: () => action;
    openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => action;
    openListViewReplaceModal: () => action;
    openListViewMenuModal: (data?: { initialTab?: 'export' | 'import' }) => action;
    openTreeDisableConfirmModal: () => action;
    openColdClearMenuModal: () => action;
    closeMenuModal: () => action;
    closeUserSettingsModal: () => action;
    closeListViewReplaceModal: () => action;
    closeListViewMenuModal: () => action;
    closeTreeDisableConfirmModal: () => action;
    closeColdClearMenuModal: () => action;
    closeAllModals: () => action;
}

type ModalName = keyof State['modal'];

const setModal = (name: ModalName, open: boolean) =>
    (state: Readonly<State>): NextState => ({
        ...(open ? closePageStripState(state) : {}),
        modal: {
            ...state.modal,
            [name]: open,
        },
    });

export const modalActions: Readonly<ModalActions> = {
    openMenuModal: () => setModal('menu', true),
    openUserSettingsModal: (data = {}) => (state): NextState => {
        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                userSettings: true,
            },
            temporary: {
                ...state.temporary,
                userSettingsTab: data.initialTab ?? 'edit',
            },
        };
    },
    closeMenuModal: () => setModal('menu', false),
    closeUserSettingsModal: () => setModal('userSettings', false),
    openListViewReplaceModal: () => setModal('listViewReplace', true),
    closeListViewReplaceModal: () => setModal('listViewReplace', false),
    openListViewMenuModal: (data = {}) => (state): NextState => {
        const temporary = state.temporary && state.temporary.listViewImportText !== ''
            ? { ...state.temporary, listViewImportText: '' }
            : state.temporary;
        if (data.initialTab === undefined || state.listView.menuTab === data.initialTab) {
            return {
                temporary,
                ...closePageStripState(state),
                modal: {
                    ...state.modal,
                    listViewMenu: true,
                },
            };
        }

        // 取り込み・書き出しのどちらを出すかは入口で決まるので、保存はしない
        return {
            temporary,
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                listViewMenu: true,
            },
            listView: {
                ...state.listView,
                menuTab: data.initialTab,
            },
        };
    },
    openTreeDisableConfirmModal: () => setModal('treeDisableConfirm', true),
    openColdClearMenuModal: () => (state): NextState => {
        return sequence(state, [
            // スポーンミノがあればカレント枠に反映してから開く
            coldClearActions.seedQueuePreviewFromSpawnedPiece(),
            nextState => ({
                ...closePageStripState(nextState),
                modal: {
                    ...nextState.modal,
                    coldClearMenu: true,
                },
            }),
        ]);
    },
    closeListViewMenuModal: () => (state): NextState => ({
        modal: {
            ...state.modal,
            listViewMenu: false,
        },
        ...(state.temporary && state.temporary.listViewImportText !== '' ? {
            temporary: { ...state.temporary, listViewImportText: '' },
        } : {}),
    }),
    closeTreeDisableConfirmModal: () => setModal('treeDisableConfirm', false),
    closeColdClearMenuModal: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }
        return {
            modal: {
                ...state.modal,
                coldClearMenu: false,
            },
        };
    },
    closeAllModals: () => (state): NextState => {
        revokeImagePreviewResources();
        revokeImageImportResources();
        return {
            ...closePageStripState(state),
            modal: {
                menu: false,
                userSettings: false,
                listViewReplace: false,
                listViewMenu: false,
                treeDisableConfirm: false,
                coldClearMenu: state.coldClear.isRunning ? true : false,
                inputWindow: false,
                imagePreview: false,
                imageImport: false,
                pcFinder: false,
            },
            temporary: {
                ...state.temporary,
                imagePreview: null,
                imageImport: null,
                listViewImportText: '',
            },
        };
    },
};
