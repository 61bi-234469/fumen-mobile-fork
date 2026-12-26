import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { FinderSelectMode, PcFinderConditionKind, PcFinderOptions } from '../../lib/pc_finder/state';
import { SolverTool } from '../../states';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

export const WIDE_LAYOUT_MIN_WIDTH = 820;
export const selectStyle = style({ display: 'block', fontSize: px(13), height: px(30), margin: '0', width: 'auto' });

export const solverOptionSummary = (
    options: { useHold: boolean; use180: boolean; dropMode: string }, supports180: boolean,
): string => [
    !options.useHold ? i18n.Solver.HoldOff() : '',
    supports180 && !options.use180 ? i18n.Solver.RotationOff() : '',
    options.dropMode === 'hard' ? i18n.PcFinder.HardDropOnly() : '',
].filter(Boolean).join(' · ');

export const conditionName = (kind: PcFinderConditionKind): string => {
    switch (kind) {
    case 'tspin': return i18n.PcFinder.Condition.TSpin();
    case 'quad': return i18n.PcFinder.Condition.Quad();
    case 'b2b': return i18n.PcFinder.Condition.B2b();
    default: return i18n.PcFinder.Condition.None();
    }
};

export const TSPIN_LINE_NAMES = ['', 'TSS', 'TSD', 'TST'];

// The condition with its details, as the result shows what it was computed for. Cover shares these
export const conditionLabel = (options: Pick<PcFinderOptions, 'condition' | 'tspinLines' | 'tspinMini'>): string => {
    const name = conditionName(options.condition);
    if (options.condition === 'tspin') {
        const { Condition } = i18n.PcFinder;
        const lines = options.tspinLines === 0 ? Condition.AnyLines() : TSPIN_LINE_NAMES[options.tspinLines];
        const mini = options.tspinMini ? Condition.MiniIncluded() : Condition.MiniExcluded();
        return `${name} (${lines}, ${mini})`;
    }
    return name;
};

interface SolverTabsProps {
    active: SolverTool;
    // Whether each tool has a search running; the AI one also locks switching
    running: { [tool in SolverTool]: boolean };
    onSelect: (tool: SolverTool) => void;
}

const TOOLS: SolverTool[] = ['ai', 'pc', 'cover'];

const labelOf = (tool: SolverTool): string => {
    switch (tool) {
    case 'ai': return i18n.Solver.Tabs.Ai();
    case 'pc': return i18n.Solver.Tabs.Pc();
    default: return i18n.Solver.Tabs.Cover();
    }
};

// One line saying what the tool does, so the unrelated tools are told apart at a glance.
const captionOf = (tool: SolverTool): string => {
    switch (tool) {
    case 'ai': return i18n.Solver.Tabs.AiCaption();
    case 'pc': return i18n.Solver.Tabs.PcCaption();
    default: return i18n.Solver.Tabs.CoverCaption();
    }
};

const MODAL_DATATEST: { [tool in SolverTool]: string } = {
    ai: 'mdl-cold-clear-menu',
    pc: 'mdl-pc-finder',
    cover: 'mdl-cover-finder',
};

declare const M: any;

interface SolverModalProps {
    active: SolverTool;
    aiRunning: boolean;
    onClose: () => void;
}

// Hyperapp keeps this element mounted across tabs. Refresh the dismiss handler
// so Escape and backdrop clicks always close the active tool.
export const SolverModal: Component<SolverModalProps> = (props, children) => {
    const sync = (element: HTMLDivElement) => {
        const modal = M.Modal.getInstance(element);
        modal.options.dismissible = !props.aiRunning;
        modal.options.onCloseStart = props.onClose;
    };
    const create = (element: HTMLDivElement) => {
        const modal = M.Modal.init(element);
        sync(element);
        modal.open();
    };
    const destroy = (element: HTMLDivElement) => {
        const modal = M.Modal.getInstance(element);
        modal.options.onCloseStart = undefined;
        modal.options.dismissible = true;
        modal.close();
        modal.destroy();
    };
    return (
        <div key="solver-modal-top">
            <div key="solver-modal" className="modal modal-fixed-footer solver-modal"
                 datatest={MODAL_DATATEST[props.active]}
                 role="dialog" aria-label={i18n.Solver.OpenLabel()}
                 oncreate={create} onupdate={sync} ondestroy={destroy}
                 style={style({
                     width: '92%', maxWidth: px(840), height: 'min(680px, 88%)', maxHeight: '88%', overflow: 'clip',
                 })}>
                {children}
            </div>
        </div>
    );
};

