/** @jest-environment jsdom */

import { localStorageWrapper } from '../memento';

describe('view settings tree operation scope migration', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('migrates the legacy boolean true to subtree', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ buttonDropMovesSubtree: true }));

        expect(localStorageWrapper.loadViewSettings().treeOperationScope).toBe('subtree');
    });

    test('migrates the legacy boolean false to node', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ buttonDropMovesSubtree: false }));

        expect(localStorageWrapper.loadViewSettings().treeOperationScope).toBe('node');
    });

    test('prefers a valid enum value and rejects an invalid value without legacy data', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ treeOperationScope: 'descendants' }));
        expect(localStorageWrapper.loadViewSettings().treeOperationScope).toBe('descendants');

        localStorage.setItem('view-settings@1', JSON.stringify({ treeOperationScope: 'invalid' }));
        expect(localStorageWrapper.loadViewSettings().treeOperationScope).toBeUndefined();
    });

    test('saves the enum under the new key only', () => {
        localStorageWrapper.saveViewSettings({
            trimTopBlank: false,
            shortenUrls: false,
            exportShowPageNumbers: true,
            exportShowComments: false,
            exportImageOptionsOpen: true,
            exportOtherSitesOpen: false,
            imagePreviewOptionsOpen: true,
            treeOperationScope: 'descendants',
            grayAfterLineClear: false,
            editorSidePanel: false,
            editorSidePanelTab: 'list',
            editorSidePanelWidth: null,
            pieceLayout: 'play',
            queueInputMode: 'quiz',
            solverTool: 'pc',
            coldClearTopBranchCount: 3,
            coldClearHoldAllowed: true,
            coldClearSpeculate: true,
            coldClearNextLimit: null,
            coldClearWeightsPreset: 0,
            coldClearThinkMs: 1000,
            coldClearInputGuideEnabled: true,
            aiEngine: 'soldSlear',
            soldSlearBudget: 't500',
            replaySelfPlayer: null,
            replayShowOpponent: true,
            replayAnalysisThinkMs: 100,
            replaySoldSlearBudget: 'standard',
            pcFinderLines: 6,
            pcFinderUseHold: false,
            pcFinderUse180: false,
            pcFinderDropMode: 'hard',
            pcFinderSolutionLimit: 2000,
            pcFinderFindMinimal: true,
            pcFinderTimeLimitSec: 120,
            pcFinderCondition: 'b2b',
            pcFinderTspinLines: 2,
            pcFinderTspinMini: false,
            pcFinderConditionTimeLimitSec: 600,
            coverFinderUseHold: false,
            coverFinderUse180: false,
            coverFinderDropMode: 'hard',
            coverFinderMirror: 'include',
            coverFinderTimeLimitSec: 30,
            coverFinderCondition: 'tspin',
            coverFinderTspinLines: 3,
            coverFinderTspinMini: false,
        });

        const saved = JSON.parse(localStorage.getItem('view-settings@1')!);
        expect(saved.treeOperationScope).toBe('descendants');
        expect(saved.exportImageOptionsOpen).toBe(true);
        expect(saved.exportOtherSitesOpen).toBe(false);
        expect(saved.imagePreviewOptionsOpen).toBe(true);
        expect(saved.listViewMenuTab).toBeUndefined();
        expect(saved.exportShowPageNumbers).toBe(true);
        expect(saved.exportShowComments).toBe(false);
        expect(saved.pieceLayout).toBe('play');
        expect(saved.queueInputMode).toBe('quiz');
        expect(saved.solverTool).toBe('pc');
        expect(saved.coldClearInputGuideEnabled).toBe(true);
        expect(saved.aiEngine).toBe('soldSlear');
        expect(saved.soldSlearBudget).toBe('t500');
        expect(saved.replaySoldSlearBudget).toBe('standard');
        expect(saved.buttonDropMovesSubtree).toBeUndefined();
        expect(localStorageWrapper.loadViewSettings().pieceLayout).toBe('play');
        expect(localStorageWrapper.loadViewSettings().queueInputMode).toBe('quiz');
        expect(localStorageWrapper.loadViewSettings().solverTool).toBe('pc');
        expect(localStorageWrapper.loadViewSettings()).toMatchObject({
            pcFinderLines: 6,
            pcFinderUseHold: false,
            pcFinderUse180: false,
            pcFinderDropMode: 'hard',
            pcFinderSolutionLimit: 2000,
            pcFinderFindMinimal: true,
            pcFinderTimeLimitSec: 120,
            pcFinderCondition: 'b2b',
            pcFinderTspinLines: 2,
            pcFinderTspinMini: false,
            pcFinderConditionTimeLimitSec: 600,
            coverFinderUseHold: false,
            coverFinderUse180: false,
            coverFinderDropMode: 'hard',
            coverFinderMirror: 'include',
            coverFinderTimeLimitSec: 30,
            coverFinderCondition: 'tspin',
            coverFinderTspinLines: 3,
            coverFinderTspinMini: false,
        });
    });

    test('keeps the Cover tool and drops Cover options of the wrong type', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            solverTool: 'cover', coverFinderUseHold: 1, coverFinderUse180: 'no', coverFinderDropMode: 'fast',
            coverFinderMirror: 'both', coverFinderTimeLimitSec: '60',
            coverFinderCondition: 'allspin', coverFinderTspinLines: '2', coverFinderTspinMini: 0,
        }));
        const loaded = localStorageWrapper.loadViewSettings();
        expect(loaded.solverTool).toBe('cover');
        expect(loaded.coverFinderUseHold).toBeUndefined();
        expect(loaded.coverFinderUse180).toBeUndefined();
        expect(loaded.coverFinderDropMode).toBeUndefined();
        expect(loaded.coverFinderMirror).toBeUndefined();
        expect(loaded.coverFinderTimeLimitSec).toBeUndefined();
        expect(loaded.coverFinderCondition).toBeUndefined();
        expect(loaded.coverFinderTspinLines).toBeUndefined();
        expect(loaded.coverFinderTspinMini).toBeUndefined();
    });

    test('reads the dropped Mirror Only as Mirror On', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ coverFinderMirror: 'only' }));
        expect(localStorageWrapper.loadViewSettings().coverFinderMirror).toBe('include');
    });

    test('drops PC finder options of the wrong type so the defaults stay in effect', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            pcFinderLines: '4', pcFinderUseHold: 1, pcFinderUse180: 'yes', pcFinderDropMode: 'fast',
            pcFinderSolutionLimit: null, pcFinderTimeLimitSec: '60',
            pcFinderCondition: 'perfect', pcFinderTspinLines: '2', pcFinderTspinMini: 0,
            pcFinderConditionTimeLimitSec: true,
        }));
        const loaded = localStorageWrapper.loadViewSettings();
        expect(loaded.pcFinderLines).toBeUndefined();
        expect(loaded.pcFinderUseHold).toBeUndefined();
        expect(loaded.pcFinderUse180).toBeUndefined();
        expect(loaded.pcFinderDropMode).toBeUndefined();
        expect(loaded.pcFinderSolutionLimit).toBeUndefined();
        expect(loaded.pcFinderTimeLimitSec).toBeUndefined();
        expect(loaded.pcFinderCondition).toBeUndefined();
        expect(loaded.pcFinderTspinLines).toBeUndefined();
        expect(loaded.pcFinderTspinMini).toBeUndefined();
        expect(loaded.pcFinderConditionTimeLimitSec).toBeUndefined();
    });

    test('drops the removed All-Spin condition saved by an older build', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            pcFinderCondition: 'allspin', pcFinderAllspinExcludeT: true,
        }));
        const loaded = localStorageWrapper.loadViewSettings() as any;
        expect(loaded.pcFinderCondition).toBeUndefined();
        expect(loaded.pcFinderAllspinExcludeT).toBeUndefined();
    });

    test('loads engine and budget settings as strings and drops non-string values', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            aiEngine: 'soldSlear', soldSlearBudget: 't200', replaySoldSlearBudget: 'standard',
        }));
        const loaded = localStorageWrapper.loadViewSettings();
        expect(loaded.aiEngine).toBe('soldSlear');
        expect(loaded.soldSlearBudget).toBe('t200');
        expect(loaded.replaySoldSlearBudget).toBe('standard');

        localStorage.setItem('view-settings@1', JSON.stringify({ aiEngine: 1, soldSlearBudget: null }));
        expect(localStorageWrapper.loadViewSettings().aiEngine).toBeUndefined();
        expect(localStorageWrapper.loadViewSettings().soldSlearBudget).toBeUndefined();
    });

    // FR-34: 相手盤面の表示可否
    test('saves and restores the opponent board visibility', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ replayShowOpponent: false }));
        expect(localStorageWrapper.loadViewSettings().replayShowOpponent).toBe(false);

        localStorage.setItem('view-settings@1', JSON.stringify({ replayShowOpponent: true }));
        expect(localStorageWrapper.loadViewSettings().replayShowOpponent).toBe(true);
    });

    test('rejects a non-boolean opponent visibility so the default stays in effect', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ replayShowOpponent: 'yes' }));
        expect(localStorageWrapper.loadViewSettings().replayShowOpponent).toBeUndefined();

        localStorage.setItem('view-settings@1', JSON.stringify({}));
        expect(localStorageWrapper.loadViewSettings().replayShowOpponent).toBeUndefined();
    });

    test('ignores the removed garbage visibility setting while preserving known settings', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            replayShowGarbage: false,
            replayShowOpponent: false,
        }));
        const loaded = localStorageWrapper.loadViewSettings();
        expect(loaded.replayShowOpponent).toBe(false);
        expect((loaded as any).replayShowGarbage).toBeUndefined();
    });

    test('loads a valid PIECE layout and rejects anything else', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ pieceLayout: 'select' }));
        expect(localStorageWrapper.loadViewSettings().pieceLayout).toBe('select');

        localStorage.setItem('view-settings@1', JSON.stringify({ pieceLayout: 'queue' }));
        expect(localStorageWrapper.loadViewSettings().pieceLayout).toBeUndefined();

        localStorage.setItem('view-settings@1', JSON.stringify({}));
        expect(localStorageWrapper.loadViewSettings().pieceLayout).toBeUndefined();
    });

    test('loads the export collapsible states as booleans and ignores the old tab key', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            exportImageOptionsOpen: true,
            exportOtherSitesOpen: 'yes',
            imagePreviewOptionsOpen: true,
            listViewMenuTab: 'import',
        }));
        const loaded = localStorageWrapper.loadViewSettings() as any;
        expect(loaded.exportImageOptionsOpen).toBe(true);
        expect(loaded.exportOtherSitesOpen).toBeUndefined();
        expect(loaded.imagePreviewOptionsOpen).toBe(true);
        expect(loaded.listViewMenuTab).toBeUndefined();
    });

    test('loads a boolean INPUT AI guide preference and rejects other values', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ coldClearInputGuideEnabled: true }));
        expect(localStorageWrapper.loadViewSettings().coldClearInputGuideEnabled).toBe(true);

        localStorage.setItem('view-settings@1', JSON.stringify({ coldClearInputGuideEnabled: 'yes' }));
        expect(localStorageWrapper.loadViewSettings().coldClearInputGuideEnabled).toBeUndefined();
    });

    test('loads boolean image export visibility settings and rejects other values', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({
            exportShowPageNumbers: false,
            exportShowComments: true,
        }));
        expect(localStorageWrapper.loadViewSettings().exportShowPageNumbers).toBe(false);
        expect(localStorageWrapper.loadViewSettings().exportShowComments).toBe(true);

        localStorage.setItem('view-settings@1', JSON.stringify({
            exportShowPageNumbers: 'no',
            exportShowComments: 1,
        }));
        expect(localStorageWrapper.loadViewSettings().exportShowPageNumbers).toBeUndefined();
        expect(localStorageWrapper.loadViewSettings().exportShowComments).toBeUndefined();
    });

    test('loads a valid queue input mode and rejects anything else', () => {
        localStorage.setItem('view-settings@1', JSON.stringify({ queueInputMode: 'quiz' }));
        expect(localStorageWrapper.loadViewSettings().queueInputMode).toBe('quiz');

        localStorage.setItem('view-settings@1', JSON.stringify({ queueInputMode: 'slots' }));
        expect(localStorageWrapper.loadViewSettings().queueInputMode).toBe('slots');

        localStorage.setItem('view-settings@1', JSON.stringify({ queueInputMode: 'invalid' }));
        expect(localStorageWrapper.loadViewSettings().queueInputMode).toBeUndefined();
    });
});

