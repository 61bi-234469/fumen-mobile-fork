import { CoverFinderInput, CoverFinderOptions } from '../cover_finder/state';
import { FieldConstants, Piece } from '../enums';
import { Field } from '../fumen/field';
import { resolvePageCommentText } from '../pages';
import { readPageQueue } from '../pc_finder/start';
import { PcFinderOptions } from '../pc_finder/state';
import { SolverCommentQueueUi } from '../solver_queue';
import { State } from '../../states';
import { BOARD_RATE_LINES, BoardRateKeys, BoardRateLine, BoardRateSource } from './types';

// Settings that change what SOLVE lists or how long it runs, but not the rate. A setting added later is part of the
// key until it is named here
const PC_OPTIONS_LEFT_OUT: (keyof PcFinderOptions)[] = [
    'solutionLimit', 'findMinimal', 'timeLimitSec', 'conditionTimeLimitSec',
];
const COVER_OPTIONS_LEFT_OUT: (keyof CoverFinderOptions)[] = ['timeLimitSec'];
// The badge always rates the coloured minos of the current page
const COVER_INPUT_LEFT_OUT: (keyof CoverFinderInput)[] = [
    'source', 'pagesEnd', 'rangeAll', 'rangeStart', 'rangeEnd',
];

const entriesOf = <T extends object>(value: T, leftOut: (keyof T)[] = []): [string, unknown][] => (
    Object.keys(value).filter(name => leftOut.indexOf(name as keyof T) === -1).sort()
        .map((name): [string, unknown] => [name, value[name as keyof T]])
);

const cellsOf = (field: Field, digitOf: (piece: Piece) => number): string => {
    let cells = '';
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        for (let x = 0; x < FieldConstants.Width; x += 1) {
            cells += digitOf(field.get(x, y));
        }
    }
    return cells;
};

const originOf = (ui: SolverCommentQueueUi | undefined) => (
    ui !== undefined ? [ui.inputOriginPageIndex, ui.quizInputOriginPageIndex, ui.commentQueueText] : null
);

/**
 * One string per line that is on, equal while its rate stays the same. The values are read out rather than compared
 * by reference: pages are edited in place. `commandField` is the page's board before its piece.
 */
export const buildBoardRateKeys = (
    source: BoardRateSource, commandField: Field, lines: BoardRateLine[],
): BoardRateKeys => {
    if (lines.length === 0) {
        return {};
    }
    const { pages, pageIndex, rotationSystem, pcFinder, coverFinder } = source;
    const { piece, flags } = pages[pageIndex];
    const shared = [
        pageIndex,
        piece !== undefined ? [piece.type, piece.rotation, piece.coordinate.x, piece.coordinate.y] : null,
        flags.lock,
        flags.rise,
        flags.mirror,
        // Only the queue in the comment counts: other text can be edited without calculating again
        readPageQueue(resolvePageCommentText(pages, pageIndex)),
        rotationSystem,
    ];
    const keys: BoardRateKeys = {};
    if (lines.indexOf('pc') !== -1) {
        keys.pc = JSON.stringify([
            ...shared,
            // A perfect clear only needs to know which cells are filled
            cellsOf(commandField, cell => (cell !== Piece.Empty ? 1 : 0)),
            entriesOf(pcFinder.options, PC_OPTIONS_LEFT_OUT),
            entriesOf(pcFinder.input),
            originOf(pcFinder.ui),
        ]);
    }
    if (lines.indexOf('cover') !== -1) {
        keys.cover = JSON.stringify([
            ...shared,
            cellsOf(commandField, cell => cell),
            entriesOf(coverFinder.options, COVER_OPTIONS_LEFT_OUT),
            entriesOf(coverFinder.input, COVER_INPUT_LEFT_OUT),
            originOf(coverFinder.ui),
        ]);
    }
    return keys;
};

export const visibleBoardRateLines = (state: Readonly<State>): BoardRateLine[] => BOARD_RATE_LINES.filter(line => (
    line === 'pc' ? state.mode.boardPcRateVisible : state.mode.boardCoverRateVisible
));

export const boardRateSourceOf = (state: Readonly<State>): BoardRateSource => ({
    pages: state.fumen.pages,
    pageIndex: state.fumen.currentIndex,
    rotationSystem: state.mode.rotationSystem,
    pcFinder: state.pcFinder,
    coverFinder: state.coverFinder,
});

/**
 * The keys of the lines that are on. While a comment is being typed there are none: the typed text is not in the page
 * yet, and only the first change renders.
 */
export const resolveBoardRateKeys = (
    state: Readonly<State>, commandField: Field, commentPending: boolean,
): BoardRateKeys => {
    const lines = visibleBoardRateLines(state);
    if (commentPending) {
        return lines.reduce((keys, line): BoardRateKeys => ({ ...keys, [line]: null }), {} as BoardRateKeys);
    }
    return buildBoardRateKeys(boardRateSourceOf(state), commandField, lines);
};
