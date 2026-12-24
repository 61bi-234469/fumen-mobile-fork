import { h } from 'hyperapp';
import {
    coverFinderPresetId, currentCoverFinderPreset, matchesCoverFinderPreset,
} from '../../lib/cover_finder/presets';
import {
    CoverFinderPreset, CoverFinderState, CoverUiState, defaultCoverFinderOptions,
} from '../../lib/cover_finder/state';
import { Component } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { presetQueueLabels, SolverPresetRow } from './solver_presets';
import { conditionLabel, solverOptionSummary } from './solver_tabs';

// Named by its content, as the PC Finder presets are
export const coverFinderPresetLabel = (preset: CoverFinderPreset): string => {
    const options = { ...defaultCoverFinderOptions, ...preset.options };
    return [
        ...presetQueueLabels(preset.queue),
        options.condition !== 'none' ? conditionLabel(options) : '',
        options.mirror !== 'off' ? i18n.CoverFinder.Mirror.Label() : '',
        solverOptionSummary(options, true),
        options.timeLimitSec !== defaultCoverFinderOptions.timeLimitSec
            ? i18n.PcFinder.Seconds(options.timeLimitSec) : '',
    ].filter(Boolean).join(' · ');
};

export const CoverFinderPresets: Component<{
    coverFinder: CoverFinderState;
    running: boolean;
    actions: {
        saveCoverFinderPreset: () => void;
        applyCoverFinderPreset: (data: { id: string }) => void;
        deleteCoverFinderPreset: (data: { id: string }) => void;
        setCoverFinderUi: (data: Partial<CoverUiState>) => void;
    };
}> = ({ coverFinder, running, actions }) => {
    const { options, input } = coverFinder;
    const current = currentCoverFinderPreset(options, input);
    return (
        <SolverPresetRow
            datatests={{
                row: 'cover-finder-presets', save: 'btn-cover-finder-preset-save',
                edit: 'btn-cover-finder-preset-edit',
            }}
            presets={(coverFinder.presets ?? []).map((preset, index) => ({
                id: coverFinderPresetId(preset),
                datatest: `btn-cover-finder-saved-preset-${index}`,
                label: coverFinderPresetLabel(preset),
                active: matchesCoverFinderPreset(preset, options, input),
            }))}
            currentId={current !== null ? coverFinderPresetId(current) : null}
            editing={coverFinder.ui !== undefined && coverFinder.ui.presetsEditing === true}
            running={running}
            onSave={() => actions.saveCoverFinderPreset()}
            onApply={id => actions.applyCoverFinderPreset({ id })}
            onDelete={id => actions.deleteCoverFinderPreset({ id })}
            onEditing={presetsEditing => actions.setCoverFinderUi({ presetsEditing })}/>
    );
};
