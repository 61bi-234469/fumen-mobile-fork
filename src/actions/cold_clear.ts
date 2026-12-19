import { FieldConstants, Piece, Screens, isMinoPiece } from '../lib/enums';
import type { action } from '../actions';
import type { TreeOperationActions } from './tree_operations';
import { NextState, sequence } from './commons';
import { ColdClearResult, InputGuideUnavailableReason, State } from '../states';
import { Page, Move } from '../lib/fumen/types';
import { Field } from '../lib/fumen/field';
import { Quiz } from '../lib/fumen/quiz';
import { isQuizCommentResult, PageFieldOperation, Pages } from '../lib/pages';
import { createSpawnMove } from '../lib/piece';
import {
    formatQuizQueueText,
    hasAnyQueuePiece,
    parseExplicitQuizQueueInput,
} from '../lib/piece_queue';
import {
    parseQueueStateComment,
    buildQueueComment,
    buildQueueStateComment,
    isHoldOnlyQueue as isHoldOnlyQueueState,
} from '../lib/cold_clear/queueParser';
import { withSevenBagGrayDisplay, withSevenBagGrayProgress } from '../lib/comment_metadata';
import { fieldToCC, fieldToCells } from '../lib/cold_clear/fieldConverter';
import {
    CCInitMessage,
    CCMove,
    CCMoveResult,
    CC_HOLD_NONE,
    PIECE_TO_CC,
    WorkerResponse,
} from '../lib/cold_clear/types';
import {
    ccMoveToMove,
    findExactPlacedResult,
    findPlacedIndexByKey,
    toOccupiedCellKey,
} from '../lib/cold_clear/move_match';
import { ColdClearWrapper } from '../lib/cold_clear/ColdClearWrapper';
import {
    buildReplayGuidePosition,
    normalizeAnalysisThinkMs,
    ReplayGuideSkipReason,
} from '../lib/cold_clear/replay_analysis';
import { getReplaySelfVisual, getReplaySelfVisualConfirmedIndex, getSelfPlayerRound } from './replay_selectors';
import {
    COLD_CLEAR_THINK_MS_DEFAULT,
    COLD_CLEAR_THINK_MS_PRESETS as SHARED_COLD_CLEAR_THINK_MS_PRESETS,
} from '../lib/cold_clear/think_time';
import { i18n } from '../locales/keys';
import { showToast } from '../lib/toast';
import { aiEngineDisplayName } from '../lib/ai_engine_label';
import {
    createTreeFromPages,
    ensureVirtualRoot,
    findNode,
    findNodeByPageIndex,
    isVirtualNode,
} from '../lib/fumen/tree_utils';
import { TreeNodeId } from '../lib/fumen/tree_types';
import type { ScreenActions } from './screen';
import type { CommentActions } from './comment';
import type { FieldEditorActions } from './field_editor';
import type { EditorInteractionActions } from './editor_interaction';
import type { MementoActions } from './memento';
import type { PageActions } from './pages';
import type { InputWindowActions } from './input_window';
import { persistViewSettings } from './view_settings';
import { toPrimitivePage, toSinglePageTask } from '../history_task';
import { inputGarbageView } from '../lib/input_replay';
import {
    AiEngineId,
    aiEngineCapabilities,
    isAiEngineId,
    nextAiEngine,
    resolveAiEngine,
} from '../lib/ai_engine';
import { normalizeSoldSlearBudgetId, SoldSlearBudgetId } from '../lib/sold_slear/budget';
import { normalizeSolverQueueFormat, SolverQueueFormat } from '../lib/solver_queue';
import { advanceF14Chain, toF14Spin } from '../lib/sold_slear/chain';
import { analysisScoresOf } from '../lib/sold_slear/convert';

declare const M: any;

type RunType = ColdClearResult['kind'];

interface SessionBase {
    runId: number;
    runType: RunType;
    targetPageIndex: number;
    engine: AiEngineId;
    wrapper: ColdClearWrapper;
    weightsPreset: number;
    thinkMs: number;
    soldSlearBudget: SoldSlearBudgetId;
    queueSuffix?: string;
    initDone: boolean;
    incoming: number;
    // S2 の B2B レベル。Sold Slear は結果を返さないため、手ごとにアプリ側で進める
    b2bLevel: number;
}

interface SingleRunSession extends SessionBase {
    runType: 'single';
    resultPages: Page[];
    field: Field;
    hold: Piece | null;
    current: Piece;
    queue: Piece[];
    b2b: boolean;
    combo: number;
    totalMoves: number;
    holdAllowed: boolean;
    speculate: boolean;
    nextLimit: number | null;
    colorize: boolean;
}

interface Top3RunSession extends SessionBase {
    runType: 'top3';
    field: Field;
    hold: Piece | null;
    current: Piece;
    queue: Piece[];
    b2b: boolean;
    combo: number;
    topBranchCount: number;
    holdAllowed: boolean;
    speculate: boolean;
    colorize: boolean;
}

interface PlacedRunSession extends SessionBase {
    runType: 'placed';
    placedPiece: Move;
    field: Field;
    initialThinkMs: number;
    thinkMs: number;
    requestedCandidateCount: number;
    retryCount: number;
    hold: Piece | null;
    current: Piece;
    queue: Piece[];
    b2b: boolean;
    combo: number;
    holdAllowed: boolean;
    speculate: boolean;
    nextLimit: number | null;
}

type RunSession = SingleRunSession | Top3RunSession | PlacedRunSession;

interface InputGuideSession {
    runId: number;
    engine: AiEngineId;
    positionKey: string;
    wrapper: ColdClearWrapper;
    incoming: number;
    initTimeoutId: ReturnType<typeof setTimeout>;
}

type ColdClearRuntimeActions = ColdClearActions
    & Pick<TreeOperationActions, 'addColdClearBranches'>
    & Pick<ScreenActions, 'changeToTreeViewScreen' | 'changeToDrawerScreen' | 'changeToDrawingToolMode'>
    & Pick<CommentActions, 'setCommentText'>
    & Pick<FieldEditorActions, 'spawnPiece' | 'clearPiece'>
    & Pick<EditorInteractionActions, 'changePieceAction'>
    & Pick<MementoActions, 'registerHistoryTask'>
    & Pick<PageActions, 'reopenCurrentPage'>
    & Pick<InputWindowActions, 'openInputWindow'>;

let currentSession: RunSession | null = null;
let inputGuideSession: InputGuideSession | null = null;

const INIT_TIMEOUT_MS = 10000;
export const COLD_CLEAR_TOP_BRANCH_COUNT_DEFAULT = 5;
export const COLD_CLEAR_TOP_BRANCH_COUNT_MIN = 1;
export const COLD_CLEAR_TOP_BRANCH_COUNT_MAX = 20;
export const COLD_CLEAR_NEXT_LIMIT_MIN = 0;
export const COLD_CLEAR_NEXT_LIMIT_MAX = 30;
export const COLD_CLEAR_NEXT_LIMIT_DEFAULT = 5;
export const COLD_CLEAR_THINK_MS_PRESETS = SHARED_COLD_CLEAR_THINK_MS_PRESETS;
const PLACED_SCORE_MAX_THINK_MS_MULTIPLIER = 8;
const PLACED_SCORE_INITIAL_CANDIDATE_COUNT = 5000;
const PLACED_SCORE_MAX_CANDIDATE_COUNT = 20000;
const PLACED_SCORE_MAX_RETRY = 1;
const MAX_PRINTABLE_SCORE = 1000000;
const OUTSIDE_TOP_CANDIDATES_COMMENT_PREFIX = 'outsideTop';
const SCORE_SEGMENT_REGEX = /^score=(-?(?:0|[1-9]\d*)\.\d{2})$/;
const ONE_BAG_PIECES: Piece[] = [Piece.I, Piece.O, Piece.T, Piece.J, Piece.L, Piece.S, Piece.Z];

// Action reference (set after Hyperapp mounts)
let appActions: ColdClearRuntimeActions | null = null;

export const initColdClearActions = (actions: ColdClearRuntimeActions) => {
    appActions = actions;
};

export interface ColdClearActions {
    startColdClearSearch: () => action;
    startColdClearTopThreeSearch: () => action;
    selectColdClearMode: (data: { mode: RunType }) => action;
    setColdClearTopBranchCount: (data: { count: number; persist?: boolean }) => action;
    setColdClearHoldAllowed: (data: { holdAllowed: boolean; persist?: boolean }) => action;
    setColdClearSpeculate: (data: { speculate: boolean; persist?: boolean }) => action;
    setColdClearNextLimit: (data: { nextLimit: number | null; persist?: boolean }) => action;
    setColdClearWeightsPreset: (data: { weightsPreset: number; persist?: boolean }) => action;
    setColdClearThinkMs: (data: { thinkMs: number; persist?: boolean }) => action;
    setColdClearQueueFormat: (data: { format: SolverQueueFormat }) => action;
    setColdClearPatternText: (data: { text: string }) => action;
    setAiEngine: (data: { engine: string; persist?: boolean }) => action;
    toggleAiEngine: () => action;
    toggleAiEngineWithToast: () => action;
    setSoldSlearBudget: (data: { budget: string; persist?: boolean }) => action;
    evaluatePlacedSpawnMinoScore: () => action;
    appendColdClearOneBagToComment: () => action;
    toggleInfinitePieceQueue: () => action;
    applyInfinitePieceQueueMode: (data: { enabled: boolean }) => action;
    swapCurrentPieceWithHoldQueue: () => action;
    returnCurrentPieceToQueue: () => action;
    setSolverQueueDraft: (data: {
        hold: Piece | null; current: Piece | null; queue: Piece[];
        b2b: boolean | number; combo: number; suffix?: string;
    }) => action;
    previewColdClearQueueComment: (data: {
        hold: Piece | null;
        current: Piece | null;
        queue: Piece[];
        b2b: boolean | number;
        combo: number;
        suffix?: string;
        syncCurrentPiece?: boolean;
    }) => action;
    applyQuizQueueToCurrentPage: (data: {
        hold: Piece | null;
        current: Piece | null;
        queue: Piece[];
        b2bLevel?: number;
        combo?: number;
        suffix?: string;
    }) => action;
    pasteQuizQueueFromClipboard: () => action;
    seedQueuePreviewFromSpawnedPiece: () => action;
    promoteQueueNextToCurrent: () => action;
    commitColdClearQueueComment: () => action;
    clearCommentForColdClearQueue: () => action;
    stopColdClearSearch: () => action;
    viewColdClearPage: (data: { index: number }) => action;
    selectColdClearBranches: (data: { index?: number, selected: boolean }) => action;
    dismissColdClearResult: () => action;
    toggleColdClearResultSetup: () => action;
    importColdClearResult: () => action;
    onColdClearMoveResult: (data: { runId: number, result: CCMoveResult }) => action;
    onColdClearTopMovesResult: (data: { runId: number, results: CCMove[] }) => action;
    onColdClearInitDone: (data: { runId: number }) => action;
    onColdClearError: (data: { runId: number, error: string }) => action;
    onColdClearNoMove: (data: { runId: number }) => action;
    onColdClearSequenceDone: (data: { runId: number }) => action;
    coldClearFinishSearch: (runId: number) => action;
    toggleInputAiGuide: () => action;
    setInputAiGuideEnabled: (data: { enabled: boolean; persist?: boolean }) => action;
    syncInputAiGuide: () => action;
    cancelInputAiGuide: () => action;
    onInputAiGuideInitDone: (data: { runId: number }) => action;
    onInputAiGuideMoveResult: (data: { runId: number; result: CCMoveResult }) => action;
    onInputAiGuideUnavailable: (data: { runId: number }) => action;
}

let nextRunId = 1;
let nextInputGuideRunId = 1;

const normalizeTopBranchCount = (count: number): number => {
    if (!Number.isFinite(count)) {
        return COLD_CLEAR_TOP_BRANCH_COUNT_DEFAULT;
    }
    const normalizedCount = Math.floor(count);
    return Math.max(COLD_CLEAR_TOP_BRANCH_COUNT_MIN, Math.min(COLD_CLEAR_TOP_BRANCH_COUNT_MAX, normalizedCount));
};

const normalizeCombo = (combo: number | undefined): number => {
    if (typeof combo !== 'number' || !Number.isFinite(combo)) {
        return 0;
    }
    return Math.max(0, Math.floor(combo));
};

const normalizeNextLimit = (nextLimit: number | null): number | null => {
    if (nextLimit === null) {
        return null;
    }
    if (!Number.isFinite(nextLimit)) {
        return null;
    }
    const normalized = Math.floor(nextLimit);
    if (normalized < COLD_CLEAR_NEXT_LIMIT_MIN || COLD_CLEAR_NEXT_LIMIT_MAX < normalized) {
        return null;
    }
    return normalized;
};

// 探索に実際に使う設定。エンジンが持たない設定（Sold Slear の HOLD 可否・推測・重みプリセット）は
// UI に出さないため、保存済みの Cold Clear 用の値がここへ漏れないようにする。
export interface EffectiveAiSettings {
    engine: AiEngineId;
    holdAllowed: boolean;
    speculate: boolean;
    weightsPreset: number;
    nextLimit: number | null;
    thinkMs: number;
    soldSlearBudget: SoldSlearBudgetId;
}

export const effectiveAiSettings = (state: Readonly<State>): EffectiveAiSettings => {
    const engine = resolveAiEngine(state.coldClear.engine);
    const soldSlearBudget = normalizeSoldSlearBudgetId(state.coldClear.soldSlearBudget);
    if (engine === 'soldSlear') {
        const minNext = aiEngineCapabilities(engine).minNext;
        const nextLimit = state.coldClear.nextLimit;
        return {
            engine,
            soldSlearBudget,
            holdAllowed: true,
            speculate: true,
            weightsPreset: 0,
            nextLimit: nextLimit === null ? null : Math.max(minNext, nextLimit),
            thinkMs: state.coldClear.thinkMs,
        };
    }
    return {
        engine,
        soldSlearBudget,
        holdAllowed: state.coldClear.holdAllowed,
        speculate: state.coldClear.speculate,
        weightsPreset: state.coldClear.weightsPreset,
        nextLimit: state.coldClear.nextLimit,
        thinkMs: state.coldClear.thinkMs,
    };
};

// Sold Slear だけが読む init / 解析メッセージの追加フィールド。Cold Clear には付けない。
const soldSlearMessageFields = (
    engine: AiEngineId, field: Field, b2bLevel: number, budget: SoldSlearBudgetId,
): Partial<CCInitMessage> => (
    engine === 'soldSlear'
        ? { b2bLevel, fieldCells: fieldToCells(field), soldSlearBudget: budget }
        : {}
);

