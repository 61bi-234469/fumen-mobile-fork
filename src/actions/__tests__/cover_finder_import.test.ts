/**
 * @jest-environment jsdom
 */
import { Piece } from '../../lib/enums';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';
import { PageFieldOperation, Pages, resolvePageCommentText } from '../../lib/pages';
import { buildCoverOrigin, buildCoverRequest, CoverPlanInput, resolveCoverPlan } from '../../lib/cover_finder/plan';
import { runCoverSearch } from '../../lib/cover_finder/search';
import {
    applyCoverResponse, CoverRun, defaultCoverFinderOptions, initialCoverFinderInput, startCoverRun,
} from '../../lib/cover_finder/state';
import { CoverResponse } from '../../lib/cover_finder/types';

jest.mock('../../actions', () => {
    const noop = () => () => undefined;
    return {
        actions: {
            registerHistoryTask: noop,
            reopenCurrentPage: noop,
            commitRectSelection: noop,
            removeUnsettledItems: noop,
            commitCommentText: noop,
            cancelSpawnMinoPick: noop,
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

jest.mock('../../lib/toast', () => ({ showToast: jest.fn() }));

// tslint:disable-next-line:no-var-requires
const { buildCoverFinderImport, coverImportBlock, coverResultComment } = require('../cover_finder_import');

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
const solve = (pages: Page[], pageIndex: number, queueText: string, tree: any = NO_TREE): CoverRun => {
    const input: CoverPlanInput = {
        pages,
        pageIndex,
        tree,
        rotationSystem: 'srs',
        options: defaultCoverFinderOptions,
        input: { ...initialCoverFinderInput, queueText },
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
        expect(coverImportBlock(stateOf(run, pages))).toBe('noSelection');
        const selected = { ...run, selected: [0] };
        expect(coverImportBlock(stateOf(selected, pages))).toBeNull();
        expect(coverImportBlock(stateOf({ ...selected, status: 'running' }, pages))).toBe('running');
        const edited = [editedPage()];
        expect(coverImportBlock(stateOf(selected, edited))).toBe('originChanged');
        expect(coverImportBlock(stateOf(selected, pages), true)).toBeNull();
    });
});
