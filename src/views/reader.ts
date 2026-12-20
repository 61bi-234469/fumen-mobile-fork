import { getNavigatorHeight } from './commons';
import { View } from 'hyperapp';
import { EditShortcuts, resources, State } from '../states';
import { Actions } from '../actions';
import { div } from '@hyperapp/html';
import { style } from '../lib/types';
import { KonvaCanvas } from '../components/konva_canvas';
import { comment } from '../components/comment';
import { GradientPattern, isMinoPiece, Piece, Screens } from '../lib/enums';
import { EventCanvas } from '../components/event/event_canvas';
import { Box } from '../components/box';
import { ColorPalette, decideMarkPieceColor, decidePieceColor, Palette } from '../lib/colors';
import { Field } from '../components/field';
import { ReaderTools } from '../components/tools/reader_tools';
import { HighlightType } from '../state_types';
import { navigatorElement } from './navigator';
import { PageThumbnailStrip } from '../components/page_thumbnail_strip';
import { getLayout, ReaderLayout } from './reader_layout';
import { ReaderViewTabs, estimateReaderViewTabsWidth } from '../components/reader_view_tabs';
import { ViewTabsDensity } from '../components/view_tabs';
import { readerBrowsePanel } from './reader_browse';
import { displayShortcut } from '../lib/shortcuts';
import {
    canShowReaderTabs,
    countTreeLeaves,
    getReaderSidePanelWidth,
    hasBrowsableTree,
    resolveReaderBrowseLayout,
    resolveReaderView,
} from '../lib/reader_browse';
import {
    estimateFloatingEditButtonWidth,
    FLOATING_EDIT_BUTTON_HEIGHT,
    FloatingEditButton,
} from '../components/tools/floating_edit_button';

const Events = (state: State, actions: Actions, layout: any) => {
    return EventCanvas({
        actions,
        canvas: layout.canvas.size,
        rect: resources.konva.event,
    });
};

const ScreenField = (state: State, actions: Actions, layout: any, visible: boolean) => {
    const getGradientPattern = (piece: Piece | 'inference') => {
        if (piece === 'inference') {
            return GradientPattern.None;
        }
        const gradient = state.mode.gradient[piece];

        if (gradient) {
            return gradient;
        }
        return GradientPattern.None;
    };

    const getChildren = () => {
        return [   // canvas:Field とのマッピング用仮想DOM
            KonvaCanvas({  // canvas空間のみ
                actions,
                canvas: layout.canvas.size,
                hyperStage: resources.konva.stage,
            }),

            Field({
                getGradientPattern,
                fieldMarginWidth: layout.field.bottomBorderWidth,
                topLeft: layout.field.topLeft,
                blockSize: layout.field.blockSize,
                field: state.field,
                sentLine: state.sentLine,
                sentLineVisible: true,
                guideLineColor: state.fumen.guideLineColor,
            }),

            // Hold
            state.hold !== undefined ? Box({
                size: layout.hold.size,
                key: 'box-hold',
                rects: resources.konva.hold,
                topLeft: layout.hold.topLeft,
                piece: isMinoPiece(state.hold) ? {
                    type: state.hold,
                    color: decidePieceColor(state.hold, HighlightType.Highlight2, state.fumen.guideLineColor),
                    size: layout.hold.boxSize / 4 - 1,
                } : undefined,
                mark: isMinoPiece(state.hold) ? {
                    type: getGradientPattern(state.hold),
                    color: decideMarkPieceColor(state.hold, state.fumen.guideLineColor),
                } : undefined,
            }) : undefined as any,

            // Nexts
            ...(state.nexts !== undefined ? state.nexts : []).map((value, index) => {
                return Box({
                    size: layout.hold.size,
                    key: `box-next-${index}`,
                    rects: resources.konva.nexts[index],
                    topLeft: layout.nexts.topLeft(index),
                    piece: isMinoPiece(value) ? {
                        type: value,
                        color: decidePieceColor(value, HighlightType.Highlight2, state.fumen.guideLineColor),
                        size: layout.nexts.boxSize / 4 - 1,
                    } : undefined,
                    mark: isMinoPiece(value) ? {
                        type: getGradientPattern(value),
                        color: decideMarkPieceColor(value, state.fumen.guideLineColor),
                    } : undefined,
                });
            }),
        ];
    };

    // 狭い画面で List / Tree を出している間は隠すだけにする。Konva のステージは作り直さない
    return div({
        key: 'field-top',
        id: 'field-top',
        style: visible ? undefined : style({ display: 'none' }),
    }, getChildren());
};

