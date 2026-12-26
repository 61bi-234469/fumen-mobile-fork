import {
    AnimationState,
    GradientPattern,
    ModeTypes,
    Piece,
    Platforms,
    Screens,
    TouchTypes,
} from './lib/enums';
import type { AiEngineId } from './lib/ai_engine';
import type { SoldSlearBudgetId } from './lib/sold_slear/budget';
import type { DetectedGrid } from './lib/clipboard_parser/types';
import { DEFAULT_SPAWN_ROTATION, SpawnRotationMode } from './lib/spawn_rotation';
import { initialPcFinderState, PcFinderState } from './lib/pc_finder/state';
import { CoverFinderState, initialCoverFinderState } from './lib/cover_finder/state';
import { BoardRateConditionChoices, defaultBoardRateConditionChoices } from './lib/board_rate/conditions';
import { BoardCoverRateSource, defaultBoardCoverRateSource } from './lib/board_rate/cover_source';
import { BoardRateState, initialBoardRateState } from './lib/board_rate/types';
import type { SolverQueueFormat } from './lib/solver_queue';

export type PaletteShortcuts = {
    [key in 'I' | 'L' | 'O' | 'Z' | 'T' | 'J' | 'S' | 'Empty' | 'Gray' | 'Comp']: string;
};

export const defaultPaletteShortcuts: PaletteShortcuts = {
    I: 'KeyQ', L: 'KeyW', O: 'KeyE', Z: 'KeyR', T: 'KeyV', J: 'KeyF', S: 'KeyS',
    Empty: 'KeyD', Gray: 'KeyG', Comp: 'KeyC',
};

export type EditShortcuts = {
    [key in 'InsertPage' | 'PrevPage' | 'NextPage' | 'Menu' | 'ListView' | 'TreeView' | 'EditHome'
        | 'Undo' | 'Redo' | 'Add' | 'Insert' | 'Copy' | 'Cut' | 'MinoBlockToggle' | 'InputShareUrl']: string;
};

export const defaultEditShortcuts: EditShortcuts = {
    InsertPage: 'Space', PrevPage: 'Digit1', NextPage: 'Digit2', Menu: 'KeyM',
    ListView: 'Tab', TreeView: 'KeyT', EditHome: 'KeyH',
    Undo: 'Mod+KeyZ', Redo: 'Mod+KeyY', Add: 'KeyN',
    Insert: 'Mod+KeyV', Copy: 'Mod+KeyC', Cut: 'Mod+KeyX',
    MinoBlockToggle: 'KeyB',
    InputShareUrl: '',
};

export type PieceShortcuts = {
    [key in 'MoveLeft' | 'MoveRight' | 'SoftDrop' | 'HardDrop'
        | 'RotateLeft' | 'RotateRight' | 'Rotate180' | 'Reset' | 'Hold']: string;
};

export const defaultPieceShortcuts: PieceShortcuts = {
    MoveLeft: 'ArrowLeft',
    MoveRight: 'ArrowRight',
    SoftDrop: 'ArrowDown',
    HardDrop: 'Space',
    RotateLeft: 'KeyZ',
    RotateRight: 'KeyX',
    Rotate180: 'KeyA',
    Reset: 'Escape',
    Hold: 'KeyC',
};

export type RotationSystem = 'classic' | 'srs' | 'srsPlus';

export type UserSettingsTab = 'edit' | 'input' | 'keys' | 'general';

export type { InitialScreenSetting } from './lib/initial_screen';

export type EditorSidePanelTab = 'list' | 'tree';

// Reader 内の表示切替。保存しない
export type ReaderView = 'field' | 'list' | 'tree';

export interface ReaderState {
    view: ReaderView;
    listScale: number;
    treeScale: number;
    // 入退場や読み込みで初期化するたびに進める。一覧のスクロール位置の破棄に使う
    session: number;
}

export type PrimaryTool = 'paint' | 'piece' | 'select';
export type InputGuideUnavailableReason =
    'preview' | 'unsupportedPage' | 'noQueue' | 'pieceMismatch' | 'shortQueue' | 'lineClear' | 'noMove'
    | 'engineError';
export type PaintTool = 'pen' | 'fill' | 'fillRow';
export type PieceAction = 'spawn' | 'drag';
export type EditorInspector = 'none' | 'utils' | 'flags';
export type PaletteSelection = Piece | 'comp';
export type PieceQueueFocus = 'hold' | 'current' | 'next';
export type InputWindowTab = 'state' | 'garbage' | 'queue';
export type ImagePreviewFormat = 'png' | 'gif';
export type ImagePreviewLayout = 'list' | 'tree';
export type ImagePreviewScope = 'all' | 'left' | 'current';
export type ImagePreviewZoomMode = 'fit' | 'actual';

