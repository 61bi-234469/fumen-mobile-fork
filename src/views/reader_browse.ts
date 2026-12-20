import { h } from 'hyperapp';
import { div } from '@hyperapp/html';
import { State } from '../states';
import { Actions } from '../actions';
import { i18n } from '../locales/keys';
import { px, style } from '../lib/types';
import { ListViewGrid } from '../components/list_view/list_view_grid';
import { FumenGraph } from '../components/tree/fumen_graph';
import { FLOATING_EDIT_BUTTON_CLEARANCE } from '../components/tools/floating_edit_button';
import { LIST_VIEW_SCALE_RANGE, TREE_VIEW_SCALE_RANGE } from '../lib/fumen/tree_types';
import { findNodeByPageIndex } from '../lib/fumen/tree_utils';

export type ReaderBrowseView = 'list' | 'tree';

export const READER_BROWSE_HEADER_HEIGHT = 36;
const SCALE_STEP = .2;
const WHEEL_FACTOR = 1.1;
// 手で動かした後、再生中の追従を再開するまでの時間
export const READER_FOLLOW_RESUME_DELAY_MS = 3000;
const SCROLL_MARGIN = 8;

// ============================================================================
// スクロール位置の記憶と、現在項目への追従（List / Tree 共通）
// ============================================================================

interface ScrollMemo {
    session: number;
    left: number;
    top: number;
    // 最後に表示していたページ。同じページのまま戻ってきたら前回の位置を復元する
    pageIndex: number;
    layoutKey: string;
}

const memos: { [view in ReaderBrowseView]?: ScrollMemo } = {};

const manual = {
    active: false,
    hold: false,
    timer: null as ReturnType<typeof setTimeout> | null,
};

let attached: { element: HTMLElement, view: ReaderBrowseView, cleanup: () => void } | null = null;
// 自分で動かした位置。この位置への scroll イベントは手動操作として数えない
let expectedScroll: { element: HTMLElement, left: number, top: number } | null = null;

const clearManualTimer = () => {
    if (manual.timer !== null) {
        clearTimeout(manual.timer);
        manual.timer = null;
    }
};

const restartManualTimer = () => {
    clearManualTimer();
    manual.timer = setTimeout(() => {
        manual.timer = null;
        manual.active = false;
    }, READER_FOLLOW_RESUME_DELAY_MS);
};

const markManual = () => {
    manual.active = true;
    if (!manual.hold) {
        restartManualTimer();
    }
};

const holdManual = () => {
    manual.active = true;
    manual.hold = true;
    clearManualTimer();
};

const releaseManual = () => {
    if (!manual.hold) {
        return;
    }
    manual.hold = false;
    restartManualTimer();
};

const stopManualTracking = () => {
    clearManualTimer();
    manual.active = false;
    manual.hold = false;
};

const detach = () => {
    if (attached !== null) {
        attached.cleanup();
        attached = null;
    }
    expectedScroll = null;
};

const attach = (element: HTMLElement, view: ReaderBrowseView) => {
    if (attached !== null && attached.element === element) {
        return;
    }
    detach();
    const onScroll = () => {
        const memo = memos[view];
        if (memo !== undefined) {
            memo.left = element.scrollLeft;
            memo.top = element.scrollTop;
        }
        if (expectedScroll !== null && expectedScroll.element === element
            && Math.abs(element.scrollLeft - expectedScroll.left) < 1
            && Math.abs(element.scrollTop - expectedScroll.top) < 1) {
            expectedScroll = null;
            return;
        }
        markManual();
    };
    const onWheel = () => markManual();
    element.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener('wheel', onWheel, { passive: true });
    element.addEventListener('touchstart', holdManual, { passive: true });
    element.addEventListener('touchend', releaseManual, { passive: true });
    element.addEventListener('touchcancel', releaseManual, { passive: true });
    attached = {
        element,
        view,
        cleanup: () => {
            element.removeEventListener('scroll', onScroll);
            element.removeEventListener('wheel', onWheel);
            element.removeEventListener('touchstart', holdManual);
            element.removeEventListener('touchend', releaseManual);
            element.removeEventListener('touchcancel', releaseManual);
        },
    };
};

