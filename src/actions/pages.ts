import { action, actions, main } from '../actions';
import { closePageStripState, NextState, sequence } from './commons';
import { AnimationState, Piece, TouchTypes } from '../lib/enums';
import { Move, Page, PreCommand } from '../lib/fumen/types';
import { Block } from '../state_types';
import { isQuizCommentResult, PageFieldOperation, Pages } from '../lib/pages';
import {
    OperationTask,
    toFreezeCommentTask,
    toInsertPageTask,
    toKeyPageTask,
    toPageTaskStack,
    toPrimitivePage,
    toRefPageTask,
    toRemovePageTask,
    toSinglePageTask,
} from '../history_task';
import { resources, State } from '../states';
import { FumenError } from '../lib/errors';
import { Field } from '../lib/fumen/field';
import { decode, encode, encodeSync } from '../lib/fumen/fumen';
import { liftableCellIndices } from '../lib/spawn_mino_convert';
import { isReaderBrowsing } from '../lib/reader_browse';
import {
    embedTreeInPages,
    createTreeFromPages,
    findNode,
    findNodeByPageIndex,
    insertPageIntoTree,
    removePageFromTree,
    removePagesFromTree,
} from '../lib/fumen/tree_utils';
import { SerializedTree } from '../lib/fumen/tree_types';
import { toTreeOperationTask, createSnapshot } from './tree_operations';
import { mementoActions } from './memento';
import { generateKey } from '../lib/random';
import {
    createPageFromClipboardField,
    getClipboardImageErrorMessage,
    getUnknownCellsWarningMessage,
    parseClipboard,
} from '../lib/clipboard_parser';
import { i18n } from '../locales/keys';
import { showToast } from '../lib/toast';
import { copyTextToClipboard } from '../lib/clipboard_copy';
import { warnIfTreeCommentOverLimit } from '../lib/tree_overflow_toast';
import { rememberPageIndex } from '../lib/autosave_session';
import { buildInputSharePage } from '../lib/input_snapshot';

