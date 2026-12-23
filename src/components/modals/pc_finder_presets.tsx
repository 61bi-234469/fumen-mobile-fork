import { h } from 'hyperapp';
import {
    currentPcFinderPreset, matchesPcFinderPreset, pcFinderPresetId,
} from '../../lib/pc_finder/presets';
import { defaultPcFinderOptions, PcFinderPreset, PcFinderState, PcFinderUiState } from '../../lib/pc_finder/state';
import { pcFinderPieceLetter } from '../../lib/pc_finder/types';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';
import { conditionLabel, solverOptionSummary } from './solver_tabs';

// Named by its content. Everything that differs from the default is in the name, so two presets never look alike
export const pcFinderPresetLabel = (preset: PcFinderPreset): string => {
    const { queue } = preset;
    const options = { ...defaultPcFinderOptions, ...preset.options };
    const timeLimit = options.condition === 'none' ? 'timeLimitSec' : 'conditionTimeLimitSec';
    return [
        `${options.lines}L`,
        queue === undefined ? i18n.PcFinder.Preset.OptionsOnly()
            : queue.text === '' ? i18n.PcFinder.Preset.PageQueue() : queue.text,
        queue !== undefined && queue.hold !== undefined ? `${i18n.PcFinder.HoldPiece()} ${
            queue.hold === null ? i18n.PcFinder.HoldNone() : pcFinderPieceLetter(queue.hold)}` : '',
        options.condition !== 'none' ? conditionLabel(options) : '',
        options.findMinimal ? i18n.PcFinder.FindMinimal() : '',
        solverOptionSummary(options, true),
        options.solutionLimit !== defaultPcFinderOptions.solutionLimit
            ? `${i18n.PcFinder.SolutionLimit()} ${options.solutionLimit.toLocaleString('en-US')}` : '',
        options[timeLimit] !== defaultPcFinderOptions[timeLimit] ? i18n.PcFinder.Seconds(options[timeLimit]) : '',
    ].filter(Boolean).join(' · ');
};

const linkStyle = (disabled: boolean) => style({
    background: 'none', border: 'none', color: disabled ? '#9ca3af' : EDITOR_ACTIVE_COLOR,
    cursor: disabled ? 'default' : 'pointer', fontSize: px(12), lineHeight: px(26), padding: '0 2px',
});

const chipStyle = (active: boolean, disabled: boolean) => style({
    background: active ? EDITOR_ACTIVE_COLOR : '#f5f5f5',
    border: `solid 1px ${active ? EDITOR_ACTIVE_COLOR : '#d0d0d0'}`,
    borderRadius: px(13),
    color: active ? '#fff' : '#333',
    cursor: disabled ? 'default' : 'pointer',
    fontSize: px(12),
    lineHeight: px(18),
    maxWidth: '100%',
    opacity: disabled ? 0.5 : 1,
    overflowWrap: 'anywhere',
    padding: '3px 10px',
    textAlign: 'left',
});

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
    const presets = pcFinder.presets ?? [];
    const editing = pcFinder.ui !== undefined && pcFinder.ui.presetsEditing === true;
    const current = currentPcFinderPreset(options, input);
    const saved = current !== null && presets.some(preset => pcFinderPresetId(preset) === pcFinderPresetId(current));
    const onclick = (handler: () => void) => (event: MouseEvent) => {
        event.preventDefault();
        handler();
    };
    return (
        <div key="presets" datatest="pc-finder-presets" data-count={`${presets.length}`} role="group"
             aria-label={i18n.PcFinder.Preset.Title()}
             style={style({
                 alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(8),
             })}>
            <span key="title" style={style({ color: '#666', fontSize: px(12) })}>{i18n.PcFinder.Preset.Title()}</span>
            {presets.map((preset, index) => {
                const id = pcFinderPresetId(preset);
                const label = pcFinderPresetLabel(preset);
                const active = !editing && matchesPcFinderPreset(preset, options, input);
                return (
                    <button type="button" key={`preset-${id}`} datatest={`btn-pc-finder-saved-preset-${index}`}
                            disabled={running} aria-pressed={editing ? undefined : active ? 'true' : 'false'}
                            aria-label={editing ? i18n.PcFinder.Preset.Delete(label) : label}
                            style={chipStyle(active, running)}
                            onclick={onclick(() => (
                                editing ? actions.deletePcFinderPreset({ id }) : actions.applyPcFinderPreset({ id })
                            ))}>
                        {editing ? `× ${label}` : label}
                    </button>
                );
            })}
            {!saved && !editing ? (
                <button type="button" key="save" datatest="btn-pc-finder-preset-save"
                        disabled={running || current === null} style={linkStyle(running || current === null)}
                        onclick={onclick(actions.savePcFinderPreset)}>
                    {i18n.PcFinder.Preset.Save()}
                </button>
            ) : undefined as any}
            {0 < presets.length ? (
                <button type="button" key="edit" datatest="btn-pc-finder-preset-edit" disabled={running}
                        style={linkStyle(running)}
                        onclick={onclick(() => actions.setPcFinderUi({ presetsEditing: !editing }))}>
                    {editing ? i18n.PcFinder.Preset.Done() : i18n.PcFinder.Preset.Edit()}
                </button>
            ) : undefined as any}
        </div>
    );
};
