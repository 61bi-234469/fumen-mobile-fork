import { Piece, Screens } from '../lib/enums';
import { isModifierKey, matchShortcut } from '../lib/shortcuts';
import { EditShortcuts, PaletteShortcuts, PieceShortcuts, State } from '../states';
import { Actions } from '../actions';
import { isHoldOnlyQueue, parseQueueStateComment } from '../lib/cold_clear/queueParser';
import { extractClipboardImageBlob, looksImportableText } from '../lib/import_input';
import { hasAnyQueuePiece, parseExplicitQuizQueueInput } from '../lib/piece_queue';
import { resolvePageCommentText } from '../lib/pages';
import { TreeViewMode } from '../lib/fumen/tree_types';
import { hasPendingComp } from '../lib/comp_commit_guard';
import { isReaderBrowsing } from '../lib/reader_browse';
import {
    endPieceShortcut,
    PieceShortcutKey,
    startPieceShortcut,
} from '../lib/piece_shortcut';

const LONG_PRESS_DURATION = 500;

// アクティブなショートカット種別
type ActiveShortcut = {
    type: 'palette';
    key: PaletteKey;
} | {
    type: 'edit';
    key: EditShortcutKey;
} | {
    type: 'piece';
    key: PieceShortcutKey;
};

interface CapturedPasteData {
    text: string;
    imageBlob: Blob | null;
}

// 押下中のキーごとの状態（同時押しに対応するためMapで管理）
interface PressedKeyState {
    shortcut: ActiveShortcut;
    longPressTimer: ReturnType<typeof setTimeout> | null;
    longPressExecuted: boolean;
    capturedPaste?: CapturedPasteData;
}

const pressedKeys = new Map<string, PressedKeyState>();

// ピース移動ホールド（DAS/ARR）のID
const keyboardHoldId = (code: string) => `keyboard:${code}`;

// パレットキーの種類
type PaletteKey = keyof PaletteShortcuts;

// 編集用ショートカットキーの種類
type EditShortcutKey = keyof EditShortcuts;

// ピースショートカットキーの種類
// 画面ごとに許可される編集用ショートカット
export const allowedEditShortcuts: { [screen in Screens]: EditShortcutKey[] } = {
    [Screens.Editor]: [
        'InsertPage', 'PrevPage', 'NextPage', 'Menu', 'ListView', 'TreeView', 'EditHome',
        'Undo', 'Redo', 'Add', 'Insert', 'Copy', 'Cut', 'MinoBlockToggle', 'InputShareUrl',
    ],
    [Screens.Reader]: ['Menu', 'ListView', 'TreeView', 'PrevPage', 'NextPage', 'EditHome', 'Insert', 'Copy', 'Cut'],
    [Screens.ListView]: ['ListView', 'TreeView', 'EditHome', 'Menu', 'Undo', 'Redo', 'Insert', 'Copy', 'Cut'],
    // Replay画面は閲覧専用。キー入力の誤爆を避けるため編集ショートカットは全て無効にする。
    [Screens.Replay]: [],
};

// どれか1つでもモーダルが開いていればグローバルショートカットを無効化する。
// フラグを列挙すると追加時に漏れるため、modal の全フィールドを走査する。
export const isAnyModalOpen = (state: State): boolean => {
    return Object.values(state.modal).some(flag => flag);
};

// 入力フィールドにフォーカスしているかチェック
// readonly属性がついている場合はfalseを返す（ショートカットを有効にする）
const isInputFocused = (): boolean => {
    const el = document.activeElement;
    if (!el) return false;
    const tagName = el.tagName.toLowerCase();
    if (tagName === 'input') {
        const inputEl = el as HTMLInputElement;
        // readonly属性がある場合は入力を受け付けないのでfalse
        if (inputEl.readOnly) return false;
        return true;
    }
    if (tagName === 'textarea') {
        const textareaEl = el as HTMLTextAreaElement;
        // readonly属性がある場合は入力を受け付けないのでfalse
        if (textareaEl.readOnly) return false;
        return true;
    }
    if (tagName === 'select') {
        return true;
    }
    if ((el as HTMLElement).isContentEditable) {
        return true;
    }
    return false;
};

