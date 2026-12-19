import {
    isColdClearSearchBlockedByHoldQueue,
    canStartColdClearSequenceSearch,
    canSwapCurrentPieceWithHoldQueue,
    isHoldOnlyQueue,
    coldClearActions,
    createRandomSevenBagQueue,
    createRandomSevenBags,
    fillInfiniteQueueToMinimum,
    initColdClearActions,
    resolveCurrentColdClearMenuQueueState,
    replayInputGuideMove,
    showCommentQueueOnOpen,
    resetForTesting,
    stopInputAiGuideSession,
} from '../../../actions/cold_clear';
import { CC_HOLD_NONE, PIECE_TO_CC } from '../types';
import { Piece, Rotation, Screens } from '../../enums';
import { Field } from '../../fumen/field';
import { Pages, PageFieldOperation } from '../../pages';
import { ColdClearWrapper } from '../ColdClearWrapper';

// Mock ColdClearWrapper to avoid actual Worker creation
jest.mock('../ColdClearWrapper', () => ({
    ColdClearWrapper: jest.fn().mockImplementation(() => ({
        start: jest.fn(),
        requestMove: jest.fn(),
        requestTopMoves: jest.fn(),
        requestSequence: jest.fn(),
        terminate: jest.fn(),
    })),
}));

// Provide Materialize toast mock
(global as any).M = { toast: jest.fn() };

// Provide window.open mock
const mockWindow = { location: { href: '' }, close: jest.fn() };
(global as any).window = {
    ...global.window,
    open: jest.fn().mockReturnValue(mockWindow),
    location: { origin: 'http://localhost', pathname: '/' },
};

// Provide navigator.clipboard mock
(global as any).navigator = {
    ...global.navigator,
    clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
};

// Mock i18n
jest.mock('../../../locales/keys', () => ({
    i18n: {
        PieceQueue: {
            AppliedToast: (q: string) => `Applied: ${q}`,
            NonQueueCommentProtected: () => 'Protected',
            InvalidQueueInput: () => 'Invalid',
            ClipboardReadFailed: () => 'Clipboard failed',
        },
        PcFinder: { Import: { OriginChanged: () => 'Origin changed' } },
        ColdClear: {
            ButtonLabel: () => 'CC',
            StopLabel: () => 'STOP',
            Progress: (c: number, t: number) => `${c}/${t}`,
            NoMoveFound: () => 'No move found',
            InputGuideToastOn: () => 'Guide on',
            InputGuideToastOff: () => 'Guide off',
            WorkerError: () => 'Worker error',
            WorkerErrorPartial: (count: number) => `Showing ${count} moves`,
            InitTimeout: () => 'Init timeout',
            PopupBlocked: () => 'Popup blocked',
            UsageHint: () => 'Usage hint',
            TreeModeRequired: () => 'Enable tree mode',
            TopBranchesAdded: (count: number) => `${count} branches added`,
            OneBagAdded: () => 'One bag added',
            InfiniteBagNonQueueWarning: () => 'Infinite bag replaced non-queue comment',
            HoldSwapLabel: () => 'Swap',
            HoldSwapMissingQueue: () => 'Next queue required',
            HoldSwapCurrentPieceRequired: () => 'Current piece required',
            EvaluatePlacedSpawnScoreLabel: () => 'Placed Score',
            InvalidPageFlags: () => 'Invalid page flags',
            FieldContainsCompleteLine: () => 'Field contains a complete line',
            InvalidQueueComment: () => 'Invalid queue comment',
            PlacedPieceRequired: () => 'Placed piece required',
            CurrentPieceRequired: () => 'Current piece required for score',
            CurrentPieceMismatch: () => 'Current piece mismatch',
            InvalidQuizChain: () => 'Invalid quiz chain',
            FloatingPieceUnsupported: () => 'Floating piece unsupported',
            CannotEvaluatePlacedSpawn: () => 'Cannot evaluate current placement',
            PlacedSpawnRetrying: () => 'Deepening search',
            InsufficientQueueForHold: () => 'Insufficient queue for hold',
            EngineColdClear: () => 'Cold Clear',
            EngineSoldSlear: () => 'Sold Slear',
            EngineCurrent: (name: string) => `Engine: ${name}`,
            EngineSwitchBusy: () => 'Engine busy',
        },
    },
}));

// Extract coldClear from NextState result safely
function getColdClear(result: any) {
    return result && result.coldClear;
}

function runInfiniteQueueToggle(state: any) {
    let currentState = state;
    const setCommentText = jest.fn(({ pageIndex, text }) => {
        const pages = currentState.fumen.pages.slice();
        const page = pages[pageIndex];
        pages[pageIndex] = { ...page, comment: { ...page.comment, text } };
        currentState = { ...currentState, fumen: { ...currentState.fumen, pages } };
    });
    const spawnPiece = jest.fn(({ piece }) => {
        const pages = currentState.fumen.pages.slice();
        pages[currentState.fumen.currentIndex] = {
            ...pages[currentState.fumen.currentIndex],
            piece: { type: piece, rotation: Rotation.Spawn, coordinate: { x: 4, y: 0 } },
        };
        currentState = { ...currentState, fumen: { ...currentState.fumen, pages } };
    });
    const changePieceAction = jest.fn(({ pieceAction }) => {
        currentState = { ...currentState, editorUi: { ...currentState.editorUi, pieceAction } };
    });
    const applyInfinitePieceQueueMode = jest.fn(({ enabled }) => {
        const partial = coldClearActions.applyInfinitePieceQueueMode({ enabled })(currentState) as any;
        currentState = { ...currentState, ...partial };
    });
    initColdClearActions({ setCommentText, spawnPiece, changePieceAction, applyInfinitePieceQueueMode } as any);
    const result = coldClearActions.toggleInfinitePieceQueue()(currentState);
    return { currentState, result, setCommentText, spawnPiece, changePieceAction, applyInfinitePieceQueueMode };
}

