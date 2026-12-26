/**
 * @jest-environment jsdom
 */
import { initialCoverFinderState } from '../../cover_finder/state';
import * as coverPlan from '../../cover_finder/plan';
import { CoverRequest } from '../../cover_finder/types';
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { Page } from '../../fumen/types';
import { initialPcFinderState } from '../../pc_finder/state';
import { PC_FINDER_MEMO_LIMIT_SMALL, PcFinderRateRequest } from '../../pc_finder/types';
import { BOARD_RATE_CONDITIONS, resolveBoardRateConditions, withBoardRateCondition } from '../conditions';
import { BoardCoverRateSource } from '../cover_source';
import { BOARD_RATE_TIME_LIMIT_MS, planCoverRate, planPcRate } from '../plan';

// SOLVE itself, down to the request its worker gets
jest.mock('../../../actions', () => ({ actions: {}, main: {} }));
jest.mock('../../../memento', () => ({
    localStorageWrapper: {
        saveViewSettings: () => undefined,
        loadViewSettings: () => ({}),
        loadPcFinderPresets: () => [],
        loadCoverFinderPresets: () => [],
    },
}));
jest.mock('../../finder_clock', () => ({ startFinderClock: () => () => undefined }));
const mockStart = jest.fn((..._args: any[]): string | null => null);
jest.mock('../../pc_finder/PcFinderWorkerWrapper', () => ({
    PcFinderWorkerWrapper: jest.fn(() => ({ start: mockStart, terminate: jest.fn() })),
}));
jest.mock('../../cover_finder/CoverFinderWorkerWrapper', () => ({
    CoverFinderWorkerWrapper: jest.fn(() => ({ start: mockStart, terminate: jest.fn() })),
}));
// tslint:disable:no-var-requires
const { pcFinderActions } = require('../../../actions/pc_finder');
const { coverFinderActions } = require('../../../actions/cover_finder');
// tslint:enable:no-var-requires

const FLAGS = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };

// Gray from x = 4 on the lowest `rows` rows: one piece fits per row
const grayBoard = (rows = 2): Field => {
    const field = new Field({});
    for (let y = 0; y < rows; y += 1) {
        for (let x = 4; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
    }
    return field;
};
const withCells = (field: Field, piece: Piece, cells: [number, number][]): Field => {
    cells.forEach(([x, y]) => field.setToPlayField(x + y * 10, piece));
    return field;
};
const O_LEFT: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1]];
const pageOf = (extra: Partial<Page> = {}): Page => (
    { index: 0, field: { obj: grayBoard() }, comment: { text: '' }, flags: { ...FLAGS }, ...extra }
);
const quiz = (text: string): Partial<Page> => ({ comment: { text }, flags: { ...FLAGS, quiz: true } });
const placed = (type: Piece, x: number) => ({ type, rotation: Rotation.Spawn, coordinate: { x, y: 0 } });

const stateOf = (page: Partial<Page>, part: { pc?: any; cover?: any; more?: any } = {}): any => ({
    fumen: { pages: [pageOf(page), pageOf({ index: 1 })], currentIndex: 0 },
    mode: { rotationSystem: 'srsPlus' },
    modal: {},
    tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null },
    pcFinder: {
        ...initialPcFinderState,
        options: { ...initialPcFinderState.options, lines: 2, ...part.pc?.options },
        input: { ...initialPcFinderState.input, ...part.pc?.input },
        ui: { ...initialPcFinderState.ui, ...part.pc?.ui },
    },
    coverFinder: {
        ...initialCoverFinderState,
        options: { ...initialCoverFinderState.options, ...part.cover?.options },
        input: { ...initialCoverFinderState.input, ...part.cover?.input },
        ui: { ...initialCoverFinderState.ui, ...part.cover?.ui },
    },
    ...part.more,
});

const sourceOf = (state: any, coverSource: BoardCoverRateSource = 'colored') => ({
    coverSource,
    pages: state.fumen.pages,
    pageIndex: state.fumen.currentIndex,
    rotationSystem: state.mode.rotationSystem,
    pcFinder: state.pcFinder,
    coverFinder: state.coverFinder,
});
// Under the condition set in SOLVE, as the badge does unless others are picked
const conditionOf = (options: any) => resolveBoardRateConditions(['solve'], options)[0];
const pc = (state: any) => planPcRate(sourceOf(state), 'pc', conditionOf(state.pcFinder.options), 1);
const cover = (state: any) => planCoverRate(sourceOf(state), conditionOf(state.coverFinder.options), 1);

