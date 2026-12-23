import { NextState, sequence } from './commons';
import { action, actions, main } from '../actions';
import { memento } from '../memento';
import { HistoryTask, HistoryTreeState } from '../history_task';
import { resetPcFinderStateForNewDocument } from '../lib/pc_finder/state';
import { resetCoverFinderStateForNewDocument } from '../lib/cover_finder/state';
import { Page } from '../lib/fumen/types';
import { State } from '../states';
import {
    embedTreeInPages,
    createTreeFromPages,
    extractTreeFromPages,
    findNodeByPageIndex,
    getDefaultActiveNodeId,
} from '../lib/fumen/tree_utils';
import {
    initialTreeDragState,
    initialTreeState,
    SerializedTree,
    TreeViewMode,
    VIRTUAL_PAGE_INDEX,
} from '../lib/fumen/tree_types';
import { clearThumbnailCache } from '../lib/thumbnail';
import { warnIfTreeCommentOverLimit } from '../lib/tree_overflow_toast';
import { Screens } from '../lib/enums';
import { parseQueueComment } from '../lib/cold_clear/queueParser';
import { getColdClearQueueCommentAt, getCurrentColdClearQueueComment } from './cold_clear';
import { embedInputSnapshotsInPages, extractInputSnapshotsFromPages } from '../lib/input_snapshot';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';

// INPUT（PIECEの操作重視レイアウト）でNEXTキューを使っている間だけ、戻る／進むをキュー単位にする
export const shouldRewindByPieceQueueStep = (state: Readonly<State>): boolean => {
    if (state.mode.screen !== Screens.Editor) {
        return false;
    }
    if (state.editorUi.primaryTool !== 'piece' || state.editorUi.pieceLayout !== 'play') {
        return false;
    }
    if (parseQueueComment(getCurrentColdClearQueueComment(state) ?? '') !== null) {
        return true;
    }
    // キューを使い切ってスポーンできなかった直後は、HOLD・カレント・NEXTが全て空になり
    // コメントが空文字になるため、現在ページだけではキュー使用中と判定できない。
    // カレントミノが無く直前ページがキューなら、同じキューセッションの続きとみなす。
    const pageIndex = state.fumen.currentIndex;
    if (pageIndex <= 0 || state.fumen.pages[pageIndex]?.piece !== undefined) {
        return false;
    }
    return parseQueueComment(getColdClearQueueCommentAt(state, pageIndex - 1) ?? '') !== null;
};

const hasCurrentSpawnedPiece = (state: Readonly<State>): boolean => {
    return state.fumen.pages[state.fumen.currentIndex]?.piece !== undefined;
};

export interface MementoActions {
    registerHistoryTask: (data: {
        task: HistoryTask, mergeKey?: string, pieceSpawn?: boolean, keepThumbnails?: boolean,
    }) => action;
    // single: revert only the latest task, even where INPUT rewinds by queue step
    undo: (data?: { single?: boolean }) => action;
    redo: () => action;
    loadPagesViaHistory: (data: {
        pages: Page[],
        index: number,
        undoCount: number,
        redoCount: number,
        treeViewMode?: TreeViewMode,
        treeDisabled?: boolean,
        documentReplaced?: boolean,
        treeState?: HistoryTreeState,
    }) => action;
    setHistoryCount: (data: { redoCount: number, undoCount: number }) => action;
}

