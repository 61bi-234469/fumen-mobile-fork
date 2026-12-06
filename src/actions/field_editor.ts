import { isMinoPiece, Piece, Rotation, Screens, toPositionIndex, TouchTypes } from '../lib/enums';
import { action, actions, main } from '../actions';
import { NextState, sequence } from './commons';
import { putPieceActions } from './put_piece';
import { drawBlockActions } from './draw_block';
import { fillActions } from './fill';
import {
    OperationTask,
    toKeyPageTask,
    toPageTaskStack,
    toPrimitivePage,
    toSinglePageTask,
} from '../history_task';
import { movePieceActions } from './move_piece';
import { PageFieldOperation, Pages, parseToCommands, resolvePageCommentText } from '../lib/pages';
import { testLeftRotation, testRightRotation } from '../lib/srs';
import { classicTestLeftRotation, classicTestRightRotation } from '../lib/classic_rotation';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../lib/srs_plus';
import { fillRowActions } from './fill_row';
import {
    coldClearActions,
    createRandomSevenBagQueue,
    fillInfiniteQueueToMinimum,
    getCurrentColdClearQueueComment,
} from './cold_clear';
import { ViewError } from '../lib/errors';
import { Field } from '../lib/fumen/field';
import { Move, Page } from '../lib/fumen/types';
import { inferGuideRotationEvidence } from '../lib/input_guide_placement';
import { InputSavedState, State } from '../states';
import { createSpawnMove, getBlockPositions } from '../lib/piece';
import { shouldReturnCurrentPieceOnRightClick } from './field_editor_right_click';
import { intermediateCellIndices } from '../lib/grid_line';
import { legacyModeForPaintTool } from '../lib/editor_interaction';
import { activeSelectionRect, isIndexInRect } from '../lib/rect_selection';
import { buildQueueStateComment, parseQueueStateComment } from '../lib/cold_clear/queueParser';
import { activateDasCut, cutDasHolds } from '../lib/piece_das';
import { heldSpawnRotation, SpawnRotationDirection } from '../lib/spawn_rotation';
import {
    parseSevenBagGrayDisplay, parseSevenBagGrayProgress, withInputRotationEvidence,
} from '../lib/comment_metadata';
import {
    advanceStats, capB2bChain, computeInputStats, evaluatePlacement, fromCommentCombo, InputStats,
    resolveInputRulesPreset, toCommentCombo,
} from '../lib/input_stats';
import { advanceSevenBagGrayDisplay } from '../lib/seven_bag_gray';
import {
    InputReplayTransition,
    advanceInputReplayContext,
    applyInputGarbageRows,
    createDefaultInputReplayContext,
    inputGarbageView,
} from '../lib/input_replay';
import { clonePageInternal } from '../lib/page_internal';
import { showToast } from '../lib/toast';
import { i18n } from '../locales/keys';

export interface FieldEditorActions {
    fixInferencePiece(): action;

    clearInferencePiece(): action;

    resetInferencePiece(): action;

    removeUnsettledItemsInField(): action;

    ontouchStartField(data: { index: number }): action;

    ontouchMoveField(data: { index: number }): action;

    ontouchEnd(): action;

    ontouchStartSentLine(data: { index: number }): action;

    ontouchMoveSentLine(data: { index: number }): action;

    resetFieldTouchTrail(): action;

    onrightStartField(data: { index: number }): action;

    onrightMoveField(data: { index: number }): action;

    onrightEnd(): action;

    onrightStartSentLine(data: { index: number }): action;

    onrightMoveSentLine(data: { index: number }): action;

    selectPieceColor(data: { piece: Piece }): action;

    selectFillPieceColor(data: { piece: Piece }): action;

    selectInferencePieceColor(): action;

    // historyBoundaryをfalseにすると、INPUT + NEXTキューのキュー単位Undoの巻き戻し先にならない。
    // HOLD入れ替えのように、同じキュー単位の中でカレントを差し替えるだけの操作で使う。
    // spawnRotationApplies はゲームの流れで次のミノが出現するときだけ true にする（出現時の先行回転）。
    // PIECEトレイでミノを選ぶ・RESETのような明示的なスポーンでは回転させない。
    spawnPiece(data: {
        piece: Piece, srs: boolean, historyBoundary?: boolean, spawnRotationApplies?: boolean,
    }): action;

    clearPiece(): action;

    resetPiece(): action;

    clearFieldAndPiece(): action;

    resetFieldAndPiece(): action;

    saveInputState(): action;

    clearInputSavedState(): action;

    resetPieceOrField(): action;

    rotateToLeft(): action;

    rotateToRight(): action;

    rotateTo180(): action;

    moveToLeft(): action;

    moveToLeftEnd(): action;

    moveToRight(): action;

    moveToRightEnd(): action;

    softdrop(): action;
    softdropStep(): action;

    harddrop(): action;

    // Tapping a ready AI guide ghost in INPUT locks the current piece there (holding first when the AI did).
    tapInputAiGuide(): action;

    placeInputAiGuideMove(data: { move: Move }): action;

    spawnNextPieceFromColdClearQueue(data?: {
        placedPiece?: Piece;
        // 7bag gray burns the placed mino into the same page, so the queue was not advanced through a quiz ref.
        advanceQueue?: boolean;
        stats?: InputStats;
        mirrorCommentPageIndex?: number;
    }): action;
}

export const isSevenBagGrayInput = (state: State): boolean => (
    state.mode.screen === Screens.Editor
    && state.editorUi.primaryTool === 'piece'
    && state.editorUi.pieceLayout === 'play'
    && state.editorUi.infinitePieceQueue
    && state.mode.sevenBagGrayEnabled
    && (state.fumen.currentIndex === state.fumen.pages.length - 1
        || state.fumen.pages[state.fumen.currentIndex]?.internal?.sevenBagGrayWorkspace === true)
);

const isSevenBagGrayInputMode = (state: State): boolean => (
    state.mode.screen === Screens.Editor
    && state.editorUi.primaryTool === 'piece'
    && state.editorUi.pieceLayout === 'play'
    && state.editorUi.infinitePieceQueue
    && state.mode.sevenBagGrayEnabled
);

// Right-click is an eraser in every primary tool. Area erase (fill / fillRow) only
// follows the paint tool inside PAINT, where the user can see which tool is armed.
// SELECT and PIECE always erase a single cell so a right-click cannot wipe a region
// by surprise.
export const getRightClickOverride = (state: State): { touch: TouchTypes; piece: Piece } => ({
    touch: state.editorUi?.primaryTool === 'paint'
        ? legacyModeForPaintTool(state.editorUi.paintTool).touch
        : TouchTypes.Drawing,
    piece: Piece.Empty,
});

// A selection — a settled rect, a moved preview, or a part preview — is a single
// deletable object for the eraser, exactly like the SPAWN mino: touching it deletes
// the whole thing rather than the cell under the pointer.
export const isSelectionCell = (state: State, index: number): boolean => {
    if (state.rectSelect === undefined) {
        return false;
    }
    const rect = activeSelectionRect(state.rectSelect);
    return rect !== null && isIndexInRect(index, rect);
};

