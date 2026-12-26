/**
 * @jest-environment jsdom
 */
import { initialCoverFinderState } from '../../lib/cover_finder/state';
import { Piece } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { initialPcFinderState } from '../../lib/pc_finder/state';

const mockActions: any = {};
jest.mock('../../actions', () => ({ actions: mockActions, main: {} }));
jest.mock('../../states', () => ({ resources: { comment: undefined } }));

const mockPcWorker = { start: jest.fn((..._args: any[]): string | null => null), terminate: jest.fn() };
const mockCoverWorker = { start: jest.fn((..._args: any[]): string | null => null), terminate: jest.fn() };
jest.mock('../../lib/pc_finder/PcFinderWorkerWrapper', () => ({
    PcFinderWorkerWrapper: jest.fn(() => mockPcWorker),
}));
jest.mock('../../lib/cover_finder/CoverFinderWorkerWrapper', () => ({
    CoverFinderWorkerWrapper: jest.fn(() => mockCoverWorker),
}));

const mockPersist = jest.fn();
jest.mock('../view_settings', () => ({ persistViewSettings: (...args: any[]) => mockPersist(...args) }));
jest.mock('../../memento', () => ({
    localStorageWrapper: { loadPcFinderPresets: () => [], loadCoverFinderPresets: () => [] },
}));
jest.mock('../../lib/toast', () => ({ showToast: jest.fn() }));
jest.mock('../../lib/clipboard_copy', () => ({ copyTextToClipboard: jest.fn() }));
jest.mock('../../lib/finder_clock', () => ({ startFinderClock: () => jest.fn() }));

// tslint:disable:no-var-requires
const { boardRateActions } = require('../board_rate');
Object.assign(
    mockActions, require('../pc_finder').pcFinderActions, require('../cover_finder').coverFinderActions,
);
// tslint:enable:no-var-requires

// Six gray columns and an O on the bottom two rows: 2L leaves one piece and 4L six
const newField = (): Field => {
    const field = new Field({});
    for (let y = 0; y < 2; y += 1) {
        for (let x = 4; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
        field.setToPlayField(y * 10, Piece.O);
        field.setToPlayField(1 + y * 10, Piece.O);
    }
    return field;
};

const createState = ({ comment = '', pc = {}, cover = {} }: { comment?: string; pc?: any; cover?: any } = {}): any => ({
    fumen: {
        pages: [{
            index: 0, field: { obj: newField() }, comment: { text: comment },
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
        }],
        currentIndex: 0,
    },
    mode: { rotationSystem: 'srs', boardCoverRateSource: 'colored' },
    modal: { pcFinder: false, coverFinder: false },
    tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null },
    editorUi: { solverTool: 'ai' },
    pageStrip: { open: false },
    pcFinder: { ...initialPcFinderState, ...pc },
    coverFinder: { ...initialCoverFinderState, ...cover },
});

const solve = (state: any, target: any): any => ({ ...state, ...boardRateActions.solveBoardRate(target)(state) });

