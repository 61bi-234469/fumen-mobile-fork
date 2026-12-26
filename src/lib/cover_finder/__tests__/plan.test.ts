import { Piece, Rotation } from '../../enums';
import { Field, PlayField } from '../../fumen/field';
import { Move, Page } from '../../fumen/types';
import { TreeNode } from '../../fumen/tree_types';
import { recomputeQuizFlags } from '../../pages';
import { PcFinderTreeRef } from '../../pc_finder/plan';
import {
    buildCoverOrigin, buildCoverRequest, coverConditionCanApply, CoverPlanInput, resolveCoverOriginStatus,
    resolveCoverPlan,
} from '../plan';
import { defaultCoverFinderOptions, initialCoverFinderInput } from '../state';

const fieldOf = (...rows: string[]): Field => new Field({ field: PlayField.load(...rows) });

const page = (index: number, field: Field, comment = '', piece?: Move): Page => ({
    index,
    piece,
    field: { obj: field },
    comment: { text: comment },
    flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
});

const NO_TREE: PcFinderTreeRef = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

// Two pieces on the floor, the I upright at the right; any 2 draws starting with one of them can build it
// An empty queue: the plan falls back to the page queue (the modal starts with *p7)
const pageQueueInput = { ...initialCoverFinderInput, queueText: '' };

const planInput = (pages: Page[], overrides: Partial<CoverPlanInput> = {}): CoverPlanInput => ({
    pages: recomputeQuizFlags(pages),
    pageIndex: 0,
    tree: NO_TREE,
    rotationSystem: 'srs',
    options: defaultCoverFinderOptions,
    input: pageQueueInput,
    ...overrides,
});

const withQueue = (queueText: string, extra = {}) => ({ ...initialCoverFinderInput, queueText, ...extra });

test('the modal starts with the *p7 pattern', () => {
    expect(initialCoverFinderInput).toMatchObject({ queueFormat: 'pattern', queueText: '*p7', quizText: '' });
});

describe('resolveCoverPlan', () => {
    test('a pattern gives the count of queues and the draws come from the largest setup', () => {
        const pages = [page(0, fieldOf('OO________', 'OO________', '____IIII__'))];
        const plan = resolveCoverPlan(planInput(pages, { input: withQueue('*p7') }));
        expect(plan.error).toBeNull();
        // Without a choice the setups come from the current page
        expect(plan.selection.source).toBe('colored');
        expect(plan.maxPieces).toBe(2);
        const chosen = resolveCoverPlan(planInput(pages, { input: withQueue('*p7', { source: 'multiPage' }) }));
        expect(chosen.selection.source).toBe('multiPage');
        // Hold on and no piece in hold: one draw beyond the placements still matters
        expect(plan.required).toBe(2);
        expect(plan.total).toBe(7 * 6 * 5);
        expect(plan.queues).toEqual({ kind: 'pattern', pattern: '*P7', length: 3 });
    });

    test('without hold the draws equal the placements', () => {
        const pages = [page(0, fieldOf('OO________', 'OO________', '____IIII__'))];
        const plan = resolveCoverPlan(planInput(pages, {
            input: withQueue('*p7'), options: { ...defaultCoverFinderOptions, useHold: false },
        }));
        expect(plan.required).toBe(2);
        expect(plan.total).toBe(7 * 6);
    });

    test('the errors come in order: syntax, classic, targets, page queue, short', () => {
        const colored = [page(0, fieldOf('OO________', 'OO________', '____IIII__'))];
        expect(resolveCoverPlan(planInput(colored, { input: withQueue('*p7,') })).error!.code).toBe('syntax');
        expect(resolveCoverPlan(planInput(colored, { input: withQueue('*p7'), rotationSystem: 'classic' })).error)
            .toEqual({ code: 'classic' });
        expect(resolveCoverPlan(planInput([page(0, new Field({}))], { input: withQueue('*p7') })).error)
            .toEqual({ code: 'noColored', page: 0 });
        expect(resolveCoverPlan(planInput(colored)).error).toEqual({ code: 'needQueue' });
        expect(resolveCoverPlan(planInput(colored, { input: withQueue('O') })).error)
            .toEqual({ code: 'short', required: 2, available: 1 });
    });

    test('the page queue is used when the input is empty and a fixed queue sets the hold', () => {
        const colored = [page(0, fieldOf('OO________', 'OO________'), '#Q=[T](O)')];
        const plan = resolveCoverPlan(planInput(colored));
        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('page');
        expect(plan.hold).toBe(Piece.T);
        expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O] });
        const fixed = resolveCoverPlan(planInput(colored, { input: withQueue('S:OI') }));
        expect(fixed.hold).toBe(Piece.S);
        expect(fixed.holdFromInput).toBe(true);
    });
});