// COMP leftovers: while an inference set has not resolved into a mino, its cells render
// as white 'inference' blocks. They live in `events.inferences`, not in the field, so the
// eraser override cannot reach them.
export const isInferenceDebrisCell = (state: State, index: number): boolean => (
    state.field[index]?.piece === 'inference'
);

const eraseInferenceDebris = (index: number) => (state: State): NextState => {
    if (!isInferenceDebrisCell(state, index)) {
        return undefined;
    }
    return sequence(state, [
        () => ({
            events: {
                ...state.events,
                inferences: state.events.inferences.filter(e => e !== index),
            },
        }),
        actions.openPage({ index: state.fumen.currentIndex }),
    ]);
};

const setRightStroke = (rightStroke: 'erase' | 'suppressed' | undefined) => (state: State): NextState => {
    if (state.events.rightStroke === rightStroke) {
        return undefined;
    }
    return { events: { ...state.events, rightStroke } };
};

// Wrapper to run an action with overridden mode (for right-click erase). The
// stroke marker is re-applied to the result so delegated actions that rebuild
// `events` cannot drop it mid-stroke.
const runWithOverride = (
    state: State,
    actionFn: (s: State) => NextState,
): NextState => {
    const override = getRightClickOverride(state);
    const patched: State = {
        ...state,
        mode: { ...state.mode, touch: override.touch, piece: override.piece },
        events: { ...state.events, rightStroke: 'erase' },
    };
    const next = actionFn(patched);
    if (next === undefined || next.events === undefined) {
        return next;
    }
    return { ...next, events: { ...next.events, rightStroke: 'erase' } };
};

const FIELD_GRID_WIDTH = 10;
// A ready AI guide ghost is drawn only in INPUT; its cells are a tap target unless the
// current piece already covers that cell (dragging the piece keeps priority).
export const isInputAiGuideCell = (state: State, index: number): boolean => {
    const guide = state.coldClear?.inputGuide;
    if (state.editorUi?.primaryTool !== 'piece' || state.editorUi.pieceLayout !== 'play'
        || !guide?.enabled || guide.status !== 'ready' || guide.move === null) {
        return false;
    }
    const { type, rotation, coordinate } = guide.move;
    if (!getBlockPositions(type, rotation, coordinate.x, coordinate.y).map(toPositionIndex).includes(index)) {
        return false;
    }
    const piece = state.fumen.pages[state.fumen.currentIndex]?.piece;
    return piece === undefined || !isMinoPiece(piece.type)
        || !getBlockPositions(piece.type, piece.rotation, piece.coordinate.x, piece.coordinate.y)
            .map(toPositionIndex).includes(index);
};

const clearLastPieceManipulation = (state: State) => ({
    events: { ...state.events, lastPieceManipulation: undefined },
});

const resolveSafePageCommentText = (pages: Page[], pageIndex: number): string => {
    try {
        return resolvePageCommentText(pages, pageIndex);
    } catch {
        const raw = pages[pageIndex]?.comment.text;
        return raw !== undefined ? raw : '';
    }
};

const clearQueueCommentIfPresent = (pageIndex: number) => (state: State): NextState => {
    const commentText = resolveSafePageCommentText(state.fumen.pages, pageIndex);
    if (commentText === '' || parseQueueStateComment(commentText) === null) {
        return undefined;
    }
    return actions.setCommentText({ pageIndex, text: '' })(state);
};

const statsTreeOption = (state: Readonly<State>) => (
    state.tree && state.tree.enabled
        ? { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 2 as const }
        : undefined
);

const restoreSavedInputState = (saved: InputSavedState) => (state: State): NextState => {
    const pageIndex = state.fumen.currentIndex;
    const pages = state.fumen.pages;
    const page = pages[pageIndex];
    if (page === undefined) {
        return undefined;
    }

    const pagesObj = new Pages(pages);
    const tasks: OperationTask[] = [];
    if (page.field.obj === undefined) {
        pagesObj.toKeyPage(pageIndex);
        tasks.push(toKeyPageTask(pageIndex));
    }

    const primitivePage = toPrimitivePage(page);
    const prevField = pagesObj.getField(pageIndex, PageFieldOperation.None);
    page.commands = parseToCommands(prevField, saved.field);
    page.flags = {
        ...page.flags,
        lock: saved.flags.lock,
        mirror: saved.flags.mirror,
        rise: saved.flags.rise,
    };

    const infinite = state.editorUi.infinitePieceQueue;
    let targetComment: string;
    let nextLastMino = state.editorUi.lastMino;

    if (infinite) {
        const randomQueue = createRandomSevenBagQueue();
        const current = randomQueue.current as State['editorUi']['lastMino'];
        const parsedSavedComment = parseQueueStateComment(saved.commentText);
        const b2bLevel = parsedSavedComment !== null ? parsedSavedComment.b2bLevel : saved.stats.b2bChain;
        const combo = parsedSavedComment !== null ? parsedSavedComment.combo : toCommentCombo(saved.stats.renChain);
        targetComment = buildQueueStateComment(null, current, randomQueue.queue, b2bLevel, combo);
        page.piece = createSpawnMove(current, state.mode.rotationSystem !== 'classic');
        nextLastMino = current;

        const cloned = clonePageInternal(saved.internal);
        if (cloned !== undefined) {
            const {
                sevenBagGrayProgress: _p,
                sevenBagGrayDisplay: _d,
                sevenBagGrayWorkspace: _w,
                ...rest
            } = cloned;
            page.internal = Object.values(rest).some(v => v !== undefined) ? rest : undefined;
        } else {
            page.internal = undefined;
        }
    } else {
        targetComment = saved.commentText;
        page.piece = saved.piece
            ? { ...saved.piece, coordinate: { ...saved.piece.coordinate } }
            : undefined;
        if (page.piece !== undefined && isMinoPiece(page.piece.type)) {
            nextLastMino = page.piece.type as State['editorUi']['lastMino'];
        }
        page.internal = clonePageInternal(saved.internal);
    }

    if (saved.internal?.inputReplayContext === undefined) {
        const computed = computeInputStats(pages, pageIndex, {
            rotationSystem: state.mode.rotationSystem,
            tree: statsTreeOption(state),
        });
        if (computed.b2bChain !== saved.stats.b2bChain || computed.renChain !== saved.stats.renChain) {
            page.internal = {
                ...(page.internal ?? {}),
                inputReplayContext: createDefaultInputReplayContext(
                    saved.stats,
                    Math.floor(Math.random() * 0x7fffffff),
                ),
            };
        }
    }

    tasks.push(toSinglePageTask(pageIndex, primitivePage, page));
    const task = toPageTaskStack(tasks, pageIndex);

    return sequence(state, [
        () => ({
            fumen: {
                ...state.fumen,
                pages: [...pages],
            },
            editorUi: {
                ...state.editorUi,
                lastMino: nextLastMino,
                ...(page.piece !== undefined ? { pieceAction: 'drag' as const } : {}),
            },
            events: {
                ...state.events,
                lastInputPlacement: undefined,
                lastPieceManipulation: undefined,
            },
        }),
        actions.registerHistoryTask({ task, pieceSpawn: true }),
        actions.setCommentText({
            pageIndex,
            text: targetComment,
            mergeKey: task.key,
            pieceSpawn: true,
        }),
        actions.reopenCurrentPage(),
    ]);
};

