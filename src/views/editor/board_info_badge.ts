import { div, span } from '@hyperapp/html';
import type { BoardRateTarget } from '../../actions/board_rate';
import { BoardInfo, boardInfoOf } from '../../lib/board_info';
import { BoardRateCondition } from '../../lib/board_rate/conditions';
import { boardRateSourceOf, resolveBoardRateKeys, visibleBoardRateConditions } from '../../lib/board_rate/key';
import { planPcRate } from '../../lib/board_rate/plan';
import { BoardRateOption, boardRateSettingsOf, pcRateLinesOf } from '../../lib/board_rate/settings';
import {
    BOARD_RATE_KINDS, BoardRateConditions, BoardRateKeys, BoardRateKind, BoardRateLine, boardRateLineOf,
    BoardRateResult,
} from '../../lib/board_rate/types';
import { PcFinderBoard, resolvePcFinderBoard } from '../../lib/pc_finder/start';
import { px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { State } from '../../states';

const LINE_HEIGHT = 14;
// Below the context tray (5), the garbage gauge (6) and the editor overlays (20)
const BADGE_Z_INDEX = 4;
// Field widths that hold the longest text of each form (about 260px and 175px with its padding) with some room for
// wider fonts
const FULL_MIN_WIDTH = 272;
const SHORT_MIN_WIDTH = 184;

export interface BoardRateValue {
    text: string;
    // null: waiting or calculating
    result: BoardRateResult | null;
    // The line count it is for; null for COVER, and for PC when the cells allow none
    lines: number | null;
}

export interface BoardRateRow extends BoardRateValue {
    kind: BoardRateKind;
    condition: BoardRateCondition;
    // The rate for the fewest lines, when `text` has another line count
    fewest: BoardRateValue | null;
    // The settings of SOLVE it was calculated with; only the first row of its kind has them
    settings: string;
}

export interface BoardInfoBadge {
    // null: the board info itself is off
    info: BoardInfo | null;
    rates: BoardRateRow[];
    keys: BoardRateKeys;
    // Whether the rates take a tap. They do not while a stroke goes on, which can pass under them
    tappable: boolean;
}

export const boardInfoText = (info: BoardInfo, fieldWidth: number): string => {
    const { height, blocks, empty } = info;
    const remainder = empty % 4;
    const multiple = remainder === 0 ? '4n' : `4n+${remainder}`;
    const lines = info.pcLines !== null ? `${info.pcLines}L` : '—';
    if (FULL_MIN_WIDTH <= fieldWidth) {
        return i18n.BoardInfo.Full(height, blocks, empty, multiple, lines);
    }
    if (SHORT_MIN_WIDTH <= fieldWidth) {
        return i18n.BoardInfo.Short(height, blocks, empty, multiple, lines);
    }
    return i18n.BoardInfo.Minimal(empty, multiple, lines);
};

// Two decimals like SOLVE, without showing a rate that is not 0% or 100% as one
const percentOf = (success: number, total: number): string => {
    const text = (success / total * 100).toFixed(2);
    if (text === '0.00' && 0 < success) {
        return '<0.01%';
    }
    if (text === '100.00' && success < total) {
        return '>99.99%';
    }
    return `${text}%`;
};

export const boardRateValue = (result: BoardRateResult | null): string => {
    if (result === null) {
        return '…';
    }
    switch (result.status) {
    case 'done':
        if (result.total === 1) {
            return result.success === 1 ? i18n.BoardInfo.Ok() : i18n.BoardInfo.Ng();
        }
        return percentOf(result.success, result.total);
    case 'need': return i18n.BoardInfo.Need(result.required);
    case 'time': return i18n.BoardInfo.Time();
    case 'memory': return i18n.BoardInfo.Memory();
    case 'error': return i18n.BoardInfo.Error();
    default: return '—';
    }
};

// '' without a condition
export const boardRateConditionName = (condition: BoardRateCondition): string => {
    const { Tspin, Tss, Tsd, Tst, Quad, B2b } = i18n.BoardInfo.Condition;
    switch (condition) {
    case 'tspin': return Tspin();
    case 'tss': return Tss();
    case 'tsd': return Tsd();
    case 'tst': return Tst();
    case 'quad': return Quad();
    case 'b2b': return B2b();
    default: return '';
    }
};

const optionText = (option: BoardRateOption): string => {
    const { HoldOff, No180, HardDrop, MiniOff, Mirror } = i18n.BoardInfo.Setting;
    switch (option) {
    case 'holdOff': return HoldOff();
    case 'no180': return No180();
    case 'hardDrop': return HardDrop();
    case 'miniOff': return MiniOff();
    default: return Mirror();
    }
};

const rateRowsOf = (
    state: Readonly<State>, board: PcFinderBoard, kind: BoardRateKind, conditions: BoardRateCondition[],
    keys: BoardRateKeys, commentPending: boolean,
): BoardRateRow[] => {
    if (conditions.length === 0) {
        return [];
    }
    // A result for another key is of another board, queue or setting
    const resultOf = (line: BoardRateLine): BoardRateResult | null => {
        const entry = state.boardRate[line];
        return entry !== undefined && entry.key === keys[line] ? entry.result : null;
    };
    const source = boardRateSourceOf(state);
    const { queue, changed } = boardRateSettingsOf(source, board, kind, conditions);
    // The comment being typed may hold another queue
    const settings = [commentPending ? '' : queue, ...changed.map(optionText)];
    const settingsTextOf = (index: number): string => (index === 0 ? settings.filter(Boolean).join(' · ') : '');
    const valueTextOf = (condition: BoardRateCondition, result: BoardRateResult | null): string => (
        [boardRateConditionName(condition), boardRateValue(result)].filter(Boolean).join(' ')
    );
    if (kind === 'cover') {
        const { CongruentRate, CoverRate } = i18n.BoardInfo;
        const rateText = source.coverSource === 'congruent' ? CongruentRate : CoverRate;
        return conditions.map((condition, index): BoardRateRow => {
            const result = resultOf(boardRateLineOf('cover', condition));
            return {
                kind, condition, result,
                lines: null,
                text: rateText(valueTextOf(condition, result)),
                fewest: null,
                settings: settingsTextOf(index),
            };
        });
    }
    const { options } = state.pcFinder;
    const [aim, fewest]: (number | undefined)[] = pcRateLinesOf(board, options.lines);
    if (aim !== options.lines) {
        settings.unshift(i18n.BoardInfo.Setting.Lines(options.lines));
    }
    if (aim === undefined) {
        // Without a line count there is nothing to wait for, under any condition
        const result: BoardRateResult = { status: 'none' };
        return [{
            kind, result,
            condition: conditions[0],
            lines: null,
            text: i18n.BoardInfo.PcNoLines(boardRateValue(result)),
            fewest: null,
            settings: settingsTextOf(0),
        }];
    }
    // Known before the calculation, so that a row does not start with two line counts and drop one of them later
    const isQueueShort = (condition: BoardRateCondition, result: BoardRateResult | null): boolean => {
        if (result !== null) {
            return result.status === 'need';
        }
        const plan = planPcRate(source, 'pc', condition, 0);
        return 'result' in plan && plan.result.status === 'need';
    };
    return conditions.map((condition, index): BoardRateRow => {
        const result = resultOf(boardRateLineOf('pc', condition));
        const fewestResult = resultOf(boardRateLineOf('pcMin', condition));
        // Lines the queue is too short for say nothing next to fewer lines, whatever came out for those
        if (fewest !== undefined && isQueueShort(condition, result)) {
            return {
                kind, condition,
                result: fewestResult,
                lines: fewest,
                text: i18n.BoardInfo.PcRate(fewest, valueTextOf(condition, fewestResult)),
                fewest: null,
                settings: settingsTextOf(index),
            };
        }
        return {
            kind, condition, result,
            lines: aim,
            text: i18n.BoardInfo.PcRate(aim, valueTextOf(condition, result)),
            fewest: fewest !== undefined ? {
                text: i18n.BoardInfo.PcFewest(fewest, boardRateValue(fewestResult)), result: fewestResult,
                lines: fewest,
            } : null,
            settings: settingsTextOf(index),
        };
    });
};

// A mouse drag goes on where the badge is; it must not take the pointer from the field then
const isStrokeGoingOn = ({ events, rectSelect }: Readonly<State>): boolean => (
    events.drawing || events.piece !== undefined || events.rightStroke !== undefined
    || rectSelect.status === 'selecting'
);

// undefined when every line is off, or while the screen shows blocks that are not in the page yet: a COMP or PIECE
// mino being drawn, or a floating selection. SOLVE would start from another board then
export const resolveBoardInfoBadge = (
    state: Readonly<State>, commentPending: boolean,
): BoardInfoBadge | undefined => {
    const { pages, currentIndex } = state.fumen;
    const conditions: BoardRateConditions = visibleBoardRateConditions(state);
    const hasRates = BOARD_RATE_KINDS.some(kind => conditions[kind].length > 0);
    if ((!state.mode.boardInfoVisible && !hasRates) || pages[currentIndex] === undefined
        || state.events.inferences.length > 0 || state.rectSelect.status === 'floating') {
        return undefined;
    }
    const board = resolvePcFinderBoard(pages, currentIndex);
    const keys = resolveBoardRateKeys(state, board, commentPending);
    return {
        keys,
        tappable: !isStrokeGoingOn(state),
        info: state.mode.boardInfoVisible ? boardInfoOf(board) : null,
        rates: BOARD_RATE_KINDS.flatMap(kind => (
            rateRowsOf(state, board, kind, conditions[kind], keys, commentPending)
        )),
    };
};

const row = (
    key: string, attributes: { [name: string]: string }, children: any,
    { maxWidth, padding } = { maxWidth: 'none', padding: '0 4px' },
) => div({
    key,
    ...attributes,
    style: style({
        maxWidth,
        padding,
        background: 'rgba(0, 0, 0, .6)',
        borderRadius: px(3),
        color: '#fff',
        display: 'flex',
        fontSize: px(10),
        fontVariantNumeric: 'tabular-nums',
        fontWeight: '600',
        lineHeight: px(LINE_HEIGHT),
        whiteSpace: 'nowrap',
    }),
}, children);

const resultAttributes = (result: BoardRateResult | null) => ({
    'data-status': result !== null ? result.status : 'pending',
    'data-success': result !== null && result.status === 'done' ? `${result.success}` : '',
    'data-total': result !== null && result.status === 'done' ? `${result.total}` : '',
});

const tapStyle = (tappable: boolean) => (
    tappable ? { cursor: 'pointer', pointerEvents: 'auto' as const } : { pointerEvents: 'none' as const }
);

const valueSpan = (
    { text, result }: BoardRateValue, attributes: { datatest: string }, solve: () => void, tappable: boolean,
) => span({
    key: attributes.datatest,
    ...attributes,
    ...resultAttributes(result),
    role: 'button',
    tabindex: 0,
    title: i18n.BoardInfo.Solve(),
    onclick: (event: MouseEvent) => {
        solve();
        event.preventDefault();
        event.stopPropagation();
    },
    onkeydown: (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
            solve();
            event.preventDefault();
            event.stopPropagation();
        }
    },
    style: style({ flex: '0 0 auto', whiteSpace: 'pre', ...tapStyle(tappable) }),
}, text);

