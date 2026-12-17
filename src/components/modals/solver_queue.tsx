import { h } from 'hyperapp';
import { Piece } from '../../lib/enums';
import { formatQuizQueueText, PIECE_QUEUE_ORDER, PIECE_QUEUE_TO_CHAR, pieceQueueToText } from '../../lib/piece_queue';
import { pcFinderQueueText } from '../../lib/pc_finder/types';
import {
    activeQueueTextOf, appendPatternToken, classifySolverQueueText, ClassifiedSolverQueue, EMPTY_SOLVER_SLOTS,
    formatSolverSlots, isFixedQueueFormat, parseSolverSlots, queueFormatOf, SOLVER_QUEUE_FORMATS,
    SolverQueueFormat, SolverQueueInput, SolverQueueSlot, SolverSlots,
} from '../../lib/solver_queue';
import { copyTextToClipboard } from '../../lib/clipboard_copy';
import { showToast } from '../../lib/toast';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { EDITOR_ACTIVE_COLOR } from '../../views/editor/editor_control_style';
import { notifyAppliedQueue } from './piece_queue_helpers';

export const queuePanel = style({
    background: '#f5f8fc', border: '1px solid #dbe3ed', borderRadius: px(8), marginTop: px(10), padding: px(10),
});
export const queueTitle = style({ color: '#334155', fontSize: px(13), fontWeight: 700, margin: 0 });
export const queueInput = style({
    boxSizing: 'border-box', fontFamily: 'monospace', fontSize: px(16), height: px(34), width: '100%', margin: '0',
});
export const queueButtons = style({ display: 'flex', flexWrap: 'wrap', gap: px(5), marginTop: px(8) });

// Keep the keypad open once editing begins, including while tapping successive pieces.
export const compactQueueOnCreate = (hasQueue: boolean) => (panel: HTMLElement) => {
    if (!hasQueue) return;
    panel.classList.add('queue-compact');
    const expand = () => panel.classList.remove('queue-compact');
    panel.addEventListener('focusin', expand, { once: true });
    panel.addEventListener('click', expand, { once: true });
};
export const queueButton = style({
    background: '#fff', border: '1px solid #cbd5e1', borderRadius: px(6), color: '#334155', cursor: 'pointer',
    fontSize: px(13), fontWeight: 600, minHeight: px(32), minWidth: px(30), padding: '0 7px',
});
export const queueHeader = style({ alignItems: 'center', display: 'flex', gap: px(8) });

const formatName = (format: SolverQueueFormat): string => {
    switch (format) {
    case 'slots': return i18n.SolverQueue.Format.Slots();
    case 'quiz': return i18n.SolverQueue.Format.Quiz();
    default: return i18n.SolverQueue.Format.Pattern();
    }
};

export const QueueFormatSelect: Component<{
    datatest: string; value: SolverQueueFormat; disabled: boolean; onChange: (format: SolverQueueFormat) => void;
}> = ({ datatest, value, disabled, onChange }) => (
    <select key="format" datatest={datatest} className="browser-default" value={value} disabled={disabled}
            aria-label={i18n.SolverQueue.FormatLabel()} title={i18n.SolverQueue.FormatLabel()}
            style={style({
                border: '1px solid #cbd5e1', borderRadius: px(6), display: 'block', fontSize: px(12), height: px(28),
                margin: 0, maxWidth: px(150), padding: '0 4px', width: 'auto',
            })}
            onchange={(event: Event) => onChange((event.target as HTMLSelectElement).value as SolverQueueFormat)}>
        {SOLVER_QUEUE_FORMATS.map(format => (
            <option key={format} value={format}>{formatName(format)}</option>
        ))}
    </select>
);

const iconButtonStyle = (disabled: boolean) => style({
    alignItems: 'center', background: '#fff', border: '1px solid #cbd5e1', borderRadius: px(6),
    color: disabled ? '#9ca3af' : '#475569', cursor: disabled ? 'default' : 'pointer', display: 'inline-flex',
    height: px(28), justifyContent: 'center', opacity: disabled ? 0.55 : 1, padding: 0, width: px(28),
});

