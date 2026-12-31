import { decode, encode } from '../../lib/fumen/fumen';
import { Piece } from '../../lib/enums';
import { createSpawnMove } from '../../lib/piece';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import { SerializedTree, TreeNodeId } from '../../lib/fumen/tree_types';
import {
    ensureVirtualRoot,
    extractTreeFromPages,
    findNode,
    getNodeDfsNumbers,
    isVirtualNode,
    moveNodeToInsertPosition,
    moveNodeToParent,
    moveDescendantsToParent,
    moveSubtreeToInsertPosition,
    moveSubtreeToParent,
} from '../../lib/fumen/tree_utils';
import { PageFieldOperation, Pages, isTextCommentResult, resolvePageCommentText } from '../../lib/pages';
import { normalizeTreeAndPages, rebuildPageRefsForOrder } from '../tree_operations';

jest.mock('../../actions', () => ({
    actions: {},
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

const REGRESSION_FUMEN = 'v115@8gg0Ieg0glBeBtAeQ4Aeh0glywBtR4RphlwwzhQ4Rp'
    + '?JeAgWWFFLLwCSIMSAT2J8DJDYxEzDF7BjNHxCTFF7BBNX7D'
    + '?zGF7BFNXxETIF7BJdJ7BTZD7BNdJxCzaD7BRdZ7DTcD7BVj'
    + '?DxCF9ExCFNv3BXfD7BJgD7BNzbxEjdBuE3QaxEntz3BXVH7'
    + '?BzgD7BrNHxCFzFxCBNHxCBNHxCJzFxCFNHxCFNHxCNzFxCJ'
    + '?NHxCJzFxCRNX7DrNHxCVzFxCVNHxCRzFxCjNXxEBNHxCjzF'
    + '?xCnNHxCZNHxCnzFxCrNHxCjNHxCrzV7DBNHxCnNX7DBzV7D'
    + '?FNHxCrNX7DFzV7DJNX7DBNX7DJzV7DNNX7DFNX7DNzV7DRN'
    + '?X7DJNX7DRzV7DVNX7DNNX7DVzV7DZNX7DRNX7DZzV7DjNX7'
    + '?DVNX7DjzV7DnNX7DZNX7DnzV7DrNX7DjzFxCNdBuEXlJ7BT'
    + '?lB4D3dD7BlbAAAQhglIeglg0BeBtAewhAehlJeAgH1gglwh'
    + '?EeAtilwhDeBtRpg0whQ4CeAtAeRpg0whR4ywBeh0BeQ4Aew'
    + '?wLeAgHJhg0Q4EeAti0Q4DeBtxwglQ4whCeAtKeAgHpgwhBe'
    + '?RpDeg0whAeAtRpDeg0whBthlCeh0whAtBeglQ4ywEeglR4w'
    + '?wHeQ4MeAgH9gQ4BexwDeglQ4AeAtxwDeglQ4Bth0CehlFew'
    + '?hMeAgHegwhIewhAeR4RpDewhR4AtRpBehlwhAeBtEeglBeA'
    + '?tCeh0wwglFeg0xwGeg0AewwLeAgH8gQaIeQaAexDxSDeQax'
    + '?DAPxSBehWQaAABPBACegWAAJeRQYAAvhEbpB+tBcqBKfB3m'
    + '?BzggWIegWIehWAeAPAexDBegHxSBPxDCegHxSAPTaAehHJe'
    + '?AAPAAzgglIeglIehlAeAtAeR4Beg0RpBtR4Ceg0RpAtzhAe'
    + '?h0JelsBzgQ4HewhR4GewhAeQ4CeAtilwhDeBtglRpwhDeAt'
    + '?BeRpKeFqQAAHhwDHeQaxDGeQagWwDCeAPiWQaJeAAPAAHhQ'
    + '?4HewhR4GewhglQ4CeAtilwhJeeoBvhLXnB5cB8qBTaBFlBO'
    + '?qBKnB5jBziB2cBdrBAAA';

type Snapshot = Map<TreeNodeId, {
    all: ReturnType<Pages['getField']>;
    command: ReturnType<Pages['getField']>;
    none: ReturnType<Pages['getField']>;
    comment: string;
}>;

const loadRegressionTree = async (): Promise<{ tree: SerializedTree; pages: Page[] }> => {
    const decodedPages = await decode(REGRESSION_FUMEN);
    const { cleanedPages, tree } = extractTreeFromPages(decodedPages);
    if (!tree) {
        throw new Error('Expected embedded tree data');
    }

    return {
        pages: cleanedPages,
        tree: ensureVirtualRoot(tree),
    };
};

const nodeIdByNumber = (tree: SerializedTree, pageNumber: number): TreeNodeId => {
    const numbers = getNodeDfsNumbers(tree);
    const entry = Array.from(numbers.entries()).find(([, number]) => number === pageNumber);
    if (!entry) {
        throw new Error(`Node #${pageNumber} not found`);
    }
    return entry[0];
};

const snapshotTreePages = (tree: SerializedTree, pages: Page[]): Snapshot => {
    const pagesObj = new Pages(pages);
    const snapshot: Snapshot = new Map();

    tree.nodes.forEach((node) => {
        if (isVirtualNode(node)) return;
        const commentResult = pagesObj.getComment(node.pageIndex);
        snapshot.set(node.id, {
            all: pagesObj.getField(node.pageIndex, PageFieldOperation.All),
            command: pagesObj.getField(node.pageIndex, PageFieldOperation.Command),
            none: pagesObj.getField(node.pageIndex, PageFieldOperation.None),
            comment: isTextCommentResult(commentResult) ? commentResult.text : commentResult.quiz,
        });
    });

    return snapshot;
};

const expectSnapshotPreserved = (
    before: Snapshot,
    tree: SerializedTree,
    pages: Page[],
) => {
    const after = snapshotTreePages(tree, pages);

    before.forEach((expected, nodeId) => {
        const actual = after.get(nodeId);
        expect(actual).toBeDefined();
        expect(actual?.none.equals(expected.none)).toBe(true);
        expect(actual?.command.equals(expected.command)).toBe(true);
        expect(actual?.all.equals(expected.all)).toBe(true);
        expect(actual?.comment).toBe(expected.comment);
    });
};

describe('normalizeTreeAndPages', () => {
    let warnSpy: jest.SpyInstance;
    let logSpy: jest.SpyInstance;

    beforeEach(() => {
        warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    });

    afterEach(() => {
        warnSpy.mockRestore();
        logSpy.mockRestore();
    });

    test('materializes a quiz ref when reordering changes its replay span', () => {
        const pages: Page[] = [
            {
                index: 0,
                field: { obj: new Field({}) },
                comment: { text: '#Q=[](I)OT' },
                flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: true },
            },
            {
                index: 1,
                field: { ref: 0 },
                comment: { ref: 0 },
                flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: true },
            },
            {
                index: 2,
                field: { ref: 0 },
                comment: { text: 'middle' },
                flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
            },
        ];
        const reorderedPages = [pages[0], pages[2], pages[1]];
        const normalized = rebuildPageRefsForOrder(reorderedPages, pages, true);

        expect(normalized[2].comment).toEqual({ text: '#Q=[](I)OT' });
        expect(normalized[2].flags.quiz).toBe(true);
    });

    test.each([
        ['single insert move to an earlier lane', moveNodeToInsertPosition, 8],
        ['single branch move to a later lane', moveNodeToParent, 14],
        ['single insert move to a later lane', moveNodeToInsertPosition, 15],
        ['single branch move to a long later lane', moveNodeToParent, 29],
        ['single insert move to a long later lane', moveNodeToInsertPosition, 30],
        ['subtree branch move to a later lane', moveSubtreeToParent, 14],
        ['subtree insert move to a later lane', moveSubtreeToInsertPosition, 15],
    ])('preserves node fields after %s', async (
        _name,
        move: (tree: SerializedTree, sourceId: TreeNodeId, targetId: TreeNodeId) => SerializedTree,
        targetNumber: number,
    ) => {
        const { tree, pages } = await loadRegressionTree();
        const before = snapshotTreePages(tree, pages);
        const sourceNodeId = nodeIdByNumber(tree, 13);
        const targetNodeId = nodeIdByNumber(tree, targetNumber);
        const movedTree = move(tree, sourceNodeId, targetNodeId);

        const normalized = normalizeTreeAndPages(
            movedTree,
            pages,
            findNode(tree, sourceNodeId)?.pageIndex ?? 0,
            sourceNodeId,
        );

        expect(normalized.changed).toBe(true);
        expectSnapshotPreserved(before, normalized.tree, normalized.pages);
    });

    test('isolates a moved descendant from pages newly inserted into its reference span', () => {
        const emptyField = new Field({});
        const flags = {
            lock: false,
            mirror: false,
            colorize: true,
            rise: false,
            quiz: false,
        };
        const pages: Page[] = [
            { index: 0, field: { obj: emptyField }, comment: { text: 'source' }, flags: { ...flags } },
            { index: 1, field: { ref: 0 }, comment: { ref: 0 }, flags: { ...flags } },
            { index: 2, field: { obj: emptyField.copy() }, comment: { text: 'target' }, flags: { ...flags } },
        ];
        const tree: SerializedTree = {
            rootId: 'virtual-root',
            version: 1,
            nodes: [
                { id: 'virtual-root', parentId: null, pageIndex: -1, childrenIds: ['source', 'target'] },
                { id: 'source', parentId: 'virtual-root', pageIndex: 0, childrenIds: ['child'] },
                { id: 'child', parentId: 'source', pageIndex: 1, childrenIds: [] },
                { id: 'target', parentId: 'virtual-root', pageIndex: 2, childrenIds: [] },
            ],
        };
        const movedTree = moveDescendantsToParent(tree, 'source', 'target');

        const normalized = normalizeTreeAndPages(movedTree, pages, 0, 'source');
        const child = findNode(normalized.tree, 'child')!;
        const target = findNode(normalized.tree, 'target')!;
        normalized.pages[target.pageIndex].commands = {
            pre: {
                'block-0': { type: 'block', x: 0, y: 0, piece: Piece.Gray },
            },
        };

        const fields = new Pages(normalized.pages);
        expect(fields.getField(target.pageIndex, PageFieldOperation.Command).get(0, 0)).toBe(Piece.Gray);
        expect(fields.getField(child.pageIndex, PageFieldOperation.Command).get(0, 0)).toBe(Piece.Empty);
        expect(normalized.pages[child.pageIndex].field.obj).toBeDefined();
    });
});

describe('rebuildPageRefsForOrder fields', () => {
    const flags = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };
    const fieldWith = (cells: number): Field => {
        const field = new Field({});
        for (let x = 0; x < cells; x += 1) field.setToPlayField(x, Piece.Gray);
        return field;
    };
    // Two field sources whose pages lock, clear a line, rise, mirror and carry commands,
    // so a page replayed over the wrong neighbours shows another board.
    const original: Page[] = Array.from({ length: 14 }, (_, index): Page => ({
        index,
        field: index === 0 ? { obj: fieldWith(9) } : index === 6 ? { obj: fieldWith(4) } : { ref: index < 6 ? 0 : 6 },
        comment: index === 0 ? { text: '' } : { ref: 0 },
        piece: index % 5 === 4 ? undefined : createSpawnMove(1 + index % 7 as Piece, true),
        commands: index === 3 ? { pre: { 'block-9': { type: 'block', x: 9, y: 0, piece: Piece.Gray } } } : undefined,
        flags: { ...flags, lock: index !== 2, mirror: index === 8, rise: index === 10 },
    }));
    const identity = original.map((_, index) => index);
    const move = (from: number, to: number) => {
        const order = identity.slice();
        order.splice(to, 0, ...order.splice(from, 1));
        return order;
    };

    test.each([
        ['the same order', identity],
        ['a move within one run', move(4, 2)],
        ['a move across both sources', move(12, 3)],
        ['a source moved behind its pages', move(6, 13)],
        ['the first page moved to the end', move(0, 13)],
        ['both runs swapped', [...identity.slice(6), ...identity.slice(0, 6)]],
        ['the reverse order', identity.slice().reverse()],
    ])('keeps every board for %s', (_name, order: number[]) => {
        const rebuilt = rebuildPageRefsForOrder(order.map(oldIndex => original[oldIndex]), original, true);

        const fieldsOf = (pages: Page[], indices: number[]) => indices
            .map(index => new Pages(pages).getField(index, PageFieldOperation.None));
        expect(fieldsOf(rebuilt, identity)).toEqual(fieldsOf(original, order));
        rebuilt.forEach((page, index) => {
            if (page.field.ref === undefined) return;
            expect(page.field.ref).toBeLessThan(index);
            expect(rebuilt[page.field.ref].field.obj).toBeDefined();
        });
    });
});

