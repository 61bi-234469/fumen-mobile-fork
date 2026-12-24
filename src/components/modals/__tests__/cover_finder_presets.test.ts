import { default as i18next } from 'i18next';
import { Piece } from '../../../lib/enums';
import { currentCoverFinderPreset } from '../../../lib/cover_finder/presets';
import { CoverFinderOptions, defaultCoverFinderOptions } from '../../../lib/cover_finder/state';
import { initialSolverQueueInput, SolverQueueInput } from '../../../lib/solver_queue';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { coverFinderPresetLabel } from '../cover_finder_presets';

const label = (options: Partial<CoverFinderOptions> = {}, input: Partial<SolverQueueInput> = {}): string => (
    coverFinderPresetLabel(currentCoverFinderPreset(
        { ...defaultCoverFinderOptions, ...options }, { ...initialSolverQueueInput, ...input },
    )!)
);

describe('coverFinderPresetLabel', () => {
    beforeAll(async () => {
        await i18next.init({
            lng: 'ja',
            resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
        });
    });

    test('shows the queue, and nothing else for the defaults', () => {
        expect(label()).toBe('*p7');
        expect(label({}, { queueText: '' })).toBe('ページのキュー');
        expect(label({ mirror: 'include' }, { queueFormat: 'slots' })).toBe('設定のみ · Mirror');
    });

    test('differs whenever the content differs', () => {
        const labels = [
            label(), label({ useHold: false }), label({ use180: false }), label({ dropMode: 'hard' }),
            label({ mirror: 'include' }), label({ timeLimitSec: 30 }), label({ condition: 'quad' }),
            label({ condition: 'b2b' }), label({ condition: 'tspin' }), label({ condition: 'tspin', tspinLines: 2 }),
            label({ condition: 'tspin', tspinMini: false }), label({ condition: 'tspin', dropMode: 'hard' }),
            label({}, { queueText: '*p6' }), label({}, { queueText: '' }), label({}, { queueFormat: 'slots' }),
            label({}, { holdTouched: true }), label({}, { holdTouched: true, holdPiece: Piece.T }),
        ];
        expect(new Set(labels).size).toBe(labels.length);
    });
});
