// The Cover finder's saved search conditions. The source and its page range choose the setups of one document,
// like its boards, so they are not part of a preset
import {
    currentSolverPreset, matchesSolverPreset, restoreSolverPresets, solverPresetId, SolverPresetKind,
} from '../solver_presets';
import { SolverQueueInput } from '../solver_queue';
import { CoverFinderOptions, CoverFinderPreset, normalizeCoverFinderOptions } from './state';

export const coverFinderPresetKind: SolverPresetKind<CoverFinderOptions> = {
    optionKeys: [
        'useHold', 'use180', 'dropMode', 'mirror', 'timeLimitSec', 'condition', 'tspinLines', 'tspinMini',
    ],
    normalizeOptions: normalizeCoverFinderOptions,
    // Nothing to refuse: unlike in PC Finder, a T-spin can be met with hard drops only
    effectiveOptions: ({ useHold, use180, dropMode, mirror, timeLimitSec, condition, tspinLines, tspinMini }) => ({
        useHold, use180, dropMode, mirror, timeLimitSec, condition,
        ...(condition === 'tspin' ? { tspinLines, tspinMini } : {}),
    }),
};

export const currentCoverFinderPreset = (
    options: CoverFinderOptions, input: SolverQueueInput,
): CoverFinderPreset | null => currentSolverPreset(coverFinderPresetKind, options, input);

export const coverFinderPresetId = (preset: CoverFinderPreset): string => (
    solverPresetId(coverFinderPresetKind, preset)
);

export const matchesCoverFinderPreset = (
    preset: CoverFinderPreset, options: CoverFinderOptions, input: SolverQueueInput,
): boolean => matchesSolverPreset(coverFinderPresetKind, preset, options, input);

export const restoreCoverFinderPresets = (stored: unknown[]): CoverFinderPreset[] => (
    restoreSolverPresets(coverFinderPresetKind, stored)
);