// Helper: create a minimal mock State for cold clear actions
function makeColdClearState(overrides: {
    isRunning?: boolean;
    abortRequested?: boolean;
    runId?: number;
    runType?: 'single' | 'top3' | 'placed';
    targetNodeId?: string | null;
    progress?: { current: number; total: number } | null;
    topBranchCount?: number;
    holdAllowed?: boolean;
    speculate?: boolean;
    nextLimit?: number | null;
    queuePreview?: { pageIndex: number; text: string; historyKey?: string } | null;
    commentText?: string;
    flags?: { lock: boolean; mirror: boolean; rise: boolean; quiz: boolean; colorize: boolean };
    treeEnabled?: boolean;
    activeNodeId?: string | null;
} = {}) {
    const flags = overrides.flags || { lock: true, mirror: false, rise: false, quiz: false, colorize: true };
    const initialField = new Field({});
    const treeEnabled = overrides.treeEnabled || false;
    const treeNodes = treeEnabled ? [
        { id: 'root', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
        { id: 'n0', parentId: 'root', pageIndex: 0, childrenIds: [] },
    ] : [];
    return {
        coldClear: {
            isRunning: overrides.isRunning || false,
            abortRequested: overrides.abortRequested || false,
            runId: overrides.runId || 0,
            runType: overrides.runType || 'single',
            targetNodeId: overrides.targetNodeId !== undefined ? overrides.targetNodeId : null,
            progress: overrides.progress || null,
            topBranchCount: overrides.topBranchCount !== undefined ? overrides.topBranchCount : 5,
            holdAllowed: overrides.holdAllowed !== undefined ? overrides.holdAllowed : true,
            speculate: overrides.speculate !== undefined ? overrides.speculate : true,
            nextLimit: overrides.nextLimit !== undefined ? overrides.nextLimit : null,
            weightsPreset: 0,
            thinkMs: 1000,
            queuePreview: overrides.queuePreview !== undefined ? overrides.queuePreview : null,
            inputGuide: {
                enabled: false,
                status: 'idle',
                runId: 0,
                positionKey: null,
                move: null,
                usedHold: false,
            },
        },
        fumen: {
            currentIndex: 0,
            pages: [{
                flags,
                field: { obj: initialField.copy() },
                piece: undefined,
                comment: { text: overrides.commentText !== undefined ? overrides.commentText : 'IOTLJSZ' },
                index: 0,
            }],
            maxPage: 1,
            guideLineColor: true,
        },
        comment: { text: overrides.commentText !== undefined ? overrides.commentText : 'IOTLJSZ', changeKey: 0 },
        // 探索の開始条件はリプレイ AI 解析の実行状態も見る
        replay: {
            analysis: { status: 'idle' },
        },
        cache: {
            currentInitField: new Field({}),
        },
        modal: {
            fumen: false,
            menu: false,
            append: false,
            clipboard: false,
            userSettings: false,
            listViewReplace: false,
            listViewMenu: false,
            coldClearMenu: false,
        },
        tree: {
            enabled: treeEnabled,
            nodes: treeNodes,
            rootId: treeEnabled ? 'root' : null,
            activeNodeId: treeEnabled ? (overrides.activeNodeId || 'n0') : null,
        },
        mode: {
            rotationSystem: 'srs',
            screen: Screens.Editor,
        },
        editorUi: {
            infinitePieceQueue: false,
            paletteSelection: 'comp',
            primaryTool: 'piece',
            pieceLayout: 'play',
        },
    } as any;
}

const attachReplayIncoming = (state: any, amount: number) => {
    state.fumen.pages[0].internal = {
        inputReplayContext: {
            stats: { b2bChain: 0, renChain: 0, pieces: 0, lines: 0, perfectClears: 0 },
            garbage: {
                snapshot: {
                    seed: 1234, lastTankTime: 0, lastColumn: null, sent: 0,
                    hasChangedColumn: false, lastReceivedCount: 0,
                    queue: [{ amount, frame: 0, size: 1, cid: 1, gameid: 1, confirmed: true }],
                },
                frame: 0,
                pieces: 0,
                options: {
                    cap: { value: 8, marginTime: 0, increase: 0, absolute: 40, max: 40 },
                    messiness: { change: 0, within: 0, nosame: false, timeout: 0, center: false },
                    garbage: { speed: 20, holeSize: 1 },
                    multiplier: { value: 1, increase: 0, marginTime: 0 },
                    bombs: false, seed: 1234, boardWidth: 10, rounding: 'down',
                    openerPhase: 0, specialBonus: false,
                },
                rules: {
                    garbageCap: 8, garbageCapIncrease: 0, garbageCapMargin: 0,
                },
            },
        },
    };
    return state;
};

describe('coldClearActions run isolation', () => {
    test('selects a mode without starting a run and locks it while running', () => {
        const state = makeColdClearState();
        const select = coldClearActions.selectColdClearMode({ mode: 'top3' });
        expect(select(state)).toEqual({ coldClear: { ...state.coldClear, runType: 'top3' } });
        expect(select(makeColdClearState({ isRunning: true }))).toBeUndefined();
    });

    test('creates independent seven-bags containing each mino exactly once', () => {
        const pieces = createRandomSevenBags(2);
        const expected = [Piece.I, Piece.J, Piece.L, Piece.O, Piece.S, Piece.T, Piece.Z].sort();

        expect(pieces).toHaveLength(14);
        expect(pieces.slice(0, 7).sort()).toEqual(expected);
        expect(pieces.slice(7, 14).sort()).toEqual(expected);
    });

    test('creates a reset queue with one current piece and six next pieces', () => {
        const result = createRandomSevenBagQueue();

        expect(result.queue).toHaveLength(6);
        expect([result.current, ...result.queue].sort()).toEqual(
            [Piece.I, Piece.J, Piece.L, Piece.O, Piece.S, Piece.T, Piece.Z].sort(),
        );
        expect(result.comment).toMatch(/^#Q=\[\]\([IOTLJSZ]\)[IOTLJSZ]{6}$/);
    });

    test('refills an infinite queue by a whole bag only when fewer than seven pieces are known', () => {
        const fullQueue = [Piece.I, Piece.J, Piece.L, Piece.O, Piece.S, Piece.T, Piece.Z];
        expect(fillInfiniteQueueToMinimum(fullQueue, 7)).toEqual(fullQueue);

        const refilled = fillInfiniteQueueToMinimum(fullQueue.slice(0, 6), 6);
        expect(refilled).toHaveLength(13);
        expect(refilled.slice(6).sort()).toEqual(fullQueue.slice().sort());
    });

    beforeEach(() => {
        jest.useFakeTimers();
        resetForTesting();
        jest.clearAllMocks();
        mockWindow.location.href = '';
        mockWindow.close.mockClear();
    });

    afterEach(() => {
        resetForTesting();
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
    });

    test('INPUT AI guide searches the uncommitted current piece without locking it', () => {
        const state = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        state.coldClear.inputGuide.enabled = true;

        const result = coldClearActions.syncInputAiGuide()(state) as any;
        expect(result.coldClear.inputGuide.status).toBe('thinking');

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapper = wrapperCtor.mock.results[0].value;
        const initMsg = wrapper.start.mock.calls[0][0];
        expect(Array.from(initMsg.field as Uint8Array).reduce((sum, cell) => sum + cell, 0)).toBe(0);
        expect(initMsg.queue[0]).toBe(2);

        const running = { ...state, coldClear: result.coldClear };
        coldClearActions.onInputAiGuideInitDone({ runId: result.coldClear.inputGuide.runId })(running);
        expect(wrapper.requestMove).toHaveBeenCalledTimes(1);
    });

    test('INPUT AI guide toggle announces the new state', () => {
        const state = makeColdClearState();
        const enabled = coldClearActions.toggleInputAiGuide()(state) as any;
        expect(enabled.coldClear.inputGuide.enabled).toBe(true);
        expect((global as any).M.toast).toHaveBeenLastCalledWith(expect.objectContaining({ html: 'Guide on' }));

        coldClearActions.toggleInputAiGuide()({ ...state, coldClear: enabled.coldClear });
        expect((global as any).M.toast).toHaveBeenLastCalledWith(expect.objectContaining({ html: 'Guide off' }));
    });

    test('INPUT AI guide reports why it is unavailable', () => {
        const cases: [ReturnType<typeof makeColdClearState>, string][] = [
            [makeColdClearState({ commentText: 'no queue here' }), 'noQueue'],
            [makeColdClearState({ commentText: '#Q=[](T)SILZJO', nextLimit: 0 }), 'shortQueue'],
            [makeColdClearState({
                commentText: '#Q=[](T)SILZJO',
                flags: { lock: false, mirror: false, rise: false, quiz: false, colorize: true },
            }), 'unsupportedPage'],
            [makeColdClearState({
                commentText: '#Q=[](T)SILZJO',
                queuePreview: { pageIndex: 0, text: '#Q=[](I)SLZJO' },
            }), 'preview'],
        ];
        cases.forEach(([state, reason]) => {
            state.coldClear.inputGuide.enabled = true;
            const result = coldClearActions.syncInputAiGuide()(state) as any;
            expect({ status: result.coldClear.inputGuide.status, reason: result.coldClear.inputGuide.reason })
                .toEqual({ reason, status: 'unavailable' });
        });
        expect(ColdClearWrapper).not.toHaveBeenCalled();
    });

    test('INPUT AI guide reports a mismatched current piece and a pending line clear', () => {
        const mismatch = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        mismatch.fumen.pages[0].piece = { type: Piece.I, rotation: Rotation.Spawn, coordinate: { x: 4, y: 0 } };
        mismatch.coldClear.inputGuide.enabled = true;
        expect((coldClearActions.syncInputAiGuide()(mismatch) as any).coldClear.inputGuide.reason)
            .toBe('pieceMismatch');

        const lineClear = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        for (let x = 0; x < 10; x += 1) {
            lineClear.fumen.pages[0].field.obj.setToPlayField(x, Piece.Gray);
        }
        lineClear.coldClear.inputGuide.enabled = true;
        expect((coldClearActions.syncInputAiGuide()(lineClear) as any).coldClear.inputGuide.reason)
            .toBe('lineClear');
    });

    test('INPUT AI guide clears the reason once a search starts and marks engine failures', () => {
        const state = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        state.coldClear.inputGuide = {
            ...state.coldClear.inputGuide, enabled: true, status: 'unavailable', reason: 'noQueue',
        };
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        expect(started.coldClear.inputGuide.status).toBe('thinking');
        expect(started.coldClear.inputGuide.reason).toBeUndefined();

        const running = { ...state, coldClear: started.coldClear };
        const failed = coldClearActions.onInputAiGuideUnavailable({
            runId: started.coldClear.inputGuide.runId,
        })(running) as any;
        expect(failed.coldClear.inputGuide.status).toBe('unavailable');
        expect(failed.coldClear.inputGuide.reason).toBe('engineError');
    });

    test('INPUT AI guide stores only the latest legal move as a ready ghost', () => {
        const state = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        state.coldClear.inputGuide.enabled = true;
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        const running = { ...state, coldClear: started.coldClear };
        const runId = started.coldClear.inputGuide.runId;

        const stale = coldClearActions.onInputAiGuideMoveResult({
            runId: runId + 1,
            result: { type: 'moveResult', hold: false, piece: 2, rotation: 0, x: 4, y: 0 },
        })(running);
        expect(stale).toBeUndefined();

        const result = coldClearActions.onInputAiGuideMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 2, rotation: 0, x: 4, y: 0 },
        })(running) as any;
        expect(result.coldClear.inputGuide.status).toBe('ready');
        expect(result.coldClear.inputGuide.move).toEqual({
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        });
    });

    test('INPUT AI guide does not restart for current-piece movement only', () => {
        const state = makeColdClearState({ commentText: '#Q=[](T)SILZJO' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        };
        state.coldClear.inputGuide.enabled = true;
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        const running = { ...state, coldClear: started.coldClear };

        running.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Right,
            coordinate: { x: 2, y: 10 },
        };
        expect(coldClearActions.syncInputAiGuide()(running)).toBeUndefined();
        expect(ColdClearWrapper).toHaveBeenCalledTimes(1);
    });

    test('INPUT AI guide keeps the ready placement across hold swaps', () => {
        const setCommentText = jest.fn(({ pageIndex, text }) => (state: any) => {
            state.fumen.pages[pageIndex].comment.text = text;
            return { fumen: state.fumen };
        });
        const spawnPiece = jest.fn(({ piece }) => (state: any) => {
            state.fumen.pages[state.fumen.currentIndex].piece = {
                type: piece,
                rotation: Rotation.Spawn,
                coordinate: { x: 4, y: 0 },
            };
            return { fumen: state.fumen };
        });
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: '#Q=[S](T)LZJI' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        state.coldClear.inputGuide = {
            enabled: true,
            status: 'ready',
            runId: 1,
            positionKey: 'before-hold',
            move: {
                type: Piece.S,
                rotation: Rotation.Spawn,
                coordinate: { x: 4, y: 0 },
            },
            usedHold: true,
        };

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state) as any;

        expect(result.coldClear.inputGuide.status).toBe('ready');
        expect(result.coldClear.inputGuide.move).toEqual(state.coldClear.inputGuide.move);
        expect(result.coldClear.inputGuide.usedHold).toBe(false);
        expect(result.coldClear.inputGuide.positionKey).not.toBe('before-hold');

        const heldState = { ...state, ...result };
        expect(coldClearActions.syncInputAiGuide()(heldState)).toBeUndefined();
        expect(ColdClearWrapper).not.toHaveBeenCalled();
    });

    const makeReplayGuideState = (overrides: { locks?: any[]; visual?: any } = {}) => {
        const emptyField = Array.from({ length: 230 }).map(() => Piece.Empty);
        const player = {
            visual: overrides.visual,
            id: 'self-id',
            username: 'self',
            resolvedOptions: {},
            optionWarnings: [],
            initial: {
                frame: 0,
                field: emptyField,
                hold: null,
                current: Piece.T,
                next: [Piece.S, Piece.I, Piece.L, Piece.Z, Piece.J, Piece.O],
            },
            locks: overrides.locks ?? [],
            terminal: {
                frame: 600,
                field: emptyField,
                hold: null,
                current: null,
                next: [],
                sourceHeight: 0,
                clippedRowCount: 0,
                reason: 'winner',
            },
            garbageEvents: [],
        };
        const state = makeColdClearState();
        state.mode.screen = Screens.Replay;
        state.replay = {
            phase: 'playing',
            analysis: { status: 'idle' },
            ir: { rounds: [{ players: [player] }] },
            selection: { roundIndex: 0, selfPlayerId: 'self-id' },
            cursor: { frame: 0, selfIndex: 0, opponentIndex: 0, turnStop: false },
        };
        state.coldClear.inputGuide.enabled = true;
        return state;
    };

    // frame 10 で T を HOLD し、frame 20 で S を操作している
    const makeReplayGuideStateAfterHold = () => {
        const emptyField = Array.from({ length: 230 }).map(() => Piece.Empty);
        const state = makeReplayGuideState({
            visual: {
                active: [],
                boards: [{ frame: 0, field: emptyField, sourceHeight: 0, clippedRowCount: 0 }],
                queues: [
                    {
                        frame: 0, hold: null, current: Piece.T,
                        next: [Piece.S, Piece.I, Piece.L, Piece.Z, Piece.J, Piece.O],
                    },
                    {
                        frame: 10, hold: Piece.T, current: Piece.S,
                        next: [Piece.I, Piece.L, Piece.Z, Piece.J, Piece.O],
                    },
                ],
                garbage: [],
            },
        });
        state.replay.cursor.frame = 20;
        return state;
    };

    test('Replay AI guide searches the self board shown on the left', () => {
        const state = makeReplayGuideState();
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        expect(started.coldClear.inputGuide.status).toBe('thinking');

        const wrapper = (ColdClearWrapper as any as jest.Mock).mock.results[0].value;
        const initMsg = wrapper.start.mock.calls[0][0];
        expect(Array.from(initMsg.field as Uint8Array).reduce((sum, cell) => sum + cell, 0)).toBe(0);
        expect(initMsg.queue[0]).toBe(PIECE_TO_CC[Piece.T]);
        expect(initMsg.hold).toBe(CC_HOLD_NONE);
        // 再生中も 1 手の間に答えが出るよう、エディタの 1000ms ではなくリプレイ解析の予算で考える
        expect(initMsg.thinkMs).toBe(100);

        const running = { ...state, coldClear: started.coldClear };
        // 同じ局面のまま描画が進んでも探索をやり直さない
        expect(coldClearActions.syncInputAiGuide()(running)).toBeUndefined();
        expect(ColdClearWrapper).toHaveBeenCalledTimes(1);

        const ready = coldClearActions.onInputAiGuideMoveResult({
            runId: started.coldClear.inputGuide.runId,
            result: { type: 'moveResult', hold: false, piece: 2, rotation: 0, x: 4, y: 0 },
        })(running) as any;
        const readyState = { ...running, coldClear: ready.coldClear };
        expect(replayInputGuideMove(readyState)).toEqual({
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        });

        // 局面が変わった直後（再探索前）の描画には古い手を重ねない
        const moved = {
            ...readyState,
            replay: { ...readyState.replay, cursor: { ...readyState.replay.cursor, frame: 600, selfIndex: 1 } },
        };
        expect(replayInputGuideMove(moved)).toBeNull();
    });

    // 手番 1（T を左下に置いた後、CURRENT は S）。終端ではない探索可能な局面
    const lockedT = () => {
        const fieldAfter = Array.from({ length: 230 }).map(() => Piece.Empty);
        [[3, 0], [4, 0], [5, 0], [4, 1]].forEach(([x, y]) => { fieldAfter[x + y * 10] = Piece.T; });
        return {
            fieldAfter,
            frame: 100,
            piece: Piece.T,
            rotation: 0,
            x: 4,
            y: 0,
            cells: [[3, 0], [4, 0], [5, 0], [4, 1]],
            fieldBefore: fieldAfter,
            hold: null,
            current: Piece.S,
            next: [Piece.I, Piece.L, Piece.Z, Piece.J, Piece.O, Piece.T],
            clear: { lines: 0, spin: 'none', b2b: -1, ren: -1, perfectClear: false },
            clippedRowCount: 0,
            sourceHeight: 2,
            attack: 0,
            garbageCleared: 0,
            pieceIndex: 0,
        };
    };

    test('Replay AI guide drops the previous ghost and late answers when the position changes', () => {
        const state = makeReplayGuideState({ locks: [lockedT()] });
        const first = coldClearActions.syncInputAiGuide()(state) as any;
        const firstRunId = first.coldClear.inputGuide.runId;
        const ready = coldClearActions.onInputAiGuideMoveResult({
            runId: firstRunId,
            result: { type: 'moveResult', hold: false, piece: 2, rotation: 0, x: 4, y: 0 },
        })(({ ...state, coldClear: first.coldClear })) as any;
        const readyState = { ...state, coldClear: ready.coldClear };
        expect(replayInputGuideMove(readyState)).not.toBeNull();

        // 手番 1 へ送った直後、まだ同期していない描画では手番 0 の手を出さない
        const moved = {
            ...readyState,
            replay: { ...readyState.replay, cursor: { ...readyState.replay.cursor, frame: 100, selfIndex: 1 } },
        };
        expect(replayInputGuideMove(moved)).toBeNull();

        const second = coldClearActions.syncInputAiGuide()(moved) as any;
        expect(second.coldClear.inputGuide.status).toBe('thinking');
        const secondState = { ...moved, coldClear: second.coldClear };
        const wrapper = (ColdClearWrapper as any as jest.Mock).mock.results[1].value;
        expect(wrapper.start.mock.calls[0][0].queue[0]).toBe(PIECE_TO_CC[Piece.S]);
        // 手番 0 の探索から遅れて届いた答えは採らない
        expect(coldClearActions.onInputAiGuideMoveResult({
            runId: firstRunId,
            result: { type: 'moveResult', hold: false, piece: 2, rotation: 0, x: 4, y: 0 },
        })(secondState)).toBeUndefined();

        const answered = coldClearActions.onInputAiGuideMoveResult({
            runId: second.coldClear.inputGuide.runId,
            result: { type: 'moveResult', hold: false, piece: 5, rotation: 0, x: 1, y: 0 },
        })(secondState) as any;
        expect(replayInputGuideMove({ ...secondState, coldClear: answered.coldClear })).toEqual({
            type: Piece.S,
            rotation: Rotation.Spawn,
            coordinate: { x: 1, y: 0 },
        });
    });

    // リプレイ解析と同じく HOLD を使える前提で探す。HOLD 済みの手で HOLD を選ぶのは「HOLD 前のミノを置く」手
    test('Replay AI guide still allows HOLD after the piece has used it', () => {
        const state = makeReplayGuideStateAfterHold();
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        const initMsg = (ColdClearWrapper as any as jest.Mock).mock.results[0].value.start.mock.calls[0][0];
        expect(initMsg.queue[0]).toBe(PIECE_TO_CC[Piece.S]);
        expect(initMsg.hold).toBe(PIECE_TO_CC[Piece.T]);
        expect(initMsg.holdAllowed).toBe(true);

        const answered = coldClearActions.onInputAiGuideMoveResult({
            runId: started.coldClear.inputGuide.runId,
            result: { type: 'moveResult', hold: true, piece: 2, rotation: 0, x: 4, y: 0 },
        })(({ ...state, coldClear: started.coldClear })) as any;
        expect(answered.coldClear.inputGuide.status).toBe('ready');
        expect(answered.coldClear.inputGuide.usedHold).toBe(true);
        expect(replayInputGuideMove({ ...state, coldClear: answered.coldClear })).toEqual({
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        });
    });

    test('Replay AI guide does not suggest HOLD when the rules have no HOLD', () => {
        const state = makeReplayGuideStateAfterHold();
        (state.replay.ir as any).rounds[0].players[0].resolvedOptions.display_hold = false;
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        const initMsg = (ColdClearWrapper as any as jest.Mock).mock.results[0].value.start.mock.calls[0][0];
        expect(initMsg.holdAllowed).toBe(false);

        // Sold Slear Worker も HOLD する手を除くが、届いてしまった HOLD の答えは表示しない
        const rejected = coldClearActions.onInputAiGuideMoveResult({
            runId: started.coldClear.inputGuide.runId,
            result: { type: 'moveResult', hold: true, piece: 2, rotation: 0, x: 4, y: 0 },
        })(({ ...state, coldClear: started.coldClear })) as any;
        expect(rejected.coldClear.inputGuide.status).toBe('unavailable');
        expect(rejected.coldClear.inputGuide.move).toBeNull();
    });

    test('starting the replay analysis stops a running guide search at once', () => {
        const state = makeReplayGuideState();
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        const wrapper = (ColdClearWrapper as any as jest.Mock).mock.results[0].value;
        stopInputAiGuideSession();
        expect(wrapper.terminate).toHaveBeenCalled();

        // 解析がすぐ終わった（全手除外）などで同じ局面のまま戻ったら、止めた探索を待たずに探し直す
        const restarted = coldClearActions.syncInputAiGuide()({ ...state, coldClear: started.coldClear }) as any;
        expect(restarted.coldClear.inputGuide.status).toBe('thinking');
        expect(restarted.coldClear.inputGuide.runId).not.toBe(started.coldClear.inputGuide.runId);
        expect(ColdClearWrapper).toHaveBeenCalledTimes(2);
    });

    test('switching the engine from the guide announces the new engine and restarts the guide', () => {
        const state = makeReplayGuideState();
        state.coldClear.engine = 'coldClear';
        const started = coldClearActions.syncInputAiGuide()(state) as any;
        expect(started.coldClear.inputGuide.status).toBe('thinking');
        const running = { ...state, coldClear: started.coldClear };

        const switched = coldClearActions.toggleAiEngineWithToast()(running) as any;
        expect(switched.coldClear.engine).toBe('soldSlear');
        expect(switched.coldClear.inputGuide.status).toBe('idle');
        expect((global as any).M.toast)
            .toHaveBeenLastCalledWith(expect.objectContaining({ html: 'Engine: Sold Slear' }));
        const wrapper = (ColdClearWrapper as any as jest.Mock).mock.results[0].value;
        expect(wrapper.terminate).toHaveBeenCalled();

        const busy = { ...running, coldClear: { ...running.coldClear, isRunning: true } };
        expect(coldClearActions.toggleAiEngineWithToast()(busy)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenLastCalledWith(expect.objectContaining({ html: 'Engine busy' }));
    });

    test('Replay AI guide stays idle while the replay analysis runs or the guide is off', () => {
        const analyzing = makeReplayGuideState();
        analyzing.replay.analysis.status = 'running';
        expect(coldClearActions.syncInputAiGuide()(analyzing)).toBeUndefined();

        const off = makeReplayGuideState();
        off.coldClear.inputGuide.enabled = false;
        expect(coldClearActions.syncInputAiGuide()(off)).toBeUndefined();
        expect(ColdClearWrapper).not.toHaveBeenCalled();
    });

    test('startColdClearSearch returns new runId', () => {
        const state = makeColdClearState();
        const result = coldClearActions.startColdClearSearch()(state);
        const cc = getColdClear(result);
        expect(cc).toBeDefined();
        expect(cc.runId).toBe(1);
        expect(cc.isRunning).toBe(true);
    });

    test('startColdClearSearch does not pre-open tab', () => {
        const state = makeColdClearState({ commentText: 'I' });
        coldClearActions.startColdClearSearch()(state);

        expect((global as any).window.open).not.toHaveBeenCalled();
    });

    test('startColdClearSearch keeps tree mode off until import', () => {
        const state = makeColdClearState({ treeEnabled: false, commentText: 'I' });
        const result = coldClearActions.startColdClearSearch()(state);
        expect(result).toBeDefined();
        expect(result?.tree).toBeUndefined();
    });

    test('startColdClearSearch uses page field with pre commands', () => {
        const state = makeColdClearState({ commentText: 'I' });
        state.fumen.pages[0].commands = {
            pre: {
                'block-0': { type: 'block', x: 0, y: 0, piece: Piece.I },
            },
        };

        const result = coldClearActions.startColdClearSearch()(state);
        expect(getColdClear(result).isRunning).toBe(true);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(initMsg.field[0]).toBe(1);
    });

    test('startColdClearSearch locks a grounded current piece and advances to next', () => {
        const state = makeColdClearState({ commentText: 'score=12.34 | #Q=[](T)SILZJO' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.startColdClearSearch()(state);
        expect(getColdClear(result).isRunning).toBe(true);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(Array.from(initMsg.field as Uint8Array).reduce((sum, cell) => sum + cell, 0)).toBe(4);
        expect(initMsg.queue).toEqual([5, 0, 3, 6, 4, 1]);
    });

    test('startColdClearSearch passes spawned current exactly once after hold', () => {
        const state = makeColdClearState({ commentText: '#Q=[Z](S)LI' });
        state.fumen.pages[0].piece = {
            type: Piece.S,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        };

        coldClearActions.startColdClearSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.hold).toBe(6);
        expect(initMsg.queue).toEqual([5, 3, 0]);
    });

    test('sequence search adds next after a grounded current piece', () => {
        const state = makeColdClearState({
            treeEnabled: true,
            holdAllowed: false,
            commentText: 'score=99.00 | #Q=[](T)S',
        });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            holdAllowed: false,
            commentText: 'score=99.00 | #Q=[](T)S',
        });
        runningState.fumen.pages[0].piece = state.fumen.pages[0].piece;

        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 5, rotation: 0, x: 7, y: 0, score: 7 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const page = mockActions.addColdClearBranches.mock.calls[0][0].pages[0];
        expect(page.piece.type).toBe(Piece.S);
        expect(page.comment.text).toBe('score=7.00 | #Q=[](S)');
        expect(page.field.obj.canPut(Piece.T, Rotation.Spawn, 4, 0)).toBe(false);
    });

    test('startColdClearSearch pops next front as current when current is empty', () => {
        const state = makeColdClearState({ commentText: '#Q=[]()SZ' });

        const result = coldClearActions.startColdClearSearch()(state);
        expect(getColdClear(result).isRunning).toBe(true);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(initMsg.queue).toEqual([5, 6]);
    });

    test('startColdClearSearch passes b2b/combo parsed from comment to init message', () => {
        const state = makeColdClearState({ commentText: 'b2b=1 | combo=4 | T:IOSL' });
        coldClearActions.startColdClearSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(initMsg.b2b).toBe(true);
        expect(initMsg.combo).toBe(4);
    });

    test('startColdClearSearch increments runId on each call', () => {
        const state1 = makeColdClearState();
        const result1 = coldClearActions.startColdClearSearch()(state1);
        expect(getColdClear(result1).runId).toBe(1);

        // Stop the first run so we can start again
        const runningState = makeColdClearState({ isRunning: true, runId: 1 });
        coldClearActions.stopColdClearSearch()(runningState);

        const state2 = makeColdClearState();
        const result2 = coldClearActions.startColdClearSearch()(state2);
        expect(getColdClear(result2).runId).toBe(2);
    });

    test('startColdClearSearch returns undefined if already running', () => {
        const state = makeColdClearState({ isRunning: true, runId: 1 });
        const result = coldClearActions.startColdClearSearch()(state);
        expect(result).toBeUndefined();
    });

    test('startColdClearSearch returns undefined for invalid flags', () => {
        const state = makeColdClearState({
            flags: { lock: false, mirror: false, rise: false, quiz: false, colorize: true },
        });
        const result = coldClearActions.startColdClearSearch()(state);
        expect(result).toBeUndefined();
    });

    test('startColdClearSearch returns undefined for invalid comment', () => {
        const state = makeColdClearState({ commentText: 'hello' });
        const result = coldClearActions.startColdClearSearch()(state);
        expect(result).toBeUndefined();
    });

    test('startColdClearSearch rejects a field with a complete line', () => {
        const state = makeColdClearState();
        for (let x = 0; x < 10; x += 1) {
            state.fumen.pages[0].field.obj.setToPlayField(x, Piece.Gray);
        }

        const result = coldClearActions.startColdClearSearch()(state);

        expect(result).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Field contains a complete line',
        }));
    });

    test('notifies when the quiz comment reference chain is invalid', () => {
        const state = makeColdClearState();
        state.fumen.pages[0].comment = { ref: 0 };

        coldClearActions.startColdClearSearch()(state);

        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Invalid quiz chain',
        }));
    });

    test('normal search rejects a spawned piece that differs from queue current', () => {
        const state = makeColdClearState({ commentText: '#Q=[](O)T' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        };

        expect(canStartColdClearSequenceSearch(state)).toBe(false);
        expect(coldClearActions.startColdClearSearch()(state)).toBeUndefined();
    });

    test('stopColdClearSearch sets isRunning=false and abortRequested=true', () => {
        const state = makeColdClearState({ isRunning: true, runId: 5 });
        const result = coldClearActions.stopColdClearSearch()(state);
        const cc = getColdClear(result);
        expect(cc).toBeDefined();
        expect(cc.isRunning).toBe(false);
        expect(cc.abortRequested).toBe(true);
        expect(cc.runId).toBe(5);
    });

    test('stopColdClearSearch returns undefined if not running', () => {
        const state = makeColdClearState({ isRunning: false });
        const result = coldClearActions.stopColdClearSearch()(state);
        expect(result).toBeUndefined();
    });

    test('setColdClearTopBranchCount clamps range and floors decimals', () => {
        const lowState = makeColdClearState({ topBranchCount: 5 });
        const lowResult = coldClearActions.setColdClearTopBranchCount({ count: 0 })(lowState) as any;
        expect(lowResult.coldClear.topBranchCount).toBe(1);

        const highState = makeColdClearState({ topBranchCount: 5 });
        const highResult = coldClearActions.setColdClearTopBranchCount({ count: 999 })(highState) as any;
        expect(highResult.coldClear.topBranchCount).toBe(20);

        const decimalState = makeColdClearState({ topBranchCount: 4 });
        const decimalResult = coldClearActions.setColdClearTopBranchCount({ count: 5.9 })(decimalState) as any;
        expect(decimalResult.coldClear.topBranchCount).toBe(5);
    });

    test('setColdClearTopBranchCount does nothing while running', () => {
        const state = makeColdClearState({ isRunning: true, topBranchCount: 5 });
        const result = coldClearActions.setColdClearTopBranchCount({ count: 7 })(state);
        expect(result).toBeUndefined();
    });

    test('onColdClearInitDone ignores stale runId', () => {
        // Start a search to create session with runId=1
        const state = makeColdClearState();
        coldClearActions.startColdClearSearch()(state);

        // Init done with stale runId (99) should be ignored
        const runningState = makeColdClearState({ isRunning: true, runId: 1 });
        const result = coldClearActions.onColdClearInitDone({ runId: 99 })(runningState);
        expect(result).toBeUndefined();
    });

    test('onColdClearMoveResult ignores stale runId', () => {
        const runningState = makeColdClearState({ isRunning: true, runId: 5 });
        const result = coldClearActions.onColdClearMoveResult({
            runId: 3, // stale
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(runningState);
        expect(result).toBeUndefined();
    });

    test('onColdClearError ignores stale runId', () => {
        const runningState = makeColdClearState({ isRunning: true, runId: 5 });
        const result = coldClearActions.onColdClearError({
            runId: 3,
            error: 'test error',
        })(runningState);
        expect(result).toBeUndefined();
    });

    test('onColdClearError previews partial results and warns the user', () => {
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'IOTL',
        });

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(runningState);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        expect(wrapperCtor).toHaveBeenCalledTimes(1);

        const partial = coldClearActions.onColdClearError({ runId, error: 'RuntimeError: unreachable' })(runningState);
        expect(getColdClear(partial).result.pages).toHaveLength(1);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        expect(mockActions.changeToTreeViewScreen).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Showing 1 moves',
        }));
    });

    test('onColdClearNoMove ignores stale runId', () => {
        const runningState = makeColdClearState({ isRunning: true, runId: 5 });
        const result = coldClearActions.onColdClearNoMove({ runId: 3 })(runningState);
        expect(result).toBeUndefined();
    });

    test('coldClearFinishSearch resets state', () => {
        const state = makeColdClearState({ isRunning: true, runId: 7 });
        const result = coldClearActions.coldClearFinishSearch(7)(state);
        const cc = getColdClear(result);
        expect(cc).toBeDefined();
        expect(cc.isRunning).toBe(false);
        expect(cc.abortRequested).toBe(false);
        expect(cc.runId).toBe(7);
        expect(cc.progress).toBeNull();
        expect(result?.modal).toBeUndefined();
    });

    test('coldClearFinishSearch keeps the mode picked in the menu after a failed run', () => {
        const state = makeColdClearState({ isRunning: true, runId: 7, runType: 'top3' });
        const cc = getColdClear(coldClearActions.coldClearFinishSearch(7)(state));
        expect(cc.isRunning).toBe(false);
        expect(cc.runType).toBe('top3');
    });

    test('coldClearFinishSearch ignores stale runId', () => {
        const state = makeColdClearState({ isRunning: true, runId: 10 });
        const result = coldClearActions.coldClearFinishSearch(8)(state);
        expect(result).toBeUndefined();
    });

    test('onColdClearMoveResult with matching runId updates progress', () => {
        // Start search to set up session
        const state = makeColdClearState();
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;

        // Mock appActions to prevent finishSearch from being called
        const mockActions: any = {
            coldClearFinishSearch: jest.fn(),
            onColdClearInitDone: jest.fn(),
            onColdClearMoveResult: jest.fn(),
            onColdClearNoMove: jest.fn(),
            onColdClearError: jest.fn(),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({ runId, isRunning: true });
        const result = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(runningState);

        const cc = getColdClear(result);
        expect(cc).toBeDefined();
        expect(cc.progress).toBeDefined();
        expect(cc.progress.current).toBe(1);
    });

    test('onColdClearMoveResult triggers finishSearch when abortRequested', () => {
        // Start search
        const state = makeColdClearState();
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            coldClearFinishSearch: jest.fn(),
            onColdClearInitDone: jest.fn(),
            onColdClearMoveResult: jest.fn(),
            onColdClearNoMove: jest.fn(),
            onColdClearError: jest.fn(),
        };
        initColdClearActions(mockActions);

        // State with abortRequested
        const abortState = makeColdClearState({ runId, isRunning: true, abortRequested: true });
        const result = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(abortState);

        expect(getColdClear(result).isRunning).toBe(false);
    });

    test('onColdClearMoveResult ends the search with a preview and no tree changes', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOT' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'IOT',
        });

        const first = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(runningState);
        expect(getColdClear(first).progress).toEqual({ current: 1, total: 2 });

        const second = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 1, rotation: 0, x: 4, y: 0 },
        })(runningState);

        expect(getColdClear(second).isRunning).toBe(false);
        expect(getColdClear(second).result.pages).toHaveLength(2);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
    });

    test('start, stop, start sequence produces different runIds', () => {
        // First run
        const state1 = makeColdClearState();
        const r1 = getColdClear(coldClearActions.startColdClearSearch()(state1));
        expect(r1.runId).toBe(1);

        // Stop
        coldClearActions.stopColdClearSearch()(makeColdClearState({ isRunning: true, runId: 1 }));

        // Second run
        const state2 = makeColdClearState();
        const r2 = getColdClear(coldClearActions.startColdClearSearch()(state2));
        expect(r2.runId).toBe(2);

        // Stop
        coldClearActions.stopColdClearSearch()(makeColdClearState({ isRunning: true, runId: 2 }));

        // Third run
        const state3 = makeColdClearState();
        const r3 = getColdClear(coldClearActions.startColdClearSearch()(state3));
        expect(r3.runId).toBe(3);
    });

    test('progress reports correct total from queue length', () => {
        const state = makeColdClearState({ commentText: 'T:IO' }); // hold=T, queue=[I,O] ↁEtotal=2
        const result = coldClearActions.startColdClearSearch()(state);
        const cc = getColdClear(result);
        expect(cc.progress).toEqual({ current: 0, total: 2 });
    });

    test('startColdClearTopThreeSearch keeps tree mode off until import', () => {
        const state = makeColdClearState({ treeEnabled: false, commentText: 'IOTL' });
        const result = coldClearActions.startColdClearTopThreeSearch()(state);
        expect(result).toBeDefined();
        expect(result?.tree).toBeUndefined();
    });

    test('startColdClearTopThreeSearch sets runType and target node', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        const result = coldClearActions.startColdClearTopThreeSearch()(state);
        const cc = getColdClear(result);
        expect(cc).toBeDefined();
        expect(cc.runType).toBe('top3');
        expect(cc.targetNodeId).toBe('n0');
        expect(cc.isRunning).toBe(true);
    });

    test('startColdClearTopThreeSearch passes b2b/combo parsed from comment to init message', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'b2b=true | combo=-1 | IOTL' });
        coldClearActions.startColdClearTopThreeSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(initMsg.b2b).toBe(true);
        expect(initMsg.combo).toBe(0);
    });

    test('top3 initDone requests configured top N moves', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL', topBranchCount: 7 });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
        });
        coldClearActions.onColdClearInitDone({ runId })(runningState);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        expect(wrapperInstance.requestTopMoves).toHaveBeenCalledWith(7);
    });

    test('single initDone requests sequence execution with queue-length count', () => {
        const state = makeColdClearState({ commentText: 'T:IOSL' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'T:IOSL',
        });
        coldClearActions.onColdClearInitDone({ runId })(runningState);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        expect(wrapperInstance.requestSequence).toHaveBeenCalledWith(4);
    });

    test('top3 results are capped by configured top branch count', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTLJSZ', topBranchCount: 1 });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'IOTLJSZ',
            topBranchCount: 1,
        });

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [
                { hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 10 },
                { hold: false, piece: 1, rotation: 0, x: 4, y: 0, score: 9 },
            ],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.addColdClearBranches).toHaveBeenCalledTimes(1);
        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages).toHaveLength(1);
    });

    test('imports only selected branches and rejects a stale preview', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'IOTL',
        });

        const result = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [
                { hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
                { hold: false, piece: 0, rotation: 0, x: 6, y: 0 },
            ],
        })(runningState);

        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        const preview = { ...runningState, ...result };
        const selection = coldClearActions.selectColdClearBranches({ index: 0, selected: false })(preview);
        const selected = { ...preview, ...selection };
        const stale = { ...selected, fumen: { ...selected.fumen, pages: selected.fumen.pages.slice() } };
        coldClearActions.importColdClearResult()(stale);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()(selected);
        expect(mockActions.addColdClearBranches).toHaveBeenCalledTimes(1);
        expect(mockActions.addColdClearBranches).toHaveBeenCalledWith(expect.objectContaining({
            focusFirstAdded: true,
            addAsChildChain: false,
            pages: [getColdClear(result).result.pages[1]],
        }));
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('onColdClearMoveResult generates scored comments for single run', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOT' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'IOT',
        });

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 123.45 },
        })(runningState);

        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 1, rotation: 0, x: 4, y: 0, score: 50 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.addColdClearBranches).toHaveBeenCalledTimes(1);
        const callArg = mockActions.addColdClearBranches.mock.calls[0][0];
        const pages = callArg.pages;
        expect(callArg.parentNodeId).toBe('n0');
        expect(callArg.focusFirstAdded).toBe(true);
        expect(callArg.addAsChildChain).toBe(true);
        // 各結果ページは設置前のキュー状態を持つ (page.piece がカレントミノ)
        expect(pages[0].comment.text).toBe('score=123.45 | #Q=[](I)OT');
        expect(pages[1].comment.text).toBe('score=50.00 | #Q=[](O)T');
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('single result comment reflects hold swap before placing the held piece', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[Z](S)L' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[Z](S)L',
        });

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: true, piece: 6, rotation: 0, x: 4, y: 0 },
        })(runningState);
        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 3, rotation: 0, x: 4, y: 0 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].piece.type).toBe(Piece.Z);
        expect(pages[0].comment.text).toBe('#Q=[S](Z)L');
        expect(pages[1].piece.type).toBe(Piece.L);
        expect(pages[1].comment.text).toBe('#Q=[S](L)');
    });

    test('single result comment reflects empty hold before placing the next piece', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](S)Z' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](S)Z',
        });

        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: true, piece: 6, rotation: 0, x: 4, y: 0 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].piece.type).toBe(Piece.Z);
        expect(pages[0].comment.text).toBe('#Q=[S](Z)');
    });

    test('onColdClearMoveResult falls back to queue-only when score is missing', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOT' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'IOT',
        });

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0 },
        })(runningState);

        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 1, rotation: 0, x: 4, y: 0 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].comment.text).toBe('#Q=[](I)OT');
        expect(pages[1].comment.text).toBe('#Q=[](O)T');
    });

    test('onColdClearMoveResult falls back to queue-only for non-finite or out-of-range score', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOT' });
        const startResult = coldClearActions.startColdClearSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: 'IOT',
        });

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: Number.NaN },
        })(runningState);

        const finished = coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 1, rotation: 0, x: 4, y: 0, score: 1000000.01 },
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].comment.text).toBe('#Q=[](I)OT');
        expect(pages[1].comment.text).toBe('#Q=[](O)T');
    });

    test('startColdClearSearch rejects score-only comment', () => {
        const state = makeColdClearState({ commentText: 'score=12.34' });
        const result = coldClearActions.startColdClearSearch()(state);
        expect(result).toBeUndefined();
    });

    test('startColdClearTopThreeSearch rejects score-only comment', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'score=12.34' });
        const result = coldClearActions.startColdClearTopThreeSearch()(state);
        expect(result).toBeUndefined();
    });

    test('onColdClearTopMovesResult generates scored branch comments', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'IOTL',
        });

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 1.2 }],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        // 分岐ページは設置前のキュー状態を持つ (page.piece がカレントミノ)
        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].comment.text).toBe('score=1.20 | #Q=[](I)OTL');
    });

    test('top branch search adds next branches after a grounded current piece', () => {
        const state = makeColdClearState({
            treeEnabled: true,
            commentText: 'score=99.00 | #Q=[](T)SILZJO',
        });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'score=99.00 | #Q=[](T)SILZJO',
        });
        runningState.fumen.pages[0].piece = state.fumen.pages[0].piece;

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 5, rotation: 0, x: 7, y: 0, score: 8 }],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const page = mockActions.addColdClearBranches.mock.calls[0][0].pages[0];
        expect(page.piece.type).toBe(Piece.S);
        expect(page.comment.text).toBe('score=8.00 | #Q=[](S)ILZJO');
        expect(page.field.obj.canPut(Piece.T, Rotation.Spawn, 4, 0)).toBe(false);
    });

    test('top branch comment reflects hold swap before placing the held piece', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[Z](S)L' });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;
        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);
        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: '#Q=[Z](S)L',
        });

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: true, piece: 6, rotation: 0, x: 4, y: 0, score: 1 }],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].piece.type).toBe(Piece.Z);
        expect(pages[0].comment.text).toBe('score=1.00 | #Q=[S](Z)L');
    });

    test('onColdClearTopMovesResult stores display as pre-clear and replay as post-clear', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        for (let x = 0; x < 6; x += 1) {
            state.fumen.pages[0].field.obj.setToPlayField(x, Piece.Gray);
        }
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'IOTL',
        });
        for (let x = 0; x < 6; x += 1) {
            runningState.fumen.pages[0].field.obj.setToPlayField(x, Piece.Gray);
        }

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 7, y: 0, score: 1.2 }],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages).toHaveLength(1);
        expect(pages[0].piece).toEqual({
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 7, y: 0 },
        });
        expect(pages[0].field.obj.get(0, 0)).toBe(Piece.Gray);
        expect(pages[0].field.obj.get(6, 0)).toBe(Piece.Empty);

        const replayPages = [runningState.fumen.pages[0], { ...pages[0], index: 1 }];
        const replayField = new Pages(replayPages).getField(1, PageFieldOperation.All);
        expect(replayField.get(0, 0)).toBe(Piece.Empty);
    });

    test('onColdClearTopMovesResult falls back to queue-only when score is invalid', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'IOTL' });
        const startResult = coldClearActions.startColdClearTopThreeSearch()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            addColdClearBranches: jest.fn().mockReturnValue(() => ({ tree: { enabled: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToMovePieceMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Piece' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            treeEnabled: true,
            isRunning: true,
            runType: 'top3',
            targetNodeId: 'n0',
            commentText: 'IOTL',
        });

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: Number.POSITIVE_INFINITY }],
        })(runningState);
        expect(mockActions.addColdClearBranches).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        const pages = mockActions.addColdClearBranches.mock.calls[0][0].pages;
        expect(pages[0].comment.text).toBe('#Q=[](I)OTL');
    });

    test('evaluatePlacedSpawnMinoScore updates comment and finishes in order', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](I)O' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;
        expect(getColdClear(startResult).runType).toBe('placed');

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](I)O',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 12.34 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=12.34 | #Q=[](I)O',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore keeps hold/queue unchanged when current and hold are same', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[T](T)SZTILJSZO' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[T](T)SZTILJSZO',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: true, piece: 2, rotation: 0, x: 4, y: 0, score: 7 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=7.00 | #Q=[T](T)SZTILJSZO',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore keeps queue unchanged for empty-hold hold-used path', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](O)ITL' });
        state.fumen.pages[0].piece = {
            type: Piece.O,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](O)ITL',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.O,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: true, piece: 1, rotation: 0, x: 4, y: 0, score: 5.5 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=5.50 | #Q=[](O)ITL',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore matches exact placement even when inferred hold differs', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[T](T)SZTILJSZO' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[T](T)SZTILJSZO',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 2, rotation: 0, x: 4, y: 0, score: 6.5 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=6.50 | #Q=[T](T)SZTILJSZO',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore matches equivalent occupied cells for O piece rotation-center drift', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](O)I' });
        state.fumen.pages[0].piece = {
            type: Piece.O,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](O)I',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.O,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 1, rotation: 3, x: 5, y: 0, score: 3 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=3.00 | #Q=[](O)I',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore writes max printable score to comment', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](I)O' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](I)O',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 1000000 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=1000000.00 | #Q=[](I)O',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore sends current piece at the front of the search queue', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[O](T)SSZ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.hold).toBe(1); // O
        expect(initMsg.queue).toEqual([2, 5, 5, 6]); // T + SSZ

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[O](T)SSZ',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const finished = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 2, rotation: 0, x: 4, y: 0, score: 11.5 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...finished });

        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'score=11.50 | #Q=[O](T)SSZ',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore keeps duplicate current piece in the search queue', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[O](T)TSZ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        coldClearActions.evaluatePlacedSpawnMinoScore()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.hold).toBe(1); // O
        expect(initMsg.queue).toEqual([2, 2, 5, 6]); // T + TSZ
    });

    test('evaluatePlacedSpawnMinoScore passes b2b/combo parsed from comment to init message', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: 'b2b=1 | combo=2 | #Q=[O](T)TSZ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        coldClearActions.evaluatePlacedSpawnMinoScore()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];

        expect(initMsg.b2b).toBe(true);
        expect(initMsg.combo).toBe(2);
    });

    test('evaluatePlacedSpawnMinoScore writes outside-top comment when no exact result is found', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](I)O' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            addColdClearBranches: jest.fn(),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](I)O',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const first = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 1, rotation: 0, x: 4, y: 0, score: 1 }],
        })(runningState);

        expect(first).toBeUndefined();
        expect(mockActions.coldClearFinishSearch).not.toHaveBeenCalled();

        const result = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 1, rotation: 0, x: 4, y: 0, score: 1 }],
        })(runningState);
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        coldClearActions.importColdClearResult()({ ...runningState, ...result });

        expect(result).toBeDefined();
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect(mockActions.addColdClearBranches.mock.calls[0][0].pages[0].comment).toEqual({
            text: 'outsideTop=10000 | #Q=[](I)O',
        });
        expect(mockActions.changeToTreeViewScreen).toHaveBeenCalledTimes(1);
    });

    test('evaluatePlacedSpawnMinoScore treats invalid score as no-result', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](I)O' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](I)O',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: Number.NaN }],
        })(runningState);

        expect(getColdClear(result).result).toBeNull();
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Cannot evaluate current placement',
        }));
    });

    test('evaluatePlacedSpawnMinoScore treats out-of-range score as no-result', () => {
        const state = makeColdClearState({ treeEnabled: true, commentText: '#Q=[](I)O' });
        state.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        const startResult = coldClearActions.evaluatePlacedSpawnMinoScore()(state);
        const runId = getColdClear(startResult).runId;

        const mockActions: any = {
            setCommentText: jest.fn().mockReturnValue(() => ({ comment: { updated: true } })),
            coldClearFinishSearch: jest.fn().mockReturnValue(() => ({ coldClear: { isRunning: false } })),
            changeToTreeViewScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 2 } })),
            changeToDrawerScreen: jest.fn().mockReturnValue(() => ({ mode: { screen: 1 } })),
            changeToDrawingToolMode: jest.fn().mockReturnValue(() => ({ mode: { type: 'Drawing' } })),
        };
        initColdClearActions(mockActions);

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'placed',
            targetNodeId: 'n0',
            treeEnabled: true,
            commentText: '#Q=[](I)O',
        });
        runningState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.onColdClearTopMovesResult({
            runId,
            results: [{ hold: false, piece: 0, rotation: 0, x: 4, y: 0, score: 1000000.01 }],
        })(runningState);

        expect(getColdClear(result).result).toBeNull();
        expect(mockActions.setCommentText).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Cannot evaluate current placement',
        }));
    });

    test('evaluatePlacedSpawnMinoScore fail-fast on invalid and floating states', () => {
        const wrapperCtor = ColdClearWrapper as any as jest.Mock;

        const invalidFlagsState = makeColdClearState({
            commentText: '#Q=[](I)O',
            flags: { lock: false, mirror: false, rise: false, quiz: false, colorize: true },
        });
        invalidFlagsState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(invalidFlagsState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Invalid page flags',
        }));

        const invalidQueueState = makeColdClearState({ commentText: 'memo' });
        invalidQueueState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(invalidQueueState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Invalid queue comment',
        }));

        const missingPieceState = makeColdClearState({ commentText: '#Q=[](I)O' });
        missingPieceState.fumen.pages[0].piece = undefined;
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(missingPieceState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Placed piece required',
        }));

        const floatingState = makeColdClearState({ commentText: '#Q=[](I)O' });
        floatingState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 1 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(floatingState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Floating piece unsupported',
        }));

        // カレントミノなし (旧形式コメント含む) はスコア評価不可
        const missingCurrentState = makeColdClearState({ commentText: '#Q=[]()IO' });
        missingCurrentState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(missingCurrentState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Current piece required for score',
        }));

        const legacyCommentState = makeColdClearState({ commentText: 'IO' });
        legacyCommentState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(legacyCommentState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Current piece required for score',
        }));

        // カレントミノと配置ミノの不一致はスコア評価不可
        const mismatchState = makeColdClearState({ commentText: '#Q=[](S)IO' });
        mismatchState.fumen.pages[0].piece = {
            type: Piece.I,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.evaluatePlacedSpawnMinoScore()(mismatchState)).toBeUndefined();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Current piece mismatch',
        }));

        expect(wrapperCtor).not.toHaveBeenCalled();
    });

    // Limit the stub to the six draws of one shuffle. Source-map sorting also uses Math.random.
    const mockOneBagShuffle = () => {
        const spy = jest.spyOn(Math, 'random');
        for (let i = 0; i < 6; i += 1) spy.mockReturnValueOnce(0);
        return spy;
    };

    test('appendColdClearOneBagToComment appends shuffled 1bag to existing queue comment', () => {
        const randomSpy = mockOneBagShuffle();
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText } as any);

        const state = makeColdClearState({ commentText: 'IOT' });
        coldClearActions.appendColdClearOneBagToComment()(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[]()IOTOTJLSZI',
            pageIndex: 0,
        });
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'One bag added',
        }));

        randomSpy.mockRestore();
    });

    test('appendColdClearOneBagToComment creates queue when current comment is not queue text', () => {
        const randomSpy = mockOneBagShuffle();
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText } as any);

        const state = makeColdClearState({ commentText: 'memo' });
        coldClearActions.appendColdClearOneBagToComment()(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[]()OTJLSZI',
            pageIndex: 0,
        });

        randomSpy.mockRestore();
    });

    test('appendColdClearOneBagToComment does nothing while cold clear is running', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText } as any);

        const state = makeColdClearState({
            isRunning: true,
            runId: 1,
            commentText: 'IOT',
        });

        const result = coldClearActions.appendColdClearOneBagToComment()(state);
        expect(result).toBeUndefined();
        expect(setCommentText).not.toHaveBeenCalled();
    });

    test('toggleInfinitePieceQueue creates a random queue when the comment is empty', () => {
        const randomSpy = mockOneBagShuffle();
        const state = makeColdClearState({ commentText: '' });
        const { currentState, result, setCommentText, spawnPiece, changePieceAction } = runInfiniteQueueToggle(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[](O)TJLSZI',
            pageIndex: 0,
        });
        expect(spawnPiece).toHaveBeenCalledWith({ piece: Piece.O, srs: true });
        expect(changePieceAction).toHaveBeenCalledWith({ pieceAction: 'drag' });
        expect(result).toBeUndefined();
        expect(currentState.editorUi.infinitePieceQueue).toBe(true);

        randomSpy.mockRestore();
    });

    test('resets seven-bag gray progress when enabling infinite queue', () => {
        const randomSpy = mockOneBagShuffle();
        const state: any = makeColdClearState({ commentText: '' });
        state.mode.sevenBagGrayEnabled = true;
        state.fumen.pages[0].internal = {
            sevenBagGrayProgress: { bag: 3, pieces: 10, lines: 2, perfectClears: 1 },
            sevenBagGrayDisplay: { pieces: [Piece.T], rowMap: [0] },
        };

        const { currentState } = runInfiniteQueueToggle(state);

        expect(currentState.fumen.pages[0].comment.text).toBe('#Q=[](O)TJLSZI');
        expect(currentState.fumen.pages[0].internal).toEqual({
            sevenBagGrayProgress: { bag: 0, pieces: 0, lines: 0, perfectClears: 0 },
        });
        expect(currentState.fumen.pages[0].piece.type).toBe(Piece.O);
        randomSpy.mockRestore();
    });

    test('clears seven-bag gray progress when disabling infinite queue', () => {
        const state: any = makeColdClearState({ commentText: '#Q=[](T)IOLJSZ' });
        state.mode.sevenBagGrayEnabled = true;
        state.editorUi.infinitePieceQueue = true;
        state.fumen.pages[0].internal = {
            sevenBagGrayProgress: { bag: 3, pieces: 10, lines: 2, perfectClears: 1 },
            sevenBagGrayDisplay: { pieces: [Piece.T], rowMap: [0] },
        };

        const { currentState } = runInfiniteQueueToggle(state);

        expect(currentState.fumen.pages[0].comment.text).toBe('#Q=[](T)IOLJSZ');
        expect(currentState.fumen.pages[0].internal).toBeUndefined();
        expect(currentState.editorUi.infinitePieceQueue).toBe(false);
    });

    test('toggleInfinitePieceQueue warns before replacing a non-queue comment', () => {
        const randomSpy = mockOneBagShuffle();
        const state = makeColdClearState({ commentText: 'memo' });
        const { currentState, setCommentText, spawnPiece, changePieceAction } = runInfiniteQueueToggle(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[](O)TJLSZI',
            pageIndex: 0,
        });
        expect(spawnPiece).toHaveBeenCalledWith({ piece: Piece.O, srs: true });
        expect(changePieceAction).toHaveBeenCalledWith({ pieceAction: 'drag' });
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Infinite bag replaced non-queue comment',
        }));
        expect(currentState.editorUi.infinitePieceQueue).toBe(true);

        randomSpy.mockRestore();
    });

    test('toggleInfinitePieceQueue appends one whole bag when the existing queue is below seven', () => {
        const randomSpy = mockOneBagShuffle();
        const state = makeColdClearState({ commentText: 'I' });
        const { currentState, setCommentText, spawnPiece, changePieceAction } = runInfiniteQueueToggle(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[](I)OTJLSZI',
            pageIndex: 0,
        });
        expect(spawnPiece).toHaveBeenCalledWith({ piece: Piece.I, srs: true });
        expect(changePieceAction).toHaveBeenCalledWith({ pieceAction: 'drag' });
        expect(currentState.editorUi.infinitePieceQueue).toBe(true);

        randomSpy.mockRestore();
    });

    test('swapCurrentPieceWithHoldQueue swaps current with hold and keeps queue', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'S:LZJI' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        coldClearActions.swapCurrentPieceWithHoldQueue()(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[T](S)LZJI',
            pageIndex: 0,
        });
        // HOLD入れ替えはキュー単位Undoの巻き戻し先にしない
        expect(spawnPiece).toHaveBeenCalledWith({
            piece: Piece.S,
            srs: true,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('swapCurrentPieceWithHoldQueue removes legacy seven-bag progress metadata', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'sbg=5,12,4,1 | #Q=[S](T)LZJI' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        coldClearActions.swapCurrentPieceWithHoldQueue()(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[T](S)LZJI',
            pageIndex: 0,
        });
    });

    test('swapCurrentPieceWithHoldQueue moves queue front to current when hold is empty', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'LZJI' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        coldClearActions.swapCurrentPieceWithHoldQueue()(state);

        expect(setCommentText).toHaveBeenCalledWith({
            text: '#Q=[T](L)ZJI',
            pageIndex: 0,
        });
        expect(spawnPiece).toHaveBeenCalledWith({
            piece: Piece.L,
            srs: true,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('swapCurrentPieceWithHoldQueue fails with toast when queue is missing', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'memo' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeUndefined();
        expect(setCommentText).not.toHaveBeenCalled();
        expect(spawnPiece).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Next queue required',
        }));
    });

    test('swapCurrentPieceWithHoldQueue spawns leftmost queue piece when current piece is missing', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'LZJI' });
        state.fumen.pages[0].piece = undefined;

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeDefined();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[](L)ZJI' });
        expect(spawnPiece).toHaveBeenCalledWith({
            srs: true,
            piece: Piece.L,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('swapCurrentPieceWithHoldQueue spawns leftmost queue piece preserving hold ' +
        'when current piece is missing', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'S:LZJI' });
        state.fumen.pages[0].piece = undefined;

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeDefined();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[S](L)ZJI' });
        expect(spawnPiece).toHaveBeenCalledWith({
            srs: true,
            piece: Piece.L,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('swapCurrentPieceWithHoldQueue spawns comment current piece without popping next', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: '#Q=[S](T)LZJI' });
        state.fumen.pages[0].piece = undefined;

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeDefined();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[S](T)LZJI' });
        expect(spawnPiece).toHaveBeenCalledWith({
            srs: true,
            piece: Piece.T,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('swapCurrentPieceWithHoldQueue takes the HOLD piece out once NEXT and current are used up', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: '#Q=[T]()' });
        state.fumen.pages[0].piece = undefined;
        expect(isHoldOnlyQueue(state as any)).toBe(true);
        expect(canSwapCurrentPieceWithHoldQueue(state as any)).toBe(true);

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeDefined();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[](T)' });
        expect(spawnPiece).toHaveBeenCalledWith({
            srs: true,
            piece: Piece.T,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('isHoldOnlyQueue is false while a piece or NEXT remains', () => {
        const withNext = makeColdClearState({ commentText: '#Q=[T]()I' });
        withNext.fumen.pages[0].piece = undefined;
        expect(isHoldOnlyQueue(withNext as any)).toBe(false);

        const withPiece = makeColdClearState({ commentText: '#Q=[T]()' });
        withPiece.fumen.pages[0].piece = { type: Piece.O, rotation: Rotation.Spawn, coordinate: { x: 4, y: 20 } };
        expect(isHoldOnlyQueue(withPiece as any)).toBe(false);
    });

    test('swapCurrentPieceWithHoldQueue fails with toast when no current piece and no queue', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'memo' });
        state.fumen.pages[0].piece = undefined;

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeUndefined();
        expect(setCommentText).not.toHaveBeenCalled();
        expect(spawnPiece).not.toHaveBeenCalled();
        expect((global as any).M.toast).toHaveBeenCalledWith(expect.objectContaining({
            html: 'Current piece required',
        }));
    });

    test('returnCurrentPieceToQueue prepends piece to queue and clears piece', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const clearPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, clearPiece } as any);

        const state = makeColdClearState({ commentText: 'S:IOLJ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.returnCurrentPieceToQueue()(state);
        expect(result).toBeDefined();
        expect(clearPiece).toHaveBeenCalled();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[S]()TIOLJ' });
    });

    test('returnCurrentPieceToQueue prepends piece to queue without hold', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const clearPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, clearPiece } as any);

        const state = makeColdClearState({ commentText: 'IOLJ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.returnCurrentPieceToQueue()(state);
        expect(result).toBeDefined();
        expect(clearPiece).toHaveBeenCalled();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[]()TIOLJ' });
    });

    test('returnCurrentPieceToQueue clears comment current when it matches the piece', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const clearPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, clearPiece } as any);

        const state = makeColdClearState({ commentText: '#Q=[](T)IOLJ' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.returnCurrentPieceToQueue()(state);
        expect(result).toBeDefined();
        expect(clearPiece).toHaveBeenCalled();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[]()TIOLJ' });
    });

    test('returnCurrentPieceToQueue clears piece without changing comment when no queue', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const clearPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, clearPiece } as any);

        const state = makeColdClearState({ commentText: 'hello' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        coldClearActions.returnCurrentPieceToQueue()(state);
        expect(clearPiece).toHaveBeenCalled();
        expect(setCommentText).not.toHaveBeenCalled();
    });

    test('returnCurrentPieceToQueue returns undefined when no current piece', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const clearPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, clearPiece } as any);

        const state = makeColdClearState({ commentText: 'IOLJ' });
        state.fumen.pages[0].piece = undefined;

        const result = coldClearActions.returnCurrentPieceToQueue()(state);
        expect(result).toBeUndefined();
        expect(clearPiece).not.toHaveBeenCalled();
        expect(setCommentText).not.toHaveBeenCalled();
    });

    test('startColdClearSearch passes holdAllowed/speculate to init message', () => {
        const state = makeColdClearState({
            commentText: 'IOT',
            holdAllowed: false,
            speculate: false,
        });
        coldClearActions.startColdClearSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.holdAllowed).toBe(false);
        expect(initMsg.speculate).toBe(false);
    });

    test('nextLimit enabled uses requestMove loop for single search', () => {
        const state = makeColdClearState({ commentText: 'T:IOT', nextLimit: 1 });
        const startResult = coldClearActions.startColdClearSearch()(state) as any;
        const runId = startResult.coldClear.runId;

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const firstWrapper = wrapperCtor.mock.results[0].value;
        expect(firstWrapper.requestSequence).not.toHaveBeenCalled();

        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            commentText: 'T:IOT',
            nextLimit: 1,
            treeEnabled: true,
        });
        coldClearActions.onColdClearInitDone({ runId })(runningState);
        expect(firstWrapper.requestMove).toHaveBeenCalledTimes(1);

        coldClearActions.onColdClearMoveResult({
            runId,
            result: { type: 'moveResult', hold: false, piece: 0, rotation: 0, x: 4, y: 0, b2b: true, combo: 2 },
        })(runningState);

        expect(wrapperCtor).toHaveBeenCalledTimes(2);
        const secondWrapper = wrapperCtor.mock.results[1].value;
        const secondInit = secondWrapper.start.mock.calls[0][0];
        expect(secondInit.queue.length).toBe(2);
    });

    test('allows replay INPUT rise pages and passes their immediate incoming rows to Cold Clear', () => {
        const state = attachReplayIncoming(makeColdClearState({
            commentText: 'T:IOT',
            nextLimit: 1,
            flags: { lock: true, mirror: false, rise: true, quiz: false, colorize: true },
        }), 3);
        expect(canStartColdClearSequenceSearch(state)).toBe(true);

        const startResult = coldClearActions.startColdClearSearch()(state) as any;
        const runId = startResult.coldClear.runId;
        const runningState = attachReplayIncoming(makeColdClearState({
            runId, isRunning: true, runType: 'single', commentText: 'T:IOT',
            nextLimit: 1, treeEnabled: true,
            flags: { lock: true, mirror: false, rise: true, quiz: false, colorize: true },
        }), 3);

        coldClearActions.onColdClearInitDone({ runId })(runningState);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        expect(wrapperInstance.requestMove).toHaveBeenCalledWith(3);
    });

    test('keeps ordinary rise pages unsupported without replay INPUT context', () => {
        const state = makeColdClearState({
            commentText: 'T:IOT',
            flags: { lock: true, mirror: false, rise: true, quiz: false, colorize: true },
        });

        expect(canStartColdClearSequenceSearch(state)).toBe(false);
    });

    test('keeps a duplicated replay rise position searchable without sharing incoming state', () => {
        const state = attachReplayIncoming(makeColdClearState({
            commentText: '#Q=[](T)IOT',
            flags: { lock: true, mirror: false, rise: true, quiz: true, colorize: true },
        }), 3);
        const sourceContext = state.fumen.pages[0].internal.inputReplayContext;
        const pages = new Pages(state.fumen.pages);
        pages.duplicatePage(1);
        state.fumen.pages = pages.pages;
        state.fumen.currentIndex = 1;
        state.fumen.maxPage = 2;

        expect(canStartColdClearSequenceSearch(state)).toBe(true);
        const copyContext = state.fumen.pages[1].internal.inputReplayContext;
        expect(copyContext).toEqual(sourceContext);
        expect(copyContext).not.toBe(sourceContext);
        copyContext.garbage.snapshot.queue[0].amount = 0;
        copyContext.stats.pieces = 1;
        expect(sourceContext.garbage.snapshot.queue[0].amount).toBe(3);
        expect(sourceContext.stats.pieces).toBe(0);
    });

    test('nextLimit slices queue for top branch search', () => {
        const state = makeColdClearState({ commentText: 'IOTL', nextLimit: 2 });
        coldClearActions.startColdClearTopThreeSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.queue).toEqual([0, 1, 2]);
    });

    test('nextLimit=0 sends only current piece to top branch search', () => {
        const state = makeColdClearState({ commentText: 'IOTL', nextLimit: 0, holdAllowed: false });
        coldClearActions.startColdClearTopThreeSearch()(state);

        const wrapperCtor = ColdClearWrapper as any as jest.Mock;
        const wrapperInstance = wrapperCtor.mock.results[0].value;
        const initMsg = wrapperInstance.start.mock.calls[0][0];
        expect(initMsg.queue).toEqual([0]);
    });

    test('isColdClearSearchBlockedByHoldQueue only blocks when nextLimit=0 and hold is empty', () => {
        const blocked = makeColdClearState({ commentText: 'I', holdAllowed: true, nextLimit: 0 });
        expect(isColdClearSearchBlockedByHoldQueue(blocked as any)).toBe(true);

        const hasHold = makeColdClearState({ commentText: 'T:I', holdAllowed: true, nextLimit: 0 });
        expect(isColdClearSearchBlockedByHoldQueue(hasHold as any)).toBe(false);

        const otherLimit = makeColdClearState({ commentText: 'I', holdAllowed: true, nextLimit: 1 });
        expect(isColdClearSearchBlockedByHoldQueue(otherLimit as any)).toBe(false);
    });

    test('single result comment reflects b2b/combo metadata', () => {
        const state = makeColdClearState({ commentText: 'IOT' });
        const startResult = coldClearActions.startColdClearSearch()(state) as any;
        const runId = startResult.coldClear.runId;
        const runningState = makeColdClearState({
            runId,
            isRunning: true,
            runType: 'single',
            commentText: 'IOT',
            treeEnabled: true,
        });

        const nextState = coldClearActions.onColdClearMoveResult({
            runId,
            result: {
                type: 'moveResult',
                hold: false,
                piece: 0,
                rotation: 0,
                x: 4,
                y: 0,
                score: 12.3,
                b2b: true,
                combo: 3,
            },
        })(runningState) as any;

        expect(nextState.coldClear.progress.current).toBe(1);
    });

    test('start operation auto-commits queue preview once', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText } as any);

        const state = makeColdClearState({
            commentText: 'IOT',
            queuePreview: { pageIndex: 0, text: 'T:IO' },
        });
        coldClearActions.startColdClearSearch()(state);
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: 'T:IO' });
    });

    test('canSwapCurrentPieceWithHoldQueue is independent from AI holdAllowed setting', () => {
        const enabledState = makeColdClearState({ commentText: 'IOT', holdAllowed: false });
        expect(canSwapCurrentPieceWithHoldQueue(enabledState as any)).toBe(true);

        const noQueueState = makeColdClearState({ commentText: 'memo', holdAllowed: false });
        expect(canSwapCurrentPieceWithHoldQueue(noQueueState as any)).toBe(false);
    });

    test('swapCurrentPieceWithHoldQueue works while AI holdAllowed is false', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const spawnPiece = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, spawnPiece } as any);

        const state = makeColdClearState({ commentText: 'S:LZJI', holdAllowed: false });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.swapCurrentPieceWithHoldQueue()(state);
        expect(result).toBeDefined();
        expect(setCommentText).toHaveBeenCalledWith({ pageIndex: 0, text: '#Q=[T](S)LZJI' });
        expect(spawnPiece).toHaveBeenCalledWith({
            piece: Piece.S,
            srs: true,
            historyBoundary: false,
            spawnRotationApplies: true,
        });
    });

    test('seedQueuePreviewFromSpawnedPiece sets spawned piece as current in preview', () => {
        const state = makeColdClearState({ commentText: '#Q=[S]()IOL' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        const result = coldClearActions.seedQueuePreviewFromSpawnedPiece()(state) as any;
        expect(result).toBeDefined();
        expect(result.coldClear.queuePreview).toEqual({
            pageIndex: 0,
            text: '#Q=[S](T)IOL',
            seeded: true,
        });

        // Unedited seeded preview is discarded on commit without mutating the page comment
        const seededState = {
            ...state,
            coldClear: {
                ...state.coldClear,
                queuePreview: result.coldClear.queuePreview,
            },
        };
        const committed = coldClearActions.commitColdClearQueueComment()(seededState) as any;
        expect(committed?.coldClear?.queuePreview).toBeNull();
    });

    test('seedQueuePreviewFromSpawnedPiece does nothing when current already matches', () => {
        const state = makeColdClearState({ commentText: '#Q=[S](T)IOL' });
        state.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };

        expect(coldClearActions.seedQueuePreviewFromSpawnedPiece()(state)).toBeUndefined();
    });

    test('seedQueuePreviewFromSpawnedPiece does nothing without spawned piece or queue comment', () => {
        const noPieceState = makeColdClearState({ commentText: '#Q=[S]()IOL' });
        expect(coldClearActions.seedQueuePreviewFromSpawnedPiece()(noPieceState)).toBeUndefined();

        const nonQueueState = makeColdClearState({ commentText: 'memo' });
        nonQueueState.fumen.pages[0].piece = {
            type: Piece.T,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 0 },
        };
        expect(coldClearActions.seedQueuePreviewFromSpawnedPiece()(nonQueueState)).toBeUndefined();
    });

    test('promoteQueueNextToCurrent pulls the NEXT head into an empty current and spawns it', () => {
        const registerHistoryTask = jest.fn().mockReturnValue(() => ({}));
        const reopenCurrentPage = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ registerHistoryTask, reopenCurrentPage } as any);

        const state = makeColdClearState({ commentText: '#Q=[S]()IOL' });
        const result = coldClearActions.promoteQueueNextToCurrent()(state) as any;

        expect(result.coldClear.queuePreview.text).toBe('#Q=[S](I)OL');
        expect(state.fumen.pages[0].piece?.type).toBe(Piece.I);
        expect(registerHistoryTask).toHaveBeenCalled();
    });

    test('promoteQueueNextToCurrent does nothing when current is set or NEXT is empty', () => {
        expect(coldClearActions.promoteQueueNextToCurrent()(
            makeColdClearState({ commentText: '#Q=[S](T)IOL' }))).toBeUndefined();
        expect(coldClearActions.promoteQueueNextToCurrent()(
            makeColdClearState({ commentText: '#Q=[S]()' }))).toBeUndefined();
        expect(coldClearActions.promoteQueueNextToCurrent()(
            makeColdClearState({ commentText: 'memo' }))).toBeUndefined();
    });

    test('queue current preview respawns a different piece and merges comment history', () => {
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const registerHistoryTask = jest.fn().mockReturnValue(() => ({}));
        const reopenCurrentPage = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ setCommentText, registerHistoryTask, reopenCurrentPage } as any);
        const state = makeColdClearState({ commentText: '#Q=[Z](S)LI' });
        state.fumen.pages[0].piece = {
            type: Piece.S,
            rotation: Rotation.Right,
            coordinate: { x: 3, y: 4 },
        };

        const result = coldClearActions.previewColdClearQueueComment({
            hold: Piece.Z,
            current: Piece.O,
            queue: [Piece.L, Piece.I],
            b2b: false,
            combo: 0,
            syncCurrentPiece: true,
        })(state) as any;

        expect(state.fumen.pages[0].piece).toEqual({
            type: Piece.O,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        });
        expect(registerHistoryTask).toHaveBeenCalledTimes(1);
        expect(reopenCurrentPage).toHaveBeenCalledTimes(1);
        const historyKey = result.coldClear.queuePreview.historyKey;
        expect(historyKey).toBe(registerHistoryTask.mock.calls[0][0].task.key);

        const previewState = {
            ...state,
            coldClear: result.coldClear,
        } as any;
        coldClearActions.commitColdClearQueueComment()(previewState);
        expect(setCommentText).toHaveBeenCalledWith({
            pageIndex: 0,
            text: '#Q=[Z](O)LI',
            mergeKey: historyKey,
        });
    });

    test('queue current preview preserves position when the piece type already matches', () => {
        const registerHistoryTask = jest.fn().mockReturnValue(() => ({}));
        const reopenCurrentPage = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ registerHistoryTask, reopenCurrentPage } as any);
        const state = makeColdClearState({ commentText: '#Q=[Z](S)LI' });
        const move = {
            type: Piece.S,
            rotation: Rotation.Right,
            coordinate: { x: 3, y: 4 },
        };
        state.fumen.pages[0].piece = move;

        const result = coldClearActions.previewColdClearQueueComment({
            hold: Piece.Z,
            current: Piece.S,
            queue: [Piece.L, Piece.I],
            b2b: false,
            combo: 0,
            syncCurrentPiece: true,
        })(state);

        expect(result).toBeUndefined();
        expect(state.fumen.pages[0].piece).toBe(move);
        expect(registerHistoryTask).not.toHaveBeenCalled();
        expect(reopenCurrentPage).not.toHaveBeenCalled();
    });

    test('queue current preview clears the spawned piece', () => {
        const registerHistoryTask = jest.fn().mockReturnValue(() => ({}));
        const reopenCurrentPage = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({ registerHistoryTask, reopenCurrentPage } as any);
        const state = makeColdClearState({ commentText: '#Q=[Z](S)LI' });
        state.fumen.pages[0].piece = {
            type: Piece.S,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        };

        const result = coldClearActions.previewColdClearQueueComment({
            hold: Piece.Z,
            current: null,
            queue: [Piece.L, Piece.I],
            b2b: false,
            combo: 0,
            syncCurrentPiece: true,
        })(state) as any;

        expect(state.fumen.pages[0].piece).toBeUndefined();
        expect(result.coldClear.queuePreview.text).toBe('#Q=[Z]()LI');
        expect(registerHistoryTask).toHaveBeenCalledTimes(1);
        expect(reopenCurrentPage).toHaveBeenCalledTimes(1);
    });

    test('AI appends a bag without changing the page, B2B level or Combo', () => {
        const commentText = 'b2b=3 | combo=2 | #Q=[S](T)I';
        const state = makeColdClearState({ commentText });
        state.modal.coldClearMenu = true;
        const edit = coldClearActions.appendColdClearOneBagToComment()(state);
        const queue = resolveCurrentColdClearMenuQueueState({ ...state, ...edit } as any);
        expect(queue).toMatchObject({ current: Piece.T, hold: Piece.S, b2bLevel: 3, combo: 2 });
        expect(queue?.queue).toHaveLength(8);
        expect(state.fumen.pages[0].comment.text).toBe(commentText);
    });

    test('AI keeps a spawned piece unchanged while searching a different draft CURRENT', () => {
        const state = makeColdClearState({ commentText: '#Q=[](I)OS' });
        state.modal.coldClearMenu = true;
        state.fumen.pages[0].piece = {
            type: Piece.I, rotation: Rotation.Spawn, coordinate: { x: 4, y: 18 },
        };
        const edit = coldClearActions.setSolverQueueDraft({
            current: Piece.T, hold: null, queue: [Piece.O, Piece.S], b2b: false, combo: 0,
        })(state);
        expect(canStartColdClearSequenceSearch({ ...state, ...edit } as any)).toBe(true);
        expect(state.fumen.pages[0].piece.type).toBe(Piece.I);
        expect(state.fumen.pages[0].comment.text).toBe('#Q=[](I)OS');
    });

    test('AI inherits a placed piece from the start of a raw queue without consuming it twice', () => {
        const state = makeColdClearState({ commentText: 'TIOLJSZ' });
        state.modal.coldClearMenu = true;
        state.fumen.pages[0].piece = {
            type: Piece.T, rotation: Rotation.Spawn, coordinate: { x: 4, y: 0 },
        };
        expect(resolveCurrentColdClearMenuQueueState(state)).toMatchObject({
            current: Piece.T, queue: [Piece.I, Piece.O, Piece.L, Piece.J, Piece.S, Piece.Z],
        });
        expect(state.fumen.pages[0].comment.text).toBe('TIOLJSZ');
    });

    test('AI uses a local queue for a normal comment and keeps the editor unchanged', () => {
        const state = {
            ...makeColdClearState({ commentText: 'original note' }), modal: { coldClearMenu: true },
        } as any;
        expect(resolveCurrentColdClearMenuQueueState(state)).toMatchObject({ current: null, queue: [] });
        const edited = { ...state, ...coldClearActions.setSolverQueueDraft({
            current: Piece.T, hold: Piece.Z, queue: [Piece.I], b2b: 3, combo: 2,
        })(state) };
        expect(edited.coldClear.queuePreview).toBeNull();
        expect(resolveCurrentColdClearMenuQueueState(edited)).toMatchObject({
            current: Piece.T, hold: Piece.Z, queue: [Piece.I], b2bLevel: 3, combo: 2,
        });
        expect(resolveCurrentColdClearMenuQueueState({ ...edited, modal: {} })).toBeNull();
        expect(state.fumen.pages[0].comment.text).toBe('original note');
        state.fumen.pages[0].comment.text = '#Q=[](O)S';
        expect(resolveCurrentColdClearMenuQueueState(edited)).toMatchObject({ current: Piece.O, queue: [Piece.S] });
    });

    test('opening the AI tab shows a valid comment queue in Slots instead of the Pattern box', () => {
        const withPattern = (commentText: string, patternPageIndex: number | null = null) => {
            const state = makeColdClearState({ commentText }) as any;
            state.coldClear = { patternPageIndex, ...state.coldClear, queueFormat: 'pattern' };
            return state;
        };

        expect((showCommentQueueOnOpen(withPattern('#Q=[S](T)I')) as any).coldClear.queueFormat).toBe('slots');
        expect(showCommentQueueOnOpen(withPattern(''))).toBeUndefined();
        expect(showCommentQueueOnOpen(withPattern('original note'))).toBeUndefined();
        // Picked on this page: the user wants the pattern
        expect(showCommentQueueOnOpen(withPattern('#Q=[S](T)I', 0))).toBeUndefined();
        const running = withPattern('#Q=[S](T)I');
        running.coldClear.isRunning = true;
        expect(showCommentQueueOnOpen(running)).toBeUndefined();
    });

    test('picking the Pattern notation remembers its page', () => {
        const state = makeColdClearState({ commentText: '#Q=[S](T)I' }) as any;
        const picked = coldClearActions.setColdClearQueueFormat({ format: 'pattern' })(state) as any;
        expect(picked.coldClear).toMatchObject({ queueFormat: 'pattern', patternPageIndex: 0 });
    });

    test('resolveCurrentColdClearMenuQueueState returns editable empty state for empty comment', () => {
        const state = makeColdClearState({ commentText: '' });
        expect(resolveCurrentColdClearMenuQueueState(state as any)).toEqual({
            pageIndex: 0,
            hold: null,
            current: null,
            queue: [],
            b2b: false,
            b2bLevel: 0,
            combo: 0,
            score: null,
        });
    });

    test('applyQuizQueueToCurrentPage spawns current piece and keeps pieceAction as drag', () => {
        const registerHistoryTask = jest.fn().mockReturnValue(() => ({}));
        const reopenCurrentPage = jest.fn().mockReturnValue(() => ({}));
        const setCommentText = jest.fn().mockReturnValue(() => ({}));
        const changePieceAction = jest.fn().mockReturnValue(() => ({}));
        initColdClearActions({
            registerHistoryTask,
            reopenCurrentPage,
            setCommentText,
            changePieceAction,
        } as any);
        const state = makeColdClearState({ commentText: '' });
        state.editorUi = { primaryTool: 'piece', pieceLayout: 'play', pieceAction: 'spawn', lastMino: Piece.T };

        const result = coldClearActions.applyQuizQueueToCurrentPage({
            hold: Piece.S,
            current: Piece.J,
            queue: [Piece.I, Piece.O],
        })(state) as any;

        expect(state.fumen.pages[0].piece).toEqual({
            type: Piece.J,
            rotation: Rotation.Spawn,
            coordinate: { x: 4, y: 20 },
        });
        expect(setCommentText).toHaveBeenCalledWith(expect.objectContaining({
            pageIndex: 0,
            text: '#Q=[S](J)IO',
        }));
        expect(result.editorUi.pieceAction).toBe('drag');
        expect(result.editorUi.lastMino).toBe(Piece.J);
    });

    test('applyQuizQueueToCurrentPage protects a non-queue memo comment and opens Queue tab instead', () => {
        const setCommentText = jest.fn();
        const openInputWindow = jest.fn();
        initColdClearActions({ setCommentText, openInputWindow } as any);
        const state = makeColdClearState({ commentText: 'TD Attack memo' });

        const result = coldClearActions.applyQuizQueueToCurrentPage({
            hold: null,
            current: Piece.J,
            queue: [Piece.I, Piece.O],
        })(state);

        expect(result).toBeUndefined();
        expect(setCommentText).not.toHaveBeenCalled();
        expect(openInputWindow).toHaveBeenCalledWith({ tab: 'queue', focus: 'next' });
    });

    test('applyQuizQueueToCurrentPage does nothing while Cold Clear is running', () => {
        const setCommentText = jest.fn();
        initColdClearActions({ setCommentText } as any);
        const state = makeColdClearState({ isRunning: true, commentText: '' });

        const result = coldClearActions.applyQuizQueueToCurrentPage({
            hold: null,
            current: Piece.J,
            queue: [Piece.I, Piece.O],
        })(state);

        expect(result).toBeUndefined();
        expect(setCommentText).not.toHaveBeenCalled();
    });
});

