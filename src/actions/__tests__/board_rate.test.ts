import { defaultBoardRateConditionChoices } from '../../lib/board_rate/conditions';
import { defaultBoardCoverRateSource } from '../../lib/board_rate/cover_source';
import { initialBoardRateState } from '../../lib/board_rate/types';
import { initialCoverFinderState } from '../../lib/cover_finder/state';
import { Piece } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { initialPcFinderState } from '../../lib/pc_finder/state';
import { resolvePcFinderBoard } from '../../lib/pc_finder/start';
import { resolveBoardRateKeys } from '../../lib/board_rate/key';

let mockState: any;
const mockMain = {
    applyBoardRate: jest.fn((data: any) => {
        mockState = { ...mockState, ...boardRateActions.applyBoardRate(data)(mockState) };
    }),
};
jest.mock('../../actions', () => ({ actions: {}, main: mockMain }));
const mockResources: any = { comment: undefined };
jest.mock('../../states', () => ({ resources: mockResources }));

const mockPcWorker = { start: jest.fn((..._args: any[]): string | null => null), terminate: jest.fn() };
const mockCoverWorker = { start: jest.fn((..._args: any[]): string | null => null), terminate: jest.fn() };
jest.mock('../../lib/pc_finder/PcFinderWorkerWrapper', () => ({
    PcFinderWorkerWrapper: jest.fn(() => mockPcWorker),
}));
jest.mock('../../lib/cover_finder/CoverFinderWorkerWrapper', () => ({
    CoverFinderWorkerWrapper: jest.fn(() => mockCoverWorker),
}));

// tslint:disable-next-line:no-var-requires
const { boardRateActions, isBoardCommentPending } = require('../board_rate');

// Six gray columns and an O: one more piece for PC, one setup for COVER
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

const createState = (): any => ({
    fumen: {
        pages: [{
            index: 0, field: { obj: newField() }, comment: { text: '' },
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
        }],
        currentIndex: 0,
    },
    mode: {
        rotationSystem: 'srs', boardPcRateVisible: true, boardCoverRateVisible: true,
        boardCoverRateSource: defaultBoardCoverRateSource, boardRateConditions: defaultBoardRateConditionChoices,
    },
    modal: { userSettings: false, pcFinder: false },
    coldClear: { isRunning: false, inputGuide: { status: 'idle' } },
    replay: { analysis: { status: 'idle' } },
    pcFinder: { ...initialPcFinderState, options: { ...initialPcFinderState.options, lines: 2 } },
    coverFinder: initialCoverFinderState,
    boardRate: initialBoardRateState,
});

// What the badge does on every render
const render = (changes: any = {}): any => {
    mockState = { ...mockState, ...changes };
    const board = resolvePcFinderBoard(mockState.fumen.pages, 0);
    const keys = resolveBoardRateKeys(mockState, board, isBoardCommentPending(mockState));
    expect(boardRateActions.syncBoardRate({ keys })(mockState)).toBeUndefined();
    return keys;
};