describe('origin and request', () => {
    const pages = () => [page(0, fieldOf('__L_______', 'LLL_______')), page(1, fieldOf('J_________', 'JJJ_______'))];

    test('the request carries the setups and marks the mirrors in include mode', () => {
        const input = planInput([page(0, fieldOf('__L_______', 'LLL_______'))], {
            input: withQueue('*p7'), options: { ...defaultCoverFinderOptions, mirror: 'include' },
        });
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input)!;
        expect(origin.targets.map(t => t.pieces)).toEqual(['L', 'J']);
        const request = buildCoverRequest(plan, origin, 3, 1000)!;
        expect(request.groups).toEqual([1, 2]);
        expect(request.setups.length).toBe(2);
        expect(request.use180).toBe(false);
        expect(request.softdrop).toBe(true);
        expect(request.timeLimitMs).toBe(60000);
    });

    test('the origin follows the page, its board and its setups', () => {
        const input = planInput(pages(), { input: withQueue('*p7') });
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input)!;
        const status = (overrides: Partial<CoverPlanInput>) => {
            const next = { ...input, ...overrides };
            return resolveCoverOriginStatus(next, origin).kind;
        };
        expect(status({})).toBe('match');
        expect(resolveCoverOriginStatus(input, origin, plan).kind).toBe('match');
        // Page 1 holds a different setup: the result belongs to page 0
        expect(status({ pageIndex: 1 })).toBe('moved');
        const edited = pages();
        edited[0] = page(0, fieldOf('__L______X', 'LLL______X'));
        expect(status({ pages: recomputeQuizFlags(edited) })).toBe('changed');
        expect(status({ rotationSystem: 'srsPlus' })).toBe('changed');
    });

    test('with the tree the origin is its node', () => {
        const nodes: TreeNode[] = [
            { id: 'a', parentId: null, pageIndex: 0, childrenIds: ['b'] },
            { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
        ];
        const tree: PcFinderTreeRef = { nodes, enabled: true, rootId: 'a', activeNodeId: 'a' };
        const input = planInput(pages(), { tree, input: withQueue('*p7') });
        const origin = buildCoverOrigin(resolveCoverPlan(input), input)!;
        expect(origin.nodeId).toBe('a');
        expect(resolveCoverOriginStatus({ ...input, pageIndex: 1, tree: { ...tree, activeNodeId: 'b' } }, origin))
            .toEqual({ kind: 'moved', pageIndex: 0, nodeId: 'a' });
    });

    test('no origin without a valid plan', () => {
        const input = planInput([page(0, new Field({}))], { input: withQueue('*p7') });
        expect(buildCoverOrigin(resolveCoverPlan(input), input)).toBeNull();
    });
});

