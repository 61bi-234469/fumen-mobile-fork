import { closePageStripState, NextState, sequence } from './commons';
import { action, actions, main } from '../actions';
import { decode } from '../lib/fumen/fumen';
import { i18n } from '../locales/keys';
import { FumenError } from '../lib/errors';
import {
    OperationTask,
    toFreezeCommentTask,
    toFumenTask,
    toInsertPageTask,
    toKeyPageTask,
    toPageTaskStack,
    toPrimitivePage,
    toSinglePageTask,
} from '../history_task';
import { State } from '../states';
import { Pages } from '../lib/pages';
import { Page } from '../lib/fumen/types';
import {
    embedTreeInPages,
    extractTreeFromPages,
    createTreeFromPages,
    findNodeByPageIndex,
    insertPagesIntoTree,
    ensureVirtualRoot,
    getDefaultActiveNodeId,
} from '../lib/fumen/tree_utils';
import { initialTreeState, SerializedTree, TreeViewMode } from '../lib/fumen/tree_types';
import { getURLQuery, parseFumenUrlParams } from '../params';
import { Screens } from '../lib/enums';
import { clearUnpinnedParts, saveParts } from '../lib/parts';
import { forceReload } from '../lib/force_reload';
import { markAppUpdating, saveScreenSnapshot } from '../lib/update_screen';
import { memento } from '../memento';
import { toPagesForStorage } from './memento';
import { createSnapshot, normalizeTreeAndPages, toTreeOperationTask } from './tree_operations';
import { withSevenBagGrayDisplay, withSevenBagGrayProgress } from '../lib/comment_metadata';
import { warnIfTreeCommentOverLimit } from '../lib/tree_overflow_toast';
import { saveTabSourceUrlKey } from '../lib/autosave_session';
import { extractInputSnapshotsFromPages, InputSnapshot, rotationSystemLabel } from '../lib/input_snapshot';
import { showToast } from '../lib/toast';
import { getUndoToastBottomOffset, showUndoToast } from '../lib/undo_toast';
import { Field } from '../lib/fumen/field';
import { resetReaderState } from '../lib/reader_browse';
import { resetPcFinderStateForNewDocument } from '../lib/pc_finder/state';
import { resetCoverFinderStateForNewDocument } from '../lib/cover_finder/state';

export interface UtilsActions {
    resize: (data: { width: number, height: number }) => action;
    loadFumen: (data: {
        fumen: string,
        purgeOnFailed?: boolean,
        initialLoad?: boolean,
        pageIndex?: number,
        sourceUrlKey?: string,
    }) => action;
    loadNewFumen: (data?: { initialLoad?: boolean }) => action;
    loadPages: (data: {
        pages: Page[],
        loadedFumen: string,
        treeEnabledParam?: boolean,
        treeViewModeParam?: TreeViewMode,
        screenParam?: Screens,
        initialLoad?: boolean,
        pageIndex?: number,
        sourceUrlKey?: string,
    }) => action;
    appendPages: (data: { pages: Page[], pageIndex: number, pieceSpawn?: boolean }) => action;
    openReceivedInputSnapshot: (data: { index: number, snapshot: InputSnapshot }) => action;
    executeNewFumen: () => action;
    forceReload: () => action;
    noteUpdateFound: () => action;
    reloadToApplyUpdate: () => action;
    flushAutosave: () => action;
    refresh: () => action;
    ontapCanvas: (e: any) => action;
}

// 全ページが消えるので、消えるものがあるときだけ元に戻せることを知らせる
const offerUndoForNewFumen = (state: Readonly<State>): NextState => {
    const { pages } = state.fumen;
    const [first] = pages;
    const blank = pages.length === 1 && first.piece === undefined && !first.comment.text
        && (first.field.obj === undefined || first.field.obj.equals(new Field({})));
    if (!blank) {
        showUndoToast({
            message: i18n.Toast.ClearedAllPages(pages.length),
            datatest: 'btn-new-fumen-undo',
            bottomOffset: getUndoToastBottomOffset(state, Screens.Editor),
            displayLength: 5000,
            onUndo: () => main.undo({ single: true }),
        });
    }
    return undefined;
};