describe('board rate actions', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        mockResources.comment = undefined;
        mockState = createState();
    });

    afterEach(() => {
        expect(boardRateActions.stopBoardRate()(mockState)).toBeUndefined();
        expect(jest.getTimerCount()).toBe(0);
        jest.useRealTimers();
    });

    test('rates the board with one worker after the other and keeps both results', () => {
        const keys = render();
        jest.advanceTimersByTime(300);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(1);
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
        const [pcRequest, onPc] = mockPcWorker.start.mock.calls[0];
        expect(pcRequest).toMatchObject({ rateOnly: true, rows: [0b1111110011, 0b1111110011] });
        onPc({ type: 'rate', runId: pcRequest.runId, success: 1, total: 7 });
        const [coverRequest, onCover] = mockCoverWorker.start.mock.calls[0];
        expect(coverRequest.setups).toHaveLength(1);
        onCover({ type: 'done', runId: coverRequest.runId, unionSuccess: 2, total: 7 });
        expect(mockState.boardRate).toEqual({
            'pc:none': { key: keys['pc:none'], result: { status: 'done', success: 1, total: 7 } },
            'cover:none': { key: keys['cover:none'], result: { status: 'done', success: 2, total: 7 } },
        });
        render();
        expect(jest.getTimerCount()).toBe(0);
    });

    test.each<[string, (state: any) => any]>([
        ['a PC search', state => ({
            pcFinder: { ...state.pcFinder, run: { ...state.pcFinder.run, status: 'running' } },
        })],
        ['a Cover search', state => ({
            coverFinder: { ...state.coverFinder, run: { ...state.coverFinder.run, status: 'running' } },
        })],
        ['the AI', () => ({ coldClear: { isRunning: true, inputGuide: { status: 'idle' } } })],
        ['the AI guide', () => ({ coldClear: { isRunning: false, inputGuide: { status: 'thinking' } } })],
        ['a replay analysis', () => ({ replay: { analysis: { status: 'running' } } })],
        ['any modal', () => ({ modal: { userSettings: true, pcFinder: false } })],
    ])('pauses for %s and starts over afterwards', (_, busy) => {
        const idle = mockState;
        render();
        jest.advanceTimersByTime(300);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(1);
        mockPcWorker.terminate.mockClear();
        render(busy(idle));
        expect(mockPcWorker.terminate).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(1000);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(1);
        mockState = idle;
        render();
        jest.advanceTimersByTime(300);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(2);
    });

    test('rates the fewest lines first when the setting is for more', () => {
        const options = { ...initialPcFinderState.options, lines: 4 };
        const keys = render({ pcFinder: { ...initialPcFinderState, options } });
        jest.advanceTimersByTime(300);
        for (const [line, rows] of [['pcMin:none', 2], ['pc:none', 4]] as const) {
            const [request, onMessage] = mockPcWorker.start.mock.calls[mockPcWorker.start.mock.calls.length - 1];
            expect(request.rows).toHaveLength(rows);
            onMessage({ type: 'rate', runId: request.runId, success: rows, total: 9 });
            expect(mockState.boardRate[line])
                .toEqual({ key: keys[line], result: { status: 'done', success: rows, total: 9 } });
        }
        expect(mockPcWorker.start).toHaveBeenCalledTimes(2);
        expect(mockCoverWorker.start).toHaveBeenCalledTimes(1);
    });

    test('rates the picked conditions with a request each', () => {
        render({ mode: { ...mockState.mode, boardRateConditions: { pc: ['none', 'b2b'], cover: [] } } });
        jest.advanceTimersByTime(300);
        for (const kind of ['none', 'b2b']) {
            const [request, onMessage] = mockPcWorker.start.mock.calls[mockPcWorker.start.mock.calls.length - 1];
            expect(request.condition).toEqual({ kind });
            onMessage({ type: 'rate', runId: request.runId, success: 1, total: 7 });
        }
        expect(Object.keys(mockState.boardRate)).toEqual(['pc:none', 'pc:b2b']);
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
    });

    test('rates COVER again when its source changes', () => {
        const mode = { ...mockState.mode, boardPcRateVisible: false };
        const keys = render({ mode });
        jest.advanceTimersByTime(300);
        const [colored, onColored] = mockCoverWorker.start.mock.calls[0];
        expect(colored.shapes).toBeUndefined();
        onColored({ type: 'done', runId: colored.runId, unionSuccess: 2, total: 7 });
        expect(mockState.boardRate['cover:none'].key).toBe(keys['cover:none']);
        const congruentKeys = render({ mode: { ...mode, boardCoverRateSource: 'congruent' } });
        jest.advanceTimersByTime(300);
        const [congruent, onCongruent] = mockCoverWorker.start.mock.calls[1];
        expect(congruent).toMatchObject({
            setups: [], unionOnly: true, shapes: [{ cells: [0, 1, 10, 11], groups: 1 }],
        });
        onCongruent({ type: 'done', runId: congruent.runId, unionSuccess: 3, total: 7 });
        expect(mockState.boardRate['cover:none']).toEqual({
            key: congruentKeys['cover:none'], result: { status: 'done', success: 3, total: 7 },
        });
    });

    test('waits while a comment is being typed on this page', () => {
        mockResources.comment = { pageIndex: 0, text: '#Q=' };
        expect(render()).toEqual({ 'pc:none': null, 'cover:none': null });
        jest.advanceTimersByTime(1000);
        expect(mockPcWorker.start).not.toHaveBeenCalled();
        mockResources.comment = { pageIndex: 1, text: '#Q=' };
        render();
        jest.advanceTimersByTime(300);
        expect(mockPcWorker.start).toHaveBeenCalledTimes(1);
    });

    test('calculates nothing for a board edited in place after the render', () => {
        render();
        mockState.fumen.pages[0].field.obj.setToPlayField(25, Piece.Gray);
        jest.advanceTimersByTime(300);
        expect(mockPcWorker.start).not.toHaveBeenCalled();
        expect(mockCoverWorker.start).not.toHaveBeenCalled();
        render();
        jest.advanceTimersByTime(300);
        // An odd number of cells allows no perfect clear, so only COVER is left
        expect(mockPcWorker.start).not.toHaveBeenCalled();
        expect(mockCoverWorker.start).toHaveBeenCalledTimes(1);
    });
});