export interface ImagePreviewState {
    format: ImagePreviewFormat;
    layout: ImagePreviewLayout;
    scope: ImagePreviewScope;
    zoomMode: ImagePreviewZoomMode;
    previewUrl: string | null;
    filenamePrefix: string;
    mimeType: 'image/png' | 'image/gif';
    error: string | null;
    revision: number;
}

export interface ImageImportState {
    imageUrl: string;
    imageWidth: number;
    imageHeight: number;
    grid: DetectedGrid;
    autoGrid: DetectedGrid | null;
    autoDetected: boolean;
    includeSmallMarkers: boolean;
    field: Field;
    unknownCellCount: number;
    nonEmptyCount: number;
    revision: number;
}
// PIECE状態の右列レイアウト。'select'＝カレントミノ選択重視（パレット表示）、
// 'play'＝テトリス操作重視（HOLD/NEXTキュー表示）
export type PieceLayoutMode = 'play' | 'select';
export type QueueInputMode = 'slots' | 'quiz';
export type SolverTool = 'ai' | 'pc' | 'cover';

export interface InputSavedState {
    field: Field;
    piece?: Move;
    flags: {
        lock: boolean;
        mirror: boolean;
        rise: boolean;
    };
    commentText: string;
    internal?: Page['internal'];
    stats: InputStats;
}

// SPAWNミノ⇄ペイントの相互変換トグルの一時状態。永続化しない。
// pickArmed は「候補をハイライトして、次のフィールドタップで対象を決める」待機状態。
// ミノ化の対象は必ずユーザーがタップして決めるため、自動対象の記憶は持たない。
export interface SpawnMinoToggleState {
    pickArmed: boolean;
}

export const initialSpawnMinoToggleState: SpawnMinoToggleState = {
    pickArmed: false,
};

export interface SelectionRect {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
}

export interface FloatingSelection {
    cells: Piece[];
    width: number;
    height: number;
    sourceRect: SelectionRect | null;
    targetX: number;
    targetY: number;
    pointerOffsetX: number;
    pointerOffsetY: number;
    firstTapPending?: boolean;
    firstTapInProgress?: boolean;
    forceEmpty?: boolean;
}

export interface RectSelectState {
    status: 'none' | 'selecting' | 'selected' | 'floating';
    rect: SelectionRect | null;
    anchorIndex: number | null;
    floating: FloatingSelection | null;
    reselectOnNextTouch?: boolean;
}

export interface EditorPart {
    id: string;
    slot: Piece;
    width: number;
    height: number;
    cells: Piece[];
    pinned: boolean;
    createdAt: number;
}

export interface PartsState {
    items: EditorPart[];
    selectedId: string | null;
    blackTransparent: boolean;
}

export const DEFAULT_PIECE_SHORTCUT_DAS_FRAMES = 10;
// 0以下のときはDAS経過後、毎フレーム端まで移動を適用し続ける
export const DEFAULT_PIECE_SHORTCUT_ARR_FRAMES = 1;
export const DEFAULT_PIECE_SHORTCUT_DAS_CUT_FRAMES = 0;
export const DEFAULT_PIECE_SHORTCUT_SDF = Infinity;
export const DEFAULT_PIECE_SHORTCUT_SOFT_DROP_PRIORITY = false;
export const DEFAULT_GIF_FRAME_DELAY_MS = 500;
// ページローテーション: 保持するページ数の上限。0は上限なし（既定）。
export const DEFAULT_PAGE_ROTATION_LIMIT = 0;
export const PAGE_ROTATION_LIMIT_MIN = 0;
export const PAGE_ROTATION_LIMIT_MAX = 999;

export const normalizePageRotationLimit = (limit: number): number => {
    if (!Number.isFinite(limit)) {
        return DEFAULT_PAGE_ROTATION_LIMIT;
    }
    return Math.min(PAGE_ROTATION_LIMIT_MAX, Math.max(PAGE_ROTATION_LIMIT_MIN, Math.round(limit)));
};
import { TreeState, initialTreeState } from './lib/fumen/tree_types';
import { HyperStage } from './lib/hyper';
import { PageEnv } from './env';
import { Block } from './state_types';
import { PrimitivePage } from './history_task';
import { generateKey } from './lib/random';
import konva from 'konva';
import { Move, Page } from './lib/fumen/types';
import { Field } from './lib/fumen/field';
import { getURLQuery } from './params';
import { loadBlackTransparentPaste, loadParts } from './lib/parts';
import { initialRectSelectState } from './lib/rect_selection';
import { InitialScreenSetting, startupScreenSettingFrom } from './lib/initial_screen';
import { InputRotationEvidence } from './lib/comment_metadata';
import { InputStats, PlacementResult } from './lib/input_stats';
import { InputGarbageSegment } from './lib/input_replay';
import { ReplayIR } from './lib/ttrm/types';

export type ReplayPhase = 'empty' | 'parsing' | 'playing' | 'failed';

// 手番送りボタンがどちらのプレイヤーの lock を刻むか（FR-22）
export type ReplayStepBasis = 'self' | 'opponent';

