import { div } from '@hyperapp/html';
import { BoardInfo, boardInfoOf } from '../../lib/board_info';
import { resolveBoardRateKeys, visibleBoardRateLines } from '../../lib/board_rate/key';
import { BoardRateKeys, BoardRateLine, BoardRateResult } from '../../lib/board_rate/types';
import { resolvePcFinderBoard } from '../../lib/pc_finder/start';
import { PcFinderOptions } from '../../lib/pc_finder/state';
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

export interface BoardRateRow {
    line: BoardRateLine;
    text: string;
    // null: waiting or calculating
    result: BoardRateResult | null;
}

export interface BoardInfoBadge {
    // null: the board info itself is off
    info: BoardInfo | null;
    rates: BoardRateRow[];
    keys: BoardRateKeys;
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

// One decimal, without showing a rate that is not 0% or 100% as one
const percentOf = (success: number, total: number): string => {
    const text = (success / total * 100).toFixed(1);
    if (text === '0.0' && 0 < success) {
        return '<0.1%';
    }
    if (text === '100.0' && success < total) {
        return '>99.9%';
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

const conditionText = (options: Pick<PcFinderOptions, 'condition' | 'tspinLines'>): string => {
    const { Tspin, Tss, Tsd, Tst, Quad, B2b } = i18n.BoardInfo.Condition;
    switch (options.condition) {
    case 'tspin': return `${[Tspin, Tss, Tsd, Tst][options.tspinLines]()} `;
    case 'quad': return `${Quad()} `;
    case 'b2b': return `${B2b()} `;
    default: return '';
    }
};

const rateRowOf = (state: Readonly<State>, line: BoardRateLine, key: string | null | undefined): BoardRateRow => {
    const entry = state.boardRate[line];
    // A result for another key is of another board, queue or setting
    const result = entry !== null && entry.key === key ? entry.result : null;
    const value = boardRateValue(result);
    const text = line === 'pc'
        ? i18n.BoardInfo.PcRate(state.pcFinder.options.lines, conditionText(state.pcFinder.options) + value)
        : i18n.BoardInfo.CoverRate(conditionText(state.coverFinder.options) + value);
    return { line, text, result };
};

// undefined when every line is off, or while the screen shows blocks that are not in the page yet: a COMP or PIECE
// mino being drawn, or a floating selection. SOLVE would start from another board then
export const resolveBoardInfoBadge = (
    state: Readonly<State>, commentPending: boolean,
): BoardInfoBadge | undefined => {
    const { pages, currentIndex } = state.fumen;
    const lines = visibleBoardRateLines(state);
    if ((!state.mode.boardInfoVisible && lines.length === 0) || pages[currentIndex] === undefined
        || state.events.inferences.length > 0 || state.rectSelect.status === 'floating') {
        return undefined;
    }
    const board = resolvePcFinderBoard(pages, currentIndex);
    const keys = resolveBoardRateKeys(state, board.commandField, commentPending);
    return {
        keys,
        info: state.mode.boardInfoVisible ? boardInfoOf(board) : null,
        rates: lines.map(line => rateRowOf(state, line, keys[line])),
    };
};

const row = (key: string, attributes: { [name: string]: string }, text: string) => div({
    key,
    ...attributes,
    style: style({
        background: 'rgba(0, 0, 0, .6)',
        borderRadius: px(3),
        color: '#fff',
        fontSize: px(10),
        fontVariantNumeric: 'tabular-nums',
        fontWeight: '600',
        lineHeight: px(LINE_HEIGHT),
        padding: '0 4px',
        whiteSpace: 'nowrap',
    }),
}, text);

const rateRow = ({ line, text, result }: BoardRateRow) => row(`board-info-${line}-rate`, {
    datatest: `board-info-${line}-rate`,
    'data-status': result !== null ? result.status : 'pending',
    'data-success': result !== null && result.status === 'done' ? `${result.success}` : '',
    'data-total': result !== null && result.status === 'done' ? `${result.total}` : '',
}, text);

// Sits in the gap above the field, and over its top rows where the gap is too small; further lines go below the
// first. It never takes a pointer
export const boardInfoBadge = (
    { info, rates, keys }: BoardInfoBadge,
    { fieldTop, fieldWidth, actions }: {
        fieldTop: number;
        fieldWidth: number;
        actions: { syncBoardRate: (data: { keys: BoardRateKeys }) => void; stopBoardRate: () => void };
    },
) => {
    const sync = () => {
        actions.syncBoardRate({ keys });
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
        ...rates.map(rateRow),
    ]);
};