const countFilledLines = (field: Field): number => {
    let lines = 0;
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        let filled = true;
        for (let x = 0; x < FieldConstants.Width; x += 1) {
            if (field.get(x, y) === Piece.Empty) {
                filled = false;
                break;
            }
        }
        if (filled) {
            lines += 1;
        }
    }
    return lines;
};

const isFieldEmpty = (field: Field): boolean => {
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        for (let x = 0; x < FieldConstants.Width; x += 1) {
            if (field.get(x, y) !== Piece.Empty) {
                return false;
            }
        }
    }
    return true;
};

const saveColdClearViewSettings = (
    state: Readonly<State>,
    overrides?: Partial<{
        topBranchCount: number;
        holdAllowed: boolean;
        speculate: boolean;
        nextLimit: number | null;
        weightsPreset: number;
        thinkMs: number;
    }>,
) => {
    persistViewSettings(state, {
        coldClearTopBranchCount: overrides?.topBranchCount,
        coldClearHoldAllowed: overrides?.holdAllowed,
        coldClearSpeculate: overrides?.speculate,
        coldClearNextLimit: overrides?.nextLimit,
        coldClearWeightsPreset: overrides?.weightsPreset,
        coldClearThinkMs: overrides?.thinkMs,
    });
};

const idleInputGuide = (state: Readonly<State>): State['coldClear']['inputGuide'] => ({
    ...(state.coldClear.inputGuide ?? {
        enabled: false,
        runId: 0,
    }),
    status: 'idle',
    reason: undefined,
    positionKey: null,
    move: null,
    usedHold: false,
});

// Replay では自陣（左側）の表示局面に同じガイドを重ねる。
const isReplayInputGuideMode = (state: Readonly<State>): boolean => (
    state.mode.screen === Screens.Replay && state.replay.phase === 'playing'
);

const isInputGuideMode = (state: Readonly<State>): boolean => (
    (state.mode.screen === Screens.Editor
        && state.editorUi.primaryTool === 'piece'
        && state.editorUi.pieceLayout === 'play')
    || isReplayInputGuideMode(state)
);

const terminateInputGuideSession = () => {
    if (inputGuideSession === null) {
        return;
    }
    clearTimeout(inputGuideSession.initTimeoutId);
    inputGuideSession.wrapper.terminate();
    inputGuideSession = null;
};

// リプレイ AI 解析の開始時に呼ぶ。描画後の同期を待たずにガイドの Worker を止め、2 本同時に回さない。
// 状態は次の syncInputAiGuide が idle へ戻す（遅れて届いた応答は runId が合わず捨てられる）。
export const stopInputAiGuideSession = () => {
    terminateInputGuideSession();
};

const clearQueuePreviewIfNeeded = (state: Readonly<State>): NextState => {
    if (!state.coldClear.queuePreview) {
        return undefined;
    }
    return {
        coldClear: {
            ...state.coldClear,
            queuePreview: null,
        },
    };
};

function terminateSession(session: RunSession) {
    session.wrapper.terminate();
}

const getTreeForState = (state: Readonly<State>) => {
    if (state.tree.nodes.length > 0 && state.tree.rootId) {
        return ensureVirtualRoot({
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 2,
        });
    }
    return createTreeFromPages(state.fumen.pages);
};

const resolveTargetNode = (
    state: Readonly<State>,
    tree = getTreeForState(state),
): { nodeId: TreeNodeId; pageIndex: number } | null => {

    // activeNodeIdはツリー無効中のページ移動に追従しないことがあるため、
    // 現在表示中のページと一致する場合のみ信頼する
    if (state.tree.activeNodeId) {
        const activeNode = findNode(tree, state.tree.activeNodeId);
        if (activeNode && !isVirtualNode(activeNode)
            && activeNode.pageIndex === state.fumen.currentIndex) {
            return { nodeId: activeNode.id, pageIndex: activeNode.pageIndex };
        }
    }

    const fallbackNode = findNodeByPageIndex(tree, state.fumen.currentIndex);
    if (!fallbackNode || isVirtualNode(fallbackNode)) {
        return null;
    }

    return { nodeId: fallbackNode.id, pageIndex: fallbackNode.pageIndex };
};

const isPageSupported = (page?: Page): page is Page => {
    if (!page) {
        return false;
    }
    return page.flags.lock && !page.flags.mirror
        && (!page.flags.rise || page.internal?.inputReplayContext !== undefined);
};

const incomingForPage = (page: Page): number => {
    const context = page.internal?.inputReplayContext;
    return context === undefined ? 0 : inputGarbageView(context).nextTankRows.length;
};

type CommentResolutionError = 'invalidQuizChain' | 'emptyComment';

type CommentResolution = {
    text: string | null;
    kind: 'ok' | CommentResolutionError;
};

const resolveCommentFromPage = (pages: Page[], pageIndex: number): CommentResolution => {
    if (!pages[pageIndex]) {
        return { text: null, kind: 'emptyComment' };
    }

    // Quizページのrefコメントは操作リプレイ後の文字列に解決されるため、Pages経由で取得する
    try {
        const comment = new Pages(pages).getComment(pageIndex);
        const text = isQuizCommentResult(comment) ? comment.quiz : comment.text;
        return text === '' ? { text, kind: 'emptyComment' } : { text, kind: 'ok' };
    } catch (e) {
        // Keep an invalid quiz chain distinct from a genuinely empty comment.
        return { text: null, kind: 'invalidQuizChain' };
    }
};

const resolveCommentTextFromPage = (pages: Page[], pageIndex: number): string | null => {
    return resolveCommentFromPage(pages, pageIndex).text;
};

const resolveCommentWithPreview = (
    pages: Page[],
    pageIndex: number,
    preview: Readonly<State>['coldClear']['queuePreview'],
): CommentResolution => {
    if (preview && preview.pageIndex === pageIndex) {
        return { text: preview.text, kind: preview.text === '' ? 'emptyComment' : 'ok' };
    }
    return resolveCommentFromPage(pages, pageIndex);
};

const reportCommentResolutionError = (resolution: CommentResolution, pageIndex: number): void => {
    if (resolution.kind !== 'invalidQuizChain') {
        return;
    }

    // tslint:disable-next-line:no-console
    console.warn(`Cold Clear: invalid quiz comment reference chain at page ${pageIndex}`);
    M.toast({ html: i18n.ColdClear.InvalidQuizChain(), classes: 'top-toast', displayLength: 1800 });
};

const resolveCommentTextWithPreview = (
    pages: Page[],
    pageIndex: number,
    preview: Readonly<State>['coldClear']['queuePreview'],
): string | null => {
    return resolveCommentWithPreview(pages, pageIndex, preview).text;
};

export const getColdClearQueueCommentAt = (state: Readonly<State>, pageIndex: number): string | null => {
    if (pageIndex < 0 || state.fumen.pages.length <= pageIndex) {
        return null;
    }
    return resolveCommentTextWithPreview(
        state.fumen.pages,
        pageIndex,
        state.coldClear.queuePreview,
    );
};

export const getCurrentColdClearQueueComment = (state: Readonly<State>): string | null => {
    return getColdClearQueueCommentAt(state, state.fumen.currentIndex);
};

export const createRandomSevenBag = (): Piece[] => shufflePieces(ONE_BAG_PIECES);

export const createRandomSevenBagQueue = () => {
    const bag = createRandomSevenBag();
    const current = bag[0];
    const queue = bag.slice(1);
    return {
        current,
        queue,
        comment: buildQueueStateComment(null, current, queue, false, 0),
    };
};

export const createRandomSevenBags = (count: number): Piece[] => {
    const queue: Piece[] = [];
    for (let i = 0; i < count; i += 1) {
        queue.push(...createRandomSevenBag());
    }
    return queue;
};

const resetCurrentSevenBagGrayProgress = (enabled: boolean) => (state: State): NextState => {
    if (!state.mode.sevenBagGrayEnabled) {
        return undefined;
    }
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (page === undefined) {
        return undefined;
    }

    const { sevenBagGrayProgress: _progress, sevenBagGrayDisplay: _display, ...internal } = page.internal ?? {};
    const nextInternal = enabled
        ? { ...internal, sevenBagGrayProgress: { bag: 0, pieces: 0, lines: 0, perfectClears: 0 } }
        : internal;
    const pages = state.fumen.pages.slice();
    pages[pageIndex] = {
        ...page,
        internal: Object.keys(nextInternal).length === 0 ? undefined : nextInternal,
    };
    return { fumen: { ...state.fumen, pages } };
};

export const fillInfiniteQueueToMinimum = (
    queue: Piece[], currentQueueLength: number, minimumLength = 7,
): Piece[] => {
    const filled = queue.slice();
    let knownLength = currentQueueLength;
    while (knownLength < minimumLength) {
        filled.push(...createRandomSevenBag());
        knownLength += ONE_BAG_PIECES.length;
    }
    return filled;
};

const parseQueueCommentFromPage = (
    pages: Page[],
    pageIndex: number,
    preview: Readonly<State>['coldClear']['queuePreview'] = null,
) => {
    return parseQueueCommentResultFromPage(pages, pageIndex, preview).parsed;
};

type QueueCommentResolution = {
    parsed: ReturnType<typeof parseQueueStateComment>;
    error?: CommentResolutionError;
};

const parseQueueCommentResultFromPage = (
    pages: Page[],
    pageIndex: number,
    preview: Readonly<State>['coldClear']['queuePreview'] = null,
): QueueCommentResolution => {
    const resolution = resolveCommentWithPreview(pages, pageIndex, preview);
    if (resolution.kind === 'invalidQuizChain') {
        return { parsed: null, error: resolution.kind };
    }
    if (resolution.text === null) {
        return { parsed: null, error: 'emptyComment' };
    }
    return { parsed: parseQueueStateComment(resolution.text) };
};

const parseScoreFromComment = (commentText: string): number | null => {
    const segments = commentText.split(' | ');
    for (const segment of segments) {
        const tokens = segment.split(' ');
        for (const token of tokens) {
            const matched = SCORE_SEGMENT_REGEX.exec(token);
            if (!matched) {
                continue;
            }
            const score = Number.parseFloat(matched[1]);
            if (Number.isFinite(score)) {
                return score;
            }
        }
    }
    return null;
};

const commitQueuePreviewIfNeeded = (state: Readonly<State>): void => {
    const preview = state.coldClear.queuePreview;
    if (!preview || !appActions) {
        return;
    }

    const resolution = resolveCommentFromPage(state.fumen.pages, preview.pageIndex);
    if (resolution.kind === 'invalidQuizChain') {
        reportCommentResolutionError(resolution, preview.pageIndex);
        return;
    }
    if (resolution.text === null || resolution.text === preview.text) {
        return;
    }

    appActions.setCommentText({
        pageIndex: preview.pageIndex,
        text: preview.text,
        ...(preview.historyKey ? { mergeKey: preview.historyKey } : {}),
    });
};

const syncSpawnedPieceFromQueueCurrent = (
    state: State,
    current: Piece | null,
    mergeKey?: string,
): string | undefined => {
    if (!appActions) {
        return mergeKey;
    }

    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (!page) {
        return mergeKey;
    }

    if (current === null) {
        if (page.piece === undefined) {
            return mergeKey;
        }
    } else if (page.piece !== undefined && page.piece.type === current) {
        return mergeKey;
    }

    const prevPage = toPrimitivePage(page);
    page.piece = current === null
        ? undefined
        : createSpawnMove(current, state.mode.rotationSystem !== 'classic');
    const task = toSinglePageTask(pageIndex, prevPage, page);

    appActions.registerHistoryTask({
        task,
        ...(current !== null ? { pieceSpawn: true } : {}),
        ...(mergeKey ? { mergeKey } : {}),
    });
    if (current !== null && state.editorUi?.primaryTool === 'piece' && appActions.changePieceAction) {
        appActions.changePieceAction({ pieceAction: 'drag' });
    }
    appActions.reopenCurrentPage();
    return mergeKey ?? task.key;
};

export interface ColdClearMenuQueueState {
    pageIndex: number;
    hold: Piece | null;
    current: Piece | null;
    queue: Piece[];
    b2b: boolean;
    // B2B の連鎖数（b2b=N）。キュー編集で書き戻すときに 1 へ潰さないために保持する
    b2bLevel: number;
    combo: number;
    score: number | null;
    suffix?: string;
}

export const canClearCommentForColdClearQueue = (
    state: Readonly<State>,
): boolean => {
    const pageIndex = state.fumen.currentIndex;
    const commentText = resolveCommentTextWithPreview(
        state.fumen.pages,
        pageIndex,
        state.coldClear.queuePreview,
    );
    if (commentText === null || commentText === '') {
        return false;
    }
    const parsed = parseQueueStateComment(commentText);
    return !parsed;
};

// Solver inputs never participate in the editor's preview / history lifecycle.
const searchPreview = (state: Readonly<State>) => {
    if (!state.modal?.coldClearMenu) return state.coldClear.queuePreview;
    const draft = state.coldClear.solverDraft;
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    const text = resolveCommentTextFromPage(state.fumen.pages, pageIndex);
    if (draft && draft.originPage === page && draft.pageIndex === pageIndex && draft.originComment === text) {
        return draft;
    }

    // A plain sequence can supply CURRENT for an already placed piece without changing its comment.
    const piece = page?.piece;
    if (!piece || !isMinoPiece(piece.type)) return null;
    const parsed = text && parseQueueStateComment(text);
    if (!parsed || parsed.current !== null || parsed.queue[0] !== piece.type) return null;
    return {
        pageIndex,
        text: buildScoredQueueComment(
            parseScoreFromComment(text) ?? undefined, parsed.hold, piece.type, parsed.queue.slice(1),
            parsed.b2bLevel, parsed.combo, parsed.suffix,
        ),
    };
};

const withSolverDraft = (state: Readonly<State>, text: string): NextState => ({
    coldClear: {
        ...state.coldClear,
        result: null,
        solverDraft: {
            text,
            pageIndex: state.fumen.currentIndex,
            originPage: state.fumen.pages[state.fumen.currentIndex],
            originComment: resolveCommentTextFromPage(state.fumen.pages, state.fumen.currentIndex),
        },
    },
});