export const mementoActions: Readonly<MementoActions> = {
    registerHistoryTask: ({ task, mergeKey, pieceSpawn, keepThumbnails }) => (state): NextState => {
        // Field strokes mutate pages in place and commit here exactly once per
        // operation. The thumbnail cache is keyed by the pages array reference,
        // so this is the single choke point to invalidate it. Comment-only edits
        // keep it: thumbnails do not draw comments.
        if (!keepThumbnails) {
            clearThumbnailCache(state.fumen.pages);
        }
        const undoCount = memento.register(task, mergeKey, state.tree.viewMode, pieceSpawn);
        return sequence(state, [
            mementoActions.setHistoryCount({ undoCount, redoCount: 0 }),
            saveToMemento,
        ]);
    },
    undo: ({ single = false } = {}) => (state): NextState => {
        if (0 < state.events.inferences.length) {
            return sequence(state, [
                actions.clearInferencePiece(),
                actions.openPage({ index: state.fumen.currentIndex }),
            ]);
        }

        if (state.history.undoCount <= 0) {
            return;
        }

        const byQueueStep = !single && shouldRewindByPieceQueueStep(state);
        const currentPieceSpawned = hasCurrentSpawnedPiece(state);

        return sequence(state, [
            (newState) => {
                (async () => {
                    const result = byQueueStep
                        ? await memento.undoToPieceSpawn(newState.fumen.pages, { currentPieceSpawned })
                        : await memento.undo(newState.fumen.pages);
                    if (result !== undefined) {
                        main.loadPagesViaHistory(result);
                    }
                })();
                return undefined;
            },
        ]);
    },
    redo: () => (state): NextState => {
        if (state.history.redoCount <= 0) {
            return;
        }

        const byQueueStep = shouldRewindByPieceQueueStep(state);

        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            (newState) => {
                (async () => {
                    const result = byQueueStep
                        ? await memento.redoToPieceSpawn(newState.fumen.pages)
                        : await memento.redo(newState.fumen.pages);
                    if (result !== undefined) {
                        main.loadPagesViaHistory(result);
                    }
                })();
                return undefined;
            },
        ]);
    },
    loadPagesViaHistory: ({
        pages, index, undoCount, redoCount, treeViewMode, treeDisabled, documentReplaced, treeState: explicitTree,
    }) => (state): NextState => {
        // Undo/redo may restore pages by mutating them in place; drop cached
        // thumbnails for both the outgoing and the restored array references.
        clearThumbnailCache(state.fumen.pages);

        // Extract tree data from restored pages if present. Redoing a whole load decodes the
        // loaded fumen again, so its INPUT state tokens are read here as well.
        const { cleanedPages: treeCleanedPages, tree } = extractTreeFromPages(pages);
        const cleanedPages = extractInputSnapshotsFromPages(treeCleanedPages).pages;
        clearThumbnailCache(cleanedPages);

        const hasTreeState = state.tree.nodes.length > 0 && state.tree.rootId !== null;
        const treeInBounds = hasTreeState && state.tree.nodes.every(node => (
            node.pageIndex === VIRTUAL_PAGE_INDEX
            || (0 <= node.pageIndex && node.pageIndex < cleanedPages.length)
        ));

        // Restore tree state from extracted tree data, or keep/rebuild if no tree data
        const disabledTreeState = () => ({
            ...initialTreeState,
            grayAfterLineClear: state.tree.grayAfterLineClear,
            operationScope: state.tree.operationScope,
            scale: state.tree.scale,
            viewMode: treeViewMode ?? initialTreeState.viewMode,
        });

        const treeState = (() => {
            // The task carries the tree it wants: nodes, selection and whether Tree mode is on
            if (explicitTree !== undefined) {
                return {
                    ...state.tree,
                    enabled: explicitTree.enabled,
                    nodes: explicitTree.nodes,
                    rootId: explicitTree.rootId,
                    activeNodeId: explicitTree.activeNodeId,
                    viewMode: treeViewMode ?? state.tree.viewMode,
                    dragState: initialTreeDragState,
                };
            }

            if (tree) {
                return {
                    ...state.tree,
                    enabled: true,
                    nodes: tree.nodes,
                    rootId: tree.rootId,
                    activeNodeId: findNodeByPageIndex(tree, index)?.id ?? getDefaultActiveNodeId(tree),
                    viewMode: treeViewMode ?? state.tree.viewMode,
                    dragState: initialTreeDragState,
                };
            }

            // Pages restored from a snapshot taken with Tree mode off (e.g. redoing its disabling)
            if (treeDisabled) {
                return disabledTreeState();
            }

            if (treeInBounds) {
                const currentTree: SerializedTree = {
                    nodes: state.tree.nodes,
                    rootId: state.tree.rootId,
                    version: 1,
                };
                return {
                    ...state.tree,
                    activeNodeId: findNodeByPageIndex(currentTree, index)?.id ?? state.tree.activeNodeId,
                    viewMode: treeViewMode ?? state.tree.viewMode,
                    dragState: initialTreeDragState,
                };
            }

            if (state.tree.enabled) {
                const rebuiltTree = createTreeFromPages(cleanedPages);
                return {
                    ...state.tree,
                    enabled: true,
                    nodes: rebuiltTree.nodes,
                    rootId: rebuiltTree.rootId,
                    activeNodeId: findNodeByPageIndex(rebuiltTree, index)?.id
                        ?? getDefaultActiveNodeId(rebuiltTree),
                    viewMode: treeViewMode ?? state.tree.viewMode,
                    dragState: initialTreeDragState,
                };
            }

            return disabledTreeState();
        })();

        return sequence(state, [
            // 盤面が巻き戻る以上、SPAWNミノ⇄ペイントの対象選択待ちは無効にする。
            // 残したままだと次のフィールドタップが意図せず変換へ消費される。
            actions.cancelSpawnMinoPick(),
            actions.setPages({ pages: cleanedPages, open: false }),
            actions.openPage({ index }),
            actions.setHistoryCount({ undoCount, redoCount }),
            () => ({ tree: treeState }),
            // A search result belongs to the document it was computed for
            newState => (documentReplaced ? resetPcFinderStateForNewDocument(newState) : undefined),
            newState => (documentReplaced ? resetCoverFinderStateForNewDocument(newState) : undefined),
            newState => ({ events: { ...newState.events, lastInputPlacement: undefined } }),
            saveToMemento,
        ]);
    },
    setHistoryCount: ({ undoCount, redoCount }) => (): NextState => {
        return {
            history: { undoCount, redoCount },
        };
    },
};

