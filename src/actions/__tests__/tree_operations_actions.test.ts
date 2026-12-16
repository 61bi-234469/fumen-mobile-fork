import { Field } from '../../lib/fumen/field';
import { decode, encode } from '../../lib/fumen/fumen';
import { Page } from '../../lib/fumen/types';
import { Piece, Screens } from '../../lib/enums';
import { createSpawnMove } from '../../lib/piece';
import { PageFieldOperation, Pages, resolvePageCommentText } from '../../lib/pages';
import {
    AddMode,
    SerializedTree,
    TreeOperationScope,
    TreeViewMode,
    initialTreeDragState,
} from '../../lib/fumen/tree_types';
import { addBranchNode, createTreeFromPages, findNode, findNodeByPageIndex } from '../../lib/fumen/tree_utils';
import { toPrimitivePage } from '../../history_task';
import { createInputReplayContext, inputGarbageView } from '../../lib/input_replay';
import { isSevenBagGrayInput } from '../field_editor';

jest.mock('../../actions', () => ({
    actions: {
        commitRectSelection: jest.fn(() => () => undefined),
        removeUnsettledItems: jest.fn(() => () => undefined),
        commitCommentText: jest.fn(() => () => undefined),
        fixInferencePiece: jest.fn(() => () => undefined),
        clearInferencePiece: jest.fn(() => () => undefined),
        clearRectSelection: jest.fn(() => () => undefined),
        cancelSpawnMinoPick: jest.fn(() => () => undefined),
        reopenCurrentPage: jest.fn(() => () => undefined),
        openPage: jest.fn(({ index }: { index: number }) => (state: any) => ({
            fumen: { ...state.fumen, currentIndex: index },
        })),
        registerHistoryTask: jest.fn(() => () => undefined),
    },
    main: {},
}));

jest.mock('../../memento', () => ({
    localStorageWrapper: {
        saveViewSettings: jest.fn(),
    },
}));

jest.mock('../../states', () => ({
    resources: {
        konva: {
            stage: {
                isReady: false,
            },
        },
        modals: {},
    },
}));

jest.mock('../../env', () => ({
    PageEnv: {
        Version: 'test',
        Debug: false,
    },
}));

jest.mock('../../lib/cold_clear/ColdClearWrapper', () => ({
    ColdClearWrapper: jest.fn().mockImplementation(() => ({})),
}));