export const resolveCurrentColdClearMenuQueueState = (
    state: Readonly<State>,
): ColdClearMenuQueueState | null => {
    const pageIndex = state.fumen.currentIndex;
    const commentText = resolveCommentTextWithPreview(
        state.fumen.pages,
        pageIndex,
        searchPreview(state),
    );
    if (commentText === null) {
        return null;
    }
    const parsed = parseQueueStateComment(commentText);
    if (commentText === '' || (!parsed && state.modal?.coldClearMenu)) {
        return {
            pageIndex,
            hold: null,
            current: null,
            queue: [],
            b2b: false,
            b2bLevel: 0,
            combo: 0,
            score: null,
        };
    }

    if (!parsed) {
        return null;
    }

    return {
        pageIndex,
        hold: parsed.hold,
        current: parsed.current,
        queue: parsed.queue.slice(),
        b2b: parsed.b2b,
        b2bLevel: parsed.b2bLevel,
        combo: parsed.combo,
        score: parseScoreFromComment(commentText),
        ...(parsed.suffix !== undefined ? { suffix: parsed.suffix } : {}),
    };
};

// Opening the AI tab shows a valid comment queue in Slots instead of the Pattern box, unless the Pattern
// notation was picked on this page
export const showCommentQueueOnOpen = (state: Readonly<State>): NextState => {
    const { coldClear } = state;
    if (coldClear.isRunning || (coldClear.queueFormat ?? 'slots') !== 'pattern'
        || coldClear.patternPageIndex === state.fumen.currentIndex) {
        return undefined;
    }
    const queueState = resolveCurrentColdClearMenuQueueState(state);
    if (queueState === null
        || (queueState.hold === null && queueState.current === null && queueState.queue.length === 0)) {
        return undefined;
    }
    return { coldClear: { ...coldClear, queueFormat: 'slots', patternPageIndex: null } };
};

type SearchInputError =
    | 'targetNotFound'
    | 'unsupportedPageFlags'
    | 'fieldContainsCompleteLine'
    | 'invalidQueueComment'
    | 'invalidQuizChain'
    | 'currentPieceMismatch';

// 探索開始時のキュー状態。カレントミノが未指定のときはNEXT先頭を取り出してカレントにする
export interface SearchQueueState {
    hold: Piece | null;
    current: Piece;
    queue: Piece[];
}

const resolveSearchQueueState = (
    parsed: { hold: Piece | null; current: Piece | null; queue: Piece[] },
): SearchQueueState | null => {
    if (parsed.current !== null) {
        return {
            hold: parsed.hold,
            current: parsed.current,
            queue: parsed.queue.slice(),
        };
    }
    if (parsed.queue.length === 0) {
        return null;
    }
    return {
        hold: parsed.hold,
        current: parsed.queue[0],
        queue: parsed.queue.slice(1),
    };
};

// Sold Slear は current に加えて NEXT が 1 個以上ないと探索できない（WASM が trap する）
const isSoldSlearQueueTooShort = (engine: AiEngineId, searchQueue: { queue: Piece[] }): boolean => (
    searchQueue.queue.length < aiEngineCapabilities(engine).minNext
);

type SearchInput = {
    tree: ReturnType<typeof getTreeForState>;
    page: Page;
    field: Field;
    parsed: NonNullable<ReturnType<typeof parseQueueStateComment>>;
    searchQueue: SearchQueueState;
    target: { nodeId: TreeNodeId; pageIndex: number };
};

type SearchInputResult = {
    input?: SearchInput;
    error?: SearchInputError;
};

const resolveSearchStartState = (
    pages: Pages,
    pageIndex: number,
    page: Page,
    searchQueue: SearchQueueState,
): { field: Field; searchQueue: SearchQueueState } | null => {
    const field = pages.getField(pageIndex, PageFieldOperation.Command);
    const piece = page.piece;
    if (piece === undefined
        || !isMinoPiece(piece.type)
        || !field.canPut(piece.type, piece.rotation, piece.coordinate.x, piece.coordinate.y)
        || !field.isOnGround(piece.type, piece.rotation, piece.coordinate.x, piece.coordinate.y)) {
        return { field, searchQueue };
    }

    if (searchQueue.queue.length === 0) {
        return null;
    }

    return {
        field: pages.getField(pageIndex, PageFieldOperation.All),
        searchQueue: {
            hold: searchQueue.hold,
            current: searchQueue.queue[0],
            queue: searchQueue.queue.slice(1),
        },
    };
};

const fieldContainsCompleteLine = (field: Field): boolean => {
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        let complete = true;
        for (let x = 0; x < FieldConstants.Width; x += 1) {
            if (field.get(x, y) === Piece.Empty) {
                complete = false;
                break;
            }
        }
        if (complete) {
            return true;
        }
    }
    return false;
};

const resolveSingleSearchInput = (
    state: Readonly<State>,
): SearchInputResult => {
    const tree = getTreeForState(state);
    const target = resolveTargetNode(state, tree);
    if (!target) {
        return { error: 'targetNotFound' };
    }

    const page = state.fumen.pages[target.pageIndex];
    if (!isPageSupported(page)) {
        return { error: 'unsupportedPageFlags' };
    }

    const parsedResult = parseQueueCommentResultFromPage(
        state.fumen.pages,
        target.pageIndex,
        searchPreview(state),
    );
    if (parsedResult.error === 'invalidQuizChain') {
        return { error: 'invalidQuizChain' };
    }
    const parsed = parsedResult.parsed;
    if (!parsed) {
        return { error: 'invalidQueueComment' };
    }

    const parsedSearchQueue = resolveSearchQueueState(parsed);
    if (!parsedSearchQueue) {
        return { error: 'invalidQueueComment' };
    }
    const pages = new Pages(state.fumen.pages);
    if (page.piece !== undefined && isMinoPiece(page.piece.type)
        && page.piece.type !== parsedSearchQueue.current) {
        const { type, rotation, coordinate: { x, y } } = page.piece;
        const field = pages.getField(target.pageIndex, PageFieldOperation.Command);
        if (!state.modal?.coldClearMenu
            || (field.canPut(type, rotation, x, y) && field.isOnGround(type, rotation, x, y))) {
            return { error: 'currentPieceMismatch' };
        }
    }

    const searchStart = resolveSearchStartState(
        pages,
        target.pageIndex,
        page,
        parsedSearchQueue,
    );
    if (!searchStart) {
        return { error: 'invalidQueueComment' };
    }
    if (fieldContainsCompleteLine(searchStart.field)) {
        return { error: 'fieldContainsCompleteLine' };
    }
    const { field, searchQueue } = searchStart;

    return {
        input: {
            tree,
            target,
            page,
            field,
            parsed,
            searchQueue,
        },
    };
};

const resolveTopBranchSearchInput = (
    state: Readonly<State>,
) => resolveSingleSearchInput(state);

interface InputGuideInput {
    settings: EffectiveAiSettings;
    field: Field;
    searchQueue: SearchQueueState;
    b2b: boolean;
    b2bLevel: number;
    combo: number;
    incoming: number;
    initQueue: Piece[];
    positionKey: string;
    // ルールで HOLD が無いリプレイの局面。Sold Slear Worker も HOLD する手を除くが、念のためここでも捨てる
    holdForbidden?: boolean;
}

type InputGuideInputResult = { input: InputGuideInput } | { reason: InputGuideUnavailableReason };

const replayGuideReason = (reason: ReplayGuideSkipReason): InputGuideUnavailableReason => {
    switch (reason) {
    case 'noCurrent':
        return 'noQueue';
    case 'pieceMismatch':
        return 'pieceMismatch';
    case 'completeLine':
        return 'lineClear';
    default:
        return 'unsupportedPage';
    }
};

const resolveReplayInputGuideInputResult = (state: Readonly<State>): InputGuideInputResult => {
    const player = getSelfPlayerRound(state);
    const visual = getReplaySelfVisual(state);
    if (player === undefined || visual === undefined) {
        return { reason: 'unsupportedPage' };
    }
    const built = buildReplayGuidePosition(player, visual, getReplaySelfVisualConfirmedIndex(state));
    if ('skipReason' in built) {
        return { reason: replayGuideReason(built.skipReason) };
    }
    const position = built.position;
    // 再生中も 1 手の間に答えが出るよう、探索予算はリプレイ解析の設定（既定 100ms）にそろえる
    const baseSettings = effectiveAiSettings(state);
    const settings: EffectiveAiSettings = {
        ...baseSettings,
        // リプレイ解析と同じく、この手で HOLD 済みでも HOLD を使える前提で探す（ルールで HOLD が無いときだけ禁止）
        holdAllowed: baseSettings.holdAllowed && !position.holdForbidden,
        thinkMs: normalizeAnalysisThinkMs(state.replay.analysis.thinkMs),
        soldSlearBudget: normalizeSoldSlearBudgetId(state.replay.analysis.soldSlearBudget),
    };
    if (settings.holdAllowed && settings.nextLimit === 0 && position.hold === null) {
        return { reason: 'shortQueue' };
    }
    const fullQueue = [position.current, ...position.next];
    const initQueue = settings.nextLimit === null
        ? fullQueue
        : fullQueue.slice(0, settings.nextLimit + 1);
    if (initQueue.length < 1 + aiEngineCapabilities(settings.engine).minNext) {
        return { reason: 'shortQueue' };
    }
    const field = position.field;
    const fieldKey = settings.engine === 'soldSlear' ? fieldToCells(field) : Array.from(fieldToCC(field)).join('');
    const positionKey = [
        'replay',
        settings.engine,
        fieldKey,
        position.hold ?? 0,
        initQueue.join(','),
        position.b2bLevel,
        position.combo,
        position.incoming,
        settings.holdAllowed ? 1 : 0,
        settings.speculate ? 1 : 0,
        settings.nextLimit === null ? 'all' : settings.nextLimit,
        settings.weightsPreset,
        settings.engine === 'soldSlear' ? settings.soldSlearBudget : settings.thinkMs,
    ].join('|');
    return {
        input: {
            settings,
            field,
            initQueue,
            positionKey,
            searchQueue: { hold: position.hold, current: position.current, queue: position.next },
            b2b: position.b2b,
            b2bLevel: position.b2bLevel,
            combo: position.combo,
            incoming: position.incoming,
            holdForbidden: position.holdForbidden,
        },
    };
};

// 表示中の局面に対して計算済みのときだけ返す。局面が変わった直後の描画で古い手を重ねない。
export const replayInputGuideMove = (state: Readonly<State>): Move | null => {
    const guide = state.coldClear.inputGuide;
    if (!guide.enabled || guide.status !== 'ready' || guide.move === null || !isReplayInputGuideMode(state)) {
        return null;
    }
    const resolved = resolveReplayInputGuideInputResult(state);
    return 'input' in resolved && resolved.input.positionKey === guide.positionKey ? guide.move : null;
};

const resolveInputGuideInputResult = (state: Readonly<State>): InputGuideInputResult => {
    if (isReplayInputGuideMode(state)) {
        return resolveReplayInputGuideInputResult(state);
    }
    if (!isInputGuideMode(state) || state.coldClear.queuePreview !== null) {
        return { reason: 'preview' };
    }
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (!isPageSupported(page)) {
        return { reason: 'unsupportedPage' };
    }
    const parsedResult = parseQueueCommentResultFromPage(state.fumen.pages, pageIndex, null);
    if (!parsedResult.parsed) {
        return { reason: 'noQueue' };
    }
    const searchQueue = resolveSearchQueueState(parsedResult.parsed);
    if (!searchQueue) {
        return { reason: 'noQueue' };
    }
    if (page.piece !== undefined
        && isMinoPiece(page.piece.type)
        && page.piece.type !== searchQueue.current) {
        return { reason: 'pieceMismatch' };
    }
    const settings = effectiveAiSettings(state);
    if (settings.holdAllowed && settings.nextLimit === 0
        && searchQueue.hold === null) {
        return { reason: 'shortQueue' };
    }

    const field = new Pages(state.fumen.pages).getField(pageIndex, PageFieldOperation.Command);
    if (fieldContainsCompleteLine(field)) {
        return { reason: 'lineClear' };
    }
    const fullQueue = [searchQueue.current, ...searchQueue.queue];
    const initQueue = settings.nextLimit === null
        ? fullQueue
        : fullQueue.slice(0, settings.nextLimit + 1);
    if (initQueue.length < 1 + aiEngineCapabilities(settings.engine).minNext) {
        return { reason: 'shortQueue' };
    }
    const incoming = incomingForPage(page);
    // Sold Slear は盤面の色（灰色）も読むので、キーも色付き盤面で作る
    const fieldKey = settings.engine === 'soldSlear' ? fieldToCells(field) : Array.from(fieldToCC(field)).join('');
    const positionKey = [
        settings.engine,
        fieldKey,
        searchQueue.hold ?? 0,
        initQueue.join(','),
        parsedResult.parsed.b2bLevel,
        normalizeCombo(parsedResult.parsed.combo),
        incoming,
        settings.holdAllowed ? 1 : 0,
        settings.speculate ? 1 : 0,
        settings.nextLimit === null ? 'all' : settings.nextLimit,
        settings.weightsPreset,
        settings.engine === 'soldSlear' ? settings.soldSlearBudget : settings.thinkMs,
    ].join('|');
    return {
        input: {
            settings,
            field,
            searchQueue,
            incoming,
            initQueue,
            positionKey,
            b2b: parsedResult.parsed.b2b,
            b2bLevel: parsedResult.parsed.b2bLevel,
            combo: normalizeCombo(parsedResult.parsed.combo),
        },
    };
};

const resolveInputGuideInput = (state: Readonly<State>): InputGuideInput | null => {
    const result = resolveInputGuideInputResult(state);
    return 'input' in result ? result.input : null;
};

// HOLD only changes which of the already-known pieces is active. Keep a completed
// recommendation stable for the current placement instead of starting another
// time-limited search that may choose an equally-valued alternative.
const carryReadyInputGuideAcrossHold = (state: Readonly<State>): NextState => {
    const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
    if (!guide.enabled || guide.status !== 'ready' || guide.move === null) {
        return undefined;
    }

    const input = resolveInputGuideInput(state);
    if (input === null) {
        return undefined;
    }

    return {
        coldClear: {
            ...state.coldClear,
            inputGuide: {
                ...guide,
                positionKey: input.positionKey,
                usedHold: !guide.usedHold,
            },
        },
    };
};

const buildInputGuideInitMessage = (input: InputGuideInput): CCInitMessage => ({
    type: 'init',
    field: fieldToCC(input.field),
    hold: input.searchQueue.hold === null ? CC_HOLD_NONE : PIECE_TO_CC[input.searchQueue.hold],
    b2b: input.b2b,
    combo: input.combo,
    queue: input.initQueue.map(piece => PIECE_TO_CC[piece]),
    holdAllowed: input.settings.holdAllowed,
    speculate: input.settings.speculate,
    weightsPreset: input.settings.weightsPreset,
    thinkMs: input.settings.thinkMs,
    ...soldSlearMessageFields(input.settings.engine, input.field, input.b2bLevel, input.settings.soldSlearBudget),
});