const solve = (state: any, group: any, open: string, start: string): any => {
    mockStart.mockClear();
    const opened = { ...state, ...group[open]()(state) };
    group[start]({ confirmed: true })(opened);
    return mockStart.mock.calls.length > 0 ? mockStart.mock.calls[0][0] : null;
};
const solvePc = (state: any): any => solve(state, pcFinderActions, 'openPcFinderModal', 'startPcFinderSearch');
const solveCover = (state: any): any => (
    solve(state, coverFinderActions, 'openCoverFinderModal', 'startCoverFinderSearch')
);

// The badge's own limits aside, both requests are the ones SOLVE sends
const expectSameAsSolve = (state: any): { pc: PcFinderRateRequest; cover: CoverRequest } => {
    const limits = { timeLimitMs: BOARD_RATE_TIME_LIMIT_MS, memoLimit: PC_FINDER_MEMO_LIMIT_SMALL };
    const before = JSON.stringify(state);
    const { solutionLimit, findMinimal, enumerateTimeLimitMs, ...rest } = solvePc(state);
    const pcPlan: any = pc(state);
    expect(pcPlan).toEqual({ request: { ...rest, ...limits, rateOnly: true } });
    const coverPlanned: any = cover(state);
    expect(coverPlanned).toEqual({ request: { ...solveCover(state), ...limits } });
    expect(JSON.stringify(state)).toBe(before);
    return { pc: pcPlan.request, cover: coverPlanned.request };
};

const NONE = { result: { status: 'none' } };