jest.mock('../memento', () => ({
    mementoActions: {
        registerHistoryTask: jest.fn(() => () => undefined),
    },
    saveToMemento: jest.fn(() => undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { removePagesByIndices, treeOperationActions } = require('../tree_operations');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const mockedActions = require('../../actions').actions;

const defaultFlags = {
    lock: false,
    mirror: false,
    colorize: true,
    rise: false,
    quiz: false,
};

const createChainPages = (): Page[] => [
    {
        index: 0,
        field: { obj: new Field({}) },
        comment: { text: 'a' },
        flags: { ...defaultFlags },
    },
    {
        index: 1,
        field: { ref: 0 },
        comment: { ref: 0 },
        flags: { ...defaultFlags },
    },
];

const createBaseState = () => {
    const pages = createChainPages();
    const tree = createTreeFromPages(pages);
    const p1Node = findNodeByPageIndex(tree, 1);

    return {
        fumen: {
            pages,
            currentIndex: 1,
            maxPage: pages.length,
            guideLineColor: true,
        },
        tree: {
            enabled: true,
            nodes: tree.nodes,
            rootId: tree.rootId,
            activeNodeId: p1Node!.id,
            addMode: AddMode.Branch,
            viewMode: TreeViewMode.Tree,
            dragState: initialTreeDragState,
            operationScope: 'node',
            grayAfterLineClear: false,
            scale: 1.0,
            autoFocusPending: false,
        },
    } as any;
};

const createQuizState = () => {
    const pages: Page[] = [
        {
            index: 0,
            field: { obj: new Field({}) },
            comment: { text: '#Q=[](I)OT' },
            flags: { ...defaultFlags, quiz: true },
        },
        {
            index: 1,
            field: { ref: 0 },
            comment: { ref: 0 },
            flags: { ...defaultFlags, quiz: true },
        },
    ];
    const tree = createTreeFromPages(pages);
    const p1Node = findNodeByPageIndex(tree, 1);

    return {
        fumen: {
            pages,
            currentIndex: 1,
            maxPage: pages.length,
            guideLineColor: true,
        },
        tree: {
            enabled: true,
            nodes: tree.nodes,
            rootId: tree.rootId,
            activeNodeId: p1Node!.id,
            addMode: AddMode.Branch,
            viewMode: TreeViewMode.Tree,
            dragState: initialTreeDragState,
            operationScope: 'node',
            grayAfterLineClear: false,
            scale: 1.0,
            autoFocusPending: false,
        },
    } as any;
};

const createPlacedQuizState = () => {
    const state = createQuizState();
    state.fumen.pages[1] = {
        ...state.fumen.pages[1],
        flags: { ...state.fumen.pages[1].flags, lock: true },
        piece: createSpawnMove(Piece.I, false),
    };
    return state;
};

const createWorkingInternal = (): NonNullable<Page['internal']> => {
    const context = createInputReplayContext({
        resolvedOptions: {}, locks: [], terminal: { frame: 0 },
    } as any, 0, 0);
    context.garbage.snapshot.seed = 1234;
    context.garbage.options.seed = 1234;
    context.garbage.snapshot.queue = [
        { amount: 3, frame: 0, size: 1, cid: 1, gameid: 1, confirmed: true },
    ];
    return {
        inputReplayContext: context,
        sevenBagGrayProgress: { bag: 2, pieces: 9, lines: 1, perfectClears: 0 },
        sevenBagGrayDisplay: { pieces: [Piece.T], rowMap: [0] },
        sevenBagGrayWorkspace: true,
    };
};

const changeWorkingInternal = (internal: NonNullable<Page['internal']>) => {
    internal.inputReplayContext!.stats.pieces += 1;
    internal.inputReplayContext!.garbage.snapshot.queue[0].amount = 0;
    internal.inputReplayContext!.garbage.options.cap.value = 0;
    internal.inputReplayContext!.garbage.rules.garbageCap = 0;
    internal.sevenBagGrayProgress!.bag = 0;
    internal.sevenBagGrayDisplay!.pieces[0] = Piece.I;
    internal.sevenBagGrayDisplay!.rowMap[0] = 1;
};

describe('tree node navigation', () => {
    test('activates a node and synchronizes the current editor page', () => {
        const state = createBaseState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const firstNode = findNodeByPageIndex(tree, 0)!;

        const next = treeOperationActions.activateTreeNode({ nodeId: firstNode.id })(state) as any;

        expect(next.tree.activeNodeId).toBe(firstNode.id);
        expect(next.fumen.currentIndex).toBe(0);
    });

    test('selects the linked page when navigating from its page number', () => {
        const state = createBaseState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const firstNode = findNodeByPageIndex(tree, 0)!;

        const next = treeOperationActions.selectTreeNode({ nodeId: firstNode.id })(state) as any;

        expect(next.tree.activeNodeId).toBe(firstNode.id);
        expect(next.fumen.currentIndex).toBe(0);
    });
});

describe('addBranchFromCurrentNode', () => {
    test('adds a new page referencing the active node comment', () => {
        const state = createBaseState();
        const next = treeOperationActions.addBranchFromCurrentNode()(state) as any;

        expect(next.fumen.pages).toHaveLength(3);
        expect(next.fumen.currentIndex).toBe(2);
        expect(next.fumen.pages[2].comment).toEqual({ ref: 0 });
        expect(next.fumen.pages[2].flags.quiz).toBe(false);
        expect(next.tree.nodes).toHaveLength(state.tree.nodes.length + 1);

        const newNode = findNodeByPageIndex({ nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 }, 2);
        expect(newNode).toBeDefined();
        expect(next.tree.activeNodeId).toBe(newNode!.id);
    });

    test('uses the quiz state after the current page operation', () => {
        const state = createPlacedQuizState();
        const next = treeOperationActions.addBranchFromCurrentNode()(state) as any;

        expect(next.fumen.pages[2].comment).toEqual({ text: '#Q=[](O)T' });
        expect(next.fumen.pages[2].flags.quiz).toBe(true);
        const expectedField = new Pages(state.fumen.pages).getField(1, PageFieldOperation.All);
        expect(next.fumen.pages[2].field.obj.equals(expectedField)).toBe(true);
    });
});

describe('forkSevenBagGrayInputPage', () => {
    test('creates an independent pre-placement page without a tree', () => {
        const state = createBaseState();
        state.tree.enabled = false;
        state.fumen.currentIndex = 0;
        state.fumen.pages[0] = {
            ...state.fumen.pages[0],
            field: { obj: new Field({}) },
            piece: createSpawnMove(Piece.T, false),
            comment: { text: '#Q=[](T)I' },
            internal: {
                sevenBagGrayProgress: { bag: 2, pieces: 2, lines: 0, perfectClears: 0 },
            },
        };

        const next = treeOperationActions.forkSevenBagGrayInputPage()(state) as any;
        const workspace = next.fumen.pages[2];

        expect(next.fumen.currentIndex).toBe(2);
        expect(workspace.field.obj).toBeDefined();
        expect(workspace.field.ref).toBeUndefined();
        expect(workspace.piece).toEqual(state.fumen.pages[0].piece);
        expect(workspace.comment).toEqual({ text: '#Q=[](T)I' });
        expect(workspace.internal).toMatchObject({
            sevenBagGrayProgress: { bag: 2, pieces: 2, lines: 0, perfectClears: 0 },
            sevenBagGrayWorkspace: true,
        });
    });

    test('branches the workspace before an existing later tree branch', () => {
        const state = createBaseState();
        const extraPage: Page = {
            index: 2,
            field: { ref: 0 },
            comment: { ref: 0 },
            flags: { ...defaultFlags },
        };
        state.fumen.pages.push(extraPage);
        state.fumen.maxPage = 3;
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p0 = findNodeByPageIndex(tree, 0)!;
        const p1 = findNodeByPageIndex(tree, 1)!;
        state.tree.nodes = state.tree.nodes.map((node: any) => {
            if (node.id === p0.id) return { ...node, childrenIds: [p1.id, 'later'] };
            if (node.id === p1.id) return { ...node, childrenIds: [] };
            return node;
        }).concat({ id: 'later', pageIndex: 2, parentId: p0.id, childrenIds: [] });
        state.fumen.pages[1] = {
            ...state.fumen.pages[1],
            piece: createSpawnMove(Piece.T, false),
        };

        const next = treeOperationActions.forkSevenBagGrayInputPage()(state) as any;
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        const workspaceNode = findNode(nextTree, next.tree.activeNodeId)!;

        expect(next.fumen.currentIndex).toBe(workspaceNode.pageIndex);
        expect(workspaceNode.pageIndex).toBe(2);
        expect(next.fumen.pages[2].internal!.sevenBagGrayWorkspace).toBe(true);
        expect(next.fumen.pages[3].comment).toEqual({ ref: 0 });
        expect(findNode(nextTree, p1.id)!.childrenIds).toEqual([workspaceNode.id]);
    });
});

describe('insertNodeAfterCurrent', () => {
    test('inserts the new node between the target node and its first child', () => {
        const state = createBaseState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p0Node = findNodeByPageIndex(tree, 0);
        const p1Node = findNodeByPageIndex(tree, 1);

        const next = treeOperationActions.insertNodeAfterCurrent({ parentNodeId: p0Node!.id })(state) as any;

        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        const newNode = findNodeByPageIndex(nextTree, 1);
        expect(newNode).toBeDefined();

        const updatedP0 = findNode(nextTree, p0Node!.id);
        expect(updatedP0!.childrenIds).toEqual([newNode!.id]);
        expect(newNode!.childrenIds).toEqual([p1Node!.id]);

        const shiftedP1 = findNode(nextTree, p1Node!.id);
        expect(shiftedP1!.pageIndex).toBe(2);
    });

    test('uses the quiz state after the current page operation', () => {
        const state = createPlacedQuizState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p1Node = findNodeByPageIndex(tree, 1)!;

        const next = treeOperationActions.insertNodeAfterCurrent({ parentNodeId: p1Node.id })(state) as any;

        expect(next.fumen.pages[2].comment).toEqual({ text: '#Q=[](O)T' });
        expect(next.fumen.pages[2].flags.quiz).toBe(true);
    });
});

describe('copyTreeNode', () => {
    test.each([true, false, undefined])('preserves workspace=%s on a non-last sibling copy', (workspace) => {
        const state = createBaseState();
        const source = state.fumen.pages[1];
        source.internal = createWorkingInternal();
        source.internal.sevenBagGrayWorkspace = workspace;
        state.fumen.pages.push({
            index: 2, field: { obj: new Field({}) }, comment: { text: 'other root' }, flags: { ...defaultFlags },
        });
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        state.tree.nodes = addBranchNode(tree, tree.rootId, 2).tree.nodes;
        state.fumen.maxPage = 3;
        state.mode = { screen: Screens.Editor, sevenBagGrayEnabled: true };
        state.editorUi = { primaryTool: 'piece', pieceLayout: 'play', infinitePieceQueue: true };

        const next = treeOperationActions.copyTreeNode({ nodeId: state.tree.activeNodeId })(state) as any;
        const copiedState = { ...state, ...next };
        expect(next.fumen.currentIndex).toBeLessThan(next.fumen.pages.length - 1);
        expect(next.fumen.pages[next.fumen.currentIndex].internal.sevenBagGrayWorkspace).toBe(workspace);
        expect(isSevenBagGrayInput(copiedState)).toBe(workspace === true);
    });

    test('preserves independent replay and seven-bag state through copying and undo/redo', () => {
        const state = createBaseState();
        const source = state.fumen.pages[1];
        source.flags = { ...source.flags, lock: true, rise: true, quiz: true };
        source.comment = { text: '#Q=[](T)IOT' };
        source.piece = createSpawnMove(Piece.T, false);
        source.internal = createWorkingInternal();
        source.commands = { pre: { block: { type: 'block', x: 0, y: 0, piece: Piece.Gray } } };
        const original = toPrimitivePage(source);
        const nodeId = state.tree.activeNodeId;
        const register = require('../memento').mementoActions.registerHistoryTask as jest.Mock;
        register.mockClear();

        const next = treeOperationActions.copyTreeNode({ nodeId })(state) as any;
        const copy: Page = next.fumen.pages[next.fumen.currentIndex];

        expect(copy.flags.rise).toBe(true);
        expect(copy.piece).toEqual(source.piece);
        expect(copy.commands).toBeUndefined();
        expect(copy.field.obj!.get(0, 0)).toBe(Piece.Gray);
        expect(copy.internal).toEqual(source.internal);
        expect(copy.internal).not.toBe(source.internal);
        expect(inputGarbageView(copy.internal!.inputReplayContext!).nextTankRows)
            .toEqual(inputGarbageView(source.internal!.inputReplayContext!).nextTankRows);
        changeWorkingInternal(copy.internal!);
        expect(toPrimitivePage(source)).toEqual(original);

        const task = register.mock.calls[0][0].task;
        const undone = task.revert(next.fumen.pages);
        expect(undone.pages).toHaveLength(2);
        expect(undone.pages[1].internal).toEqual(original.internal);
        const redone = task.replay(undone.pages);
        expect(redone.pages).toHaveLength(3);
        expect(redone.pages[redone.index].internal).toEqual(original.internal);
        changeWorkingInternal(redone.pages[redone.index].internal);
        const replayedAgain = task.replay(undone.pages);
        expect(replayedAgain.pages[replayedAgain.index].internal).toEqual(original.internal);
        expect(toPrimitivePage(source)).toEqual(original);
    });

    test('adds the copy as the next sibling directly after the source node', () => {
        const state = createBaseState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p1Node = findNodeByPageIndex(tree, 1);

        const next = treeOperationActions.copyTreeNode({ nodeId: p1Node!.id })(state) as any;

        expect(next.fumen.pages).toHaveLength(3);

        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        const p0Node = findNodeByPageIndex(nextTree, 0);
        const copiedNode = next.tree.nodes.find((n: any) => n.parentId === p1Node!.parentId
            && n.pageIndex !== undefined && n.pageIndex >= 0 && findNode(nextTree, n.id)?.id !== p1Node!.id);

        expect(p0Node!.childrenIds).toHaveLength(2);
        expect(p0Node!.childrenIds[0]).toBe(p1Node!.id);
        expect(copiedNode).toBeDefined();
        expect(p0Node!.childrenIds[1]).toBe(copiedNode!.id);
    });

    test('materializes the effective quiz comment for a copied node', () => {
        const state = createQuizState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const sourceNode = findNodeByPageIndex(tree, 1)!;

        const next = treeOperationActions.copyTreeNode({ nodeId: sourceNode.id })(state) as any;

        expect(next.fumen.pages[2].comment).toEqual({ text: '#Q=[](I)OT' });
        expect(next.fumen.pages[2].flags.quiz).toBe(true);
    });
});

describe('addColdClearBranches', () => {
    test('imports a sequence with Tree off and restores the original mode in one undo', () => {
        const state = createBaseState();
        state.tree = { ...state.tree, enabled: false, nodes: [], rootId: null, activeNodeId: null };
        const { registerHistoryTask } = require('../memento').mementoActions;
        registerHistoryTask.mockClear();
        const page = {
            index: 0, field: { obj: new Field({}) }, flags: { ...defaultFlags }, comment: { text: 'move' },
        };
        const next = treeOperationActions.addColdClearBranches({
            parentNodeId: null, pages: [page, page], focusFirstAdded: true, addAsChildChain: true,
        })(state);
        expect(next.tree.enabled).toBe(true);
        expect(next.fumen.currentIndex).toBe(2);
        expect(findNode(next.tree, next.tree.activeNodeId)?.pageIndex).toBe(2);
        expect(findNodeByPageIndex(next.tree, 3)?.parentId).toBe(next.tree.activeNodeId);
        expect(registerHistoryTask).toHaveBeenCalledTimes(1);
        const task = registerHistoryTask.mock.calls[0][0].task;
        const undo = task.revert(next.fumen.pages);
        expect(undo.treeDisabled).toBe(true);
        expect(undo.index).toBe(1);
        expect(undo.pages.map(toPrimitivePage)).toEqual(state.fumen.pages.map(toPrimitivePage));
        const redo = task.replay(undo.pages);
        expect(redo.treeDisabled).toBe(false);
        expect(redo.index).toBe(2);
        expect(redo.pages).toHaveLength(4);
    });

    test('detaches working data from supplied pages and other copies of the same page', () => {
        const state = createBaseState();
        const supplied: Page = {
            index: 0,
            field: { obj: new Field({}) },
            comment: { text: '#Q=[](T)IO' },
            flags: { ...defaultFlags, lock: true, rise: true, quiz: true },
            internal: createWorkingInternal(),
        };
        const original = toPrimitivePage(supplied);
        const next = treeOperationActions.addColdClearBranches({
            parentNodeId: state.tree.activeNodeId,
            pages: [supplied, supplied],
        })(state) as any;

        expect(next.fumen.pages[2].internal).toEqual(supplied.internal);
        expect(next.fumen.pages[3].internal).toEqual(supplied.internal);
        changeWorkingInternal(next.fumen.pages[2].internal);
        expect(toPrimitivePage(supplied)).toEqual(original);
        expect(next.fumen.pages[3].internal).toEqual(original.internal);
    });
});

describe('removeCurrentTreeNode', () => {
    test('removes a middle node along with its descendants and re-activates the parent', () => {
        const pages: Page[] = [
            ...createChainPages(),
            {
                index: 2,
                field: { ref: 0 },
                comment: { ref: 0 },
                flags: { ...defaultFlags },
            },
        ];
        const tree = createTreeFromPages(pages);
        const p1Node = findNodeByPageIndex(tree, 1);
        const p0Node = findNodeByPageIndex(tree, 0);

        const state = {
            fumen: {
                pages,
                currentIndex: 1,
                maxPage: pages.length,
                guideLineColor: true,
            },
            tree: {
                enabled: true,
                nodes: tree.nodes,
                rootId: tree.rootId,
                activeNodeId: p1Node!.id,
                addMode: AddMode.Branch,
                viewMode: TreeViewMode.Tree,
                dragState: initialTreeDragState,
                operationScope: 'node',
                grayAfterLineClear: false,
                scale: 1.0,
                autoFocusPending: false,
            },
        } as any;

        const next = treeOperationActions.removeCurrentTreeNode()(state) as any;

        expect(next.fumen.pages).toHaveLength(1);
        expect(next.tree.activeNodeId).toBe(p0Node!.id);
    });
});

const createThreeChainState = (operationScope: TreeOperationScope) => {
    const pages: Page[] = [
        ...createChainPages(),
        {
            index: 2,
            field: { ref: 0 },
            comment: { ref: 0 },
            flags: { ...defaultFlags },
        },
    ];
    const tree = createTreeFromPages(pages);
    const p1Node = findNodeByPageIndex(tree, 1);

    return {
        fumen: {
            pages,
            currentIndex: 1,
            maxPage: pages.length,
            guideLineColor: true,
        },
        tree: {
            operationScope,
            enabled: true,
            nodes: tree.nodes,
            rootId: tree.rootId,
            activeNodeId: p1Node!.id,
            addMode: AddMode.Branch,
            viewMode: TreeViewMode.Tree,
            dragState: initialTreeDragState,
            grayAfterLineClear: false,
            scale: 1.0,
            autoFocusPending: false,
        },
    } as any;
};

type FieldPhases = {
    none: Field;
    command: Field;
    all: Field;
};

const getFieldPhases = (pages: Page[], pageIndex: number): FieldPhases => {
    const pagesObj = new Pages(pages);
    return {
        none: pagesObj.getField(pageIndex, PageFieldOperation.None),
        command: pagesObj.getField(pageIndex, PageFieldOperation.Command),
        all: pagesObj.getField(pageIndex, PageFieldOperation.All),
    };
};

const expectFieldPhases = (actual: FieldPhases, expected: FieldPhases) => {
    expect(actual.none.equals(expected.none)).toBe(true);
    expect(actual.command.equals(expected.command)).toBe(true);
    expect(actual.all.equals(expected.all)).toBe(true);
};

const expectResolvableBackwardRefs = (pages: Page[]) => {
    pages.forEach((page, index) => {
        if (page.field.ref !== undefined) {
            expect(page.field.ref).toBeLessThan(index);
            expect(pages[page.field.ref].field.obj).toBeDefined();
        }
        if (page.comment.ref !== undefined) {
            expect(page.comment.ref).toBeLessThan(index);
            expect(pages[page.comment.ref].comment.text).toBeDefined();
        }
    });
};

const createFieldPreservationPages = (): Page[] => [
    {
        index: 0,
        field: { obj: new Field({}) },
        comment: { text: 'root' },
        flags: { ...defaultFlags },
    },
    {
        index: 1,
        field: { ref: 0 },
        comment: { text: 'removed comment' },
        flags: { ...defaultFlags, lock: true },
        piece: createSpawnMove(Piece.I, false),
    },
    {
        index: 2,
        field: { ref: 0 },
        comment: { ref: 1 },
        flags: { ...defaultFlags, lock: true },
        piece: createSpawnMove(Piece.O, false),
    },
    {
        index: 3,
        field: { ref: 0 },
        comment: { ref: 1 },
        flags: { ...defaultFlags },
    },
];

const createTreeState = (
    pages: Page[],
    tree: SerializedTree,
    activeNodeId: string,
    operationScope: TreeOperationScope = 'node',
) => ({
    fumen: {
        pages,
        currentIndex: findNode(tree, activeNodeId)?.pageIndex ?? 0,
        maxPage: pages.length,
        guideLineColor: true,
    },
    tree: {
        operationScope,
        activeNodeId,
        enabled: true,
        nodes: tree.nodes,
        rootId: tree.rootId,
        addMode: AddMode.Branch,
        viewMode: TreeViewMode.Tree,
        dragState: initialTreeDragState,
        grayAfterLineClear: false,
        scale: 1.0,
        autoFocusPending: false,
    },
}) as any;

beforeEach(() => {
    mockedActions.commitRectSelection.mockClear();
    mockedActions.removeUnsettledItems.mockClear();
    mockedActions.commitCommentText.mockClear();
    mockedActions.reopenCurrentPage.mockClear();
});

describe('tree editor boundary', () => {
    const expectSettled = () => {
        expect(mockedActions.commitRectSelection).toHaveBeenCalledTimes(1);
        expect(mockedActions.removeUnsettledItems).toHaveBeenCalledTimes(1);
        expect(mockedActions.commitCommentText).toHaveBeenCalledTimes(1);
        expect(mockedActions.commitRectSelection.mock.invocationCallOrder[0])
            .toBeLessThan(mockedActions.removeUnsettledItems.mock.invocationCallOrder[0]);
        expect(mockedActions.removeUnsettledItems.mock.invocationCallOrder[0])
            .toBeLessThan(mockedActions.commitCommentText.mock.invocationCallOrder[0]);
    };

    test('settles before tree navigation and reopens the selected page', () => {
        const state = createBaseState();
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const firstNode = findNodeByPageIndex(tree, 0)!;

        mockedActions.openPage.mockClear();
        treeOperationActions.selectTreeNode({ nodeId: firstNode.id })(state);

        expectSettled();
        expect(mockedActions.openPage).toHaveBeenCalledTimes(1);
        expect(mockedActions.openPage).toHaveBeenCalledWith({ index: 0 });
    });

    test('settles before add, copy, delete, and drag operations', () => {
        const addState = createBaseState();
        treeOperationActions.addBranchFromCurrentNode()(addState);
        expectSettled();

        mockedActions.commitRectSelection.mockClear();
        mockedActions.removeUnsettledItems.mockClear();
        mockedActions.commitCommentText.mockClear();
        const copyState = createBaseState();
        const copyTree = { nodes: copyState.tree.nodes, rootId: copyState.tree.rootId, version: 1 as const };
        treeOperationActions.copyTreeNode({ nodeId: findNodeByPageIndex(copyTree, 1)!.id })(copyState);
        expectSettled();

        mockedActions.commitRectSelection.mockClear();
        mockedActions.removeUnsettledItems.mockClear();
        mockedActions.commitCommentText.mockClear();
        const deleteState = createBaseState();
        const deleteTree = { nodes: deleteState.tree.nodes, rootId: deleteState.tree.rootId, version: 1 as const };
        treeOperationActions.removeTreeNode({ nodeId: findNodeByPageIndex(deleteTree, 1)!.id })(deleteState);
        expectSettled();

        mockedActions.commitRectSelection.mockClear();
        mockedActions.removeUnsettledItems.mockClear();
        mockedActions.commitCommentText.mockClear();
        const dragState = createThreeChainState('node');
        const dragTree = { nodes: dragState.tree.nodes, rootId: dragState.tree.rootId, version: 1 as const };
        const sourceNode = findNodeByPageIndex(dragTree, 2)!;
        const targetNode = findNodeByPageIndex(dragTree, 0)!;
        dragState.tree.dragState = {
            ...initialTreeDragState,
            sourceNodeId: sourceNode.id,
            targetButtonParentId: targetNode.id,
            targetButtonType: 'branch',
        };
        treeOperationActions.executeTreeDrop()(dragState);
        expectSettled();
    });

    test('settles before Cold Clear adds branches', () => {
        const state = createBaseState();
        treeOperationActions.addColdClearBranches({
            parentNodeId: state.tree.activeNodeId,
            pages: [{
                index: 0,
                field: { obj: new Field({}) },
                comment: { text: '' },
                flags: { ...defaultFlags },
            }],
        })(state);
        expectSettled();
    });
});

describe('removeTreeNode', () => {
    test('preserves promoted fields, comments, refs, encoding, and source state', async () => {
        const pages = createFieldPreservationPages();
        const tree = createTreeFromPages(pages);
        const removedNode = findNodeByPageIndex(tree, 1)!;
        const survivingNodes = [0, 2, 3].map(index => findNodeByPageIndex(tree, index)!);
        const expectedFields = new Map(survivingNodes.map(node => [
            node.id,
            getFieldPhases(pages, node.pageIndex),
        ]));
        const sourceBefore = pages.map(toPrimitivePage);
        const originalKeyPageCount = pages.filter(page => page.field.obj !== undefined).length;
        const state = createTreeState(pages, tree, removedNode.id);

        const next = treeOperationActions.removeTreeNode({ nodeId: removedNode.id })(state) as any;
        const nextPages: Page[] = next.fumen.pages;
        const nextTree: SerializedTree = {
            nodes: next.tree.nodes,
            rootId: next.tree.rootId,
            version: 1,
        };

        survivingNodes.forEach((node) => {
            const nextNode = findNode(nextTree, node.id)!;
            expectFieldPhases(getFieldPhases(nextPages, nextNode.pageIndex), expectedFields.get(node.id)!);
        });
        const promotedNode = findNode(nextTree, survivingNodes[1].id)!;
        expect(resolvePageCommentText(nextPages, promotedNode.pageIndex)).toBe('removed comment');
        expect(resolvePageCommentText(nextPages, promotedNode.pageIndex + 1)).toBe('removed comment');
        expectResolvableBackwardRefs(nextPages);
        expect(nextPages.filter(page => page.field.obj !== undefined).length)
            .toBeLessThanOrEqual(originalKeyPageCount + 1);
        expect(pages.map(toPrimitivePage)).toEqual(sourceBefore);

        const encoded = await encode(nextPages);
        const decoded = await decode(`v115@${encoded}`);
        expect(decoded).toHaveLength(nextPages.length);
        decoded.forEach((_page, index) => {
            expect(new Pages(decoded).getField(index, PageFieldOperation.None)
                .equals(new Pages(nextPages).getField(index, PageFieldOperation.None))).toBe(true);
        });
    });

    test('preserves both promoted child branches with one boundary key page', () => {
        const pages = [
            ...createFieldPreservationPages(),
            {
                index: 4,
                field: { ref: 0 },
                comment: { ref: 1 },
                flags: { ...defaultFlags, lock: true },
                piece: createSpawnMove(Piece.T, false),
            },
        ];
        const chain = createTreeFromPages(pages);
        const p0 = findNodeByPageIndex(chain, 0)!;
        const removed = findNodeByPageIndex(chain, 1)!;
        const childA = findNodeByPageIndex(chain, 2)!;
        const grandchildA = findNodeByPageIndex(chain, 3)!;
        const childB = findNodeByPageIndex(chain, 4)!;
        const tree: SerializedTree = {
            ...chain,
            nodes: chain.nodes.map((node) => {
                if (node.id === removed.id) return { ...node, childrenIds: [childA.id, childB.id] };
                if (node.id === childA.id) return { ...node, parentId: removed.id, childrenIds: [grandchildA.id] };
                if (node.id === grandchildA.id) return { ...node, parentId: childA.id, childrenIds: [] };
                if (node.id === childB.id) return { ...node, parentId: removed.id, childrenIds: [] };
                if (node.id === p0.id) return { ...node, childrenIds: [removed.id] };
                return node;
            }),
        };
        const survivors = [p0, childA, grandchildA, childB];
        const expectedFields = new Map(survivors.map(node => [node.id, getFieldPhases(pages, node.pageIndex)]));
        const state = createTreeState(pages, tree, removed.id);

        const next = treeOperationActions.removeTreeNode({ nodeId: removed.id })(state) as any;
        const nextTree: SerializedTree = {
            nodes: next.tree.nodes,
            rootId: next.tree.rootId,
            version: 1,
        };

        survivors.forEach((node) => {
            const nextNode = findNode(nextTree, node.id)!;
            expectFieldPhases(getFieldPhases(next.fumen.pages, nextNode.pageIndex), expectedFields.get(node.id)!);
        });
        expect(findNode(nextTree, p0.id)!.childrenIds).toEqual([childA.id, childB.id]);
        expect(next.fumen.pages.filter((page: Page) => page.field.obj !== undefined)).toHaveLength(2);
        expectResolvableBackwardRefs(next.fumen.pages);
    });

    test('preserves fields across non-contiguous descending page removal', () => {
        const pages: Page[] = [
            {
                index: 0,
                field: { obj: new Field({}) },
                comment: { text: 'root' },
                flags: { ...defaultFlags },
            },
            ...[Piece.I, Piece.O, Piece.T, Piece.L, Piece.J].map((piece, offset): Page => ({
                index: offset + 1,
                field: { ref: 0 },
                comment: { ref: 0 },
                flags: { ...defaultFlags, lock: true },
                piece: createSpawnMove(piece, false),
            })),
        ];
        const removed = new Set([1, 4]);
        const survivingIndices = pages.map(page => page.index).filter(index => !removed.has(index));
        const expectedFields = survivingIndices.map(index => getFieldPhases(pages, index));
        const sourceBefore = pages.map(toPrimitivePage);

        const nextPages: Page[] = removePagesByIndices(pages, Array.from(removed));

        expectedFields.forEach((expected, index) => {
            expectFieldPhases(getFieldPhases(nextPages, index), expected);
        });
        expect(nextPages.filter(page => page.field.obj !== undefined)).toHaveLength(3);
        expectResolvableBackwardRefs(nextPages);
        expect(pages.map(toPrimitivePage)).toEqual(sourceBefore);
    });

    test('preserves fumen-wide colorize when deleting the first node', () => {
        const pages = createFieldPreservationPages();
        pages[0].flags.colorize = false;
        const tree = createTreeFromPages(pages);
        const removed = findNodeByPageIndex(tree, 0)!;
        const promoted = findNodeByPageIndex(tree, 1)!;
        const expected = getFieldPhases(pages, promoted.pageIndex);
        const state = createTreeState(pages, tree, removed.id);

        const next = treeOperationActions.removeTreeNode({ nodeId: removed.id })(state) as any;
        const nextTree: SerializedTree = {
            nodes: next.tree.nodes,
            rootId: next.tree.rootId,
            version: 1,
        };
        const nextPromoted = findNode(nextTree, promoted.id)!;

        expect(next.fumen.pages[0].flags.colorize).toBe(false);
        expectFieldPhases(getFieldPhases(next.fumen.pages, nextPromoted.pageIndex), expected);
    });

    test('materializes only quiz refs whose replay span crosses a removed page', () => {
        const pages: Page[] = [
            {
                index: 0,
                field: { obj: new Field({}) },
                comment: { text: '#Q=[](I)OT' },
                flags: { ...defaultFlags, quiz: true },
            },
            {
                index: 1,
                field: { ref: 0 },
                comment: { ref: 0 },
                flags: { ...defaultFlags, lock: true, quiz: true },
                piece: createSpawnMove(Piece.I, false),
            },
            {
                index: 2,
                field: { ref: 0 },
                comment: { ref: 0 },
                flags: { ...defaultFlags, lock: true, quiz: true },
                piece: createSpawnMove(Piece.O, false),
            },
            {
                index: 3,
                field: { ref: 0 },
                comment: { text: '#Q=[](I)OT' },
                flags: { ...defaultFlags, quiz: true },
            },
            {
                index: 4,
                field: { ref: 0 },
                comment: { ref: 3 },
                flags: { ...defaultFlags, quiz: true },
            },
        ];
        const tree = createTreeFromPages(pages);
        const p1Node = findNodeByPageIndex(tree, 1)!;
        const state = {
            fumen: { pages, currentIndex: 1, maxPage: pages.length, guideLineColor: true },
            tree: {
                enabled: true,
                nodes: tree.nodes,
                rootId: tree.rootId,
                activeNodeId: p1Node.id,
                addMode: AddMode.Branch,
                viewMode: TreeViewMode.Tree,
                dragState: initialTreeDragState,
                operationScope: 'node',
                grayAfterLineClear: false,
                scale: 1.0,
                autoFocusPending: false,
            },
        } as any;

        const next = treeOperationActions.removeTreeNode({ nodeId: p1Node.id })(state) as any;

        expect(next.fumen.pages[1].comment).toEqual({ text: '#Q=[](O)T' });
        expect(next.fumen.pages[3].comment).toEqual({ ref: 2 });
    });

    test('removes only the leaf node in subtree scope', () => {
        const state = createThreeChainState('subtree');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const leafNode = findNodeByPageIndex(tree, 2);

        const next = treeOperationActions.removeTreeNode({ nodeId: leafNode!.id })(state) as any;

        expect(next.fumen.pages).toHaveLength(2);
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        expect(findNode(nextTree, leafNode!.id)).toBeUndefined();
    });

    test('removes only the node and promotes children when the setting is off', () => {
        const state = createThreeChainState('node');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p0Node = findNodeByPageIndex(tree, 0);
        const p1Node = findNodeByPageIndex(tree, 1);
        const p2Node = findNodeByPageIndex(tree, 2);

        const next = treeOperationActions.removeTreeNode({ nodeId: p1Node!.id })(state) as any;

        expect(next.fumen.pages).toHaveLength(2);
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        expect(findNode(nextTree, p1Node!.id)).toBeUndefined();

        // The old p2 node is re-parented under p0 and now points at page index 1
        const promoted = findNode(nextTree, p2Node!.id);
        expect(promoted).toBeDefined();
        expect(promoted!.parentId).toBe(p0Node!.id);
        expect(promoted!.pageIndex).toBe(1);
    });

    test('removes the whole subtree when the setting is on', () => {
        const state = createThreeChainState('subtree');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p0Node = findNodeByPageIndex(tree, 0);
        const p1Node = findNodeByPageIndex(tree, 1);

        const next = treeOperationActions.removeTreeNode({ nodeId: p1Node!.id })(state) as any;

        expect(next.fumen.pages).toHaveLength(1);
        expect(next.tree.activeNodeId).toBe(p0Node!.id);
        expect(next.fumen.currentIndex).toBe(0);
    });

    test('rejects a removal that would delete every page', () => {
        const state = createThreeChainState('subtree');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p0Node = findNodeByPageIndex(tree, 0);

        const next = treeOperationActions.removeTreeNode({ nodeId: p0Node!.id })(state);

        expect(next).toBeUndefined();
    });

    test('removes descendants while keeping the selected node', () => {
        const state = createThreeChainState('descendants');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p1Node = findNodeByPageIndex(tree, 1)!;
        const extraPage = {
            ...state.fumen.pages[2],
            index: 3,
        };
        const branched = addBranchNode(tree, p1Node.id, 3).tree;
        state.fumen.pages = [...state.fumen.pages, extraPage];
        state.fumen.maxPage = state.fumen.pages.length;
        state.tree.nodes = branched.nodes;

        const next = treeOperationActions.removeTreeNode({ nodeId: p1Node.id })(state) as any;
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };

        expect(next.fumen.pages).toHaveLength(2);
        expect(findNode(nextTree, p1Node.id)).toBeDefined();
        expect(next.tree.activeNodeId).toBe(p1Node.id);
        expect(findNodeByPageIndex(nextTree, 2)).toBeUndefined();
    });
});

describe('executeTreeDrop onto own parent insert button', () => {
    test('is a no-op that only clears the drag state (no delete)', () => {
        const state = createThreeChainState('node');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const p1Node = findNodeByPageIndex(tree, 1);
        const p2Node = findNodeByPageIndex(tree, 2);

        state.tree.dragState = {
            ...initialTreeDragState,
            sourceNodeId: p2Node!.id,
            targetNodeId: null,
            dropSlotIndex: null,
            targetButtonParentId: p1Node!.id,
            targetButtonType: 'insert',
        };

        const next = treeOperationActions.executeTreeDrop()(state) as any;

        expect(next.fumen).toBeUndefined();
        expect(next.tree.dragState.sourceNodeId).toBeNull();
        expect(next.tree.nodes).toBe(state.tree.nodes);
    });
});

describe('executeTreeDrop with descendants scope', () => {
    test('moves multiple child subtrees to a branch in order', () => {
        const state = createThreeChainState('descendants');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const sourceNode = findNodeByPageIndex(tree, 1)!;
        const targetNode = findNodeByPageIndex(tree, 0)!;
        const extraPage = {
            ...state.fumen.pages[2],
            index: 3,
        };
        state.fumen.pages = [...state.fumen.pages, extraPage];
        state.fumen.maxPage = state.fumen.pages.length;
        state.tree.nodes = addBranchNode(tree, sourceNode.id, 3).tree.nodes;
        state.tree.dragState = {
            ...initialTreeDragState,
            sourceNodeId: sourceNode.id,
            targetButtonParentId: targetNode.id,
            targetButtonType: 'branch',
            operationScope: 'descendants',
        };

        const next = treeOperationActions.executeTreeDrop()(state) as any;
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        const nextSource = findNode(nextTree, sourceNode.id)!;
        const nextTarget = findNode(nextTree, targetNode.id)!;

        expect(nextSource.childrenIds).toEqual([]);
        expect(nextTarget.childrenIds).toEqual([
            sourceNode.id,
            findNodeByPageIndex(nextTree, 2)!.id,
            findNodeByPageIndex(nextTree, 3)!.id,
        ]);
        expect(next.fumen.pages).toHaveLength(4);
    });

    test('allows multiple descendants onto a leaf Insert target', () => {
        const state = createThreeChainState('descendants');
        const tree = { nodes: state.tree.nodes, rootId: state.tree.rootId, version: 1 as const };
        const sourceNode = findNodeByPageIndex(tree, 1)!;
        state.fumen.pages = [
            ...state.fumen.pages,
            { ...state.fumen.pages[2], index: 3 },
            { ...state.fumen.pages[2], index: 4 },
        ];
        state.fumen.maxPage = state.fumen.pages.length;
        const branched = addBranchNode(tree, sourceNode.id, 3).tree;
        const withLeafTargetResult = addBranchNode(branched, tree.rootId!, 4);
        const targetNode = withLeafTargetResult.newNodeId;
        const withLeafTarget = withLeafTargetResult.tree;
        state.tree.nodes = withLeafTarget.nodes;
        state.tree.dragState = {
            ...initialTreeDragState,
            sourceNodeId: sourceNode.id,
            targetButtonParentId: targetNode,
            targetButtonType: 'insert',
            operationScope: 'descendants',
        };

        const next = treeOperationActions.executeTreeDrop()(state) as any;
        const nextTree = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };

        expect(findNode(nextTree, sourceNode.id)?.childrenIds).toEqual([]);
        expect(findNode(nextTree, targetNode)?.childrenIds).toEqual([
            findNodeByPageIndex(nextTree, 3)!.id,
            findNodeByPageIndex(nextTree, 4)!.id,
        ]);
        expect(next.fumen.pages).toHaveLength(5);
    });
});

const createForkPages = (): Page[] => ['root', 'main', 'branch'].map((text, index) => ({
    index,
    field: index === 0 ? { obj: new Field({}) } : { ref: 0 },
    comment: { text },
    flags: { ...defaultFlags },
}));

// virtual root -> n0 -> [n1 (main), n2 (branch)]
const createForkTree = (): SerializedTree => ({
    nodes: [
        { id: 'root', parentId: null, pageIndex: -1, childrenIds: ['n0'] },
        { id: 'n0', parentId: 'root', pageIndex: 0, childrenIds: ['n1', 'n2'] },
        { id: 'n1', parentId: 'n0', pageIndex: 1, childrenIds: [] },
        { id: 'n2', parentId: 'n0', pageIndex: 2, childrenIds: [] },
    ],
    rootId: 'root',
    version: 2,
});

describe('tree operation autosave', () => {
    test('registers the history task after applying the operation, so autosave stores the result', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const mockedMementoActions = require('../memento').mementoActions;
        let stateAtRegistration: any;
        mockedMementoActions.registerHistoryTask.mockImplementationOnce(() => (current: any) => {
            stateAtRegistration = current;
            return undefined;
        });

        const state = createTreeState(createForkPages(), createForkTree(), 'n1', 'subtree');
        state.tree.dragState = {
            ...initialTreeDragState,
            sourceNodeId: 'n1',
            targetButtonParentId: 'n0',
            targetButtonType: 'branch',
            operationScope: 'subtree',
        };

        const next = treeOperationActions.executeTreeDrop()(state) as any;

        expect(next.fumen.pages.map((page: Page) => page.comment.text)).toEqual(['root', 'branch', 'main']);
        // saveToMemento builds the stored pages from the state it is called with.
        expect(stateAtRegistration.fumen.pages.map((page: Page) => page.comment.text))
            .toEqual(['root', 'branch', 'main']);
        expect(stateAtRegistration.tree.nodes.find((node: any) => node.id === 'n0').childrenIds)
            .toEqual(['n2', 'n1']);
    });
});

describe('history registration comes after the result is applied', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mockedMementoActions = require('../memento').mementoActions;
    const captureNextRegistration = (registerHistoryTask: jest.Mock) => {
        const captured: { state?: any } = {};
        registerHistoryTask.mockImplementationOnce(() => (current: any) => {
            captured.state = current;
            return undefined;
        });
        return captured;
    };

    test('enabling tree mode autosaves the new tree without a history entry', () => {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { saveToMemento } = require('../memento');
        saveToMemento.mockClear();
        mockedMementoActions.registerHistoryTask.mockClear();
        const state = createBaseState();
        state.tree = { ...state.tree, enabled: false, nodes: [], rootId: null, activeNodeId: null };

        const next = treeOperationActions.toggleTreeMode()(state) as any;

        expect(next.tree.enabled).toBe(true);
        expect(saveToMemento).toHaveBeenCalledTimes(1);
        const saved = saveToMemento.mock.calls[0][0];
        expect(saved.tree.enabled).toBe(true);
        expect(saved.tree.nodes).toBe(next.tree.nodes);
        expect(saved.tree.rootId).toBe(next.tree.rootId);
        expect(mockedMementoActions.registerHistoryTask).not.toHaveBeenCalled();
    });

    test('disabling tree mode', () => {
        const state = createBaseState();
        state.fumen.pages[0].comment = { text: 'a#TREE=abc' };
        const captured = captureNextRegistration(mockedMementoActions.registerHistoryTask);

        const next = treeOperationActions.toggleTreeMode()(state) as any;

        expect(next.tree.enabled).toBe(false);
        expect(captured.state.tree.enabled).toBe(false);
        expect(captured.state.tree.nodes).toEqual([]);
        expect(captured.state.fumen.pages).toBe(next.fumen.pages);
    });

    test('normalizing the page order', () => {
        // virtual root -> n0 -> [n1 (page 2), n2 (page 1)]: pages are not in tree order
        const tree = {
            ...createForkTree(),
            nodes: createForkTree().nodes.map((node) => {
                if (node.id === 'n1') return { ...node, pageIndex: 2 };
                if (node.id === 'n2') return { ...node, pageIndex: 1 };
                return node;
            }),
        };
        const state = createTreeState(createForkPages(), tree, 'n0');
        const captured = captureNextRegistration(mockedMementoActions.registerHistoryTask);

        const next = treeOperationActions.normalizeTreePageOrder()(state) as any;

        expect(next.fumen.pages.map((page: Page) => page.comment.text)).toEqual(['root', 'branch', 'main']);
        expect(captured.state.fumen.pages).toBe(next.fumen.pages);
        expect(captured.state.tree.nodes).toBe(next.tree.nodes);
    });

    test('forking a 7bag gray workspace without a tree', () => {
        const state = createBaseState();
        state.tree.enabled = false;
        state.fumen.currentIndex = 0;
        state.fumen.pages[0] = {
            ...state.fumen.pages[0],
            piece: createSpawnMove(Piece.T, false),
            comment: { text: '#Q=[](T)I' },
            internal: { sevenBagGrayProgress: { bag: 2, pieces: 2, lines: 0, perfectClears: 0 } },
        };
        const captured = captureNextRegistration(mockedActions.registerHistoryTask);

        const next = treeOperationActions.forkSevenBagGrayInputPage()(state) as any;

        expect(next.fumen.pages).toHaveLength(3);
        expect(captured.state.fumen.pages).toBe(next.fumen.pages);
        expect(captured.state.fumen.currentIndex).toBe(2);
    });
});