// 割当表から code に一致するキーを逆引きする
const findKeyByCode = <T extends Record<string, string>>(
    shortcuts: T, code: string,
): (keyof T) | null => {
    for (const key of Object.keys(shortcuts) as (keyof T)[]) {
        if (shortcuts[key] === code) {
            return key;
        }
    }
    return null;
};

// イベントから編集用ショートカットを検索（Mod+対応）
const findEditShortcutByEvent = (
    shortcuts: EditShortcuts, event: KeyboardEvent,
): EditShortcutKey | null => {
    for (const key of Object.keys(shortcuts) as EditShortcutKey[]) {
        if (matchShortcut(event, shortcuts[key])) {
            return key;
        }
    }
    return null;
};

// パレットキーからPiece enumに変換
const paletteToPiece = (palette: PaletteKey): Piece | null => {
    switch (palette) {
    case 'I': return Piece.I;
    case 'L': return Piece.L;
    case 'O': return Piece.O;
    case 'Z': return Piece.Z;
    case 'T': return Piece.T;
    case 'J': return Piece.J;
    case 'S': return Piece.S;
    case 'Empty': return Piece.Empty;
    case 'Gray': return Piece.Gray;
    case 'Comp': return null; // Compは特殊扱い
    }
};

// パレット短押し動作を実行
const executePaletteShortPress = (palette: PaletteKey, actions: Actions) => {
    const piece = paletteToPiece(palette);
    actions.selectEditorPalette({ selection: piece === null ? 'comp' : piece });
};

// パレット長押し動作を実行
const executePaletteLongPress = (palette: PaletteKey, actions: Actions) => {
    const piece = paletteToPiece(palette);
    actions.executeEditorPaletteShortcut({ selection: piece === null ? 'comp' : piece });
};

const executeInsertWithPaste = (
    mode: 'add' | 'import',
    state: State,
    actions: Actions,
    capturedPaste?: CapturedPasteData,
) => {
    if (capturedPaste === undefined) {
        actions.importPagesFromClipboard({ mode });
        return;
    }
    if (state.mode.screen === Screens.Editor) {
        const parsed = parseExplicitQuizQueueInput(capturedPaste.text);
        if (parsed !== null && hasAnyQueuePiece(parsed)) {
            actions.applyQuizQueueToCurrentPage(parsed);
            return;
        }
    }
    actions.importPagesFromText({
        mode,
        text: capturedPaste.text,
        imageBlob: capturedPaste.imageBlob ?? undefined,
        source: 'clipboard',
    });
};

// Edit shortcuts act on the page, so a pending COMP mino is committed first, as a press outside
// the field does (see comp_commit_guard).
const commitPendingComp = (state: State, actions: Actions) => {
    if (hasPendingComp(state)) {
        actions.fixInferencePiece();
    }
};