// Paste and copy, kept small at the right end of the queue header in every SOLVE tool
export const QueueClipboardButtons: Component<{
    prefix: string; pasteDisabled: boolean; copyDisabled: boolean; onPaste: () => void; onCopy: () => void;
}> = ({ prefix, pasteDisabled, copyDisabled, onPaste, onCopy }) => (
    <div key="clipboard" style={style({ display: 'flex', gap: px(4), marginLeft: 'auto' })}>
        <button type="button" key="paste" datatest={`${prefix}-paste`} disabled={pasteDisabled}
                title={i18n.SolverQueue.Paste()} aria-label={i18n.SolverQueue.Paste()}
                style={iconButtonStyle(pasteDisabled)}
                onclick={(event: MouseEvent) => {
                    event.preventDefault();
                    onPaste();
                }}>
            <i className="material-icons notranslate" style={style({ fontSize: px(16) })}>content_paste</i>
        </button>
        <button type="button" key="copy" datatest={`${prefix}-copy`} disabled={copyDisabled}
                title={i18n.SolverQueue.Copy()} aria-label={i18n.SolverQueue.Copy()}
                style={iconButtonStyle(copyDisabled)}
                onclick={(event: MouseEvent) => {
                    event.preventDefault();
                    onCopy();
                }}>
            <i className="material-icons notranslate" style={style({ fontSize: px(16) })}>content_copy</i>
        </button>
    </div>
);

/** Reads the clipboard and hands over the queue or pattern found in it. */
export const readSolverQueueFromClipboard = (
    preferred: SolverQueueFormat, apply: (classified: ClassifiedSolverQueue) => void,
) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.readText) {
        showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500);
        return;
    }
    navigator.clipboard.readText().then((text) => {
        const classified = classifySolverQueueText(text, preferred);
        if (classified === null) {
            showToast(i18n.SolverQueue.InvalidPaste(), 2500);
            return;
        }
        apply(classified);
    }).catch(() => showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500));
};

export const copySolverQueueText = (text: string) => {
    if (text === '') {
        return;
    }
    copyTextToClipboard(text).then((copied) => {
        showToast(copied ? i18n.SolverQueue.Copied(text) : i18n.SolverQueue.CopyFailed(), 1500);
    });
};

export const PieceButtons: Component<{
    prefix: string; disabled: boolean; onPiece: (piece: Piece) => void; keepFocus?: boolean;
}> = ({ prefix, disabled, onPiece, keepFocus }) => (
    <div key="pieces" style={style({
        display: 'grid', flex: '1 1 224px', gap: px(4), gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
    })}>
        {PIECE_QUEUE_ORDER.map(piece => (
            <button type="button" key={PIECE_QUEUE_TO_CHAR[piece]}
                    datatest={`${prefix}-add-${PIECE_QUEUE_TO_CHAR[piece]}`} disabled={disabled}
                    style={style({ ...queueButton, minWidth: 0, padding: 0 })}
                    onmousedown={(event: MouseEvent) => {
                        // Keeps the caret in the text box the piece goes into
                        if (keepFocus && !disabled) {
                            event.preventDefault();
                        }
                    }}
                    onclick={(event: MouseEvent) => {
                        event.preventDefault();
                        onPiece(piece);
                    }}>
                {PIECE_QUEUE_TO_CHAR[piece]}
            </button>
        ))}
    </div>
);

const slotPaneStyle = (focused: boolean, flex: string, disabled: boolean) => style({
    flex,
    background: focused ? '#e3f2fd' : '#fff', border: focused ? '2px solid #1976d2' : '2px solid #e5e7eb',
    borderRadius: px(6), cursor: disabled ? 'default' : 'pointer', minWidth: 0, padding: '5px 4px',
});
const slotLabelStyle = (focused: boolean) => style({
    color: focused ? '#1976d2' : '#374151', fontSize: px(11), fontWeight: 700, margin: `0 0 ${px(4)}`,
});

