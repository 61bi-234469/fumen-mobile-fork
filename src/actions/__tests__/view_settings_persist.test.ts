/** @jest-environment jsdom */
const mockIsSoldSlearAvailable = jest.fn(() => true);

jest.mock('../../lib/ai_engine', () => ({
    ...jest.requireActual('../../lib/ai_engine'),
    isSoldSlearAvailable: () => mockIsSoldSlearAvailable(),
}));

import { localStorageWrapper } from '../../memento';
import { persistViewSettings } from '../view_settings';

const state = {
    listView: {},
    tree: {},
    editorPanel: {},
    editorUi: {},
    coldClear: { engine: 'coldClear' },
} as any;

describe('persistViewSettings', () => {
    let load: jest.SpyInstance;
    let save: jest.SpyInstance;

    beforeEach(() => {
        load = jest.spyOn(localStorageWrapper, 'loadViewSettings');
        save = jest.spyOn(localStorageWrapper, 'saveViewSettings').mockImplementation(() => undefined);
    });

    afterEach(() => jest.restoreAllMocks());

    test('keeps the saved replay settings with a single read', () => {
        load.mockReturnValue({
            replaySelfPlayer: 'player',
            replayShowOpponent: false,
            replayAnalysisThinkMs: 500,
            replaySoldSlearBudget: 't500',
        });

        persistViewSettings(state);

        expect(load).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith(expect.objectContaining({
            replaySelfPlayer: 'player',
            replayShowOpponent: false,
            replayAnalysisThinkMs: 500,
            replaySoldSlearBudget: 't500',
        }));
    });

    test('prefers overrides, including clearing the player', () => {
        load.mockReturnValue({ replaySelfPlayer: 'player', replayShowOpponent: true });

        persistViewSettings(state, { replaySelfPlayer: null, replayShowOpponent: false });

        expect(save).toHaveBeenCalledWith(expect.objectContaining({
            replaySelfPlayer: null,
            replayShowOpponent: false,
        }));
    });

    test('keeps the engine chosen in another build only where it is unavailable', () => {
        load.mockReturnValue({ aiEngine: 'soldSlear' });

        persistViewSettings(state);
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ aiEngine: 'coldClear' }));

        mockIsSoldSlearAvailable.mockReturnValue(false);
        persistViewSettings(state);
        expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ aiEngine: 'soldSlear' }));
    });

    test('saves the defaults when the saved settings cannot be read', () => {
        load.mockImplementation(() => {
            throw new Error('broken');
        });

        persistViewSettings(state);

        expect(save).toHaveBeenCalledWith(expect.objectContaining({
            replaySelfPlayer: null,
            replayShowOpponent: true,
            replayAnalysisThinkMs: 100,
            replaySoldSlearBudget: 'standard',
        }));
    });
});