describe('opening the dragged or selected page in the editor', () => {
    const editorState = () => {
        const state = createTreeState(createForkPages(), createForkTree(), 'n1');
        state.mode = { screen: Screens.Editor };
        return state;
    };
    const openPageCalls = () => mockedActions.openPage.mock.calls.map(([data]: any[]) => data.index);

    beforeEach(() => {
        mockedActions.openPage.mockClear();
    });

    test('starting a drag in the editor side panel opens the source page after settling the current one', () => {
        const state = editorState();
        let indexWhenOpening: number | undefined;
        mockedActions.openPage.mockImplementationOnce(({ index }: { index: number }) => (current: any) => {
            indexWhenOpening = current.fumen.currentIndex;
            return { fumen: { ...current.fumen, currentIndex: index } };
        });

        const next = treeOperationActions.startTreeDrag({ sourceNodeId: 'n2' })(state) as any;

        expect(mockedActions.commitRectSelection).toHaveBeenCalledTimes(1);
        expect(mockedActions.commitRectSelection.mock.invocationCallOrder[0])
            .toBeLessThan(mockedActions.openPage.mock.invocationCallOrder[0]);
        // openPage clears the rectangle selection and the other page-local state only
        // while currentIndex still points at the page being left.
        expect(openPageCalls()).toEqual([2]);
        expect(indexWhenOpening).toBe(1);
        expect(next.fumen.currentIndex).toBe(2);
        expect(next.tree.activeNodeId).toBe('n2');
        expect(next.tree.dragState.sourceNodeId).toBe('n2');
    });

    test('starting a drag on the full-screen Tree only moves the current index', () => {
        const state = editorState();
        state.mode = { screen: Screens.ListView };

        const next = treeOperationActions.startTreeDrag({ sourceNodeId: 'n2' })(state) as any;

        expect(mockedActions.openPage).not.toHaveBeenCalled();
        expect(mockedActions.commitRectSelection).not.toHaveBeenCalled();
        expect(next.fumen.currentIndex).toBe(2);
        expect(next.tree.dragState.sourceNodeId).toBe('n2');
    });

    test.each(['activateTreeNode', 'selectTreeNode'])('%s opens the page before moving the current index', (name) => {
        const state = editorState();
        let indexWhenOpening: number | undefined;
        mockedActions.openPage.mockImplementationOnce(({ index }: { index: number }) => (current: any) => {
            indexWhenOpening = current.fumen.currentIndex;
            return { fumen: { ...current.fumen, currentIndex: index } };
        });

        const next = (treeOperationActions as any)[name]({ nodeId: 'n2' })(state) as any;

        expect(openPageCalls()).toEqual([2]);
        expect(indexWhenOpening).toBe(1);
        expect(next.fumen.currentIndex).toBe(2);
        expect(next.tree.activeNodeId).toBe('n2');
    });
});