const safeDecodeClipboardFumen = (value: string): string => {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

const parseFumenFromClipboard = (text: string): string | null => {
    const trimmed = text.trim();

    // Try URL with hash/search params first (supports #?d=...)
    try {
        const url = new URL(trimmed);
        const hash = url.hash.startsWith('#?') ? url.hash.slice(2) : url.hash.replace(/^#/, '');
        const hashParams = new URLSearchParams(hash);
        const searchParams = url.searchParams;
        const getParam = (key: string) => hashParams.get(key) ?? searchParams.get(key);
        const dParam = getParam('d');
        if (dParam) {
            return safeDecodeClipboardFumen(dParam);
        }
    } catch {
        // Not a URL, fall through
    }

    const decodedText = safeDecodeClipboardFumen(trimmed);
    const fumenMatch = decodedText.match(/[vdVDmM]115@[a-zA-Z0-9+/?]+/);
    return fumenMatch ? fumenMatch[0] : null;
};

export interface PageActions {
    reopenCurrentPage: () => action;
    openPage: (data: { index: number }) => action;
    openPageWhenChange: (data: { index: number }) => action;
    openPageStrip: () => action;
    togglePageStrip: () => action;
    closePageStrip: () => action;
    insertPage: (data: { index: number; skipGrayAfterLineClear?: boolean }) => action;
    insertRefPage: (data: { index: number }) => action;
    insertKeyPage: (data: { index: number; skipGrayAfterLineClear?: boolean }) => action;
    insertNewPage: (data: { index: number }) => action;
    removePage: (data: { index: number }) => action;
    duplicatePage: (data: { index: number }) => action;
    duplicatePageToGray: (data: { index: number }) => action;
    duplicatePageOnly: (data: { index: number }) => action;
    removeUnsettledItems: () => action;
    backLoopPage: () => action;
    nextLoopPage: () => action;
    backPage: (data: { loop: boolean }) => action;
    nextPage: (data: { loop: boolean }) => action;
    nextPageOrNewPage: () => action;
    firstPage: () => action;
    lastPage: () => action;
    clearToEnd: () => action;
    clearPast: () => action;
    clearOthers: () => action;
    applyPageRotation: () => action;
    changeToRef: (data: { index: number }) => action;
    changeToKey: (data: { index: number }) => action;
    changeLockFlag: (data: { index: number, enable: boolean }) => action;
    changeRiseFlag: (data: { index: number, enable: boolean }) => action;
    changeMirrorFlag: (data: { index: number, enable: boolean }) => action;
    copyCurrentPageToClipboard: () => action;
    copyInputShareUrlToClipboard: (data?: { native?: boolean }) => action;
    cutCurrentPage: () => action;
    insertPageFromClipboard: () => action;
    copyAllPagesToClipboard: () => action;
    cutAllPages: () => action;
    finishCutAllPages: (data: { copied: string, pageCount: number }) => action;
    replaceAllFromClipboard: () => action;
}

// Settles or drops the page-local editor state of the page being left: the drawing in progress,
// the rectangle selection, the pending comment and the SPAWN mino pick (its candidates belong to
// the page). openPage runs it only when the index changes, so an operation that moves
// currentIndex itself runs it first, while currentIndex still points at the page being left.
export const leaveCurrentPage = (state: State): NextState => sequence(state, [
    actions.fixInferencePiece(),
    actions.clearInferencePiece(),
    actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
    actions.clearRectSelection !== undefined ? actions.clearRectSelection() : undefined,
    actions.commitCommentText(),
    actions.cancelSpawnMinoPick(),
]);

// insertPage の直後に「今入れたページ」を開く。ページローテーションが先頭を削ると
// 挿入時に計算したインデックスがずれるため、確定後の currentIndex から導出する。
const openInsertedPage = (state: Readonly<State>): NextState =>
    pageActions.openPage({ index: state.fumen.currentIndex + 1 })(state);

// 全ページのコピー・切り取りで書き出すページ。ツリーモードなら #TREE= を先頭コメントに埋め込む。
const toTreeEmbeddedPages = (state: Readonly<State>): Page[] => {
    const treeExists = state.tree.enabled && state.tree.rootId !== null && state.tree.nodes.length > 0;
    const tree: SerializedTree | null = treeExists ? {
        nodes: state.tree.nodes,
        rootId: state.tree.rootId,
        version: 1,
    } : null;
    return embedTreeInPages(state.fumen.pages, tree, treeExists);
};

// INPUT の「その瞬間」を現在ページ1枚の専用URLにする。汎用エクスポートと違い isnap= を載せる
const shareInputSnapshotUrl = (state: Readonly<State>, native: boolean) => {
    const result = buildInputSharePage(state.fumen.pages, state.fumen.currentIndex, {
        rotationSystem: state.mode.rotationSystem,
        tree: state.tree.enabled && state.tree.rootId !== null
            ? { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 2 } : undefined,
        seed: Math.floor(Math.random() * 0x7fffffff),
    });
    if (result.status !== 'ok') {
        showToast(result.status === 'tooLong' ? i18n.InputState.CommentTooLong() : i18n.InputState.InvalidState());
        return;
    }

    (async () => {
        try {
            const params = new URLSearchParams();
            params.set('d', `v115@${await encode([result.page])}`);
            const url = `${window.location.origin}${window.location.pathname}#?${params.toString()}`;
            if (native && typeof navigator.share === 'function') {
                try {
                    await navigator.share({ url });
                    return;
                } catch (error: any) {
                    // 共有シートを閉じただけなら何もしない。使えなかったときはコピーに切り替える
                    if (error?.name === 'AbortError') {
                        return;
                    }
                }
            }
            if (await copyTextToClipboard(url)) {
                showToast(i18n.InputState.Copied(), 1000);
            } else {
                showToast(i18n.InputState.FailedToCopy());
            }
        } catch (error) {
            console.error(error);
            showToast(`${i18n.InputState.FailedToCopy()}: ${error}`);
        }
    })();
};

const startCutAllPages = (state: Readonly<State>): NextState => {
    const pages = toTreeEmbeddedPages(state);
    warnIfTreeCommentOverLimit(pages, { everyTime: true });

    (async () => {
        try {
            const url = `v115@${await encode(pages)}`;
            if (await copyTextToClipboard(url)) {
                main.finishCutAllPages({ copied: url, pageCount: pages.length });
            } else {
                showToast(i18n.Toast.FailedToCut());
            }
        } catch (error) {
            showToast(`${i18n.Toast.FailedToCut()}: ${error}`);
        }
    })();

    return undefined;
};

export const pageActions: Readonly<PageActions> = {
    reopenCurrentPage: () => (state): NextState => {
        return pageActions.openPage({ index: state.fumen.currentIndex })(state);
    },
    openPage: ({ index }) => (state): NextState => {
        rememberPageIndex(index);

        return sequence(state, [
            state.play.status === AnimationState.Play ? actions.startAnimation() : undefined,
            state.fumen.currentIndex !== index ? leaveCurrentPage : undefined,
            (settledState) => {
                const pages = new Pages(settledState.fumen.pages);

                const comment = pages.getComment(index);

                let text;
                let next;
                let hold;
                if (isQuizCommentResult(comment)) {
                    text = comment.quiz;
                    if (comment.quiz !== '') {
                        next = comment.quizAfterOperation.getNextPieces(5).filter(piece => piece !== Piece.Empty);
                        hold = comment.quizAfterOperation.getHoldPiece();
                    }
                } else {
                    text = comment.text;
                    next = comment.next;
                    hold = undefined;
                }

                const field = pages.getField(index, PageFieldOperation.None);

                const page = settledState.fumen.pages[index];
                const blocks = parseToBlocks(field, page.piece, page.commands);

                // テト譜の仕様により、最初のページのフラグが全体に反映される
                const globalFlags = settledState.fumen.pages[0]?.flags;
                const guideLineColor = globalFlags?.colorize ?? true;

                return sequence(settledState, [
                    actions.setComment({ comment: text }),
                    actions.setField({
                        field: blocks.playField,
                        move: page.piece,
                        filledHighlight: page.flags.lock,
                        inferences: settledState.events.inferences,
                        ghost: settledState.mode.ghostVisible,
                        allowSplit: settledState.mode.touch === TouchTypes.Drawing,
                        // 対象選択待ちのときだけ、タップできるミノ化候補を算出して光らせる
                        liftableCells: settledState.editorUi?.spawnMinoToggle?.pickArmed
                            ? liftableCellIndices(pages.getField(index, PageFieldOperation.Command))
                            : undefined,
                    }),
                    actions.setFieldColor({ guideLineColor }),
                    actions.setSentLine({ sentLine: blocks.sentLine }),
                    actions.setHold({ hold }),
                    actions.setNext({ next }),
                    newState => ({
                        fumen: {
                            ...newState.fumen,
                            currentIndex: index,
                        },
                        cache: {
                            ...newState.cache,
                            currentInitField: field,
                        },
                    }),
                    (newState) => {
                        // ツリー無効中もデータが残っている限りactiveNodeIdを追従させる
                        // (insertKeyPageなどのページ操作はenabledに関係なくツリーを更新するため)
                        if (newState.tree.rootId === null || newState.tree.nodes.length === 0) return undefined;
                        const tree: SerializedTree = {
                            nodes: newState.tree.nodes,
                            rootId: newState.tree.rootId,
                            version: 1,
                        };
                        const currentNode = findNodeByPageIndex(tree, index);
                        if (!currentNode || currentNode.id === newState.tree.activeNodeId) {
                            return undefined;
                        }
                        return {
                            tree: {
                                ...newState.tree,
                                activeNodeId: currentNode.id,
                            },
                        };
                    },
                    // 1ページになったらサムネイルスライダーは役目がないので閉じる
                    newState => newState.pageStrip?.open && newState.fumen.maxPage < 2
                        ? pageActions.closePageStrip()(newState) : undefined,
                ]);
            },
        ]);
    },
    openPageWhenChange: ({ index }) => (state): NextState => {
        if (state.fumen.currentIndex === index) {
            return undefined;
        }

        return pageActions.openPage({ index })(state);
    },
    openPageStrip: () => (state): NextState => {
        if (state.pageStrip.open || state.fumen.maxPage < 2 || isReaderBrowsing(state)) {
            return undefined;
        }
        return {
            pageStrip: {
                ...state.pageStrip,
                open: true,
            },
        };
    },
    togglePageStrip: () => (state): NextState => {
        // Reader で List / Tree を出している間は帯を開かない（Editor は従来どおり）
        if (!state.pageStrip.open && (state.fumen.maxPage < 2 || isReaderBrowsing(state))) {
            return undefined;
        }
        return {
            pageStrip: {
                ...state.pageStrip,
                open: !state.pageStrip.open,
            },
        };
    },
    closePageStrip: () => (state): NextState => closePageStripState(state),
    insertPage: ({ index, skipGrayAfterLineClear = false }) => (state): NextState => {
        const fumen = state.fumen;
        const pages = fumen.pages;

        const prevPage = pages[index - 1];
        const shouldInsertKey = state.tree.grayAfterLineClear
            || (prevPage !== undefined && prevPage.field.obj !== undefined);
        const insert = !shouldInsertKey
            ? pageActions.insertRefPage
            : pageActions.insertKeyPage;

        if (skipGrayAfterLineClear) {
            return pageActions.insertKeyPage({ index, skipGrayAfterLineClear })(state);
        }
        return insert({ index })(state);
    },
    insertRefPage: ({ index }) => (state): NextState => {
        const fumen = state.fumen;
        const pages = fumen.pages;
        if (pages.length < index) {
            return undefined;
        }

        return sequence(state, [
            actions.removeUnsettledItems(),
            actions.commitCommentText(),
            insertRefPage({ index }),
            actions.reopenCurrentPage(),
            pageActions.applyPageRotation(),
        ]);
    },
    insertKeyPage: ({ index, skipGrayAfterLineClear = false }) => (state): NextState => {
        const fumen = state.fumen;
        const pages = fumen.pages;
        if (pages.length < index) {
            return undefined;
        }

        return sequence(state, [
            actions.removeUnsettledItems(),
            actions.commitCommentText(),
            insertKeyPage({ index, skipGrayAfterLineClear }),
            actions.reopenCurrentPage(),
            pageActions.applyPageRotation(),
        ]);
    },
    insertNewPage: ({ index }) => (state): NextState => {
        const fumen = state.fumen;
        const pages = fumen.pages;
        if (pages.length < index) {
            return undefined;
        }

        return sequence(state, [
            actions.removeUnsettledItems(),
            // The page opened afterwards is a different one: drop the selection and SPAWN mino pick too
            leaveCurrentPage,
            insertNewPage({ index }),
            actions.reopenCurrentPage(),
            pageActions.applyPageRotation(),
        ]);
    },
    duplicatePage: ({ index }) => (state): NextState => {
        const fumen = state.fumen;
        const pages = fumen.pages;
        if (pages.length < index) {
            return undefined;
        }

        return sequence(state, [
            actions.removeUnsettledItems(),
            // The page opened afterwards is a different one: drop the selection and SPAWN mino pick too
            leaveCurrentPage,
            duplicatePage({ index }),
            actions.reopenCurrentPage(),
            pageActions.applyPageRotation(),
        ]);
    },
    duplicatePageToGray: ({ index }) => (state): NextState => {
        // insertPageを使用することで、LOCKフラグがONの場合はライン消去が適用される
        // (insertKeyPageはPageFieldOperation.Allを使用するため)
        return sequence(state, [
            pageActions.insertPage({ index }),
            openInsertedPage,
            actions.convertToGray(),
        ]);
    },
    duplicatePageOnly: ({ index }) => (state): NextState => {
        // insertPageを使用することで、LOCKフラグがONの場合はライン消去が適用される
        // (insertKeyPageはPageFieldOperation.Allを使用するため)
        // duplicatePageToGrayと同じだが、グレー変換を行わない
        return sequence(state, [
            pageActions.insertPage({ index }),
            openInsertedPage,
        ]);
    },
    removePage: ({ index }) => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItems(),
            // The page opened afterwards is a different one: drop the selection and SPAWN mino pick too
            leaveCurrentPage,
            removePage({ index }),
            actions.reopenCurrentPage(),
        ]);
    },
    removeUnsettledItems: () => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItemsInField(),
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
        ]);
    },
    backLoopPage: () => (state): NextState => {
        const index = (state.fumen.currentIndex - 1 + state.fumen.maxPage) % state.fumen.maxPage;
        return pageActions.openPage({ index })(state);
    },
    nextLoopPage: () => (state): NextState => {
        const index = (state.fumen.currentIndex + 1) % state.fumen.maxPage;
        return pageActions.openPage({ index })(state);
    },
    backPage: ({ loop }) => (state): NextState => {
        const backPage = state.fumen.currentIndex - 1;
        if (backPage < 0) {
            if (loop) {
                return sequence(state, [
                    actions.lastPage(),
                ]);
            }
            return;
        }

        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            actions.commitCommentText(),
            pageActions.openPage({ index: backPage }),
        ]);
    },
    nextPage: ({ loop }) => (state): NextState => {
        const fumen = state.fumen;
        const nextPage = fumen.currentIndex + 1;

        if (fumen.maxPage <= nextPage) {
            if (loop) {
                return sequence(state, [
                    actions.firstPage(),
                ]);
            }
            return;
        }

        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            actions.commitCommentText(),
            pageActions.openPage({ index: nextPage }),
        ]);
    },
    nextPageOrNewPage: () => (state): NextState => {
        const fumen = state.fumen;
        const nextPage = fumen.currentIndex + 1;

        if (fumen.maxPage <= nextPage) {
            return sequence(state, [
                pageActions.insertPage({ index: nextPage }),
                openInsertedPage,
            ]);
        }

        return sequence(state, [
            actions.nextPage({ loop: false }),
        ]);
    },
    firstPage: () => (state): NextState => {
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            pageActions.openPage({ index: 0 }),
        ]);
    },
    lastPage: () => (state): NextState => {
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            pageActions.openPage({ index: state.fumen.pages.length - 1 }),
        ]);
    },
    changeToRef: ({ index }) => (state): NextState => {
        if (index <= 0) {
            return undefined;
        }

        // A Ref page replays every page between it and its reference in page order. In a tree
        // that order runs through sibling branches unless the parent is the previous page.
        if (state.tree.enabled && state.tree.rootId !== null && state.tree.nodes.length > 0) {
            const tree: SerializedTree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 };
            const parentId = findNodeByPageIndex(tree, index)?.parentId;
            const parent = parentId != null ? findNode(tree, parentId) : undefined;
            if (parent === undefined || parent.pageIndex !== index - 1) {
                showToast(i18n.Toast.RefPageNeedsPreviousParent());
                return undefined;
            }
        }

        const task = toRefPageTask(index);

        // Apply the change before registering: registerHistoryTask autosaves from its state
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            (newState) => {
                const pages = new Pages(newState.fumen.pages);
                pages.toRefPage(index);

                return {
                    fumen: {
                        ...newState.fumen,
                        pages: pages.pages,
                    },
                };
            },
            actions.registerHistoryTask({ task }),
            (newState) => {
                return pageActions.openPage({ index: newState.fumen.currentIndex })(newState);
            },
        ]);

    },
    changeToKey: ({ index }) => (state): NextState => {
        if (index <= 0) {
            return undefined;
        }

        const task = toKeyPageTask(index);
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            (newState) => {
                const pages = new Pages(newState.fumen.pages);
                pages.toKeyPage(index);
                return {
                    fumen: {
                        ...newState.fumen,
                        pages: pages.pages,
                    },
                };
            },
            actions.registerHistoryTask({ task }),
            (newState) => {
                return pageActions.openPage({ index: newState.fumen.currentIndex })(newState);
            },
        ]);
    },
    changeLockFlag: ({ index, enable }) => (state): NextState => {
        const pages = state.fumen.pages;
        if (index < 0 || pages.length <= index) {
            return undefined;
        }

        const page = pages[index];
        const primitivePrev = toPrimitivePage(page);

        page.flags.lock = enable;

        const task = toSinglePageTask(index, primitivePrev, page);

        return sequence(state, [
            actions.registerHistoryTask({ task }),
            (newState) => {
                return {
                    fumen: {
                        ...newState.fumen,
                        pages,
                    },
                };
            },
            actions.reopenCurrentPage(),
        ]);
    },
    changeRiseFlag: ({ index, enable }) => (state): NextState => {
        const pages = state.fumen.pages;
        if (index < 0 || pages.length <= index) {
            return undefined;
        }

        const page = pages[index];
        const primitivePrev = toPrimitivePage(page);

        page.flags.rise = enable;

        const task = toSinglePageTask(index, primitivePrev, page);

        return sequence(state, [
            actions.registerHistoryTask({ task }),
            (newState) => {
                return {
                    fumen: {
                        ...newState.fumen,
                        pages,
                    },
                };
            },
        ]);
    },
    changeMirrorFlag: ({ index, enable }) => (state): NextState => {
        const pages = state.fumen.pages;
        if (index < 0 || pages.length <= index) {
            return undefined;
        }

        const page = pages[index];
        const primitivePrev = toPrimitivePage(page);

        page.flags.mirror = enable;

        const task = toSinglePageTask(index, primitivePrev, page);

        return sequence(state, [
            actions.registerHistoryTask({ task }),
            (newState) => {
                return {
                    fumen: {
                        ...newState.fumen,
                        pages,
                    },
                };
            },
        ]);
    },
    clearToEnd: () => (state): NextState => {
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            actions.commitCommentText(),
            clearToEnd({ pageIndex: state.fumen.currentIndex }),
            actions.reopenCurrentPage(),
        ]);
    },
    clearPast: () => (state): NextState => {
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            actions.commitCommentText(),
            clearPast({ pageIndex: state.fumen.currentIndex }),
            actions.reopenCurrentPage(),
        ]);
    },
    clearOthers: () => (state): NextState => {
        // 後ろ→前の順に削除し、同じ履歴キーで1回のUndoにまとめる
        const historyKey = generateKey();
        return sequence(state, [
            actions.fixInferencePiece(),
            actions.clearInferencePiece(),
            actions.commitCommentText(),
            clearToEnd({ historyKey, pageIndex: state.fumen.currentIndex }),
            removeLeadingPages({ historyKey, dropCount: state.fumen.currentIndex, nextIndex: 0 }),
            actions.reopenCurrentPage(),
        ]);
    },
    applyPageRotation: () => (state): NextState => {
        const limit = state.mode.pageRotationLimit;
        if (limit < 1) {
            return undefined;
        }

        return rotatePages({ limit })(state);
    },
    copyCurrentPageToClipboard: () => (state): NextState => {
        const currentIndex = state.fumen.currentIndex;
        const pages = state.fumen.pages;
        const pagesObj = new Pages(pages);

        // 現在のページのフィールドを取得（ライン消去なし、ピース配置前の状態）
        const field = pagesObj.getField(currentIndex, PageFieldOperation.Command);

        // 現在のページを独立したKeyPageとして構築
        const currentPage = pages[currentIndex];
        const singlePage: Page = {
            index: 0,
            field: { obj: field.copy() },
            comment: {
                text: currentPage.comment.text !== undefined
                    ? currentPage.comment.text
                    : (currentPage.comment.ref !== undefined
                        ? pages[currentPage.comment.ref].comment.text
                        : ''),
            },
            flags: {
                ...currentPage.flags,
                colorize: pages[0]?.flags.colorize ?? true,
            },
            piece: currentPage.piece, // ピースも含める（ライン消去前の状態）
        };

        // 非同期でエンコードしてクリップボードにコピー
        (async () => {
            try {
                const encoded = await encode([singlePage]);
                const url = `v115@${encoded}`;

                if (await copyTextToClipboard(url)) {
                    showToast(i18n.Toast.CopiedToClipboard(), 1000);
                } else {
                    showToast(i18n.Toast.FailedToCopy());
                }
            } catch (error) {
                showToast(`${i18n.Toast.FailedToCopy()}: ${error}`);
            }
        })();

        return undefined;
    },
    copyInputShareUrlToClipboard: ({ native = false } = {}) => (state): NextState => {
        return sequence(state, [
            actions.commitCommentText(),
            (newState) => {
                shareInputSnapshotUrl(newState, native);
                return undefined;
            },
        ]);
    },
    cutCurrentPage: () => (state): NextState => {
        const currentIndex = state.fumen.currentIndex;
        const pages = state.fumen.pages;
        const pagesObj = new Pages(pages);

        // 現在のページのフィールドを取得（ライン消去なし、ピース配置前の状態）
        const field = pagesObj.getField(currentIndex, PageFieldOperation.Command);

        // 現在のページを独立したKeyPageとして構築
        const currentPage = pages[currentIndex];
        const singlePage: Page = {
            index: 0,
            field: { obj: field.copy() },
            comment: {
                text: currentPage.comment.text !== undefined
                    ? currentPage.comment.text
                    : (currentPage.comment.ref !== undefined
                        ? pages[currentPage.comment.ref].comment.text
                        : ''),
            },
            flags: {
                // 元のfumenの最初のページのcolorizeフラグを継承
                ...currentPage.flags,
                colorize: pages[0]?.flags.colorize ?? true,
            },
            piece: currentPage.piece,
        };

        // 非同期でエンコードしてクリップボードにコピー
        (async () => {
            try {
                const encoded = await encode([singlePage]);
                const url = `v115@${encoded}`;

                if (await copyTextToClipboard(url)) {
                    showToast(i18n.Toast.CutToClipboard(), 1000);
                } else {
                    showToast(i18n.Toast.FailedToCut());
                }
            } catch (error) {
                showToast(`${i18n.Toast.FailedToCut()}: ${error}`);
            }
        })();

        // ページを削除（1ページしかない場合は新規fumenをロード）
        if (pages.length <= 1) {
            main.loadNewFumen();
            return undefined;
        }
        return pageActions.removePage({ index: currentIndex })(state);
    },
    insertPageFromClipboard: () => (state): NextState => {
        const currentIndex = state.fumen.currentIndex;

        (async () => {
            try {
                const content = await parseClipboard();

                switch (content.type) {
                case 'fumen': {
                    const decodedPages = await decode(content.fumen!);
                    main.appendPages({ pages: decodedPages, pageIndex: currentIndex + 1 });
                    showToast(i18n.Clipboard.Messages.InsertedFromClipboard(), 1000);
                    break;
                }
                case 'fieldText':
                case 'fieldImage': {
                    const page = createPageFromClipboardField(content.field!);
                    main.appendPages({ pages: [page], pageIndex: currentIndex + 1 });
                    let msg = i18n.Clipboard.Messages.InsertedField();
                    const warningText = content.unknownCellCount && content.unknownCellCount > 0
                        ? getUnknownCellsWarningMessage(content.unknownCellCount)
                        : content.warning;
                    if (warningText) {
                        msg += ` (${warningText})`;
                    }
                    showToast(msg, warningText ? 3000 : 1000);
                    break;
                }
                case 'none':
                default:
                    showToast(content.imageError
                        ? getClipboardImageErrorMessage(content.imageError)
                        : i18n.Clipboard.Errors.NoValidData());
                }
            } catch (error) {
                console.error(error);
                showToast(`${i18n.Clipboard.Errors.FailedToInsert()}: ${error}`);
            }
        })();

        return undefined;
    },
    copyAllPagesToClipboard: () => (state): NextState => {
        const pages = toTreeEmbeddedPages(state);
        warnIfTreeCommentOverLimit(pages, { everyTime: true });

        // 非同期でエンコードしてクリップボードにコピー
        (async () => {
            try {
                const encoded = await encode(pages);
                const url = `v115@${encoded}`;
                // データをElementに保存する（主にE2Eテスト用）
                document.body.setAttribute('datatest', 'copied-fumen-data');
                document.body.setAttribute('data', url);

                if (await copyTextToClipboard(url)) {
                    showToast(i18n.Toast.CopiedAllPages(pages.length), 1000);
                } else {
                    showToast(i18n.Toast.FailedToCopy());
                }
            } catch (error) {
                showToast(`${i18n.Toast.FailedToCopy()}: ${error}`);
            }
        })();

        return undefined;
    },
    cutAllPages: () => (state): NextState => {
        return sequence(state, [
            actions.commitCommentText(),
            startCutAllPages,
        ]);
    },
    // Clipboard API のコピーは非同期に完了する。待っている間に編集や別テト譜の読み込みがあれば、
    // クリップボードにあるのは古い内容なので、空テト譜で上書きせずにコピーだけで終える。
    // ページはその場で書き換えられることもあるため、参照や Undo 件数ではなく再エンコードした内容で比べる。
    finishCutAllPages: ({ copied, pageCount }) => (state): NextState => {
        // 入力途中のコメントはまだページに反映されていない
        const changed = resources.comment !== undefined
            || `v115@${encodeSync(toTreeEmbeddedPages(state))}` !== copied;
        if (changed) {
            showToast(i18n.Toast.CopiedAllPages(pageCount), 1000);
            return undefined;
        }
        showToast(i18n.Toast.CutAllPages(pageCount), 1000);
        main.loadNewFumen();
        return undefined;
    },
    replaceAllFromClipboard: () => (state): NextState => {
        (async () => {
            try {
                const content = await parseClipboard();

                switch (content.type) {
                case 'fumen': {
                    const decodedPages = await decode(content.fumen!);
                    main.loadFumen({ fumen: content.fumen! });
                    showToast(i18n.Clipboard.Messages.ReplacedPages(decodedPages.length), 1000);
                    break;
                }
                case 'fieldText':
                case 'fieldImage': {
                    const page = createPageFromClipboardField(content.field!);
                    const encoded = await encode([page]);
                    main.loadFumen({ fumen: `v115@${encoded}` });
                    let msg = i18n.Clipboard.Messages.ReplacedWithField();
                    const warningText = content.unknownCellCount && content.unknownCellCount > 0
                        ? getUnknownCellsWarningMessage(content.unknownCellCount)
                        : content.warning;
                    if (warningText) {
                        msg += ` (${warningText})`;
                    }
                    showToast(msg, warningText ? 3000 : 1000);
                    break;
                }
                case 'none':
                default:
                    showToast(content.imageError
                        ? getClipboardImageErrorMessage(content.imageError)
                        : i18n.Clipboard.Errors.NoValidData());
                }
            } catch (error) {
                console.error(error);
                showToast(`${i18n.Clipboard.Errors.FailedToReplace()}: ${error}`);
            }
        })();

        return undefined;
    },
};