const clearSevenBagGrayState = (state: State): NextState => {
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    const currentInternal = page?.internal;
    if (page === undefined || currentInternal === undefined
        || (currentInternal.sevenBagGrayProgress === undefined
            && currentInternal.sevenBagGrayDisplay === undefined)) {
        return undefined;
    }

    const previousPage = toPrimitivePage(page);
    const {
        sevenBagGrayProgress: _progress,
        sevenBagGrayDisplay: _display,
        sevenBagGrayWorkspace: _workspace,
        ...internal
    } = currentInternal;
    const nextPage: Page = {
        ...page,
        internal: Object.keys(internal).length === 0 ? undefined : internal,
    };
    const pages = state.fumen.pages.slice();
    pages[pageIndex] = nextPage;
    return sequence(state, [
        () => ({ fumen: { ...state.fumen, pages } }),
        actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, previousPage, nextPage) }),
    ]);
};

const replaceCurrentPageField = (
    field: Field, internal?: NonNullable<Page['internal']>,
) => (state: State): NextState => {
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (page === undefined) return undefined;
    const previousPage = toPrimitivePage(page);
    page.field = { obj: field.copy() };
    page.commands = undefined;
    page.piece = undefined;
    page.internal = internal === undefined ? undefined : { ...page.internal, ...internal };
    return sequence(state, [
        actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, previousPage, page) }),
        actions.reopenCurrentPage(),
    ]);
};

const disableCurrentReplayRise = () => (state: State): NextState => {
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (page === undefined || !page.flags.rise) return undefined;
    const previousPage = toPrimitivePage(page);
    page.flags.rise = false;
    return sequence(state, [
        actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, previousPage, page) }),
        actions.reopenCurrentPage(),
    ]);
};

const continueReplayInput = (
    transition: InputReplayTransition,
) => (state: State): NextState => {
    const pageIndex = state.fumen.currentIndex;
    const page = state.fumen.pages[pageIndex];
    if (page === undefined) return undefined;
    const previousPage = toPrimitivePage(page);
    const field = page.field.obj?.copy()
        ?? new Pages(state.fumen.pages).getField(pageIndex, PageFieldOperation.Command);
    const view = inputGarbageView(transition.context);
    page.field = {
        obj: applyInputGarbageRows(field, transition.tankRows, view.nextRise),
    };
    page.commands = undefined;
    page.piece = undefined;
    page.flags.rise = view.nextRise !== undefined;
    page.internal = {
        ...page.internal,
        inputReplayContext: transition.context,
    };
    return sequence(state, [
        actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, previousPage, page) }),
        actions.reopenCurrentPage(),
    ]);
};
const dispatchTouchMoveField = (index: number) => (state: State): NextState => {
    // The eraser drag deletes the SPAWN mino and the selection it passes over, whether it
    // comes from the paint tool or from a right-click in any primary tool.
    const erasing = state.editorUi?.primaryTool === 'paint' || state.events.rightStroke === 'erase';
    if (erasing && state.mode.deleteSpawnMinoOnPaintDrag && state.mode.piece === Piece.Empty) {
        const removals: (action | undefined)[] = [
            isSelectionCell(state, index) ? actions.deleteSelectionUnderEraser() : undefined,
            isSpawnMinoCell(state, index) ? actions.clearPiece() : undefined,
        ];
        if (removals.some(removal => removal !== undefined)) {
            return sequence(state, removals);
        }
    }
    if (state.events.pieceDragFromPaint) {
        return movePieceActions.ontouchMoveField({ index })(state);
    }
    switch (state.mode.touch) {
    case TouchTypes.Drawing:
        return drawBlockActions.ontouchMoveField({ index })(state);
    case TouchTypes.Piece:
        return putPieceActions.ontouchMoveField({ index })(state);
    case TouchTypes.MovePiece:
        return movePieceActions.ontouchMoveField({ index })(state);
    case TouchTypes.FillRow:
        return fillRowActions.ontouchMoveField({ index })(state);
    case TouchTypes.Fill:
        return fillActions.ontouchMoveField({ index })(state);
    case TouchTypes.Select:
        return actions.moveRectSelection({ index })(state);
    }
    return undefined;
};

// Callers decide whether the current stroke may act on the SPAWN mino; this only
// answers whether the cell belongs to it with no field block underneath.
const isSpawnMinoCell = (state: State, index: number): boolean => {
    const piece = state.fumen.pages[state.fumen.currentIndex]?.piece;
    if (piece === undefined || !isMinoPiece(piece.type)) {
        return false;
    }
    const rawField = new Pages(state.fumen.pages)
        .getField(state.fumen.currentIndex, PageFieldOperation.Command);
    if (rawField.getAtIndex(index, true) !== Piece.Empty) {
        return false;
    }
    return getBlockPositions(
        piece.type,
        piece.rotation,
        piece.coordinate.x,
        piece.coordinate.y,
    ).some(position => toPositionIndex(position) === index);
};

const restorePaintTouchState = (state: State): NextState => ({
    mode: {
        ...state.mode,
        touch: legacyModeForPaintTool(state.editorUi.paintTool).touch,
    },
    events: {
        ...state.events,
        pieceDragFromPaint: false,
    },
});

const dispatchTouchMoveSentLine = (index: number) => (state: State): NextState => {
    switch (state.mode.touch) {
    case TouchTypes.Drawing:
        return drawBlockActions.ontouchMoveSentLine({ index })(state);
    case TouchTypes.FillRow:
        return fillRowActions.ontouchMoveSentLine({ index })(state);
    case TouchTypes.Fill:
        return fillActions.ontouchMoveSentLine({ index })(state);
    }
    return undefined;
};

// Stroke interpolation targets the block pen (Drawing with a selected piece,
// including the right-click erase override) and row fill. Inference drawing
// (4-cell set semantics), piece move, and flood fill keep per-cell events only.
const shouldInterpolateStroke = (state: State): boolean => {
    if (state.events.piece === undefined) {
        return false;
    }
    switch (state.mode.touch) {
    case TouchTypes.Drawing:
        return state.mode.piece !== undefined;
    case TouchTypes.FillRow:
        return true;
    }
    return false;
};

const setTouchTrail = (
    field: number | undefined,
    sentLine: number | undefined,
) => (state: State): NextState => {
    if (state.events.lastTouchedIndex === field && state.events.lastTouchedSentIndex === sentLine) {
        return undefined;
    }
    return {
        events: {
            ...state.events,
            lastTouchedIndex: field,
            lastTouchedSentIndex: sentLine,
        },
    };
};

