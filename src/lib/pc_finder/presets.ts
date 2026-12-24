// The PC finder's saved search conditions
import {
    currentSolverPreset, matchesSolverPreset, restoreSolverPresets, SOLVER_PRESET_LIMIT, solverPresetId,
    SolverPresetKind,
} from '../solver_presets';
import { SolverQueueInput } from '../solver_queue';
import { parsePcFinderInput } from './pattern';
import { pcFinderConditionBlock } from './plan';
import { normalizePcFinderOptions, PcFinderOptions, PcFinderPreset } from './state';

export const PC_FINDER_PRESET_LIMIT = SOLVER_PRESET_LIMIT;

export const pcFinderPresetKind: SolverPresetKind<PcFinderOptions> = {
    optionKeys: [
        'lines', 'useHold', 'use180', 'dropMode', 'solutionLimit', 'condition', 'findMinimal', 'timeLimitSec',
        'conditionTimeLimitSec', 'tspinLines', 'tspinMini',
    ],
    normalizeOptions: normalizePcFinderOptions,
    effectiveOptions: (options, queue) => {
        if (pcFinderConditionBlock(options) !== null) {
            return null;
        }
        const { lines, useHold, use180, dropMode, solutionLimit, condition } = options;
        return {
            lines, useHold, use180, dropMode, solutionLimit, condition,
            // The minimal set exists only for a pattern
            ...(queue !== undefined && parsePcFinderInput(queue.text).kind === 'pattern'
                ? { findMinimal: options.findMinimal } : {}),
            ...(condition === 'none' ? { timeLimitSec: options.timeLimitSec }
                : { conditionTimeLimitSec: options.conditionTimeLimitSec }),
            ...(condition === 'tspin' ? { tspinLines: options.tspinLines, tspinMini: options.tspinMini } : {}),
        };
    },
};

export const currentPcFinderPreset = (options: PcFinderOptions, input: SolverQueueInput): PcFinderPreset | null => (
    currentSolverPreset(pcFinderPresetKind, options, input)
);

export const pcFinderPresetId = (preset: PcFinderPreset): string => solverPresetId(pcFinderPresetKind, preset);

export const matchesPcFinderPreset = (
    preset: PcFinderPreset, options: PcFinderOptions, input: SolverQueueInput,
): boolean => matchesSolverPreset(pcFinderPresetKind, preset, options, input);

export const restorePcFinderPresets = (stored: unknown[]): PcFinderPreset[] => (
    restoreSolverPresets(pcFinderPresetKind, stored)
);