export const parseToBlocks = (field: Field, move?: Move, commands?: Page['commands']) => {
    const parse = (piece: Piece) => ({ piece });

    const playField: Block[] = field.toPlayFieldPieces().map(parse);
    const sentLine: Block[] = field.toSentLintPieces().map(parse);

    if (commands !== undefined) {
        Object.keys(commands.pre)
            .map(key => commands.pre[key])
            .forEach((command: PreCommand) => {
                switch (command.type) {
                case 'block': {
                    const { x, y, piece } = command;
                    playField[x + y * 10] = { piece };
                    return;
                }
                case 'sentBlock': {
                    const { x, y, piece } = command;
                    sentLine[x + y * 10] = { piece };
                    return;
                }
                }
            });
    }

    return { playField, sentLine };
};

const insertRefPage = ({ index }: { index: number }) => (state: Readonly<State>): NextState => {
    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, state.fumen.pages, state.fumen.currentIndex);

        // Apply page changes
        const pagesObj = new Pages(state.fumen.pages);
        pagesObj.insertRefPage(index);
        const newPages = pagesObj.pages;

        // Insert new page after the previous page (index - 1), or at root if index is 0
        const parentPageIndex = index > 0 ? index - 1 : 0;
        const newTree = insertPageIntoTree(currentTree, index, parentPageIndex);
        const currentNode = findNodeByPageIndex(newTree, index);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, index);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    }

    // No tree data - use original page-only task
    const pagesObj = new Pages(state.fumen.pages);
    pagesObj.insertRefPage(index);
    const newPages = pagesObj.pages;

    const task = toInsertPageTask(index, [toPrimitivePage(newPages[index])], state.fumen.currentIndex);
    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
            },
        }),
        actions.registerHistoryTask({ task }),
    ]);
};