describe('board rate plans', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    const colored = { field: { obj: withCells(grayBoard(), Piece.O, O_LEFT) } };

    test('the default pattern on a coloured board', () => {
        const requests = expectSameAsSolve(stateOf(colored));
        expect(requests.pc.queues).toMatchObject({ kind: 'pattern', pattern: '*P7' });
        expect(requests.cover.setups).toHaveLength(1);
    });

    test('the settings of each solver', () => {
        const options = { useHold: false, use180: false, dropMode: 'hard', condition: 'b2b' };
        const requests = expectSameAsSolve(stateOf(colored, {
            pc: { options, input: { queueText: 'O,*p7', holdPiece: Piece.I, holdTouched: true } },
            cover: { options: { ...options, mirror: 'off' }, input: { queueText: '[OI]p1,*p7' } },
        }));
        expect(requests.pc).toMatchObject({ use180: false, softdrop: false, useHold: false, hold: Piece.I });
        expect(requests.pc.condition).toEqual({ kind: 'b2b' });
        expect(requests.cover.queues).toMatchObject({ pattern: '[OI]P1,*P7' });
    });

    test('a picked condition is rated as SOLVE does once it is set there, whatever is set now', () => {
        const colored = { field: { obj: withCells(grayBoard(4), Piece.T, [[0, 0], [1, 0], [2, 0], [1, 1]]) } };
        const kinds: string[] = [];
        for (const condition of BOARD_RATE_CONDITIONS) {
            const partOf = (options: any) => {
                const part = { options, input: { queueText: '*p7' } };
                return stateOf(colored, { pc: { ...part, options: { ...options, lines: 4 } }, cover: part });
            };
            const picked = partOf({ condition: 'tspin', tspinLines: 3 });
            const set = partOf(withBoardRateCondition({ condition: 'none', tspinLines: 0 }, condition));
            const pcPlan: any = planPcRate(sourceOf(picked), 'pc', condition, 1);
            expect(pcPlan).toEqual(pc(set));
            expect(pcPlan.request.condition).toEqual(solvePc(set).condition);
            expect(planCoverRate(sourceOf(picked), condition, 1)).toEqual(cover(set));
            kinds.push(JSON.stringify(pcPlan.request.condition));
        }
        expect(new Set(kinds).size).toBe(BOARD_RATE_CONDITIONS.length);
    });

    test('Congruent rates the shape as SOLVE does, without listing its setups', () => {
        // Eight cells in two colours, neither a whole number of pieces
        const cells: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1]];
        const field = withCells(withCells(grayBoard(), Piece.O, cells), Piece.T, [[3, 1]]);
        const options = { condition: 'tspin', tspinLines: 1, mirror: 'off', useHold: false };
        for (const part of [{}, { options }]) {
            // The source set in SOLVE makes no difference to the badge
            const state = stateOf({ field: { obj: field } }, { cover: { ...part, input: { source: 'multiPage' } } });
            const condition = conditionOf(state.coverFinder.options);
            expect(planCoverRate(sourceOf(state), condition, 1)).toEqual(NONE);
            const planned: any = planCoverRate(sourceOf(state, 'congruent'), condition, 1);
            const solved = solveCover(stateOf(
                { field: { obj: field } }, { cover: { ...part, input: { source: 'congruent' } } },
            ));
            expect(solved.shapes[0].cells).toHaveLength(8);
            expect(solved.unionOnly).toBeUndefined();
            expect(planned).toEqual({ request: {
                ...solved, timeLimitMs: BOARD_RATE_TIME_LIMIT_MS, memoLimit: PC_FINDER_MEMO_LIMIT_SMALL,
                unionOnly: true,
            } });
        }
    });

    test('Congruent rates nothing without a shape of whole pieces, and names the queue it needs', () => {
        const congruent = (cells: [number, number][], input: any = {}) => planCoverRate(
            sourceOf(stateOf({ field: { obj: withCells(grayBoard(), Piece.I, cells) } }, { cover: { input } }), 'congruent'),
            'none', 1,
        );
        expect(congruent([])).toEqual(NONE);
        expect(congruent([[0, 0], [1, 0], [2, 0]])).toEqual(NONE);
        expect(congruent([[0, 0], [1, 0], [2, 0], [0, 5]])).toEqual(NONE);
        const two: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1]];
        expect(congruent(two, { queueText: '*p1' })).toEqual({ result: { status: 'need', required: 2 } });
    });

    test('a line count the cells do not allow gives way, and the fewest lines are rated beside it', () => {
        const linesOf = (rows: number, lines: number) => {
            const state = (setting: number) => stateOf(
                { field: { obj: grayBoard(rows) } }, { pc: { options: { lines: setting } } },
            );
            const solveAt = (setting: number) => {
                const { solutionLimit, findMinimal, enumerateTimeLimitMs, timeLimitMs, memoLimit, ...rest }
                    = solvePc(state(setting));
                return rest;
            };
            return (['pc', 'pcMin'] as const).map((line) => {
                const planned: any = planPcRate(sourceOf(state(lines)), line, 'none', 1);
                if ('result' in planned) {
                    return planned.result.status;
                }
                // The request SOLVE sends once its Lines is set to this count
                expect(planned.request).toMatchObject(solveAt(planned.request.rows.length));
                return planned.request.rows.length;
            });
        };
        // Three rows left of four
        expect(linesOf(3, 4)).toEqual([3, 'none']);
        expect(linesOf(4, 5)).toEqual([4, 'none']);
        // Higher than the setting
        expect(linesOf(4, 2)).toEqual([4, 'none']);
        // The last two of four lines, or their start
        expect(linesOf(2, 4)).toEqual([4, 2]);
    });

    test('a placed piece leaves the queue for PC only', () => {
        const requests = expectSameAsSolve(stateOf({ piece: placed(Piece.O, 0), ...quiz('#Q=[](O)OIT') }));
        // One piece is left to place: with HOLD the first two draws matter
        expect(requests.pc.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.I] });
        expect(requests.cover.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.O] });
    });

    test('the comment gives way to what was typed on the same page, and to nothing else', () => {
        const page = { ...colored, ...quiz('#Q=[](I)OT') };
        const typed = (pageIndex: number) => {
            const part = {
                input: { queueFormat: 'slots', quizText: '#Q=[](L)JS' }, ui: { quizInputOriginPageIndex: pageIndex },
            };
            return stateOf(page, { pc: part, cover: part });
        };
        expect(expectSameAsSolve(typed(0)).pc.queues).toMatchObject({ draws: [Piece.L, Piece.J] });
        expect(expectSameAsSolve(typed(1)).pc.queues).toMatchObject({ draws: [Piece.I, Piece.O] });
        const pattern = { input: { queueText: '[LJ]p2,S' }, ui: { inputOriginPageIndex: 0 } };
        expect(expectSameAsSolve(stateOf(page, { pc: pattern, cover: pattern })).pc.queues)
            .toMatchObject({ pattern: '[LJ]P2,S' });
    });

    test('a fixed queue typed on another page gives no rate, a pattern does', () => {
        const fixed = {
            input: { queueFormat: 'quiz', quizText: '#Q=[](O)IT' }, ui: { quizInputOriginPageIndex: 1 },
        };
        const state = stateOf(colored, { pc: fixed, cover: fixed });
        expect([pc(state), cover(state)]).toEqual([NONE, NONE]);
        const pattern = { input: { queueText: '*p6' }, ui: { inputOriginPageIndex: 1 } };
        expect(expectSameAsSolve(stateOf(colored, { pc: pattern, cover: pattern })).pc.queues)
            .toMatchObject({ pattern: '*P6' });
    });

    test('a queue loaded from the comment gives no rate once the page has none left', () => {
        const loaded = (quizText: string) => {
            const part = {
                input: { quizText, queueFormat: 'slots' },
                ui: { quizInputOriginPageIndex: 0, commentQueueText: '#Q=[](O)' },
            };
            return { pc: part, cover: part };
        };
        // The O of the comment is the piece now placed: SOLVE would place it once more
        const used = stateOf({ piece: placed(Piece.O, 0), ...quiz('#Q=[](O)') }, loaded('#Q=[](O)'));
        expect(pc(used)).toEqual(NONE);
        expect(solvePc(used)).not.toBeNull();
        expect(cover(used)).toMatchObject({ request: { queues: { draws: [Piece.O] } } });
        // The comment was deleted
        const cleared = stateOf(colored, loaded('#Q=[](O)'));
        expect([pc(cleared), cover(cleared)]).toEqual([NONE, NONE]);
        // Typed over the loaded queue
        expect(expectSameAsSolve(stateOf(colored, loaded('#Q=[](T)IO'))).cover.queues)
            .toMatchObject({ draws: [Piece.T, Piece.I] });
    });

    test('an empty fixed input follows the page queue, and without one there is no rate', () => {
        const empty = { input: { queueFormat: 'slots', quizText: '' }, ui: { quizInputOriginPageIndex: 1 } };
        expect(expectSameAsSolve(stateOf({ ...colored, ...quiz('#Q=[](I)OT') }, { pc: empty, cover: empty })).pc.queues)
            .toMatchObject({ draws: [Piece.I, Piece.O] });
        const state = stateOf(colored, { pc: empty, cover: empty });
        expect([pc(state), cover(state)]).toEqual([NONE, NONE]);
    });

    test('COVER rates the coloured minos of this page whatever source SOLVE has', () => {
        const input = { source: 'multiPage', rangeAll: false, rangeStart: 1, rangeEnd: 1, pagesEnd: 1 };
        const state = stateOf(colored, { cover: { input } });
        expect(cover(state)).toEqual(cover(stateOf(colored)));
        expect(state.coverFinder.input.source).toBe('multiPage');
    });

    test('a short queue tells how many pieces are needed; other errors give no rate', () => {
        const need = (required: number) => ({ result: { required, status: 'need' } });
        const empty = { field: { obj: new Field({}) } };
        expect(pc(stateOf(empty, { pc: { options: { lines: 4 } } }))).toEqual(need(10));
        const held = { options: { lines: 4 }, input: { holdPiece: Piece.T, holdTouched: true } };
        expect(pc(stateOf(empty, { pc: held }))).toEqual(need(9));
        expect(cover(stateOf(empty))).toEqual(NONE);
        const short = stateOf({ field: { obj: withCells(grayBoard(4), Piece.O, [
            ...O_LEFT, [2, 0], [3, 0], [2, 1], [3, 1], [0, 2], [1, 2], [0, 3], [1, 3],
        ]) } }, { cover: { input: { queueText: 'O' } } });
        expect(cover(short)).toEqual(need(3));
        const classic = stateOf(colored, { more: { mode: { rotationSystem: 'classic' } } });
        expect([pc(classic), cover(classic)]).toEqual([NONE, NONE]);
        const bad = { input: { queueText: '[' } };
        const syntax = stateOf(colored, { pc: bad, cover: bad });
        expect([pc(syntax), cover(syntax)]).toEqual([NONE, NONE]);
        // Hard drop only cannot end on a T-spin
        expect(pc(stateOf(colored, { pc: { options: { condition: 'tspin', dropMode: 'hard' } } }))).toEqual(NONE);
    });

    test('PC rates up to 5040 queues and eight pieces, and a single queue on any board', () => {
        const eight = { field: { obj: withCells(new Field({}), Piece.Gray, [0, 1, 2, 3].flatMap(
            (y): [number, number][] => [[8, y], [9, y]],
        )) } };
        const four = (input: any) => ({ pc: { input, options: { lines: 4 } } });
        const hold = { holdPiece: Piece.T, holdTouched: true };
        expect(pc(stateOf(eight, four(hold)))).toMatchObject({ request: { rateOnly: true } });
        expect(pc(stateOf(eight, four({ queueText: '*p7,*p1' })))).toEqual(NONE);
        const open = { field: { obj: new Field({}) } };
        expect(pc(stateOf(open, four({ queueText: 'IOTLJSZIO[TI]p1' })))).toEqual(NONE);
        expect(pc(stateOf(open, four({ queueText: 'IOTLJSZIOT' })))).toMatchObject({ request: { rateOnly: true } });
    });

    test('COVER does not look for minos among more than 48 coloured cells', () => {
        const resolve = jest.spyOn(coverPlan, 'resolveCoverPlan');
        const filled = (count: number) => withCells(new Field({}), Piece.I, Array.from(
            { length: count }, (_, i): [number, number] => [i % 8, Math.floor(i / 8)],
        ));
        expect(cover(stateOf({ field: { obj: filled(49) } }))).toEqual(NONE);
        // The placed piece counts too
        expect(cover(stateOf({ field: { obj: filled(48) }, piece: placed(Piece.O, 8) }))).toEqual(NONE);
        expect(resolve).not.toHaveBeenCalled();
        cover(stateOf({ field: { obj: filled(48) } }));
        expect(resolve).toHaveBeenCalledTimes(1);
    });
});
