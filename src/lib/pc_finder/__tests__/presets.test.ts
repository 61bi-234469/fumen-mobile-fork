import { Piece } from '../../enums';
import { initialSolverQueueInput, SolverQueueInput } from '../../solver_queue';
import {
    currentPcFinderPreset, matchesPcFinderPreset, PC_FINDER_PRESET_LIMIT, pcFinderPresetId, restorePcFinderPresets,
} from '../presets';
import { defaultPcFinderOptions, PcFinderOptions, PcFinderPreset } from '../state';

const options = (changes: Partial<PcFinderOptions> = {}): PcFinderOptions => ({
    ...defaultPcFinderOptions, ...changes,
});
const pattern = (queueText: string, changes: Partial<SolverQueueInput> = {}): SolverQueueInput => ({
    ...initialSolverQueueInput, queueText, ...changes,
});
const slots: SolverQueueInput = { ...initialSolverQueueInput, queueFormat: 'slots', quizText: '#Q=[T](I)O' };
const presetOf = (changes: Partial<PcFinderOptions>, input: SolverQueueInput): PcFinderPreset => (
    currentPcFinderPreset(options(changes), input)!
);
const throughStorage = (presets: unknown): PcFinderPreset[] => (
    restorePcFinderPresets(JSON.parse(JSON.stringify(presets)))
);

describe('currentPcFinderPreset', () => {
    test('keeps only the options that have an effect together', () => {
        expect(presetOf({}, pattern('*p7'))).toEqual({
            options: {
                lines: 4, useHold: true, use180: true, dropMode: 'soft', solutionLimit: 500, condition: 'none',
                findMinimal: false, timeLimitSec: 60,
            },
            queue: { text: '*p7' },
        });
        const tspin = presetOf({ condition: 'tspin', tspinLines: 2 }, pattern('*p7')).options;
        expect(tspin).toMatchObject({ tspinLines: 2, tspinMini: true, conditionTimeLimitSec: 180 });
        expect(tspin).not.toHaveProperty('timeLimitSec');
        expect(presetOf({ condition: 'b2b' }, pattern('*p7')).options).not.toHaveProperty('tspinLines');
    });

    test('keeps the minimal set option only for a real pattern', () => {
        expect(presetOf({ findMinimal: true }, pattern('*p7')).options.findMinimal).toBe(true);
        for (const input of [pattern('OO'), pattern(''), pattern('#Q=[T](I)O'), slots]) {
            expect(presetOf({ findMinimal: true }, input).options).not.toHaveProperty('findMinimal');
        }
    });

    test('leaves out the queue of the slots and quiz notations, whatever it says', () => {
        expect(presetOf({}, slots)).not.toHaveProperty('queue');
        expect(presetOf({}, { ...slots, queueFormat: 'quiz', quizText: '*p7' })).not.toHaveProperty('queue');
    });

    test('tells an empty hold from following the page, and drops a hold the text overrides', () => {
        expect(presetOf({}, pattern('*p7', { holdTouched: true })).queue).toEqual({ text: '*p7', hold: null });
        expect(presetOf({}, pattern('*p7', { holdTouched: true, holdPiece: Piece.T })).queue)
            .toEqual({ text: '*p7', hold: Piece.T });
        expect(presetOf({}, pattern('#Q=[T](I)O', { holdTouched: true })).queue).toEqual({ text: '#Q=[T](I)O' });
    });

    test('stores a structured queue in its canonical form', () => {
        const preset = presetOf({}, pattern('#Q=[T](I)O; · Hold OFF'));
        expect(preset.queue).toEqual({ text: '#Q=[T](I)O' });
        expect(matchesPcFinderPreset(preset, options(), pattern('#Q=[T](I)O; · Hold OFF'))).toBe(true);
        expect(matchesPcFinderPreset(preset, options(), pattern('#Q=[T](I)O'))).toBe(true);
        expect(currentPcFinderPreset(options(), pattern('#Q=[]()'))).toBeNull();
    });

    test('refuses conditions no board can be searched with', () => {
        expect(currentPcFinderPreset(options(), pattern('*p9'))).toBeNull();
        expect(currentPcFinderPreset(options({ condition: 'tspin', dropMode: 'hard' }), pattern('*p7'))).toBeNull();
        expect(currentPcFinderPreset(options({ condition: 'b2b', dropMode: 'hard' }), pattern('*p7'))).not.toBeNull();
    });

    test('treats a blank queue as an empty one', () => {
        expect(pcFinderPresetId(presetOf({}, pattern('  ')))).toBe(pcFinderPresetId(presetOf({}, pattern(''))));
    });
});