const pieceOfChar = (text: string): Piece | null | undefined => {
    const slots = parseSolverSlots(text.trim());
    if (text.trim() === '') {
        return null;
    }
    return slots !== null && slots.hold === null && slots.next.length === 0 ? slots.current : undefined;
};

interface PatternQueueProps {
    tool: 'pc' | 'cover';
    input: SolverQueueInput;
    pageQueue: { hold: Piece | null; draws: Piece[] } | null;
    neededCount: number | null;
    running: boolean;
    helpOpen: boolean;
    slotFocus: SolverQueueSlot;
    toggleHelp: () => void;
    setSlotFocus: (slot: SolverQueueSlot) => void;
    onFormat: (format: SolverQueueFormat) => void;
    onInput: (value: string) => void;
    onRun?: () => void;
}

// Spelled out so the Cypress selector contract test can find each name in the source
const DATATESTS = {
    pc: {
        panel: 'pc-finder-queue-panel', format: 'select-pc-finder-queue-format', clipboard: 'btn-pc-finder-queue',
        pattern: 'input-pc-finder-queue', quiz: 'input-pc-finder-quiz', clear: 'btn-pc-finder-queue-clear',
        page: 'btn-pc-finder-use-page-queue', slotClear: 'btn-pc-finder-slot-clear', slot: 'pc-finder-queue',
    },
    cover: {
        panel: 'cover-finder-queue-panel', format: 'select-cover-finder-queue-format',
        clipboard: 'btn-cover-finder-queue', pattern: 'input-cover-finder-queue', quiz: 'input-cover-finder-quiz',
        clear: 'btn-cover-finder-queue-clear', page: 'btn-cover-finder-use-page-queue',
        slotClear: 'btn-cover-finder-slot-clear', slot: 'cover-finder-queue',
    },
};