describe.each([
    ['pc-finder-presets@1', localStorageWrapper.loadPcFinderPresets, localStorageWrapper.savePcFinderPresets],
    ['cover-finder-presets@1', localStorageWrapper.loadCoverFinderPresets, localStorageWrapper.saveCoverFinderPresets],
] as [string, () => unknown[] | null, (presets: any[]) => boolean][])('solver presets at %s', (key, load, save) => {
    const presets = [{ options: { useHold: false }, queue: { text: '*p7' } }];

    beforeEach(() => localStorage.clear());
    afterEach(() => jest.restoreAllMocks());

    test('live under their own key, out of reach of builds that rewrite the view settings', () => {
        expect(save(presets)).toBe(true);
        localStorageWrapper.saveViewSettings({} as any);

        expect(load()).toEqual(presets);
        expect(localStorage.getItem('view-settings@1')).toBe('{}');
        expect(Object.keys(localStorage).sort()).toEqual([key, 'view-settings@1']);
    });

    test('are an empty list when missing or damaged, and null when the storage cannot be read', () => {
        expect(load()).toEqual([]);
        for (const damaged of ['{', 'null', '{"a":1}']) {
            localStorage.setItem(key, damaged);
            expect(load()).toEqual([]);
        }
        jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(load()).toBeNull();
    });

    test('report a write that failed', () => {
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('quota');
        });
        expect(save(presets)).toBe(false);
    });
});