const parseBooleanParam = (value: string | undefined): boolean | undefined => {
    if (value === undefined) {
        return undefined;
    }
    const normalized = value.toLowerCase();
    if (normalized === '1' || normalized === 'true') {
        return true;
    }
    if (normalized === '0' || normalized === 'false') {
        return false;
    }
    return undefined;
};

const parseTreeViewModeParam = (value: string | undefined): TreeViewMode | undefined => {
    if (!value) {
        return undefined;
    }
    const normalized = value.toLowerCase();
    if (normalized === 'tree') {
        return TreeViewMode.Tree;
    }
    if (normalized === 'list') {
        return TreeViewMode.List;
    }
    return undefined;
};

const parseScreenParam = (value: string | undefined): Screens | undefined => {
    if (!value) {
        return undefined;
    }
    const normalized = value.toLowerCase();
    if (normalized === 'list') {
        return Screens.ListView;
    }
    if (normalized === 'edit' || normalized === 'editor') {
        return Screens.Editor;
    }
    if (normalized === 'read' || normalized === 'reader') {
        return Screens.Reader;
    }
    return undefined;
};

const safeDecodeURIComponent = (value: string): string => {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

const parseFumenInput = (value: string): {
    fumen: string;
    treeParam?: boolean;
    treeViewMode?: TreeViewMode;
} => {
    const trimmed = value.trim();

    // Try to parse as URL and extract hash/search params (supports #?d=...)
    try {
        const url = new URL(trimmed);
        const hash = url.hash.startsWith('#?') ? url.hash.slice(2) : url.hash.replace(/^#/, '');
        const hashParams = parseFumenUrlParams(hash);
        const searchParams = parseFumenUrlParams(url.search);
        const getParam = (key: string) => hashParams.get(key) ?? searchParams.get(key);

        const dParam = getParam('d');
        if (dParam) {
            return {
                fumen: safeDecodeURIComponent(dParam),
                treeParam: parseBooleanParam(getParam('tree') ?? undefined),
                treeViewMode: parseTreeViewModeParam(getParam('treeView') ?? undefined),
            };
        }
    } catch {
        // Not a URL; fall through
    }

    // Fallback: accept percent-encoded raw fumen strings
    return {
        fumen: safeDecodeURIComponent(trimmed),
    };
};

export const utilsActions: Readonly<UtilsActions> = {
    resize: ({ width, height }) => (state): NextState => {
        return {
            display: { ...state.display, width, height },
        };
    },
    loadFumen: ({ fumen, purgeOnFailed = false, initialLoad = false, pageIndex, sourceUrlKey }) => (): NextState => {
        return loadFumen(fumen, purgeOnFailed, initialLoad, { pageIndex, sourceUrlKey });
    },
    loadNewFumen: ({ initialLoad = false } = {}) => (state): NextState => {
        const items = clearUnpinnedParts(state.parts.items);
        saveParts(items);
        return sequence(state, [
            utilsActions.loadFumen({ initialLoad, fumen: 'v115@vhAAgH' }),
            newState => ({
                parts: {
                    ...newState.parts,
                    items,
                    selectedId: null,
                },
            }),
        ]);
    },
    executeNewFumen: () => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItems(),
            actions.commitCommentText(),
            offerUndoForNewFumen,
            actions.loadNewFumen(),
            actions.changeToDrawerScreen({ refresh: true }),
        ]);
    },
    // 編集内容はローカルストレージから復元されるので、入力途中のコメントと遅延保存を確定させてから読み込み直す
    forceReload: () => (state): NextState => {
        if (state.temporary.reloading) {
            return undefined;
        }
        return sequence(state, [
            actions.commitCommentText(),
            (newState) => {
                (async () => {
                    try {
                        memento.saveImmediately(toPagesForStorage(newState));
                    } catch (e) {
                        console.error(e);
                    }
                    await forceReload(() => main.noteUpdateFound());
                })();
                return {
                    temporary: {
                        ...newState.temporary,
                        reloading: true,
                    },
                };
            },
        ]);
    },
    noteUpdateFound: () => (state): NextState => ({
        temporary: {
            ...state.temporary,
            updateFound: true,
        },
    }),
    // 新しいService Workerが既に有効な状態での更新適用。キャッシュ破棄は不要で即時再読み込みできる
    reloadToApplyUpdate: () => (state): NextState => {
        if (state.temporary.reloading) {
            return undefined;
        }
        return sequence(state, [
            actions.commitCommentText(),
            (newState) => {
                try {
                    memento.saveImmediately(toPagesForStorage(newState));
                } catch (e) {
                    console.error(e);
                }
                markAppUpdating();
                saveScreenSnapshot();
                window.location.reload();
                return {
                    temporary: {
                        ...newState.temporary,
                        reloading: true,
                        updateFound: true,
                    },
                };
            },
        ]);
    },
    // モバイルでは裏に回ったアプリが通知なく破棄されるため、遅延保存を待たずに入力途中のコメントごと保存する
    flushAutosave: () => (state): NextState => {
        return sequence(state, [
            actions.commitCommentText(),
            (newState) => {
                memento.flush(() => {
                    const pages = toPagesForStorage(newState);
                    warnIfTreeCommentOverLimit(pages);
                    return pages;
                });
                return undefined;
            },
        ]);
    },
    loadPages: (
        { pages, treeEnabledParam, treeViewModeParam, screenParam, initialLoad, pageIndex, sourceUrlKey },
    ) => (state): NextState => {
        const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;
        const prevTree: SerializedTree | null = hasTreeData ? {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        } : null;

        // Preserve current tree in history snapshot so undo can restore it
        const prevPagesWithTree = embedTreeInPages(state.fumen.pages, prevTree, state.tree.enabled);
        const prevPages = prevPagesWithTree.map(toPrimitivePage);
        const currentIndex = state.fumen.currentIndex;

        // Extract tree data from pages if present, then the INPUT state tokens (isnap=)
        const extracted = extractTreeFromPages(pages);
        const inputSnapshots = extractInputSnapshotsFromPages(extracted.cleanedPages);
        const cleanedPages = state.mode.sevenBagGrayEnabled
            ? inputSnapshots.pages.map((page) => {
                if (page.comment.text === undefined) {
                    return page;
                }
                const text = withSevenBagGrayDisplay(
                    withSevenBagGrayProgress(page.comment.text, undefined),
                    undefined,
                );
                return text === page.comment.text ? page : { ...page, comment: { text } };
            })
            : inputSnapshots.pages;
        const tree = extracted.tree;
        const normalizedTree = tree ? ensureVirtualRoot(tree) : null;
        const hasImportedTree = normalizedTree !== null && normalizedTree.nodes.length > 0;

        const urlQuery = getURLQuery();
        const urlTreeEnabledParam = parseBooleanParam(urlQuery.get('tree'));
        const urlTreeViewModeParam = parseTreeViewModeParam(urlQuery.get('treeView'));
        const urlScreenParam = parseScreenParam(urlQuery.get('screen'));
        // 起動時ロードで初期画面設定がTreeなら、明示指定がない限り ?tree=1&treeView=tree 相当として扱う
        const wantsInitialTree = initialLoad === true
            && state.mode.initialScreen === 'tree'
            && !hasImportedTree;
        const finalTreeEnabledParam = treeEnabledParam ?? urlTreeEnabledParam
            ?? (wantsInitialTree ? true : undefined);
        const finalTreeViewModeParam = treeViewModeParam ?? urlTreeViewModeParam
            ?? (wantsInitialTree ? TreeViewMode.Tree : undefined);
        const finalScreenParam = screenParam ?? urlScreenParam;

        // Set up tree state
        const preservedTreeSettings = {
            operationScope: state.tree.operationScope,
            grayAfterLineClear: state.tree.grayAfterLineClear,
        };
        let treeState = normalizedTree ? {
            ...initialTreeState,
            ...preservedTreeSettings,
            enabled: true,
            nodes: normalizedTree.nodes,
            rootId: normalizedTree.rootId,
            activeNodeId: getDefaultActiveNodeId(normalizedTree),
        } : {
            ...initialTreeState,
            ...preservedTreeSettings,
        };

        if (finalTreeEnabledParam !== undefined) {
            if (finalTreeEnabledParam) {
                if (!treeState.rootId || treeState.nodes.length === 0) {
                    const createdTree = createTreeFromPages(cleanedPages);
                    const currentNode = findNodeByPageIndex(createdTree, 0);
                    treeState = {
                        ...treeState,
                        enabled: true,
                        nodes: createdTree.nodes,
                        rootId: createdTree.rootId,
                        activeNodeId: currentNode?.id ?? getDefaultActiveNodeId(createdTree),
                    };
                } else {
                    treeState = {
                        ...treeState,
                        enabled: true,
                    };
                }
            } else {
                treeState = {
                    ...treeState,
                    enabled: false,
                };
            }
        }

        if (finalTreeViewModeParam !== undefined) {
            treeState = {
                ...treeState,
                viewMode: finalTreeViewModeParam,
            };
        } else if (hasImportedTree) {
            treeState = {
                ...treeState,
                viewMode: TreeViewMode.Tree,
            };
        }

        // Build screen state update: explicit param > URL param > #TREE付きデータのTree画面遷移(設定でOFF可)
        const targetScreen = finalScreenParam !== undefined ? finalScreenParam
            : hasImportedTree && state.mode.openTreeScreenOnTreeData ? Screens.ListView
            : undefined;
        const screenUpdate = targetScreen !== undefined
            ? () => ({ mode: { ...state.mode, screen: targetScreen } })
            : undefined;

        const openIndex = pageIndex !== undefined && pageIndex < cleanedPages.length ? pageIndex : 0;
        if (inputSnapshots.unsupported) {
            showToast(i18n.InputState.UnsupportedVersion(), 5000);
        }
        // 専用の共有URL（o=1）は、指定の画面や初期画面設定より優先して Editor の INPUT で開く
        const receivedSnapshot = inputSnapshots.snapshots[openIndex];
        const openInput = receivedSnapshot?.openInput === true;
        if (openInput) {
            setTimeout(() => main.openReceivedInputSnapshot({ index: openIndex, snapshot: receivedSnapshot! }), 0);
        }

        const nextTree: SerializedTree | null = treeState.enabled && treeState.rootId !== null
            && treeState.nodes.length > 0
            ? { nodes: treeState.nodes, rootId: treeState.rootId, version: 1 }
            : null;

        // 直後の registerHistoryTask が自動保存するので、保存元はそれより先に切り替える
        memento.setAutosaveSource(sourceUrlKey);
        saveTabSourceUrlKey(sourceUrlKey);

        return sequence(state, [
            // The old fumen's drawing in progress, rectangle selection and SPAWN mino pick belong to
            // pages that are being replaced. openPage keeps them when the index stays the same.
            actions.clearInferencePiece(),
            actions.clearRectSelection(),
            actions.cancelSpawnMinoPick(),
            // A search result belongs to the document it was computed for
            resetPcFinderStateForNewDocument,
            resetCoverFinderStateForNewDocument,
            // 読み込みで画面が直接切り替わることがあるので、開いたままのサムネイルスライダーは閉じる
            closePageStripState,
            // INPUT を開くときは、ページを開いてからレイアウトを切り替える（openReceivedInputSnapshot）
            actions.setPages({ pages: cleanedPages, index: openIndex, open: !openInput }),
            () => ({ tree: treeState }),
            // Imported Fumen data may carry a palette that differs from the selected rotation system.
            // Sync it before registering, which autosaves the state it receives.
            actions.changeRotationSystem({ rotationSystem: state.mode.rotationSystem }),
            // Undo and redo restore the pages and Tree mode as they were before and after the load
            newState => actions.registerHistoryTask({
                task: toFumenTask(
                    prevPages,
                    embedTreeInPages(newState.fumen.pages, nextTree, nextTree !== null).map(toPrimitivePage),
                    currentIndex,
                    { prevTreeDisabled: !state.tree.enabled, nextTreeDisabled: nextTree === null },
                ),
            })(newState),
            openInput ? newState => ({ mode: { ...newState.mode, screen: Screens.Editor } }) : screenUpdate,
            // 読み込みは changeScreen を通らないので、Reader の表示切替はここでも初期化する
            newState => ({ reader: resetReaderState(newState) }),
            // 前の作業の直前ラベルと回転の記録、保存ステートは読み込んだページと関係がない
            newState => ({
                editorUi: { ...newState.editorUi, inputSavedState: null },
                events: { ...newState.events, lastInputPlacement: undefined, lastPieceManipulation: undefined },
            }),
        ]);
    },
    appendPages: ({ pages, pageIndex, pieceSpawn = false }) => (state): NextState => {
        // 挿入は今の作業の続きなので、INPUT状態は戻すが画面は切り替えない
        const inputSnapshots = extractInputSnapshotsFromPages(pages);
        if (inputSnapshots.unsupported) {
            showToast(i18n.InputState.UnsupportedVersion(), 5000);
        }
        const { leaveCurrentPage } = require('./pages');
        return sequence(state, [
            // appendPages moves currentIndex itself, which skips openPage's cleanup of the page left
            leaveCurrentPage,
            appendPages({
                pageIndex,
                pieceSpawn,
                appendedPages: inputSnapshots.pages,
                indexAfterReverting: state.fumen.currentIndex,
            }),
            actions.applyPageRotation(),
        ]);
    },
    openReceivedInputSnapshot: ({ index, snapshot }) => (state): NextState => {
        if (snapshot.rotationSystem !== state.mode.rotationSystem) {
            showToast(i18n.InputState.RotationMismatch(rotationSystemLabel(snapshot.rotationSystem)), 5000);
        }
        return sequence(state, [
            actions.openPage({ index }),
            actions.selectPieceLayout({ layout: 'play' }),
        ]);
    },
    refresh: () => (): NextState => {
        return {};
    },
    ontapCanvas: (e: any) => (state): NextState => {
        const stage = e.currentTarget.getStage();
        const { x } = stage.getPointerPosition();
        const { width } = stage.getSize();
        const touchX = x / width;
        const action = touchX < 0.5
            ? actions.backPage({ loop: state.mode.loop })
            : actions.nextPage({ loop: state.mode.loop });
        return action(state);
    },
};