test('a placed origin piece is part of the page sequence', () => {
    const grounded: Move = { type: Piece.O, rotation: Rotation.Spawn, coordinate: { x: 0, y: 0 } };
    const base = page(0, new Field({}), '#Q=[](O)IT', grounded);
    const p0 = { ...base, flags: { ...base.flags, lock: true } };
    const p1: Page = {
        index: 1,
        field: { ref: 0 },
        comment: { ref: 0 },
        piece: { type: Piece.I, rotation: Rotation.Spawn, coordinate: { x: 4, y: 0 } },
        flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
    };
    const plan = resolveCoverPlan(planInput([p0, p1], { input: { ...pageQueueInput, source: 'pages' } }));
    expect(plan.error).toBeNull();
    expect(plan.maxPieces).toBe(2);
    // The queue before the origin piece, which the first placement uses
    expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.I, Piece.T] });
});

describe('the condition', () => {
    const withCondition = (condition: 'none' | 'tspin' | 'quad' | 'b2b', extra = {}) => ({
        ...defaultCoverFinderOptions, condition, ...extra,
    });

    test('T-Spin and Quad are refused when no setup can meet them; B2B always applies', () => {
        // Two pieces on the floor that clear nothing
        const pages = [page(0, fieldOf('OO________', 'OO________', '____IIII__'))];
        const planWith = (condition: 'none' | 'tspin' | 'quad' | 'b2b') => resolveCoverPlan(planInput(pages, {
            input: withQueue('*p7'), options: withCondition(condition),
        }));
        expect(planWith('tspin').error).toEqual({ code: 'conditionUnreachable', condition: 'tspin' });
        expect(planWith('quad').error).toEqual({ code: 'conditionUnreachable', condition: 'quad' });
        expect(planWith('b2b').error).toBeNull();
        expect(planWith('b2b').conditionUnreachable).toBe(0);
        expect(planWith('none').conditionUnreachable).toBe(0);
    });

    test('a setup whose I clears four rows can meet Quad', () => {
        const pages = [page(0, fieldOf('XXXXXXXXX_', 'XXXXXXXXXI', 'XXXXXXXXXI', 'XXXXXXXXXI', 'XXXXXXXXXI'))];
        const plan = resolveCoverPlan(planInput(pages, { input: withQueue('*p7'), options: withCondition('quad') }));
        expect(plan.error).toBeNull();
        expect(plan.conditionUnreachable).toBe(0);
        expect(resolveCoverPlan(planInput(pages, {
            input: withQueue('*p7'), options: withCondition('tspin'),
        })).error).toEqual({ code: 'conditionUnreachable', condition: 'tspin' });
    });

    test('the necessary check counts the piece and the rows its placements complete', () => {
        const rows = Array.from({ length: 23 }, () => 0);
        rows[0] = 1023 & ~(1 << 4);
        rows[1] = 1023 & ~(0b111 << 3);
        const tsd = [{ piece: Piece.T, cells: [4, 13, 14, 15] }];
        expect(coverConditionCanApply(rows, tsd, { kind: 'tspin', lines: 0, mini: true })).toBe(true);
        expect(coverConditionCanApply(rows, tsd, { kind: 'tspin', lines: 2, mini: true })).toBe(true);
        expect(coverConditionCanApply(rows, tsd, { kind: 'tspin', lines: 3, mini: true })).toBe(false);
        expect(coverConditionCanApply(rows, tsd, { kind: 'quad' })).toBe(false);
        expect(coverConditionCanApply(rows, tsd, { kind: 'b2b' })).toBe(true);
        // A setup without a T cannot make a T-Spin, however many rows it clears
        const ofI = [{ piece: Piece.I, cells: [4, 13, 14, 15] }];
        expect(coverConditionCanApply(rows, ofI, { kind: 'tspin', lines: 0, mini: true })).toBe(false);
    });

    test('the request carries the condition; the origin keeps it with the options', () => {
        const input = planInput([page(0, fieldOf('__L_______', 'LLL_______'))], {
            input: withQueue('*p7'), options: withCondition('tspin', { tspinLines: 2, tspinMini: false }),
        });
        const plan = resolveCoverPlan(input);
        // An L setup has no T: refused before it runs
        expect(plan.error).toEqual({ code: 'conditionUnreachable', condition: 'tspin' });
        const b2bInput = { ...input, options: withCondition('b2b') };
        const b2bPlan = resolveCoverPlan(b2bInput);
        const origin = buildCoverOrigin(b2bPlan, b2bInput)!;
        expect(origin.options.condition).toBe('b2b');
        expect(buildCoverRequest(b2bPlan, origin, 1, 1000)!.condition).toEqual({ kind: 'b2b' });
        const plainInput = { ...input, options: defaultCoverFinderOptions };
        const plainPlan = resolveCoverPlan(plainInput);
        const plainRequest = buildCoverRequest(plainPlan, buildCoverOrigin(plainPlan, plainInput)!, 1, 1000)!;
        expect(plainRequest.condition).toEqual({ kind: 'none' });
    });
});