// 自動再生の速度倍率（FR-27）。localStorage には保存しない。
export type ReplaySpeed = 0.25 | 0.5 | 1 | 2 | 4;
export const REPLAY_SPEEDS: ReplaySpeed[] = [0.25, 0.5, 1, 2, 4];
export const DEFAULT_REPLAY_SPEED: ReplaySpeed = 1;
export const DEFAULT_REPLAY_SHOW_OPPONENT = true;

// Cold Clear によるリプレイ解析（手評価グラフ）。結果は永続化しない。
export type ReplayAnalysisStatus = 'idle' | 'running' | 'done' | 'aborted' | 'failed';
export type ReplayMoveEvalStatus = 'pending' | 'ok' | 'unmatched' | 'skipped' | 'failed';

export interface ReplayMoveEval {
    index: number;   // 手番（1..L）
    frame: number;   // lock frame。グラフの x はこれだけで決まる
    status: ReplayMoveEvalStatus;
    bestScore?: number;
    playedScore?: number;
    loss?: number;
    rank?: number;
    candidateCount?: number;
}

export interface ReplayAnalysisState {
    // roundIndex / selfPlayerId / requestId / エンジン / 探索設定 を連結した無効化キー。
    // 現在のキーと一致しない結果は捨てる（IR 差し替え・ラウンド変更・自陣入れ替え・エンジン切替対策）。
    key: string | null;
    status: ReplayAnalysisStatus;
    runId: number;
    thinkMs: number;
    // Sold Slear で解析するときの探索予算（Cold Clear の thinkMs とは別に保存する）
    soldSlearBudget: SoldSlearBudgetId;
    // 結果を出したエンジン。loss はこのエンジンの評価軸（Sold Slear は順位差）で解釈する
    engine: AiEngineId;
    progress: { current: number, total: number };
    moves: ReplayMoveEval[];
    error?: string;
}

// lib/cold_clear/replay_analysis.ts の ANALYSIS_THINK_MS_DEFAULT と同値。
// states.ts は広く import されるため、Engine を引き込む解析モジュールへは依存しない。
export const DEFAULT_REPLAY_ANALYSIS_THINK_MS = 100;

export const initialReplayAnalysisState: ReplayAnalysisState = {
    key: null,
    status: 'idle',
    runId: 0,
    thinkMs: DEFAULT_REPLAY_ANALYSIS_THINK_MS,
    soldSlearBudget: 'standard',
    engine: 'coldClear',
    progress: { current: 0, total: 0 },
    moves: [],
    error: undefined,
};

export interface ReplayState {
    phase: ReplayPhase;
    fileName?: string;
    // 解析結果。サイズが大きいため immutable 更新の対象にせず、差し替えは取り込み時のみ。
    ir?: ReplayIR;
    // インポート試行ごとに一意な ID。File.text() / Worker 応答が古い試行のものであれば
    // 状態を更新しないための照合に使う（複数ファイル連続選択・リセットの競合対策）。
    requestId: number;
    selection: {
        roundIndex: number;
        selfPlayerId: string | null;
    };
    // P2 §3-2: フレームが共通軸で唯一の真実。両者の index は frame と整合させる。
    cursor: {
        frame: number;
        selfIndex: number;
        opponentIndex: number;
        stepBasis: ReplayStepBasis;
        // 手番送りで止めた状態か。true の間だけ、基準プレイヤーの盤面を
        // 「接地直前（設置済み・未確定）」で描く。永続化しない。
        turnStop: boolean;
    };
    playback: {
        status: AnimationState;
        speed: ReplaySpeed;
    };
    // 先頭／末尾への大きなジャンプだけを誤タッチから保護する。永続化しない。
    endpointJumpLocked: boolean;
    view: {
        showOpponent: boolean;
        // ツールバーの ⋮ メニュー。confirmReset はクリアの確認待ち。永続化しない。
        menu?: 'open' | 'confirmReset';
        // 解析結果（グラフ・サマリ）の開閉。未指定なら PC は開き、スマホは畳む。
        analysisOpen?: boolean;
    };
    analysis: ReplayAnalysisState;
    error?: { stage: string; message: string };
}

export const initialReplayState: ReplayState = {
    phase: 'empty',
    fileName: undefined,
    ir: undefined,
    requestId: 0,
    selection: {
        roundIndex: 0,
        selfPlayerId: null,
    },
    cursor: {
        frame: 0,
        selfIndex: 0,
        opponentIndex: 0,
        stepBasis: 'self',
        turnStop: false,
    },
    playback: {
        status: AnimationState.Pause,
        speed: DEFAULT_REPLAY_SPEED,
    },
    endpointJumpLocked: false,
    view: {
        showOpponent: DEFAULT_REPLAY_SHOW_OPPONENT,
    },
    analysis: initialReplayAnalysisState,
    error: undefined,
};

const VERSION = PageEnv.Version;