// 編集用ショートカット短押し動作を実行
const executeEditShortPress = (
    key: EditShortcutKey,
    state: State,
    actions: Actions,
    capturedPaste?: CapturedPasteData,
) => {
    commitPendingComp(state, actions);
    const screen = state.mode.screen;
    const loop = state.mode.loop;

    switch (key) {
    case 'InsertPage':
        actions.duplicatePageOnly({ index: state.fumen.currentIndex + 1 });
        break;
    case 'PrevPage':
        actions.backPage({ loop });
        break;
    case 'NextPage':
        actions.nextPage({ loop });
        break;
    case 'Menu':
        actions.openMenuModal();
        break;
    case 'ListView':
        if (screen === Screens.ListView) {
            // ListView画面ではListモードに切り替え
            actions.setTreeViewMode({ mode: TreeViewMode.List });
        } else if (screen === Screens.Reader) {
            // Reader では編集画面へ移らず、Reader 内の List を出す
            actions.selectReaderViewFromShortcut({ view: 'list' });
        } else {
            actions.changeToListViewScreen();
        }
        break;
    case 'TreeView':
        if (screen === Screens.Reader) {
            actions.selectReaderViewFromShortcut({ view: 'tree' });
        } else {
            // Tree がなければ確認を出す
            actions.requestTreeEnable({ intent: 'screen' });
        }
        break;
    case 'EditHome':
        if (screen === Screens.Editor) {
            actions.changeToDrawingToolMode();
        } else if (screen === Screens.Reader) {
            // 表示中のもの（盤面 / List / Tree）を編集する画面へ移る
            actions.editCurrentReaderView();
        } else if (screen === Screens.ListView) {
            actions.changeToEditorFromListView();
        }
        break;
    case 'Undo':
        actions.undo();
        break;
    case 'Redo':
        actions.redo();
        break;
    case 'Add':
        actions.insertNewPage({ index: state.fumen.currentIndex + 1 });
        break;
    case 'Insert':
        executeInsertWithPaste('add', state, actions, capturedPaste);
        break;
    case 'Copy':
        actions.copyCurrentPageToClipboard();
        break;
    case 'Cut':
        actions.cutCurrentPage();
        break;
    case 'MinoBlockToggle':
        actions.toggleSpawnMinoAndBlocks();
        break;
    case 'InputShareUrl':
        actions.copyInputShareUrlToClipboard();
        break;
    }
};

// 編集用ショートカット長押し動作を実行
const executeEditLongPress = (
    key: EditShortcutKey,
    state: State,
    actions: Actions,
    capturedPaste?: CapturedPasteData,
) => {
    commitPendingComp(state, actions);
    switch (key) {
    case 'PrevPage':
        actions.firstPage();
        break;
    case 'NextPage':
        actions.lastPage();
        break;
    case 'ListView':
        // ListView長押し → TreeView。Reader では Tree を作らず、Reader 内の Tree を出す
        if (state.mode.screen === Screens.Reader) {
            actions.selectReaderViewFromShortcut({ view: 'tree' });
        } else {
            actions.requestTreeEnable({ intent: 'screen' });
        }
        break;
    case 'Insert':
        executeInsertWithPaste('import', state, actions, capturedPaste);
        break;
    case 'Copy':
        actions.copyAllPagesToClipboard();
        break;
    case 'Cut':
        actions.cutAllPages();
        break;
    case 'Menu':
        actions.executeNewFumen();
        break;
    // InsertPage, TreeView, Undo, Redo, Add は長押し動作なし
    }
};

// 長押し動作があるかどうか
const hasEditLongPress = (key: EditShortcutKey): boolean => {
    return key === 'PrevPage' || key === 'NextPage' || key === 'ListView'
        || key === 'Insert' || key === 'Copy' || key === 'Cut' || key === 'Menu';
};

// 現在のページにピースがあるかチェック
const currentPageHasPiece = (state: State): boolean => {
    const page = state.fumen.pages[state.fumen.currentIndex];
    return page?.piece !== undefined;
};

// ピースが無く、HOLDだけが残っている（Holdで取り出せる）か。cold_clear はワーカーを読み込むので使わない
const currentPageIsHoldOnly = (state: State): boolean => {
    if (currentPageHasPiece(state)) return false;
    try {
        return isHoldOnlyQueue(parseQueueStateComment(
            resolvePageCommentText(state.fumen.pages, state.fumen.currentIndex),
        ));
    } catch (e) {
        return false;
    }
};

// 現在の状態を取得するためのgetter (mainから呼び出し時に設定)
let getState: (() => State) | null = null;
let getActions: (() => Actions) | null = null;

export const initShortcutHandlers = (
    stateGetter: () => State,
    actionsGetter: () => Actions,
) => {
    getState = stateGetter;
    getActions = actionsGetter;

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('paste', handlePaste);
};