describe('congruent', () => {
    const square = () => [page(0, fieldOf('TTTT______', 'TTTT______', 'TTTT______', 'TTTT______'))];
    const congruentInput = (pages: Page[], options = {}) => planInput(pages, {
        input: withQueue('*p4', { source: 'congruent' }),
        options: { ...defaultCoverFinderOptions, useHold: false, ...options },
    });

    test('the shape gives the draws, and the request carries the shape instead of setups', () => {
        const input = congruentInput(square(), { mirror: 'include' });
        const plan = resolveCoverPlan(input);
        expect(plan.error).toBeNull();
        expect(plan.maxPieces).toBe(4);
        expect(plan.required).toBe(4);
        expect(plan.total).toBe(840);
        const origin = buildCoverOrigin(plan, input)!;
        expect(origin.targets).toEqual([]);
        const request = buildCoverRequest(plan, origin, 1, 1000)!;
        expect(request.setups).toEqual([]);
        expect(request.groups).toEqual([]);
        expect(request.shapes).toEqual([
            { groups: 1, cells: [0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23, 30, 31, 32, 33] },
            { groups: 2, cells: [6, 7, 8, 9, 16, 17, 18, 19, 26, 27, 28, 29, 36, 37, 38, 39] },
        ]);
        expect(origin.shapes.map(({ page: index, mirror, pieceCount }) => [index, mirror, pieceCount]))
            .toEqual([[0, false, 4], [0, true, 4]]);
    });

    test('without a Congruent source the request has no shapes', () => {
        const input = planInput([page(0, fieldOf('OO________', 'OO________'))], { input: withQueue('*p7') });
        const plan = resolveCoverPlan(input);
        const origin = buildCoverOrigin(plan, input)!;
        expect(origin.shapes).toEqual([]);
        expect(buildCoverRequest(plan, origin, 1, 1000)!.shapes).toBeUndefined();
    });

    test('the origin follows the shape, not its colours', () => {
        const input = congruentInput(square());
        const origin = buildCoverOrigin(resolveCoverPlan(input), input)!;
        const recoloured = [page(0, fieldOf('IIII______', 'OOOO______', 'SSSS______', 'ZZZZ______'))];
        expect(resolveCoverOriginStatus(congruentInput(recoloured), origin).kind).toBe('match');
        const moved = [page(0, fieldOf('_TTTT_____', '_TTTT_____', '_TTTT_____', '_TTTT_____'))];
        expect(resolveCoverOriginStatus(congruentInput(moved), origin).kind).toBe('changed');
    });

    test('a condition is refused only when too few rows can be completed', () => {
        const quad = resolveCoverPlan(congruentInput(square(), { condition: 'quad' }));
        expect(quad.error).toEqual({ code: 'conditionUnreachable', condition: 'quad' });
        // Three rows of the well complete; Quad needs four
        const well = [page(0, fieldOf('_________T', 'XXXXXXXXXT', 'XXXXXXXXXT', 'XXXXXXXXXT'))];
        expect(resolveCoverPlan(congruentInput(well, { condition: 'quad' })).error).toEqual({
            code: 'conditionUnreachable', condition: 'quad',
        });
        const filled = [page(0, fieldOf('XXXXXXXXXT', 'XXXXXXXXXT', 'XXXXXXXXXT', 'XXXXXXXXXT'))];
        expect(resolveCoverPlan(congruentInput(filled, { condition: 'quad' })).error).toBeNull();
        // Whether a split has a T is the worker's to find
        expect(resolveCoverPlan(congruentInput(filled, { condition: 'tspin' })).error).toBeNull();
        expect(resolveCoverPlan(congruentInput(square(), { condition: 'b2b' })).error).toBeNull();
    });

    test('a shape error stops the plan', () => {
        const plan = resolveCoverPlan(congruentInput([page(0, fieldOf('TTT_______'))]));
        expect(plan.error).toEqual({ code: 'shapeNotMultipleOfFour', page: 0, count: 3 });
        expect(plan.targets.shapes).toEqual([]);
    });

    describe('over several pages', () => {
        const twoPages = () => [
            page(0, fieldOf('TTTT______', 'TTTT______')),
            page(1, fieldOf('____IIII__', '____IIII__', '____IIII__', '____IIII__')),
        ];
        const pagesInput = (pages: Page[], input: object = {}, options: object = {}) => planInput(pages, {
            input: withQueue('*p4', { source: 'congruentMultiPage', ...input }),
            options: { ...defaultCoverFinderOptions, useHold: false, ...options },
        });

        test('the largest shape gives the draws, and the request has every shape', () => {
            const input = pagesInput(twoPages());
            const plan = resolveCoverPlan(input);
            expect(plan.error).toBeNull();
            expect([plan.maxPieces, plan.required, plan.total]).toEqual([4, 4, 840]);
            const request = buildCoverRequest(plan, buildCoverOrigin(plan, input)!, 1, 1000)!;
            expect(request.shapes!.map(({ cells, groups }) => [cells.length, groups])).toEqual([[8, 1], [16, 1]]);
            const short = resolveCoverPlan(pagesInput(twoPages(), { queueText: '*p3' }));
            expect(short.error).toEqual({ code: 'short', required: 4, available: 3 });
        });

        test('a condition is refused only when no page can meet it', () => {
            // Four rows of the well complete on page 1, none on page 2
            const well = [
                page(0, fieldOf('XXXXXXXXXT', 'XXXXXXXXXT', 'XXXXXXXXXT', 'XXXXXXXXXT')),
                page(1, fieldOf('TTTT______', 'XXXXXXXXX_', 'XXXXXXXXX_', 'XXXXXXXXX_', 'XXXXXXXXX_')),
            ];
            const some = resolveCoverPlan(pagesInput(well, {}, { condition: 'quad' }));
            expect(some.error).toBeNull();
            expect(some.conditionUnreachable).toBe(1);
            expect(resolveCoverPlan(pagesInput(twoPages(), {}, { condition: 'quad' })).error)
                .toEqual({ code: 'conditionUnreachable', condition: 'quad' });
        });

        test('the result follows the shapes of every page read, and only those', () => {
            const range = { rangeAll: false, rangeStart: 0, rangeEnd: 1 };
            const third = page(2, fieldOf('OO________', 'OO________'));
            const input = pagesInput([...twoPages(), third], range);
            const origin = buildCoverOrigin(resolveCoverPlan(input), input)!;
            const statusOf = (pages: Page[], pageIndex = 0) => (
                resolveCoverOriginStatus({ ...pagesInput(pages, range), pageIndex }, origin).kind
            );
            expect(statusOf([...twoPages(), page(2, fieldOf('IIII______'))])).toBe('match');
            const changed = twoPages();
            changed[1] = page(1, fieldOf('___IIII___', '___IIII___', '___IIII___', '___IIII___'));
            expect(statusOf([...changed, third])).toBe('changed');
            expect(statusOf([...twoPages(), third], 1)).toBe('moved');
        });
    });
});
