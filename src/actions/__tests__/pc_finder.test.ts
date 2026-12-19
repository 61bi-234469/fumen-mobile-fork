/**
 * @jest-environment jsdom
 */
import { Piece } from '../../lib/enums';
import { solverInputOriginOf } from '../../lib/solver_queue';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import {
    defaultPcFinderOptions, initialPcFinderState, PC_FINDER_PAGE_SIZE, pcFinderImportTargets, PcFinderState,
    resetPcFinderForNewDocument,
} from '../../lib/pc_finder/state';
import { PC_FINDER_IMPORT_LIMIT, PcFinderResponse, PcFinderSolution } from '../../lib/pc_finder/types';

const mockMain = {
    onPcFinderMessage: jest.fn(),
    tickPcFinderClock: jest.fn(),
};
const mockActions = {
    openPage: jest.fn((data: { index: number }) => (state: any) => ({
        fumen: { ...state.fumen, currentIndex: data.index },
    })),
    selectTreeNode: jest.fn((data: { nodeId: string }) => (state: any) => ({
        tree: { ...state.tree, activeNodeId: data.nodeId },
    })),
    toggleTreeMode: jest.fn(() => (state: any) => ({
        tree: {
            ...state.tree,
            enabled: true,
            rootId: 'v',
            activeNodeId: 'n0',
            nodes: [
                { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
                { id: 'n0', parentId: 'v', pageIndex: 0, childrenIds: [] },
            ],
        },
    })),
};
jest.mock('../../actions', () => ({ actions: mockActions, main: mockMain }));

// The real wrapper uses import.meta, which only the bundler understands
const mockWorker = {
    // null: the worker started
    start: jest.fn((..._args: any[]): string | null => null),
    terminate: jest.fn(),
};
jest.mock('../../lib/pc_finder/PcFinderWorkerWrapper', () => ({
    PcFinderWorkerWrapper: jest.fn().mockImplementation(() => mockWorker),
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

// tslint:disable-next-line:no-var-requires
const { pcFinderActions } = require('../pc_finder');

const FLAGS = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };

// Two rows with the four leftmost columns empty
const board = (): Field => {
    const field = new Field({});
    for (let y = 0; y < 2; y += 1) {
        for (let x = 4; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
    }
    return field;
};

const createState = (overrides: { queueText?: string; pages?: Page[]; lines?: number } = {}): any => ({
    fumen: {
        pages: overrides.pages || [{ index: 0, field: { obj: board() }, comment: { text: '' }, flags: { ...FLAGS } }],
        currentIndex: 0,
    },
    mode: { rotationSystem: 'srs' },
    modal: { pcFinder: true },
    tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null },
    listView: {},
    editorPanel: {},
    editorUi: {},
    coldClear: { isRunning: false },
    replay: { analysis: { status: 'idle' } },
    pcFinder: {
        ...initialPcFinderState,
        options: { ...initialPcFinderState.options, lines: overrides.lines || 2 },
        input: {
            queueText: overrides.queueText !== undefined ? overrides.queueText : 'OO',
            holdPiece: null,
            holdTouched: false,
        },
    },
});

const apply = (state: any, result: any): any => (result === undefined ? state : { ...state, ...result });
const dispatch = (state: any, name: string, data?: any): any => apply(state, pcFinderActions[name](data)(state));

const solution = (id: string): PcFinderSolution => ({
    id, pieces: 'OO', hold: 0, queue: 'OO', steps: [], hasEarlyPc: false,
});

const delta = (overrides: Partial<PcFinderResponse> = {}): any => ({
    runId: 1, total: 1, success: 0, fail: 0, newFailQueues: [], newSolutions: [], newEarlyPcIds: [], ...overrides,
});

const message = (state: any, response: any): any => dispatch(state, 'onPcFinderMessage', { response });

describe('pc finder actions', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
    });

    afterEach(() => {
        // Stops the clock a test may have left running
        resetPcFinderForNewDocument(initialPcFinderState);
        jest.useRealTimers();
    });

    test('opening loads a valid comment queue into Slots', () => {
        const pages = [{
            index: 0, field: { obj: board() }, comment: { text: '#Q=[](O)OT' }, flags: { ...FLAGS },
        }] as Page[];
        const state = createState({ pages, queueText: '*p7' });
        const opened = dispatch({ ...state, modal: { pcFinder: false } }, 'openPcFinderModal');

        expect(opened.modal.pcFinder).toBe(true);
        expect(opened.pcFinder.input).toMatchObject({ queueFormat: 'slots', quizText: '#Q=[](O)OT', queueText: '*p7' });
        expect(opened.pcFinder.ui.quizInputOriginPageIndex).toBe(0);
    });

    test('opening keeps the input without a comment queue or while a search runs', () => {
        const plain = createState({ queueText: '*p7' });
        expect(dispatch(plain, 'openPcFinderModal').pcFinder.input).toBe(plain.pcFinder.input);

        const pages = [{
            index: 0, field: { obj: board() }, comment: { text: '#Q=[](O)OT' }, flags: { ...FLAGS },
        }] as Page[];
        const running = dispatch(createState({ pages }), 'startPcFinderSearch');
        expect(running.pcFinder.run.status).toBe('running');
        expect(dispatch(running, 'openPcFinderModal').pcFinder.input).toBe(running.pcFinder.input);
    });

    test('starts the worker with a request built from the page and the input', () => {
        const state = dispatch(createState(), 'startPcFinderSearch');

        expect(mockWorker.start).toHaveBeenCalledTimes(1);
        const request = mockWorker.start.mock.calls[0][0];
        expect(request).toMatchObject({
            runId: 1,
            rows: [1008, 1008],
            hold: 0,
            queues: { kind: 'fixed', draws: [Piece.O, Piece.O] },
            rotationSystem: 'srs',
            use180: false,
            softdrop: true,
            useHold: true,
            solutionLimit: 500,
            timeLimitMs: 60000,
        });
        expect(state.pcFinder.run).toMatchObject({ status: 'running', runId: 1, total: 1, phase: 'rate' });
        expect(state.pcFinder.run.origin).toMatchObject({ pageIndex: 0, kind: 'none', inputKind: 'fixed' });
    });

    test('opens a search for the minimal set on the minimal filter', () => {
        const base = dispatch(createState(), 'setPcFinderQueueFormat', { format: 'pattern' });
        const pattern = dispatch(base, 'setPcFinderQueueText', { text: '*p2' });
        expect(dispatch(pattern, 'startPcFinderSearch').pcFinder.ui.minimalOnly).toBe(false);

        const minimal = { ...pattern, pcFinder: {
            ...pattern.pcFinder, options: { ...pattern.pcFinder.options, findMinimal: true },
        } };
        const started = dispatch(minimal, 'startPcFinderSearch');
        expect(mockWorker.start.mock.calls[1][0]).toMatchObject({ findMinimal: true });
        expect(started.pcFinder.ui.minimalOnly).toBe(true);
    });

    test('only changes its own part of the state, so other workers keep running', () => {
        const state = createState();
        const started = pcFinderActions.startPcFinderSearch()(state);
        expect(Object.keys(started)).toEqual(['pcFinder']);

        const stopped = pcFinderActions.stopPcFinderSearch()({ ...state, ...started });
        expect(Object.keys(stopped)).toEqual(['pcFinder']);
    });

    test('routes worker messages and clock ticks through the app', () => {
        dispatch(createState(), 'startPcFinderSearch');
        const onMessage = mockWorker.start.mock.calls[0][1];
        const response = delta({ type: 'progress', phase: 'rate' });

        onMessage(response);
        expect(mockMain.onPcFinderMessage).toHaveBeenCalledWith({ response });

        jest.advanceTimersByTime(100);
        expect(mockMain.tickPcFinderClock).toHaveBeenCalledTimes(2);
    });

    test('does not start with an input that cannot run', () => {
        expect(pcFinderActions.startPcFinderSearch()(createState({ queueText: 'O' }))).toBeUndefined();
        expect(pcFinderActions.startPcFinderSearch()(createState({ queueText: '[' }))).toBeUndefined();
        expect(pcFinderActions.startPcFinderSearch()(createState({ queueText: '' }))).toBeUndefined();
        const classic = { ...createState(), mode: { rotationSystem: 'classic' } };
        expect(pcFinderActions.startPcFinderSearch()(classic)).toBeUndefined();
        expect(mockWorker.start).not.toHaveBeenCalled();
    });

    test('asks before a search over more than 5,040 queues', () => {
        const empty = [{ index: 0, field: { obj: new Field({}) }, comment: { text: '' }, flags: { ...FLAGS } }];
        // 10 pieces with Hold: 11 draws matter. 5,040 x 1 x 2 queues
        const initial = createState({ pages: empty, lines: 4, queueText: '*p7,TIO,[SZ]p1' });

        const warned = dispatch(initial, 'startPcFinderSearch');
        expect(warned.pcFinder.warning).toBe(10080);
        expect(warned.pcFinder.run.status).toBe('idle');
        expect(mockWorker.start).not.toHaveBeenCalled();

        const cancelled = dispatch(warned, 'cancelPcFinderWarning');
        expect(cancelled.pcFinder.warning).toBeNull();
        expect(mockWorker.start).not.toHaveBeenCalled();
    });

    test('refuses a search over more than 50,000 queues and continues a confirmed one', () => {
        const empty = [{ index: 0, field: { obj: new Field({}) }, comment: { text: '' }, flags: { ...FLAGS } }];
        const tooMany = createState({ pages: empty, lines: 4, queueText: '*p7,*p4' });
        expect(pcFinderActions.startPcFinderSearch({ confirmed: true })(tooMany)).toBeUndefined();

        const large = createState({ pages: empty, lines: 4, queueText: '*p7,TIO,[SZ]p1' });
        const warned = dispatch(large, 'startPcFinderSearch');
        expect(warned.pcFinder.warning).toBe(10080);

        const started = dispatch(warned, 'startPcFinderSearch', { confirmed: true });
        expect(started.pcFinder.warning).toBeNull();
        expect(started.pcFinder.run.status).toBe('running');
        expect(mockWorker.start.mock.calls[0][0].queues).toEqual({
            kind: 'pattern', pattern: '*P7,TIO,[SZ]P1', length: 11,
        });
    });

    test('ignores messages of another run and messages after the run ended', () => {
        const running = dispatch(createState(), 'startPcFinderSearch');

        expect(pcFinderActions.onPcFinderMessage({
            response: delta({ type: 'progress', phase: 'rate', runId: 7, success: 1 }),
        })(running)).toBeUndefined();

        const done = message(running, delta({ type: 'done', enumeration: 'complete', success: 1, queueCounts: {} }));
        expect(done.pcFinder.run.status).toBe('done');
        expect(pcFinderActions.onPcFinderMessage({
            response: delta({ type: 'progress', phase: 'enumerate', fail: 1 }),
        })(done)).toBeUndefined();
    });

    test('applies progress, then finishes and stops the worker', () => {
        let state = dispatch(createState(), 'startPcFinderSearch');

        state = message(state, delta({ type: 'progress', phase: 'rate', success: 1, newSolutions: [solution('a')] }));
        expect(state.pcFinder.run).toMatchObject({ status: 'running', success: 1, rateFinal: false });
        expect(state.pcFinder.run.solutions).toHaveLength(1);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);

        state = message(state, delta({ type: 'rateDone', success: 1 }));
        expect(state.pcFinder.run).toMatchObject({ status: 'running', phase: 'enumerate', rateFinal: true });

        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1,
            newSolutions: [solution('b')], newEarlyPcIds: ['a'], queueCounts: { a: 1, b: 1 },
        }));
        expect(state.pcFinder.run).toMatchObject({ status: 'done', enumeration: 'complete' });
        expect(state.pcFinder.run.solutions.map((item: PcFinderSolution) => item.id)).toEqual(['a', 'b']);
        expect(state.pcFinder.run.solutions[0].hasEarlyPc).toBe(true);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(2);
        // The modal is open: the result is on screen, no toast
        expect(mockShowToast).not.toHaveBeenCalled();
        jest.advanceTimersByTime(5000);
        expect(mockMain.tickPcFinderClock).not.toHaveBeenCalled();
    });

    test('keeps searching while the modal is closed and tells when it finishes', () => {
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = dispatch(state, 'closePcFinderModal');
        expect(state.modal.pcFinder).toBe(false);
        expect(state.pcFinder.run.status).toBe('running');
        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);

        state = message(state, delta({ type: 'done', enumeration: 'complete', success: 1, queueCounts: {} }));
        expect(state.pcFinder.run.status).toBe('done');
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('keeps the partial result when the worker stops by a limit or fails', () => {
        const running = message(
            dispatch(createState(), 'startPcFinderSearch'),
            delta({ type: 'progress', phase: 'rate', success: 1, newSolutions: [solution('a')] }),
        );

        const timedOut = message(running, delta({ type: 'stopped', reason: 'time', success: 1 }));
        expect(timedOut.pcFinder.run).toMatchObject({ status: 'stopped', stopReason: 'time', enumeration: 'stopped' });
        expect(timedOut.pcFinder.run.solutions).toHaveLength(1);

        const failed = message(running, { type: 'error', runId: 1, message: 'boom' });
        expect(failed.pcFinder.run).toMatchObject({ status: 'failed', errorMessage: 'boom' });
        expect(failed.pcFinder.run.solutions).toHaveLength(1);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(3);
    });

    test('a worker that cannot be started fails the run instead of leaving it running', () => {
        mockWorker.start.mockImplementationOnce(() => 'Worker is not supported');

        const state = dispatch(createState(), 'startPcFinderSearch');

        expect(state.pcFinder.run).toMatchObject({
            status: 'failed', runId: 1, errorMessage: 'Worker is not supported', enumeration: 'stopped',
        });
        expect(mockWorker.terminate).toHaveBeenCalled();
        // No clock was left ticking
        jest.advanceTimersByTime(5000);
        expect(mockMain.tickPcFinderClock).not.toHaveBeenCalled();
    });

    test('stopping terminates the worker and keeps what was found', () => {
        const running = message(
            dispatch(createState(), 'startPcFinderSearch'),
            delta({ type: 'progress', phase: 'rate', success: 1, newSolutions: [solution('a')] }),
        );

        const stopped = dispatch(running, 'stopPcFinderSearch');
        expect(stopped.pcFinder.run).toMatchObject({ status: 'stopped', stopReason: 'cancel', enumeration: 'stopped' });
        expect(stopped.pcFinder.run.solutions).toHaveLength(1);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(2);
        expect(pcFinderActions.stopPcFinderSearch()(stopped)).toBeUndefined();

        // Once every verdict is in, stopping only cuts the list: the rate stays final
        const listing = message(running, delta({ type: 'rateDone', success: 1 }));
        const cut = dispatch(listing, 'stopPcFinderSearch');
        expect(cut.pcFinder.run).toMatchObject({
            status: 'done', stopReason: 'cancel', rateFinal: true, enumeration: 'stopped',
        });
    });

    test('a new search replaces the previous run and its worker', () => {
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = message(state, delta({ type: 'done', enumeration: 'complete', success: 1, queueCounts: {} }));
        state = dispatch(state, 'startPcFinderSearch');

        expect(state.pcFinder.run).toMatchObject({ status: 'running', runId: 2, success: 0 });
        expect(mockWorker.start.mock.calls[1][0].runId).toBe(2);
        expect(pcFinderActions.onPcFinderMessage({ response: delta({ type: 'rateDone' }) })(state)).toBeUndefined();
    });

    test('replacing the document stops the search and drops the result', () => {
        const running = dispatch(createState(), 'startPcFinderSearch');
        mockWorker.terminate.mockClear();

        const reset = resetPcFinderForNewDocument(running.pcFinder as PcFinderState);

        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
        expect(reset.run).toMatchObject({ status: 'idle', runId: 2 });
        expect(reset.options).toBe(running.pcFinder.options);
        expect(reset.input).toBe(running.pcFinder.input);
        // A message still in flight from the stopped worker no longer matches
        expect(pcFinderActions.onPcFinderMessage({
            response: delta({ type: 'rateDone' }),
        })({ ...running, pcFinder: reset })).toBeUndefined();
        expect(resetPcFinderForNewDocument(initialPcFinderState)).toBe(initialPcFinderState);
    });

    test('rounds options into their ranges and saves them', () => {
        const state = dispatch(createState(), 'setPcFinderOptions', {
            lines: 11, solutionLimit: 123, timeLimitSec: 300, dropMode: 'hard', useHold: false,
        });

        expect(state.pcFinder.options).toEqual({
            ...defaultPcFinderOptions,
            lines: 10, useHold: false, use180: true, dropMode: 'hard', solutionLimit: 500, timeLimitSec: 300,
        });
        expect(mockSaveViewSettings).toHaveBeenCalledTimes(1);
        expect(mockSaveViewSettings.mock.calls[0][0]).toMatchObject({
            pcFinderLines: 10, pcFinderUseHold: false, pcFinderUse180: true, pcFinderDropMode: 'hard',
            pcFinderSolutionLimit: 500, pcFinderTimeLimitSec: 300,
        });

        dispatch(state, 'setPcFinderOptions', { lines: 3, persist: false });
        expect(mockSaveViewSettings).toHaveBeenCalledTimes(1);
    });

    test('input and options cannot change while a search is running', () => {
        const running = dispatch(createState(), 'startPcFinderSearch');

        expect(pcFinderActions.setPcFinderOptions({ lines: 3 })(running)).toBeUndefined();
        expect(pcFinderActions.setPcFinderQueueText({ text: 'II' })(running)).toBeUndefined();
        expect(pcFinderActions.setPcFinderHoldPiece({ piece: Piece.T })(running)).toBeUndefined();
        expect(pcFinderActions.startPcFinderSearch()(running)).toBeUndefined();
        expect(mockWorker.start).toHaveBeenCalledTimes(1);
    });

    test('the HOLD field keeps an explicit empty choice apart from an untouched field', () => {
        const state = createState();
        expect(state.pcFinder.input.holdTouched).toBe(false);

        const cleared = dispatch(state, 'setPcFinderHoldPiece', { piece: null });
        expect(cleared.pcFinder.input).toMatchObject({ holdPiece: null, holdTouched: true });

        const typed = dispatch(cleared, 'setPcFinderQueueText', { text: 'II' });
        expect(typed.pcFinder.input).toMatchObject({ queueText: 'II', holdTouched: true });
    });

    test('with Tree off one solution is selected at a time; with Tree on up to the limit', () => {
        expect(PC_FINDER_IMPORT_LIMIT).toBe(100);
        const solutions = Array.from({ length: PC_FINDER_IMPORT_LIMIT + 1 }, (_, index) => solution(`s${index}`));
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1, newSolutions: solutions, queueCounts: {},
        }));

        state = dispatch(state, 'togglePcFinderSolution', { id: 's0' });
        state = dispatch(state, 'togglePcFinderSolution', { id: 's1' });
        expect(state.pcFinder.run.selectedIds).toEqual(['s1']);
        state = dispatch(state, 'togglePcFinderSolution', { id: 's1' });
        expect(state.pcFinder.run.selectedIds).toEqual([]);
        expect(pcFinderActions.togglePcFinderSolution({ id: 'unknown' })(state)).toBeUndefined();

        state = { ...state, tree: { ...state.tree, enabled: true } };
        for (let index = 0; index < PC_FINDER_IMPORT_LIMIT; index += 1) {
            state = dispatch(state, 'togglePcFinderSolution', { id: `s${index}` });
        }
        expect(state.pcFinder.run.selectedIds).toHaveLength(PC_FINDER_IMPORT_LIMIT);
        expect(mockShowToast).not.toHaveBeenCalled();

        state = dispatch(state, 'togglePcFinderSolution', { id: `s${PC_FINDER_IMPORT_LIMIT}` });
        expect(state.pcFinder.run.selectedIds).toHaveLength(PC_FINDER_IMPORT_LIMIT);
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('shows more solutions page by page and copies every failing queue', async () => {
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = message(state, delta({
            type: 'done', enumeration: 'complete', total: 3, success: 1, fail: 2,
            newFailQueues: ['TT', 'SS'], queueCounts: {},
        }));

        expect(dispatch(state, 'showMorePcFinderSolutions').pcFinder.run.shownCount).toBe(PC_FINDER_PAGE_SIZE * 2);

        expect(pcFinderActions.copyPcFinderFailQueues()(state)).toBeUndefined();
        expect(mockCopy).toHaveBeenCalledWith('TT\nSS');
        await Promise.resolve();
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('the elapsed time follows the page clock while running', () => {
        const running = dispatch(createState(), 'startPcFinderSearch');
        jest.advanceTimersByTime(3000);

        const ticked = dispatch(running, 'tickPcFinderClock');
        expect(ticked.pcFinder.run.elapsedMs).toBeGreaterThanOrEqual(3000);

        const stopped = dispatch(ticked, 'stopPcFinderSearch');
        expect(pcFinderActions.tickPcFinderClock()(stopped)).toBeUndefined();
    });

    test('the queue text goes to the notation being edited and each keeps its own', () => {
        let state = dispatch(createState(), 'setPcFinderQueueFormat', { format: 'quiz' });
        state = dispatch(state, 'setPcFinderQueueText', { text: '#Q=[T](O)O' });
        expect(state.pcFinder.input.quizText).toBe('#Q=[T](O)O');
        expect(state.pcFinder.ui.quizInputOriginPageIndex).toBe(0);
        expect(state.pcFinder.ui.inputOriginPageIndex).toBeNull();

        state = dispatch(state, 'setPcFinderQueueFormat', { format: 'pattern' });
        state = dispatch(state, 'setPcFinderQueueText', { text: '*p4' });
        expect(state.pcFinder.input).toMatchObject({ queueText: '*p4', quizText: '#Q=[T](O)O' });

        // Slots and quiz share the fixed queue; reset keeps the chosen notation
        state = dispatch(state, 'setPcFinderQueueFormat', { format: 'slots' });
        state = dispatch(state, 'resetPcFinderInput');
        expect(state.pcFinder.input).toMatchObject({ queueFormat: 'slots', quizText: '', queueText: '*p7' });
        expect(state.pcFinder.ui).toMatchObject({ inputOriginPageIndex: null, quizInputOriginPageIndex: null });
    });

    test('switching notation brings back the page that notation was typed on', () => {
        let state = dispatch(createState(), 'setPcFinderQueueFormat', { format: 'slots' });
        state = dispatch(state, 'setPcFinderQueueText', { text: '#Q=[](T)IO' });
        state = dispatch(state, 'setPcFinderQueueFormat', { format: 'pattern' });
        state = dispatch({ ...state, fumen: { ...state.fumen, currentIndex: 2 } }, 'setPcFinderQueueText', {
            text: '*p4',
        });
        expect(state.pcFinder.ui).toMatchObject({ inputOriginPageIndex: 2, quizInputOriginPageIndex: 0 });

        // Back on slots, the fixed queue typed on page 1 is the one the search reads
        state = dispatch(state, 'setPcFinderQueueFormat', { format: 'slots' });
        expect(solverInputOriginOf(state.pcFinder.ui, state.pcFinder.input)).toBe(0);
        state = dispatch(state, 'setPcFinderQueueFormat', { format: 'pattern' });
        expect(solverInputOriginOf(state.pcFinder.ui, state.pcFinder.input)).toBe(2);
    });

    test('collapses setup on search start and manages preview, selection clear, and input resets', () => {
        let state = createState();
        state = dispatch(state, 'setPcFinderHoldPiece', { piece: Piece.I });
        expect(state.pcFinder.ui.inputOriginPageIndex).toBe(0);

        state = dispatch(state, 'resetPcFinderHoldPiece');
        expect(state.pcFinder.input.holdTouched).toBe(false);
        expect(state.pcFinder.ui.inputOriginPageIndex).toBe(0);

        state = dispatch(state, 'resetPcFinderInput');
        expect(state.pcFinder.input).toEqual({
            queueText: '*p7', quizText: '', queueFormat: 'pattern', holdPiece: null, holdTouched: false,
        });
        expect(state.pcFinder.ui.inputOriginPageIndex).toBeNull();

        state = dispatch(createState(), 'startPcFinderSearch');
        expect(state.pcFinder.ui.setupCollapsed).toBe(true);
        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1, newSolutions: [solution('a'), solution('b')],
            queueCounts: {},
        }));

        // Previewing a solution does not modify selectedIds
        state = dispatch(state, 'previewPcFinderSolution', { id: 'b' });
        expect(state.pcFinder.ui.previewId).toBe('b');
        expect(state.pcFinder.run.selectedIds).toEqual([]);

        // Selecting a solution for import does not modify previewId
        state = dispatch(state, 'togglePcFinderSolution', { id: 'a' });
        expect(state.pcFinder.run.selectedIds).toEqual(['a']);
        expect(state.pcFinder.ui.previewId).toBe('b');

        state = dispatch(state, 'clearPcFinderSelection');
        expect(state.pcFinder.run.selectedIds).toEqual([]);
        expect(state.pcFinder.ui.previewId).toBe('b');
    });

    test('a run imports every listed solution up to the limit until the individual mode is chosen', () => {
        const solutions = Array.from({ length: PC_FINDER_IMPORT_LIMIT + 3 }, (_, index) => solution(`s${index}`));
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1, newSolutions: solutions, queueCounts: {},
        }));
        state = dispatch(state, 'previewPcFinderSolution', { id: 's2' });
        expect(state.pcFinder.run.selectMode).toBe('all');
        expect(pcFinderImportTargets(state.pcFinder.run, state.pcFinder.ui).map(item => item.id))
            .toEqual(state.pcFinder.run.solutions.slice(0, PC_FINDER_IMPORT_LIMIT).map((item: any) => item.id));
        expect(pcFinderActions.setPcFinderSelectMode({ mode: 'all' })(state)).toBeUndefined();

        // The individual mode starts with nothing picked and keeps the preview
        state = dispatch(state, 'setPcFinderSelectMode', { mode: 'individual' });
        expect(state.pcFinder.run.selectMode).toBe('individual');
        expect(pcFinderImportTargets(state.pcFinder.run, state.pcFinder.ui)).toEqual([]);
        expect(state.pcFinder.ui.previewId).toBe('s2');

        state = { ...state, tree: { ...state.tree, enabled: true } };
        state = dispatch(state, 'togglePcFinderSolution', { id: 's5' });
        state = dispatch(state, 'togglePcFinderSolution', { id: 's1' });
        expect(pcFinderImportTargets(state.pcFinder.run, state.pcFinder.ui).map(item => item.id)).toEqual(['s5', 's1']);

        // Back to the whole list: the picks are dropped
        state = dispatch(state, 'setPcFinderSelectMode', { mode: 'all' });
        expect(state.pcFinder.run.selectedIds).toEqual([]);
        expect(pcFinderImportTargets(state.pcFinder.run, state.pcFinder.ui)).toHaveLength(PC_FINDER_IMPORT_LIMIT);

        // The filters the list shows apply to the whole mode
        const filtered = {
            ...state, pcFinder: { ...state.pcFinder, ui: { ...state.pcFinder.ui, pieceFilter: [Piece.T] } },
        };
        expect(pcFinderImportTargets(filtered.pcFinder.run, filtered.pcFinder.ui)).toEqual([]);
        expect(mockShowToast).not.toHaveBeenCalled();
    });

    test('returns to the origin page and enables Tree mode while keeping origin valid', () => {
        const twoPages: Page[] = [
            { index: 0, field: { obj: board() }, comment: { text: '' }, flags: { ...FLAGS } },
            { index: 1, field: { obj: board() }, comment: { text: '' }, flags: { ...FLAGS } },
        ];
        let state = dispatch(createState({ pages: twoPages }), 'startPcFinderSearch');
        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1, newSolutions: [solution('a')], queueCounts: {},
        }));

        // Move away to page 1, then jump back to origin page 0
        const moved = { ...state, fumen: { ...state.fumen, currentIndex: 1 } };
        const returned = dispatch(moved, 'returnToPcFinderOrigin');
        expect(mockActions.openPage).toHaveBeenCalledWith({ index: 0 });
        expect(returned.fumen.currentIndex).toBe(0);

        // Enabling Tree mode updates origin.nodeId and signature so multi-import stays valid
        const withTree = dispatch(returned, 'enableTreeForPcFinder');
        expect(mockActions.toggleTreeMode).toHaveBeenCalledTimes(1);
        expect(withTree.tree.enabled).toBe(true);
        expect(withTree.pcFinder.run.origin.nodeId).toBe('n0');
        expect(withTree.pcFinder.run.origin.signature).not.toBe(returned.pcFinder.run.origin.signature);
    });
});