const isImportModalOnlyOpen = (state: State): boolean => {
    if (!state.modal.listViewMenu || state.listView?.menuTab !== 'import') {
        return false;
    }
    return Object.entries(state.modal).every(([key, open]) => key === 'listViewMenu' || !open);
};

const isNativePasteKeyChord = (event: KeyboardEvent): boolean => (
    event.code === 'KeyV' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
);

const findActiveInsertPress = (): PressedKeyState | null => {
    for (const pressState of Array.from(pressedKeys.values())) {
        if (pressState.shortcut.type === 'edit' && pressState.shortcut.key === 'Insert') {
            return pressState;
        }
    }
    return null;
};

const handlePaste = (event: ClipboardEvent) => {
    if (!getState || !getActions) return;

    const state = getState();
    const actions = getActions();
    if (isInputFocused()) {
        return;
    }

    const text = event.clipboardData?.getData('text') ?? '';

    if (isImportModalOnlyOpen(state)) {
        if (text.trim() !== '') {
            event.preventDefault();
            actions.setListViewImportText({ text });
            return;
        }
        const modalImageBlob = extractClipboardImageBlob(event.clipboardData);
        if (modalImageBlob !== null) {
            event.preventDefault();
            actions.openImageImportFromBlob({ blob: modalImageBlob });
        }
        return;
    }

    if (isAnyModalOpen(state)) {
        return;
    }

    const screen = state.mode.screen;
    if (screen === Screens.Replay) {
        return;
    }

    const imageBlob = extractClipboardImageBlob(event.clipboardData);

    // Insert (Mod+KeyV) 押下中に届いたネイティブ paste は、短押し（追加）／長押し（置き換え）の
    // 判定が終わるまで内容を保持して二重実行を防ぐ
    const activeInsertPress = findActiveInsertPress();
    if (activeInsertPress !== null) {
        event.preventDefault();
        if (activeInsertPress.capturedPaste === undefined) {
            activeInsertPress.capturedPaste = { text, imageBlob };
        }
        return;
    }

    if (screen === Screens.Editor) {
        const parsed = parseExplicitQuizQueueInput(text);
        if (parsed !== null && hasAnyQueuePiece(parsed)) {
            event.preventDefault();
            actions.applyQuizQueueToCurrentPage(parsed);
            return;
        }
    }

    if (looksImportableText(text)) {
        event.preventDefault();
        actions.importPagesFromText({ text, mode: 'add', source: 'clipboard' });
        return;
    }

    if (imageBlob !== null) {
        event.preventDefault();
        actions.importPagesFromText({ imageBlob, text: '', mode: 'add', source: 'clipboard' });
    }
};

const replayRepeatDelayMs = 500;
const replayRepeatIntervalMs = 33;
let replayRepeat: { code: string, timer: ReturnType<typeof setTimeout> } | null = null;

const stopReplayRepeat = () => {
    if (replayRepeat === null) return;
    clearTimeout(replayRepeat.timer);
    replayRepeat = null;
};

const startReplayRepeat = (code: string, actions: Actions) => {
    stopReplayRepeat();
    const step = code === 'ArrowLeft' ? -1 : 1;
    const repeat = () => {
        const state = getState?.();
        if (!state || state.mode.screen !== Screens.Replay || state.replay.phase !== 'playing'
            || isAnyModalOpen(state) || isInputFocused()) {
            stopReplayRepeat();
            return;
        }
        replayRepeat = { code, timer: setTimeout(repeat, replayRepeatIntervalMs) };
        actions.stepReplayLock({ step });
    };
    replayRepeat = { code, timer: setTimeout(repeat, replayRepeatDelayMs) };
    actions.stepReplayLock({ step });
};

