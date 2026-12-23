/**
 * @jest-environment jsdom
 */
import { Piece } from '../../lib/enums';
import { solverInputOriginOf } from '../../lib/solver_queue';
import { Field } from '../../lib/fumen/field';
import { COVER_FINDER_ELAPSED_ID, initialCoverFinderState } from '../../lib/cover_finder/state';

const mockMain = {
    onCoverFinderMessage: jest.fn(),
};
const mockActions = {
    openPage: jest.fn((data: { index: number }) => (state: any) => ({
        fumen: { ...state.fumen, currentIndex: data.index },
    })),
    selectTreeNode: jest.fn(() => () => undefined),
};
jest.mock('../../actions', () => ({ actions: mockActions, main: mockMain }));

// The real wrapper uses import.meta, which only the bundler understands
const mockWorker = {
    start: jest.fn((..._args: any[]): string | null => null),
    terminate: jest.fn(),
};
jest.mock('../../lib/cover_finder/CoverFinderWorkerWrapper', () => ({
    CoverFinderWorkerWrapper: jest.fn().mockImplementation(() => mockWorker),
}));

const mockSaveViewSettings = jest.fn();
jest.mock('../../memento', () => ({
    localStorageWrapper: {
        saveViewSettings: (...args: any[]) => mockSaveViewSettings(...args),
        loadViewSettings: () => ({}),
    },
}));

const mockShowToast = jest.fn();
jest.mock('../../lib/toast', () => ({ showToast: (...args: any[]) => mockShowToast(...args) }));

const mockCopy = jest.fn((text: string) => Promise.resolve(true));
jest.mock('../../lib/clipboard_copy', () => ({ copyTextToClipboard: (text: string) => mockCopy(text) }));

const mockStopClock = jest.fn();
const mockStartClock = jest.fn((..._args: any[]) => mockStopClock);
jest.mock('../../lib/finder_clock', () => ({ startFinderClock: (...args: any[]) => mockStartClock(...args) }));

// tslint:disable-next-line:no-var-requires
const { coverFinderActions } = require('../cover_finder');

// Two O pieces colored in the 4x2 hole left of the gray cells
const coloredBoard = (): Field => {
    const field = new Field({});
    for (let y = 0; y < 2; y += 1) {
        for (let x = 0; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, x < 4 ? Piece.O : Piece.Gray);
        }
    }
    return field;
};

const createState = (queueText = 'OO'): any => ({
    fumen: {
        pages: [{
            index: 0, field: { obj: coloredBoard() }, comment: { text: '' },
            flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
        }],
        currentIndex: 0,
    },
    mode: { rotationSystem: 'srs' },
    modal: { coldClearMenu: false, pcFinder: true, coverFinder: false },
    tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null },
    listView: {},
    editorPanel: {},
    editorUi: { solverTool: 'pc' },
    coldClear: { isRunning: false },
    replay: { analysis: { status: 'idle' } },
    coverFinder: { ...initialCoverFinderState, input: { ...initialCoverFinderState.input, queueText } },
});

const apply = (state: any, result: any): any => (result === undefined ? state : { ...state, ...result });
const dispatch = (state: any, name: string, data?: any): any => apply(state, coverFinderActions[name](data)(state));

const delta = (overrides: any = {}): any => ({
    runId: 1, total: 1, processed: 1, unionSuccess: 1, unionFail: 0, setupSuccess: [1], groupSuccess: [1],
    plainUnionSuccess: 1, setupPlainSuccess: [1], newFailQueues: [], newRepresentatives: [{ setup: 0, hold: 0, queue: 'OO', steps: [] }], ...overrides,
});