describe('matchesPcFinderPreset', () => {
    test('ignores options the preset does not hold', () => {
        const preset = presetOf({}, pattern('*p7'));
        expect(matchesPcFinderPreset(preset, options({ conditionTimeLimitSec: 600 }), pattern(' *p7 '))).toBe(true);
        expect(matchesPcFinderPreset(preset, options({ timeLimitSec: 600 }), pattern('*p7'))).toBe(false);
        expect(matchesPcFinderPreset(preset, options(), pattern('*p6'))).toBe(false);
        expect(matchesPcFinderPreset(preset, options(), pattern('*p7', { holdTouched: true }))).toBe(false);
        expect(matchesPcFinderPreset(preset, options(), slots)).toBe(false);
    });

    test('compares a preset without a queue by its options in every notation', () => {
        const preset = presetOf({ lines: 2 }, slots);
        expect(matchesPcFinderPreset(preset, options({ lines: 2 }), pattern('*p5'))).toBe(true);
        expect(matchesPcFinderPreset(preset, options({ lines: 2 }), slots)).toBe(true);
        expect(matchesPcFinderPreset(preset, options({ lines: 4 }), slots)).toBe(false);
        // It is still another preset than the one with the queue
        expect(pcFinderPresetId(preset)).not.toBe(pcFinderPresetId(presetOf({ lines: 2 }, pattern(''))));
    });
});

describe('restorePcFinderPresets', () => {
    const good = [
        presetOf({}, pattern('*p7')),
        presetOf(
            { condition: 'tspin', tspinMini: false }, pattern('[^T]p3', { holdTouched: true, holdPiece: Piece.T }),
        ),
        presetOf({ dropMode: 'hard', use180: false }, pattern('', { holdTouched: true })),
        presetOf({ solutionLimit: 2000 }, slots),
    ];

    test('reads back what was stored', () => {
        expect(throughStorage(good)).toEqual(good);
    });

    test('drops damaged presets instead of changing their conditions', () => {
        const [base] = good;
        const { lines, ...withoutLines } = base.options;
        expect(lines).toBe(4);
        const damaged = [
            null, 1, 'x', {}, { options: null },
            { ...base, options: withoutLines },
            { ...base, options: { ...base.options, lines: 99 } },
            { ...base, options: { ...base.options, lines: '4' } },
            { ...base, options: { ...base.options, condition: 'allspin' } },
            { ...base, options: { ...base.options, tspinLines: 1 } },
            { ...base, options: { ...base.options, tspinLines: null } },
            { ...base, options: { ...base.options, allSpin: true } },
            { ...base, queue: null },
            { ...base, queue: { text: 7 } },
            { ...base, queue: { text: '*p9' } },
            { ...base, queue: { text: '*p7', hold: Piece.Gray } },
            { ...base, queue: { text: '*p7', hold: 'T' } },
            { ...base, queue: { text: '*p7', bag: 1 } },
        ];
        // One by one: next to the intact preset, one that got through would be dropped as a repeat
        for (const raw of damaged) {
            expect({ raw, restored: throughStorage([raw]) }).toEqual({ raw, restored: [] });
        }
        expect(throughStorage([...damaged, base])).toEqual([base]);
        expect(throughStorage([{ ...base, name: 'x' }])).toEqual([base]);
    });

    test('drops repeated presets and those over the limit', () => {
        expect(throughStorage([good[0], good[0], good[1]])).toEqual([good[0], good[1]]);
        const many: PcFinderPreset[] = [];
        for (let lines = 1; lines <= 10; lines += 1) {
            many.push(presetOf({ lines }, pattern('*p7')), presetOf({ lines }, pattern('*p6')));
        }
        expect(throughStorage(many)).toEqual(many.slice(0, PC_FINDER_PRESET_LIMIT));
    });
});