const handleKeyDown = (event: KeyboardEvent) => {
    if (!getState || !getActions) return;

    const state = getState();
    const actions = getActions();
    const screen = state.mode.screen;

    // モーダル表示中は無効
    if (isAnyModalOpen(state)) return;

    // 入力フォーカス中は無効
    if (isInputFocused()) return;

    const modified = event.ctrlKey || event.altKey || event.metaKey || event.shiftKey;
    if (modified) stopReplayRepeat();
    if (screen === Screens.Replay && event.key === 'Escape' && state.replay.view.menu !== undefined) {
        event.preventDefault();
        actions.closeReplayMenu();
        return;
    }
    if (screen === Screens.Replay && state.replay.phase === 'playing' && !modified) {
        if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
            event.preventDefault();
            if (!event.repeat) startReplayRepeat(event.code, actions);
            return;
        }
        if (event.code === 'Space') {
            event.preventDefault();
            if (event.repeat) return;
            stopReplayRepeat();
            actions.toggleReplayPlayback();
            return;
        }
    }

    if (event.key === 'Escape') {
        // 一番手前に出ているので、インスペクタや矩形選択より先に閉じる
        if (state.pageStrip?.open) {
            actions.closePageStrip();
            event.preventDefault();
            return;
        }
        if (isReaderBrowsing(state)) {
            actions.setReaderView({ view: 'field' });
            event.preventDefault();
            return;
        }
        if (state.editorUi.inspector !== 'none') {
            actions.closeEditorInspector();
            event.preventDefault();
            return;
        }
        if (state.rectSelect.status === 'selecting' || state.rectSelect.status === 'floating') {
            actions.cancelRectSelectionPreview();
            event.preventDefault();
            return;
        }
    }

    if (state.editorUi?.primaryTool === 'select'
        && (event.key === 'Delete' || event.key === 'Backspace')
        && (state.rectSelect?.status === 'selected' || state.rectSelect?.status === 'floating')) {
        actions.deleteRectSelection();
        event.preventDefault();
        return;
    }

    // 修飾キー自体は無視
    if (isModifierKey(event.code)) return;

    // リピート防止（event.code のみで判定）
    const existingPress = pressedKeys.get(event.code);
    if (existingPress) {
        // 長押し中のキーリピートでネイティブ paste が多重発火しないよう抑止する
        if (existingPress.shortcut.type === 'edit' && existingPress.shortcut.key === 'Insert') {
            event.preventDefault();
        }
        return;
    }

    const pieceModeShortcut = screen === Screens.Editor
        && state.editorUi?.primaryTool === 'piece'
        && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
        ? findKeyByCode(state.mode.pieceShortcuts, event.code) : null;
    if (pieceModeShortcut) {
        event.preventDefault();
        pressedKeys.set(event.code, {
            shortcut: { type: 'piece', key: pieceModeShortcut },
            longPressTimer: null,
            longPressExecuted: false,
        });
        if (pieceModeShortcut === 'Reset' || currentPageHasPiece(state)
            || (pieceModeShortcut === 'Hold' && currentPageIsHoldOnly(state))) {
            startPieceShortcut(keyboardHoldId(event.code), pieceModeShortcut, {
                dasFrames: state.mode.pieceShortcutDasFrames,
                arrFrames: state.mode.pieceShortcutArrFrames,
                sdf: state.mode.pieceShortcutSdf,
                softDropPriority: state.mode.pieceShortcutSoftDropPriority,
            }, getActions);
        }
        return;
    }

    // 編集用ショートカットを検索（Mod+対応）
    const editShortcut = findEditShortcutByEvent(state.mode.editShortcuts, event);
    const allowedKeys = allowedEditShortcuts[screen];

    if (state.editorUi?.primaryTool === 'select' && editShortcut !== null) {
        if (editShortcut === 'Copy' && state.rectSelect?.status === 'selected') {
            actions.copyRectSelection();
            event.preventDefault();
            return;
        }
        if (editShortcut === 'Cut' && state.rectSelect?.status === 'selected') {
            actions.cutRectSelection();
            event.preventDefault();
            return;
        }
    }

    if (editShortcut && allowedKeys.includes(editShortcut)) {
        // 既定の Mod+KeyV はネイティブ paste イベントを発火させ、handlePaste で
        // clipboardData を受け取れるようにする（readText() 権限不要で短押し／長押しを動かす）
        const allowNativePaste = editShortcut === 'Insert' && isNativePasteKeyChord(event);
        if (!allowNativePaste) {
            event.preventDefault();
        }
        const pressState: PressedKeyState = {
            shortcut: { type: 'edit', key: editShortcut },
            longPressTimer: null,
            longPressExecuted: false,
        };

        // 長押しタイマー開始（長押し動作がある場合のみ）
        if (hasEditLongPress(editShortcut)) {
            pressState.longPressTimer = setTimeout(() => {
                executeEditLongPress(editShortcut, getState!(), getActions!(), pressState.capturedPaste);
                pressState.longPressExecuted = true;
                pressState.longPressTimer = null;
            }, LONG_PRESS_DURATION);
        }
        pressedKeys.set(event.code, pressState);
        return;
    }

    // 修飾キー押下中はパレット/ピースショートカット無効
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    // エディタ画面以外はパレット/ピースショートカット無効
    if (screen !== Screens.Editor) return;

    // パレットショートカットを検索
    const palette = findKeyByCode(state.mode.paletteShortcuts, event.code);
    if (!palette) return;

    event.preventDefault();
    const palettePressState: PressedKeyState = {
        shortcut: { type: 'palette', key: palette },
        longPressTimer: null,
        longPressExecuted: false,
    };

    // 長押しタイマー開始
    palettePressState.longPressTimer = setTimeout(() => {
        executePaletteLongPress(palette, getActions!());
        palettePressState.longPressExecuted = true;
        palettePressState.longPressTimer = null;
    }, LONG_PRESS_DURATION);
    pressedKeys.set(event.code, palettePressState);
};

