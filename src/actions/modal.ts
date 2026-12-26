import { closePageStripState, NextState, sequence } from './commons';
import { action, actions } from '../actions';
import { SolverTool, State, UserSettingsTab } from '../states';
import { coldClearActions, isCurrentColdClearResult, showCommentQueueOnOpen } from './cold_clear';
import { pcFinderActions } from './pc_finder';
import { coverFinderActions } from './cover_finder';
import { persistViewSettings } from './view_settings';
import { revokeImagePreviewResources } from '../lib/image_preview_resources';
import { revokeImageImportResources } from '../lib/image_import_resources';
import { hasPendingComp } from '../lib/comp_commit_guard';
import { getReleaseNotesScope, resolveReleaseNotesStatus, toReleaseNoteId } from '../lib/release_notes';
import { releaseNotes } from '../locales/release_notes';
import { localStorageWrapper } from '../memento';

export interface ModalActions {
    openMenuModal: () => action;
    openUserSettingsModal: (data?: { initialTab?: UserSettingsTab }) => action;
    openListViewReplaceModal: () => action;
    openListViewMenuModal: (data?: { initialTab?: 'export' | 'import' }) => action;
    openTreeDisableConfirmModal: () => action;
    checkReleaseNotes: () => action;
    openReleaseNotesModal: () => action;
    openColdClearMenuModal: () => action;
    openSolverModal: (data?: { tool?: SolverTool }) => action;
    setSolverTool: (data: { tool: SolverTool; persist?: boolean }) => action;
    closeMenuModal: () => action;
    closeUserSettingsModal: () => action;
    closeListViewReplaceModal: () => action;
    closeListViewMenuModal: () => action;
    closeTreeDisableConfirmModal: () => action;
    closeReleaseNotesModal: () => action;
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

const markReleaseNotesSeen = () => {
    localStorageWrapper.saveSeenReleaseNote(
        getReleaseNotesScope(window.location.href), toReleaseNoteId(releaseNotes[0]),
    );
};

// A COMP set that already forms a mino is drawn as one, but it lives in events.inferences
// until the next tap commits it. The solvers read the page, so commit it before opening them.
const commitPendingComp = (state: State): NextState => (
    hasPendingComp(state) ? actions.fixInferencePiece()(state) : undefined
);

const openSolverTool = (data: { tool?: SolverTool }) => (state: State): NextState => {
    const target: SolverTool = state.coldClear.isRunning
        ? 'ai'
        : data.tool !== undefined
            ? data.tool
            : state.pcFinder?.run?.status === 'running'
                ? 'pc'
                : state.coverFinder?.run?.status === 'running'
                    ? 'cover'
                    : (state.editorUi?.solverTool ?? 'ai');
    if (target === 'pc') {
        return pcFinderActions.openPcFinderModal()(state);
    }
    if (target === 'cover') {
        return coverFinderActions.openCoverFinderModal()(state);
    }
    return modalActions.openColdClearMenuModal()(state);
};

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
    // 保存済みのデータで初めての利用者かを見分けるため、起動時に、何かが保存される前に呼ぶ
    checkReleaseNotes: () => (state): NextState => {
        const status = resolveReleaseNotesStatus({
            latest: releaseNotes[0],
            seenId: localStorageWrapper.loadSeenReleaseNote(getReleaseNotesScope(window.location.href)),
            hasStoredData: localStorageWrapper.hasStoredData(),
        });
        if (status === 'firstVisit') {
            markReleaseNotesSeen();
        }
        return status === 'unread'
            ? { temporary: { ...state.temporary, releaseNotesUnread: true } }
            : undefined;
    },
    openReleaseNotesModal: () => (state): NextState => {
        markReleaseNotesSeen();
        return {
            ...closePageStripState(state),
            modal: {
                ...state.modal,
                releaseNotes: true,
            },
            temporary: {
                ...state.temporary,
                releaseNotesUnread: false,
            },
        };
    },
    openColdClearMenuModal: () => (state): NextState => {
        if (state.editorUi !== undefined && state.editorUi.solverTool !== 'ai') {
            persistViewSettings(state, { solverTool: 'ai' });
        }
        const { result } = state.coldClear;
        const resume = result && isCurrentColdClearResult(state, result);
        return sequence(state, [
            // Switching back from another solver must not edit the queue under a preview.
            result && !resume ? coldClearActions.dismissColdClearResult() : undefined,
            showCommentQueueOnOpen,
            nextState => ({
                ...closePageStripState(nextState),
                modal: {
                    ...nextState.modal,
                    coldClearMenu: true,
                    pcFinder: false,
                    coverFinder: false,
                },
                ...(nextState.editorUi !== undefined
                    ? { editorUi: { ...nextState.editorUi, solverTool: 'ai' as SolverTool } }
                    : {}),
            }),
        ]);
    },
    setSolverTool: ({ tool, persist = true }) => (state): NextState => {
        if (state.editorUi === undefined || state.editorUi.solverTool === tool) {
            return undefined;
        }
        if (persist) {
            persistViewSettings(state, { solverTool: tool });
        }
        return {
            editorUi: {
                ...state.editorUi,
                solverTool: tool,
            },
        };
    },
    openSolverModal: (data = {}) => (state): NextState => sequence(state, [
        commitPendingComp,
        openSolverTool(data),
    ]),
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
    closeReleaseNotesModal: () => setModal('releaseNotes', false),
    closeColdClearMenuModal: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }
        // Keep the result like PC Finder and Cover do; reopening resumes it while it still applies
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
                coverFinder: false,
                releaseNotes: false,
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