const appendPages = (
    { pageIndex, appendedPages, indexAfterReverting, pieceSpawn }: {
        pageIndex: number,
        appendedPages: Page[],
        indexAfterReverting: number,
        pieceSpawn: boolean,
    },
) => (state: Readonly<State>): NextState => {
    const fumen = state.fumen;
    const pages = fumen.pages;

    if (pageIndex < 0) {
        throw new FumenError(`Illegal index: ${pageIndex}`);
    }

    // Update tree if tree data exists (even when view is disabled)
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;
    const currentTree: SerializedTree = {
        nodes: state.tree.nodes,
        rootId: state.tree.rootId,
        version: 1,
    };
    // In Tree mode the undo step must restore the tree with the pages, so snapshot both before
    // the pages below are changed in place.
    const prevTreeSnapshot = state.tree.enabled && hasTreeData
        ? createSnapshot(currentTree, pages, indexAfterReverting)
        : undefined;

    const currentPage = pages[pageIndex];
    const pagesObj = new Pages(pages);
    const tasks: OperationTask[] = [];

    // 次のページがあるときはKeyにする
    if (currentPage !== undefined) {
        if (currentPage.field.obj === undefined) {
            pagesObj.toKeyPage(pageIndex);
            tasks.push(toKeyPageTask(pageIndex));
        }

        if (currentPage.comment.ref !== undefined) {
            pagesObj.freezeComment(pageIndex);
            tasks.push(toFreezeCommentTask(pageIndex));
        }

        const firstPage = pages[0];
        if (firstPage === undefined || firstPage.flags.colorize !== currentPage.flags.colorize) {
            const primitivePage = toPrimitivePage(currentPage);
            currentPage.flags.colorize = firstPage !== undefined ? firstPage.flags.colorize : true;
            tasks.push(toSinglePageTask(pageIndex, primitivePage, currentPage));
        }
    }

    // 追加する
    {
        const primitiveNexts = appendedPages.map(toPrimitivePage);
        pagesObj.insertPage(pageIndex, appendedPages);
        tasks.push(toInsertPageTask(pageIndex, primitiveNexts, indexAfterReverting));
    }

    let newPages = pagesObj.pages;
    let newIndex = pageIndex;
    let updateTree = {};
    let task = toPageTaskStack(tasks, indexAfterReverting);

    if (hasTreeData) {
        // Insert pages after the previous page (pageIndex - 1), or at root if pageIndex is 0
        const parentPageIndex = pageIndex > 0 ? pageIndex - 1 : 0;
        let newTree = insertPagesIntoTree(currentTree, pageIndex, appendedPages.length, parentPageIndex);
        const activeNodeId = findNodeByPageIndex(newTree, pageIndex)?.id ?? null;
        if (prevTreeSnapshot !== undefined) {
            const normalized = normalizeTreeAndPages(newTree, newPages, pageIndex, activeNodeId);
            newTree = normalized.tree;
            newPages = normalized.pages;
            newIndex = normalized.currentIndex;
            task = toTreeOperationTask(prevTreeSnapshot, createSnapshot(newTree, newPages, newIndex));
        }
        updateTree = {
            tree: {
                ...state.tree,
                activeNodeId,
                nodes: newTree.nodes,
                rootId: newTree.rootId,
            },
        };
    }

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
                currentIndex: newIndex,
            },
            ...updateTree,
        }),
        actions.registerHistoryTask({ pieceSpawn, task }),
        actions.reopenCurrentPage(),
    ]);
};

const loadFumen = (
    fumen: string,
    purgeOnFailed: boolean,
    initialLoad: boolean = false,
    { pageIndex, sourceUrlKey }: { pageIndex?: number, sourceUrlKey?: string } = {},
): NextState => {
    main.pauseAnimation();

    if (fumen === undefined) {
        return undefined;
    }

    const parsedInput = parseFumenInput(fumen);
    const normalizedFumen = parsedInput.fumen;

    (async () => {
        let pages: Page[];
        try {
            pages = await decode(normalizedFumen);
        } catch (e: any) {
            console.error(e);
            if (purgeOnFailed) {
                main.loadNewFumen();
            } else {
                showToast(i18n.Toast.FailedToOpen());
            }
            return;
        }

        try {
            main.loadPages({
                pages,
                initialLoad,
                pageIndex,
                sourceUrlKey,
                loadedFumen: normalizedFumen,
                treeEnabledParam: parsedInput.treeParam,
                treeViewModeParam: parsedInput.treeViewMode,
            });
            main.closeAllModals();
        } catch (e: any) {
            console.error(e);
            if (purgeOnFailed) {
                main.loadNewFumen();
            } else {
                showToast(i18n.Toast.FailedToOpen());
            }
        }
    })();

    return undefined;
};