const shortcutLabel = (state: State, key: keyof EditShortcuts): string | undefined => {
    if (!state.mode.shortcutLabelVisible) {
        return undefined;
    }
    const code = state.mode.editShortcuts[key];
    return code ? displayShortcut(code) : undefined;
};

// 左端の表示切替タブ。2 ページ以上のときだけ、どの幅でもツールバーに置く
const readerTabs = (state: State, actions: Actions) => {
    if (!canShowReaderTabs(state)) {
        return undefined;
    }
    const props = {
        value: resolveReaderView(state),
        treeVisible: hasBrowsableTree(state.tree),
        pageCount: state.fumen.pages.length,
        leafCount: countTreeLeaves(state.tree.nodes),
    };
    return {
        width: (density: ViewTabsDensity) => estimateReaderViewTabsWidth(props, density),
        vnode: (density: ViewTabsDensity) => ReaderViewTabs({
            ...props,
            density,
            listShortcutLabel: shortcutLabel(state, 'ListView'),
            treeShortcutLabel: shortcutLabel(state, 'TreeView'),
            onSelect: view => actions.setReaderView({ view }),
        }),
    };
};

const FLOATING_OFFSET = 8;

// 表示エリア（盤面 / 一覧）の左下に浮かせる編集ボタン。盤面にかかる幅ではアイコンだけにする
const floatingEditButton = (state: State, actions: Actions, layout: ReaderLayout, fieldOnly: boolean) => {
    const modalOpen = Object.values(state.modal).some(flag => flag);
    if (modalOpen || state.pageStrip.open) {
        return undefined;
    }
    const bottom = layout.tools.size.height + layout.comment.size.height + FLOATING_OFFSET;
    const fitsBesideField = (labeled: boolean) => {
        const right = FLOATING_OFFSET + estimateFloatingEditButtonWidth(labeled);
        const top = layout.canvas.size.height - FLOATING_OFFSET - FLOATING_EDIT_BUTTON_HEIGHT;
        const field = layout.field;
        return right <= field.topLeft.x || field.topLeft.y + field.size.height <= top;
    };
    // 一覧の上ではラベル付き。盤面だけのときは左の余白に入るときだけラベルを付ける
    const labeled = !fieldOnly || fitsBesideField(true);
    return FloatingEditButton({
        labeled,
        bottom,
        left: FLOATING_OFFSET,
        shortcutLabel: shortcutLabel(state, 'EditHome'),
        onClick: () => actions.editCurrentReaderView(),
    });
};

const Tools = (state: State, actions: Actions, height: number, palette: ColorPalette) => {
    const tabs = readerTabs(state, actions);
    return ReaderTools({
        height,
        palette,
        width: state.display.width,
        editShortcuts: state.mode.editShortcuts,
        shortcutLabelVisible: state.mode.shortcutLabelVisible,
        pageStripEnabled: 1 < state.fumen.maxPage && resolveReaderView(state) === 'field',
        tabs: tabs?.vnode,
        tabsWidth: tabs?.width,
        leafCount: state.tree.enabled ? countTreeLeaves(state.tree.nodes) : 0,
        actions: {
            openMenuModal: actions.openMenuModal,
            openUserSettingsModal: () => actions.openUserSettingsModal({ initialTab: 'general' }),
            startAnimation: actions.startAnimation,
            pauseAnimation: actions.pauseAnimation,
            backPage: actions.backPage,
            nextPage: actions.nextPage,
            firstPage: actions.firstPage,
            lastPage: actions.lastPage,
            togglePageStrip: actions.togglePageStrip,
        },
        currentPage: state.fumen.currentIndex + 1,
        maxPage: state.fumen.maxPage,
        pageStripOpen: state.pageStrip.open,
        animationState: state.play.status,
        loop: state.mode.loop,
    });
};