type PlacedSpawnInputError =
    | 'targetNotFound'
    | 'unsupportedPageFlags'
    | 'fieldContainsCompleteLine'
    | 'invalidQueueComment'
    | 'invalidQuizChain'
    | 'missingPlacedPiece'
    | 'invalidPlacedPiece'
    | 'missingCurrentPiece'
    | 'currentPieceMismatch'
    | 'invalidPlacement'
    | 'floatingPiece';

type PlacedSpawnInput = {
    tree: ReturnType<typeof getTreeForState>;
    page: Page;
    preLockField: Field;
    parsed: NonNullable<ReturnType<typeof parseQueueStateComment>>;
    placedPiece: Move;
    target: { nodeId: TreeNodeId; pageIndex: number };
};

type PlacedSpawnInputResult = {
    input?: PlacedSpawnInput;
    error?: PlacedSpawnInputError;
};

const resolvePlacedSpawnInput = (
    state: Readonly<State>,
): PlacedSpawnInputResult => {
    const tree = getTreeForState(state);
    const target = resolveTargetNode(state, tree);
    if (!target) {
        return { error: 'targetNotFound' };
    }

    const page = state.fumen.pages[target.pageIndex];
    if (!isPageSupported(page)) {
        return { error: 'unsupportedPageFlags' };
    }

    const parsedResult = parseQueueCommentResultFromPage(
        state.fumen.pages,
        target.pageIndex,
        searchPreview(state),
    );
    if (parsedResult.error === 'invalidQuizChain') {
        return { error: 'invalidQuizChain' };
    }
    const parsed = parsedResult.parsed;
    if (!parsed) {
        return { error: 'invalidQueueComment' };
    }

    if (!page.piece) {
        return { error: 'missingPlacedPiece' };
    }
    if (!isMinoPiece(page.piece.type)) {
        return { error: 'invalidPlacedPiece' };
    }

    // スコア評価はカレントミノを必須とし、置いたミノと一致していることを求める
    if (parsed.current === null) {
        return { error: 'missingCurrentPiece' };
    }
    if (parsed.current !== page.piece.type) {
        return { error: 'currentPieceMismatch' };
    }

    const pages = new Pages(state.fumen.pages);
    const preLockField = pages.getField(target.pageIndex, PageFieldOperation.Command);
    if (fieldContainsCompleteLine(preLockField)) {
        return { error: 'fieldContainsCompleteLine' };
    }
    const placedPiece = page.piece;
    const x = placedPiece.coordinate.x;
    const y = placedPiece.coordinate.y;

    if (!preLockField.canPut(placedPiece.type, placedPiece.rotation, x, y)) {
        return { error: 'invalidPlacement' };
    }
    if (!preLockField.isOnGround(placedPiece.type, placedPiece.rotation, x, y)) {
        return { error: 'floatingPiece' };
    }
    return {
        input: {
            tree,
            page,
            preLockField,
            parsed,
            placedPiece,
            target,
        },
    };
};

export const canStartColdClearSequenceSearch = (state: Readonly<State>): boolean => {
    return resolveSingleSearchInput(state).input !== undefined;
};

export const canStartColdClearTopBranchesSearch = (state: Readonly<State>): boolean => {
    return resolveTopBranchSearchInput(state).input !== undefined;
};

export const canEvaluatePlacedSpawnMinoScore = (state: Readonly<State>): boolean => {
    return resolvePlacedSpawnInput(state).input !== undefined;
};

export const isColdClearSearchBlockedByHoldQueue = (
    state: Readonly<State>,
): boolean => {
    const settings = effectiveAiSettings(state);
    if (!settings.holdAllowed || settings.nextLimit !== 0) {
        return false;
    }
    const queueState = resolveCurrentColdClearMenuQueueState(state);
    return queueState !== null && queueState.hold === null;
};

export interface ColdClearSearchSetupNeeds {
    pageIndex: number;
    lock: boolean;
}

export const resolveColdClearSearchSetupNeeds = (state: Readonly<State>): ColdClearSearchSetupNeeds => {
    const target = resolveTargetNode(state);
    const pageIndex = target?.pageIndex ?? state.fumen.currentIndex;
    return { pageIndex, lock: !!target && !state.fumen.pages[pageIndex]?.flags.lock };
};

// pieceモードのホールドボタン用。AI探索のHold使用設定 (holdAllowed) とは独立して判定する
export const canSwapCurrentPieceWithHoldQueue = (state: Readonly<State>): boolean => {
    const pageIndex = state.fumen.currentIndex;
    const parsed = parseQueueCommentFromPage(state.fumen.pages, pageIndex, state.coldClear.queuePreview);
    if (parsed === null) {
        return false;
    }

    const page = state.fumen.pages[pageIndex];
    const hasSpawnedPiece = page?.piece !== undefined && isMinoPiece(page.piece.type);
    if (hasSpawnedPiece) {
        // スポーンミノとホールド (未設定ならNEXT先頭) を入れ替えられるか
        return parsed.hold !== null || parsed.queue.length > 0;
    }
    // カレント (未設定ならNEXT先頭) をスポーンできるか。NEXTを使い切りHOLDだけ残った場合はHOLDを取り出す
    return parsed.current !== null || parsed.queue.length > 0 || parsed.hold !== null;
};

// スポーンミノがなく、NEXTとカレントを使い切ってHOLDだけが残っている状態か
export const isHoldOnlyQueue = (state: Readonly<State>): boolean => {
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (page?.piece !== undefined && isMinoPiece(page.piece.type)) {
        return false;
    }
    return isHoldOnlyQueueState(
        parseQueueCommentFromPage(state.fumen.pages, pageIndex, state.coldClear.queuePreview),
    );
};

const toMove = (result: CCMove): Move | null => ccMoveToMove(result);

interface MoveQueueTransition {
    placement: { hold: Piece | null; current: Piece; queue: Piece[] };
    next: { hold: Piece | null; current: Piece | null; queue: Piece[] };
}

// ホールド操作後・設置直前の状態と、設置後の状態をまとめて返す
const resolveMoveQueueTransition = (
    hold: Piece | null,
    current: Piece,
    queue: Piece[],
    usedHold: boolean,
): MoveQueueTransition | null => {
    if (usedHold) {
        if (hold === null) {
            // カレントがホールドへ入り、NEXT先頭が設置される
            if (queue.length < 1) {
                return null;
            }
            return {
                placement: {
                    hold: current,
                    current: queue[0],
                    queue: queue.slice(1),
                },
                next: {
                    hold: current,
                    current: 2 <= queue.length ? queue[1] : null,
                    queue: queue.slice(2),
                },
            };
        }

        // ホールドとカレントが入れ替わり、旧ホールドが設置される
        return {
            placement: {
                hold: current,
                current: hold,
                queue: queue.slice(),
            },
            next: {
                hold: current,
                current: 1 <= queue.length ? queue[0] : null,
                queue: queue.slice(1),
            },
        };
    }

    return {
        placement: { hold, current, queue: queue.slice() },
        next: {
            hold,
            current: 1 <= queue.length ? queue[0] : null,
            queue: queue.slice(1),
        },
    };
};

const findExactPlacedSpawnResult = (
    results: CCMove[],
    expectedMove: Move,
): CCMove | null => findExactPlacedResult(results, expectedMove);

const getPlacedSpawnValidationError = (error: PlacedSpawnInputError) => {
    let message = i18n.ColdClear.CannotEvaluatePlacedSpawn();

    switch (error) {
    case 'unsupportedPageFlags':
        message = i18n.ColdClear.InvalidPageFlags();
        break;
    case 'fieldContainsCompleteLine':
        message = i18n.ColdClear.FieldContainsCompleteLine();
        break;
    case 'invalidQueueComment':
        message = i18n.ColdClear.InvalidQueueComment();
        break;
    case 'invalidQuizChain':
        message = i18n.ColdClear.InvalidQuizChain();
        break;
    case 'missingPlacedPiece':
    case 'invalidPlacedPiece':
        message = i18n.ColdClear.PlacedPieceRequired();
        break;
    case 'missingCurrentPiece':
        message = i18n.ColdClear.CurrentPieceRequired();
        break;
    case 'currentPieceMismatch':
        message = i18n.ColdClear.CurrentPieceMismatch();
        break;
    case 'floatingPiece':
        message = i18n.ColdClear.FloatingPieceUnsupported();
        break;
    default:
        break;
    }

    return message;
};

const getSearchValidationError = (error: SearchInputError) => {
    let message = i18n.ColdClear.UsageHint();
    if (error === 'currentPieceMismatch') return i18n.ColdClear.CurrentPieceMismatch();

    switch (error) {
    case 'unsupportedPageFlags':
        message = i18n.ColdClear.InvalidPageFlags();
        break;
    case 'fieldContainsCompleteLine':
        message = i18n.ColdClear.FieldContainsCompleteLine();
        break;
    case 'invalidQueueComment':
        message = i18n.ColdClear.InvalidQueueComment();
        break;
    case 'invalidQuizChain':
        message = i18n.ColdClear.InvalidQuizChain();
        break;
    default:
        break;
    }

    return message;
};

export const coldClearModeError = (state: Readonly<State>): string | undefined => {
    if (state.replay.analysis.status === 'running') return i18n.ColdClear.ReplayAnalysisRunning();
    const { engine } = effectiveAiSettings(state);
    if (state.coldClear.runType === 'placed') {
        const { input, error } = resolvePlacedSpawnInput(state);
        if (!input) return getPlacedSpawnValidationError(error ?? 'targetNotFound');
        return isSoldSlearQueueTooShort(engine, input.parsed) ? i18n.ColdClear.SoldSlearNeedsNext() : undefined;
    }
    if (isColdClearSearchBlockedByHoldQueue(state)) return i18n.ColdClear.InsufficientQueueForHold();
    const { input, error } = state.coldClear.runType === 'top3'
        ? resolveTopBranchSearchInput(state) : resolveSingleSearchInput(state);
    if (!input) return getSearchValidationError(error ?? 'targetNotFound');
    return isSoldSlearQueueTooShort(engine, input.searchQueue) ? i18n.ColdClear.SoldSlearNeedsNext() : undefined;
};

const showSwapValidationError = (type: 'missingQueue' | 'missingCurrentPiece') => {
    const message = type === 'missingCurrentPiece'
        ? i18n.ColdClear.HoldSwapCurrentPieceRequired()
        : i18n.ColdClear.HoldSwapMissingQueue();
    M.toast({ html: message, classes: 'top-toast', displayLength: 1500 });
};

const isScorePrintable = (score: number | undefined): score is number => {
    return typeof score === 'number'
        && Number.isFinite(score)
        && Math.abs(score) <= MAX_PRINTABLE_SCORE;
};

const formatScore = (score: number): string => {
    if (Object.is(score, -0)) {
        return '-0.00';
    }
    return score.toFixed(2);
};

const buildScoredQueueComment = (
    score: number | undefined,
    hold: Piece | null,
    current: Piece | null,
    queue: Piece[],
    b2b: boolean | number,
    combo: number,
    suffix: string = '',
): string => {
    const queueStateComment = buildQueueStateComment(hold, current, queue, b2b, combo, suffix);
    if (!isScorePrintable(score)) {
        return queueStateComment;
    }

    const scoreComment = `score=${formatScore(score)}`;
    if (!queueStateComment) {
        return scoreComment;
    }

    return `${scoreComment} | ${queueStateComment}`;
};

const buildPlacedSpawnScoredQueueComment = (
    score: number | undefined,
    hold: Piece | null,
    current: Piece | null,
    queue: Piece[],
    b2b: boolean | number,
    combo: number,
    suffix: string = '',
): string | null => {
    if (!isScorePrintable(score)) {
        return null;
    }

    const queueComment = buildQueueStateComment(hold, current, queue, b2b, combo, suffix);
    const scoreComment = `score=${formatScore(score)}`;
    if (!queueComment) {
        return scoreComment;
    }
    return `${scoreComment} | ${queueComment}`;
};

const buildOutsideTopCandidatesQueueComment = (
    candidateCount: number,
    hold: Piece | null,
    current: Piece | null,
    queue: Piece[],
    suffix: string = '',
): string => {
    const queueComment = buildQueueComment(hold, current, queue, suffix);
    const normalizedCandidateCount = Math.max(0, Math.floor(candidateCount));
    const outsideTopComment = `${OUTSIDE_TOP_CANDIDATES_COMMENT_PREFIX}=${normalizedCandidateCount}`;
    if (!queueComment) {
        return outsideTopComment;
    }

    return `${outsideTopComment} | ${queueComment}`;
};

const shufflePieces = (pieces: Piece[]): Piece[] => {
    const shuffled = pieces.slice();
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
    }
    return shuffled;
};

const buildCommentWithAppendedOneBag = (currentComment: string): string => {
    const parsed = parseQueueStateComment(currentComment);
    const oneBag = shufflePieces(ONE_BAG_PIECES);

    if (parsed) {
        return buildScoredQueueComment(
            parseScoreFromComment(currentComment) ?? undefined,
            parsed.hold,
            parsed.current,
            parsed.queue.concat(oneBag),
            parsed.b2bLevel,
            parsed.combo,
            parsed.suffix,
        );
    }

    return buildQueueComment(null, null, oneBag);
};

const emitFinish = (runId: number) => {
    if (appActions) {
        appActions.coldClearFinishSearch(runId);
    }
};

const finishSearch = (
    state: Readonly<State>, session: RunSession, pages: Page[] = [], rank?: string,
): NextState => {
    currentSession = null;
    terminateSession(session);
    const pageIndex = session.targetPageIndex;
    const result: ColdClearResult | null = pages.length === 0 ? null : {
        pageIndex, pages, rank, kind: session.runType, index: 0,
        originPages: state.fumen.pages,
        selected: pages.map(() => true),
    };
    return {
        coldClear: {
            ...state.coldClear,
            result,
            resultSetupOpen: false,
            isRunning: false,
            abortRequested: false,
            progress: null,
            targetNodeId: null,
            queuePreview: null,
        },
    };
};

const finishSingleSearch = (state: Readonly<State>, session: SingleRunSession): NextState => {
    if (session.resultPages.length === 0) {
        showToast(i18n.ColdClear.NoMoveFound());
    }
    return finishSearch(state, session, session.resultPages);
};

const previewPlacedScore = (
    state: Readonly<State>, session: PlacedRunSession, text: string, rank?: string,
): NextState => finishSearch(state, session, [{
    index: 0,
    field: { obj: session.field.copy() },
    piece: session.placedPiece,
    flags: state.fumen.pages[session.targetPageIndex].flags,
    comment: { text },
}], rank);

