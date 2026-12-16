/** @jest-environment jsdom */

jest.mock('../../actions', () => ({ actions: {}, main: {} }));
jest.mock('../cold_clear', () => ({
    coldClearActions: {
        seedQueuePreviewFromSpawnedPiece: () => () => undefined,
    },
}));
jest.mock('../view_settings', () => ({
    persistViewSettings: jest.fn(),
}));
jest.mock('../../lib/image_preview_resources', () => ({ revokeImagePreviewResources: jest.fn() }));
jest.mock('../../lib/image_import_resources', () => ({ revokeImageImportResources: jest.fn() }));

import { modalActions } from '../modal';
import { initialPcFinderState } from '../../lib/pc_finder/state';
import type { State } from '../../states';
import { persistViewSettings } from '../view_settings';

const makeState = (overrides: {
    solverTool?: 'ai' | 'pc';
    aiRunning?: boolean;
    pcRunning?: boolean;
} = {}): State => ({
    pageStrip: { open: false },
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

    test('explicit tool overrides idle remembered tool and persists solverTool', () => {
        const result = modalActions.openSolverModal({ tool: 'pc' })(
            makeState({ solverTool: 'ai' }),
        );
        expect(result?.modal?.pcFinder).toBe(true);
        expect(result?.editorUi?.solverTool).toBe('pc');
        expect(persistViewSettings).toHaveBeenCalledWith(expect.anything(), { solverTool: 'pc' });
    });

    test('setSolverTool updates solverTool and returns undefined when unchanged', () => {
        const state = makeState({ solverTool: 'ai' });
        expect(modalActions.setSolverTool({ tool: 'ai', persist: false })(state)).toBeUndefined();
        const updated = modalActions.setSolverTool({ tool: 'pc', persist: false })(state);
        expect(updated?.editorUi?.solverTool).toBe('pc');
        expect(persistViewSettings).not.toHaveBeenCalled();
    });
});
