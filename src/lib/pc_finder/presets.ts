// Search conditions saved on this device. An option the other ones switch off (such as the T-spin details without
// that condition) is left out, so applying a preset never changes a value the panel does not show.
import { Piece } from '../enums';
import { formatQuizQueueText, PIECE_QUEUE_ORDER } from '../piece_queue';
import { queueFormatOf, SolverQueueInput } from '../solver_queue';
import { parsePcFinderInput } from './pattern';
import { pcFinderConditionBlock } from './plan';
import { normalizePcFinderOptions, PcFinderOptions, PcFinderPreset, PcFinderPresetQueue } from './state';

export const PC_FINDER_PRESET_LIMIT = 12;

const queueOf = (input: SolverQueueInput): PcFinderPresetQueue | undefined | 'invalid' => {
    // Slots and quiz hold the queue of one position; only the options are worth keeping
    if (queueFormatOf(input) !== 'pattern') {
        return undefined;
    }
    const text = input.queueText.trim();
    const parsed = parsePcFinderInput(text);
    if (parsed.kind === 'error') {
        return 'invalid';
    }
    if (parsed.kind === 'fixed' && parsed.holdFromInput) {
        // The canonical form: the parser ignores whatever follows the queue. An empty one can never run
        const quiz = formatQuizQueueText(parsed.hold, parsed.draws[0] ?? null, parsed.draws.slice(1));
        return quiz === '' ? 'invalid' : { text: quiz };
    }
    return input.holdTouched ? { text, hold: input.holdPiece } : { text };
};

/** The current conditions as a preset, or null when no board could be searched with them. */
export const currentPcFinderPreset = (options: PcFinderOptions, input: SolverQueueInput): PcFinderPreset | null => {
    const queue = queueOf(input);
    if (queue === 'invalid' || pcFinderConditionBlock(options) !== null) {
        return null;
    }
    const { lines, useHold, use180, dropMode, solutionLimit, condition } = options;
    return {
        options: {
            lines, useHold, use180, dropMode, solutionLimit, condition,
            // The minimal set exists only for a pattern
            ...(queue !== undefined && parsePcFinderInput(queue.text).kind === 'pattern'
                ? { findMinimal: options.findMinimal } : {}),
            ...(condition === 'none' ? { timeLimitSec: options.timeLimitSec }
                : { conditionTimeLimitSec: options.conditionTimeLimitSec }),
            ...(condition === 'tspin' ? { tspinLines: options.tspinLines, tspinMini: options.tspinMini } : {}),
        },
        ...(queue !== undefined ? { queue } : {}),
    };
};

const OPTION_KEYS: (keyof PcFinderOptions)[] = [
    'lines', 'useHold', 'use180', 'dropMode', 'solutionLimit', 'condition', 'findMinimal', 'timeLimitSec',
    'conditionTimeLimitSec', 'tspinLines', 'tspinMini',
];

// No hold (follow the page) differs from an empty one
const queueKeyOf = (queue: PcFinderPresetQueue | undefined): unknown => (
    queue === undefined ? null : [queue.text, queue.hold === undefined ? 'page' : queue.hold]
);

/** Two presets with the same content have the same id. */
export const pcFinderPresetId = (preset: PcFinderPreset): string => (
    JSON.stringify([...OPTION_KEYS.map(key => preset.options[key] ?? null), queueKeyOf(preset.queue)])
);

/** Whether applying the preset would change nothing. One without a queue is compared by its options only. */
export const matchesPcFinderPreset = (
    preset: PcFinderPreset, options: PcFinderOptions, input: SolverQueueInput,
): boolean => {
    if (OPTION_KEYS.some(key => preset.options[key] !== undefined && preset.options[key] !== options[key])) {
        return false;
    }
    if (preset.queue === undefined) {
        return true;
    }
    const queue = queueOf(input);
    return queue !== undefined && queue !== 'invalid'
        && JSON.stringify(queueKeyOf(queue)) === JSON.stringify(queueKeyOf(preset.queue));
};

const isObject = (value: any): boolean => value !== null && typeof value === 'object';

// Rebuilds the preset from the stored values. A value that had to be changed on the way means the stored one
// is damaged or unknown to this version: null, rather than a preset that searches for something else
const restorePreset = (raw: any): PcFinderPreset | null => {
    if (!isObject(raw) || !isObject(raw.options)) {
        return null;
    }
    const { queue } = raw;
    if (queue !== undefined && (!isObject(queue) || typeof queue.text !== 'string'
        || !(queue.hold === undefined || queue.hold === null || PIECE_QUEUE_ORDER.includes(queue.hold)))) {
        return null;
    }
    const preset = currentPcFinderPreset(normalizePcFinderOptions(raw.options), {
        queueText: queue !== undefined ? queue.text : '',
        queueFormat: queue !== undefined ? 'pattern' : 'slots',
        holdPiece: (queue !== undefined ? queue.hold ?? null : null) as Piece | null,
        holdTouched: queue !== undefined && queue.hold !== undefined,
    });
    // With equal ids, an equal number of keys means the stored options and queue hold nothing else. Anything
    // beside those two does not change the search and is ignored
    return preset !== null && pcFinderPresetId(preset) === pcFinderPresetId(raw)
        && Object.keys(preset.options).length === Object.keys(raw.options).length
        && Object.keys(preset.queue ?? {}).length === Object.keys(queue ?? {}).length ? preset : null;
};

/** Reads stored presets, dropping the damaged, the repeated and those over the limit. */
export const restorePcFinderPresets = (stored: unknown[]): PcFinderPreset[] => {
    const byId = new Map<string, PcFinderPreset>();
    for (const raw of stored) {
        const preset = restorePreset(raw);
        if (preset !== null && !byId.has(pcFinderPresetId(preset))) {
            byId.set(pcFinderPresetId(preset), preset);
        }
    }
    return Array.from(byId.values()).slice(0, PC_FINDER_PRESET_LIMIT);
};