const insertKeyPage = ({ index, skipGrayAfterLineClear = false }: {
    index: number;
    skipGrayAfterLineClear?: boolean;
}) => (state: Readonly<State>): NextState => {
    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, state.fumen.pages, state.fumen.currentIndex);

        // Apply page changes
        const pagesObj = new Pages(state.fumen.pages);
        pagesObj.insertKeyPage(index);
        const newPages = pagesObj.pages;
        const insertedPage = newPages[index];
        if (state.tree.grayAfterLineClear && !skipGrayAfterLineClear && insertedPage?.field.obj !== undefined) {
            insertedPage.field.obj.convertToGray();
        }

        // Insert new page after the previous page (index - 1), or at root if index is 0
        const parentPageIndex = index > 0 ? index - 1 : 0;
        const newTree = insertPageIntoTree(currentTree, index, parentPageIndex);
        const currentNode = findNodeByPageIndex(newTree, index);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, index);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    }

    // No tree data - use original page-only task
    const pagesObj = new Pages(state.fumen.pages);
    pagesObj.insertKeyPage(index);
    const newPages = pagesObj.pages;
    const insertedPage = newPages[index];
    if (state.tree.grayAfterLineClear && !skipGrayAfterLineClear && insertedPage?.field.obj !== undefined) {
        insertedPage.field.obj.convertToGray();
    }

    const task = toInsertPageTask(index, [toPrimitivePage(newPages[index])], state.fumen.currentIndex);
    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
            },
        }),
        actions.registerHistoryTask({ task }),
    ]);
};