// Queue input of PC Finder and Cover: one pulldown picks Slots, Quiz (#Q=) or Pattern (*p7)
export const PatternQueue: Component<PatternQueueProps> = (props, children) => {
    const { tool, input, pageQueue, neededCount, running, helpOpen, toggleHelp, onFormat, onInput, onRun } = props;
    const pc = tool === 'pc';
    const ids = DATATESTS[tool];
    const format = queueFormatOf(input);
    const fixed = isFixedQueueFormat(format);
    const value = activeQueueTextOf(input);
    const pageText = pageQueue === null ? ''
        : fixed ? formatQuizQueueText(pageQueue.hold, pageQueue.draws[0] ?? null, pageQueue.draws.slice(1))
            : pcFinderQueueText(pageQueue.draws);
    const typedSlots = fixed ? parseSolverSlots(value) : null;
    const copyText = value.trim() === '' ? pageText
        : typedSlots !== null ? formatSolverSlots(typedSlots) : value.trim();

    const presets = [{ key: 'p7', token: '*p7' }, { key: 'bag', token: '*!' }];
    if (neededCount !== null && 1 <= neededCount && neededCount < 7) {
        presets.unshift({ key: 'need', token: `*p${neededCount}` });
    }
    if (!pc && neededCount !== 4) presets.push({ key: 'p4', token: '*p4' });

    const slots: SolverSlots = typedSlots ?? EMPTY_SOLVER_SLOTS;
    const writeSlots = (next: SolverSlots) => onInput(formatSolverSlots(next));
    const focus = props.slotFocus;
    const addPiece = (piece: Piece) => {
        if (format === 'slots') {
            if (focus === 'hold') writeSlots({ ...slots, hold: piece });
            else if (focus === 'current') writeSlots({ ...slots, current: piece });
            else writeSlots({ ...slots, next: slots.next.concat(piece) });
            return;
        }
        // Quiz: an unreadable text only gets the letter appended, so nothing typed is lost
        if (typedSlots === null) {
            onInput(value + PIECE_QUEUE_TO_CHAR[piece]);
        } else if (typedSlots.current === null && typedSlots.next.length === 0) {
            writeSlots({ ...typedSlots, current: piece });
        } else {
            writeSlots({ ...typedSlots, next: typedSlots.next.concat(piece) });
        }
    };
    const clearSlot = () => {
        if (format === 'quiz') onInput('');
        else if (focus === 'hold') writeSlots({ ...slots, hold: null });
        else if (focus === 'current') writeSlots({ ...slots, current: null });
        else writeSlots({ ...slots, next: [] });
    };

    const paste = () => readSolverQueueFromClipboard(format, (classified) => {
        if (classified.kind === 'fixed') {
            if (!fixed) onFormat('quiz');
            const { hold, current, queue } = classified.parsed;
            onInput(formatQuizQueueText(hold, current, queue));
            notifyAppliedQueue(classified.parsed);
        } else {
            if (fixed) onFormat('pattern');
            onInput(classified.text);
            showToast(i18n.SolverQueue.PatternPasted(classified.text), 2000);
        }
    });

    const textBox = (datatest: string, placeholder: string) => (
        <div key={`box-${format === 'pattern' ? 'pattern' : 'quiz'}`} style={style({
            position: 'relative', marginTop: px(6), background: '#fff', borderRadius: px(6),
            border: '1px solid #cbd5e1', padding: '0 8px',
        })}>
            <input type="text" datatest={datatest}
                   autocomplete="off" autocapitalize="characters" spellcheck={false}
                   aria-label={i18n.SolverQueue.Title()} placeholder={placeholder}
                   title={format === 'pattern' ? i18n.PcFinder.QueueHelp() : undefined}
                   value={value} disabled={running}
                   style={style({ ...queueInput, paddingRight: value !== '' ? px(28) : '0' })}
                   onkeydown={(event: KeyboardEvent) => {
                       if (event.key === 'Enter' && onRun) {
                           event.preventDefault();
                           onRun();
                       }
                   }}
                   oninput={(event: Event) => onInput((event.target as HTMLInputElement).value)}/>
            {value !== '' && !running ? (
                <button type="button" datatest={ids.clear}
                        aria-label={i18n.PcFinder.QueueClear()} onclick={() => onInput('')}
                        style={style({
                            ...queueButton, position: 'absolute', right: 0, top: 0,
                            border: 'none', fontSize: px(18),
                        })}>×</button>
            ) : undefined}
        </div>
    );

    const slotPane = (slot: SolverQueueSlot, label: string, flex: string, text: string) => (
        <div key={slot} datatest={`pane-${ids.slot}-${slot}`} style={slotPaneStyle(focus === slot, flex, running)}
             onclick={() => !running && props.setSlotFocus(slot)}>
            <p style={slotLabelStyle(focus === slot)}>{label}</p>
            <input type="text" datatest={`input-${ids.slot}-${slot}`}
                   autocomplete="off" autocapitalize="characters" spellcheck={false}
                   maxLength={slot === 'next' ? undefined : 1} value={text} disabled={running}
                   style={style({ ...queueInput, textAlign: slot === 'next' ? 'left' : 'center' })}
                   onfocus={() => props.setSlotFocus(slot)}
                   onchange={(event: Event) => {
                       const raw = (event.target as HTMLInputElement).value;
                       if (slot === 'next') {
                           const parsed = parseSolverSlots(raw);
                           // A full `#Q=` typed into NEXT replaces every slot
                           if (parsed === null) {
                               showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                           } else if (/[\[(#:]/.test(raw)) {
                               writeSlots(parsed);
                           } else {
                               writeSlots({
                                   ...slots, next: parsed.current === null ? [] : [parsed.current, ...parsed.next],
                               });
                           }
                           return;
                       }
                       const piece = pieceOfChar(raw);
                       if (piece === undefined) {
                           showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                           return;
                       }
                       writeSlots(slot === 'hold' ? { ...slots, hold: piece } : { ...slots, current: piece });
                   }}/>
        </div>
    );

    return (
        <div key="queue-wrap" datatest={ids.panel} data-format={format} style={queuePanel}
             oncreate={compactQueueOnCreate(fixed && value.trim() !== '')}>
            <div key="header" style={queueHeader}>
                <span style={queueTitle}>{i18n.SolverQueue.Title()}</span>
                <QueueFormatSelect datatest={ids.format} value={format} disabled={running}
                                   onChange={onFormat}/>
                <QueueClipboardButtons prefix={ids.clipboard} pasteDisabled={running}
                                       copyDisabled={copyText === ''} onPaste={paste}
                                       onCopy={() => copySolverQueueText(copyText)}/>
            </div>
            {format === 'pattern' ? textBox(ids.pattern, i18n.SolverQueue.PatternPlaceholder())
                : format === 'quiz' ? textBox(ids.quiz, i18n.PieceQueue.QuizPlaceholder())
                    : (
                        <div key="slots" style={style({ display: 'flex', gap: px(8), marginTop: px(6) })}>
                            {slotPane('hold', i18n.PieceQueue.HoldLabel(), '1',
                                slots.hold === null ? '' : PIECE_QUEUE_TO_CHAR[slots.hold])}
                            {slotPane('current', i18n.PieceQueue.CurrentLabel(), '1',
                                slots.current === null ? '' : PIECE_QUEUE_TO_CHAR[slots.current])}
                            {slotPane('next', i18n.PieceQueue.NextLabel(), '2', pieceQueueToText(slots.next))}
                        </div>
                    )}
            {format === 'pattern' && helpOpen ? (
                <div key="help" datatest={pc ? 'pc-finder-queue-help-box' : 'cover-finder-queue-help-box'}
                     style={style({ color: '#475569', fontSize: px(12), marginTop: px(6) })}>
                    {i18n.PcFinder.QueueHelp()}
                </div>
            ) : undefined}
            <div key={fixed ? 'pieces-row' : 'presets'} className={fixed ? 'queue-keys' : ''} style={queueButtons}>
                {pageText !== '' ? (
                    <button type="button" key="page" disabled={running} style={queueButton}
                            datatest={ids.page}
                            onclick={() => onInput(pageText)}>
                        {i18n.PcFinder.UsePageQueue()}
                    </button>
                ) : undefined}
                {fixed ? [
                    <PieceButtons prefix={ids.clipboard} disabled={running}
                                  keepFocus={format === 'quiz'} onPiece={addPiece}/>,
                    <button type="button" key="clear-slot" datatest={ids.slotClear} disabled={running}
                            style={queueButton} onclick={clearSlot}>
                        {i18n.ColdClear.QueueClearLabel()}
                    </button>,
                ] : presets.map(({ key, token }) => (
                    <button type="button" key={key} datatest={`btn-${tool}-finder-preset-${key}`}
                            disabled={running} style={queueButton}
                            onclick={() => onInput(appendPatternToken(value, token))}>
                        {token}
                    </button>
                ))}
                {format === 'pattern' ? (
                    <button type="button" key="help-toggle"
                            datatest={pc ? 'btn-pc-finder-queue-help' : 'btn-cover-finder-queue-help'}
                            aria-expanded={helpOpen ? 'true' : 'false'} onclick={toggleHelp}
                            style={style({ ...queueButton, color: EDITOR_ACTIVE_COLOR, fontSize: px(12),
                                marginLeft: 'auto' })}>
                        {`? ${i18n.PcFinder.QueueHelpToggle()}`}
                    </button>
                ) : undefined}
            </div>
            {children}
        </div>
    );
};