const getInitialScreen = (): Screens => {
    const urlQuery = getURLQuery();
    const screen = urlQuery.get('screen');
    if (screen === 'list') {
        return Screens.ListView;
    }
    if (screen === 'edit' || screen === 'editor') {
        return Screens.Editor;
    }
    if (screen === 'read' || screen === 'reader') {
        return Screens.Reader;
    }
    if (window.location.hash.includes('#/edit')) {
        return Screens.Editor;
    }
    // memento.ts は states.ts に依存するため、ここでは localStorage を直接読む。
    try {
        const settings = JSON.parse(localStorage.getItem('user-settings@1') ?? '{}');
        const screenSetting = startupScreenSettingFrom({
            settings,
            urlFumen: urlQuery.get('d'),
            storedFumen: localStorage.getItem('data@1'),
        });
        switch (screenSetting) {
        case 'editor':
            return Screens.Editor;
        case 'list':
        case 'tree':
            return Screens.ListView;
        }
    } catch {
        // Ignore malformed persisted settings.
    }
    return Screens.Reader;
};

// Immutableにする
export interface ColdClearResult {
    kind: 'single' | 'top3' | 'placed';
    pages: Page[];
    pageIndex: number;
    originPages: Page[];
    index: number;
    selected: boolean[];
    rank?: string;
}