describe('rebuildPageRefsForOrder comment inheritance', () => {
    const flags = { lock: false, mirror: false, colorize: true, rise: false, quiz: false };
    const page = (index: number, comment: Page['comment'], extra: Partial<Page> = {}): Page => ({
        index,
        comment,
        field: index === 0 ? { obj: new Field({}) } : { ref: 0 },
        flags: { ...flags },
        ...extra,
    });

    // The fumen format has no ref target: a page without its own comment inherits
    // the nearest preceding one. Compare what the user sees with what a reload decodes.
    const expectCommentsSurviveRoundTrip = async (original: Page[], order: number[]) => {
        const expected = order.map(oldIndex => resolvePageCommentText(original, oldIndex));
        const rebuilt = rebuildPageRefsForOrder(order.map(oldIndex => original[oldIndex]), original, true);

        expect(rebuilt.map((_, index) => resolvePageCommentText(rebuilt, index))).toEqual(expected);

        const decoded = await decode(`v115@${await encode(rebuilt)}`);
        expect(decoded.map((_, index) => resolvePageCommentText(decoded, index))).toEqual(expected);
        return { rebuilt, decoded };
    };

    test('keeps an inherited comment when another commented page moves in between', async () => {
        const original = [
            page(0, { text: 'parent' }),
            page(1, { ref: 0 }),
            page(2, { text: 'sibling' }),
        ];

        const { rebuilt } = await expectCommentsSurviveRoundTrip(original, [0, 2, 1]);

        expect(rebuilt[2].comment).toEqual({ text: 'parent' });
    });

    test('does not turn an inheriting page into a quiz when a quiz page moves in between', async () => {
        const original = [
            page(0, { text: 'parent' }),
            page(1, { ref: 0 }),
            page(2, { text: '#Q=[](I)OT' }, { flags: { ...flags, quiz: true } }),
        ];

        const { decoded } = await expectCommentsSurviveRoundTrip(original, [0, 2, 1]);

        expect(decoded[2].flags.quiz).toBe(false);
    });

    test('keeps references whose inherited comment does not change', async () => {
        const original = [
            page(0, { text: 'parent' }),
            page(1, { ref: 0 }),
            page(2, { ref: 0 }),
        ];

        const { rebuilt } = await expectCommentsSurviveRoundTrip(original, [0, 2, 1]);

        expect(rebuilt[1].comment).toEqual({ ref: 0 });
        expect(rebuilt[2].comment).toEqual({ ref: 0 });
    });

    test('materializes a quiz reference when another quiz comment sits inside its preserved span', async () => {
        const quizFlags = { ...flags, quiz: true };
        const original = [
            page(0, { text: 'parent' }),
            page(1, { text: 'other' }),
            page(2, { text: '#Q=[](I)OT' }, {
                flags: { ...quizFlags, lock: true },
                piece: createSpawnMove(Piece.I, false),
            }),
            page(3, { text: '#Q=[](T)L' }, { flags: quizFlags }),
            page(4, { ref: 2 }, { flags: quizFlags }),
        ];

        await expectCommentsSurviveRoundTrip(original, [0, 2, 3, 4, 1]);
    });

    test('makes an empty comment explicit when it would inherit another comment', async () => {
        const original = [
            page(0, { text: 'parent' }),
            page(1, {}),
            page(2, { text: 'sibling' }),
        ];

        const { rebuilt } = await expectCommentsSurviveRoundTrip(original, [0, 2, 1]);

        expect(rebuilt[2].comment).toEqual({ text: '' });
    });

    test('gives the new first page its own comment', async () => {
        const original = [
            page(0, { text: 'parent' }),
            page(1, { ref: 0 }),
            page(2, { text: 'sibling' }),
        ];

        const { rebuilt } = await expectCommentsSurviveRoundTrip(original, [1, 0, 2]);

        expect(rebuilt[0].comment).toEqual({ text: 'parent' });
    });
});
