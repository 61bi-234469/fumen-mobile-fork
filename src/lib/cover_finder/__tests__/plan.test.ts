import { Piece, Rotation } from '../../enums';
import { Field, PlayField } from '../../fumen/field';
import { Move, Page } from '../../fumen/types';
import { TreeNode } from '../../fumen/tree_types';
import { recomputeQuizFlags } from '../../pages';
import { PcFinderTreeRef } from '../../pc_finder/plan';
import {
    buildCoverOrigin, buildCoverRequest, CoverPlanInput, resolveCoverOriginStatus, resolveCoverPlan,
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
const planInput = (pages: Page[], overrides: Partial<CoverPlanInput> = {}): CoverPlanInput => ({
    pages: recomputeQuizFlags(pages),
    pageIndex: 0,
    tree: NO_TREE,
    rotationSystem: 'srs',
    options: defaultCoverFinderOptions,
    input: initialCoverFinderInput,
    ...overrides,
});

const withQueue = (queueText: string, extra = {}) => ({ ...initialCoverFinderInput, queueText, ...extra });

describe('resolveCoverPlan', () => {
    test('a pattern gives the count of queues and the draws come from the largest setup', () => {
        const pages = [page(0, fieldOf('OO________', 'OO________', '____IIII__'))];
        const plan = resolveCoverPlan(planInput(pages, { input: withQueue('*p7') }));
        expect(plan.error).toBeNull();
        expect(plan.selection.source).toBe('colored');
        expect(plan.autoSource).toBe(true);
        expect(plan.maxPieces).toBe(2);
        // A chosen source keeps what Auto would pick, for the Auto choice's label
        const chosen = resolveCoverPlan(planInput(pages, { input: withQueue('*p7', { source: 'multiPage' }) }));
        expect(chosen.selection.source).toBe('multiPage');
        expect(chosen.autoResolved).toBe('colored');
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
    const plan = resolveCoverPlan(planInput([p0, p1], { input: { ...initialCoverFinderInput, source: 'pages' } }));
    expect(plan.error).toBeNull();
    expect(plan.maxPieces).toBe(2);
    // The queue before the origin piece, which the first placement uses
    expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.I, Piece.T] });
});