describe('solveBoardRate', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test.each([[4, 4], [2, 2]])('searches a PC with the lines and the condition of the rate (%dL)', (lines, rows) => {
        const state = solve(createState(), { lines, kind: 'pc', condition: 'tsd' });
        expect(state.modal).toMatchObject({ pcFinder: true, coverFinder: false });
        expect(state.editorUi.solverTool).toBe('pc');
        const options = { ...initialPcFinderState.options, lines, condition: 'tspin', tspinLines: 2 };
        expect(state.pcFinder.options).toEqual(options);
        // Kept like settings changed in SOLVE
        expect(mockPersist).toHaveBeenLastCalledWith(expect.anything(), { pcFinderOptions: options });
        expect(state.pcFinder.run).toMatchObject({ status: 'running', origin: { options } });
        expect(state.pcFinder.ui.setupCollapsed).toBe(true);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(1);
        const [request] = mockPcWorker.start.mock.calls[0];
        expect(request.rows).toHaveLength(rows);
        expect(request.condition).toMatchObject({ kind: 'tspin', lines: 2 });
        expect(request.rateOnly).toBeUndefined();
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
    });

    test('takes a condition away that is not the one of the rate', () => {
        const options = { ...initialPcFinderState.options, condition: 'b2b', lines: 2 };
        const state = solve(createState({ pc: { options } }), { kind: 'pc', condition: 'none', lines: 2 });
        expect(state.pcFinder.options).toEqual({ ...options, condition: 'none' });
        expect(state.pcFinder.run.status).toBe('running');
    });

    test('searches with the queue in the comment, as the rate does', () => {
        const state = solve(createState({ comment: '#Q=[T](O)IS' }), { kind: 'pc', condition: 'none', lines: 2 });
        expect(state.pcFinder.input).toMatchObject({ queueFormat: 'slots', quizText: '#Q=[T](O)IS' });
        expect(state.pcFinder.run).toMatchObject({ status: 'running', total: 1 });
    });

    test('searches COVER on the coloured minos of the current page', () => {
        const input = { ...initialCoverFinderState.input, source: 'multiPage' };
        const state = solve(createState({ cover: { input } }), { kind: 'cover', condition: 'b2b', lines: null });
        expect(state.modal).toMatchObject({ pcFinder: false, coverFinder: true });
        expect(state.coverFinder.input.source).toBe('colored');
        expect(state.coverFinder.options).toEqual({ ...initialCoverFinderState.options, condition: 'b2b' });
        expect(state.coverFinder.run.status).toBe('running');
        expect(mockCoverWorker.start).toHaveBeenCalledTimes(1);
        expect(mockCoverWorker.start.mock.calls[0][0].setups).toHaveLength(1);
        expect(mockPcWorker.start).not.toHaveBeenCalled();
    });

    test('searches COVER on the shape when the rate is for Congruent', () => {
        const state = createState();
        state.mode.boardCoverRateSource = 'congruent';
        const next = solve(state, { kind: 'cover', condition: 'none', lines: null });
        expect(next.coverFinder.input.source).toBe('congruent');
        expect(next.coverFinder.run.status).toBe('running');
        const [request] = mockCoverWorker.start.mock.calls[0];
        expect(request).toMatchObject({ setups: [], shapes: [{ cells: [0, 1, 10, 11], groups: 1 }] });
        // SOLVE lists the setups as well
        expect(request.unionOnly).toBeUndefined();
    });

    test('opens SOLVE with its settings unfolded when nothing can be searched', () => {
        // An odd number of cells: no line count, so the one of SOLVE stays
        const done = { ...initialPcFinderState.run, status: 'done' };
        const ui = { ...initialPcFinderState.ui, setupCollapsed: true };
        const state = createState({ pc: { ui, run: done } });
        state.fumen.pages[0].field.obj.setToPlayField(25, Piece.Gray);
        const next = solve(state, { kind: 'pc', condition: 'none', lines: null });
        expect(next.modal.pcFinder).toBe(true);
        expect(next.pcFinder.options.lines).toBe(initialPcFinderState.options.lines);
        expect(next.pcFinder.ui.setupCollapsed).toBe(false);
        expect(next.pcFinder.run).toBe(done);
        expect(mockPcWorker.start).not.toHaveBeenCalled();
    });

    test.each(['pc', 'cover'])('does not search with the queue of another page (%s)', (kind) => {
        const queue = { queueFormat: 'quiz', quizText: '#Q=[T](O)IS' };
        const ui = { quizInputOriginPageIndex: 3 };
        const state = createState({
            pc: { input: { ...initialPcFinderState.input, ...queue }, ui: { ...initialPcFinderState.ui, ...ui } },
            cover: {
                input: { ...initialCoverFinderState.input, ...queue }, ui: { ...initialCoverFinderState.ui, ...ui },
            },
        });
        const next = solve(state, { kind, condition: 'none', lines: kind === 'pc' ? 2 : null });
        expect(next.modal).toMatchObject({ pcFinder: kind === 'pc', coverFinder: kind === 'cover' });
        expect(mockPcWorker.start).not.toHaveBeenCalled();
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
    });

    test.each(['pc', 'cover'])('only shows a search that is already running (%s)', (kind) => {
        const state = createState({
            pc: { run: { ...initialPcFinderState.run, status: 'running' } },
            cover: { run: { ...initialCoverFinderState.run, status: 'running' } },
        });
        const next = solve(state, { kind, condition: 'b2b', lines: kind === 'pc' ? 2 : null });
        expect(next.modal).toMatchObject({ pcFinder: kind === 'pc', coverFinder: kind === 'cover' });
        expect(next.pcFinder.options).toBe(state.pcFinder.options);
        expect(next.coverFinder.options).toBe(state.coverFinder.options);
        expect(next.pcFinder.run).toBe(state.pcFinder.run);
        expect(mockPcWorker.start).not.toHaveBeenCalled();
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
    });
});