const insertNewPage = ({ index }: { index: number }) => (state: Readonly<State>): NextState => {
    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, state.fumen.pages, state.fumen.currentIndex);

        // Apply all page changes
        let pages = state.fumen.pages;

        // 次のページをKeyにする
        const nextPage = pages[index];
        if (nextPage !== undefined && nextPage.field.ref !== undefined) {
            const pagesObj = new Pages(pages);
            pagesObj.toKeyPage(index);
            pages = pagesObj.pages;
        }

        // 次のページのコメントを固定する
        if (nextPage !== undefined && nextPage.comment.ref !== undefined) {
            const pagesObj = new Pages(pages);
            pagesObj.freezeComment(index);
            pages = pagesObj.pages;
        }

        // 次のページの前にKeyPageを追加
        {
            const pagesObj = new Pages(pages);
            pagesObj.insertKeyPage(index);
            pages = pagesObj.pages;
        }

        // 追加したページのコメントを固定する
        const insertedPage = pages[index];
        if (insertedPage !== undefined && insertedPage.comment.text === undefined) {
            const pagesObj = new Pages(pages);
            pagesObj.freezeComment(index);
            pages = pagesObj.pages;
        }

        // ADD always creates a blank page; gray-after-line-clear is unrelated to ADD.
        if (insertedPage.field.obj !== undefined) {
            insertedPage.field.obj = new Field({});
        }

        // コメントをリセットする
        if (insertedPage.comment.text !== undefined) {
            insertedPage.comment.text = '';
        }

        // Insert new page after the previous page (index - 1), or at root if index is 0
        const parentPageIndex = index > 0 ? index - 1 : 0;
        const newTree = insertPageIntoTree(currentTree, index, parentPageIndex);
        const currentNode = findNodeByPageIndex(newTree, index);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, pages, index);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages,
                    maxPage: pages.length,
                    currentIndex: index,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    }

    // No tree data - use original page-only tasks
    let pages = state.fumen.pages;
    const tasks = [];

    // 次のページをKeyにする
    const nextPage = pages[index];
    if (nextPage !== undefined && nextPage.field.ref !== undefined) {
        const pagesObj = new Pages(pages);
        pagesObj.toKeyPage(index);
        pages = pagesObj.pages;

        const task = toKeyPageTask(index);
        tasks.push(task);
    }

    // 次のページのコメントを固定する
    if (nextPage !== undefined && nextPage.comment.ref !== undefined) {
        const pagesObj = new Pages(pages);
        pagesObj.freezeComment(index);
        pages = pagesObj.pages;

        const task = toFreezeCommentTask(index);
        tasks.push(task);
    }

    // 次のページの前にKeyPageを追加
    {
        const pagesObj = new Pages(pages);
        pagesObj.insertKeyPage(index);
        pages = pagesObj.pages;

        const task = toInsertPageTask(index, [toPrimitivePage(pages[index])], state.fumen.currentIndex);
        tasks.push(task);
    }

    // 追加したページのコメントを固定する
    const insertedPage = pages[index];
    if (insertedPage !== undefined && insertedPage.comment.text === undefined) {
        const pagesObj = new Pages(pages);
        pagesObj.freezeComment(index);
        pages = pagesObj.pages;

        const task = toFreezeCommentTask(index);
        tasks.push(task);
    }

    const primitivePage = toPrimitivePage(insertedPage);

    // ADD always creates a blank page; gray-after-line-clear is unrelated to ADD.
    if (insertedPage.field.obj !== undefined) {
        insertedPage.field.obj = new Field({});
    }

    // コメントをリセットする
    if (insertedPage.comment.text !== undefined) {
        insertedPage.comment.text = '';
    }

    // ページの変更を記録する
    {
        const task = toSinglePageTask(index, primitivePage, insertedPage);
        tasks.push(task);
    }

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages,
                maxPage: pages.length,
                currentIndex: index,
            },
        }),
        actions.registerHistoryTask({ task: toPageTaskStack(tasks, state.fumen.currentIndex) }),
    ]);
};