describe('cover finder actions', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('a run has its own clock, stopped with the elapsed time or with the result', () => {
        const running = dispatch(createState(), 'startCoverFinderSearch');
        expect(mockStartClock).toHaveBeenCalledTimes(1);
        expect(mockStartClock.mock.calls[0].slice(0, 2)).toEqual([
            COVER_FINDER_ELAPSED_ID, running.coverFinder.run.startedAt,
        ]);
        jest.advanceTimersByTime(3000);

        const stopped = dispatch(running, 'stopCoverFinderSearch');
        expect(stopped.coverFinder.run.elapsedMs).toBe(3000);
        expect(mockStopClock).toHaveBeenCalledTimes(1);

        dispatch(dispatch(createState(), 'startCoverFinderSearch'), 'onCoverFinderMessage', {
            response: delta({ type: 'done' }),
        });
        expect(mockStopClock).toHaveBeenCalledTimes(2);
    });

    test('a worker that cannot be started leaves no clock', () => {
        mockWorker.start.mockImplementationOnce(() => 'Worker is not supported');
        expect(dispatch(createState(), 'startCoverFinderSearch').coverFinder.run.status).toBe('failed');
        expect(mockStartClock).not.toHaveBeenCalled();
    });

    test('opening lowers the other solver flags and remembers the tool', () => {
        const state = dispatch(createState(), 'openCoverFinderModal');
        expect(state.modal).toEqual({ coldClearMenu: false, pcFinder: false, coverFinder: true });
        expect(state.editorUi.solverTool).toBe('cover');
        expect(mockSaveViewSettings.mock.calls[0][0].solverTool).toBe('cover');
    });

    test('opening loads a valid comment queue into Slots', () => {
        const base = createState('*p7');
        const state = {
            ...base,
            fumen: { ...base.fumen, pages: [{ ...base.fumen.pages[0], comment: { text: '#Q=[](O)O' } }] },
        };
        const opened = dispatch(state, 'openCoverFinderModal');

        expect(opened.coverFinder.input).toMatchObject({ queueFormat: 'slots', quizText: '#Q=[](O)O' });
        expect(opened.coverFinder.ui.commentQueueText).toBe('#Q=[](O)O');
    });

    test('options are normalized and saved apart from the PC finder ones', () => {
        const state = dispatch(createState(), 'setCoverFinderOptions', { mirror: 'include', timeLimitSec: 7 });
        expect(state.coverFinder.options.mirror).toBe('include');
        expect(state.coverFinder.options.timeLimitSec).toBe(60);
        const saved = mockSaveViewSettings.mock.calls[0][0];
        expect(saved.coverFinderMirror).toBe('include');
        expect(saved.pcFinderLines).toBeDefined();
    });

    test('the condition is kept and saved apart from the PC finder condition', () => {
        const state = dispatch(createState(), 'setCoverFinderOptions', {
            condition: 'tspin', tspinLines: 2, tspinMini: false,
        });
        expect(state.coverFinder.options).toMatchObject({ condition: 'tspin', tspinLines: 2, tspinMini: false });
        const saved = mockSaveViewSettings.mock.calls[0][0];
        expect(saved).toMatchObject({
            coverFinderCondition: 'tspin', coverFinderTspinLines: 2, coverFinderTspinMini: false,
        });
        // The PC finder keeps its own condition
        expect(saved.pcFinderCondition).toBe('none');
    });

    test('a search starts the worker, takes its own messages and ignores stale ones', () => {
        let state = dispatch(createState(), 'startCoverFinderSearch');
        expect(state.coverFinder.run.status).toBe('running');
        expect(state.coverFinder.run.runId).toBe(1);
        const request = mockWorker.start.mock.calls[0][0] as any;
        expect(request.setups).toHaveLength(1);
        expect(request.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.O] });

        expect(dispatch(state, 'onCoverFinderMessage', { response: { ...delta(), runId: 9, type: 'done' } }))
            .toBe(state);
        state = dispatch(state, 'onCoverFinderMessage', { response: { ...delta(), type: 'done' } });
        expect(state.coverFinder.run.status).toBe('done');
        expect(mockWorker.terminate).toHaveBeenCalled();
        // A message after the end changes nothing
        expect(dispatch(state, 'onCoverFinderMessage', { response: { ...delta(), type: 'progress' } })).toBe(state);
    });

    test('stopping keeps the partial result', () => {
        let state = dispatch(createState(), 'startCoverFinderSearch');
        state = dispatch(state, 'stopCoverFinderSearch');
        expect(state.coverFinder.run).toMatchObject({ status: 'stopped', stopReason: 'cancel' });
    });

    test('only setups with a sequence can be selected', () => {
        let state = dispatch(createState(), 'startCoverFinderSearch');
        state = dispatch(state, 'onCoverFinderMessage', { response: { ...delta(), type: 'done' } });
        state = dispatch(state, 'toggleCoverFinderSetup', { index: 0 });
        expect(state.coverFinder.run.selected).toEqual([0]);
        state = dispatch(state, 'toggleCoverFinderSetup', { index: 0 });
        expect(state.coverFinder.run.selected).toEqual([]);
        const noSequence = {
            ...state,
            coverFinder: {
                ...state.coverFinder,
                run: { ...state.coverFinder.run, setups: [{ success: 0 }] },
            },
        };
        expect(dispatch(noSequence, 'toggleCoverFinderSetup', { index: 0 })).toBe(noSequence);
    });

    test('Minimal becomes the selection: its setups with a sequence, with Tree on or off, none over the limit', () => {
        const withRun = (setups: number, minimal: number[], treeEnabled: boolean) => {
            const state = createState();
            const representative = { setup: 0, hold: 0, queue: 'OO', steps: [] };
            return {
                ...state,
                tree: { ...state.tree, enabled: treeEnabled },
                coverFinder: {
                    ...state.coverFinder,
                    run: {
                        ...state.coverFinder.run,
                        status: 'done',
                        selected: [9],
                        setups: Array.from({ length: setups }, (_, index) => (
                            index === 1 ? { success: 0, plainSuccess: 0 }
                                : { representative, success: 1, plainSuccess: 1 }
                        )),
                        minimal: { setups: minimal, optimal: true },
                    },
                },
            };
        };
        const selectedOf = (state: any) => dispatch(state, 'selectCoverMinimal').coverFinder.run.selected;
        expect(selectedOf(withRun(5, [3, 1, 0], true))).toEqual([3, 0]);
        expect(selectedOf(withRun(5, [3, 1, 0], false))).toEqual([3, 0]);
        const many = withRun(102, Array.from({ length: 102 }, (_, index) => index).filter(i => i !== 1), true);
        expect(selectedOf(many)).toEqual([9]);
        expect(mockShowToast).toHaveBeenCalled();
        const none = createState();
        expect(dispatch(none, 'selectCoverMinimal')).toBe(none);
    });

    test('a new search starts the result UI over, and replacing the document forgets the shapes read', () => {
        const started = dispatch({
            ...createState(),
            coverFinder: {
                ...createState().coverFinder,
                ui: { ...createState().coverFinder.ui, listLimit: 150, minimalOnly: true },
            },
        }, 'startCoverFinderSearch');
        expect(started.coverFinder.ui).toMatchObject({
            listLimit: 50, minimalOnly: false, previewExample: false,
        });
        // tslint:disable-next-line:no-var-requires
        const { coverFinderRuntime } = require('../../lib/cover_finder/state');
        // tslint:disable-next-line:no-var-requires
        const { resolveCoverTargets } = require('../../lib/cover_finder/targets');
        const pages = createState().fumen.pages;
        const read = () => resolveCoverTargets({
            pages, pageIndex: 0, tree: createState().tree, source: 'congruent', pagesEnd: null, rangeAll: true,
            rangeStart: 0, rangeEnd: 0, mirror: 'off',
        }).shape;
        const first = read();
        expect(read()).toBe(first);
        coverFinderRuntime.clearCaches();
        expect(read()).not.toBe(first);
    });

    test('copies every fail queue', async () => {
        let state = dispatch(createState(), 'startCoverFinderSearch');
        state = dispatch(state, 'onCoverFinderMessage', {
            response: { ...delta({ newFailQueues: ['ZZ', 'SS'], newRepresentatives: [] }), type: 'done' },
        });
        dispatch(state, 'copyCoverFinderFailQueues');
        expect(mockCopy).toHaveBeenCalledWith('ZZ\nSS');
    });

    test('manual queue and hold remember the page they were typed on until reset', () => {
        let state = dispatch(createState(''), 'setCoverFinderInput', { queueText: 'OO' });
        expect(state.coverFinder.ui.inputOriginPageIndex).toBe(0);
        // Changing only the target selection does not touch it
        state = dispatch({ ...state, fumen: { ...state.fumen, currentIndex: 1 } }, 'setCoverFinderInput', {
            pagesEnd: null,
        });
        expect(state.coverFinder.ui.inputOriginPageIndex).toBe(0);

        state = dispatch(state, 'setCoverFinderHoldPiece', { piece: Piece.T });
        expect(state.coverFinder.ui.inputOriginPageIndex).toBe(1);

        state = dispatch(state, 'resetCoverFinderInput');
        expect(state.coverFinder.input).toMatchObject({ queueText: '*p7', holdPiece: null, holdTouched: false });
        expect(state.coverFinder.ui.inputOriginPageIndex).toBeNull();

        state = dispatch(state, 'setCoverFinderInput', { queueText: 'OO' });
        state = dispatch(state, 'setCoverFinderInput', { queueText: '' });
        expect(state.coverFinder.ui.inputOriginPageIndex).toBeNull();
    });

    test('switching notation brings back the page that notation was typed on', () => {
        let state = dispatch(createState(''), 'setCoverFinderInput', { queueFormat: 'slots' });
        state = dispatch(state, 'setCoverFinderQueueText', { text: '#Q=[](T)IO' });
        state = dispatch(state, 'setCoverFinderInput', { queueFormat: 'pattern' });
        state = dispatch({ ...state, fumen: { ...state.fumen, currentIndex: 2 } }, 'setCoverFinderQueueText', {
            text: '*p4',
        });
        expect(state.coverFinder.ui).toMatchObject({ inputOriginPageIndex: 2, quizInputOriginPageIndex: 0 });

        state = dispatch(state, 'setCoverFinderInput', { queueFormat: 'slots' });
        expect(solverInputOriginOf(state.coverFinder.ui, state.coverFinder.input)).toBe(0);

        state = dispatch(state, 'resetCoverFinderInput');
        expect(state.coverFinder.ui).toMatchObject({ inputOriginPageIndex: null, quizInputOriginPageIndex: null });
    });
});