// 自動保存は編集のたびに走るため、INPUT状態を書けないページが出始めたときに1回だけ知らせる
let inputSnapshotSkipWarned = false;
const warnIfInputSnapshotsSkipped = (skipped: number[]) => {
    if (skipped.length === 0) {
        inputSnapshotSkipWarned = false;
        return;
    }
    if (!inputSnapshotSkipWarned) {
        inputSnapshotSkipWarned = true;
        showToast(i18n.InputState.NotSaved(), 8000);
    }
};

// ローカルストレージへ保存する形（ツリー有効時は #TREE 埋め込み込み、INPUT状態は isnap= 埋め込み込み）のページ。
// 汎用エクスポートはこれを通らないので、isnap= は自動保存と専用の共有URLにだけ出る
export const toPagesForStorage = (state: Readonly<State>): Page[] => {
    const hasTreeData = state.tree.enabled && state.tree.rootId !== null && state.tree.nodes.length > 0;
    const tree: SerializedTree | null = hasTreeData ? {
        nodes: state.tree.nodes,
        rootId: state.tree.rootId,
        version: 1,
    } : null;

    // isnap= を先に入れる（#TREE= 付きの1ページ目はQuizとして解決できないため）。
    // 1ページ目が上限を超えるならツリーを優先して isnap= を諦める
    const embedded = embedInputSnapshotsInPages(state.fumen.pages, {
        tree: hasTreeData ? tree : null,
        rotationSystem: state.mode.rotationSystem,
    });
    warnIfInputSnapshotsSkipped(embedded.skipped);
    return embedTreeInPages(embedded.pages, tree, hasTreeData);
};

// Schedules the autosave from the given state. registerHistoryTask calls it; changes that the
// stored pages depend on but that are not undo steps call it directly.
export const saveToMemento = (state: Readonly<State>): NextState => {
    memento.save(() => {
        const pages = toPagesForStorage(state);
        warnIfTreeCommentOverLimit(pages);
        return pages;
    });
    return undefined;
};