const duplicatePage = ({ index }: { index: number }) => (state: Readonly<State>): NextState => {
    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, state.fumen.pages, state.fumen.currentIndex);

        // Apply page changes
        const pagesObj = new Pages(state.fumen.pages);
        pagesObj.duplicatePage(index);
        const newPages = pagesObj.pages;

        // Insert duplicated page after the current page (index - 1 because it was inserted at index)
        const parentPageIndex = index > 0 ? index - 1 : 0;
        const newTree = insertPageIntoTree(currentTree, index, parentPageIndex);
        const currentNode = findNodeByPageIndex(newTree, index);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, index);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    }

    // No tree data - use original page-only task
    const pagesObj = new Pages(state.fumen.pages);
    pagesObj.duplicatePage(index);
    const newPages = pagesObj.pages;

    const task = toInsertPageTask(index, [toPrimitivePage(newPages[index])], state.fumen.currentIndex);
    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
            },
        }),
        actions.registerHistoryTask({ task }),
    ]);
};

const removePage = ({ index }: { index: number }) => (state: Readonly<State>): NextState => {
    const fumen = state.fumen;
    const pages = fumen.pages;

    if (index < 0) {
        throw new FumenError(`Illegal index: ${index}`);
    }

    if (pages.length <= 1) {
        return;
    }

    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, pages, state.fumen.currentIndex);

        // Apply page changes
        const currentPage = pages[index];
        const nextPageIndex = index + 1;
        const nextPage = pages[nextPageIndex];
        const pagesObj = new Pages(pages);

        // 次のページがあるときはKeyにする
        if (nextPage !== undefined) {
            if (nextPage.field.obj === undefined) {
                pagesObj.toKeyPage(nextPageIndex);
            }

            if (nextPage.comment.ref !== undefined) {
                pagesObj.freezeComment(nextPageIndex);
            }

            if (index === 0 && currentPage.flags.colorize !== nextPage.flags.colorize) {
                nextPage.flags.colorize = currentPage.flags.colorize;
            }
        }

        // 現ページの削除
        pagesObj.deletePage(index, index + 1);

        const newPages = pagesObj.pages;
        const nextIndex = index < newPages.length ? index : newPages.length - 1;

        // Update tree
        const newTree = removePageFromTree(currentTree, index);
        const currentNode = findNodeByPageIndex(newTree, nextIndex);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, nextIndex);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                    currentIndex: nextIndex,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            mementoActions.registerHistoryTask({ task }),
        ]);
    }

    // No tree data - use original page-only tasks
    const currentPage = pages[index];
    const nextPageIndex = index + 1;
    const nextPage = pages[nextPageIndex];
    const pagesObj = new Pages(pages);
    const tasks: OperationTask[] = [];

    // 次のページがあるときはKeyにする
    if (nextPage !== undefined) {
        if (nextPage.field.obj === undefined) {
            pagesObj.toKeyPage(nextPageIndex);
            tasks.push(toKeyPageTask(nextPageIndex));
        }

        if (nextPage.comment.ref !== undefined) {
            pagesObj.freezeComment(nextPageIndex);
            tasks.push(toFreezeCommentTask(nextPageIndex));
        }

        if (index === 0 && currentPage.flags.colorize !== nextPage.flags.colorize) {
            const primitiveNextPage = toPrimitivePage(nextPage);
            nextPage.flags.colorize = currentPage.flags.colorize;
            tasks.push(toSinglePageTask(nextPageIndex, primitiveNextPage, nextPage));
        }
    }

    // 現ページの削除
    {
        const primitiveCurrentPage = toPrimitivePage(currentPage);
        pagesObj.deletePage(index, index + 1);
        tasks.push(toRemovePageTask(index, index + 1, [primitiveCurrentPage], index));
    }

    const newPages = pagesObj.pages;
    const nextIndex = index < newPages.length ? index : newPages.length - 1;

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
                currentIndex: nextIndex,
            },
        }),
        actions.registerHistoryTask({ task: toPageTaskStack(tasks, index) }),
    ]);
};