export const fieldEditorActions: Readonly<FieldEditorActions> = {
    fixInferencePiece: () => (state): NextState => {
        switch (state.mode.touch) {
        case TouchTypes.Drawing:
            return drawBlockActions.fixInferencePiece()(state);
        case TouchTypes.Piece:
            return putPieceActions.fixInferencePiece()(state);
        }
        return undefined;
    },
    clearInferencePiece: () => (state): NextState => {
        switch (state.mode.touch) {
        case TouchTypes.Drawing:
            return drawBlockActions.clearInferencePiece()(state);
        case TouchTypes.Piece:
            return putPieceActions.clearInferencePiece()(state);
        }
        return undefined;
    },
    resetInferencePiece: () => (state): NextState => {
        switch (state.mode.touch) {
        case TouchTypes.Drawing:
            return drawBlockActions.resetInferencePiece()(state);
        case TouchTypes.Piece:
            return putPieceActions.resetInferencePiece()(state);
        }
        return undefined;
    },
    removeUnsettledItemsInField: () => (state): NextState => {
        return sequence(state, [
            fieldEditorActions.fixInferencePiece(),
            fieldEditorActions.resetInferencePiece(),
            actions.settleRectSelectionPreview !== undefined ? actions.settleRectSelectionPreview() : undefined,
        ]);
    },
    ontouchStartField: ({ index }) => (state): NextState => {
        const dispatch = (newState: State): NextState => {
            // The SPAWN mino / paint toggle armed a target pick: this tap chooses the mino to
            // lift and never reaches the paint or select handlers below. Tapping anything that
            // cannot be lifted just cancels, so the pick can never trap the next stroke.
            if (newState.editorUi?.spawnMinoToggle?.pickArmed) {
                return sequence(newState, [
                    actions.cancelSpawnMinoPick(),
                    afterState => actions.convertBlocksToSpawnMino({ index })(afterState),
                ]);
            }
            if (isInputAiGuideCell(newState, index)) {
                return fieldEditorActions.tapInputAiGuide()(newState);
            }
            // The paint eraser deletes a selection it is tapped on, like the SPAWN mino below.
            // SELECT keeps its own left-click behaviour (grab and move the selection).
            if (newState.editorUi?.primaryTool === 'paint'
                && newState.mode.piece === Piece.Empty
                && isSelectionCell(newState, index)) {
                return actions.deleteSelectionUnderEraser()(newState);
            }
            // Left-click keeps the SPAWN mino tap/drag shortcut inside the paint tool only.
            // Right-click handles the SPAWN mino itself in onrightStartField.
            if (newState.editorUi?.primaryTool === 'paint' && isSpawnMinoCell(newState, index)) {
                if (newState.mode.piece === Piece.Empty) {
                    return actions.clearPiece()(newState);
                }
                return movePieceActions.ontouchStartField({ index })({
                    ...newState,
                    mode: {
                        ...newState.mode,
                        touch: TouchTypes.MovePiece,
                    },
                    events: {
                        ...newState.events,
                        pieceDragFromPaint: true,
                    },
                });
            }
            switch (newState.mode.touch) {
            case TouchTypes.Drawing:
                return drawBlockActions.ontouchStartField({ index })(newState);
            case TouchTypes.Piece:
                if (newState.editorUi.pieceAction === 'spawn') {
                    return sequence(newState, [
                        actions.spawnPiece({
                            piece: newState.editorUi.lastMino,
                            srs: newState.mode.rotationSystem !== 'classic',
                        }),
                        actions.changePieceAction({ pieceAction: 'drag' }),
                    ]);
                }
                return putPieceActions.ontouchStartField({ index })(newState);
            case TouchTypes.MovePiece:
                return movePieceActions.ontouchStartField({ index })(newState);
            case TouchTypes.FillRow:
                return fillRowActions.ontouchStartField({ index })(newState);
            case TouchTypes.Fill:
                return fillActions.ontouchStartField({ index })(newState);
            case TouchTypes.Select:
                return actions.startRectSelection({ index })(newState);
            }
            return undefined;
        };

        // A stale trail or right-stroke marker (e.g. a lost mouseup) must never bridge
        // into a new stroke. Both setters no-op when there is nothing to clear.
        return sequence(state, [
            setTouchTrail(undefined, undefined),
            setRightStroke(undefined),
            dispatch,
        ]);
    },
    ontouchMoveField: ({ index }) => (state): NextState => {
        if (!shouldInterpolateStroke(state) || state.events.lastTouchedIndex === index) {
            return dispatchTouchMoveField(index)(state);
        }

        // Fast pointers skip cells between events; replay the same edit on the
        // Bresenham line from the previous cell so strokes have no gaps.
        const last = state.events.lastTouchedIndex;
        const intermediates = last !== undefined
            ? intermediateCellIndices(last, index, FIELD_GRID_WIDTH)
            : [];
        return sequence(state, [
            ...intermediates.map(dispatchTouchMoveField),
            dispatchTouchMoveField(index),
            setTouchTrail(index, undefined),
        ]);
    },
    ontouchEnd: () => (state): NextState => {
        const dispatch = (newState: State): NextState => {
            if (newState.events.pieceDragFromPaint) {
                return sequence(newState, [
                    movePieceActions.ontouchEnd(),
                    restorePaintTouchState,
                ]);
            }
            switch (newState.mode.touch) {
            case TouchTypes.Drawing:
                return drawBlockActions.ontouchEnd()(newState);
            case TouchTypes.Piece:
                return putPieceActions.ontouchEnd()(newState);
            case TouchTypes.MovePiece:
                return movePieceActions.ontouchEnd()(newState);
            case TouchTypes.FillRow:
                return fillRowActions.ontouchEnd()(newState);
            case TouchTypes.Fill:
                return fillActions.ontouchEnd()(newState);
            case TouchTypes.Select:
                return actions.endRectSelection()(newState);
            }
            return undefined;
        };

        if (state.events.lastTouchedIndex === undefined && state.events.lastTouchedSentIndex === undefined) {
            return dispatch(state);
        }
        return sequence(state, [
            dispatch,
            setTouchTrail(undefined, undefined),
        ]);
    },
    ontouchStartSentLine: ({ index }) => (state): NextState => {
        const dispatch = (newState: State): NextState => {
            switch (newState.mode.touch) {
            case TouchTypes.Drawing:
                return drawBlockActions.ontouchStartSentLine({ index })(newState);
            case TouchTypes.FillRow:
                return fillRowActions.ontouchStartSentLine({ index })(newState);
            case TouchTypes.Fill:
                return fillActions.ontouchStartSentLine({ index })(newState);
            }
            return undefined;
        };

        return sequence(state, [
            setTouchTrail(undefined, undefined),
            setRightStroke(undefined),
            dispatch,
        ]);
    },
    ontouchMoveSentLine: ({ index }) => (state): NextState => {
        if (!shouldInterpolateStroke(state) || state.events.lastTouchedSentIndex === index) {
            return dispatchTouchMoveSentLine(index)(state);
        }

        const last = state.events.lastTouchedSentIndex;
        const intermediates = last !== undefined
            ? intermediateCellIndices(last, index, FIELD_GRID_WIDTH)
            : [];
        return sequence(state, [
            ...intermediates.map(dispatchTouchMoveSentLine),
            dispatchTouchMoveSentLine(index),
            setTouchTrail(undefined, index),
        ]);
    },
    resetFieldTouchTrail: () => (state): NextState => {
        return setTouchTrail(undefined, undefined)(state);
    },
    // Right-click follows one policy in every primary tool (PAINT / SELECT / PIECE):
    // inside a selection it cancels the preview or deletes the settled rect, otherwise it
    // returns the SPAWN mino to the queue or erases.
    onrightStartField: ({ index }) => (state): NextState => {
        if (isSelectionCell(state, index)) {
            return sequence(state, [
                setRightStroke('suppressed'),
                actions.deleteSelectionUnderEraser(),
            ]);
        }
        // Only when the clicked cell is part of the SPAWN mino AND has no underlying field
        // block. Normal blocks take priority: if a field block exists beneath the SPAWN
        // mino, erase it instead.
        const page = state.fumen.pages[state.fumen.currentIndex];
        if (page?.piece && isMinoPiece(page.piece.type)) {
            const rawField = new Pages(state.fumen.pages)
                .getField(state.fumen.currentIndex, PageFieldOperation.Command);
            const rawPiece = rawField.getAtIndex(index, true);
            if (shouldReturnCurrentPieceOnRightClick(rawPiece, page.piece, index)) {
                return sequence(state, [
                    setRightStroke('erase'),
                    coldClearActions.returnCurrentPieceToQueue(),
                ]);
            }
        }
        return sequence(state, [
            setRightStroke('erase'),
            eraseInferenceDebris(index),
            newState => runWithOverride(newState, (patchedState) => {
                return fieldEditorActions.ontouchStartField({ index })(patchedState);
            }),
        ]);
    },
    onrightMoveField: ({ index }) => (state): NextState => {
        if (state.events.rightStroke === 'suppressed') {
            return undefined;
        }
        return sequence(state, [
            setRightStroke('erase'),
            eraseInferenceDebris(index),
            newState => runWithOverride(newState, (patchedState) => {
                return fieldEditorActions.ontouchMoveField({ index })(patchedState);
            }),
        ]);
    },
    onrightEnd: () => (state): NextState => {
        if (state.events.rightStroke === 'suppressed') {
            return setRightStroke(undefined)(state);
        }
        return sequence(state, [
            newState => runWithOverride(newState, (patchedState) => {
                return fieldEditorActions.ontouchEnd()(patchedState);
            }),
            setRightStroke(undefined),
        ]);
    },
    onrightStartSentLine: ({ index }) => (state): NextState => {
        return sequence(state, [
            setRightStroke('erase'),
            newState => runWithOverride(newState, (patchedState) => {
                return fieldEditorActions.ontouchStartSentLine({ index })(patchedState);
            }),
        ]);
    },
    onrightMoveSentLine: ({ index }) => (state): NextState => {
        return sequence(state, [
            setRightStroke('erase'),
            newState => runWithOverride(newState, (patchedState) => {
                return fieldEditorActions.ontouchMoveSentLine({ index })(patchedState);
            }),
        ]);
    },
    selectPieceColor: ({ piece }) => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItems(),
            newState => ({
                mode: {
                    ...newState.mode,
                    piece,
                    touch: TouchTypes.Drawing,
                },
            }),
        ]);
    },
    selectFillPieceColor: ({ piece }) => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItems(),
            newState => ({
                mode: {
                    ...newState.mode,
                    piece,
                },
            }),
        ]);
    },
    selectInferencePieceColor: () => (state): NextState => {
        return sequence(state, [
            actions.removeUnsettledItems(),
            newState => ({
                mode: {
                    ...newState.mode,
                    piece: undefined,
                    touch: TouchTypes.Drawing,
                },
            }),
        ]);
    },
    spawnPiece: ({ piece, srs, historyBoundary = true, spawnRotationApplies = false }) => (state): NextState => {
        if (piece === Piece.Gray || piece === Piece.Empty) {
            throw new ViewError(`Unsupported piece: ${piece}`);
        }

        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const spawnMove = createSpawnMove(piece, srs);
        const next = spawnRotationApplies ? applySpawnRotation(state, pageIndex, spawnMove) : spawnMove;

        const currentMove = page.piece;
        if (currentMove !== undefined
            && currentMove.type === next.type
            && currentMove.rotation === next.rotation
            && currentMove.coordinate.x === next.coordinate.x
            && currentMove.coordinate.y === next.coordinate.y
        ) {
            return sequence(state, [
                fieldEditorActions.resetInferencePiece(),
            ]);
        }

        const prevPage = toPrimitivePage(page);
        page.piece = next;
        activateDasCut(state.mode.pieceShortcutDasCutFrames);

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            // INPUT + NEXTキューのキュー単位Undoは、この履歴エントリを巻き戻し先の境界として使う
            actions.registerHistoryTask({
                task: toSinglePageTask(pageIndex, prevPage, page),
                pieceSpawn: historyBoundary,
            }),
            actions.reopenCurrentPage(),
        ]);
    },
    clearPiece: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        if (page.piece === undefined) {
            return fieldEditorActions.resetInferencePiece()(state);
        }

        const prevPage = toPrimitivePage(page);
        page.piece = undefined;

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    resetPiece: () => (state): NextState => {
        const page = state.fumen.pages[state.fumen.currentIndex];
        const piece = page?.piece?.type;
        const spawnPiece = piece !== undefined && piece !== Piece.Empty && piece !== Piece.Gray
            ? piece
            : state.editorUi.lastMino;
        return sequence(state, [
            actions.spawnPiece({
                piece: spawnPiece,
                srs: state.mode.rotationSystem !== 'classic',
            }),
            nextState => ({
                editorUi: {
                    ...nextState.editorUi,
                    pieceAction: 'drag',
                    lastMino: spawnPiece,
                },
            }),
        ]);
    },
    clearFieldAndPiece: () => (state): NextState => {
        return sequence(state, [
            actions.clearField(),
            fieldEditorActions.clearPiece(),
        ]);
    },
    resetFieldAndPiece: () => (state): NextState => {
        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const saved = state.editorUi.inputSavedState;
        if (saved !== null && saved !== undefined) {
            return sequence(state, [
                actions.commitCommentText(),
                fieldEditorActions.resetInferencePiece(),
                restoreSavedInputState(saved),
            ]);
        }

        if (!state.editorUi.infinitePieceQueue) {
            return sequence(state, [
                actions.commitCommentText(),
                actions.clearFieldAndPiece(),
                clearQueueCommentIfPresent(pageIndex),
                clearSevenBagGrayState,
            ]);
        }

        const randomQueue = createRandomSevenBagQueue();
        const current = randomQueue.current as State['editorUi']['lastMino'];
        const queueComment = randomQueue.comment;

        return sequence(state, [
            actions.commitCommentText(),
            actions.clearFieldAndPiece(),
            actions.setCommentText({ pageIndex, text: queueComment }),
            clearSevenBagGrayState,
            actions.spawnPiece({
                piece: current,
                srs: state.mode.rotationSystem !== 'classic',
            }),
            actions.changePieceAction({ pieceAction: 'drag' }),
            nextState => ({
                editorUi: {
                    ...nextState.editorUi,
                    lastMino: current,
                },
            }),
        ]);
    },
    saveInputState: () => (state): NextState => {
        return sequence(state, [
            actions.commitCommentText(),
            (nextState): NextState => {
                const pageIndex = nextState.fumen.currentIndex;
                const pages = nextState.fumen.pages;
                const page = pages[pageIndex];
                if (page === undefined) {
                    return undefined;
                }

                const field = new Pages(pages).getField(pageIndex, PageFieldOperation.Command).copy();
                const commentText = resolveSafePageCommentText(pages, pageIndex);
                const stats = computeInputStats(pages, pageIndex, {
                    rotationSystem: nextState.mode.rotationSystem,
                    tree: statsTreeOption(nextState),
                });
                const saved: InputSavedState = {
                    field,
                    commentText,
                    stats: { ...stats },
                    piece: page.piece
                        ? { ...page.piece, coordinate: { ...page.piece.coordinate } }
                        : undefined,
                    flags: {
                        lock: page.flags.lock,
                        mirror: page.flags.mirror,
                        rise: page.flags.rise,
                    },
                    ...(page.internal !== undefined ? { internal: clonePageInternal(page.internal) } : {}),
                };

                showToast(i18n.EditorUi.InputStateSavedToast(), 2000);
                return {
                    editorUi: {
                        ...nextState.editorUi,
                        inputSavedState: saved,
                    },
                };
            },
        ]);
    },
    clearInputSavedState: () => (state): NextState => {
        if (!state.editorUi.inputSavedState) {
            return undefined;
        }
        showToast(i18n.EditorUi.InputStateClearedToast(), 1500);
        return {
            editorUi: {
                ...state.editorUi,
                inputSavedState: null,
            },
        };
    },
    resetPieceOrField: () => (state): NextState => (
        state.editorUi.pieceLayout === 'play'
            ? actions.resetFieldAndPiece()(state)
            : actions.clearPiece()(state)
    ),
    rotateToLeft: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const field = new Pages(pages).getField(pageIndex, PageFieldOperation.Command);
        const rotated = rotateWithKicks(state.mode.rotationSystem, field, piece, 'ccw');
        if (rotated === undefined) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = rotated.piece;
        cutDasHolds(state.mode.pieceShortcutDasCutFrames);

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            () => ({
                events: {
                    ...state.events,
                    lastPieceManipulation: { kickIndex: rotated.kickIndex, direction: 'ccw' },
                },
            }),
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    rotateToRight: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const field = new Pages(pages).getField(pageIndex, PageFieldOperation.Command);
        const rotated = rotateWithKicks(state.mode.rotationSystem, field, piece, 'cw');
        if (rotated === undefined) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = rotated.piece;
        cutDasHolds(state.mode.pieceShortcutDasCutFrames);

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            () => ({
                events: {
                    ...state.events,
                    lastPieceManipulation: { kickIndex: rotated.kickIndex, direction: 'cw' },
                },
            }),
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    rotateTo180: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const field = new Pages(pages).getField(pageIndex, PageFieldOperation.Command);
        const rotated = rotateWithKicks(state.mode.rotationSystem, field, piece, '180');
        if (rotated === undefined) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = rotated.piece;
        cutDasHolds(state.mode.pieceShortcutDasCutFrames);

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            () => ({
                events: {
                    ...state.events,
                    lastPieceManipulation: { kickIndex: rotated.kickIndex, direction: '180' },
                },
            }),
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    moveToLeft: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const pagesObj = new Pages(pages);
        const field = pagesObj.getField(pageIndex, PageFieldOperation.Command);

        const test = testCallback(field, piece.type, piece.rotation);

        const coordinate = piece.coordinate;
        if (!test(coordinate.x - 1, coordinate.y)) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = {
            ...piece,
            coordinate: {
                x: coordinate.x - 1,
                y: coordinate.y,
            },
        };

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    moveToLeftEnd: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const pagesObj = new Pages(pages);
        const field = pagesObj.getField(pageIndex, PageFieldOperation.Command);

        const test = testCallback(field, piece.type, piece.rotation);

        const coordinate = piece.coordinate;
        let x = coordinate.x;
        while (test(x - 1, coordinate.y)) {
            x -= 1;
        }

        if (x === coordinate.x) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = {
            ...piece,
            coordinate: {
                x,
                y: coordinate.y,
            },
        };

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    moveToRight: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const pagesObj = new Pages(pages);
        const field = pagesObj.getField(pageIndex, PageFieldOperation.Command);

        const test = testCallback(field, piece.type, piece.rotation);

        const coordinate = piece.coordinate;
        if (!test(coordinate.x + 1, coordinate.y)) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = {
            ...piece,
            coordinate: {
                x: coordinate.x + 1,
                y: coordinate.y,
            },
        };

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    moveToRightEnd: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const pagesObj = new Pages(pages);
        const field = pagesObj.getField(pageIndex, PageFieldOperation.Command);

        const test = testCallback(field, piece.type, piece.rotation);

        const coordinate = piece.coordinate;
        let x = coordinate.x;
        while (test(x + 1, coordinate.y)) {
            x += 1;
        }

        if (x === coordinate.x) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = {
            ...piece,
            coordinate: {
                x,
                y: coordinate.y,
            },
        };

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    softdropStep: () => (state): NextState => {
        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        const piece = page?.piece;
        if (!page || !piece) return undefined;
        const field = new Pages(state.fumen.pages).getField(pageIndex, PageFieldOperation.Command);
        const test = testCallback(field, piece.type, piece.rotation);
        if (!test(piece.coordinate.x, piece.coordinate.y - 1)) return undefined;
        const prevPage = toPrimitivePage(page);
        page.piece = { ...piece, coordinate: { ...piece.coordinate, y: piece.coordinate.y - 1 } };
        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    softdrop: () => (state): NextState => {
        const pages = state.fumen.pages;
        const pageIndex = state.fumen.currentIndex;
        const page = pages[pageIndex];
        if (page === undefined) {
            return undefined;
        }

        const piece = page.piece;
        if (piece === undefined) {
            return undefined;
        }

        const pagesObj = new Pages(pages);
        const field = pagesObj.getField(pageIndex, PageFieldOperation.Command);

        const test = testCallback(field, piece.type, piece.rotation);
        let currentY = piece.coordinate.y;
        for (let y = piece.coordinate.y - 1; 0 <= y; y -= 1) {
            if (!test(piece.coordinate.x, y)) {
                break;
            }
            currentY = y;
        }

        if (currentY === piece.coordinate.y) {
            return undefined;
        }

        const prevPage = toPrimitivePage(page);
        page.piece = {
            ...piece,
            coordinate: {
                ...piece.coordinate,
                y: currentY,
            },
        };

        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            clearLastPieceManipulation,
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
        ]);
    },
    tapInputAiGuide: () => (state): NextState => {
        const guide = state.coldClear.inputGuide;
        if (guide.status !== 'ready' || guide.move === null) {
            return undefined;
        }
        const move = guide.move;
        // HOLD入れ替えは配線済みアクションで盤面を確定させ、その後の状態で設置する
        if (guide.usedHold) {
            main.swapCurrentPieceWithHoldQueue();
        }
        main.placeInputAiGuideMove({ move });
        return undefined;
    },
    placeInputAiGuideMove: ({ move }) => (state): NextState => {
        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        if (page?.piece === undefined || page.piece.type !== move.type || !page.flags.lock) {
            return undefined;
        }
        const field = new Pages(state.fumen.pages).getField(pageIndex, PageFieldOperation.Command);
        const { type, rotation, coordinate } = move;
        if (!field.canPut(type, rotation, coordinate.x, coordinate.y)
            || !field.isOnGround(type, rotation, coordinate.x, coordinate.y)) {
            return undefined;
        }
        const preset = resolveInputRulesPreset(state.mode.rotationSystem);
        const evidence = inferGuideRotationEvidence(field, move, state.mode.rotationSystem, preset);
        const prevPage = toPrimitivePage(page);
        page.piece = { type, rotation, coordinate: { ...coordinate } };
        return sequence(state, [
            fieldEditorActions.resetInferencePiece(),
            actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, prevPage, page) }),
            actions.reopenCurrentPage(),
            nextState => ({ events: { ...nextState.events, lastPieceManipulation: evidence } }),
            fieldEditorActions.harddrop(),
        ]);
    },
    harddrop: () => (state): NextState => {
        // A hard drop is the locking operation, not a player move that invalidates
        // the preceding rotation. softdrop() moves the mino to the floor and clears
        // its transient evidence, so retain it for scoring and page metadata here.
        const rotationEvidence = state.events.lastPieceManipulation;
        return sequence(state, [
            fieldEditorActions.softdrop(),
            (nextState) => {
                const currentPage = nextState.fumen.pages[nextState.fumen.currentIndex];
                const isReplayInput = currentPage?.internal?.inputReplayContext !== undefined;
                if (!isReplayInput && isSevenBagGrayInputMode(nextState) && !isSevenBagGrayInput(nextState)) {
                    return sequence(nextState, [
                        actions.forkSevenBagGrayInputPage(),
                        afterFork => ({
                            events: {
                                ...afterFork.events,
                                lastPieceManipulation: rotationEvidence,
                            },
                        }),
                        afterFork => fieldEditorActions.harddrop()(afterFork),
                    ]);
                }
                const pageIndex = nextState.fumen.currentIndex;
                const page = nextState.fumen.pages[pageIndex];
                if (page?.piece === undefined || !page.flags.lock) {
                    return undefined;
                }

                const field = new Pages(nextState.fumen.pages)
                    .getField(pageIndex, PageFieldOperation.Command);
                const piece = page.piece;
                if (!field.isOnGround(piece.type, piece.rotation, piece.coordinate.x, piece.coordinate.y)) {
                    return undefined;
                }

                const nextPageIndex = pageIndex + 1;
                const isInput = nextState.editorUi.primaryTool === 'piece'
                    && nextState.editorUi.pieceLayout === 'play';
                const currentComment = getCurrentColdClearQueueComment(nextState)
                    ?? resolvePageCommentText(nextState.fumen.pages, pageIndex);
                const commentWithEvidence = isInput
                    ? withInputRotationEvidence(currentComment, rotationEvidence)
                    : currentComment;
                const inputReplayContext = page.internal?.inputReplayContext;
                if (isInput && inputReplayContext !== undefined) {
                    const transition = advanceInputReplayContext(
                        inputReplayContext, field, piece, rotationEvidence,
                        resolveInputRulesPreset(nextState.mode.rotationSystem),
                    );
                    return sequence(nextState, [
                        ...(commentWithEvidence === currentComment ? [] : [
                            actions.setCommentText({ pageIndex, text: commentWithEvidence }),
                        ]),
                        disableCurrentReplayRise(),
                        actions.insertPage({ index: nextPageIndex, skipGrayAfterLineClear: true }),
                        afterState => actions.openPage({ index: afterState.fumen.currentIndex + 1 })(afterState),
                        continueReplayInput(transition),
                        actions.spawnNextPieceFromColdClearQueue({
                            stats: transition.context.stats,
                            placedPiece: piece.type,
                        }),
                        nextStateAfterSpawn => ({
                            events: {
                                ...nextStateAfterSpawn.events,
                                lastInputPlacement: transition.placement,
                            },
                        }),
                        clearLastPieceManipulation,
                    ]);
                }
                if (isSevenBagGrayInput(nextState)) {
                    const parsed = parseQueueStateComment(currentComment);
                    const progress = page.internal?.sevenBagGrayProgress
                        ?? parseSevenBagGrayProgress(currentComment)
                        ?? { bag: 0, pieces: 0, lines: 0, perfectClears: 0 };
                    const preset = resolveInputRulesPreset(nextState.mode.rotationSystem);
                    const baseStats = {
                        b2bChain: capB2bChain(parsed?.b2bLevel ?? 0, preset),
                        renChain: fromCommentCombo(parsed?.combo ?? 0),
                        pieces: progress.pieces,
                        lines: progress.lines,
                        perfectClears: progress.perfectClears,
                    };
                    const result = evaluatePlacement(
                        field, piece, preset, rotationEvidence,
                    );
                    const stats = advanceStats(baseStats, result, preset);
                    const nextProgress = {
                        pieces: stats.pieces,
                        lines: stats.lines,
                        perfectClears: stats.perfectClears,
                        bag: (progress.bag + 1) % 7,
                    };
                    const previousPage = toPrimitivePage(page);
                    const settledField = new Pages(nextState.fumen.pages).getField(pageIndex, PageFieldOperation.All);
                    const display = advanceSevenBagGrayDisplay(
                        page.internal?.sevenBagGrayDisplay
                            ?? parseSevenBagGrayDisplay(currentComment),
                        field,
                        piece,
                    );
                    const completedBag = progress.bag === 6;
                    const nextBagField = settledField.copy();
                    if (completedBag) nextBagField.convertToGray();
                    // During a bag the page keeps the post-clear field used for gameplay.
                    // At the boundary it becomes a display-only snapshot with all seven placements.
                    page.field = { obj: completedBag ? display.field : settledField };
                    page.commands = undefined;
                    page.piece = undefined;
                    page.internal = completedBag ? {
                        ...page.internal,
                        sevenBagGrayProgress: nextProgress,
                    } : {
                        ...page.internal,
                        sevenBagGrayProgress: nextProgress,
                        sevenBagGrayDisplay: display.display,
                    };
                    return sequence(nextState, [
                        actions.registerHistoryTask({ task: toSinglePageTask(pageIndex, previousPage, page) }),
                        actions.reopenCurrentPage(),
                        ...(completedBag ? [
                            actions.insertPage({ index: nextPageIndex, skipGrayAfterLineClear: true }),
                            (afterState: State) => actions.openPage({
                                index: afterState.fumen.currentIndex + 1,
                            })(afterState),
                            replaceCurrentPageField(nextBagField, {
                                sevenBagGrayProgress: nextProgress,
                                sevenBagGrayWorkspace: page.internal?.sevenBagGrayWorkspace,
                            }),
                        ] : []),
                        actions.spawnNextPieceFromColdClearQueue({
                            stats,
                            mirrorCommentPageIndex: completedBag ? pageIndex : undefined,
                            placedPiece: piece.type,
                            advanceQueue: true,
                        }),
                        nextStateAfterSpawn => ({
                            events: { ...nextStateAfterSpawn.events, lastInputPlacement: result },
                        }),
                        clearLastPieceManipulation,
                    ]);
                }
                return sequence(nextState, [
                    ...(commentWithEvidence === currentComment ? [] : [
                        actions.setCommentText({ pageIndex, text: commentWithEvidence }),
                    ]),
                    actions.insertPage({
                        index: nextPageIndex,
                        skipGrayAfterLineClear: nextState.tree.grayAfterLineClear,
                    }),
                    // ページローテーションが先頭を削るとインデックスがずれるため、
                    // 挿入後の currentIndex から次ページを導出する。
                    afterState => actions.openPage({ index: afterState.fumen.currentIndex + 1 })(afterState),
                    actions.spawnNextPieceFromColdClearQueue(),
                    clearLastPieceManipulation,
                ]);
            },
        ]);
    },

    spawnNextPieceFromColdClearQueue: (data = {}) => (state): NextState => {
        const currentComment = getCurrentColdClearQueueComment(state);
        const parsed = currentComment === null ? null : parseQueueStateComment(currentComment);
        if (!parsed) {
            return actions.changePieceAction({ pieceAction: 'spawn' })(state);
        }

        const pageIndex = state.fumen.currentIndex;
        const page = state.fumen.pages[pageIndex];
        const isInput = state.editorUi.primaryTool === 'piece'
            && state.editorUi.pieceLayout === 'play';
        const tree = state.tree.enabled
            ? { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 2 as const }
            : undefined;
        const inputStats = data.stats ?? (isInput
            ? computeInputStats(state.fumen.pages, pageIndex, {
                tree,
                rotationSystem: state.mode.rotationSystem,
            })
            : undefined);
        // INPUT writes the chain itself (b2b=N) so Sold Slear's b2bLevel and a later reload agree with it.
        const nextB2b = inputStats === undefined ? parsed.b2b : inputStats.b2bChain;
        const nextCombo = inputStats === undefined ? parsed.combo : toCommentCombo(inputStats.renChain);
        // Quizページのrefコメントは取得時点で設置操作が反映済み。
        // メタデータ付き等の非Quizコメントは、直前ページで設置したミノがカレントに残ったままのため
        // ここでQuiz相当の進行 (Direct/Swap/Stock) を行う
        const isAdvancedQuizComment = page !== undefined && page.flags.quiz && page.comment.text === undefined;

        let hold = parsed.hold;
        let current = parsed.current;
        let queue = parsed.queue;
        // 7bagグレーは同じページへ設置ミノを焼き込むため、再表示後はQuiz参照ページに見える。
        // その場合だけ呼び出し元が advanceQueue で明示し、判定より優先して必ずキューを進める。
        // INPUT文脈のロック（placedPiece のみ）は新しいページを挿入するので、Quiz参照なら進行済み。
        if ((data.advanceQueue === true || !isAdvancedQuizComment) && current !== null) {
            const prevPage = state.fumen.pages[pageIndex - 1];
            const placedPiece = data.placedPiece ?? (
                prevPage?.flags.lock && prevPage.piece && isMinoPiece(prevPage.piece.type)
                    ? prevPage.piece.type
                    : undefined
            );
            if (placedPiece !== undefined) {
                if (placedPiece === current) {
                    current = null;
                } else if (placedPiece === hold) {
                    hold = current;
                    current = null;
                } else if (hold === null && placedPiece === queue[0]) {
                    hold = current;
                    current = null;
                    queue = queue.slice(1);
                }
            }
        }

        // カレントが空のときはNEXT先頭を取り出してカレントにする
        if (current === null) {
            if (queue.length === 0) {
                // スポーンできなくても、進行後の状態はコメントに反映しておく
                const advancedComment = buildQueueStateComment(
                    hold, null, [], nextB2b, nextCombo, parsed.suffix,
                );
                if (advancedComment !== currentComment) {
                    return sequence(state, [
                        actions.setCommentText({ pageIndex, text: advancedComment }),
                        actions.changePieceAction({ pieceAction: 'spawn' }),
                    ]);
                }
                return actions.changePieceAction({ pieceAction: 'spawn' })(state);
            }
            current = queue[0];
            queue = queue.slice(1);
        }

        const spawnPiece = current;
        // 既知ミノ数はカレントを含めて数える
        const nextQueue = state.editorUi.infinitePieceQueue
            ? fillInfiniteQueueToMinimum(queue, queue.length + 1)
            : queue;
        const nextComment = buildQueueStateComment(
            hold,
            spawnPiece,
            nextQueue,
            nextB2b,
            nextCombo,
            parsed.suffix,
        );
        return sequence(state, [
            data.mirrorCommentPageIndex !== undefined && data.mirrorCommentPageIndex !== pageIndex
                ? actions.setCommentText({ pageIndex: data.mirrorCommentPageIndex, text: nextComment })
                : undefined,
            actions.setCommentText({ pageIndex, text: nextComment }),
            actions.spawnPiece({
                piece: spawnPiece,
                srs: state.mode.rotationSystem !== 'classic',
                spawnRotationApplies: true,
            }),
            actions.changePieceAction({ pieceAction: 'drag' }),
        ]);
    },
};