const rateRow = (
    { kind, condition, fewest, settings, ...value }: BoardRateRow, fieldWidth: number, tappable: boolean,
    solve: (target: BoardRateTarget) => void,
) => {
    const isWide = SHORT_MIN_WIDTH <= fieldWidth;
    const solveValue = () => solve({ kind, condition, lines: value.lines });
    return row(`board-info-${kind}-row-${condition}`, {
        datatest: `board-info-${kind}-row`, 'data-condition': condition,
    }, [
        valueSpan(value, { datatest: `board-info-${kind}-rate` }, solveValue, tappable),
        ...(fewest !== null && (isWide || condition === 'none')
            ? [valueSpan(
                fewest, { datatest: 'board-info-pc-fewest-rate' },
                () => solve({ kind, condition, lines: fewest.lines }), tappable,
            )] : []),
        ...(isWide && settings !== '' ? [span({
            key: 'settings',
            datatest: `board-info-${kind}-settings`,
            // More room to tap; the rate itself is the button for the keyboard
            onclick: (event: MouseEvent) => {
                solveValue();
                event.preventDefault();
                event.stopPropagation();
            },
            style: style({
                color: 'rgba(255, 255, 255, .75)',
                fontWeight: '400',
                overflow: 'hidden',
                paddingLeft: px(6),
                textOverflow: 'ellipsis',
                ...tapStyle(tappable),
            }),
        }, settings)] : []),
    // The rates keep their size; only the settings are cut off where the field ends. Two rates fill a narrow field
    ], isWide ? { maxWidth: '100%', padding: '0 4px' } : { maxWidth: 'none', padding: '0 2px' });
};

