import { Piece } from '../../enums';
import { currentPcFinderPreset } from '../../pc_finder/presets';
import { defaultPcFinderOptions } from '../../pc_finder/state';
import { initialSolverQueueInput, SolverQueueInput } from '../../solver_queue';
import {
    coverFinderPresetId, currentCoverFinderPreset, matchesCoverFinderPreset, restoreCoverFinderPresets,
} from '../presets';
import { CoverFinderOptions, CoverFinderPreset, defaultCoverFinderOptions, initialCoverFinderInput } from '../state';

const options = (changes: Partial<CoverFinderOptions> = {}): CoverFinderOptions => ({
    ...defaultCoverFinderOptions, ...changes,
});
const pattern = (queueText: string, changes: Partial<SolverQueueInput> = {}): SolverQueueInput => ({
    ...initialSolverQueueInput, queueText, ...changes,
});
const slots: SolverQueueInput = { ...initialSolverQueueInput, queueFormat: 'slots', quizText: '#Q=[T](I)O' };
const presetOf = (changes: Partial<CoverFinderOptions>, input: SolverQueueInput): CoverFinderPreset => (
    currentCoverFinderPreset(options(changes), input)!
);
const throughStorage = (presets: unknown): CoverFinderPreset[] => (
    restoreCoverFinderPresets(JSON.parse(JSON.stringify(presets)))
);

describe('Cover presets', () => {
    test('hold the options that have an effect together, without the source of the setups', () => {
        const input = { ...initialCoverFinderInput, source: 'multiPage' as const, rangeAll: false, rangeEnd: 3 };
        expect(currentCoverFinderPreset(options({ mirror: 'include' }), input)).toEqual({
            options: {
                useHold: true, use180: true, dropMode: 'soft', mirror: 'include', timeLimitSec: 60, condition: 'none',
            },
            queue: { text: '*p7' },
        });
        expect(presetOf({ condition: 'tspin', tspinLines: 2 }, pattern('*p7')).options)
            .toMatchObject({ tspinLines: 2, tspinMini: true, timeLimitSec: 60 });
        expect(presetOf({ condition: 'b2b' }, slots)).not.toHaveProperty('queue');
    });

    test('allow T-Spin with hard drops only, which PC Finder refuses, but no unreadable pattern', () => {
        const changes = { condition: 'tspin' as const, dropMode: 'hard' as const };
        expect(presetOf(changes, pattern('*p7'))).not.toBeNull();
        expect(currentPcFinderPreset({ ...defaultPcFinderOptions, ...changes }, pattern('*p7'))).toBeNull();
        expect(currentCoverFinderPreset(options(), pattern('*p9'))).toBeNull();
    });

    test('match whatever the options they do not hold say', () => {
        const preset = presetOf({}, pattern('*p7'));
        expect(matchesCoverFinderPreset(preset, options({ tspinLines: 3 }), pattern('*p7'))).toBe(true);
        expect(matchesCoverFinderPreset(preset, options({ mirror: 'include' }), pattern('*p7'))).toBe(false);
        expect(matchesCoverFinderPreset(preset, options(), pattern('*p4'))).toBe(false);
        expect(matchesCoverFinderPreset(presetOf({}, slots), options(), pattern('*p4'))).toBe(true);
    });

    test('read back what was stored and drop what is damaged, repeated or a PC Finder preset', () => {
        const good = [
            presetOf({}, pattern('*p7')),
            presetOf(
                { condition: 'tspin', tspinMini: false, dropMode: 'hard' },
                pattern('[^T]p3', { holdTouched: true, holdPiece: Piece.T }),
            ),
            presetOf({ mirror: 'include', use180: false, timeLimitSec: 300 }, pattern('', { holdTouched: true })),
            presetOf({ useHold: false }, slots),
        ];
        expect(throughStorage([...good, good[0]])).toEqual(good);
        expect(new Set(good.map(coverFinderPresetId)).size).toBe(good.length);

        const [base] = good;
        const damaged = [
            null, {}, { ...base, options: { ...base.options, mirror: 'only' } },
            { ...base, options: { ...base.options, timeLimitSec: 7 } },
            { ...base, options: { ...base.options, tspinLines: 1 } },
            { ...base, options: { ...base.options, lines: 4 } },
            { ...base, queue: { text: '*p9' } },
            currentPcFinderPreset(defaultPcFinderOptions, pattern('*p7')),
        ];
        for (const raw of damaged) {
            expect({ raw, restored: throughStorage([raw]) }).toEqual({ raw, restored: [] });
        }
    });
});
