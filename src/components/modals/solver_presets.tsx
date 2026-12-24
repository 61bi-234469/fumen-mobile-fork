import { h } from 'hyperapp';
import { pcFinderPieceLetter } from '../../lib/pc_finder/types';
import { SolverPresetQueue } from '../../lib/solver_presets';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

/** The queue and the initial hold as they appear in the name of a preset. */
export const presetQueueLabels = (queue: SolverPresetQueue | undefined): string[] => [
    queue === undefined ? i18n.PcFinder.Preset.OptionsOnly()
        : queue.text === '' ? i18n.PcFinder.Preset.PageQueue() : queue.text,
    queue !== undefined && queue.hold !== undefined ? `${i18n.PcFinder.HoldPiece()} ${
        queue.hold === null ? i18n.PcFinder.HoldNone() : pcFinderPieceLetter(queue.hold)}` : '',
];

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

interface SolverPresetRowProps {
    datatests: { row: string; save: string; edit: string };
    presets: { id: string; datatest: string; label: string; active: boolean }[];
    // The id of the current conditions; null when they cannot be saved
    currentId: string | null;
    // The presets are being deleted instead of applied
    editing: boolean;
    running: boolean;
    onSave: () => void;
    onApply: (id: string) => void;
    onDelete: (id: string) => void;
    onEditing: (editing: boolean) => void;
}

// The saved conditions of PC Finder and Cover
export const SolverPresetRow: Component<SolverPresetRowProps> = (
    { datatests, presets, currentId, editing, running, onSave, onApply, onDelete, onEditing },
) => {
    const saved = presets.some(({ id }) => id === currentId);
    const onclick = (handler: () => void) => (event: MouseEvent) => {
        event.preventDefault();
        handler();
    };
    return (
        <div key="presets" datatest={datatests.row} data-count={`${presets.length}`} role="group"
             aria-label={i18n.PcFinder.Preset.Title()}
             style={style({
                 alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(6), marginTop: px(8),
             })}>
            <span key="title" style={style({ color: '#666', fontSize: px(12) })}>{i18n.PcFinder.Preset.Title()}</span>
            {presets.map(({ id, datatest, label, active: matches }) => {
                const active = !editing && matches;
                return (
                    <button type="button" key={`preset-${id}`} datatest={datatest}
                            disabled={running} aria-pressed={editing ? undefined : active ? 'true' : 'false'}
                            aria-label={editing ? i18n.PcFinder.Preset.Delete(label) : label}
                            style={chipStyle(active, running)}
                            onclick={onclick(() => (editing ? onDelete(id) : onApply(id)))}>
                        {editing ? `× ${label}` : label}
                    </button>
                );
            })}
            {!saved && !editing ? (
                <button type="button" key="save" datatest={datatests.save}
                        disabled={running || currentId === null} style={linkStyle(running || currentId === null)}
                        onclick={onclick(onSave)}>
                    {i18n.PcFinder.Preset.Save()}
                </button>
            ) : undefined as any}
            {0 < presets.length ? (
                <button type="button" key="edit" datatest={datatests.edit} disabled={running}
                        style={linkStyle(running)}
                        onclick={onclick(() => onEditing(!editing))}>
                    {editing ? i18n.PcFinder.Preset.Done() : i18n.PcFinder.Preset.Edit()}
                </button>
            ) : undefined as any}
        </div>
    );
};
