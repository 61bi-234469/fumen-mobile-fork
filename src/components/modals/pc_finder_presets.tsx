import { h } from 'hyperapp';
import {
    currentPcFinderPreset, matchesPcFinderPreset, pcFinderPresetId,
} from '../../lib/pc_finder/presets';
import { defaultPcFinderOptions, PcFinderPreset, PcFinderState, PcFinderUiState } from '../../lib/pc_finder/state';
import { Component } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { presetQueueLabels, SolverPresetRow } from './solver_presets';
import { conditionLabel, solverOptionSummary } from './solver_tabs';

// Named by its content. Everything that differs from the default is in the name, so two presets never look alike
export const pcFinderPresetLabel = (preset: PcFinderPreset): string => {
    const options = { ...defaultPcFinderOptions, ...preset.options };
    const timeLimit = options.condition === 'none' ? 'timeLimitSec' : 'conditionTimeLimitSec';
    return [
        `${options.lines}L`,
        ...presetQueueLabels(preset.queue),
        options.condition !== 'none' ? conditionLabel(options) : '',
        options.findMinimal ? i18n.PcFinder.FindMinimal() : '',
        solverOptionSummary(options, true),
        options.solutionLimit !== defaultPcFinderOptions.solutionLimit
            ? `${i18n.PcFinder.SolutionLimit()} ${options.solutionLimit.toLocaleString('en-US')}` : '',
        options[timeLimit] !== defaultPcFinderOptions[timeLimit] ? i18n.PcFinder.Seconds(options[timeLimit]) : '',
    ].filter(Boolean).join(' · ');
};

export const PcFinderPresets: Component<{
    pcFinder: PcFinderState;
    running: boolean;
    actions: {
        savePcFinderPreset: () => void;
        applyPcFinderPreset: (data: { id: string }) => void;
        deletePcFinderPreset: (data: { id: string }) => void;
        setPcFinderUi: (data: Partial<PcFinderUiState>) => void;
    };
}> = ({ pcFinder, running, actions }) => {
    const { options, input } = pcFinder;
    const current = currentPcFinderPreset(options, input);
    return (
        <SolverPresetRow
            datatests={{
                row: 'pc-finder-presets', save: 'btn-pc-finder-preset-save', edit: 'btn-pc-finder-preset-edit',
            }}
            presets={(pcFinder.presets ?? []).map((preset, index) => ({
                id: pcFinderPresetId(preset),
                datatest: `btn-pc-finder-saved-preset-${index}`,
                label: pcFinderPresetLabel(preset),
                active: matchesPcFinderPreset(preset, options, input),
            }))}
            currentId={current !== null ? pcFinderPresetId(current) : null}
            editing={pcFinder.ui !== undefined && pcFinder.ui.presetsEditing === true}
            running={running}
            onSave={() => actions.savePcFinderPreset()}
            onApply={id => actions.applyPcFinderPreset({ id })}
            onDelete={id => actions.deletePcFinderPreset({ id })}
            onEditing={presetsEditing => actions.setPcFinderUi({ presetsEditing })}/>
    );
};
