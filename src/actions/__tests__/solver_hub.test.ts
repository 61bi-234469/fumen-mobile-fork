/** @jest-environment jsdom */

jest.mock('../../actions', () => ({ actions: {}, main: {} }));
jest.mock('../cold_clear', () => ({ coldClearActions: {} }));
jest.mock('../view_settings', () => ({
    persistViewSettings: jest.fn(),
}));
jest.mock('../../lib/image_preview_resources', () => ({ revokeImagePreviewResources: jest.fn() }));
jest.mock('../../lib/image_import_resources', () => ({ revokeImageImportResources: jest.fn() }));

import { modalActions } from '../modal';
import { initialPcFinderState } from '../../lib/pc_finder/state';
import { initialCoverFinderState } from '../../lib/cover_finder/state';
import type { State } from '../../states';
import { persistViewSettings } from '../view_settings';
import { actions } from '../../actions';
import { Screens } from '../../lib/enums';

const makeState = (overrides: {
    solverTool?: 'ai' | 'pc' | 'cover';
    aiRunning?: boolean;
    pcRunning?: boolean;
    coverRunning?: boolean;
    coverOpen?: boolean;
} = {}): State => ({
    pageStrip: { open: false },
    fumen: { pages: [], currentIndex: 0 },
    modal: {
        menu: false,
        userSettings: false,
        listViewReplace: false,
        listViewMenu: false,
        treeDisableConfirm: false,
        coldClearMenu: false,
        inputWindow: false,
        imagePreview: false,
        imageImport: false,
        pcFinder: false,
        coverFinder: overrides.coverOpen ?? false,
        releaseNotes: false,
    },
    editorUi: {
        solverTool: overrides.solverTool ?? 'ai',
    },
    coldClear: {
        isRunning: overrides.aiRunning ?? false,
    },
    pcFinder: {
        ...initialPcFinderState,
        run: {
            ...initialPcFinderState.run,
            status: overrides.pcRunning ? 'running' : 'idle',
        },
    },
    coverFinder: {
        ...initialCoverFinderState,
        run: {
            ...initialCoverFinderState.run,
            status: overrides.coverRunning ? 'running' : 'idle',
        },
    },
} as unknown as State);

describe('solver hub modalActions', () => {
    beforeEach(() => {
        (persistViewSettings as jest.Mock).mockClear();
    });

    test('opens the remembered solver tool when nothing is running', () => {
        const aiResult = modalActions.openSolverModal()(makeState({ solverTool: 'ai' }));
        expect(aiResult?.modal?.coldClearMenu).toBe(true);
        expect(aiResult?.modal?.pcFinder).toBe(false);

        const pcResult = modalActions.openSolverModal()(makeState({ solverTool: 'pc' }));
        expect(pcResult?.modal?.pcFinder).toBe(true);
        expect(pcResult?.modal?.coldClearMenu).toBe(false);
    });

    test('prioritizes AI when AI search is running even if PC was requested or remembered', () => {
        const result = modalActions.openSolverModal({ tool: 'pc' })(
            makeState({ solverTool: 'pc', aiRunning: true }),
        );
        expect(result?.modal?.coldClearMenu).toBe(true);
        expect(result?.modal?.pcFinder).toBe(false);
    });

    test('opens PC Finder automatically when PC search is running and AI is idle', () => {
        const result = modalActions.openSolverModal()(
            makeState({ solverTool: 'ai', pcRunning: true }),
        );
        expect(result?.modal?.pcFinder).toBe(true);
        expect(result?.modal?.coldClearMenu).toBe(false);
    });

    test('a running Cover search opens its tab, after a running PC search and before the remembered tool', () => {
        const cover = modalActions.openSolverModal()(makeState({ solverTool: 'ai', coverRunning: true }));
        expect(cover?.modal).toMatchObject({ coldClearMenu: false, pcFinder: false, coverFinder: true });

        const pc = modalActions.openSolverModal()(
            makeState({ solverTool: 'cover', pcRunning: true, coverRunning: true }),
        );
        expect(pc?.modal).toMatchObject({ coldClearMenu: false, pcFinder: true, coverFinder: false });

        const remembered = modalActions.openSolverModal()(makeState({ solverTool: 'cover' }));
        expect(remembered?.modal).toMatchObject({ coldClearMenu: false, pcFinder: false, coverFinder: true });
    });

    test('opening PC Finder or the AI menu lowers the Cover flag', () => {
        const pc = modalActions.openSolverModal({ tool: 'pc' })(makeState({ solverTool: 'cover', coverOpen: true }));
        expect(pc?.modal).toMatchObject({ pcFinder: true, coverFinder: false });
        const ai = modalActions.openSolverModal({ tool: 'ai' })(makeState({ solverTool: 'cover', coverOpen: true }));
        expect(ai?.modal).toMatchObject({ coldClearMenu: true, coverFinder: false });
    });

    test('explicit tool overrides idle remembered tool and persists solverTool', () => {
        const result = modalActions.openSolverModal({ tool: 'pc' })(
            makeState({ solverTool: 'ai' }),
        );
        expect(result?.modal?.pcFinder).toBe(true);
        expect(result?.editorUi?.solverTool).toBe('pc');
        expect(persistViewSettings).toHaveBeenCalledWith(expect.anything(), { solverTool: 'pc' });
    });

    test('commits a pending COMP mino before the solver reads the page', () => {
        const fixInferencePiece = jest.fn(() => (state: State) => ({
            events: { ...state.events, inferences: [] },
            fumen: { ...state.fumen, committed: true },
        }));
        (actions as any).fixInferencePiece = fixInferencePiece;
        try {
            const state = {
                ...makeState({ solverTool: 'pc' }),
                mode: { screen: Screens.Editor },
                events: { inferences: [0, 1, 2, 3] },
                fumen: { pages: [], currentIndex: 0 },
            } as unknown as State;
            const result = modalActions.openSolverModal()(state);
            expect(fixInferencePiece).toHaveBeenCalledTimes(1);
            expect(result?.events?.inferences).toEqual([]);
            expect(result?.fumen).toMatchObject({ committed: true });
            expect(result?.modal?.pcFinder).toBe(true);

            fixInferencePiece.mockClear();
            modalActions.openSolverModal()({
                ...makeState({ solverTool: 'pc' }),
                mode: { screen: Screens.Editor },
                events: { inferences: [0, 1, 2] },
            } as unknown as State);
            expect(fixInferencePiece).not.toHaveBeenCalled();
        } finally {
            delete (actions as any).fixInferencePiece;
        }
    });

    test('setSolverTool updates solverTool and returns undefined when unchanged', () => {
        const state = makeState({ solverTool: 'ai' });
        expect(modalActions.setSolverTool({ tool: 'ai', persist: false })(state)).toBeUndefined();
        const updated = modalActions.setSolverTool({ tool: 'pc', persist: false })(state);
        expect(updated?.editorUi?.solverTool).toBe('pc');
        expect(persistViewSettings).not.toHaveBeenCalled();
    });
});