export const SolverContent: Component<SolverTabsProps> = (props, children) => (
    <div key="solver-content" className="modal-content" style={style({
        color: '#333', display: 'flex', flexDirection: 'column', overflow: 'clip', padding: '0',
    })}>
        <SolverTabs {...props} />
        {children}
    </div>
);

// Grouped at the right end like the other dialogs: close first, the search button always last.
// The search button keeps its place while a search runs and ends, so a late tap on stop cannot import.
export const SolverFooter: Component = (_, children) => (
    <div key="solver-footer" className="modal-footer" style={style({
        alignItems: 'center', display: 'flex', gap: px(6), justifyContent: 'flex-end', padding: '6px',
    })}>
        {children}
    </div>
);

const SolverTabs: Component<SolverTabsProps> = ({ active, running: runningOf, onSelect }) => {
    const aiRunning = runningOf.ai;

    return (
        <div
            key="solver-tabs"
            datatest="solver-tabs"
            role="tablist"
            style={style({
                borderBottom: 'solid 1px #ddd',
                display: 'flex',
                flexShrink: 0,
            })}
        >
            {TOOLS.map((tool) => {
                const selected = tool === active;
                // Cold Clear does not allow closing its modal while running, so keep switching locked too.
                const disabled = !selected && aiRunning;
                const running = runningOf[tool];
                return (
                    <a
                        href="#"
                        key={`tab-solver-${tool}`}
                        datatest={`tab-solver-${tool}`}
                        role="tab"
                        aria-selected={selected ? 'true' : 'false'}
                        aria-disabled={disabled ? 'true' : 'false'}
                        title={disabled ? i18n.Solver.Tabs.LockedWhileAiRuns() : undefined}
                        style={style({
                            alignItems: 'center',
                            borderBottom: selected
                                ? `solid 2px ${EDITOR_ACTIVE_COLOR}`
                                : 'solid 2px transparent',
                            color: selected ? EDITOR_ACTIVE_COLOR : disabled ? '#bdbdbd' : '#555',
                            cursor: disabled ? 'default' : 'pointer',
                            display: 'flex',
                            flex: 1,
                            flexDirection: 'column',
                            fontSize: px(13),
                            gap: px(2),
                            justifyContent: 'center',
                            lineHeight: '1.2',
                            minWidth: '0',
                            padding: '7px 3px 6px',
                            textAlign: 'center',
                        })}
                        onclick={(event: MouseEvent) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (selected || disabled) {
                                return;
                            }
                            onSelect(tool);
                        }}
                    >
                        <span key={`tab-solver-${tool}-title`} style={style({
                            alignItems: 'center',
                            display: 'flex',
                            fontWeight: selected ? 'bold' : 'normal',
                            gap: px(5),
                            whiteSpace: 'nowrap',
                        })}>
                            <span key={`tab-solver-${tool}-label`}>{labelOf(tool)}</span>
                            {running ? (
                                <i className="material-icons notranslate" aria-hidden="true"
                                   datatest={`tab-solver-${tool}-running`}
                                   style={style({ fontSize: px(14), lineHeight: '1' })}>hourglass_top</i>
                            ) : undefined as any}
                        </span>
                        <span key={`tab-solver-${tool}-caption`} datatest={`tab-solver-${tool}-caption`}
                              style={style({
                                  fontSize: px(10),
                                  maxWidth: '100%',
                                  whiteSpace: 'normal',
                              })}>{captionOf(tool)}</span>
                    </a>
                );
            })}
        </div>
    );
};

interface FinderShareLinksProps {
    openDatatest: string;
    copyDatatest: string;
    enabled: boolean;
    onShare: (mode: 'open' | 'copy') => void;
}