describe('coldClearActions stale activeNodeId (tree data present but disabled)', () => {
    beforeEach(() => {
        resetForTesting();
        jest.clearAllMocks();
    });

    afterEach(() => {
        resetForTesting();
    });

    const flags = { lock: true, mirror: false, rise: false, quiz: false, colorize: true };

    // ツリー無効化中はopenPageがactiveNodeIdを更新しない期間があるため、
    // activeNodeIdがページ0のまま・表示はページ1という食い違い状態を再現する
    const makeStaleActiveNodeState = () => {
        const state = makeColdClearState({ commentText: '' });
        const initialField = new Field({});
        state.fumen.pages = [
            {
                flags: { ...flags },
                field: { obj: initialField.copy() },
                piece: undefined,
                comment: { text: '' },
                index: 0,
            },
            {
                flags: { ...flags },
                field: { obj: initialField.copy() },
                piece: undefined,
                comment: { text: 'TIOLJSZ' },
                index: 1,
            },
        ];
        state.fumen.maxPage = 2;
        state.fumen.currentIndex = 1;
        state.tree = {
            enabled: false,
            nodes: [
                { id: 'root', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
                { id: 'n0', parentId: 'root', pageIndex: 0, childrenIds: ['n1'] },
                { id: 'n1', parentId: 'n0', pageIndex: 1, childrenIds: [] },
            ],
            rootId: 'root',
            activeNodeId: 'n0',
        };
        return state;
    };

    test('canStartColdClearSequenceSearch follows the current page, not the stale node', () => {
        const state = makeStaleActiveNodeState();
        expect(canStartColdClearSequenceSearch(state as any)).toBe(true);
    });

    test('startColdClearSearch targets the node of the current page', () => {
        const state = makeStaleActiveNodeState();
        const result = coldClearActions.startColdClearSearch()(state) as any;
        expect(result).toBeDefined();
        expect(result.coldClear.isRunning).toBe(true);
        expect(result.coldClear.targetNodeId).toBe('n1');
        expect(result.tree).toBeUndefined();
    });

    test('active node is still used when it matches the current page', () => {
        const state = makeStaleActiveNodeState();
        state.tree.activeNodeId = 'n1';
        const result = coldClearActions.startColdClearSearch()(state) as any;
        expect(result).toBeDefined();
        expect(result.coldClear.targetNodeId).toBe('n1');
    });
});
