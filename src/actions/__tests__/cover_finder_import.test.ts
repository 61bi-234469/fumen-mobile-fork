/**
 * @jest-environment jsdom
 */
import { Piece, Screens } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import { PageFieldOperation, Pages, resolvePageCommentText } from '../../lib/pages';
import { calculateTreeLayout } from '../../lib/fumen/tree_utils';
import { decode } from '../../lib/fumen/fumen';
import { buildCoverOrigin, buildCoverRequest, CoverPlanInput, resolveCoverPlan } from '../../lib/cover_finder/plan';
import { runCoverSearch } from '../../lib/cover_finder/search';
import {
    applyCoverResponse, CoverRun, defaultCoverFinderOptions, initialCoverFinderInput, initialCoverFinderState,
    startCoverRun,
} from '../../lib/cover_finder/state';
import { CoverResponse } from '../../lib/cover_finder/types';

jest.mock('../../actions', () => {
    const noop = () => () => undefined;
    return {
        actions: {
            registerHistoryTask: ({ task }: any) => (state: any) => {
                (global as any).__tasks.push(task);
                return undefined;
            },
            reopenCurrentPage: noop,
            openPage: ({ index }: any) => (state: any) => ({ fumen: { ...state.fumen, currentIndex: index } }),
            commitRectSelection: noop,
            removeUnsettledItems: noop,
            commitCommentText: noop,
            cancelSpawnMinoPick: noop,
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

// tslint:disable-next-line:no-var-requires
const {
    buildCoverFinderImport, coverFinderImportActions, coverImportBlock, coverResultComment, coverSummaryComment,
} = require('../cover_finder_import');
// tslint:disable-next-line:no-var-requires
const { mementoActions } = require('../memento');

const FLAGS = { lock: false, mirror: false, colorize: true, rise: false, quiz: false };
const NO_TREE = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

// Gray rows lowest first, as bit masks; colored cells as [piece, cells]
const coloredField = (gray: number[], colored: [Piece, number[]][]): Field => {
    const field = new Field({});
    gray.forEach((row, y) => {
        for (let x = 0; x < 10; x += 1) {
            if ((row >> x) & 1) {
                field.setToPlayField(x + y * 10, Piece.Gray);
            }
        }
    });
    for (const [piece, cells] of colored) {
        for (const cell of cells) {
            field.setToPlayField(cell, piece);
        }
    }
    return field;
};

const pageOf = (index: number, field: Field, text = ''): Page => ({
    index, field: { obj: field }, comment: { text }, flags: { ...FLAGS },
});

// Runs the real search for the colored setups of the given page, as the start action would
const solve = (
    pages: Page[], pageIndex: number, queueText: string, tree: any = NO_TREE,
    extra: Partial<CoverPlanInput['input']> = {},
): CoverRun => {
    const input: CoverPlanInput = {
        pages,
        pageIndex,
        tree,
        rotationSystem: 'srs',
        options: defaultCoverFinderOptions,
        input: { ...initialCoverFinderInput, queueText, ...extra },
    };
    const plan = resolveCoverPlan(input);
    expect(plan.error).toBeNull();
    const origin = buildCoverOrigin(plan, input)!;
    const request = buildCoverRequest(plan, origin, 1, 2000000)!;
    let run = startCoverRun(1, origin, plan.total!, 0);
    runCoverSearch(request, {
        now: () => 0,
        post: (response: CoverResponse) => {
            run = applyCoverResponse(run, response, 0);
        },
    });
    return run;
};

const fieldText = (pages: Page[], index: number, operation = PageFieldOperation.None): string => (
    new Pages(pages).getField(index, operation).toPlayFieldPieces().join('')
);

// Two O pieces at the left of two gray rows
// The same setup with one more gray cell on top
const editedPage = (): Page => pageOf(0, coloredField(
    [1008, 1008, 1], [[Piece.O, [0, 1, 10, 11]], [Piece.O, [2, 3, 12, 13]]],
));

const twoOPage = (): Page => pageOf(0, coloredField(
    [1008, 1008], [[Piece.O, [0, 1, 10, 11]], [Piece.O, [2, 3, 12, 13]]],
), 'origin');

describe('buildCoverFinderImport', () => {
    test('imports the representative steps after the page, from the board without colored cells', () => {
        const pages = [twoOPage()];
        const run = solve(pages, 0, 'OO');
        expect(run.status).toBe('done');
        expect(run.unionSuccess).toBe(1);
        const result = buildCoverFinderImport({
            run, pages, selected: [0], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: true, linearLane: false,
        });
        expect(result.ok).toBe(true);
        const next: Page[] = result.candidate.pages;
        expect(next).toHaveLength(3);
        // The origin page keeps what it showed
        expect(fieldText(next, 0)).toBe(fieldText(pages, 0));
        expect(resolvePageCommentText(next, 0)).toBe('origin');
        // The first step starts from the gray rows only
        const gray = coloredField([1008, 1008], []).toPlayFieldPieces().join('');
        expect(fieldText(next, 1)).toBe(gray);
        expect(next.slice(1).every(page => page.piece !== undefined && page.piece.type === Piece.O)).toBe(true);
        expect(result.candidate.currentIndex).toBe(1);
    });

    test('a result-only page carries the rate of a completed pattern search', () => {
        // One O in a 2x2 hole: every queue with an O in its first two draws builds it
        const pages = [pageOf(0, coloredField([1020, 1020], [[Piece.O, [0, 1, 10, 11]]]))];
        const run = solve(pages, 0, '*p7');
        expect(coverResultComment(run, 0)).toMatch(/^Cover \d+\.\d{2}%$/);
        const result = buildCoverFinderImport({
            run, pages, selected: [0], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: false, linearLane: false,
        });
        expect(result.ok).toBe(true);
        const next: Page[] = result.candidate.pages;
        expect(next).toHaveLength(2);
        expect(resolvePageCommentText(next, 1)).toBe(coverResultComment(run, 0));
        // The completed setup: both O pieces on the board, nothing cleared
        expect(fieldText(next, 1, PageFieldOperation.Command)).toBe(fieldText(pages, 0));
        expect(coverResultComment({ ...run, status: 'stopped' }, 0)).toBe('');
        // A conditional run names its condition, in the same words in every language
        const withOptions = (options: object) => ({
            ...run, origin: { ...run.origin!, options: { ...run.origin!.options, ...options } },
        });
        expect(coverResultComment(withOptions({ condition: 'b2b' }), 0)).toMatch(/^Cover \(B2B\) \d+\.\d{2}%$/);
        expect(coverResultComment(withOptions({ condition: 'tspin', tspinLines: 2 }), 0)).toMatch(/^Cover \(TSD\) /);
        expect(coverResultComment(withOptions({ condition: 'tspin', tspinLines: 0 }), 0)).toMatch(/^Cover \(T-Spin\) /);
    });

    test('refuses when the pages changed after the search', () => {
        const pages = [twoOPage()];
        const run = solve(pages, 0, 'OO');
        const edited = [editedPage()];
        expect(buildCoverFinderImport({
            run, pages: edited, selected: [0], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: true, linearLane: false,
        })).toEqual({ ok: false, reason: 'changed' });
    });

    test('the imported T-spin page keeps its rotation, and INPUT counts a TSD there', () => {
        // A T-spin double slot under an overhang at column 1; the T is the whole setup
        const rows = [1023 & ~(1 << 2), 1023 & ~(7 << 1), 1023 & ~(15 << 2)];
        const field = coloredField(rows, [[Piece.T, [2, 11, 12, 13]]]);
        const pages = [pageOf(0, field)];
        const run = solve(pages, 0, 'T');
        expect(run.unionSuccess).toBe(1);
        const result = buildCoverFinderImport({
            run, pages, selected: [0], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: true, linearLane: false,
        });
        expect(result.ok).toBe(true);
        const next: Page[] = result.candidate.pages;
        const tIndex = next.findIndex((page, index) => index > 0 && page.piece !== undefined
            && page.piece.type === Piece.T);
        expect(next[tIndex].comment.text).toMatch(/^inputRotation=/);
        // tslint:disable-next-line:no-var-requires
        const { computeInputStats } = require('../../lib/input_stats');
        const stats = computeInputStats(next, tIndex + 1, 'srs');
        expect(stats.lastAction).toMatchObject({ clearedLines: 2, spin: 'full', piece: Piece.T });
    });

    test('with the tree each selected setup becomes a branch under the origin', () => {
        // One O at either side of a 4x2 hole
        const first = coloredField([1008, 1008], [[Piece.O, [0, 1, 10, 11]]]);
        const second = coloredField([1008, 1008], [[Piece.O, [2, 3, 12, 13]]]);
        const pages = [pageOf(0, first), pageOf(1, second)];
        const tree = {
            enabled: true,
            nodes: [
                { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
                { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b'] },
                { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
            ],
            rootId: 'v',
            activeNodeId: 'a',
        };
        const input: CoverPlanInput = {
            pages, tree, pageIndex: 0, rotationSystem: 'srs', options: defaultCoverFinderOptions,
            input: { ...initialCoverFinderInput, source: 'multiPage', queueText: '*p7' },
        };
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input)!;
        let run = startCoverRun(1, origin, plan.total!, 0);
        runCoverSearch(buildCoverRequest(plan, origin, 1, 2000000)!, {
            now: () => 0, post: (response) => { run = applyCoverResponse(run, response, 0); },
        });
        expect(run.setups.every(setup => setup.representative !== undefined)).toBe(true);
        const result = buildCoverFinderImport({
            run, pages, tree, selected: [1, 0], currentIndex: 0, rotationSystem: 'srs', pageRotationLimit: 0,
            includeSteps: false, linearLane: false,
        });
        expect(result.ok).toBe(true);
        expect(result.candidate.pages).toHaveLength(4);
        const originNode = result.candidate.tree.nodes.find((node: any) => node.pageIndex === 0);
        expect(originNode.childrenIds).toHaveLength(3);
    });

    test('without the tree the selected setups follow the page one after another', () => {
        const first = coloredField([1008, 1008], [[Piece.O, [0, 1, 10, 11]]]);
        const second = coloredField([1008, 1008], [[Piece.O, [2, 3, 12, 13]]]);
        const pages = [pageOf(0, first, 'a'), pageOf(1, second, 'b')];
        const run = solve(pages, 0, '*p7', NO_TREE, { source: 'multiPage' });
        expect(run.setups.every(setup => setup.representative !== undefined)).toBe(true);
        const input = {
            run, pages, tree: NO_TREE, selected: [1, 0], currentIndex: 0, rotationSystem: 'srs',
            pageRotationLimit: 0, linearLane: false,
        };

        const results = buildCoverFinderImport({ ...input, includeSteps: false });
        expect(results.ok).toBe(true);
        const next: Page[] = results.candidate.pages;
        expect(next).toHaveLength(4);
        expect(results.candidate.currentIndex).toBe(1);
        expect(fieldText(next, 0)).toBe(fieldText(pages, 0));
        expect(fieldText(next, 3)).toBe(fieldText(pages, 1));
        expect(resolvePageCommentText(next, 3)).toBe('b');

        // Each setup's steps start from the board without colored cells
        const steps = buildCoverFinderImport({ ...input, includeSteps: true });
        expect(steps.ok).toBe(true);
        const gray = coloredField([1008, 1008], []).toPlayFieldPieces().join('');
        expect(steps.candidate.pages).toHaveLength(4);
        expect(fieldText(steps.candidate.pages, 1)).toBe(gray);
        expect(fieldText(steps.candidate.pages, 2)).toBe(gray);
    });
});

describe('a congruent run', () => {
    // A 4x2 hole in two gray rows, coloured in one colour; its splits (II, OO, JJ, LL) need a piece twice
    const holePage = (): Page => pageOf(0, coloredField([1008, 1008], [[Piece.T, [0, 1, 2, 3, 10, 11, 12, 13]]]));
    const solveShape = (pages: Page[]) => solve(pages, 0, '*,*', NO_TREE, { source: 'congruent' });
    const importOf = (run: CoverRun, pages: Page[], selected: number[]) => buildCoverFinderImport({
        run, pages, selected, currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs', pageRotationLimit: 0,
        includeSteps: true, linearLane: false,
    });

    test('imports a listed setup from the origin targets the worker prepared', () => {
        const pages = [holePage()];
        const run = solveShape(pages);
        expect(run.status).toBe('done');
        expect(run.congruent!.count.kind).toBe('exact');
        expect(run.origin!.targets.length).toBe(run.setups.length);
        const index = run.setups.findIndex(setup => setup.representative !== undefined);
        expect(index).not.toBe(-1);
        const result = importOf(run, pages, [index]);
        expect(result.ok).toBe(true);
        expect(result.candidate.pages).toHaveLength(3);
        // A moved shape is another result
        const moved = [pageOf(0, coloredField([1008 >> 1 | 512, 1008 >> 1 | 512],
            [[Piece.T, [1, 2, 3, 4, 11, 12, 13, 14]]]))];
        expect(importOf(run, moved, [index])).toEqual({ ok: false, reason: 'changed' });
    });

    test('over several pages, imports the setups of any page after the current one', () => {
        const pages = [
            holePage(), pageOf(1, coloredField([1008, 1008], [])),
            pageOf(2, coloredField([1008, 1008], [[Piece.I, [0, 1, 10, 11]]])),
        ];
        const run = solve(pages, 0, '*,*', NO_TREE, { source: 'congruentMultiPage' });
        expect(run.status).toBe('done');
        expect(run.shapes.map(shape => shape.success > 0)).toEqual([true, true]);
        expect(run.unionSuccess).toBeGreaterThan(Math.max(...run.shapes.map(shape => shape.success)));
        const ofPage = (page: number) => run.origin!.targets.findIndex((target, index) => (
            target.label.kind === 'congruent' && target.label.page === page
            && run.setups[index].representative !== undefined
        ));
        const input = {
            run, pages, selected: [ofPage(2), ofPage(0)], currentIndex: 0, tree: NO_TREE, rotationSystem: 'srs',
            pageRotationLimit: 0, includeSteps: false, linearLane: false,
        };
        const result = buildCoverFinderImport(input);
        expect(result.ok).toBe(true);
        const next: Page[] = result.candidate.pages;
        expect(next).toHaveLength(5);
        // The O of page 3, then a split of the hole on page 1; each on the gray rows alone
        const colouredOf = (index: number) => fieldText(next, index, PageFieldOperation.Command)
            .split('').filter(cell => Number(cell) !== Piece.Empty && Number(cell) !== Piece.Gray).length;
        expect([1, 2].map(colouredOf)).toEqual([4, 8]);
        expect(resolvePageCommentText(next, 1)).toBe(coverResultComment(run, ofPage(2)));
        // Another page that changes makes the result stale
        const changed = [pages[0], pages[1], pageOf(2, coloredField([1008, 1008], [[Piece.I, [2, 3, 12, 13]]]))];
        expect(buildCoverFinderImport({ ...input, pages: changed })).toEqual({ ok: false, reason: 'changed' });
    });

    test('refuses picks that the run does not list, and more than the import limit', () => {
        const pages = [holePage()];
        const run = solveShape(pages);
        expect(importOf(run, pages, [run.setups.length])).toEqual({ ok: false, reason: 'invalid' });
        // A run that lists no setups (over the limit, or stopped before the worker prepared them)
        const unlisted = { ...run, setups: [], origin: { ...run.origin!, targets: [] } };
        expect(importOf(unlisted, pages, [0])).toEqual({ ok: false, reason: 'invalid' });
        const index = run.setups.findIndex(setup => setup.representative !== undefined);
        const many = {
            ...run,
            setups: Array.from({ length: 101 }, () => run.setups[index]),
            origin: { ...run.origin!, targets: Array.from({ length: 101 }, () => run.origin!.targets[index]) },
            selected: Array.from({ length: 101 }, (_, i) => i),
            selectMode: 'individual' as const,
        };
        expect(importOf(many, pages, many.selected)).toEqual({ ok: false, reason: 'invalid' });
        const state = {
            coverFinder: { run: many, ui: require('../../lib/cover_finder/state').defaultCoverUiState },
            coldClear: { isRunning: false },
            replay: { analysis: { status: 'idle' } },
            fumen: { pages, currentIndex: 0 },
            tree: NO_TREE,
            mode: { rotationSystem: 'srs' },
        } as any;
        expect(coverImportBlock(state)).toBe('tooMany');
        const unlistedState = {
            ...state,
            coverFinder: { ...state.coverFinder, run: { ...unlisted, selected: [0], selectMode: 'individual' } },
        };
        expect(coverImportBlock(unlistedState)).toBe('noSelection');
    });
});

describe('coverImportBlock', () => {
    const stateOf = (run: CoverRun, pages: Page[], ui = {}) => ({
        coverFinder: { run, ui: { ...require('../../lib/cover_finder/state').defaultCoverUiState, ...ui } },
        coldClear: { isRunning: false },
        replay: { analysis: { status: 'idle' } },
        fumen: { pages, currentIndex: 0 },
        tree: NO_TREE,
        mode: { rotationSystem: 'srs' },
    } as any);

    test('needs a selection, the same origin and no running search', () => {
        const pages = [twoOPage()];
        const run = solve(pages, 0, 'OO');
        // A run imports every listed setup until the individual mode is chosen, which starts with none
        expect(coverImportBlock(stateOf(run, pages))).toBeNull();
        expect(coverImportBlock(stateOf({ ...run, selectMode: 'individual' }, pages))).toBe('noSelection');
        const selected: CoverRun = { ...run, selected: [0], selectMode: 'individual' };
        expect(coverImportBlock(stateOf(selected, pages))).toBeNull();
        expect(coverImportBlock(stateOf({ ...selected, status: 'running' }, pages))).toBe('running');
        const edited = [editedPage()];
        expect(coverImportBlock(stateOf(selected, edited))).toBe('originChanged');
        expect(coverImportBlock(stateOf(selected, pages), true)).toBeNull();
    });
});

describe('importCoverFinderSetups', () => {
    const createState = (run: CoverRun, pages: Page[], ui = {}): any => ({
        coverFinder: {
            ...initialCoverFinderState,
            run: { ...run, selected: [0], selectMode: 'individual' },
            ui: { ...initialCoverFinderState.ui, ...ui },
        },
        fumen: { pages, currentIndex: 0, maxPage: pages.length, guideLineColor: true },
        mode: { screen: Screens.Editor, rotationSystem: 'srs', pageRotationLimit: 0 },
        modal: { coverFinder: true },
        tree: { ...NO_TREE, viewMode: 0, dragState: {}, scale: 1, grayAfterLineClear: false, operationScope: 'node' },
        coldClear: { isRunning: false },
        replay: { analysis: { status: 'idle' } },
        events: { inferences: [] },
        history: { undoCount: 0, redoCount: 0 },
    });

    const viaHistory = (state: any, step: any): any => ({
        ...state,
        ...mementoActions.loadPagesViaHistory({ ...step, undoCount: 0, redoCount: 0 })(state),
    });

    beforeEach(() => {
        (global as any).__tasks.length = 0;
        mockShowToast.mockClear();
    });

    test('commits once, closes the dialog and can be undone and redone in one step', () => {
        const pages = [twoOPage()];
        const state = createState(solve(pages, 0, 'OO'), pages, { importIncludeSteps: true });
        const after = { ...state, ...coverFinderImportActions.importCoverFinderSetups()(state) };
        expect(after.fumen.pages).toHaveLength(3);
        expect(after.modal.coverFinder).toBe(false);
        const tasks = (global as any).__tasks;
        expect(tasks).toHaveLength(1);
        expect(mockShowToast).toHaveBeenCalledTimes(1);

        const undone = viaHistory(after, tasks[0].revert(after.fumen.pages));
        expect(undone.fumen.pages).toHaveLength(1);
        expect(fieldText(undone.fumen.pages, 0)).toBe(fieldText(pages, 0));
        const redone = viaHistory(undone, tasks[0].replay(undone.fumen.pages));
        expect(redone.fumen.pages).toHaveLength(3);
    });

    test('a setup that only fits after a line clear cannot be imported as a diagram', () => {
        const pages = [twoOPage()];
        const run = solve(pages, 0, 'OO');
        const tall = {
            ...run,
            origin: { ...run.origin!, targets: run.origin!.targets.map(t => ({ ...t, canDrawDiagram: false })) },
        };
        const state = createState(tall, pages, { importIncludeSteps: false });
        expect(coverImportBlock(state)).toBe('diagram');
        expect(coverFinderImportActions.importCoverFinderSetups()(state)).toBeUndefined();
        expect((global as any).__tasks).toHaveLength(0);
        // The steps still import: every page shows the board as it is then
        expect(coverImportBlock(createState(tall, pages, { importIncludeSteps: true }))).toBeNull();
        // The whole mode leaves those setups out of a diagram import, so nothing is left here
        const whole = { ...state, coverFinder: { ...state.coverFinder, run: { ...tall, selectMode: 'all' } } };
        expect(coverImportBlock(whole)).toBe('noSelection');
    });

    const flush = () => new Promise(resolve => setTimeout(resolve, 0));
    const pagesOfUrl = (url: string) => decode(decodeURIComponent(url.split('#?d=')[1]));

    test('opens the starting board and the selected setup in a new tab, and leaves this one as it is', async () => {
        const pages = [twoOPage()];
        const state = createState(solve(pages, 0, 'OO'), pages, { importIncludeSteps: true });
        const tab = { location: { href: '' }, close: jest.fn() };
        const open = jest.spyOn(window, 'open').mockReturnValue(tab as any);
        try {
            const result = coverFinderImportActions.shareCoverFinderSetups({ mode: 'open' })(state);
            // The tab is opened during the click, before the URL is known
            expect(open).toHaveBeenCalledWith('', '_blank');
            expect(result === undefined || result.fumen === undefined).toBe(true);
            await flush();
            expect(tab.location.href).toContain('#?d=v115%40');
            const opened = await pagesOfUrl(tab.location.href);
            expect(opened).toHaveLength(3);
            expect(opened[0].comment.text).toBe(coverSummaryComment(state.coverFinder.run));
            expect(opened[0].comment.text).toMatch(/^Cover/);
            expect((global as any).__tasks).toHaveLength(0);
            expect(state.fumen.pages).toHaveLength(1);
        } finally {
            open.mockRestore();
        }
    });

    test('copies the share link of that document', async () => {
        const pages = [twoOPage()];
        const state = createState(solve(pages, 0, 'OO'), pages, { importIncludeSteps: false });
        mockCopyText.mockResolvedValue(true);
        coverFinderImportActions.shareCoverFinderSetups({ mode: 'copy' })(state);
        await flush();
        expect(mockCopyText).toHaveBeenCalledTimes(1);
        expect(await pagesOfUrl(mockCopyText.mock.calls[0][0])).toHaveLength(2);
        expect(mockShowToast).toHaveBeenCalledTimes(1);
    });

    test('shares nothing while a setup cannot be imported', () => {
        const pages = [twoOPage()];
        const run = solve(pages, 0, 'OO');
        const state = createState({ ...run, status: 'running' }, pages);
        const open = jest.spyOn(window, 'open');
        try {
            expect(coverFinderImportActions.shareCoverFinderSetups({ mode: 'open' })(state)).toBeUndefined();
            expect(open).not.toHaveBeenCalled();
        } finally {
            open.mockRestore();
        }
    });
});

describe('linear lane', () => {
    test('result-only setups line up to the right of the origin on one lane', () => {
        const first = coloredField([1008, 1008], [[Piece.O, [0, 1, 10, 11]]]);
        const second = coloredField([1008, 1008], [[Piece.O, [2, 3, 12, 13]]]);
        const pages = [pageOf(0, first), pageOf(1, second)];
        const tree = {
            enabled: true,
            nodes: [
                { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
                { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: [] },
                { id: 'b', parentId: 'v', pageIndex: 1, childrenIds: [] },
            ],
            rootId: 'v',
            activeNodeId: 'a',
        };
        const input: CoverPlanInput = {
            pages, tree, pageIndex: 0, rotationSystem: 'srs', options: defaultCoverFinderOptions,
            input: { ...initialCoverFinderInput, source: 'multiPage', queueText: '*p7' },
        };
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input)!;
        let run = startCoverRun(1, origin, plan.total!, 0);
        runCoverSearch(buildCoverRequest(plan, origin, 1, 2000000)!, {
            now: () => 0, post: (response) => { run = applyCoverResponse(run, response, 0); },
        });
        const result = buildCoverFinderImport({
            run, pages, tree, selected: [0, 1], currentIndex: 0, rotationSystem: 'srs', pageRotationLimit: 0,
            includeSteps: false, linearLane: true,
        });
        expect(result.ok).toBe(true);
        const nodes = result.candidate.tree.nodes;
        const originNode = nodes.find((node: any) => node.pageIndex === 0);
        const firstNode = nodes.find((node: any) => node.id === originNode.childrenIds[0]);
        expect(originNode.childrenIds).toHaveLength(1);
        expect(firstNode.childrenIds).toHaveLength(1);
        const layout = calculateTreeLayout({ nodes, rootId: result.candidate.tree.rootId, version: 2 as const });
        expect(layout.positions.get(firstNode.id)).toEqual({ x: 1, y: 0 });
        expect(layout.positions.get(firstNode.childrenIds[0])).toEqual({ x: 2, y: 0 });
    });
});