const setScroll = (element: HTMLElement, view: ReaderBrowseView, left: number, top: number) => {
    element.scrollLeft = Math.max(0, left);
    element.scrollTop = Math.max(0, top);
    const actualLeft = element.scrollLeft;
    const actualTop = element.scrollTop;
    expectedScroll = { element, left: actualLeft, top: actualTop };
    const memo = memos[view];
    if (memo !== undefined) {
        memo.left = actualLeft;
        memo.top = actualTop;
    }
};

// 現在項目が見えるよう、必要な距離だけ動かす
export const scrollIntoViewMinimal = (
    container: { scrollLeft: number, scrollTop: number, clientWidth: number, clientHeight: number },
    target: { left: number, top: number, width: number, height: number },
    margin: number = SCROLL_MARGIN,
): { left: number, top: number } => {
    const axis = (start: number, size: number, scroll: number, view: number) => {
        if (size + margin * 2 > view || start < scroll + margin) {
            return start - margin;
        }
        if (start + size > scroll + view - margin) {
            return start + size - view + margin;
        }
        return scroll;
    };
    return {
        left: axis(target.left, target.width, container.scrollLeft, container.clientWidth),
        top: axis(target.top, target.height, container.scrollTop, container.clientHeight),
    };
};

const scrollToTarget = (element: HTMLElement, view: ReaderBrowseView, target: Element | null) => {
    if (target === null) {
        return;
    }
    const containerRect = element.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const next = scrollIntoViewMinimal(element, {
        left: targetRect.left - containerRect.left + element.scrollLeft,
        top: targetRect.top - containerRect.top + element.scrollTop,
        width: targetRect.width,
        height: targetRect.height,
    });
    if (next.left !== element.scrollLeft || next.top !== element.scrollTop) {
        setScroll(element, view, next.left, next.top);
    }
};

interface RenderContext {
    view: ReaderBrowseView;
    session: number;
    pageIndex: number;
    layoutKey: string;
    findTarget: (container: HTMLElement) => Element | null;
}

const onContainerRender = (context: RenderContext) => (element: HTMLElement, created: boolean) => {
    const { view, session, pageIndex, layoutKey } = context;
    attach(element, view);

    let memo = memos[view];
    if (memo !== undefined && memo.session !== session) {
        memo = undefined;
    }

    if (memo === undefined) {
        memos[view] = { session, pageIndex, layoutKey, left: 0, top: 0 };
        scrollToTarget(element, view, context.findTarget(element));
        return;
    }

    if (created) {
        if (memo.pageIndex === pageIndex && memo.layoutKey === layoutKey) {
            setScroll(element, view, memo.left, memo.top);
        } else {
            scrollToTarget(element, view, context.findTarget(element));
        }
    } else if (memo.layoutKey !== layoutKey) {
        // 幅や倍率が変わると前の位置は意味を失うので、現在項目を優先する
        scrollToTarget(element, view, context.findTarget(element));
    } else if (memo.pageIndex !== pageIndex && !manual.active) {
        scrollToTarget(element, view, context.findTarget(element));
    }
    memo.pageIndex = pageIndex;
    memo.layoutKey = layoutKey;
};

// カードを選んで Field に戻るとき、戻り先を「選んだページ」として覚える
export const noteReaderBrowseSelection = (view: ReaderBrowseView, pageIndex: number) => {
    const memo = memos[view];
    if (memo !== undefined) {
        memo.pageIndex = pageIndex;
    }
};

export const resetReaderBrowseMemoryForTest = () => {
    detach();
    stopManualTracking();
    delete memos.list;
    delete memos.tree;
};

// ============================================================================
// 描画
// ============================================================================

interface PanelSize {
    width: number;
    height: number;
}

const zoomButtonStyle = (enabled: boolean, wide: boolean) => style({
    border: 'none',
    backgroundColor: '#fff',
    width: wide ? 'auto' : px(30),
    minWidth: wide ? px(48) : undefined,
    height: px(26),
    padding: wide ? '0 6px' : 0,
    color: enabled ? '#455a64' : '#b0bec5',
    cursor: enabled ? 'pointer' : 'default',
    fontSize: px(wide ? 12 : 16),
    fontWeight: 600,
    lineHeight: px(26),
    borderLeft: wide ? 'solid 1px #e2e8f0' : undefined,
    borderRight: wide ? 'solid 1px #e2e8f0' : undefined,
    fontVariantNumeric: 'tabular-nums',
});