// Rotates a piece with the active rotation system's kick table. Returns undefined when the
// direction is unsupported (180 outside SRS+) or every kick position is blocked.
const rotateWithKicks = (
    rotationSystem: State['mode']['rotationSystem'],
    field: Field,
    piece: Move,
    direction: SpawnRotationDirection,
): { piece: Move, kickIndex: number } | undefined => {
    const { type, rotation, coordinate } = piece;
    let testObj: { rotation: Rotation, test: number[][] };
    if (direction === '180') {
        if (rotationSystem !== 'srsPlus') {
            return undefined;
        }
        testObj = test180Rotation(type, rotation);
    } else if (direction === 'ccw') {
        testObj = rotationSystem === 'classic'
            ? classicTestLeftRotation(type, rotation, field, coordinate.x, coordinate.y)
            : rotationSystem === 'srsPlus'
                ? testLeftRotationSrsPlus(type, rotation)
                : testLeftRotation(type, rotation);
    } else {
        testObj = rotationSystem === 'classic'
            ? classicTestRightRotation(type, rotation, field, coordinate.x, coordinate.y)
            : rotationSystem === 'srsPlus'
                ? testRightRotationSrsPlus(type, rotation)
                : testRightRotation(type, rotation);
    }

    const test = testCallback(field, type, testObj.rotation);
    const testPositions = testObj.test.map(value => [value[0] + coordinate.x, value[1] + coordinate.y]);
    const kickIndex = testPositions.findIndex(position => test(position[0], position[1]));
    if (kickIndex === -1) {
        return undefined;
    }
    const element = testPositions[kickIndex];
    return {
        kickIndex,
        piece: { ...piece, rotation: testObj.rotation, coordinate: { x: element[0], y: element[1] } },
    };
};