// Shares the document as the import would leave it, without changing this one
export const FinderShareLinks: Component<FinderShareLinksProps> = (
    { openDatatest, copyDatatest, enabled, onShare },
) => {
    const link = (mode: 'open' | 'copy', iconName: string, label: string) => (
        <a href="#" key={mode} datatest={mode === 'open' ? openDatatest : copyDatatest}
           aria-disabled={enabled ? 'false' : 'true'}
           style={style({
               alignItems: 'center', color: enabled ? EDITOR_ACTIVE_COLOR : '#9e9e9e', display: 'inline-flex',
               fontSize: px(12), fontWeight: '500', gap: px(3), whiteSpace: 'nowrap',
               cursor: enabled ? 'pointer' : 'default',
           })}
           onclick={(event: Event) => {
               event.preventDefault();
               if (enabled) {
                   onShare(mode);
               }
           }}>
            <i key="icon" className="material-icons notranslate" aria-hidden="true"
               style={style({ fontSize: px(15) })}>{iconName}</i>
            {label}
        </a>
    );
    return (
        <div key="share-links" style={style({
            alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(12), marginTop: px(6),
        })}>
            {link('open', 'open_in_new', i18n.PcFinder.Import.OpenInNewTab())}
            {link('copy', 'link', i18n.PcFinder.Import.CopyShareLink())}
        </div>
    );
};

interface FinderSelectModeSwitchProps {
    // 'pc-finder' or 'cover-finder'
    datatestPrefix: string;
    mode: FinderSelectMode;
    // How many results the whole mode takes, and whether the import limit cut it
    allCount: number;
    allLimited: boolean;
    picked: number;
    onMode: (mode: FinderSelectMode) => void;
    onClear: () => void;
}

// Whether the import takes every listed result or only the ones ticked on their cards
export const FinderSelectModeSwitch: Component<FinderSelectModeSwitchProps> = (
    { datatestPrefix, mode, allCount, allLimited, picked, onMode, onClear },
) => {
    const segment = (value: FinderSelectMode, label: string) => {
        const active = mode === value;
        return (
            <a href="#" key={value} datatest={`btn-${datatestPrefix}-select-mode-${value}`}
               aria-pressed={active ? 'true' : 'false'}
               style={style({
                   background: active ? '#e3f2fd' : 'transparent',
                   color: active ? '#0d47a1' : '#546e7a',
                   fontSize: px(11),
                   fontWeight: active ? '600' : '500',
                   lineHeight: px(20),
                   padding: '0 8px',
                   whiteSpace: 'nowrap',
               })}
               onclick={(event: Event) => {
                   event.preventDefault();
                   onMode(value);
               }}>
                {label}
            </a>
        );
    };
    return (
        <span key="select-mode" style={style({
            alignItems: 'center', display: 'inline-flex', gap: px(8), marginLeft: 'auto',
        })}>
            {/* Kept in place while nothing is picked, so the first pick does not rewrap the bar */}
            {mode === 'individual' ? (
                <a href="#" key="clear-sel" datatest={`btn-${datatestPrefix}-clear-selection`}
                   aria-hidden={0 < picked ? 'false' : 'true'}
                   tabindex={0 < picked ? undefined : '-1'}
                   style={style({
                       color: EDITOR_ACTIVE_COLOR, fontSize: px(11), fontWeight: '500', whiteSpace: 'nowrap',
                       visibility: 0 < picked ? 'visible' : 'hidden',
                   })}
                   onclick={(event: Event) => {
                       event.preventDefault();
                       if (0 < picked) {
                           onClear();
                       }
                   }}>
                    {i18n.PcFinder.Filter.ClearSelection(picked)}
                </a>
            ) : undefined as any}
            <span key="segments" role="group" aria-label={i18n.PcFinder.Select.Label()} style={style({
                border: 'solid 1px #cfd8dc', borderRadius: px(4), display: 'inline-flex', overflow: 'hidden',
            })}>
                {segment('all', allLimited
                    ? i18n.PcFinder.Select.AllLimit(allCount) : i18n.PcFinder.Select.All(allCount))}
                {segment('individual', i18n.PcFinder.Select.Individual())}
            </span>
        </span>
    );
};