const header = (view: ReaderBrowseView, scale: number, actions: Actions) => {
    const range = view === 'tree' ? TREE_VIEW_SCALE_RANGE : LIST_VIEW_SCALE_RANGE;
    const percent = Math.round(scale * 100);
    const canZoomOut = range.min < scale - 1e-9;
    const canZoomIn = scale + 1e-9 < range.max;
    const setScale = (next: number) => actions.setReaderScale({ view, scale: Math.round(next * 100) / 100 });

    return div({
        key: 'reader-browse-header',
        style: style({
            height: px(READER_BROWSE_HEADER_HEIGHT),
            flex: 'none',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: px(6),
            padding: '0 10px',
            boxSizing: 'border-box',
            backgroundColor: '#fff',
            borderBottom: 'solid 1px #e2e8f0',
            fontSize: px(12),
            color: '#546e7a',
        }),
    }, [
        h('span', {
            key: 'reader-browse-readonly',
            datatest: 'reader-browse-readonly',
            title: i18n.ReaderView.ReadOnlyTitle(),
            style: style({ display: 'inline-flex', alignItems: 'center', gap: px(3), fontWeight: 600 }),
        }, [
            h('i', {
                className: 'material-icons',
                'aria-hidden': 'true',
                style: style({ fontSize: px(15), width: px(15), height: px(15), lineHeight: px(15) }),
            }, 'visibility'),
            i18n.ReaderView.ReadOnly(),
        ]),
        h('span', { key: 'reader-browse-spacer', style: style({ flex: '1 1 auto' }) }),
        div({
            key: 'reader-browse-zoom',
            style: style({
                display: 'inline-flex',
                border: 'solid 1px #e2e8f0',
                borderRadius: px(8),
                overflow: 'hidden',
                backgroundColor: '#fff',
            }),
        }, [
            h('button', {
                key: 'zoom-out',
                type: 'button',
                datatest: 'btn-reader-browse-zoom-out',
                title: i18n.ReaderView.ZoomOut(),
                'aria-label': i18n.ReaderView.ZoomOut(),
                'aria-disabled': canZoomOut ? 'false' : 'true',
                style: zoomButtonStyle(canZoomOut, false),
                onclick: () => canZoomOut && setScale(scale - SCALE_STEP),
            }, '−'),
            h('button', {
                key: 'zoom-reset',
                type: 'button',
                datatest: 'btn-reader-browse-zoom-reset',
                title: i18n.TreeView.ZoomReset(),
                'aria-label': i18n.TreeView.ZoomReset(),
                style: zoomButtonStyle(true, true),
                onclick: () => setScale(1),
            }, `${percent}%`),
            h('button', {
                key: 'zoom-in',
                type: 'button',
                datatest: 'btn-reader-browse-zoom-in',
                title: i18n.ReaderView.ZoomIn(),
                'aria-label': i18n.ReaderView.ZoomIn(),
                'aria-disabled': canZoomIn ? 'false' : 'true',
                style: zoomButtonStyle(canZoomIn, false),
                onclick: () => canZoomIn && setScale(scale + SCALE_STEP),
            }, '+'),
        ]),
    ]);
};

const layoutKeyOf = (scale: number, size: PanelSize) => `${scale}|${size.width}x${size.height}`;