// A piece that spawns while a rotate input is held starts rotated (spawn rotation). It is applied to
// the spawn move itself, so it adds no history entry, does not cut DAS (no key was newly pressed) and
// leaves no rotation evidence (the player did not rotate it, so it cannot make a T-spin).
const applySpawnRotation = (state: State, pageIndex: number, spawn: Move): Move => {
    if (state.mode.pieceSpawnRotation !== 'hold') {
        return spawn;
    }
    const direction = heldSpawnRotation();
    if (direction === null) {
        return spawn;
    }
    const field = new Pages(state.fumen.pages).getField(pageIndex, PageFieldOperation.Command);
    return rotateWithKicks(state.mode.rotationSystem, field, spawn, direction)?.piece ?? spawn;
};

const testCallback = (field: Field, piece: Piece, rotation: Rotation) => {
    return (x: number, y: number) => {
        const positions = getBlockPositions(piece, rotation, x, y);
        const isGroundOver = positions.some(pos => pos[0] < 0 || 10 <= pos[0] || pos[1] < 0 || 24 <= pos[1]);
        if (isGroundOver) {
            return false;
        }

        const isConflicted = positions.map(toPositionIndex).some(i => field.getAtIndex(i, true) !== Piece.Empty);
        return !isConflicted;
    };
};
