import { default as i18next } from 'i18next';
import { Piece } from '../../../lib/enums';
import { currentPcFinderPreset } from '../../../lib/pc_finder/presets';
import { defaultPcFinderOptions, PcFinderOptions } from '../../../lib/pc_finder/state';
import { initialSolverQueueInput, SolverQueueInput } from '../../../lib/solver_queue';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { pcFinderPresetLabel } from '../pc_finder_presets';

const label = (options: Partial<PcFinderOptions> = {}, input: Partial<SolverQueueInput> = {}): string => (
    pcFinderPresetLabel(currentPcFinderPreset(
        { ...defaultPcFinderOptions, ...options }, { ...initialSolverQueueInput, ...input },
    )!)
);

describe('pcFinderPresetLabel', () => {
    beforeAll(async () => {
        await i18next.init({
            lng: 'ja',
            resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
        });
    });

    test('shows the lines and the queue, and nothing else for the defaults', () => {
        expect(label()).toBe('4L · *p7');
        expect(label({}, { queueText: '' })).toBe('4L · ページのキュー');
        expect(label({}, { queueFormat: 'slots', quizText: '#Q=[](O)O' })).toBe('4L · 設定のみ');
    });

    test('differs whenever the content differs', () => {
        const labels = [
            label(), label({ lines: 2 }), label({ useHold: false }), label({ use180: false }),
            label({ dropMode: 'hard' }), label({ solutionLimit: 2000 }), label({ findMinimal: true }),
            label({ timeLimitSec: 30 }), label({ condition: 'quad' }), label({ condition: 'b2b' }),
            label({ condition: 'b2b', conditionTimeLimitSec: 600 }), label({ condition: 'tspin' }),
            label({ condition: 'tspin', tspinLines: 2 }), label({ condition: 'tspin', tspinMini: false }),
            label({}, { queueText: '*p6' }), label({}, { queueText: '' }), label({}, { queueFormat: 'slots' }),
            label({}, { holdTouched: true }), label({}, { holdTouched: true, holdPiece: Piece.T }),
        ];
        expect(new Set(labels).size).toBe(labels.length);
    });
});
