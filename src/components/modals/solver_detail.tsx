import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';

// Shared by the PC Finder and Cover preview panels and result cards, so both read and tap alike.
// Every control keeps at least a 30px square hit area for touch screens.
const HIT = 30;

const chipStyle = (active: boolean, disabled: boolean, extra: { [key: string]: string | number } = {}) => style({
    alignItems: 'center',
    background: active ? EDITOR_ACTIVE_COLOR : '#f5f5f5',
    border: `solid 1px ${active ? EDITOR_ACTIVE_COLOR : '#d0d0d0'}`,
    borderRadius: px(HIT / 2),
    boxSizing: 'border-box',
    color: active ? '#fff' : '#333',
    cursor: disabled ? 'default' : 'pointer',
    display: 'inline-flex',
    flexShrink: 0,
    fontSize: px(12),
    fontVariantNumeric: 'tabular-nums',
    height: px(HIT),
    justifyContent: 'center',
    lineHeight: px(HIT - 2),
    margin: 0,
    minWidth: px(HIT),
    opacity: disabled ? 0.5 : 1,
    padding: '0 8px',
    whiteSpace: 'nowrap',
    ...extra,
});

interface Press {
    datatest: string;
    enabled: boolean;
    onPress: () => void;
}

const chip = (key: string, press: Press, content: string, options: {
    active?: boolean;
    label?: string;
    extra?: { [key: string]: string | number };
} = {}) => (
    <button type="button" key={key} datatest={press.datatest}
            aria-label={options.label} title={options.label}
            aria-disabled={press.enabled ? 'false' : 'true'}
            style={chipStyle(options.active === true, !press.enabled, options.extra)}
            onclick={(event: MouseEvent) => {
                event.preventDefault();
                if (press.enabled) {
                    press.onPress();
                }
            }}>
        {content}
    </button>
);

const selectChip = (select: { datatest: string; selected: boolean; onToggle: () => void }) => chip(
    'detail-select',
    { datatest: select.datatest, enabled: true, onPress: select.onToggle },
    select.selected ? `✓ ${i18n.PcFinder.Solution.SelectedForImport()}` : i18n.PcFinder.Solution.AddToImport(),
    // Wide enough for both labels so toggling never moves the row
    { active: select.selected, extra: { minWidth: px(88) } },
);

const rowStyle = style({
    alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: px(4), justifyContent: 'space-between',
});
const groupStyle = style({ alignItems: 'center', display: 'inline-flex', gap: px(2) });

export interface DetailControlsProps {
    wide: boolean;
    // Row 1: which result is previewed ("Solution 2 / 4"), and closing the preview
    item: {
        position: string;
        prev: Press & { label: string };
        next: Press & { label: string };
        // Arrows are left out when there is only one result
        navigable: boolean;
    };
    close: { datatest: string; onClose: () => void };
    // Row 2: which step of it is drawn, and picking it for import
    steps?: {
        prev: Press;
        next: Press;
        overview: Press & { active: boolean; text: string };
    };
    select?: { datatest: string; selected: boolean; onToggle: () => void };
}

export const DetailControls: Component<DetailControlsProps> = ({ wide, item, close, steps, select }) => (
    <div key="detail-controls" style={style({
        display: 'flex', flexDirection: 'column', gap: px(4), marginBottom: px(4),
    })}>
        <div key="item-row" style={rowStyle}>
            <span key="item-nav" style={groupStyle}>
                {item.navigable ? chip('prev-item', item.prev, '‹', { label: item.prev.label }) : undefined as any}
                <span key="item-position" datatest="solver-detail-position" style={style({
                    color: '#333', fontSize: px(12), fontVariantNumeric: 'tabular-nums', fontWeight: 600,
                    padding: '0 6px', whiteSpace: 'nowrap',
                })}>{item.position}</span>
                {item.navigable ? chip('next-item', item.next, '›', { label: item.next.label }) : undefined as any}
            </span>
            <button type="button" key="close-preview" datatest={close.datatest}
                    aria-label={i18n.PcFinder.Solution.ClosePreview()}
                    title={i18n.PcFinder.Solution.ClosePreview()}
                    style={style({
                        alignItems: 'center', background: 'transparent', border: 'none', color: '#666',
                        cursor: 'pointer', display: 'inline-flex', flexShrink: 0, fontSize: px(18),
                        height: px(HIT), justifyContent: 'center', margin: 0, padding: 0, width: px(HIT),
                    })}
                    onclick={(event: MouseEvent) => {
                        event.preventDefault();
                        close.onClose();
                    }}>
                ×
            </button>
        </div>
        {steps !== undefined || select !== undefined ? (
            <div key="step-row" style={rowStyle}>
                {steps !== undefined ? (
                    <span key="step-nav" style={groupStyle}>
                        {chip('step-prev', steps.prev, '◀', { label: i18n.PcFinder.Solution.PrevStep() })}
                        {chip('step-overview', steps.overview, steps.overview.text, {
                            active: steps.overview.active,
                            extra: { minWidth: wide ? px(86) : px(76) },
                        })}
                        {chip('step-next', steps.next, '▶', { label: i18n.PcFinder.Solution.NextStep() })}
                    </span>
                ) : <span key="step-nav-empty"/>}
                {select !== undefined ? selectChip(select) : undefined as any}
            </div>
        ) : undefined as any}
    </div>
);

// The import checkbox in the top-right corner of a result card: a 30px hit area around a 20px box
export const CardSelectBox: Component<{
    datatest: string;
    checked: boolean;
    label: string;
    // A number shows the import order when several results can be picked
    mark: string;
    onToggle: () => void;
}> = ({ datatest, checked, label, mark, onToggle }) => (
    <span key="select-box" role="checkbox" datatest={datatest}
          aria-checked={checked ? 'true' : 'false'} aria-label={label} title={label}
          style={style({
              alignItems: 'center', cursor: 'pointer', display: 'flex', height: px(HIT), justifyContent: 'center',
              position: 'absolute', right: 0, top: 0, width: px(HIT), zIndex: 1,
          })}
          onclick={(event: Event) => {
              event.preventDefault();
              event.stopPropagation();
              onToggle();
          }}>
        <span key="box" aria-hidden="true" style={style({
            alignItems: 'center',
            background: checked ? EDITOR_ACTIVE_COLOR : 'rgba(255,255,255,0.92)',
            border: checked ? `solid 1px ${EDITOR_ACTIVE_COLOR}` : 'solid 1.5px #888',
            borderRadius: px(4),
            boxSizing: 'border-box',
            color: '#fff',
            display: 'inline-flex',
            fontSize: px(11),
            fontWeight: 'bold',
            height: px(20),
            justifyContent: 'center',
            lineHeight: px(18),
            minWidth: px(20),
            padding: '0 3px',
        })}>{mark}</span>
    </span>
);