// ページ表示タップで開くサムネイルスライダー。ツールバーの真上に重ねる（下部タブ帯があるときはその上）
const pageThumbnailStrip = (state: State, actions: Actions, bottom: number) => {
    const modalOpen = Object.values(state.modal).some(flag => flag);
    if (!state.pageStrip.open || state.fumen.maxPage < 2 || modalOpen || resolveReaderView(state) !== 'field') {
        return [];
    }
    return PageThumbnailStrip({
        bottom,
        pages: state.fumen.pages,
        currentIndex: state.fumen.currentIndex,
        guideLineColor: state.fumen.guideLineColor,
        width: state.display.width,
        tree: state.tree.enabled ? { nodes: state.tree.nodes, rootId: state.tree.rootId } : undefined,
        actions: {
            openPageWhenChange: actions.openPageWhenChange,
            closePageStrip: actions.closePageStrip,
        },
    });
};

export const getComment = (state: State, actions: Actions, layout: ReaderLayout) => {
    const currentIndex = state.fumen.currentIndex;
    return comment({
        currentIndex,
        actions,
        key: `text-comment-reader-${state.comment.changeKey}`,
        dataTest: 'text-comment',
        id: 'text-comment',
        textColor: state.comment.isChanged ? '#fff' : '#e0e0e0',
        backgroundColorClass: state.comment.text !== '' && state.comment.isChanged ? 'green darken-1' : 'comment-band',
        height: layout.comment.size.height,
        text: state.comment.text,
        readonly: true,
    });
};

export const view: View<State, Actions> = (state, actions) => {
    const navigatorHeight = getNavigatorHeight(state.platform);
    const readerView = resolveReaderView(state);
    const split = resolveReaderBrowseLayout(state) === 'split';
    const panelWidth = getReaderSidePanelWidth(state);

    // 初期化
    const layout = getLayout({
        ...state.display,
        topLeftY: navigatorHeight,
        canvasWidth: state.display.width - panelWidth,
    });
    const palette = Palette(Screens.Reader);
    const browsing = readerView !== 'field';
    const fieldVisible = !browsing || split;
    const batchDraw = () => {
        if (fieldVisible) {
            resources.konva.stage.batchDraw();
        }
    };
    const stripBottom = layout.tools.size.height;

    return div({
        oncreate: batchDraw,
        onupdate: batchDraw,
        key: 'view',
    }, [ // Hyperappでは最上位のノードが最後に実行される
        resources.konva.stage.isReady && fieldVisible ? Events(state, actions, layout) : undefined as any,

        navigatorElement({
            palette,
            height: navigatorHeight,
            enabled: state.editorPanel.enabled,
            screen: Screens.Reader,
            actions: {
                toggleEditorSidePanel: actions.toggleEditorSidePanel,
            },
        }),

        div({
            key: 'reader-body',
            style: style({
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'stretch',
            }),
        }, [
            browsing ? readerBrowsePanel(state, actions, readerView, {
                width: split ? panelWidth : state.display.width,
                height: layout.canvas.size.height,
            }, split) : undefined as any,

            ScreenField(state, actions, layout, fieldVisible),
        ]),

        div({
            key: 'menu-top',
        }, [
            getComment(state, actions, layout),

            Tools(state, actions, layout.tools.size.height, palette),

            ...pageThumbnailStrip(state, actions, stripBottom),

            floatingEditButton(state, actions, layout, !browsing) ?? undefined as any,
        ]),
    ]);
};