describe('executeTreeDrop onto a lane slot', () => {
    // virtual root -> [n0 -> [n1, n2], n3]; pages in tree order: root, main, branch, second
    const createLanePages = (): Page[] => [
        ...createForkPages(),
        { index: 3, field: { obj: new Field({}) }, comment: { text: 'second' }, flags: { ...defaultFlags } },
    ];
    const createLaneTree = (): SerializedTree => {
        const fork = createForkTree();
        return {
            ...fork,
            nodes: [
                ...fork.nodes.map(node => node.id === 'root' ? { ...node, childrenIds: ['n0', 'n3'] } : node),
                { id: 'n3', parentId: 'root', pageIndex: 3, childrenIds: [] },
            ],
        };
    };
    const createDragState = (sourceNodeId: string, scope: TreeOperationScope = 'node') => {
        const state = createTreeState(createLanePages(), createLaneTree(), sourceNodeId, scope);
        state.tree.dragState = { ...initialTreeDragState, sourceNodeId, operationScope: scope };
        return state;
    };
    const commentsOf = (pages: Page[]) => pages.map(page => page.comment.text);
    const childrenOf = (next: any, nodeId: string) => (
        next.tree.nodes.find((node: any) => node.id === nodeId).childrenIds
    );

    test('reorders the siblings and puts the pages in tree order', () => {
        const state = createDragState('n2');

        const next = treeOperationActions.executeTreeDrop({ target: { kind: 'lane', slotIndex: 0 } })(state) as any;

        expect(childrenOf(next, 'n0')).toEqual(['n2', 'n1']);
        expect(commentsOf(next.fumen.pages)).toEqual(['root', 'branch', 'main', 'second']);
        expect(next.tree.nodes.map((node: any) => node.parentId))
            .toEqual(state.tree.nodes.map((node: any) => node.parentId));
        expect(next.tree.dragState).toEqual(initialTreeDragState);
        expectResolvableBackwardRefs(next.fumen.pages);
    });

    test('moves a top-level branch and keeps the fumen-wide colorize flag on the new first page', () => {
        const state = createDragState('n0');
        state.fumen.pages[0].flags.colorize = false;

        const next = treeOperationActions.executeTreeDrop({ target: { kind: 'lane', slotIndex: 2 } })(state) as any;

        expect(childrenOf(next, 'root')).toEqual(['n3', 'n0']);
        expect(commentsOf(next.fumen.pages)).toEqual(['second', 'root', 'main', 'branch']);
        expect(next.fumen.pages[0].flags.colorize).toBe(false);
    });

    test('uses the scope captured at drag start to pick the moving branch', () => {
        // descendants on the fork n0: its main child n1 moves, n0 stays
        const state = createDragState('n0', 'descendants');

        const next = treeOperationActions.executeTreeDrop({ target: { kind: 'lane', slotIndex: 2 } })(state) as any;

        expect(childrenOf(next, 'root')).toEqual(['n0', 'n3']);
        expect(childrenOf(next, 'n0')).toEqual(['n2', 'n1']);
    });

    test.each([1, 2, -1, 3, 0.5])('changes nothing for slot %s beside the branch or out of range', (slotIndex) => {
        const state = createDragState('n2');

        const next = treeOperationActions.executeTreeDrop({ target: { slotIndex, kind: 'lane' } })(state) as any;

        expect(next.fumen).toBeUndefined();
        expect(next.tree.nodes).toBe(state.tree.nodes);
        expect(next.tree.dragState.sourceNodeId).toBeNull();
    });

    test('changes nothing when the grabbed node has no branch to reorder', () => {
        const state = createDragState('n1', 'descendants');

        const next = treeOperationActions.executeTreeDrop({ target: { kind: 'lane', slotIndex: 0 } })(state) as any;

        expect(next.fumen).toBeUndefined();
        expect(next.tree.dragState.sourceNodeId).toBeNull();
    });

    test('an explicit null target cancels even when the drag state still holds a candidate', () => {
        const state = createDragState('n2');
        state.tree.dragState.dropSlotIndex = 0;

        const next = treeOperationActions.executeTreeDrop({ target: null })(state) as any;

        expect(next.fumen).toBeUndefined();
        expect(next.tree.dragState.sourceNodeId).toBeNull();
    });

    test('falls back to the candidate in the drag state when no target is passed', () => {
        const state = createDragState('n2');
        state.tree.dragState.dropSlotIndex = 0;

        const next = treeOperationActions.executeTreeDrop()(state) as any;

        expect(childrenOf(next, 'n0')).toEqual(['n2', 'n1']);
    });
});

