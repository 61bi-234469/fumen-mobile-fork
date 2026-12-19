/**
 * @jest-environment jsdom
 */
import { Piece, Rotation, Screens } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { decode, encode } from '../../lib/fumen/fumen';
import { Page } from '../../lib/fumen/types';
import { calculateTreeLayout, extractTreeFromPages, flattenTreeToPageIndices } from '../../lib/fumen/tree_utils';
import { embedInputSnapshotsInPages, extractInputSnapshotsFromPages } from '../../lib/input_snapshot';
import { createDefaultInputReplayContext } from '../../lib/input_replay';
import { PageFieldOperation, Pages, resolvePageCommentText } from '../../lib/pages';
import {
    buildPcFinderOrigin, buildPcFinderRequest, PcFinderPlanInput, resolvePcFinderPlan,
} from '../../lib/pc_finder/plan';
import { runPcFinderSearch } from '../../lib/pc_finder/search';
import {
    defaultPcFinderOptions, idlePcFinderRun, initialPcFinderState, PcFinderRunOrigin, PcFinderState,
} from '../../lib/pc_finder/state';
import { PcFinderResponse, PcFinderSolution } from '../../lib/pc_finder/types';

const mockSettle = { commitCommentText: (state: any): any => undefined };

jest.mock('../../actions', () => {
    const noop = () => () => undefined;
    return {
        actions: {
            registerHistoryTask: ({ task }: any) => (state: any) => {
                (global as any).__tasks.push(task);
                (global as any).__registeredWith.push(state);
                return undefined;
            },
            reopenCurrentPage: noop,
            openPage: ({ index }: any) => (state: any) => ({ fumen: { ...state.fumen, currentIndex: index } }),
            commitRectSelection: noop,
            removeUnsettledItems: noop,
            commitCommentText: () => (state: any) => mockSettle.commitCommentText(state),
            cancelSpawnMinoPick: () => (state: any) => (
                state.editorUi !== undefined ? { editorUi: { ...state.editorUi, pickArmed: false } } : undefined
            ),
            setHistoryCount: noop,
            setPages: ({ pages }: any) => (state: any) => ({
                fumen: { ...state.fumen, pages, maxPage: pages.length },
            }),
        },
        main: {},
    };
});

jest.mock('../../memento', () => ({
    memento: { register: jest.fn(() => 1), save: jest.fn(), setAutosaveSource: jest.fn() },
    localStorageWrapper: { saveViewSettings: jest.fn(), savePageIndex: jest.fn() },
}));

jest.mock('../../states', () => ({
    resources: { konva: { stage: { isReady: false } }, modals: {} },
}));

jest.mock('../../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));

jest.mock('../cold_clear', () => ({
    getCurrentColdClearQueueComment: () => null,
    getColdClearQueueCommentAt: () => null,
}));

jest.mock('../../lib/cold_clear/ColdClearWrapper', () => ({
    ColdClearWrapper: jest.fn().mockImplementation(() => ({})),
}));

const mockShowToast = jest.fn();
jest.mock('../../lib/toast', () => ({ showToast: (...args: any[]) => mockShowToast(...args) }));
const mockCopyText = jest.fn();
jest.mock('../../lib/clipboard_copy', () => ({ copyTextToClipboard: (text: string) => mockCopyText(text) }));

(global as any).__tasks = [];
(global as any).__registeredWith = [];

// tslint:disable-next-line:no-var-requires
const {
    buildPcFinderImport, buildPcFinderShare, pcFinderImportActions, pcFinderImportBlock,
} = require('../pc_finder_import');
// tslint:disable-next-line:no-var-requires
const { mementoActions, toPagesForStorage } = require('../memento');

const FLAGS = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };

// Rows 0 and 1 are filled except for the four leftmost columns: two O pieces or two I pieces clear it
const board = (): Field => {
    const field = new Field({});
    for (let y = 0; y < 2; y += 1) {
        for (let x = 4; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
    }
    return field;
};

const keyPage = (index: number, text: string, extra: Partial<Page> = {}): Page => ({
    index,
    field: { obj: board() },
    comment: { text },
    flags: { ...FLAGS },
    ...extra,
});

const refPage = (index: number, ref: number, extra: Partial<Page> = {}): Page => ({
    index,
    field: { ref },
    comment: { ref },
    flags: { ...FLAGS },
    ...extra,
});

// An L piece resting on top of the filled part, locked
const lockedL = { type: Piece.L, rotation: Rotation.Spawn, coordinate: { x: 6, y: 2 } };
// A T piece still in the air
const floatingT = { type: Piece.T, rotation: Rotation.Spawn, coordinate: { x: 4, y: 18 } };

const NO_TREE = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

const chainTree = (count: number, enabled: boolean) => {
    const nodes: any[] = [{ id: 'v', parentId: null, pageIndex: -1, childrenIds: ['n0'] }];
    for (let index = 0; index < count; index += 1) {
        nodes.push({
            id: `n${index}`,
            parentId: index === 0 ? 'v' : `n${index - 1}`,
            pageIndex: index,
            childrenIds: index + 1 < count ? [`n${index + 1}`] : [],
        });
    }
    return { enabled, nodes, rootId: 'v', activeNodeId: null as string | null };
};

interface Effective {
    field: string;
    comment: string;
}

const effectiveOf = (pages: Page[], index: number): Effective => ({
    field: new Pages(pages).getField(index, PageFieldOperation.None).toPlayFieldPieces().join(''),
    comment: resolvePageCommentText(pages, index),
});

const planInput = (pages: Page[], pageIndex: number, queueText: string, tree: any = NO_TREE): PcFinderPlanInput => {
    // tslint:disable-next-line:no-var-requires
    const { resolvePcFinderNodeId } = require('../../lib/pc_finder/plan');
    return {
        pages,
        pageIndex,
        queueText,
        nodeId: resolvePcFinderNodeId(tree, pageIndex),
        rotationSystem: 'srs',
        options: { ...defaultPcFinderOptions, lines: 2 },
        holdPiece: null,
        holdTouched: false,
    };
};

// Runs the real search for one typed queue, as the start action would
const solve = (
    pages: Page[], pageIndex: number, queueText: string, tree: any = NO_TREE,
): { origin: PcFinderRunOrigin; solutions: PcFinderSolution[] } => {
    const input = planInput(pages, pageIndex, queueText, tree);
    const plan = resolvePcFinderPlan(input);
    const origin = buildPcFinderOrigin(plan, input)!;
    const request = buildPcFinderRequest(plan, origin, 1, 2000000)!;
    const solutions: PcFinderSolution[] = [];
    runPcFinderSearch(request, {
        now: () => 0,
        post: (response: PcFinderResponse) => {
            if (response.type !== 'error') {
                solutions.push(...response.newSolutions);
            }
        },
    });
    return { origin, solutions };
};

const importInput = (
    pages: Page[], currentIndex: number, queueText: string, tree: any = NO_TREE, includeSteps = true,
) => {
    const { origin, solutions } = solve(pages, currentIndex, queueText, tree);
    return {
        pages, currentIndex, tree, origin, solutions, includeSteps, rotationSystem: 'srs', pageRotationLimit: 0,
    };
};

const expectOwnValues = (page: Page) => {
    expect(page.field.obj).toBeDefined();
    expect(page.field.ref).toBeUndefined();
    expect(page.comment.text).toBeDefined();
    expect(page.comment.ref).toBeUndefined();
};

describe('buildPcFinderImport with Tree off', () => {
    test('inserts the solution right after an origin without a piece and opens its first page', () => {
        const pages = [keyPage(0, 'start')];
        const snapshot = effectiveOf(pages, 0);

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(3);
        expect(next.currentIndex).toBe(1);
        expect(next.pages.map((page: Page) => page.index)).toEqual([0, 1, 2]);
        expectOwnValues(next.pages[1]);
        expectOwnValues(next.pages[2]);
        expect(next.pages[1].comment.text).toBe('#Q=[](O)O');
        expect(next.pages[2].comment.text).toBe('#Q=[](O)');
        expect(effectiveOf(next.pages, 0)).toEqual(snapshot);
        // The last imported page ends in a perfect clear
        expect(new Pages(next.pages).getField(2, PageFieldOperation.All).equals(new Field({}))).toBe(true);
        // The document's own pages were not touched
        expect(pages).toHaveLength(1);
        expect(pages[0].index).toBe(0);
    });

    test('inserts after a placed origin and keeps the pages that referred to it', () => {
        const pages = [
            keyPage(0, 'a'),
            refPage(1, 0, { piece: lockedL }),
            refPage(2, 0),
            refPage(3, 0, { comment: { text: 'own' } }),
        ];
        const before = pages.map((_, index) => effectiveOf(pages, index));

        // Page 1 has no hole to fill; search from page 0, whose following pages all refer back to it
        const result = buildPcFinderImport(importInput(pages, 0, 'II'));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        expect(next).toHaveLength(6);
        expect(effectiveOf(next, 0)).toEqual(before[0]);
        expect(effectiveOf(next, 3)).toEqual(before[1]);
        expect(effectiveOf(next, 4)).toEqual(before[2]);
        expect(effectiveOf(next, 5)).toEqual(before[3]);
        // The page that followed the origin can no longer take its board from the inserted pages
        expect(next[3].field.obj).toBeDefined();
        expect(next[3].piece).toEqual(lockedL);
    });

    test('keeps a reference that crosses the insert position past a key page', () => {
        const pages = [
            keyPage(0, 'a'),
            keyPage(1, 'b', { piece: lockedL }),
            { ...refPage(2, 0), comment: { ref: 1 } },
            { ...keyPage(3, 'unused'), comment: { ref: 1 } },
        ];
        const before = pages.map((_, index) => effectiveOf(pages, index));

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        [0, 1, 2, 3].forEach((oldIndex) => {
            expect(effectiveOf(next, oldIndex === 0 ? 0 : oldIndex + 2)).toEqual(before[oldIndex]);
        });
    });

    test('removes a floating origin piece with Lock on and keeps what followed it', () => {
        const pages = [keyPage(0, 'a', { piece: floatingT }), refPage(1, 0), refPage(2, 0)];
        const before = pages.map((_, index) => effectiveOf(pages, index));
        // The following pages show the T locked in the air
        expect(before[1].field).not.toBe(before[0].field);

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        expect(next[0].piece).toBeUndefined();
        expect(next[0].flags.lock).toBe(true);
        expect(effectiveOf(next, 0)).toEqual(before[0]);
        expect(effectiveOf(next, 3)).toEqual(before[1]);
        expect(effectiveOf(next, 4)).toEqual(before[2]);
        // The origin still has its piece in the document itself
        expect(pages[0].piece).toEqual(floatingT);
    });

    test('keeps a floating origin piece when Lock is off', () => {
        const pages = [keyPage(0, 'a', { piece: floatingT, flags: { ...FLAGS, lock: false } })];

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        expect(result.candidate.pages[0].piece).toEqual(floatingT);
    });

    test('refuses when the page limit would be exceeded', () => {
        const pages = [keyPage(0, 'a')];
        const input = { ...importInput(pages, 0, 'OO'), pageRotationLimit: 2 };

        expect(buildPcFinderImport(input)).toEqual({ ok: false, reason: 'pageLimit' });
        expect(buildPcFinderImport({ ...input, pageRotationLimit: 3 }).ok).toBe(true);
    });

    test('inserts every selected solution one after another, each from the origin board', () => {
        const pages = [keyPage(0, 'start'), refPage(1, 0, { piece: lockedL })];
        const before = pages.map((_, index) => effectiveOf(pages, index));
        const first = solve(pages, 0, 'OO');
        const second = solve(pages, 0, 'II');
        const input = {
            pages,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            tree: NO_TREE,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
        };

        const steps = buildPcFinderImport({ ...input, includeSteps: true });
        expect(steps.ok).toBe(true);
        const next = steps.candidate.pages;
        expect(next).toHaveLength(6);
        expect(steps.candidate.currentIndex).toBe(1);
        expect(next.map((page: Page) => page.comment.text).slice(1, 5))
            .toEqual(['#Q=[](O)O', '#Q=[](O)', '#Q=[](I)I', '#Q=[](I)']);
        // The second solution starts again from the origin board, not from the first one's cleared board
        expect(effectiveOf(next, 3).field).toBe(before[0].field);
        expect(new Pages(next).getField(2, PageFieldOperation.All).equals(new Field({}))).toBe(true);
        expect(new Pages(next).getField(4, PageFieldOperation.All).equals(new Field({}))).toBe(true);
        expect(effectiveOf(next, 0)).toEqual(before[0]);
        expect(effectiveOf(next, 5)).toEqual(before[1]);

        const results = buildPcFinderImport({ ...input, includeSteps: false });
        expect(results.ok).toBe(true);
        expect(results.candidate.pages).toHaveLength(4);
        expect(effectiveOf(results.candidate.pages, 3)).toEqual(before[1]);
    });

    test('keeps tree nodes that remain while Tree mode is off matched to the pages', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const tree = chainTree(2, false);

        const result = buildPcFinderImport(importInput(pages, 0, 'OO', tree));

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.tree.enabled).toBe(false);
        const indices = next.tree.nodes.map((node: any) => node.pageIndex).filter((index: number) => 0 <= index);
        expect(indices.slice().sort()).toEqual([0, 1, 2, 3]);
        const opened = next.tree.nodes.find((node: any) => node.id === next.tree.activeNodeId);
        expect(opened.pageIndex).toBe(next.currentIndex);
        expect(flattenTreeToPageIndices({ nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 })
            .filter(index => 0 <= index)).toEqual([0, 1, 2, 3]);
    });

    test('keeps quiz comments that later pages inherit', () => {
        const quiz = { ...FLAGS, quiz: true };
        const pages = [
            keyPage(0, '#Q=[](L)T', { flags: quiz }),
            refPage(1, 0, { piece: lockedL, flags: quiz }),
            refPage(2, 0, { flags: quiz }),
        ];
        const before = pages.map((_, index) => effectiveOf(pages, index));
        expect(before[2].comment).not.toBe(before[0].comment);

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        expect(effectiveOf(next, 0)).toEqual(before[0]);
        expect(effectiveOf(next, 3)).toEqual(before[1]);
        expect(effectiveOf(next, 4)).toEqual(before[2]);
    });

    test('settles a stale quiz flag on a page with its own comment', () => {
        // The comment was rewritten into a quiz, but the flags still say it is plain text
        const pages = [keyPage(0, '#Q=[](L)T'), refPage(1, 0, { piece: lockedL }), refPage(2, 0)];
        const before = pages.map((_, index) => effectiveOf(pages, index));
        expect(before[2].comment).toBe('#Q=[](L)T');

        const result = buildPcFinderImport(importInput(pages, 0, 'OO'));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        expect(next[0].flags.quiz).toBe(true);
        expect(effectiveOf(next, 3).comment).toBe(before[1].comment);
        expect(effectiveOf(next, 4).comment).toBe(before[2].comment);
    });

    test('refuses when the origin board changed after the search', () => {
        const pages = [keyPage(0, 'a')];
        const input = importInput(pages, 0, 'OO');
        pages[0].field.obj!.setToPlayField(0, Piece.Gray);

        expect(buildPcFinderImport(input)).toEqual({ ok: false, reason: 'changed' });
    });

    test('refuses when only the origin piece moved', () => {
        const pages = [keyPage(0, 'a', { piece: floatingT })];
        const input = importInput(pages, 0, 'OO');
        pages[0] = { ...pages[0], piece: { ...floatingT, coordinate: { x: 5, y: 18 } } };

        expect(buildPcFinderImport({ ...input, pages })).toEqual({ ok: false, reason: 'changed' });
    });

    test('refuses on another page and under another rotation system', () => {
        const pages = [keyPage(0, 'a'), keyPage(1, 'b')];
        const input = importInput(pages, 0, 'OO');

        expect(buildPcFinderImport({ ...input, currentIndex: 1 })).toEqual({ ok: false, reason: 'changed' });
        expect(buildPcFinderImport({ ...input, rotationSystem: 'srsPlus' })).toEqual({ ok: false, reason: 'changed' });
    });

    test('a typed queue and hold do not depend on the page queue, a page hold does', () => {
        const pages = [keyPage(0, '#Q=[I](O)O', { flags: { ...FLAGS, quiz: true } })];
        const withPageHold = importInput(pages, 0, 'OO');
        expect(withPageHold.origin.includesPageQueue).toBe(true);

        const typed = planInput(pages, 0, '[](O)O');
        const origin = buildPcFinderOrigin(resolvePcFinderPlan(typed), typed)!;
        expect(origin.includesPageQueue).toBe(false);

        const changed = [keyPage(0, '#Q=[T](O)O', { flags: { ...FLAGS, quiz: true } })];
        expect(buildPcFinderImport({ ...withPageHold, pages: changed })).toEqual({ ok: false, reason: 'changed' });
        expect(buildPcFinderImport({ ...withPageHold, origin, pages: changed }).ok).toBe(true);
    });
});