export interface State {
    field: Block[];
    sentLine: Block[];
    comment: {
        text: string;
        isChanged: boolean;
        changeKey: string;
    };
    display: {
        width: number;
        height: number;
    };
    hold?: Piece;
    nexts?: Piece[];
    play: {
        status: AnimationState;
        intervalTime: number;
    };
    fumen: {
        currentIndex: number;
        maxPage: number;
        pages: Page[];
        guideLineColor: boolean;
    };
    cache: {
        currentInitField: Field;
        taskKey?: string;
    };
    modal: {
        menu: boolean;
        userSettings: boolean;
        listViewReplace: boolean;
        listViewMenu: boolean;
        treeDisableConfirm: boolean;
        coldClearMenu: boolean;
        inputWindow: boolean;
        imagePreview: boolean;
        imageImport: boolean;
        pcFinder: boolean;
        coverFinder: boolean;
        releaseNotes: boolean;
    };
    temporary: {
        userSettings: {
            ghostVisible: boolean;
            deleteSpawnMinoOnPaintDrag: boolean;
            paintPaletteMinoDesign: boolean;
            keepGrayOnPaintDrag: boolean;
            initialScreen: InitialScreenSetting;
            openTreeScreenOnTreeData: boolean;
            utilsMenuPinned: boolean;
            loop: boolean;
            shortcutLabelVisible: boolean;
            gradient: string;
            paletteShortcuts: PaletteShortcuts;
            editShortcuts: EditShortcuts;
            pieceShortcuts: PieceShortcuts;
            pieceShortcutDasFrames: number;
            pieceShortcutArrFrames: number;
            pieceShortcutDasCutFrames: number;
            pieceShortcutSdf: number;
            pieceShortcutSoftDropPriority: boolean;
            pieceSpawnRotation: SpawnRotationMode;
            rotationSystem: RotationSystem;
            sevenBagGrayEnabled: boolean;
            pageRotationLimit: number;
            grayAfterLineClear: boolean;
            flagsHidden: boolean;
            boardInfoVisible: boolean;
            boardPcRateVisible: boolean;
            boardCoverRateVisible: boolean;
            boardCoverRateSource: BoardCoverRateSource;
            boardRateConditions: BoardRateConditionChoices;
        };
        userSettingsTab: UserSettingsTab;
        inputWindowTab: InputWindowTab;
        // Queueタブを開いたときだけ、閉じる際にキューを確定する
        inputWindowQueueVisited: boolean;
        pieceQueueFocus: PieceQueueFocus;
        // INPUTウィンドウのせり上がりタブで編集中の区間（タブを離れるか閉じるまでページには反映しない）
        inputGarbageSegments: InputGarbageSegment[];
        imagePreview: ImagePreviewState | null;
        imageImport: ImageImportState | null;
        listViewImportText: string;
        reloading: boolean;
        updateFound: boolean;
        releaseNotesUnread: boolean;
    };
    handlers: {
        animation?: ReturnType<typeof setInterval>;
        // Replay 画面専用のクロック（FR-23）。Reader の animation とは意味も速度も違う。
        replayClock?: ReturnType<typeof setInterval>;
    };
    events: {
        piece?: Piece;
        drawing: boolean;
        pieceDragFromPaint?: boolean;
        // 右クリックストロークの種別。'erase' は消しゴム継続、'suppressed' は選択プレビュー取消で
        // 消費済み。ストローク補間の内側でも右クリック中だと分かるようにするために持つ。
        rightStroke?: 'erase' | 'suppressed';
        // keepGrayOnPaintDrag が有効で、グレー以外のセルからストロークを始めたとき true
        preserveGray?: boolean;
        inferences: number[];
        prevPage?: PrimitivePage;
        updated: boolean;
        // ストローク補間用: 現在のストロークで直前に触れたセル（field / sent line 別）
        lastTouchedIndex?: number;
        lastTouchedSentIndex?: number;
        lastPieceManipulation?: InputRotationEvidence;
        lastInputPlacement?: PlacementResult;
    };
    mode: {
        screen: Screens;
        type: ModeTypes;
        touch: TouchTypes;
        piece: Piece | undefined;
        ghostVisible: boolean;
        deleteSpawnMinoOnPaintDrag: boolean;
        paintPaletteMinoDesign: boolean;
        // 非グレーから始めた塗りドラッグでは、通過したグレーを上書き・削除しない
        keepGrayOnPaintDrag: boolean;
        flagsHidden: boolean;
        // Edit画面の盤面の上端に高さ・ブロック数・空きマス・PCのライン数を出す
        boardInfoVisible: boolean;
        // 同じ場所に、SOLVEの設定で求めたPC / COVERの成功率を出す。boardInfoVisibleとは独立
        boardPcRateVisible: boolean;
        boardCoverRateVisible: boolean;
        // COVERの対象。現在のページの色付きミノか、同じ形のすべての組み方(Congruent)か
        boardCoverRateSource: BoardCoverRateSource;
        // 成功率を出す条件。SOLVEのConditionに合わせるものと、固定のもの
        boardRateConditions: BoardRateConditionChoices;
        initialScreen: InitialScreenSetting;
        openTreeScreenOnTreeData: boolean;
        // UTILSメニューを選択後も閉じず、背景の暗転とクリック遮断も行わない
        utilsMenuPinned: boolean;
        loop: boolean;
        shortcutLabelVisible: boolean;
        gradient: {
            [piece in Piece]?: GradientPattern;
        };
        paletteShortcuts: PaletteShortcuts;
        editShortcuts: EditShortcuts;
        pieceShortcuts: PieceShortcuts;
        pieceShortcutDasFrames: number;
        pieceShortcutArrFrames: number;
        pieceShortcutDasCutFrames: number;
        pieceShortcutSdf: number;
        pieceShortcutSoftDropPriority: boolean;
        pieceSpawnRotation: SpawnRotationMode;
        gifFrameDelayMs: number;
        rotationSystem: RotationSystem;
        sevenBagGrayEnabled: boolean;
        pageRotationLimit: number;
    };
    history: {
        undoCount: number;
        redoCount: number;
    };
    listView: {
        dragState: {
            draggingIndex: number | null;
            dropTargetIndex: number | null;
        };
        scale: number;
        trimTopBlank: boolean;
        shortenUrls: boolean;
        exportShowPageNumbers: boolean;
        exportShowComments: boolean;
        exportScope: 'all' | 'left';
        importMode: 'import' | 'add';
        menuTab: 'export' | 'import';
        exportImageOptionsOpen: boolean;
        exportOtherSitesOpen: boolean;
        imagePreviewOptionsOpen: boolean;
        settingsOpened: boolean;
    };
    editorPanel: {
        enabled: boolean;
        tab: EditorSidePanelTab;
        width: number | null;
    };
    // ページ表示タップで開くサムネイルスライダー。保存しない一時UI
    pageStrip: {
        open: boolean;
    };
    reader: ReaderState;
    editorUi: {
        primaryTool: PrimaryTool;
        previousPrimaryTool?: Exclude<PrimaryTool, 'piece'>;
        // INPUTのEDITボタンの戻り先。'piece' はPIECE（選択レイアウト）を指す
        inputReturnTool?: PrimaryTool;
        paintTool: PaintTool;
        pieceAction: PieceAction;
        inspector: EditorInspector;
        paletteSelection: PaletteSelection;
        previousPaletteSelection?: PaletteSelection;
        lastMino: Piece.I | Piece.L | Piece.O | Piece.Z | Piece.T | Piece.J | Piece.S;
        infinitePieceQueue: boolean;
        pieceLayout: PieceLayoutMode;
        queueInputMode: QueueInputMode;
        solverTool: SolverTool;
        inputSavedState: InputSavedState | null;
        bottomSlot: 'sentLine' | 'tray';
        spawnMinoToggle: SpawnMinoToggleState;
    };
    rectSelect: RectSelectState;
    parts: PartsState;
    tree: TreeState;
    replay: ReplayState;
    coldClear: {
        isRunning: boolean;
        abortRequested: boolean;
        runId: number;
        runType: ColdClearResult['kind'];
        result: ColdClearResult | null;
        // Narrow screens only: whether the search settings are shown above a result
        resultSetupOpen?: boolean;
        targetNodeId: string | null;
        progress: { current: number; total: number } | null;
        topBranchCount: number;
        holdAllowed: boolean;
        speculate: boolean;
        nextLimit: number | null;
        weightsPreset: number;
        thinkMs: number;
        // エディタ AI とリプレイ解析で共有するエンジン選択
        engine: AiEngineId;
        soldSlearBudget: SoldSlearBudgetId;
        solverDraft?: { pageIndex: number; originPage: Page; originComment: string | null; text: string };
        queuePreview: { pageIndex: number; text: string; historyKey?: string; seeded?: boolean } | null;
        // Notation of the AI tab's queue editor; Slots when unset
        queueFormat?: SolverQueueFormat;
        // Page the Pattern notation was picked on; opening the AI tab there keeps it over the comment queue
        patternPageIndex?: number | null;
        // Pattern the AI tab draws a queue from; *p7 when unset
        patternText?: string;
        inputGuide: {
            enabled: boolean;
            status: 'idle' | 'thinking' | 'ready' | 'unavailable';
            // status が 'unavailable' のときだけ入る。ボタンに理由を短く表示する
            reason?: InputGuideUnavailableReason;
            runId: number;
            positionKey: string | null;
            move: Move | null;
            usedHold: boolean;
        };
    };
    pcFinder: PcFinderState;
    coverFinder: CoverFinderState;
    // 盤面情報の下に出す成功率。キーが今の盤面と一致する間だけ表示する
    boardRate: BoardRateState;
    version: string;
    platform: Platforms;
}