describe('tree drag candidates', () => {
    const createDraggingState = () => {
        const state = createTreeState(createForkPages(), createForkTree(), 'n2');
        state.tree.dragState = { ...initialTreeDragState, sourceNodeId: 'n2' };
        return state;
    };

    test('a lane slot replaces a button candidate', () => {
        const state = createDraggingState();
        state.tree.dragState.targetButtonParentId = 'n1';
        state.tree.dragState.targetButtonType = 'insert';

        const next = treeOperationActions.updateTreeDropSlot({ slotIndex: 0 })(state) as any;

        expect(next.tree.dragState.dropSlotIndex).toBe(0);
        expect(next.tree.dragState.targetButtonParentId).toBeNull();
        expect(next.tree.dragState.targetButtonType).toBeNull();
    });

    test('a button candidate replaces a lane slot, and clearing the button clears the slot too', () => {
        const state = createDraggingState();
        state.tree.dragState.dropSlotIndex = 0;

        const withButton = treeOperationActions
            .updateTreeDragButtonTarget({ parentNodeId: 'n1', buttonType: 'insert' })(state) as any;
        expect(withButton.tree.dragState.targetButtonParentId).toBe('n1');
        expect(withButton.tree.dragState.dropSlotIndex).toBeNull();

        const cleared = treeOperationActions
            .updateTreeDragButtonTarget({ parentNodeId: null, buttonType: null })(state) as any;
        expect(cleared.tree.dragState.targetButtonParentId).toBeNull();
        expect(cleared.tree.dragState.dropSlotIndex).toBeNull();
    });
});
