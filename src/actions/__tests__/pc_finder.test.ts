/**
 * @jest-environment jsdom
 */
import { Piece } from '../../lib/enums';
import { solverInputOriginOf } from '../../lib/solver_queue';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import {
    defaultPcFinderOptions, initialPcFinderState, PC_FINDER_ELAPSED_ID, PC_FINDER_PAGE_SIZE, pcFinderImportTargets,
    PcFinderState, resetPcFinderForNewDocument,
} from '../../lib/pc_finder/state';
import {
    matchesPcFinderPreset, PC_FINDER_PRESET_LIMIT, pcFinderPresetId,
} from '../../lib/pc_finder/presets';
import { PC_FINDER_IMPORT_LIMIT, PcFinderResponse, PcFinderSolution } from '../../lib/pc_finder/types';

const mockMain = {
    onPcFinderMessage: jest.fn(),
};
const mockActions = {
    openPage: jest.fn((data: { index: number }) => (state: any) => ({
        fumen: { ...state.fumen, currentIndex: data.index },
    })),
    selectTreeNode: jest.fn((data: { nodeId: string }) => (state: any) => ({
        tree: { ...state.tree, activeNodeId: data.nodeId },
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
const mockLoadPresets = jest.fn((): any => []);
const mockSavePresets = jest.fn((..._args: any[]): boolean => true);
jest.mock('../../memento', () => ({
    localStorageWrapper: {
        saveViewSettings: (...args: any[]) => mockSaveViewSettings(...args),
        loadViewSettings: () => ({}),
        loadPcFinderPresets: () => mockLoadPresets(),
        savePcFinderPresets: (...args: any[]) => mockSavePresets(...args),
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

    test('routes worker messages through the app and starts the clock of the run', () => {
        const started = dispatch(createState(), 'startPcFinderSearch');
        const onMessage = mockWorker.start.mock.calls[0][1];
        const response = delta({ type: 'progress', phase: 'rate' });

        onMessage(response);
        expect(mockMain.onPcFinderMessage).toHaveBeenCalledWith({ response });

        expect(mockStartClock).toHaveBeenCalledTimes(1);
        expect(mockStartClock.mock.calls[0].slice(0, 2)).toEqual([
            PC_FINDER_ELAPSED_ID, started.pcFinder.run.startedAt,
        ]);
        expect(mockStopClock).not.toHaveBeenCalled();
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
        expect(mockStopClock).toHaveBeenCalledTimes(1);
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
        expect(mockStartClock).not.toHaveBeenCalled();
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

    test('solutions are selected in order up to the limit, with Tree on or off', () => {
        expect(PC_FINDER_IMPORT_LIMIT).toBe(100);
        const solutions = Array.from({ length: PC_FINDER_IMPORT_LIMIT + 1 }, (_, index) => solution(`s${index}`));
        let state = dispatch(createState(), 'startPcFinderSearch');
        state = message(state, delta({
            type: 'done', enumeration: 'complete', success: 1, newSolutions: solutions, queueCounts: {},
        }));

        state = dispatch(state, 'togglePcFinderSolution', { id: 's1' });
        state = dispatch(state, 'togglePcFinderSolution', { id: 's0' });
        expect(state.pcFinder.run.selectedIds).toEqual(['s1', 's0']);
        state = dispatch(state, 'togglePcFinderSolution', { id: 's1' });
        state = dispatch(state, 'togglePcFinderSolution', { id: 's0' });
        expect(state.pcFinder.run.selectedIds).toEqual([]);
        expect(pcFinderActions.togglePcFinderSolution({ id: 'unknown' })(state)).toBeUndefined();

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

    test('stopping records the elapsed time and stops the clock', () => {
        const running = dispatch(createState(), 'startPcFinderSearch');
        jest.advanceTimersByTime(3000);

        const stopped = dispatch(running, 'stopPcFinderSearch');
        expect(stopped.pcFinder.run.elapsedMs).toBe(3000);
        expect(mockStopClock).toHaveBeenCalledTimes(1);
    });

    test('a new document stops the clock', () => {
        dispatch(createState(), 'startPcFinderSearch');
        resetPcFinderForNewDocument(initialPcFinderState);
        expect(mockStopClock).toHaveBeenCalledTimes(1);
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

    test('returns to the origin page', () => {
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
    });

    describe('presets', () => {
        // What another tab would see
        let stored: any[] | null;

        beforeEach(() => {
            stored = [];
            mockLoadPresets.mockImplementation(() => (stored === null ? null : JSON.parse(JSON.stringify(stored))));
            mockSavePresets.mockImplementation((presets) => {
                stored = presets;
                return true;
            });
        });

        const withInput = (state: any, input: any): any => ({
            ...state, pcFinder: { ...state.pcFinder, input: { ...state.pcFinder.input, ...input } },
        });
        const save = (state: any): any => dispatch(state, 'savePcFinderPreset');
        const idAt = (state: any, index: number): string => pcFinderPresetId(state.pcFinder.presets[index]);
        const requestOf = (state: any): any => {
            mockWorker.start.mockClear();
            const running = dispatch(state, 'startPcFinderSearch');
            dispatch(running, 'stopPcFinderSearch');
            const { runId, ...request } = mockWorker.start.mock.calls[0][0];
            return request;
        };

        test.each([
            ['a pattern', { queueText: '*p7', queueFormat: 'pattern' }],
            ['a pattern with a hold', {
                queueText: '*p3', queueFormat: 'pattern', holdPiece: Piece.T, holdTouched: true,
            }],
            ['a pattern with an empty hold', { queueText: '*p3', queueFormat: 'pattern', holdTouched: true }],
            ['a piece list', { queueText: 'OO', queueFormat: 'pattern' }],
            ['a queue with its own hold', { queueText: '#Q=[O](O)T', queueFormat: 'pattern' }],
        ])('applying %s brings back the same search', (_name, input) => {
            // SRS+, where the 180 option reaches the search; every option differs from the ones set below
            const options = {
                lines: 2, condition: 'tspin', tspinLines: 1, tspinMini: false, use180: false, useHold: true,
                findMinimal: true, solutionLimit: 100, conditionTimeLimitSec: 30,
            };
            const srsPlus = { ...withInput(createState(), input), mode: { rotationSystem: 'srsPlus' } };
            const saved = save(dispatch(srsPlus, 'setPcFinderOptions', options));
            const before = requestOf(saved);

            const changed = withInput(dispatch(saved, 'setPcFinderOptions', {
                lines: 4, condition: 'none', tspinLines: 0, tspinMini: true, use180: true, useHold: false,
                dropMode: 'hard', findMinimal: false, solutionLimit: 500,
                conditionTimeLimitSec: 180,
            }), {
                queueText: 'TIO', queueFormat: 'slots', holdPiece: Piece.L, holdTouched: false, quizText: '#Q=[](I)',
            });
            const applied = dispatch(changed, 'applyPcFinderPreset', { id: idAt(saved, 0) });

            expect(before).toMatchObject({
                use180: false, useHold: true, softdrop: true, solutionLimit: 100, timeLimitMs: 30000,
                condition: { kind: 'tspin', lines: 1, mini: false },
            });
            expect(requestOf(applied)).toEqual(before);
            expect(applied.pcFinder.input.quizText).toBe('#Q=[](I)');
            expect(matchesPcFinderPreset(saved.pcFinder.presets[0], applied.pcFinder.options, applied.pcFinder.input))
                .toBe(true);
        });

        test('applying starts no search, keeps the result and stores the options', () => {
            const saved = save(createState());
            const started = dispatch(saved, 'startPcFinderSearch');
            const done = message(started, delta({ type: 'done', enumeration: 'complete', success: 1 } as any));
            const changed = dispatch(done, 'setPcFinderOptions', { lines: 4, tspinLines: 3 });
            const warned = { ...changed, pcFinder: { ...changed.pcFinder, warning: 6000 } };
            mockWorker.start.mockClear();
            mockSaveViewSettings.mockClear();

            const applied = dispatch(warned, 'applyPcFinderPreset', { id: idAt(saved, 0) });

            expect(mockWorker.start).not.toHaveBeenCalled();
            expect(applied.pcFinder.run).toBe(done.pcFinder.run);
            expect(applied.pcFinder.warning).toBeNull();
            // An option without effect is not in the preset, so it stays
            expect(applied.pcFinder.options).toMatchObject({ lines: 2, tspinLines: 3 });
            expect(mockSaveViewSettings).toHaveBeenCalledWith(expect.objectContaining({
                pcFinderLines: 2, pcFinderTspinLines: 3,
            }));
        });

        test('a preset without a queue leaves the input alone', () => {
            const saved = save(withInput(createState(), { queueFormat: 'slots', quizText: '#Q=[](O)O' }));
            const pattern = withInput(dispatch(saved, 'setPcFinderOptions', { lines: 4 }), {
                queueFormat: 'pattern', queueText: '*p6',
            });
            const applied = dispatch(pattern, 'applyPcFinderPreset', { id: idAt(saved, 0) });
            expect(applied.pcFinder.options.lines).toBe(2);
            expect(applied.pcFinder.input).toBe(pattern.pcFinder.input);
        });

        test('reopening keeps an applied default pattern on its page only', () => {
            const pageOf = (index: number) => ({
                index, field: { obj: board() }, comment: { text: '#Q=[](O)OT' }, flags: { ...FLAGS },
            });
            const base = createState({ pages: [pageOf(0), pageOf(1)] as Page[], queueText: '*p7' });
            const saved = save(base);
            const edited = withInput(saved, { queueFormat: 'slots', quizText: '#Q=[](I)O' });
            const applied = dispatch(edited, 'applyPcFinderPreset', { id: idAt(saved, 0) });

            expect(dispatch(applied, 'openPcFinderModal').pcFinder.input)
                .toMatchObject({ queueFormat: 'pattern', queueText: '*p7' });
            const moved = { ...applied, fumen: { ...applied.fumen, currentIndex: 1 } };
            expect(dispatch(moved, 'openPcFinderModal').pcFinder.input)
                .toMatchObject({ queueFormat: 'slots', quizText: '#Q=[](O)OT' });
        });

        test('saves the same conditions once and refuses more than the limit', () => {
            let state = save(save(createState()));
            expect(state.pcFinder.presets).toHaveLength(1);
            expect(mockSavePresets).toHaveBeenCalledTimes(1);

            for (const queueText of ['*p1', '*p2', '*p3', '*p4', '*p5', '*p6', '*p7', '*!', 'T', 'I', 'O', 'L', 'J']) {
                state = save(withInput(state, { queueText }));
            }
            expect(state.pcFinder.presets).toHaveLength(PC_FINDER_PRESET_LIMIT);
            expect(stored).toHaveLength(PC_FINDER_PRESET_LIMIT);
            expect(mockShowToast).toHaveBeenCalledTimes(2);
        });

        test('saves nothing for conditions that cannot run', () => {
            const state = createState({ queueText: '*p9' });
            expect(save(state)).toBe(state);
            expect(mockSavePresets).not.toHaveBeenCalled();
        });

        test('takes over what another tab saved or deleted', () => {
            const first = save(createState());
            const other = save(withInput(createState(), { queueText: '*p7' }));
            expect(other.pcFinder.presets).toHaveLength(2);
            // This tab still shows one: saving the same as the other tab did brings both
            const synced = save(withInput(first, { queueText: '*p7' }));
            expect(synced.pcFinder.presets).toEqual(other.pcFinder.presets);
            expect(mockSavePresets).toHaveBeenCalledTimes(2);

            const id = idAt(first, 0);
            dispatch(other, 'deletePcFinderPreset', { id });
            const deleted = dispatch(synced, 'deletePcFinderPreset', { id });
            expect(deleted.pcFinder.presets).toEqual([other.pcFinder.presets[1]]);
            expect(mockSavePresets).toHaveBeenCalledTimes(3);
        });

        test('changes nothing when the storage fails, and says so', () => {
            const saved = save(createState());
            const next = withInput(saved, { queueText: '*p7' });

            mockSavePresets.mockReturnValue(false);
            expect(save(next)).toBe(next);
            expect(dispatch(next, 'deletePcFinderPreset', { id: idAt(saved, 0) })).toBe(next);

            // An unreadable list must not be replaced by a new one
            mockSavePresets.mockClear();
            stored = null;
            expect(save(next)).toBe(next);
            expect(mockSavePresets).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledTimes(3);
        });

        test('opening reads the list and leaves the delete mode, which also ends with the last preset', () => {
            const saved = save(createState());
            const editing = dispatch(saved, 'setPcFinderUi', { presetsEditing: true });
            const stale = { ...editing, pcFinder: { ...editing.pcFinder, presets: [] } };
            const opened = dispatch(stale, 'openPcFinderModal');
            expect(opened.pcFinder.presets).toEqual(saved.pcFinder.presets);
            expect(opened.pcFinder.ui.presetsEditing).toBe(false);

            const deleted = dispatch(editing, 'deletePcFinderPreset', { id: idAt(saved, 0) });
            expect(deleted.pcFinder.presets).toEqual([]);
            expect(deleted.pcFinder.ui.presetsEditing).toBe(false);
        });

        test('nothing changes while a search runs', () => {
            const running = dispatch(save(createState()), 'startPcFinderSearch');
            const id = idAt(running, 0);
            mockSavePresets.mockClear();
            expect(save(running)).toBe(running);
            expect(dispatch(running, 'applyPcFinderPreset', { id })).toBe(running);
            expect(dispatch(running, 'deletePcFinderPreset', { id })).toBe(running);
            expect(mockSavePresets).not.toHaveBeenCalled();
        });

        test('a new document loads its own comment queue over an applied default pattern', () => {
            const pages = [{
                index: 0, field: { obj: board() }, comment: { text: '#Q=[](O)OT' }, flags: { ...FLAGS },
            }] as Page[];
            const saved = save(createState({ pages, queueText: '*p7' }));
            // The old document had the same queue, loaded into Slots before the preset was applied
            const opened = dispatch(saved, 'openPcFinderModal');
            expect(opened.pcFinder.ui.quizInputOriginPageIndex).toBe(0);
            const applied = dispatch(opened, 'applyPcFinderPreset', { id: idAt(saved, 0) });
            const replaced = {
                ...applied, fumen: { pages, currentIndex: 0 }, pcFinder: resetPcFinderForNewDocument(applied.pcFinder),
            };
            expect(dispatch(replaced, 'openPcFinderModal').pcFinder.input)
                .toMatchObject({ queueFormat: 'slots', quizText: '#Q=[](O)OT' });
        });

        test('a new document keeps the presets', () => {
            const saved = dispatch(save(createState()), 'startPcFinderSearch');
            expect(resetPcFinderForNewDocument(saved.pcFinder).presets).toBe(saved.pcFinder.presets);
        });
    });
});