export const initState: Readonly<State> = {
    field: Array.from({ length: 230 }).map((ignore) => {
        return { piece: Piece.Empty };
    }),
    sentLine: Array.from({ length: 10 }).map((ignore) => {
        return { piece: Piece.Empty };
    }),
    comment: {
        text: '',
        isChanged: false,
        changeKey: generateKey(),
    },
    display: {
        width: window.document.body.clientWidth,
        height: window.document.body.clientHeight,
    },
    hold: undefined,
    nexts: undefined,
    play: {
        status: AnimationState.Pause,
        intervalTime: 1500,
    },
    fumen: {
        currentIndex: 0,
        maxPage: 1,
        pages: [{
            index: 0,
            comment: {
                text: '',
            },
            field: {
                obj: new Field({}),
            },
            flags: {
                colorize: true,
                lock: true,
                mirror: false,
                quiz: false,
                rise: false,
            },
        }],
        guideLineColor: true,
    },
    cache: {
        currentInitField: new Field({}),
        taskKey: undefined,
    },
    modal: {
        menu: false,
        userSettings: false,
        listViewReplace: false,
        listViewMenu: false,
        treeDisableConfirm: false,
        coldClearMenu: false,
        inputWindow: false,
        imagePreview: false,
        imageImport: false,
        pcFinder: false,
        coverFinder: false,
        releaseNotes: false,
    },
    temporary: {
        userSettings: {
            ghostVisible: true,
            deleteSpawnMinoOnPaintDrag: true,
            paintPaletteMinoDesign: true,
            keepGrayOnPaintDrag: false,
            initialScreen: 'reader',
            openTreeScreenOnTreeData: true,
            utilsMenuPinned: false,
            loop: false,
            shortcutLabelVisible: false,
            gradient: '0000000',
            paletteShortcuts: { ...defaultPaletteShortcuts },
            editShortcuts: { ...defaultEditShortcuts },
            pieceShortcuts: { ...defaultPieceShortcuts },
            pieceShortcutDasFrames: DEFAULT_PIECE_SHORTCUT_DAS_FRAMES,
            pieceShortcutArrFrames: DEFAULT_PIECE_SHORTCUT_ARR_FRAMES,
            pieceShortcutDasCutFrames: DEFAULT_PIECE_SHORTCUT_DAS_CUT_FRAMES,
            pieceShortcutSdf: DEFAULT_PIECE_SHORTCUT_SDF,
            pieceShortcutSoftDropPriority: DEFAULT_PIECE_SHORTCUT_SOFT_DROP_PRIORITY,
            pieceSpawnRotation: DEFAULT_SPAWN_ROTATION,
            rotationSystem: 'srs',
            sevenBagGrayEnabled: false,
            pageRotationLimit: DEFAULT_PAGE_ROTATION_LIMIT,
            grayAfterLineClear: false,
            flagsHidden: true,
            boardInfoVisible: false,
            boardPcRateVisible: false,
            boardCoverRateVisible: false,
            boardCoverRateSource: defaultBoardCoverRateSource,
            boardRateConditions: defaultBoardRateConditionChoices,
        },
        userSettingsTab: 'edit',
        inputWindowTab: 'state',
        inputWindowQueueVisited: false,
        pieceQueueFocus: 'next',
        inputGarbageSegments: [],
        imagePreview: null,
        imageImport: null,
        listViewImportText: '',
        reloading: false,
        updateFound: false,
        releaseNotesUnread: false,
    },
    handlers: {
        animation: undefined,
        replayClock: undefined,
    },
    events: {
        piece: undefined,  // 描画処理中のピースの種類
        drawing: false,
        pieceDragFromPaint: false,
        rightStroke: undefined,
        inferences: [],
        prevPage: undefined,
        updated: false,
        lastTouchedIndex: undefined,
        lastTouchedSentIndex: undefined,
    },
    mode: {
        screen: getInitialScreen(),
        type: ModeTypes.DrawingTool,
        touch: TouchTypes.Drawing,
        piece: undefined,  // UI上で選択されているのピースの種類
        ghostVisible: true,
        deleteSpawnMinoOnPaintDrag: true,
        paintPaletteMinoDesign: true,
        keepGrayOnPaintDrag: false,
        flagsHidden: true,
        boardInfoVisible: false,
        boardPcRateVisible: false,
        boardCoverRateVisible: false,
        boardCoverRateSource: defaultBoardCoverRateSource,
        boardRateConditions: defaultBoardRateConditionChoices,
        initialScreen: 'reader',
        openTreeScreenOnTreeData: true,
        utilsMenuPinned: false,
        loop: false,
        shortcutLabelVisible: false,
        gradient: {},
        paletteShortcuts: { ...defaultPaletteShortcuts },
        editShortcuts: { ...defaultEditShortcuts },
        pieceShortcuts: { ...defaultPieceShortcuts },
        pieceShortcutDasFrames: DEFAULT_PIECE_SHORTCUT_DAS_FRAMES,
        pieceShortcutArrFrames: DEFAULT_PIECE_SHORTCUT_ARR_FRAMES,
        pieceShortcutDasCutFrames: DEFAULT_PIECE_SHORTCUT_DAS_CUT_FRAMES,
        pieceShortcutSdf: DEFAULT_PIECE_SHORTCUT_SDF,
        pieceShortcutSoftDropPriority: DEFAULT_PIECE_SHORTCUT_SOFT_DROP_PRIORITY,
        pieceSpawnRotation: DEFAULT_SPAWN_ROTATION,
        gifFrameDelayMs: DEFAULT_GIF_FRAME_DELAY_MS,
        rotationSystem: 'srs',
        sevenBagGrayEnabled: false,
        pageRotationLimit: DEFAULT_PAGE_ROTATION_LIMIT,
    },
    history: {
        undoCount: 0,
        redoCount: 0,
    },
    listView: {
        dragState: {
            draggingIndex: null,
            dropTargetIndex: null,
        },
        scale: 1.0,
        trimTopBlank: false,
        shortenUrls: false,
        exportShowPageNumbers: true,
        exportShowComments: true,
        exportScope: 'all',
        importMode: 'import',
        menuTab: 'export',
        exportImageOptionsOpen: false,
        exportOtherSitesOpen: false,
        imagePreviewOptionsOpen: false,
        settingsOpened: false,
    },
    editorPanel: {
        enabled: false,
        tab: 'list',
        width: null,
    },
    pageStrip: {
        open: false,
    },
    reader: {
        view: 'field',
        listScale: 1.0,
        treeScale: 1.0,
        session: 0,
    },
    editorUi: {
        primaryTool: 'paint',
        previousPrimaryTool: undefined,
        paintTool: 'pen',
        pieceAction: 'spawn',
        inspector: 'none',
        paletteSelection: 'comp',
        previousPaletteSelection: undefined,
        lastMino: Piece.T,
        infinitePieceQueue: false,
        pieceLayout: 'select',
        queueInputMode: 'slots',
        solverTool: 'ai',
        inputSavedState: null,
        bottomSlot: 'tray',
        spawnMinoToggle: initialSpawnMinoToggleState,
    },
    rectSelect: initialRectSelectState,
    replay: initialReplayState,
    parts: {
        items: loadParts(),
        selectedId: null,
        blackTransparent: loadBlackTransparentPaste(),
    },
    tree: initialTreeState,
    coldClear: {
        isRunning: false,
        abortRequested: false,
        runId: 0,
        runType: 'single',
        result: null,
        targetNodeId: null,
        progress: null,
        topBranchCount: 5,
        holdAllowed: true,
        speculate: true,
        nextLimit: null,
        weightsPreset: 0,
        thinkMs: 1000,
        engine: 'coldClear',
        soldSlearBudget: 'standard',
        queuePreview: null,
        inputGuide: {
            enabled: false,
            status: 'idle',
            runId: 0,
            positionKey: null,
            move: null,
            usedHold: false,
        },
    },
    pcFinder: initialPcFinderState,
    coverFinder: initialCoverFinderState,
    boardRate: initialBoardRateState,
    version: VERSION,
    platform: getPlatform(),
};

