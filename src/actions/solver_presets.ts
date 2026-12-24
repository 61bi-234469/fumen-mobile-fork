// Changes to the preset lists PC Finder and Cover keep on this device
import { i18n } from '../locales/keys';
import {
    restoreSolverPresets, SOLVER_PRESET_LIMIT, SolverPreset, solverPresetId, SolverPresetKind,
} from '../lib/solver_presets';
import { showToast } from '../lib/toast';

export interface SolverPresetStore<O> {
    kind: SolverPresetKind<O>;
    // Null when the storage cannot be read
    load: () => unknown[] | null;
    save: (presets: SolverPreset<O>[]) => boolean;
}

/** The stored presets, or null when the storage cannot be read. */
export const loadSolverPresets = <O>(store: SolverPresetStore<O>): SolverPreset<O>[] | null => {
    const stored = store.load();
    return stored === null ? null : restoreSolverPresets(store.kind, stored);
};

// Another tab may have changed the list, so a change always starts from the stored one. Null when it could not be
// stored: the state follows only what is also there next time
const changeSolverPresets = <O>(
    store: SolverPresetStore<O>, change: (presets: SolverPreset<O>[]) => SolverPreset<O>[],
): SolverPreset<O>[] | null => {
    const stored = loadSolverPresets(store);
    const presets = stored !== null ? change(stored) : null;
    if (presets === null || (presets !== stored && !store.save(presets))) {
        showToast(i18n.PcFinder.Preset.SaveFailed());
        return null;
    }
    return presets;
};

/** Adds the preset unless it is there already or the list is full. The list to show, or null on a failure. */
export const addSolverPreset = <O>(store: SolverPresetStore<O>, preset: SolverPreset<O>): SolverPreset<O>[] | null => {
    const id = solverPresetId(store.kind, preset);
    return changeSolverPresets(store, (presets) => {
        if (presets.some(item => solverPresetId(store.kind, item) === id)) {
            return presets;
        }
        if (presets.length >= SOLVER_PRESET_LIMIT) {
            showToast(i18n.PcFinder.Preset.Full(SOLVER_PRESET_LIMIT));
            return presets;
        }
        return presets.concat([preset]);
    });
};

/** Deletes the preset. The list to show, or null on a failure. */
export const removeSolverPreset = <O>(store: SolverPresetStore<O>, id: string): SolverPreset<O>[] | null => (
    changeSolverPresets(store, (presets) => {
        const rest = presets.filter(item => solverPresetId(store.kind, item) !== id);
        return rest.length === presets.length ? presets : rest;
    })
);