// The board the search starts from, shown at the top of the AI tab
export const isCurrentColdClearResult = (state: Readonly<State>, result: ColdClearResult): boolean => (
    state.fumen.currentIndex === result.pageIndex && state.fumen.pages === result.originPages
);

const buildPlacedSpawnInitMessage = (session: PlacedRunSession): CCInitMessage => {
    const ccField = fieldToCC(session.field);
    const ccHold = session.hold !== null ? PIECE_TO_CC[session.hold] : CC_HOLD_NONE;
    const fullQueue = [session.current, ...session.queue];
    const initQueue = session.nextLimit === null
        ? fullQueue
        : fullQueue.slice(0, session.nextLimit + 1);
    const ccQueue = initQueue.map(piece => PIECE_TO_CC[piece]);
    return {
        type: 'init',
        field: ccField,
        hold: ccHold,
        b2b: session.b2b,
        combo: session.combo,
        queue: ccQueue,
        holdAllowed: session.holdAllowed,
        speculate: session.speculate,
        weightsPreset: session.weightsPreset,
        thinkMs: session.thinkMs,
        ...soldSlearMessageFields(session.engine, session.field, session.b2bLevel, session.soldSlearBudget),
    };
};

const buildSingleInitMessage = (session: SingleRunSession): CCInitMessage => {
    const ccField = fieldToCC(session.field);
    const ccHold = session.hold !== null ? PIECE_TO_CC[session.hold] : CC_HOLD_NONE;
    const fullQueue = [session.current, ...session.queue];
    const initQueue = session.nextLimit === null
        ? fullQueue
        : fullQueue.slice(0, session.nextLimit + 1);
    const ccQueue = initQueue.map(p => PIECE_TO_CC[p]);
    return {
        type: 'init',
        field: ccField,
        hold: ccHold,
        b2b: session.b2b,
        combo: session.combo,
        queue: ccQueue,
        holdAllowed: session.holdAllowed,
        speculate: session.speculate,
        weightsPreset: session.weightsPreset,
        thinkMs: session.thinkMs,
        ...soldSlearMessageFields(session.engine, session.field, session.b2bLevel, session.soldSlearBudget),
    };
};

function retryPlacedSpawnEvaluation(session: PlacedRunSession): boolean {
    // Sold Slear の候補数は固定上限（16）で、時間を延ばしても候補は増えない
    if (session.engine === 'soldSlear' || session.retryCount >= PLACED_SCORE_MAX_RETRY) {
        return false;
    }

    const maxThinkMs = session.initialThinkMs * PLACED_SCORE_MAX_THINK_MS_MULTIPLIER;
    const nextThinkMs = Math.min(maxThinkMs, session.thinkMs * 2);
    const nextCandidateCount = Math.min(
        PLACED_SCORE_MAX_CANDIDATE_COUNT,
        session.requestedCandidateCount * 2,
    );
    if (nextThinkMs === session.thinkMs && nextCandidateCount === session.requestedCandidateCount) {
        return false;
    }

    terminateSession(session);
    session.wrapper = new ColdClearWrapper(session.engine);
    session.initDone = false;
    session.thinkMs = nextThinkMs;
    session.requestedCandidateCount = nextCandidateCount;
    session.retryCount += 1;

    M.toast({ html: i18n.ColdClear.PlacedSpawnRetrying(), classes: 'top-toast', displayLength: 1500 });

    startWorkerSession(session, buildPlacedSpawnInitMessage(session), () => false);
    return true;
}

// Sold Slear のスコアは各候補の探索値。B2B は S2 のレベルを整数で書く。
const buildSessionQueueComment = (
    session: SingleRunSession | Top3RunSession,
    score: number | undefined,
    hold: Piece | null,
    current: Piece | null,
    queue: Piece[],
): string => buildScoredQueueComment(
    score, hold, current, queue,
    session.engine === 'soldSlear' ? session.b2bLevel : session.b2b,
    session.combo, session.queueSuffix,
);

// Sold Slear の置いたミノ評価。候補内の順位をトーストで示し、候補内ならスコアをコメントに書く。
// 候補の並び（推奨手が先頭、続けて CC2 順位、返却外の手は値順）は値の順位ではないので、順位は
// リプレイ解析と同じく探索値から求める（同値は同順位）。
// 候補外（全 root 手に無い手）ではコメントを書き換えない（B2B レベルも残したいため）。
function finishSoldSlearPlacedEvaluation(
    state: Readonly<State>, session: PlacedRunSession, results: CCMove[],
): NextState {
    const placedIndex = findPlacedIndexByKey(results, toOccupiedCellKey(session.placedPiece));
    const nextComment = placedIndex < 0 ? null : buildPlacedSpawnScoredQueueComment(
        results[placedIndex].score,
        session.hold,
        session.current,
        session.queue,
        session.b2bLevel,
        session.combo,
        session.queueSuffix,
    );
    const rank = placedIndex < 0 ? null : analysisScoresOf(results, placedIndex)?.rank ?? placedIndex + 1;
    const message = rank === null
        ? i18n.ColdClear.SoldSlearPlacedOutside(results.length)
        : i18n.ColdClear.SoldSlearPlacedRank(rank, results.length);
    if (nextComment === null) {
        showToast(message, 2500);
        return finishSearch(state, session);
    }
    return previewPlacedScore(state, session, nextComment, message);
}

function handleWorkerMessage(runId: number, msg: WorkerResponse) {
    if (!appActions) { return; }

    switch (msg.type) {
    case 'initDone':
        appActions.onColdClearInitDone({ runId });
        break;
    case 'moveResult':
        appActions.onColdClearMoveResult({ runId, result: msg });
        break;
    case 'topMovesResult':
        appActions.onColdClearTopMovesResult({ runId, results: msg.moves });
        break;
    case 'noMove':
        appActions.onColdClearNoMove({ runId });
        break;
    case 'sequenceDone':
        appActions.onColdClearSequenceDone({ runId });
        break;
    case 'error':
        appActions.onColdClearError({ runId, error: msg.message });
        break;
    }
}

function handleInputGuideWorkerMessage(runId: number, msg: WorkerResponse) {
    if (!appActions) {
        return;
    }
    switch (msg.type) {
    case 'initDone':
        appActions.onInputAiGuideInitDone({ runId });
        break;
    case 'moveResult':
        appActions.onInputAiGuideMoveResult({ runId, result: msg });
        break;
    case 'noMove':
    case 'error':
        appActions.onInputAiGuideUnavailable({ runId });
        break;
    default:
        break;
    }
}

function startWorkerSession(
    session: RunSession,
    initMsg: CCInitMessage,
    hasResults: () => boolean,
) {
    const initTimeoutId = setTimeout(() => {
        const current = currentSession;
        if (!current || current.runId !== session.runId) {
            return;
        }
        if (hasResults()) {
            return;
        }

        M.toast({ html: i18n.ColdClear.InitTimeout(), classes: 'top-toast', displayLength: 1500 });
        terminateSession(current);
        currentSession = null;
        emitFinish(session.runId);
    }, INIT_TIMEOUT_MS);

    session.wrapper.start(initMsg, (msg: WorkerResponse) => {
        if (msg.type === 'initDone') {
            clearTimeout(initTimeoutId);
        }
        handleWorkerMessage(session.runId, msg);
    });
}

// リプレイ AI 解析も同じ WASM を回す。2 つの探索を同時に走らせない。
const isBlockedByReplayAnalysis = (state: Readonly<State>): boolean => {
    if (state.replay.analysis.status !== 'running') {
        return false;
    }
    M.toast({ html: i18n.ColdClear.ReplayAnalysisRunning(), classes: 'top-toast', displayLength: 1500 });
    return true;
};