const renderList = (state: State, actions: Actions, size: PanelSize, switchToField: boolean) => {
    const scale = state.reader.listScale;
    const contentHeight = size.height - READER_BROWSE_HEADER_HEIGHT;
    const pageIndex = state.fumen.currentIndex;
    return ListViewGrid({
        scale,
        pages: state.fumen.pages,
        guideLineColor: state.fumen.guideLineColor,
        containerWidth: size.width,
        containerHeight: contentHeight,
        trimTopBlank: state.listView.trimTopBlank,
        currentIndex: pageIndex,
        datatest: 'reader-browse-list',
        readonly: true,
        // 左下に浮かぶ編集ボタンに最後の行が隠れないようにする（split でも一覧が左にある）
        bottomPadding: FLOATING_EDIT_BUTTON_CLEARANCE,
        actions: {
            onSelect: (index: number) => {
                if (switchToField) {
                    noteReaderBrowseSelection('list', index);
                }
                actions.openPageFromReaderView({ index });
            },
            onContainerRender: onContainerRender({
                pageIndex,
                view: 'list',
                session: state.reader.session,
                layoutKey: layoutKeyOf(scale, { width: size.width, height: contentHeight }),
                findTarget: container => container.querySelector(`[datatest="list-view-item-${pageIndex}"]`),
            }),
        },
    });
};

const renderTree = (state: State, actions: Actions, size: PanelSize, switchToField: boolean) => {
    const scale = state.reader.treeScale;
    const contentHeight = size.height - READER_BROWSE_HEADER_HEIGHT;
    const pageIndex = state.fumen.currentIndex;
    const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
    const activeNodeId = state.tree.activeNodeId ?? findNodeByPageIndex(tree, pageIndex)?.id ?? null;
    return FumenGraph({
        tree,
        activeNodeId,
        scale,
        pages: state.fumen.pages,
        guideLineColor: state.fumen.guideLineColor,
        containerWidth: size.width,
        containerHeight: contentHeight,
        trimTopBlank: state.listView.trimTopBlank,
        readonly: true,
        containerDatatest: 'reader-browse-tree',
        actions: {
            onSelect: (nodeId) => {
                const node = state.tree.nodes.find(candidate => candidate.id === nodeId);
                if (node === undefined || node.pageIndex < 0) {
                    return;
                }
                if (switchToField) {
                    noteReaderBrowseSelection('tree', node.pageIndex);
                }
                actions.openPageFromReaderView({ index: node.pageIndex });
            },
            onPanStart: holdManual,
            onPanEnd: releaseManual,
            onContainerRender: onContainerRender({
                pageIndex,
                view: 'tree',
                session: state.reader.session,
                layoutKey: layoutKeyOf(scale, { width: size.width, height: contentHeight }),
                findTarget: container => (activeNodeId === null
                    ? null
                    : container.querySelector(`[datatest="tree-node-${activeNodeId}"]`)),
            }),
        },
    });
};

// 読み取り専用の List / Tree。split のときは盤面の左に並べ、switch のときは盤面の場所に出す
export const readerBrowsePanel = (
    state: State,
    actions: Actions,
    view: ReaderBrowseView,
    size: PanelSize,
    split: boolean,
) => {
    const scale = view === 'tree' ? state.reader.treeScale : state.reader.listScale;
    const content = view === 'tree'
        ? renderTree(state, actions, size, !split)
        : renderList(state, actions, size, !split);

    return div({
        key: 'reader-browse-panel',
        datatest: 'reader-browse-panel',
        style: style({
            width: px(size.width),
            minWidth: px(size.width),
            height: px(size.height),
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#f5f5f5',
            borderRight: split ? 'solid 1px #cfd8dc' : undefined,
            boxSizing: 'border-box',
            userSelect: 'none',
            overflow: 'hidden',
        }),
    }, [
        header(view, scale, actions),
        div({
            // 表示を切り替えたら入れ物ごと作り直し、記憶した位置の復元から始める
            key: `reader-browse-content-${view}`,
            style: style({ position: 'relative', flex: '1 1 auto', overflow: 'hidden', display: 'flex' }),
            onwheel: (e: WheelEvent) => {
                if (!e.ctrlKey) {
                    return;
                }
                e.preventDefault();
                const factor = e.deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR;
                actions.setReaderScale({ view, scale: scale * factor });
            },
            ondestroy: (element: HTMLElement) => {
                // 切り替え先の入れ物が先に付いていることがあるので、自分の中のものだけ外す
                if (attached !== null && element.contains(attached.element)) {
                    detach();
                    stopManualTracking();
                }
            },
        }, [content]),
    ]);
};