// historyKeyを渡すと、同じキーで直前に登録された履歴へ結合する
const registerKeyedHistoryTask = (task: OperationTask, historyKey?: string) => (
    historyKey === undefined
        ? mementoActions.registerHistoryTask({ task })
        : mementoActions.registerHistoryTask({ task: { ...task, key: historyKey }, mergeKey: historyKey })
);

const clearToEnd = (
    { pageIndex, historyKey }: { pageIndex: number, historyKey?: string },
) => (state: Readonly<State>): NextState => {
    const fumen = state.fumen;
    const pages = fumen.pages;

    if (pageIndex < 0) {
        throw new FumenError(`Illegal index: ${pageIndex}`);
    }

    const nextPageIndex = pageIndex + 1;
    if (pages.length <= 1 || pages.length <= nextPageIndex) {
        return;
    }

    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, pages, state.fumen.currentIndex);

        // Apply page changes
        const pagesObj = new Pages(pages);
        pagesObj.deletePage(nextPageIndex, pages.length);
        const newPages = pagesObj.pages;
        const nextIndex = pageIndex < newPages.length ? pageIndex : newPages.length - 1;

        // Update tree
        const newTree = removePagesFromTree(currentTree, nextPageIndex, pages.length);
        const currentNode = findNodeByPageIndex(newTree, nextIndex);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, nextIndex);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                    currentIndex: nextIndex,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            registerKeyedHistoryTask(task, historyKey),
        ]);
    }

    // No tree data - use original page-only task
    const pagesObj = new Pages(pages);

    // 次のページ以降を削除
    const primitivePages = pages.slice(nextPageIndex).map(toPrimitivePage);
    pagesObj.deletePage(nextPageIndex, pages.length);
    const task = toRemovePageTask(nextPageIndex, pages.length, primitivePages, pageIndex);

    const newPages = pagesObj.pages;
    const nextIndex = pageIndex < newPages.length ? pageIndex : newPages.length - 1;

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
                currentIndex: nextIndex,
            },
        }),
        registerKeyedHistoryTask(task, historyKey),
    ]);
};