export const resources = {
    modals: {
        menu: undefined as any,
        userSettings: undefined as any,
        listViewReplace: undefined as any,
        listViewMenu: undefined as any,
        treeDisableConfirm: undefined as any,
        inputWindow: undefined as any,
        imagePreview: undefined as any,
        imageImport: undefined as any,
        releaseNotes: undefined as any,
    },
    konva: createKonvaObjects(),
    comment: undefined as ({ text: string, pageIndex: number } | undefined),
};

interface Box {
    background: konva.Rect;
    pieces: konva.Rect[];
}

// konvaオブジェクトの作成
// 作成コストはやや大きめなので、必要なものは初めに作成する
function createKonvaObjects() {
    const obj = {
        stage: new HyperStage(),
        event: {} as konva.Rect,
        background: {} as konva.Rect,
        fieldMarginLine: {} as konva.Line,
        selectionFrame: {} as konva.Rect,
        inputAiGuideBlocks: [] as konva.Rect[],
        fieldBlocks: [] as konva.Rect[],
        sentBlocks: [] as konva.Rect[],
        hold: {} as Box,
        nexts: [] as Box[],
        layers: {
            // background and boxes never receive pointer events; disabling listening skips
            // their hit-canvas draws and per-event getImageData readbacks.
            background: new konva.Layer({ name: 'background', listening: false }),
            field: new konva.Layer({ name: 'field' }),
            boxes: new konva.Layer({ name: 'boxes', listening: false }),
            overlay: new konva.Layer({ name: 'overlay' }),
        },
    };
    const layers = obj.layers;

    // 背景
    {
        const rect = new konva.Rect({
            strokeWidth: 0,
            opacity: 1,
        });

        obj.background = rect;
        layers.background.add(rect);
    }

    // プレイエリアとせり上がりの間
    {
        const line = new konva.Line({
            points: [],
        });

        obj.fieldMarginLine = line;
        layers.background.add(line);
    }

    // フィールドブロック
    {
        const rects = Array.from({ length: 23 * 10 }).map(() => {
            return new konva.Rect({
                strokeWidth: 0,
                opacity: 1,
            });
        });

        obj.fieldBlocks = rects;
        for (const rect of rects) {
            layers.field.add(rect);
        }
    }

    // せり上がりブロック
    {
        const rects = Array.from({ length: 10 }).map(() => {
            return new konva.Rect({
                strokeWidth: 0,
                opacity: 0.75,
            });
        });

        obj.sentBlocks = rects;
        for (const rect of rects) {
            layers.field.add(rect);
        }
    }

    // Hold
    {
        const background = new konva.Rect({
            fill: '#333',
            strokeWidth: 1,
            stroke: '#666',
            opacity: 1,
        });

        const pieces = Array.from({ length: 4 }).map(() => {
            return new konva.Rect({
                fill: '#333',
                strokeWidth: 1,
                stroke: '#666',
                opacity: 1,
            });
        });

        obj.hold = { background, pieces };
        for (const rect of [background].concat(pieces)) {
            layers.boxes.add(rect);
        }
    }

    // Nexts
    {
        const nexts = Array.from({ length: 5 }).map(() => {
            const background = new konva.Rect({
                fill: '#333',
                strokeWidth: 1,
                stroke: '#666',
                opacity: 1,
            });

            const pieces = Array.from({ length: 4 }).map(() => {
                return new konva.Rect({
                    fill: '#333',
                    strokeWidth: 1,
                    stroke: '#666',
                    opacity: 1,
                });
            });

            return { background, pieces };
        });

        obj.nexts = nexts;
        for (const { background, pieces } of nexts) {
            for (const rect of [background].concat(pieces)) {
                layers.boxes.add(rect);
            }
        }
    }

    // Overlay
    // Event Layer
    {
        const selectionFrame = new konva.Rect({
            fillEnabled: false,
            stroke: '#1976d2',
            strokeWidth: 2,
            dash: [6, 4],
            listening: false,
            visible: false,
        });
        obj.selectionFrame = selectionFrame;
        layers.overlay.add(selectionFrame);

        const inputAiGuideBlocks = Array.from({ length: 4 }).map(() => new konva.Rect({
            dash: [4, 3],
            listening: false,
            opacity: .48,
            stroke: '#ffffff',
            strokeWidth: 2,
            visible: false,
        }));
        obj.inputAiGuideBlocks = inputAiGuideBlocks;
        inputAiGuideBlocks.forEach(block => layers.overlay.add(block));

        const rect = new konva.Rect({
            fill: '#333',
            opacity: 0.0,  // 0 ほど透過
            strokeEnabled: false,
            listening: true,
        });

        obj.event = rect;
        layers.overlay.add(rect);
    }

    return obj;
}

// PC or mobileの判定
function getPlatform(): Platforms {
    const urlQuery = getURLQuery();
    const mobile = urlQuery.get('mobile');
    if (mobile && !!Number(mobile)) {
        // URLに設定されている
        return Platforms.Mobile;
    }

    if (navigator.userAgent.match(/iPhone|iPad|Android/)) {
        return Platforms.Mobile;
    }
    return Platforms.PC;
}
