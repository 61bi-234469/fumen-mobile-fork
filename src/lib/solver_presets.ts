// Search conditions of the SOLVE tools saved on this device. What PC Finder and Cover share: each tool says which
// options a preset holds (see pc_finder/presets.ts and cover_finder/presets.ts).
import { Piece } from './enums';
import { parsePcFinderInput } from './pc_finder/pattern';
import { formatQuizQueueText, PIECE_QUEUE_ORDER } from './piece_queue';
import { queueFormatOf, SolverQueueInput } from './solver_queue';

export const SOLVER_PRESET_LIMIT = 12;

export interface SolverPresetQueue {
    // Pattern text; empty means the page queue
    text: string;
    // Left out: follows the page's hold
    hold?: Piece | null;
}

export interface SolverPreset<O> {
    // Only the options that have an effect together
    options: Partial<O>;
    // Left out: the queue stays as it is
    queue?: SolverPresetQueue;
}

export interface SolverPresetKind<O> {
    // Every option a preset can hold
    optionKeys: (keyof O)[];
    normalizeOptions: (options: Partial<O>) => O;
    // The options that have an effect together with this queue, or null when no board could be searched with them.
    // An option the other ones switch off (such as the T-spin details without that condition) is left out, so
    // applying a preset never changes a value the panel does not show
    effectiveOptions: (options: O, queue: SolverPresetQueue | undefined) => Partial<O> | null;
}

const queueOf = (input: SolverQueueInput): SolverPresetQueue | undefined | 'invalid' => {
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
export const currentSolverPreset = <O>(
    kind: SolverPresetKind<O>, options: O, input: SolverQueueInput,
): SolverPreset<O> | null => {
    const queue = queueOf(input);
    if (queue === 'invalid') {
        return null;
    }
    const effective = kind.effectiveOptions(options, queue);
    if (effective === null) {
        return null;
    }
    return { options: effective, ...(queue !== undefined ? { queue } : {}) };
};

// No hold (follow the page) differs from an empty one
const queueKeyOf = (queue: SolverPresetQueue | undefined): unknown => (
    queue === undefined ? null : [queue.text, queue.hold === undefined ? 'page' : queue.hold]
);

/** Two presets with the same content have the same id. */
export const solverPresetId = <O>(kind: SolverPresetKind<O>, preset: SolverPreset<O>): string => (
    JSON.stringify([...kind.optionKeys.map(key => preset.options[key] ?? null), queueKeyOf(preset.queue)])
);

/** Whether applying the preset would change nothing. One without a queue is compared by its options only. */
export const matchesSolverPreset = <O>(
    kind: SolverPresetKind<O>, preset: SolverPreset<O>, options: O, input: SolverQueueInput,
): boolean => {
    if (kind.optionKeys.some(key => preset.options[key] !== undefined && preset.options[key] !== options[key])) {
        return false;
    }
    if (preset.queue === undefined) {
        return true;
    }
    const queue = queueOf(input);
    return queue !== undefined && queue !== 'invalid'
        && JSON.stringify(queueKeyOf(queue)) === JSON.stringify(queueKeyOf(preset.queue));
};

/** The input with the preset's queue as the pattern; the text of the other notations is kept. */
export const withPresetQueue = <I extends SolverQueueInput>(input: I, queue: SolverPresetQueue): I => ({
    ...input,
    queueFormat: 'pattern',
    queueText: queue.text,
    holdPiece: queue.hold ?? null,
    holdTouched: queue.hold !== undefined,
});

const isObject = (value: any): boolean => value !== null && typeof value === 'object';

// Rebuilds the preset from the stored values. A value that had to be changed on the way means the stored one
// is damaged or unknown to this version: null, rather than a preset that searches for something else
const restorePreset = <O>(kind: SolverPresetKind<O>, raw: any): SolverPreset<O> | null => {
    if (!isObject(raw) || !isObject(raw.options)) {
        return null;
    }
    const { queue } = raw;
    if (queue !== undefined && (!isObject(queue) || typeof queue.text !== 'string'
        || !(queue.hold === undefined || queue.hold === null || PIECE_QUEUE_ORDER.includes(queue.hold)))) {
        return null;
    }
    const preset = currentSolverPreset(kind, kind.normalizeOptions(raw.options), {
        queueText: queue !== undefined ? queue.text : '',
        queueFormat: queue !== undefined ? 'pattern' : 'slots',
        holdPiece: (queue !== undefined ? queue.hold ?? null : null) as Piece | null,
        holdTouched: queue !== undefined && queue.hold !== undefined,
    });
    // With equal ids, an equal number of keys means the stored options and queue hold nothing else. Anything
    // beside those two does not change the search and is ignored
    return preset !== null && solverPresetId(kind, preset) === solverPresetId(kind, raw)
        && Object.keys(preset.options).length === Object.keys(raw.options).length
        && Object.keys(preset.queue ?? {}).length === Object.keys(queue ?? {}).length ? preset : null;
};

/** Reads stored presets, dropping the damaged, the repeated and those over the limit. */
export const restoreSolverPresets = <O>(kind: SolverPresetKind<O>, stored: unknown[]): SolverPreset<O>[] => {
    const byId = new Map<string, SolverPreset<O>>();
    for (const raw of stored) {
        const preset = restorePreset(kind, raw);
        if (preset !== null && !byId.has(solverPresetId(kind, preset))) {
            byId.set(solverPresetId(kind, preset), preset);
        }
    }
    return Array.from(byId.values()).slice(0, SOLVER_PRESET_LIMIT);
};