// 先頭からdropCount枚を削除する。残る先頭ページ (旧index=dropCount) はKey化・コメント確定・
// colorize継承を行ってから消すため、後続ページの参照が壊れない。
const removeLeadingPages = (
    { dropCount, nextIndex, historyKey }: { dropCount: number, nextIndex: number, historyKey?: string },
) => (state: Readonly<State>): NextState => {
    const fumen = state.fumen;
    const pages = fumen.pages;
    const pageIndex = dropCount;

    if (pageIndex < 0) {
        throw new FumenError(`Illegal index: ${pageIndex}`);
    }

    if (pages.length <= 1 || pageIndex === 0) {
        return;
    }

    const firstPage = pages[0];
    if (firstPage === undefined) {
        return;
    }

    // Check if tree data exists
    const hasTreeData = state.tree.rootId !== null && state.tree.nodes.length > 0;

    if (hasTreeData) {
        // Use tree operation task for proper undo/redo with tree structure
        const currentTree: SerializedTree = {
            nodes: state.tree.nodes,
            rootId: state.tree.rootId,
            version: 1,
        };

        // Create snapshot before changes
        const prevSnapshot = createSnapshot(currentTree, pages, state.fumen.currentIndex);

        // Apply all page changes
        const currentPage = pages[pageIndex];
        const pagesObj = new Pages(pages);

        // 次のページがあるときはKeyにする
        if (currentPage !== undefined) {
            if (currentPage.field.obj === undefined) {
                pagesObj.toKeyPage(pageIndex);
            }

            if (currentPage.comment.ref !== undefined) {
                pagesObj.freezeComment(pageIndex);
            }

            if (firstPage.flags.colorize !== currentPage.flags.colorize) {
                currentPage.flags.colorize = firstPage.flags.colorize;
            }
        }

        // 前までのページを削除
        pagesObj.deletePage(0, pageIndex);
        const newPages = pagesObj.pages;

        // Update tree
        const newTree = removePagesFromTree(currentTree, 0, pageIndex);
        const currentNode = findNodeByPageIndex(newTree, nextIndex);

        // Create snapshot after changes
        const nextSnapshot = createSnapshot(newTree, newPages, nextIndex);

        // Create tree operation task
        const task = toTreeOperationTask(prevSnapshot, nextSnapshot);

        return sequence(state, [
            () => ({
                fumen: {
                    ...state.fumen,
                    pages: newPages,
                    maxPage: newPages.length,
                    currentIndex: nextIndex,
                },
                tree: {
                    ...state.tree,
                    nodes: newTree.nodes,
                    rootId: newTree.rootId,
                    activeNodeId: currentNode?.id ?? null,
                },
            }),
            registerKeyedHistoryTask(task, historyKey),
            actions.reopenCurrentPage(),
        ]);
    }

    // No tree data - use original page-only tasks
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

        if (firstPage.flags.colorize !== currentPage.flags.colorize) {
            const primitivePage = toPrimitivePage(currentPage);
            currentPage.flags.colorize = firstPage.flags.colorize;
            tasks.push(toSinglePageTask(pageIndex, primitivePage, currentPage));
        }
    }

    // 前までのページを削除
    {
        const primitivePages = pages.slice(0, pageIndex).map(toPrimitivePage);
        pagesObj.deletePage(0, pageIndex);
        tasks.push(toRemovePageTask(0, pageIndex, primitivePages, nextIndex));
    }

    const newPages = pagesObj.pages;

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: newPages,
                maxPage: newPages.length,
                currentIndex: nextIndex,
            },
        }),
        registerKeyedHistoryTask(toPageTaskStack(tasks, nextIndex + pageIndex), historyKey),
        actions.reopenCurrentPage(),
    ]);
};

const clearPast = ({ pageIndex }: { pageIndex: number }) => (state: Readonly<State>): NextState => {
    return removeLeadingPages({ dropCount: pageIndex, nextIndex: 0 })(state);
};

// ページローテーション: 保持上限を超えた分だけ、古いページ番号から削除する。
// ページ追加系アクションの末尾で呼ばれるため、currentIndex は確定済み。
const rotatePages = ({ limit }: { limit: number }) => (state: Readonly<State>): NextState => {
    const pages = state.fumen.pages;
    const dropCount = pages.length - limit;
    // 現在ページより後ろは消さない。上限まで削れないときは削れる分だけ古い側を落とす。
    const safeDropCount = Math.min(dropCount, state.fumen.currentIndex);
    if (safeDropCount <= 0) {
        return undefined;
    }

    return removeLeadingPages({
        dropCount: safeDropCount,
        nextIndex: state.fumen.currentIndex - safeDropCount,
    })(state);
};