export const coldClearActions: Readonly<ColdClearActions> = {
    toggleInputAiGuide: () => (state): NextState => {
        const enabled = !(state.coldClear.inputGuide?.enabled ?? false);
        // ボタンだけでは押した結果が伝わりにくいので、切り替えのたびに一言添える
        showToast(enabled ? i18n.ColdClear.InputGuideToastOn() : i18n.ColdClear.InputGuideToastOff());
        return coldClearActions.setInputAiGuideEnabled({ enabled })(state);
    },
    setInputAiGuideEnabled: ({ enabled, persist = true }) => (state): NextState => {
        const current = state.coldClear.inputGuide ?? idleInputGuide(state);
        if (current.enabled === enabled) {
            return undefined;
        }
        if (persist) {
            persistViewSettings(state, { coldClearInputGuideEnabled: enabled });
        }
        terminateInputGuideSession();
        return {
            coldClear: {
                ...state.coldClear,
                inputGuide: {
                    ...idleInputGuide(state),
                    enabled,
                },
            },
        };
    },
    syncInputAiGuide: () => (state): NextState => {
        const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
        const runnable = guide.enabled
            && isInputGuideMode(state)
            && !state.coldClear.isRunning
            && state.replay.analysis.status !== 'running';
        if (!runnable) {
            terminateInputGuideSession();
            if (guide.status === 'idle' && guide.positionKey === null && guide.move === null) {
                return undefined;
            }
            return {
                coldClear: {
                    ...state.coldClear,
                    inputGuide: idleInputGuide(state),
                },
            };
        }

        const resolved = resolveInputGuideInputResult(state);
        if ('reason' in resolved) {
            terminateInputGuideSession();
            if (guide.status === 'unavailable' && guide.reason === resolved.reason
                && guide.positionKey === null && guide.move === null) {
                return undefined;
            }
            return {
                coldClear: {
                    ...state.coldClear,
                    inputGuide: {
                        ...guide,
                        status: 'unavailable',
                        reason: resolved.reason,
                        positionKey: null,
                        move: null,
                        usedHold: false,
                    },
                },
            };
        }
        const input = resolved.input;
        // thinking は探索がまだ生きているときだけ待つ。リプレイ解析の開始などで止められていたら探し直す
        const searching = guide.status === 'thinking' && inputGuideSession?.runId === guide.runId;
        if (guide.positionKey === input.positionKey
            && (searching || guide.status === 'ready' || guide.status === 'unavailable')) {
            return undefined;
        }

        terminateInputGuideSession();
        const runId = nextInputGuideRunId;
        nextInputGuideRunId += 1;
        const wrapper = new ColdClearWrapper(input.settings.engine);
        const initTimeoutId = setTimeout(() => {
            if (appActions) {
                appActions.onInputAiGuideUnavailable({ runId });
            }
        }, INIT_TIMEOUT_MS);
        inputGuideSession = {
            runId,
            wrapper,
            initTimeoutId,
            engine: input.settings.engine,
            positionKey: input.positionKey,
            incoming: input.incoming,
        };
        wrapper.start(buildInputGuideInitMessage(input), (msg) => {
            handleInputGuideWorkerMessage(runId, msg);
        });
        return {
            coldClear: {
                ...state.coldClear,
                inputGuide: {
                    ...guide,
                    runId,
                    status: 'thinking',
                    reason: undefined,
                    positionKey: input.positionKey,
                    move: null,
                    usedHold: false,
                },
            },
        };
    },
    cancelInputAiGuide: () => (state): NextState => {
        terminateInputGuideSession();
        const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
        if (guide.status === 'idle' && guide.positionKey === null && guide.move === null) {
            return undefined;
        }
        return {
            coldClear: {
                ...state.coldClear,
                inputGuide: idleInputGuide(state),
            },
        };
    },
    onInputAiGuideInitDone: ({ runId }) => (state): NextState => {
        const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
        const session = inputGuideSession;
        if (!guide.enabled || guide.status !== 'thinking' || guide.runId !== runId
            || session === null || session.runId !== runId) {
            return undefined;
        }
        clearTimeout(session.initTimeoutId);
        if (session.incoming > 0) {
            session.wrapper.requestMove(session.incoming);
        } else {
            session.wrapper.requestMove();
        }
        return undefined;
    },
    onInputAiGuideMoveResult: ({ runId, result }) => (state): NextState => {
        const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
        const session = inputGuideSession;
        if (!guide.enabled || guide.status !== 'thinking' || guide.runId !== runId
            || session === null || session.runId !== runId) {
            return undefined;
        }
        const input = resolveInputGuideInput(state);
        const move = toMove(result);
        if (!input || input.positionKey !== session.positionKey || guide.positionKey !== session.positionKey
            || move === null
            || (input.holdForbidden === true && result.hold)
            || !input.field.canPut(move.type, move.rotation, move.coordinate.x, move.coordinate.y)
            || !input.field.isOnGround(move.type, move.rotation, move.coordinate.x, move.coordinate.y)) {
            terminateInputGuideSession();
            return {
                coldClear: {
                    ...state.coldClear,
                    inputGuide: {
                        ...guide,
                        status: 'unavailable',
                        reason: 'noMove',
                        move: null,
                        usedHold: false,
                    },
                },
            };
        }
        terminateInputGuideSession();
        return {
            coldClear: {
                ...state.coldClear,
                inputGuide: {
                    ...guide,
                    move,
                    status: 'ready',
                    reason: undefined,
                    usedHold: result.hold,
                },
            },
        };
    },
    onInputAiGuideUnavailable: ({ runId }) => (state): NextState => {
        const guide = state.coldClear.inputGuide ?? idleInputGuide(state);
        if (guide.runId !== runId || inputGuideSession?.runId !== runId) {
            return undefined;
        }
        terminateInputGuideSession();
        return {
            coldClear: {
                ...state.coldClear,
                inputGuide: {
                    ...guide,
                    status: 'unavailable',
                    reason: 'engineError',
                    move: null,
                    usedHold: false,
                },
            },
        };
    },
    selectColdClearMode: ({ mode }) => (state) => {
        if (state.coldClear.isRunning || state.coldClear.runType === mode) return undefined;
        return { coldClear: { ...state.coldClear, runType: mode } };
    },
    startColdClearSearch: () => (state): NextState => {
        if (state.coldClear.isRunning || isBlockedByReplayAnalysis(state)) {
            return undefined;
        }

        if (isColdClearSearchBlockedByHoldQueue(state)) {
            M.toast({ html: i18n.ColdClear.InsufficientQueueForHold(), classes: 'top-toast', displayLength: 1500 });
            return undefined;
        }

        if (!state.modal?.coldClearMenu) commitQueuePreviewIfNeeded(state);

        const resolved = resolveSingleSearchInput(state);
        if (!resolved.input) {
            showToast(getSearchValidationError(resolved.error ?? 'targetNotFound'), 1500);
            return clearQueuePreviewIfNeeded(state);
        }
        const { field, page, parsed, searchQueue, target } = resolved.input;
        const settings = effectiveAiSettings(state);
        if (isSoldSlearQueueTooShort(settings.engine, searchQueue)) {
            M.toast({ html: i18n.ColdClear.SoldSlearNeedsNext(), classes: 'top-toast', displayLength: 1500 });
            return clearQueuePreviewIfNeeded(state);
        }

        terminateInputGuideSession();
        if (currentSession) {
            terminateSession(currentSession);
            currentSession = null;
        }

        const runId = nextRunId;
        nextRunId += 1;

        const totalPieces = 1 + searchQueue.queue.length;
        const session: SingleRunSession = {
            runId,
            field,
            engine: settings.engine,
            runType: 'single',
            queueSuffix: parsed.suffix,
            wrapper: new ColdClearWrapper(settings.engine),
            initDone: false,
            incoming: incomingForPage(page),
            targetPageIndex: target.pageIndex,
            resultPages: [],
            hold: searchQueue.hold,
            current: searchQueue.current,
            queue: searchQueue.queue,
            b2b: parsed.b2b,
            b2bLevel: parsed.b2bLevel,
            combo: normalizeCombo(parsed.combo),
            // Sold Slear は各手に NEXT が 1 個以上要るため、最後の 1 個は置けない
            totalMoves: (settings.engine === 'soldSlear' || (settings.holdAllowed && searchQueue.hold === null))
                ? Math.max(0, totalPieces - 1)
                : totalPieces,
            holdAllowed: settings.holdAllowed,
            speculate: settings.speculate,
            nextLimit: settings.nextLimit,
            weightsPreset: settings.weightsPreset,
            thinkMs: settings.thinkMs,
            soldSlearBudget: settings.soldSlearBudget,
            colorize: page.flags.colorize,
        };
        currentSession = session;

        startWorkerSession(session, buildSingleInitMessage(session), () => session.resultPages.length > 0);

        return {
            coldClear: {
                ...state.coldClear,
                runId,
                runType: 'single',
                targetNodeId: target.nodeId,
                result: null,
                isRunning: true,
                abortRequested: false,
                progress: { current: 0, total: session.totalMoves },
                queuePreview: null,
                inputGuide: idleInputGuide(state),
            },
        };
    },

    startColdClearTopThreeSearch: () => (state): NextState => {
        if (state.coldClear.isRunning || isBlockedByReplayAnalysis(state)) {
            return undefined;
        }

        if (isColdClearSearchBlockedByHoldQueue(state)) {
            M.toast({ html: i18n.ColdClear.InsufficientQueueForHold(), classes: 'top-toast', displayLength: 1500 });
            return undefined;
        }

        if (!state.modal?.coldClearMenu) commitQueuePreviewIfNeeded(state);

        const resolved = resolveTopBranchSearchInput(state);
        if (!resolved.input) {
            showToast(getSearchValidationError(resolved.error ?? 'targetNotFound'), 1500);
            return clearQueuePreviewIfNeeded(state);
        }
        const { field, page, parsed, searchQueue, target } = resolved.input;
        const settings = effectiveAiSettings(state);
        if (isSoldSlearQueueTooShort(settings.engine, searchQueue)) {
            M.toast({ html: i18n.ColdClear.SoldSlearNeedsNext(), classes: 'top-toast', displayLength: 1500 });
            return clearQueuePreviewIfNeeded(state);
        }

        terminateInputGuideSession();
        if (currentSession) {
            terminateSession(currentSession);
            currentSession = null;
        }

        const runId = nextRunId;
        nextRunId += 1;

        const topBranchCount = Math.min(
            normalizeTopBranchCount(state.coldClear.topBranchCount),
            aiEngineCapabilities(settings.engine).maxTopBranches,
        );

        const session: Top3RunSession = {
            runId,
            field,
            topBranchCount,
            engine: settings.engine,
            runType: 'top3',
            queueSuffix: parsed.suffix,
            wrapper: new ColdClearWrapper(settings.engine),
            initDone: false,
            incoming: incomingForPage(page),
            targetPageIndex: target.pageIndex,
            hold: searchQueue.hold,
            current: searchQueue.current,
            queue: searchQueue.queue,
            b2b: parsed.b2b,
            b2bLevel: parsed.b2bLevel,
            combo: normalizeCombo(parsed.combo),
            holdAllowed: settings.holdAllowed,
            speculate: settings.speculate,
            weightsPreset: settings.weightsPreset,
            thinkMs: settings.thinkMs,
            soldSlearBudget: settings.soldSlearBudget,
            colorize: page.flags.colorize,
        };
        currentSession = session;

        const ccField = fieldToCC(field);
        const ccHold = searchQueue.hold !== null ? PIECE_TO_CC[searchQueue.hold] : CC_HOLD_NONE;
        const fullQueue = [searchQueue.current, ...searchQueue.queue];
        const initQueue = settings.nextLimit === null
            ? fullQueue
            : fullQueue.slice(0, settings.nextLimit + 1);
        const ccQueue = initQueue.map(p => PIECE_TO_CC[p]);

        const initMsg: CCInitMessage = {
            type: 'init',
            field: ccField,
            hold: ccHold,
            b2b: parsed.b2b,
            combo: normalizeCombo(parsed.combo),
            queue: ccQueue,
            holdAllowed: settings.holdAllowed,
            speculate: settings.speculate,
            weightsPreset: settings.weightsPreset,
            thinkMs: settings.thinkMs,
            ...soldSlearMessageFields(settings.engine, field, parsed.b2bLevel, settings.soldSlearBudget),
        };

        startWorkerSession(session, initMsg, () => false);

        return {
            coldClear: {
                ...state.coldClear,
                runId,
                runType: 'top3',
                targetNodeId: target.nodeId,
                result: null,
                isRunning: true,
                abortRequested: false,
                progress: { current: 0, total: 1 },
                queuePreview: null,
                inputGuide: idleInputGuide(state),
            },
        };
    },

    setColdClearTopBranchCount: ({ count, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const normalizedCount = normalizeTopBranchCount(count);
        if (state.coldClear.topBranchCount === normalizedCount) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { topBranchCount: normalizedCount });
        }

        return {
            coldClear: {
                ...state.coldClear,
                topBranchCount: normalizedCount,
            },
        };
    },

    setColdClearHoldAllowed: ({ holdAllowed, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }
        if (state.coldClear.holdAllowed === holdAllowed) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { holdAllowed });
        }

        return {
            coldClear: {
                ...state.coldClear,
                holdAllowed,
            },
        };
    },

    setColdClearSpeculate: ({ speculate, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }
        if (state.coldClear.speculate === speculate) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { speculate });
        }

        return {
            coldClear: {
                ...state.coldClear,
                speculate,
            },
        };
    },

    setColdClearNextLimit: ({ nextLimit, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const normalizedNextLimit = normalizeNextLimit(nextLimit);
        if (state.coldClear.nextLimit === normalizedNextLimit) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { nextLimit: normalizedNextLimit });
        }

        return {
            coldClear: {
                ...state.coldClear,
                nextLimit: normalizedNextLimit,
            },
        };
    },

    setColdClearWeightsPreset: ({ weightsPreset, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const preset = weightsPreset === 1 ? 1 : 0;
        if (state.coldClear.weightsPreset === preset) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { weightsPreset: preset });
        }

        return {
            coldClear: {
                ...state.coldClear,
                weightsPreset: preset,
            },
        };
    },

    setColdClearQueueFormat: ({ format }) => (state): NextState => {
        const queueFormat = normalizeSolverQueueFormat(format, 'slots');
        if (state.coldClear.isRunning || queueFormat === (state.coldClear.queueFormat ?? 'slots')) {
            return undefined;
        }
        return {
            coldClear: {
                ...state.coldClear,
                queueFormat,
                patternPageIndex: queueFormat === 'pattern' ? state.fumen.currentIndex : null,
            },
        };
    },
    setColdClearPatternText: ({ text }) => (state): NextState => {
        if (state.coldClear.isRunning || text === state.coldClear.patternText) {
            return undefined;
        }
        return { coldClear: { ...state.coldClear, patternText: text } };
    },
    setColdClearThinkMs: ({ thinkMs, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const validMs = COLD_CLEAR_THINK_MS_PRESETS.includes(thinkMs)
            ? thinkMs
            // 廃止した 5s を選んでいた既存ユーザーは、近い実用値の 500ms へ移す。
            : thinkMs === 5000 ? 500 : COLD_CLEAR_THINK_MS_DEFAULT;
        if (state.coldClear.thinkMs === validMs) {
            return undefined;
        }

        if (persist) {
            saveColdClearViewSettings(state, { thinkMs: validMs });
        }

        return {
            coldClear: {
                ...state.coldClear,
                thinkMs: validMs,
            },
        };
    },

    setAiEngine: ({ engine, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
            return undefined;
        }
        const nextEngine = resolveAiEngine(isAiEngineId(engine) ? engine : undefined);
        if (state.coldClear.engine === nextEngine) {
            return undefined;
        }
        if (persist) {
            persistViewSettings(state, { aiEngine: nextEngine });
        }
        // 前のエンジンの INPUT ガイドを残さない。次の同期で新しいエンジンが考え直す
        terminateInputGuideSession();
        return {
            coldClear: {
                ...state.coldClear,
                engine: nextEngine,
                result: null,
                inputGuide: idleInputGuide(state),
            },
        };
    },

    toggleAiEngine: () => (state): NextState => (
        coldClearActions.setAiEngine({ engine: nextAiEngine(resolveAiEngine(state.coldClear.engine)) })(state)
    ),

    // INPUT ガイド欄・リプレイのゴーストから切り替えたときは、盤面から目を離さずに済むよう結果を一言添える
    toggleAiEngineWithToast: () => (state): NextState => {
        const engine = resolveAiEngine(state.coldClear.engine);
        const next = nextAiEngine(engine);
        if (next === engine) {
            return undefined;
        }
        if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
            showToast(i18n.ColdClear.EngineSwitchBusy());
            return undefined;
        }
        showToast(i18n.ColdClear.EngineCurrent(aiEngineDisplayName(next)));
        return coldClearActions.setAiEngine({ engine: next })(state);
    },

    setSoldSlearBudget: ({ budget, persist = true }) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }
        const nextBudget = normalizeSoldSlearBudgetId(budget);
        if (state.coldClear.soldSlearBudget === nextBudget) {
            return undefined;
        }
        if (persist) {
            persistViewSettings(state, { soldSlearBudget: nextBudget });
        }
        return {
            coldClear: {
                ...state.coldClear,
                soldSlearBudget: nextBudget,
            },
        };
    },

    evaluatePlacedSpawnMinoScore: () => (state): NextState => {
        if (state.coldClear.isRunning || isBlockedByReplayAnalysis(state)) {
            return undefined;
        }

        if (!state.modal?.coldClearMenu) commitQueuePreviewIfNeeded(state);

        const resolved = resolvePlacedSpawnInput(state);
        if (!resolved.input) {
            showToast(getPlacedSpawnValidationError(resolved.error ?? 'targetNotFound'), 1500);
            return clearQueuePreviewIfNeeded(state);
        }

        const {
            target,
            parsed,
            page,
            preLockField,
            placedPiece,
        } = resolved.input;
        const settings = effectiveAiSettings(state);
        if (isSoldSlearQueueTooShort(settings.engine, { queue: parsed.queue })) {
            M.toast({ html: i18n.ColdClear.SoldSlearNeedsNext(), classes: 'top-toast', displayLength: 1500 });
            return clearQueuePreviewIfNeeded(state);
        }

        terminateInputGuideSession();
        if (currentSession) {
            terminateSession(currentSession);
            currentSession = null;
        }

        const runId = nextRunId;
        nextRunId += 1;

        const session: PlacedRunSession = {
            runId,
            placedPiece,
            engine: settings.engine,
            runType: 'placed',
            queueSuffix: parsed.suffix,
            wrapper: new ColdClearWrapper(settings.engine),
            initDone: false,
            incoming: incomingForPage(page),
            targetPageIndex: target.pageIndex,
            field: preLockField.copy(),
            initialThinkMs: settings.thinkMs,
            thinkMs: settings.thinkMs,
            soldSlearBudget: settings.soldSlearBudget,
            requestedCandidateCount: settings.engine === 'soldSlear'
                ? aiEngineCapabilities(settings.engine).candidateLimit
                : PLACED_SCORE_INITIAL_CANDIDATE_COUNT,
            retryCount: 0,
            hold: parsed.hold,
            // resolvePlacedSpawnInput で placedPiece.type と一致することを検証済み
            current: placedPiece.type,
            queue: parsed.queue.slice(),
            b2b: parsed.b2b,
            b2bLevel: parsed.b2bLevel,
            combo: normalizeCombo(parsed.combo),
            holdAllowed: settings.holdAllowed,
            speculate: settings.speculate,
            nextLimit: settings.nextLimit,
            weightsPreset: settings.weightsPreset,
        };
        currentSession = session;

        startWorkerSession(session, buildPlacedSpawnInitMessage(session), () => false);

        return {
            coldClear: {
                ...state.coldClear,
                runId,
                runType: 'placed',
                targetNodeId: target.nodeId,
                result: null,
                isRunning: true,
                abortRequested: false,
                progress: { current: 0, total: 1 },
                queuePreview: null,
                inputGuide: idleInputGuide(state),
            },
        };
    },

    appendColdClearOneBagToComment: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        if (!state.modal?.coldClearMenu) commitQueuePreviewIfNeeded(state);

        const pageIndex = state.fumen.currentIndex;
        const resolution = resolveCommentWithPreview(
            state.fumen.pages,
            pageIndex,
            searchPreview(state),
        );
        if (resolution.kind === 'invalidQuizChain') {
            reportCommentResolutionError(resolution, pageIndex);
            return clearQueuePreviewIfNeeded(state);
        }
        if (resolution.text === null) {
            return clearQueuePreviewIfNeeded(state);
        }

        const nextComment = buildCommentWithAppendedOneBag(resolution.text);

        if (state.modal?.coldClearMenu) return withSolverDraft(state, nextComment);
        M.toast({
            html: i18n.ColdClear.OneBagAdded(),
            classes: 'top-toast',
            displayLength: 1200,
        });

        if (!appActions) {
            return undefined;
        }
        const runtimeActions = appActions;

        return sequence(state, [
            () => {
                runtimeActions.setCommentText({ pageIndex, text: nextComment });
                return undefined;
            },
            () => ({
                coldClear: {
                    ...state.coldClear,
                    queuePreview: null,
                },
            }),
        ]);
    },

    toggleInfinitePieceQueue: () => (state): NextState => {
        const enabled = !state.editorUi.infinitePieceQueue;
        if (!enabled) {
            const pageIndex = state.fumen.currentIndex;
            const comment = getCurrentColdClearQueueComment(state);
            const withoutProgress = comment === null ? null : withSevenBagGrayDisplay(
                withSevenBagGrayProgress(comment, undefined), undefined,
            );
            if (!appActions) {
                return coldClearActions.applyInfinitePieceQueueMode({ enabled: false })(state);
            }
            if (withoutProgress !== null && withoutProgress !== comment) {
                appActions.setCommentText({ pageIndex, text: withoutProgress });
            }
            appActions.applyInfinitePieceQueueMode({ enabled: false });
            return undefined;
        }

        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        const spawnedPiece = page?.piece !== undefined && isMinoPiece(page.piece.type)
            ? page.piece.type
            : undefined;
        const currentComment = getCurrentColdClearQueueComment(state) ?? '';
        const parsed = parseQueueStateComment(currentComment);

        if (currentComment.trim() !== '' && parsed === null) {
            M.toast({
                html: i18n.ColdClear.InfiniteBagNonQueueWarning(),
                classes: 'top-toast',
                displayLength: 1800,
            });
        }

        const existingQueue = parsed !== null ? parsed.queue : [];

        // カレントの決定: スポーンミノ > コメントのカレント > NEXT先頭 (取り出してスポーン)
        let nextCurrent: Piece;
        let initialSpawnPiece: Piece | undefined;
        let nextQueue: Piece[];
        if (spawnedPiece !== undefined) {
            nextCurrent = spawnedPiece;
            initialSpawnPiece = undefined;
            nextQueue = fillInfiniteQueueToMinimum(existingQueue, existingQueue.length + 1);
        } else if (parsed !== null && parsed.current !== null) {
            nextCurrent = parsed.current;
            initialSpawnPiece = parsed.current;
            nextQueue = fillInfiniteQueueToMinimum(existingQueue, existingQueue.length + 1);
        } else {
            const filledQueue = fillInfiniteQueueToMinimum(existingQueue, existingQueue.length);
            nextCurrent = filledQueue[0];
            initialSpawnPiece = nextCurrent;
            nextQueue = filledQueue.slice(1);
        }

        const nextComment = parsed === null
            ? buildQueueStateComment(null, nextCurrent, nextQueue, false, 0)
            : buildScoredQueueComment(
                parseScoreFromComment(currentComment) ?? undefined,
                parsed.hold,
                nextCurrent,
                nextQueue,
                parsed.b2b,
                parsed.combo,
                parsed.suffix,
            );
        if (!appActions) {
            return coldClearActions.applyInfinitePieceQueueMode({ enabled: true })(state);
        }

        const runtimeActions = appActions;
        runtimeActions.setCommentText({ pageIndex, text: nextComment });
        if (initialSpawnPiece !== undefined) {
            runtimeActions.spawnPiece({
                piece: initialSpawnPiece,
                srs: state.mode.rotationSystem !== 'classic',
            });
            runtimeActions.changePieceAction({ pieceAction: 'drag' });
        }
        runtimeActions.applyInfinitePieceQueueMode({ enabled: true });
        return undefined;
    },

    setSolverQueueDraft: ({ hold, current, queue, b2b, combo, suffix }) => (state): NextState => {
        if (!state.modal?.coldClearMenu || state.coldClear.isRunning) return undefined;
        const existing = resolveCurrentColdClearMenuQueueState(state);
        if (!existing) return undefined;
        return withSolverDraft(state, buildScoredQueueComment(
            existing.score ?? undefined, hold, current, queue, b2b, combo, suffix ?? existing.suffix,
        ));
    },

    applyInfinitePieceQueueMode: ({ enabled }) => (state): NextState => {
        const progress = resetCurrentSevenBagGrayProgress(enabled)(state);
        return {
            ...progress,
            editorUi: {
                ...state.editorUi,
                infinitePieceQueue: enabled,
                paletteSelection: 'comp',
            },
        };
    },

    swapCurrentPieceWithHoldQueue: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        const hasSpawnedPiece = page && page.piece && isMinoPiece(page.piece.type);

        const parsed = parseQueueCommentFromPage(state.fumen.pages, pageIndex, state.coldClear.queuePreview);
        if (!parsed) {
            showSwapValidationError(hasSpawnedPiece ? 'missingQueue' : 'missingCurrentPiece');
            return undefined;
        }

        let nextSpawnPiece: Piece;
        let nextComment: string;

        if (!hasSpawnedPiece) {
            // スポーンミノなし: カレント (未設定ならNEXT先頭を取り出して) をスポーンする
            if (parsed.current !== null) {
                nextSpawnPiece = parsed.current;
                nextComment = buildScoredQueueComment(
                    parseScoreFromComment(resolveCommentTextWithPreview(
                        state.fumen.pages, pageIndex, state.coldClear.queuePreview,
                    ) ?? '') ?? undefined,
                    parsed.hold, parsed.current, parsed.queue, parsed.b2b, parsed.combo,
                    parsed.suffix);
            } else if (0 < parsed.queue.length) {
                nextSpawnPiece = parsed.queue[0];
                nextComment = buildScoredQueueComment(
                    parseScoreFromComment(resolveCommentTextWithPreview(
                        state.fumen.pages, pageIndex, state.coldClear.queuePreview,
                    ) ?? '') ?? undefined,
                    parsed.hold, nextSpawnPiece, parsed.queue.slice(1), parsed.b2b, parsed.combo,
                    parsed.suffix);
            } else if (parsed.hold !== null) {
                // NEXTを使い切ってHOLDだけが残った: HOLDを取り出してカレントにする
                nextSpawnPiece = parsed.hold;
                nextComment = buildScoredQueueComment(
                    parseScoreFromComment(resolveCommentTextWithPreview(
                        state.fumen.pages, pageIndex, state.coldClear.queuePreview,
                    ) ?? '') ?? undefined,
                    null, nextSpawnPiece, [], parsed.b2b, parsed.combo,
                    parsed.suffix);
            } else {
                showSwapValidationError('missingCurrentPiece');
                return undefined;
            }
        } else {
            // スポーンミノあり: ホールド (未設定ならNEXT先頭) と入れ替える
            const spawnedPiece = page!.piece!.type;
            if (parsed.hold !== null) {
                nextSpawnPiece = parsed.hold;
                nextComment = buildScoredQueueComment(
                    parseScoreFromComment(resolveCommentTextWithPreview(
                        state.fumen.pages, pageIndex, state.coldClear.queuePreview,
                    ) ?? '') ?? undefined,
                    spawnedPiece, nextSpawnPiece, parsed.queue, parsed.b2b, parsed.combo,
                    parsed.suffix);
            } else if (0 < parsed.queue.length) {
                nextSpawnPiece = parsed.queue[0];
                nextComment = buildScoredQueueComment(
                    parseScoreFromComment(resolveCommentTextWithPreview(
                        state.fumen.pages, pageIndex, state.coldClear.queuePreview,
                    ) ?? '') ?? undefined,
                    spawnedPiece, nextSpawnPiece, parsed.queue.slice(1), parsed.b2b, parsed.combo,
                    parsed.suffix);
            } else {
                showSwapValidationError('missingQueue');
                return undefined;
            }
        }

        if (!appActions) {
            return undefined;
        }
        const runtimeActions = appActions;

        const srs = state.mode.rotationSystem !== 'classic';
        return sequence(state, [
            () => {
                runtimeActions.setCommentText({ pageIndex, text: nextComment });
                return undefined;
            },
            () => {
                // HOLD入れ替えは同じNEXTキュー単位の中でカレントを差し替えるだけなので、
                // キュー単位Undoの巻き戻し先（境界）にはしない。
                runtimeActions.spawnPiece({
                    srs, piece: nextSpawnPiece, historyBoundary: false, spawnRotationApplies: true,
                });
                return undefined;
            },
            carryReadyInputGuideAcrossHold,
        ]);
    },

    returnCurrentPieceToQueue: () => (state): NextState => {
        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        if (!page?.piece || !isMinoPiece(page.piece.type)) {
            return undefined;
        }

        const pieceType = page.piece.type;
        const commentText = resolveCommentTextFromPage(state.fumen.pages, pageIndex);
        const parsed = commentText ? parseQueueStateComment(commentText) : null;

        if (!appActions) {
            return undefined;
        }
        const runtimeActions = appActions;

        if (parsed && (parsed.hold !== null || parsed.current !== null || 0 < parsed.queue.length)) {
            // カレント枠を空にして、戻したミノをNEXT先頭に置く
            const newCurrent = parsed.current === pieceType ? null : parsed.current;
            const newQueue = [pieceType, ...parsed.queue];
            const newComment = buildScoredQueueComment(
                parseScoreFromComment(commentText ?? '') ?? undefined,
                parsed.hold,
                newCurrent,
                newQueue,
                parsed.b2b,
                parsed.combo,
                parsed.suffix,
            );
            return sequence(state, [
                () => {
                    runtimeActions.clearPiece();
                    return undefined;
                },
                () => {
                    runtimeActions.setCommentText({ pageIndex, text: newComment });
                    return undefined;
                },
            ]);
        }

        runtimeActions.clearPiece();
        return undefined;
    },

    previewColdClearQueueComment: (
        { hold, current, queue, b2b, combo, suffix, syncCurrentPiece = false },
    ) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const pageIndex = state.fumen.currentIndex;
        const currentComment = resolveCommentTextWithPreview(
            state.fumen.pages,
            pageIndex,
            state.coldClear.queuePreview,
        );
        if (currentComment === null) {
            return undefined;
        }

        const score = parseScoreFromComment(currentComment);
        const parsedCurrentComment = parseQueueStateComment(currentComment);
        const resolvedSuffix = suffix !== undefined ? suffix : parsedCurrentComment?.suffix;
        const nextText = buildScoredQueueComment(
            score === null ? undefined : score,
            hold,
            current,
            queue,
            b2b,
            combo,
            resolvedSuffix,
        );
        const currentPreview = state.coldClear.queuePreview;
        const previewHistoryKey = currentPreview?.pageIndex === pageIndex
            ? currentPreview.historyKey
            : undefined;
        const historyKey = syncCurrentPiece
            ? syncSpawnedPieceFromQueueCurrent(state, current, previewHistoryKey)
            : previewHistoryKey;
        if (
            currentPreview
            && currentPreview.pageIndex === pageIndex
            && currentPreview.text === nextText
            && currentPreview.historyKey === historyKey
            && !currentPreview.seeded
        ) {
            return undefined;
        }

        if (!currentPreview && nextText === currentComment && historyKey === undefined) {
            return undefined;
        }

        return {
            coldClear: {
                ...state.coldClear,
                result: null,
                queuePreview: {
                    pageIndex,
                    text: nextText,
                    ...(historyKey ? { historyKey } : {}),
                },
            },
        };
    },

    applyQuizQueueToCurrentPage: (
        { hold, current, queue, b2bLevel, combo, suffix = '' },
    ) => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const existing = resolveCurrentColdClearMenuQueueState(state);
        if (existing === null) {
            if (canClearCommentForColdClearQueue(state)) {
                appActions?.openInputWindow?.({ tab: 'queue', focus: 'next' });
                showToast(i18n.PieceQueue.NonQueueCommentProtected(), 2500);
            }
            return undefined;
        }

        const nextCurrent = current === null && queue.length > 0 ? queue[0] : current;
        const nextQueue = current === null && queue.length > 0 ? queue.slice(1) : queue.slice();
        const nextB2b = b2bLevel !== undefined ? b2bLevel : existing.b2bLevel;
        const nextCombo = combo !== undefined ? combo : existing.combo;
        const summary = formatQuizQueueText(hold, nextCurrent, nextQueue, suffix);

        const nextState = sequence(state, [
            coldClearActions.previewColdClearQueueComment({
                hold,
                suffix,
                current: nextCurrent,
                queue: nextQueue,
                b2b: nextB2b,
                combo: nextCombo,
                syncCurrentPiece: true,
            }),
            coldClearActions.commitColdClearQueueComment(),
            ...(nextCurrent !== null && isMinoPiece(nextCurrent) ? [(updated: State): NextState => ({
                editorUi: {
                    ...updated.editorUi,
                    ...(updated.editorUi?.primaryTool === 'piece' ? { pieceAction: 'drag' as const } : {}),
                    lastMino: nextCurrent as State['editorUi']['lastMino'],
                },
            })] : []),
        ]);
        if (summary !== '') {
            showToast(i18n.PieceQueue.AppliedToast(summary), 2000);
        }
        return nextState;
    },

    pasteQuizQueueFromClipboard: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const runtimeActions = appActions;
        if (!runtimeActions) {
            return undefined;
        }

        if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.readText) {
            runtimeActions.openInputWindow({ tab: 'queue', focus: 'next' });
            showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500);
            return undefined;
        }

        navigator.clipboard.readText().then((text) => {
            const parsed = parseExplicitQuizQueueInput(text);
            if (parsed === null || !hasAnyQueuePiece(parsed)) {
                showToast(i18n.PieceQueue.InvalidQueueInput(), 2500);
                return;
            }
            runtimeActions.applyQuizQueueToCurrentPage(parsed);
        }).catch(() => {
            runtimeActions.openInputWindow({ tab: 'queue', focus: 'next' });
            showToast(i18n.PieceQueue.ClipboardReadFailed(), 2500);
        });

        return undefined;
    },

    // フィールドにスポーンミノがあるとき、キューのカレント枠に反映する (モーダル表示時に使用)
    seedQueuePreviewFromSpawnedPiece: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        if (!page?.piece || !isMinoPiece(page.piece.type)) {
            return undefined;
        }

        const queueState = resolveCurrentColdClearMenuQueueState(state);
        if (queueState === null || queueState.current === page.piece.type) {
            return undefined;
        }

        const previewed = coldClearActions.previewColdClearQueueComment({
            hold: queueState.hold,
            current: page.piece.type,
            queue: queueState.queue,
            b2b: queueState.b2bLevel,
            combo: queueState.combo,
        })(state);
        if (previewed?.coldClear?.queuePreview) {
            return {
                ...previewed,
                coldClear: {
                    ...previewed.coldClear,
                    queuePreview: {
                        ...previewed.coldClear.queuePreview,
                        seeded: true,
                    },
                },
            };
        }
        return previewed;
    },

    // カレントが空のままでもNEXTが残っていれば、その先頭をカレントへ繰り上げてスポーンする。
    // またカレントが指定済みなのに盤面にスポーンされていない場合もスポーンを同期する (モーダルを閉じるときに使用)
    promoteQueueNextToCurrent: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const queueState = resolveCurrentColdClearMenuQueueState(state);
        if (queueState === null) {
            return undefined;
        }

        if (queueState.current !== null) {
            const page = state.fumen.pages[state.fumen.currentIndex];
            if (page?.piece !== undefined) {
                return undefined;
            }
            return coldClearActions.previewColdClearQueueComment({
                syncCurrentPiece: true,
                hold: queueState.hold,
                current: queueState.current,
                queue: queueState.queue,
                b2b: queueState.b2bLevel,
                combo: queueState.combo,
            })(state);
        }

        if (queueState.queue.length === 0) {
            return undefined;
        }

        return coldClearActions.previewColdClearQueueComment({
            syncCurrentPiece: true,
            hold: queueState.hold,
            current: queueState.queue[0],
            queue: queueState.queue.slice(1),
            b2b: queueState.b2bLevel,
            combo: queueState.combo,
        })(state);
    },

    commitColdClearQueueComment: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const preview = state.coldClear.queuePreview;
        if (!preview) {
            return undefined;
        }

        // 開いたときに自動反映しただけのプレビューは、未編集のまま閉じてもページコメントを書き換えない
        if (preview.seeded) {
            return {
                coldClear: {
                    ...state.coldClear,
                    queuePreview: null,
                },
            };
        }

        const resolution = resolveCommentFromPage(state.fumen.pages, preview.pageIndex);
        if (resolution.kind === 'invalidQuizChain') {
            reportCommentResolutionError(resolution, preview.pageIndex);
        }
        if (!appActions) {
            return undefined;
        }

        if (resolution.kind !== 'invalidQuizChain'
            && resolution.text !== null
            && resolution.text !== preview.text) {
            appActions.setCommentText({
                pageIndex: preview.pageIndex,
                text: preview.text,
                ...(preview.historyKey ? { mergeKey: preview.historyKey } : {}),
            });
        }

        return {
            coldClear: {
                ...state.coldClear,
                queuePreview: null,
            },
        };
    },

    clearCommentForColdClearQueue: () => (state): NextState => {
        if (state.coldClear.isRunning) {
            return undefined;
        }

        const pageIndex = state.fumen.currentIndex;
        if (!appActions) {
            return undefined;
        }

        const historyKey = state.coldClear.queuePreview?.pageIndex === pageIndex
            ? state.coldClear.queuePreview.historyKey
            : undefined;
        appActions.setCommentText({
            pageIndex,
            text: '',
            ...(historyKey ? { mergeKey: historyKey } : {}),
        });

        return {
            coldClear: {
                ...state.coldClear,
                queuePreview: null,
            },
        };
    },

    viewColdClearPage: ({ index }) => (state): NextState => {
        const result = state.coldClear.result;
        if (!result || !result.pages[index]) return undefined;
        return { coldClear: { ...state.coldClear, result: { ...result, index } } };
    },

    selectColdClearBranches: ({ index, selected }) => (state): NextState => {
        const result = state.coldClear.result;
        if (!result || result.kind !== 'top3') return undefined;
        const selection = result.selected.map((value, i) => index === undefined || i === index ? selected : value);
        return { coldClear: { ...state.coldClear, result: { ...result, selected: selection } } };
    },

    dismissColdClearResult: () => state => ({
        coldClear: { ...state.coldClear, result: null },
    }),

    toggleColdClearResultSetup: () => state => ({
        coldClear: { ...state.coldClear, resultSetupOpen: !state.coldClear.resultSetupOpen },
    }),

    importColdClearResult: () => (state): NextState => {
        const { result, isRunning } = state.coldClear;
        if (!result || isRunning || !appActions) return undefined;
        if (!isCurrentColdClearResult(state, result)) {
            showToast(i18n.PcFinder.Import.OriginChanged());
            return coldClearActions.dismissColdClearResult()(state);
        }
        const pages = result.pages.filter((_, index) => result.selected[index]);
        const target = state.tree.enabled ? resolveTargetNode(state) : null;
        if ((state.tree.enabled && !target) || pages.length === 0) return undefined;
        appActions.addColdClearBranches({
            pages,
            parentNodeId: target?.nodeId ?? null,
            focusFirstAdded: true,
            addAsChildChain: result.kind === 'single',
        });
        appActions.changeToTreeViewScreen();
        if (result.kind === 'top3') {
            showToast(i18n.ColdClear.TopBranchesAdded(pages.length));
        }
        return {
            modal: { ...state.modal, coldClearMenu: false },
            coldClear: { ...state.coldClear, result: null, solverDraft: undefined },
        };
    },

    stopColdClearSearch: () => (state): NextState => {
        if (!state.coldClear.isRunning) return undefined;
        const session = currentSession;
        if (session && session.runId === state.coldClear.runId) {
            return finishSearch(state, session, session.runType === 'single' ? session.resultPages : []);
        }
        return {
            coldClear: { ...state.coldClear, isRunning: false, abortRequested: true, progress: null },
        };
    },

    onColdClearInitDone: ({ runId }) => (state): NextState => {
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId) {
            return undefined;
        }
        if (!currentSession || currentSession.runId !== runId) {
            return undefined;
        }
        currentSession.initDone = true;

        if (currentSession.runType === 'single') {
            // Sold Slear は 1 手ごとに main 側で局面を進めて再 init する
            if (currentSession.nextLimit === null && currentSession.engine !== 'soldSlear') {
                const remainingMoves = Math.max(0, currentSession.totalMoves - currentSession.resultPages.length);
                if (currentSession.incoming > 0) {
                    currentSession.wrapper.requestSequence(remainingMoves, currentSession.incoming);
                } else {
                    currentSession.wrapper.requestSequence(remainingMoves);
                }
            } else {
                if (currentSession.incoming > 0) {
                    currentSession.wrapper.requestMove(currentSession.incoming);
                } else {
                    currentSession.wrapper.requestMove();
                }
            }
        } else if (currentSession.runType === 'top3') {
            if (currentSession.incoming > 0) {
                currentSession.wrapper.requestTopMoves(currentSession.topBranchCount, currentSession.incoming);
            } else {
                currentSession.wrapper.requestTopMoves(currentSession.topBranchCount);
            }
        } else {
            if (currentSession.incoming > 0) {
                currentSession.wrapper.requestTopMoves(
                    currentSession.requestedCandidateCount, currentSession.incoming);
            } else {
                currentSession.wrapper.requestTopMoves(currentSession.requestedCandidateCount);
            }
        }
        return undefined;
    },

    onColdClearMoveResult: ({ runId, result }) => (state): NextState => {
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId) {
            return undefined;
        }
        if (!currentSession || currentSession.runId !== runId || currentSession.runType !== 'single') {
            return undefined;
        }

        const session = currentSession;

        if (state.coldClear.abortRequested) {
            return finishSingleSearch(state, session);
        }

        const move = toMove(result);
        if (!move) {
            return finishSingleSearch(state, session);
        }

        const queueTransition = resolveMoveQueueTransition(
            session.hold, session.current, session.queue, result.hold);
        if (!queueTransition || queueTransition.placement.current !== move.type) {
            return finishSingleSearch(state, session);
        }

        // 結果ページには設置前のキュー状態を書き込む (page.piece がそのページのカレントミノに対応する)
        const pageComment = buildSessionQueueComment(
            session,
            result.score,
            queueTransition.placement.hold,
            queueTransition.placement.current,
            queueTransition.placement.queue,
        );

        const resultPage: Page = {
            index: session.resultPages.length,
            field: { obj: session.field.copy() },
            piece: move,
            comment: { text: pageComment },
            flags: {
                lock: true,
                colorize: session.colorize,
                mirror: false,
                rise: false,
                quiz: Quiz.isQuizComment(pageComment),
            },
        };

        session.resultPages.push(resultPage);
        // Replayから引き継いだincomingは現在局面の初手評価だけに使う。
        session.incoming = 0;

        session.field.put(move);
        const clearedLines = countFilledLines(session.field);
        session.field.clearLine();

        session.hold = queueTransition.next.hold;
        session.queue = queueTransition.next.queue;
        if (aiEngineCapabilities(session.engine).reportsChain) {
            session.b2b = result.b2b === undefined ? session.b2b : result.b2b;
            session.combo = normalizeCombo(result.combo);
        } else {
            const chain = advanceF14Chain(
                session.combo, session.b2bLevel, clearedLines,
                toF14Spin(result.s2?.spin), clearedLines > 0 && isFieldEmpty(session.field),
            );
            session.combo = chain.comboAfter;
            session.b2bLevel = chain.b2bAfter;
            session.b2b = chain.b2bAfter > 0;
        }

        if (queueTransition.next.current === null || session.resultPages.length >= session.totalMoves
            || isSoldSlearQueueTooShort(session.engine, session)) {
            return finishSingleSearch(state, session);
        }
        session.current = queueTransition.next.current;

        if (session.nextLimit !== null || session.engine === 'soldSlear') {
            terminateSession(session);
            session.wrapper = new ColdClearWrapper(session.engine);
            startWorkerSession(session, buildSingleInitMessage(session), () => session.resultPages.length > 0);
        }

        return {
            coldClear: {
                ...state.coldClear,
                progress: { current: session.resultPages.length, total: session.totalMoves },
            },
        };
    },

    onColdClearTopMovesResult: ({ runId, results }) => (state): NextState => {
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId) {
            return undefined;
        }

        if (!currentSession || currentSession.runId !== runId) {
            return undefined;
        }

        if (currentSession.runType === 'placed') {
            const session = currentSession;

            if (state.coldClear.abortRequested) {
                return finishSearch(state, session);
            }

            if (session.engine === 'soldSlear') {
                return finishSoldSlearPlacedEvaluation(state, session, results);
            }

            const exactResult = findExactPlacedSpawnResult(
                results,
                session.placedPiece,
            );
            if (!exactResult) {
                if (retryPlacedSpawnEvaluation(session)) {
                    return undefined;
                }

                const outsideTopComment = buildOutsideTopCandidatesQueueComment(
                    session.requestedCandidateCount,
                    session.hold,
                    session.current,
                    session.queue,
                    session.queueSuffix,
                );

                return previewPlacedScore(state, session, outsideTopComment);
            }

            const nextComment = buildPlacedSpawnScoredQueueComment(
                exactResult.score,
                session.hold,
                session.current,
                session.queue,
                session.b2b,
                session.combo,
                session.queueSuffix,
            );
            if (nextComment === null) {
                showToast(i18n.ColdClear.CannotEvaluatePlacedSpawn());
                return finishSearch(state, session);
            }
            return previewPlacedScore(state, session, nextComment);
        }

        if (currentSession.runType !== 'top3') {
            return undefined;
        }

        const session = currentSession;
        const parentPage = state.fumen.pages[session.targetPageIndex];
        if (state.coldClear.abortRequested || !parentPage) {
            return finishSearch(state, session);
        }

        const candidatePages: Page[] = [];

        results.slice(0, session.topBranchCount).forEach((result) => {
            const move = toMove(result);
            if (!move) {
                return;
            }

            // ホールド消費に必要なミノが足りない候補は除外する
            const queueTransition = resolveMoveQueueTransition(
                session.hold, session.current, session.queue, result.hold);
            if (!queueTransition || queueTransition.placement.current !== move.type) {
                return;
            }

            const displayField = session.field.copy();
            const nextField = displayField.copy();
            try {
                nextField.put(move);
                nextField.clearLine();
            } catch (e) {
                return;
            }

            // 各分岐ページには設置前のキュー状態を書き込む (page.piece がカレントミノに対応する)
            const candidateComment = buildSessionQueueComment(
                session,
                result.score,
                queueTransition.placement.hold,
                queueTransition.placement.current,
                queueTransition.placement.queue,
            );
            candidatePages.push({
                index: candidatePages.length,
                field: { obj: displayField },
                piece: move,
                comment: { text: candidateComment },
                flags: {
                    ...parentPage.flags,
                    quiz: Quiz.isQuizComment(candidateComment),
                },
            });
        });

        if (candidatePages.length === 0) {
            showToast(i18n.ColdClear.NoMoveFound());
        }
        return finishSearch(state, session, candidatePages);
    },

    onColdClearNoMove: ({ runId }) => (state): NextState => {
        const session = currentSession;
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId || session?.runId !== runId) {
            return undefined;
        }
        if (session.runType === 'single') return finishSingleSearch(state, session);
        showToast(session.runType === 'placed'
            ? i18n.ColdClear.CannotEvaluatePlacedSpawn() : i18n.ColdClear.NoMoveFound());
        return finishSearch(state, session);
    },

    onColdClearSequenceDone: ({ runId }) => (state): NextState => {
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId
            || currentSession?.runId !== runId || currentSession.runType !== 'single') {
            return undefined;
        }
        return finishSingleSearch(state, currentSession);
    },

    onColdClearError: ({ runId, error }) => (state): NextState => {
        if (!state.coldClear.isRunning || state.coldClear.runId !== runId) {
            return undefined;
        }

        // tslint:disable-next-line:no-console
        console.error('Cold Clear error:', error);

        const session = currentSession;
        const initialOfflineFailure = session
            && session.runId === runId
            && !session.initDone
            && typeof navigator !== 'undefined'
            && !navigator.onLine;
        const hasPartialResults = session
            && session.runId === runId
            && session.runType === 'single'
            && session.resultPages.length > 0;

        if (hasPartialResults) {
            showToast(i18n.ColdClear.WorkerErrorPartial(session.resultPages.length), 2500);
            return finishSingleSearch(state, session);
        }

        if (currentSession && currentSession.runId === runId) {
            terminateSession(currentSession);
            currentSession = null;
        }

        showToast(initialOfflineFailure
            ? i18n.ColdClear.InitialUseRequiresOnline()
            : `${i18n.ColdClear.WorkerError()}: ${error && error.trim() !== '' ? error : 'unknown error'}`, 2500);

        emitFinish(runId);

        return undefined;
    },

    coldClearFinishSearch: (runId: number) => (state): NextState => {
        if (state.coldClear.runId !== runId) {
            return undefined;
        }
        return {
            coldClear: {
                ...state.coldClear,
                isRunning: false,
                abortRequested: false,
                runId: state.coldClear.runId,
                // runType doubles as the mode picked in the menu, so a failed run keeps it for the next run
                targetNodeId: null,
                progress: null,
                queuePreview: null,
            },
        };
    },
};

// Test-only helper: reset module-level state between tests
export function resetForTesting() {
    if (currentSession) {
        currentSession.wrapper.terminate();
    }
    currentSession = null;
    terminateInputGuideSession();
    nextRunId = 1;
    nextInputGuideRunId = 1;
    appActions = null;
}
