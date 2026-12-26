import { CoverFinderInput, CoverFinderOptions } from '../cover_finder/state';
import { FieldConstants, isMinoPiece, Piece } from '../enums';
import { Field } from '../fumen/field';
import { resolvePageCommentText } from '../pages';
import { PcFinderBoard, readPageQueue } from '../pc_finder/start';
import { PcFinderOptions } from '../pc_finder/state';
import { SolverCommentQueueUi } from '../solver_queue';
import { State } from '../../states';
import { resolveBoardRateConditions } from './conditions';
import { BoardCoverRateKind } from './cover_source';
import { pcRateLinesOf } from './settings';
import { BOARD_RATE_KINDS, BoardRateConditions, BoardRateKeys, boardRateLineOf, BoardRateSource } from './types';

// Settings that change what SOLVE lists or how long it runs, but not the rate. A setting added later is part of the
// key until it is named here
const PC_OPTIONS_LEFT_OUT: (keyof PcFinderOptions)[] = [
    // The lines are in the key as they are rated
    'lines',
    // So is the condition, which need not be the one set in SOLVE
    'condition', 'tspinLines',
    'solutionLimit', 'findMinimal', 'timeLimitSec', 'conditionTimeLimitSec',
];
const COVER_OPTIONS_LEFT_OUT: (keyof CoverFinderOptions)[] = ['condition', 'tspinLines', 'timeLimitSec'];
// The badge has sources of its own, which only read the current page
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

// Congruent only needs to know which cells are gray and which are coloured, whatever the colour
const shapeDigitOf = (cell: Piece): number => {
    if (cell === Piece.Empty) {
        return 0;
    }
    return isMinoPiece(cell) ? 2 : 1;
};

const COVER_KINDS: { kind: BoardCoverRateKind; digitOf: (cell: Piece) => number }[] = [
    { kind: 'cover', digitOf: cell => cell }, { kind: 'congruent', digitOf: shapeDigitOf },
];

const originOf = (ui: SolverCommentQueueUi | undefined) => (
    ui !== undefined ? [ui.inputOriginPageIndex, ui.quizInputOriginPageIndex, ui.commentQueueText] : null
);

/**
 * One string per rate, equal while the rate stays the same. The values are read out rather than compared by reference:
 * pages are edited in place.
 */
export const buildBoardRateKeys = (
    source: BoardRateSource, board: PcFinderBoard, conditions: BoardRateConditions,
): BoardRateKeys => {
    if (BOARD_RATE_KINDS.every(kind => conditions[kind].length === 0)) {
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
    const pcLines = conditions.pc.length > 0 ? pcRateLinesOf(board, pcFinder.options.lines) : [];
    if (pcLines.length > 0) {
        const pc = JSON.stringify([
            ...shared,
            // A perfect clear only needs to know which cells are filled
            cellsOf(board.commandField, cell => (cell !== Piece.Empty ? 1 : 0)),
            entriesOf(pcFinder.options, PC_OPTIONS_LEFT_OUT),
            entriesOf(pcFinder.input),
            originOf(pcFinder.ui),
        ]);
        const [aim, fewest]: (number | undefined)[] = pcLines;
        for (const condition of conditions.pc) {
            keys[boardRateLineOf('pc', condition)] = `${aim}:${pc}`;
            if (fewest !== undefined) {
                keys[boardRateLineOf('pcMin', condition)] = `${fewest}:${pc}`;
            }
        }
    }
    for (const { kind, digitOf } of COVER_KINDS) {
        if (conditions[kind].length === 0) {
            continue;
        }
        const cover = JSON.stringify([
            ...shared,
            cellsOf(board.commandField, digitOf),
            entriesOf(coverFinder.options, COVER_OPTIONS_LEFT_OUT),
            entriesOf(coverFinder.input, COVER_INPUT_LEFT_OUT),
            originOf(coverFinder.ui),
        ]);
        for (const condition of conditions[kind]) {
            keys[boardRateLineOf(kind, condition)] = cover;
        }
    }
    return keys;
};

export const visibleBoardRateConditions = (state: Readonly<State>): BoardRateConditions => {
    const {
        boardPcRateVisible, boardCoverRateVisible, boardCongruentRateVisible, boardRateConditions,
    } = state.mode;
    return {
        pc: boardPcRateVisible
            ? resolveBoardRateConditions(boardRateConditions.pc, state.pcFinder.options) : [],
        cover: boardCoverRateVisible
            ? resolveBoardRateConditions(boardRateConditions.cover, state.coverFinder.options) : [],
        congruent: boardCongruentRateVisible
            ? resolveBoardRateConditions(boardRateConditions.congruent, state.coverFinder.options) : [],
    };
};

export const boardRateSourceOf = (state: Readonly<State>): BoardRateSource => ({
    pages: state.fumen.pages,
    pageIndex: state.fumen.currentIndex,
    rotationSystem: state.mode.rotationSystem,
    pcFinder: state.pcFinder,
    coverFinder: state.coverFinder,
});

/**
 * The keys of the rates that are on. While a comment is being typed there are none: the typed text is not in the page
 * yet, and only the first change renders.
 */
export const resolveBoardRateKeys = (
    state: Readonly<State>, board: PcFinderBoard, commentPending: boolean,
): BoardRateKeys => {
    const conditions = visibleBoardRateConditions(state);
    if (commentPending) {
        const keys: BoardRateKeys = {};
        for (const kind of BOARD_RATE_KINDS) {
            conditions[kind].forEach((condition) => { keys[boardRateLineOf(kind, condition)] = null; });
        }
        return keys;
    }
    return buildBoardRateKeys(boardRateSourceOf(state), board, conditions);
};