// Sits in the gap above the field, and over its top rows where the gap is too small; further lines go below the
// first. Only the rates take a pointer: a tap opens SOLVE with what they stand for
export const boardInfoBadge = (
    { info, rates, keys, tappable }: BoardInfoBadge,
    { fieldTop, fieldWidth, actions }: {
        fieldTop: number;
        fieldWidth: number;
        actions: {
            syncBoardRate: (data: { keys: BoardRateKeys }) => void;
            stopBoardRate: () => void;
            commitCommentText: () => void;
            solveBoardRate: (data: BoardRateTarget) => void;
        };
    },
) => {
    const sync = () => {
        actions.syncBoardRate({ keys });
    };
    const solve = (target: BoardRateTarget) => {
        // The queue may still be in the comment being typed
        actions.commitCommentText();
        actions.solveBoardRate(target);
    };
    return div({
        key: 'board-info-badge',
        datatest: 'board-info-badge',
        'data-height': info !== null ? `${info.height}` : '',
        'data-blocks': info !== null ? `${info.blocks}` : '',
        'data-empty': info !== null ? `${info.empty}` : '',
        'data-pc-lines': info !== null && info.pcLines !== null ? `${info.pcLines}` : '',
        oncreate: sync,
        onupdate: sync,
        ondestroy: () => {
            actions.stopBoardRate();
        },
        style: style({
            alignItems: 'center',
            display: 'flex',
            flexDirection: 'column',
            left: '0',
            pointerEvents: 'none',
            position: 'absolute',
            top: px(Math.max(0, fieldTop - LINE_HEIGHT)),
            width: px(fieldWidth),
            zIndex: BADGE_Z_INDEX,
        }),
    }, [
        ...(info !== null ? [row('board-info-text', {}, boardInfoText(info, fieldWidth))] : []),
        ...rates.map(rate => rateRow(rate, fieldWidth, tappable, solve)),
    ]);
};
