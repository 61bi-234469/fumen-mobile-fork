import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

export const queuePanel = style({
    background: '#f5f8fc', border: '1px solid #dbe3ed', borderRadius: px(8), marginTop: px(10), padding: px(10),
});
export const queueTitle = style({ color: '#334155', fontSize: px(13), fontWeight: 700, margin: 0 });
export const queueInput = style({
    boxSizing: 'border-box', fontFamily: 'monospace', fontSize: px(16), height: px(34), width: '100%', margin: '0',
});
export const queueButtons = style({ display: 'flex', flexWrap: 'wrap', gap: px(5), marginTop: px(8) });
export const queueButton = style({
    background: '#fff', border: '1px solid #cbd5e1', borderRadius: px(6), color: '#334155', cursor: 'pointer',
    fontSize: px(13), fontWeight: 600, minHeight: px(32), minWidth: px(30), padding: '0 7px',
});

interface PatternQueueProps {
    tool: 'pc' | 'cover';
    value: string;
    pageQueue: string;
    neededCount: number | null;
    running: boolean;
    helpOpen: boolean;
    toggleHelp: () => void;
    onInput: (value: string) => void;
    onRun?: () => void;
}

export const PatternQueue: Component<PatternQueueProps> = (props, children) => {
    const { tool, value, pageQueue, neededCount, running, helpOpen, toggleHelp, onInput, onRun } = props;
    const pc = tool === 'pc';
    const presets = [{ key: 'p7', token: '*p7' }, { key: 'bag', token: '*!' }];
    if (neededCount !== null && 1 <= neededCount && neededCount < 7) {
        presets.unshift({ key: 'need', token: `*p${neededCount}` });
    }
    if (!pc && neededCount !== 4) presets.push({ key: 'p4', token: '*p4' });
    const append = (token: string) => {
        const trimmed = value.trim();
        onInput(trimmed === '' || trimmed.endsWith(',') ? trimmed + token : `${trimmed},${token}`);
    };
    return (
        <div key="queue-wrap" style={queuePanel}>
            <div style={style({ display: 'flex', alignItems: 'center', justifyContent: 'space-between' })}>
                <span style={queueTitle}>{i18n.PcFinder.Queue()}</span>
                <button type="button" datatest={pc ? 'btn-pc-finder-queue-help' : 'btn-cover-finder-queue-help'}
                        aria-expanded={helpOpen ? 'true' : 'false'} onclick={toggleHelp}
                        style={style({ ...queueButton, color: EDITOR_ACTIVE_COLOR, fontSize: px(12) })}>
                    {`? ${i18n.PcFinder.QueueHelpToggle()}`}
                </button>
            </div>
            <div style={style({
                position: 'relative', marginTop: px(6), background: '#fff', borderRadius: px(6),
                border: '1px solid #cbd5e1', padding: '0 8px',
            })}>
                <input type="text" datatest={pc ? 'input-pc-finder-queue' : 'input-cover-finder-queue'}
                       autocomplete="off" autocapitalize="characters" spellcheck={false}
                       aria-label={i18n.PcFinder.Queue()} placeholder={i18n.PcFinder.QueuePlaceholder()}
                       title={i18n.PcFinder.QueueHelp()} value={value} disabled={running}
                       style={style({ ...queueInput, paddingRight: value !== '' ? px(28) : '0' })}
                       onkeydown={(event: KeyboardEvent) => {
                           if (event.key === 'Enter' && onRun) {
                               event.preventDefault();
                               onRun();
                           }
                       }}
                       oninput={(event: Event) => onInput((event.target as HTMLInputElement).value)}/>
                {value !== '' && !running ? (
                    <button type="button" datatest={pc ? 'btn-pc-finder-queue-clear' : 'btn-cover-finder-queue-clear'}
                            aria-label={i18n.PcFinder.QueueClear()} onclick={() => onInput('')}
                            style={style({
                                ...queueButton, position: 'absolute', right: 0, top: 0,
                                border: 'none', fontSize: px(18),
                            })}>×</button>
                ) : undefined}
            </div>
            {helpOpen ? (
                <div key="help" datatest={pc ? 'pc-finder-queue-help-box' : 'cover-finder-queue-help-box'}
                     style={style({ color: '#475569', fontSize: px(12), marginTop: px(6) })}>
                    {i18n.PcFinder.QueueHelp()}
                </div>
            ) : undefined}
            <div key="presets" style={queueButtons}>
                {pageQueue ? (
                    <button type="button" key="page" disabled={running} style={queueButton}
                            datatest={pc ? 'btn-pc-finder-use-page-queue' : 'btn-cover-finder-use-page-queue'}
                            onclick={() => onInput(pageQueue)}>
                        {i18n.PcFinder.UsePageQueue()}
                    </button>
                ) : undefined}
                {presets.map(({ key, token }) => (
                    <button type="button" key={key} datatest={`btn-${tool}-finder-preset-${key}`}
                            disabled={running} style={queueButton} onclick={() => append(token)}>
                        {token}
                    </button>
                ))}
            </div>
            {children}
        </div>
    );
};