describe('buildPcFinderImport with Tree on', () => {
    // a -> (b, c): page 2 is the second branch of page 0 and takes its board and comment from it
    const branched = () => {
        const pages = [keyPage(0, 'a'), keyPage(1, 'b'), refPage(2, 0, { piece: lockedL })];
        const tree = {
            enabled: true,
            rootId: 'v',
            activeNodeId: 'b' as string | null,
            nodes: [
                { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
                { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b', 'c'] },
                { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
                { id: 'c', parentId: 'a', pageIndex: 2, childrenIds: [] },
            ],
        };
        return { pages, tree };
    };

    const twoSolutions = (pages: Page[], index: number, tree: any) => {
        const first = importInput(pages, index, 'OO', tree);
        const second = solve(pages, index, 'II', tree);
        expect(first.solutions).toHaveLength(1);
        expect(second.solutions).toHaveLength(1);
        return { ...first, solutions: [first.solutions[0], second.solutions[0]] };
    };

    test('adds every solution as a chain under the origin node, in DFS order', () => {
        const { pages, tree } = branched();
        const before = pages.map((_, index) => effectiveOf(pages, index));

        const result = buildPcFinderImport(twoSolutions(pages, 1, tree));

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(7);
        const serialized = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 1 as const };
        expect(flattenTreeToPageIndices(serialized).filter(index => 0 <= index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        const origin = next.tree.nodes.find((node: any) => node.id === 'b');
        expect(origin.childrenIds).toHaveLength(2);
        const [firstChain, secondChain] = origin.childrenIds
            .map((id: string) => next.tree.nodes.find((node: any) => node.id === id));
        expect(firstChain.pageIndex).toBe(2);
        expect(firstChain.childrenIds).toHaveLength(1);
        expect(secondChain.pageIndex).toBe(4);
        // The first solution's first page is opened, and the node agrees with the page index
        expect(next.currentIndex).toBe(2);
        expect(next.tree.activeNodeId).toBe(firstChain.id);
        expect(next.pages[2].comment.text).toBe('#Q=[](O)O');
        expect(next.pages[4].comment.text).toBe('#Q=[](I)I');
        // The other branch moved behind the imported pages and still shows what it showed
        expect(next.tree.nodes.find((node: any) => node.id === 'c').pageIndex).toBe(6);
        expect(effectiveOf(next.pages, 0)).toEqual(before[0]);
        expect(effectiveOf(next.pages, 1)).toEqual(before[1]);
        expect(effectiveOf(next.pages, 6)).toEqual(before[2]);
        expect(next.pages[6].piece).toEqual(lockedL);
    });

    test('keeps another branch that refers to the origin when the order does not change', () => {
        const { pages, tree } = branched();
        const before = pages.map((_, index) => effectiveOf(pages, index));

        // Origin a: the new chains come after its existing children, so no page moves
        const result = buildPcFinderImport(twoSolutions(pages, 0, { ...tree, activeNodeId: 'a' }));

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(7);
        [0, 1, 2].forEach(index => expect(effectiveOf(next.pages, index)).toEqual(before[index]));
        expect(next.currentIndex).toBe(3);
    });

    test('removes a floating origin piece without changing a branch that referred to the origin', () => {
        const { tree } = branched();
        const pages = [keyPage(0, 'a', { piece: floatingT }), keyPage(1, 'b'), refPage(2, 0)];
        const before = pages.map((_, index) => effectiveOf(pages, index));

        const result = buildPcFinderImport(importInput(pages, 0, 'OO', { ...tree, activeNodeId: 'a' }));

        expect(result.ok).toBe(true);
        const next = result.candidate.pages;
        expect(next[0].piece).toBeUndefined();
        [0, 1, 2].forEach(index => expect(effectiveOf(next, index)).toEqual(before[index]));
    });

    test('settles a stale quiz flag before normalising', () => {
        const { tree } = branched();
        const pages = [keyPage(0, 'a'), keyPage(1, '#Q=[](L)T'), refPage(2, 1, { field: { ref: 0 } })];
        const before = pages.map((_, index) => effectiveOf(pages, index));

        const result = buildPcFinderImport(twoSolutions(pages, 1, tree));

        expect(result.ok).toBe(true);
        expect(effectiveOf(result.candidate.pages, 6)).toEqual(before[2]);
    });

    test('creates the tree when Tree mode is on without nodes', () => {
        const pages = [keyPage(0, 'a')];
        const tree = { enabled: true, nodes: [], rootId: null, activeNodeId: null };

        const result = buildPcFinderImport(importInput(pages, 0, 'OO', tree));

        expect(result.ok).toBe(true);
        expect(result.candidate.tree.nodes.filter((node: any) => 0 <= node.pageIndex)).toHaveLength(3);
    });

    test('refuses when the tree data would exceed the comment limit', () => {
        const count = 400;
        const pages = [keyPage(0, 'a')];
        for (let index = 1; index < count; index += 1) {
            pages.push(refPage(index, 0));
        }
        const tree = { ...chainTree(count, true), activeNodeId: `n${count - 1}` };

        const result = buildPcFinderImport(importInput(pages, count - 1, 'OO', tree));

        expect(result).toEqual({ ok: false, reason: 'treeLimit' });
    });

    test('refuses when the larger tree would push the first page INPUT state out of the autosave', () => {
        const context = createDefaultInputReplayContext(
            { b2bChain: 0, renChain: 0, pieces: 0, lines: 0, perfectClears: 0 }, 1,
        );
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        const withComment = (length: number) => [
            keyPage(0, 'x'.repeat(length), { internal: { inputReplayContext: context } }),
        ];
        const stored = { nodes: tree.nodes, rootId: tree.rootId, version: 1 as const };
        const fits = (length: number) => embedInputSnapshotsInPages(
            withComment(length), { rotationSystem: 'srs', tree: stored },
        ).skipped.length === 0;
        // The longest first comment whose INPUT state the autosave still keeps before the import
        let low = 0;
        let high = 4096;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (fits(middle)) {
                low = middle;
            } else {
                high = middle - 1;
            }
        }
        expect(fits(low)).toBe(true);

        expect(buildPcFinderImport(importInput(withComment(low), 0, 'OO', tree)))
            .toEqual({ ok: false, reason: 'inputSnapshot' });
        expect(buildPcFinderImport(importInput(withComment(low - 200), 0, 'OO', tree)).ok).toBe(true);
    });
});

describe('importPcFinderSolutions', () => {
    const createState = (
        pages: Page[], queueText: string, tree: any = NO_TREE, selected = 1, includeSteps = true,
    ): any => {
        const { origin, solutions } = solve(pages, 0, queueText, tree);
        const pcFinder: PcFinderState = {
            ...initialPcFinderState,
            ui: { ...initialPcFinderState.ui, importIncludeSteps: includeSteps },
            run: {
                ...idlePcFinderRun(1),
                origin,
                solutions,
                status: 'done',
                total: 1,
                success: 1,
                rateFinal: true,
                enumeration: 'complete',
                selectMode: 'individual',
                selectedIds: solutions.slice(0, selected).map(solution => solution.id),
            },
        };
        return {
            pcFinder,
            fumen: { pages, currentIndex: 0, maxPage: pages.length, guideLineColor: true },
            mode: { screen: Screens.Editor, rotationSystem: 'srs', pageRotationLimit: 0 },
            modal: { pcFinder: true },
            tree: {
                ...tree, viewMode: 0, dragState: {}, scale: 1, grayAfterLineClear: false, operationScope: 'node',
            },
            coldClear: { isRunning: false },
            replay: { analysis: { status: 'idle' } },
            events: { inferences: [] },
            history: { undoCount: 0, redoCount: 0 },
        };
    };

    const run = (state: any): any => {
        const result = pcFinderImportActions.importPcFinderSolutions()(state);
        return result === undefined ? state : { ...state, ...result };
    };

    const viaHistory = (state: any, step: any): any => ({
        ...state,
        ...mementoActions.loadPagesViaHistory({ ...step, undoCount: 0, redoCount: 0 })(state),
    });

    beforeEach(() => {
        (global as any).__tasks.length = 0;
        (global as any).__registeredWith.length = 0;
        mockShowToast.mockClear();
        mockSettle.commitCommentText = () => undefined;
    });

    test('commits once, closes the modal and can be undone and redone in one step', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const before = pages.map((_, index) => effectiveOf(pages, index));
        const state = createState(pages, 'OO');

        const after = run(state);

        expect(after.fumen.pages).toHaveLength(4);
        expect(after.fumen.maxPage).toBe(4);
        expect(after.fumen.currentIndex).toBe(1);
        expect(after.modal.pcFinder).toBe(false);
        expect(after.pcFinder.run.solutions).toHaveLength(1);
        const tasks = (global as any).__tasks;
        expect(tasks).toHaveLength(1);
        expect(tasks[0].standalone).toBe(true);
        // The autosave is scheduled from the state the task is registered with
        expect((global as any).__registeredWith[0].fumen.pages).toHaveLength(4);
        expect(mockShowToast).toHaveBeenCalledTimes(1);

        const undone = viaHistory(after, tasks[0].revert(after.fumen.pages));
        expect(undone.fumen.pages).toHaveLength(2);
        expect(undone.fumen.currentIndex).toBe(0);
        const restored = undone.fumen.pages.map((_: Page, index: number) => effectiveOf(undone.fumen.pages, index));
        expect(restored).toEqual(before);
        expect(undone.fumen.pages[1].field.ref).toBe(0);
        expect(undone.tree.enabled).toBe(false);

        const redone = viaHistory(undone, tasks[0].replay(undone.fumen.pages));
        expect(redone.fumen.pages).toHaveLength(4);
        expect(redone.fumen.currentIndex).toBe(1);
        expect(effectiveOf(redone.fumen.pages, 3)).toEqual(before[1]);
    });

    test('undo gives a removed origin piece back', () => {
        const pages = [keyPage(0, 'a', { piece: floatingT }), refPage(1, 0)];
        const after = run(createState(pages, 'OO'));
        expect(after.fumen.pages[0].piece).toBeUndefined();

        const task = (global as any).__tasks[0];
        const undone = viaHistory(after, task.revert(after.fumen.pages));

        expect(undone.fumen.pages[0].piece).toEqual(floatingT);
        expect(undone.fumen.pages).toHaveLength(2);
    });

    test('undo and redo keep the nodes of a tree that is switched off', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const state = createState(pages, 'OO', chainTree(2, false));

        const after = run(state);
        expect(after.tree.enabled).toBe(false);
        expect(after.tree.nodes.filter((node: any) => 0 <= node.pageIndex)).toHaveLength(4);

        const task = (global as any).__tasks[0];
        const undone = viaHistory(after, task.revert(after.fumen.pages));
        expect(undone.tree.enabled).toBe(false);
        expect(undone.tree.nodes).toEqual(state.tree.nodes);

        const redone = viaHistory(undone, task.replay(undone.fumen.pages));
        expect(redone.tree.enabled).toBe(false);
        expect(redone.tree.nodes).toEqual(after.tree.nodes);
        expect(redone.tree.activeNodeId).toBe(after.tree.activeNodeId);
    });

    test('with Tree on, undo and redo restore the tree together with the pages', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const state = createState(pages, 'OO', { ...chainTree(2, true), activeNodeId: 'n0' });

        const after = run(state);
        expect(after.fumen.pages).toHaveLength(4);
        const opened = after.tree.nodes.find((node: any) => node.id === after.tree.activeNodeId);
        expect(opened.pageIndex).toBe(after.fumen.currentIndex);
        expect(opened.parentId).toBe('n0');

        const task = (global as any).__tasks[0];
        expect(task.standalone).toBe(true);
        const undone = viaHistory(after, task.revert(after.fumen.pages));
        expect(undone.fumen.pages).toHaveLength(2);
        expect(undone.tree.enabled).toBe(true);
        expect(undone.tree.nodes).toHaveLength(3);

        const redone = viaHistory(undone, task.replay(undone.fumen.pages));
        expect(redone.fumen.pages).toHaveLength(4);
        expect(redone.tree.nodes).toHaveLength(5);
        expect(redone.fumen.currentIndex).toBe(after.fumen.currentIndex);
    });

    test('with Tree on, undo and redo keep the first comment exactly as it was', () => {
        const pages = [keyPage(0, 'note  '), refPage(1, 0, { piece: lockedL })];
        const state = createState(pages, 'OO', { ...chainTree(2, true), activeNodeId: 'n0' });

        const after = run(state);
        expect(after.fumen.pages[0].comment.text).toBe('note  ');

        const task = (global as any).__tasks[0];
        const undone = viaHistory(after, task.revert(after.fumen.pages));
        expect(undone.fumen.pages[0].comment.text).toBe('note  ');
        expect(undone.tree.nodes).toEqual(state.tree.nodes);

        const redone = viaHistory(undone, task.replay(undone.fumen.pages));
        expect(redone.fumen.pages[0].comment.text).toBe('note  ');
        expect(redone.tree.nodes).toEqual(after.tree.nodes);
        expect(redone.tree.activeNodeId).toBe(after.tree.activeNodeId);
    });

    test('undo with Tree switched on but no nodes yet leaves a tree with a virtual root', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const state = createState(pages, 'OO', { enabled: true, nodes: [], rootId: null, activeNodeId: null });

        const after = run(state);
        const task = (global as any).__tasks[0];
        const undone = viaHistory(after, task.revert(after.fumen.pages));

        expect(undone.fumen.pages).toHaveLength(2);
        expect(undone.tree.enabled).toBe(true);
        expect(undone.tree.rootId).not.toBeNull();
        expect(undone.tree.nodes.find((node: any) => node.id === undone.tree.rootId).pageIndex).toBe(-1);
        expect(undone.tree.nodes.filter((node: any) => 0 <= node.pageIndex)).toHaveLength(2);
        const active = undone.tree.nodes.find((node: any) => node.id === undone.tree.activeNodeId);
        expect(active.pageIndex).toBe(0);
    });

    test('forgets the rotation evidence and the last INPUT placement of the origin piece', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const base = createState(pages, 'OO');
        const state = {
            ...base,
            events: { ...base.events, lastPieceManipulation: { kind: 'rotate' }, lastInputPlacement: { index: 0 } },
        };

        const after = run(state);

        expect(after.events.lastPieceManipulation).toBeUndefined();
        expect(after.events.lastInputPlacement).toBeUndefined();
        expect(after.events.inferences).toEqual([]);
    });

    test('drops a SPAWN mino pick that was waiting on the origin page', () => {
        const pages = [keyPage(0, 'a'), refPage(1, 0, { piece: lockedL })];
        const state = { ...createState(pages, 'OO'), editorUi: { pickArmed: true } };

        const after = run(state);

        expect(after.fumen.currentIndex).toBe(1);
        expect(after.editorUi.pickArmed).toBe(false);
    });

    test('existing pages survive the save path unchanged', async () => {
        const pages = [
            keyPage(0, 'a'),
            refPage(1, 0, { piece: lockedL }),
            refPage(2, 0, { comment: { text: 'own' } }),
        ];
        // Encoding bakes each page's commands into its board, so compare the boards after commands
        const commandField = (list: Page[], index: number) => (
            new Pages(list).getField(index, PageFieldOperation.Command).toPlayFieldPieces().join('')
        );
        const before = pages.map((_, index) => ({
            field: commandField(pages, index), comment: resolvePageCommentText(pages, index),
        }));

        for (const tree of [NO_TREE, { ...chainTree(3, true), activeNodeId: 'n0' }]) {
            (global as any).__tasks.length = 0;
            const after = run(createState(pages.map(page => ({ ...page })), 'OO', tree));
            expect(after.fumen.pages).toHaveLength(5);

            const decoded = await decode(`v115@${await encode(toPagesForStorage(after))}`);
            const restored = extractInputSnapshotsFromPages(extractTreeFromPages(decoded).cleanedPages).pages;
            expect(restored).toHaveLength(5);
            // Tree off inserts after the origin; Tree on puts the new branch behind the existing chain
            const mapping = tree.enabled ? [0, 1, 2] : [0, 3, 4];
            mapping.forEach((index, oldIndex) => {
                expect(commandField(restored, index)).toBe(before[oldIndex].field);
                expect(resolvePageCommentText(restored, index)).toBe(before[oldIndex].comment);
            });
        }
    });

    test('settles the edit in progress before checking the origin, and keeps it when refused', () => {
        const pages = [keyPage(0, '#Q=[](O)O', { flags: { ...FLAGS, quiz: true } })];
        const state = createState(pages, '');
        expect(state.pcFinder.run.origin.inputKind).toBe('page');
        // The comment being typed replaces the queue the search was run for
        const edited = [keyPage(0, '#Q=[](I)I', { flags: { ...FLAGS, quiz: true } })];
        mockSettle.commitCommentText = (current: any) => ({ fumen: { ...current.fumen, pages: edited } });

        const after = run(state);

        expect(after.fumen.pages).toBe(edited);
        expect((global as any).__tasks).toHaveLength(0);
        expect(after.modal.pcFinder).toBe(true);
        expect(after.pcFinder.run.solutions).toHaveLength(1);
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('the import task does not undo an edit that was settled first', () => {
        const pages = [keyPage(0, 'a')];
        const state = createState(pages, 'OO');
        const edited = [keyPage(0, 'typed')];
        mockSettle.commitCommentText = (current: any) => ({ fumen: { ...current.fumen, pages: edited } });

        const after = run(state);
        expect(after.fumen.pages).toHaveLength(3);

        const task = (global as any).__tasks[0];
        const undone = viaHistory(after, task.revert(after.fumen.pages));
        expect(undone.fumen.pages).toHaveLength(1);
        expect(undone.fumen.pages[0].comment.text).toBe('typed');
    });

    test('leaves everything as it is when the import is refused', () => {
        const pages = [keyPage(0, 'a')];
        const state = createState(pages, 'OO');
        state.mode.pageRotationLimit = 2;

        expect(pcFinderImportActions.importPcFinderSolutions()(state)).toBeUndefined();
        expect((global as any).__tasks).toHaveLength(0);
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('does not import while an AI is running, a search is running or nothing is selected', () => {
        const pages = [keyPage(0, 'a')];
        const state = createState(pages, 'OO');

        const aiRunning = { ...state, coldClear: { isRunning: true } };
        expect(pcFinderImportBlock(aiRunning)).toBe('ai');
        expect(pcFinderImportActions.importPcFinderSolutions()(aiRunning)).toBeUndefined();
        expect(mockShowToast).toHaveBeenCalledTimes(1);

        const analysing = { ...state, replay: { analysis: { status: 'running' } } };
        expect(pcFinderImportBlock(analysing)).toBe('ai');

        const withRun = (run: any) => ({
            ...state, pcFinder: { ...state.pcFinder, run: { ...state.pcFinder.run, ...run } },
        });
        const searching = withRun({ status: 'running' });
        expect(pcFinderImportBlock(searching)).toBe('running');
        expect(pcFinderImportActions.importPcFinderSolutions()(searching)).toBeUndefined();

        const unselected = withRun({ selectedIds: [] });
        expect(pcFinderImportBlock(unselected)).toBe('noSelection');
        expect(pcFinderImportBlock(state)).toBeNull();

        const moved = {
            ...state,
            fumen: { ...state.fumen, pages: [keyPage(0, 'a'), keyPage(1, 'b')], currentIndex: 1 },
        };
        expect(pcFinderImportBlock(moved)).toBe('originChanged');
        expect(pcFinderImportActions.importPcFinderSolutions()(moved)).toBeUndefined();
        expect((global as any).__tasks).toHaveLength(0);
    });

    test('undoing a load discards a result computed for the other document', () => {
        const pages = [keyPage(0, 'a')];
        const state = createState(pages, 'OO');

        const kept = viaHistory(state, { pages, index: 0 });
        expect(kept.pcFinder.run.status).toBe('done');

        const replaced = viaHistory(state, { pages, index: 0, documentReplaced: true });
        expect(replaced.pcFinder.run.status).toBe('idle');
        expect(replaced.pcFinder.run.solutions).toHaveLength(0);
        expect(replaced.pcFinder.run.runId).toBe(state.pcFinder.run.runId + 1);
    });

    const flush = () => new Promise(resolve => setTimeout(resolve, 0));
    const pagesOfUrl = (url: string) => decode(decodeURIComponent(url.split('#?d=')[1]));

    test('shares the starting board and the selected solutions, also while an AI is running', async () => {
        const pages = [keyPage(0, 'a')];
        const state = { ...createState(pages, 'OO'), coldClear: { isRunning: true } };
        const tab = { location: { href: '' }, close: jest.fn() };
        const open = jest.spyOn(window, 'open').mockReturnValue(tab as any);
        mockCopyText.mockResolvedValue(true);
        try {
            pcFinderImportActions.sharePcFinderSolutions({ mode: 'open' })(state);
            expect(open).toHaveBeenCalledWith('', '_blank');
            pcFinderImportActions.sharePcFinderSolutions({ mode: 'copy' })(state);
            await flush();
            const opened = await pagesOfUrl(tab.location.href);
            // The board the search started from with the rate, then the selected solution's steps
            const run = state.pcFinder.run;
            expect(opened).toHaveLength(1 + run.solutions[0].steps.length);
            expect(opened[0].comment.text).toBe(run.origin.inputKind === 'pattern' ? 'PC 100.00%' : 'PC');
            expect(await pagesOfUrl(mockCopyText.mock.calls[0][0])).toHaveLength(opened.length);
            expect((global as any).__tasks).toHaveLength(0);
            expect(state.fumen.pages).toHaveLength(1);
        } finally {
            open.mockRestore();
        }
    });

    test('a blocked tab is reported', async () => {
        const state = createState([keyPage(0, 'a')], 'OO');
        const open = jest.spyOn(window, 'open').mockReturnValue(null);
        try {
            pcFinderImportActions.sharePcFinderSolutions({ mode: 'open' })(state);
            await flush();
            expect(open).toHaveBeenCalledTimes(2);
            expect(mockShowToast).toHaveBeenCalledTimes(1);
        } finally {
            open.mockRestore();
        }
    });
});

describe('buildPcFinderImport of a spin', () => {
    test('the imported T-spin page keeps its rotation, and INPUT counts a TSD there', () => {
        // A T-spin double slot under an overhang at column 1, then four cells for an I
        const field = new Field({});
        const rows = [1023 & ~(1 << 2), 1023 & ~(7 << 1), 1023 & ~(15 << 2)];
        rows.forEach((row, y) => {
            for (let x = 0; x < 10; x += 1) {
                if ((row >> x) & 1) {
                    field.setToPlayField(x + y * 10, Piece.Gray);
                }
            }
        });
        const pages: Page[] = [{ index: 0, field: { obj: field }, comment: { text: 'start' }, flags: { ...FLAGS } }];
        const input: PcFinderPlanInput = {
            ...planInput(pages, 0, 'TI'),
            options: { ...defaultPcFinderOptions, lines: 3, condition: 'tspin', tspinLines: 2, tspinMini: false },
        };
        const plan = resolvePcFinderPlan(input);
        const origin = buildPcFinderOrigin(plan, input)!;
        const request = buildPcFinderRequest(plan, origin, 1, 2000000)!;
        expect(request.condition).toEqual({ kind: 'tspin', lines: 2, mini: false });
        const solutions: PcFinderSolution[] = [];
        runPcFinderSearch(request, {
            now: () => 0,
            post: (response: PcFinderResponse) => {
                if (response.type !== 'error') {
                    solutions.push(...response.newSolutions);
                }
            },
        });
        expect(solutions.length).toBeGreaterThan(0);

        const result = buildPcFinderImport({
            pages, origin, solutions: [solutions[0]], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: true,
        });

        expect(result.ok).toBe(true);
        const next: Page[] = result.candidate.pages;
        const tIndex = next.findIndex(page => page.piece !== undefined && page.piece.type === Piece.T);
        expect(next[tIndex].comment.text).toMatch(/^inputRotation=/);
        // The page after it shows what INPUT counted for the T
        // tslint:disable-next-line:no-var-requires
        const { computeInputStats } = require('../../lib/input_stats');
        const stats = computeInputStats(next, tIndex + 1, 'srs');
        expect(stats.lastAction).toMatchObject({ clearedLines: 2, spin: 'full', piece: Piece.T });
        expect(stats.b2bChain).toBe(1);
    });
});

describe('buildPcFinderImport result-only default (includeSteps omitted / false)', () => {
    test('inserts a single completed PC page with Tree off and opens it', () => {
        const pages = [keyPage(0, '#Q=[](O)O', { flags: { ...FLAGS, quiz: true } })];
        const snapshot = effectiveOf(pages, 0);
        const { origin, solutions } = solve(pages, 0, 'OO');

        const result = buildPcFinderImport({
            pages, origin, solutions, currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs', pageRotationLimit: 0,
        });

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(2);
        expect(next.currentIndex).toBe(1);
        expect(effectiveOf(next.pages, 0)).toEqual(snapshot);
        expect(next.pages[1].piece).toBeUndefined();
        expect(next.pages[1].comment.text).toBe('');
        expect(next.pages[1].flags.quiz).toBe(false);
        expect(next.pages[1].flags.lock).toBe(true);
        // The completed diagram has rows 0-1 completely filled and clears to an empty board on All
        const beforeLock = new Pages(next.pages).getField(1, PageFieldOperation.Command);
        expect(beforeLock.get(0, 0)).toBe(Piece.O);
        expect(new Pages(next.pages).getField(1, PageFieldOperation.All).equals(new Field({}))).toBe(true);
    });

    test('adds one leaf node per solution under the origin with Tree on', () => {
        const pages = [keyPage(0, 'start')];
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        const first = solve(pages, 0, 'OO', tree);
        const second = solve(pages, 0, 'II', tree);

        const result = buildPcFinderImport({
            pages,
            tree,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
        });

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(3);
        const originNode = next.tree.nodes.find((node: any) => node.id === 'n0');
        expect(originNode.childrenIds).toHaveLength(2);
        originNode.childrenIds.forEach((childId: string) => {
            const child = next.tree.nodes.find((node: any) => node.id === childId);
            expect(child.childrenIds).toEqual([]);
        });
    });

    test('importPcFinderSolutions uses result-only by default when importIncludeSteps is false', () => {
        const pages = [keyPage(0, 'a')];
        const { origin, solutions } = solve(pages, 0, 'OO');
        const state: any = {
            pcFinder: {
                ...initialPcFinderState,
                run: {
                    ...idlePcFinderRun(1),
                    origin,
                    solutions,
                    status: 'done',
                    total: 1,
                    success: 1,
                    rateFinal: true,
                    enumeration: 'complete',
                    selectMode: 'individual',
                    selectedIds: [solutions[0].id],
                },
            },
            fumen: { pages, currentIndex: 0, maxPage: 1, guideLineColor: true },
            mode: { screen: Screens.Editor, rotationSystem: 'srs', pageRotationLimit: 0 },
            modal: { pcFinder: true },
            tree: {
                ...NO_TREE, viewMode: 0, dragState: {}, scale: 1, grayAfterLineClear: false, operationScope: 'node',
            },
            coldClear: { isRunning: false },
            replay: { analysis: { status: 'idle' } },
            events: { inferences: [] },
            history: { undoCount: 0, redoCount: 0 },
        };

        const after = { ...state, ...pcFinderImportActions.importPcFinderSolutions()(state) };
        expect(after.fumen.pages).toHaveLength(2);
        expect(after.fumen.currentIndex).toBe(1);
        expect(after.fumen.pages[1].piece).toBeUndefined();
    });

    test('lines up result-only solutions to the right on the same lane when treeLayout is linear', () => {
        const pages = [keyPage(0, 'start')];
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        const first = solve(pages, 0, 'OO', tree);
        const second = solve(pages, 0, 'II', tree);

        const result = buildPcFinderImport({
            pages,
            tree,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: false,
            treeLayout: 'linear',
        });

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(3);
        const serialized = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 2 as const };
        expect(flattenTreeToPageIndices(serialized).filter(index => 0 <= index)).toEqual([0, 1, 2]);
        const originNode = next.tree.nodes.find((node: any) => node.id === 'n0');
        expect(originNode.childrenIds).toHaveLength(1);
        const sol1Node = next.tree.nodes.find((node: any) => node.id === originNode.childrenIds[0]);
        expect(sol1Node.pageIndex).toBe(1);
        expect(sol1Node.childrenIds).toHaveLength(1);
        const sol2Node = next.tree.nodes.find((node: any) => node.id === sol1Node.childrenIds[0]);
        expect(sol2Node.pageIndex).toBe(2);
        expect(sol2Node.childrenIds).toEqual([]);
        expect(next.currentIndex).toBe(1);
        expect(next.tree.activeNodeId).toBe(sol1Node.id);

        const layout = calculateTreeLayout(serialized);
        expect(layout.positions.get('n0')).toEqual({ x: 0, y: 0 });
        expect(layout.positions.get(sol1Node.id)).toEqual({ x: 1, y: 0 });
        expect(layout.positions.get(sol2Node.id)).toEqual({ x: 2, y: 0 });
        expect(layout.maxLane).toBe(0);
    });

    test('linear layout keeps an existing child intact and chains solutions on a shared branch lane', () => {
        const pages = [keyPage(0, 'start'), refPage(1, 0, { piece: lockedL })];
        const tree = { ...chainTree(2, true), activeNodeId: 'n0' };
        const first = solve(pages, 0, 'OO', tree);
        const second = solve(pages, 0, 'II', tree);

        const result = buildPcFinderImport({
            pages,
            tree,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: false,
            treeLayout: 'linear',
        });

        expect(result.ok).toBe(true);
        const next = result.candidate;
        expect(next.pages).toHaveLength(4);
        const serialized = { nodes: next.tree.nodes, rootId: next.tree.rootId, version: 2 as const };
        const originNode = next.tree.nodes.find((node: any) => node.id === 'n0');
        // Existing child stays first on lane 0; solutions start on lane 1 and chain rightward
        expect(originNode.childrenIds).toHaveLength(2);
        expect(originNode.childrenIds[0]).toBe('n1');
        const sol1Node = next.tree.nodes.find((node: any) => node.id === originNode.childrenIds[1]);
        expect(sol1Node.childrenIds).toHaveLength(1);
        const sol2Node = next.tree.nodes.find((node: any) => node.id === sol1Node.childrenIds[0]);
        expect(sol2Node.childrenIds).toEqual([]);

        const layout = calculateTreeLayout(serialized);
        expect(layout.positions.get('n0')).toEqual({ x: 0, y: 0 });
        expect(layout.positions.get('n1')).toEqual({ x: 1, y: 0 });
        expect(layout.positions.get(sol1Node.id)).toEqual({ x: 1, y: 1 });
        expect(layout.positions.get(sol2Node.id)).toEqual({ x: 2, y: 1 });
        expect(layout.maxLane).toBe(1);
    });

    test('a share holds only the board the search started from and the solutions', () => {
        const pages = [keyPage(0, 'start'), refPage(1, 0, { piece: lockedL })];
        const first = solve(pages, 0, 'OO');
        const second = solve(pages, 0, 'II');
        const input = {
            pages,
            tree: NO_TREE,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: false,
            treeLayout: 'linear',
            summary: 'PC 50.00%',
        };

        // Without the tree the results follow the first page one after another
        const flat = buildPcFinderShare(input);
        expect(flat.ok).toBe(true);
        expect(flat.candidate.tree.enabled).toBe(false);
        expect(flat.candidate.pages).toHaveLength(3);
        const [base] = flat.candidate.pages;
        expect(base.comment.text).toBe('PC 50.00%');
        expect(base.piece).toBeUndefined();
        expect(base.field.obj.equals(board())).toBe(true);
        expect(flat.candidate.pages.some((page: Page) => page.comment.text === 'start')).toBe(false);

        // With the tree they line up under it, or branch from it
        const tree = { enabled: true, nodes: [], rootId: null, activeNodeId: null };
        const treeOrigin = solve(pages, 0, 'OO', tree).origin;
        const laneOf = (treeLayout: string) => {
            const result = buildPcFinderShare({ ...input, tree, treeLayout, origin: treeOrigin });
            expect(result.ok).toBe(true);
            expect(result.candidate.pages).toHaveLength(3);
            const nodes = result.candidate.tree.nodes;
            return nodes.find((node: any) => node.pageIndex === 0).childrenIds.length;
        };
        expect(laneOf('linear')).toBe(1);
        expect(laneOf('branch')).toBe(2);
    });

    test('treeLayout linear is ignored when includeSteps is true', () => {
        const pages = [keyPage(0, 'start')];
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        const first = solve(pages, 0, 'OO', tree);
        const second = solve(pages, 0, 'II', tree);

        const result = buildPcFinderImport({
            pages,
            tree,
            origin: first.origin,
            solutions: [first.solutions[0], second.solutions[0]],
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: true,
            treeLayout: 'linear',
        });

        expect(result.ok).toBe(true);
        const originNode = result.candidate.tree.nodes.find((node: any) => node.id === 'n0');
        expect(originNode.childrenIds).toHaveLength(2);
    });

    test('importPcFinderSolutions uses linear layout when importLinearLane is true and undoes cleanly', () => {
        const pages = [keyPage(0, 'start')];
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        const first = solve(pages, 0, 'OO', tree);
        const second = solve(pages, 0, 'II', tree);
        const solutions = [first.solutions[0], second.solutions[0]];
        const state: any = {
            pcFinder: {
                ...initialPcFinderState,
                ui: { ...initialPcFinderState.ui, importIncludeSteps: false, importAsBranches: false },
                run: {
                    ...idlePcFinderRun(1),
                    solutions,
                    origin: first.origin,
                    status: 'done',
                    total: 1,
                    success: 1,
                    rateFinal: true,
                    enumeration: 'complete',
                    selectMode: 'individual',
                    selectedIds: solutions.map(s => s.id),
                },
            },
            fumen: { pages, currentIndex: 0, maxPage: 1, guideLineColor: true },
            mode: { screen: Screens.Editor, rotationSystem: 'srs', pageRotationLimit: 0 },
            modal: { pcFinder: true },
            tree: {
                ...tree, viewMode: 0, dragState: {}, scale: 1, grayAfterLineClear: false, operationScope: 'node',
            },
            coldClear: { isRunning: false },
            replay: { analysis: { status: 'idle' } },
            events: { inferences: [] },
            history: { undoCount: 0, redoCount: 0 },
        };

        (global as any).__tasks.length = 0;
        const after = { ...state, ...pcFinderImportActions.importPcFinderSolutions()(state) };
        expect(after.fumen.pages).toHaveLength(3);
        const originNode = after.tree.nodes.find((node: any) => node.id === 'n0');
        expect(originNode.childrenIds).toHaveLength(1);
        const sol1Node = after.tree.nodes.find((node: any) => node.id === originNode.childrenIds[0]);
        expect(sol1Node.childrenIds).toHaveLength(1);

        const task = (global as any).__tasks[0];
        const undone = {
            ...after,
            ...mementoActions.loadPagesViaHistory({
                ...task.revert(after.fumen.pages), undoCount: 0, redoCount: 0,
            })(after),
        };
        expect(undone.fumen.pages).toHaveLength(1);
        expect(undone.tree.nodes).toEqual(tree.nodes);
    });

    test('writes each solution PC % concisely on result-only pages for completed pattern searches', () => {
        const pages = [keyPage(0, 'start')];
        const tree = { ...chainTree(1, true), activeNodeId: 'n0' };
        // [IO],[IO] expands to 4 queues (II, IO, OI, OO): II and OO each clear 1/4 = 25.00%
        const input = planInput(pages, 0, '[IO],[IO]', tree);
        const plan = resolvePcFinderPlan(input);
        const origin = buildPcFinderOrigin(plan, input)!;
        const request = buildPcFinderRequest(plan, origin, 1, 2000000)!;
        const solutions: PcFinderSolution[] = [];
        let queueCounts: { [id: string]: number } | undefined;
        let total = 0;
        runPcFinderSearch(request, {
            now: () => 0,
            post: (response: PcFinderResponse) => {
                if (response.type !== 'error') {
                    solutions.push(...response.newSolutions);
                    total = response.total;
                }
                if (response.type === 'done') {
                    queueCounts = response.queueCounts;
                }
            },
        });
        expect(origin.inputKind).toBe('pattern');
        expect(total).toBe(4);
        expect(solutions).toHaveLength(2);
        expect(queueCounts).toBeDefined();

        // Result-only writes concise PC % on each imported page
        const resultOnly = buildPcFinderImport({
            pages,
            tree,
            origin,
            solutions,
            queueCounts,
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: false,
            totalQueues: total,
        });
        expect(resultOnly.ok).toBe(true);
        expect(resultOnly.candidate.pages[1].comment.text).toBe('PC 25.00%');
        expect(resultOnly.candidate.pages[2].comment.text).toBe('PC 25.00%');
        expect(resultOnly.candidate.pages[1].flags.quiz).toBe(false);

        // Incomplete enumeration (queueCounts omitted) leaves result comment empty
        const withoutCounts = buildPcFinderImport({
            pages,
            tree,
            origin,
            solutions,
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: false,
            totalQueues: total,
        });
        expect(withoutCounts.ok).toBe(true);
        expect(withoutCounts.candidate.pages[1].comment.text).toBe('');

        // Intermediate steps keep #Q=... comments instead of PC %
        const withSteps = buildPcFinderImport({
            pages,
            tree,
            origin,
            solutions,
            queueCounts,
            currentIndex: 0,
            rotationSystem: 'srs',
            pageRotationLimit: 0,
            includeSteps: true,
            totalQueues: total,
        });
        expect(withSteps.ok).toBe(true);
        expect(withSteps.candidate.pages[1].comment.text).toMatch(/^#Q=/);

        // importPcFinderSolutions passes run.queueCounts and run.total through
        const state: any = {
            pcFinder: {
                ...initialPcFinderState,
                ui: { ...initialPcFinderState.ui, importIncludeSteps: false },
                run: {
                    ...idlePcFinderRun(1),
                    origin,
                    solutions,
                    total,
                    queueCounts,
                    status: 'done',
                    success: 2,
                    fail: 2,
                    rateFinal: true,
                    enumeration: 'complete',
                    selectMode: 'individual',
                    selectedIds: solutions.map(s => s.id),
                },
            },
            fumen: { pages, currentIndex: 0, maxPage: 1, guideLineColor: true },
            mode: { screen: Screens.Editor, rotationSystem: 'srs', pageRotationLimit: 0 },
            modal: { pcFinder: true },
            tree: {
                ...tree, viewMode: 0, dragState: {}, scale: 1, grayAfterLineClear: false, operationScope: 'node',
            },
            coldClear: { isRunning: false },
            replay: { analysis: { status: 'idle' } },
            events: { inferences: [] },
            history: { undoCount: 0, redoCount: 0 },
        };
        const after = { ...state, ...pcFinderImportActions.importPcFinderSolutions()(state) };
        expect(after.fumen.pages[1].comment.text).toBe('PC 25.00%');
        expect(after.fumen.pages[2].comment.text).toBe('PC 25.00%');
    });
});