const handleKeyUp = (event: KeyboardEvent) => {
    if (replayRepeat?.code === event.code) stopReplayRepeat();
    const pressState = pressedKeys.get(event.code);
    if (pressState === undefined) return;
    pressedKeys.delete(event.code);

    // 継続するPIECE入力（DAS/ARR／Soft Drop）を停止
    endPieceShortcut(keyboardHoldId(event.code));

    if (!getState || !getActions) {
        if (pressState.longPressTimer !== null) {
            clearTimeout(pressState.longPressTimer);
        }
        return;
    }

    const state = getState();
    const actions = getActions();
    const shortcut = pressState.shortcut;

    // ピースショートカットはkeydownで実行済み、keyupでは何もしない
    if (shortcut.type === 'piece') {
        return;
    }

    // 長押しタイマーが残っていれば短押し
    if (pressState.longPressTimer !== null) {
        clearTimeout(pressState.longPressTimer);
        pressState.longPressTimer = null;

        if (shortcut.type === 'edit') {
            // 非Editor画面では Cut の短押しを無効化（長押しのみ有効）
            // Copy/Insert は Reader/ListView で短押し有効
            const screen = state.mode.screen;
            const isCutShortcut = shortcut.key === 'Cut';
            if (!(screen !== Screens.Editor && isCutShortcut)) {
                executeEditShortPress(shortcut.key, state, actions, pressState.capturedPaste);
            }
        } else if (shortcut.type === 'palette') {
            executePaletteShortPress(shortcut.key, actions);
        }
    } else if (!pressState.longPressExecuted) {
        // 長押し動作がなかった場合（タイマー設定されない編集ショートカット）
        if (shortcut.type === 'edit' && !hasEditLongPress(shortcut.key)) {
            executeEditShortPress(shortcut.key, state, actions);
        }
    }
};

const handleBlur = () => {
    stopReplayRepeat();
    for (const [code, pressState] of Array.from(pressedKeys.entries())) {
        if (pressState.longPressTimer !== null) {
            clearTimeout(pressState.longPressTimer);
        }
        endPieceShortcut(keyboardHoldId(code));
    }
    pressedKeys.clear();
};
