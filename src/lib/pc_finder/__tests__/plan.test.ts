import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { Page } from '../../fumen/types';
import {
    buildPcFinderOrigin, buildPcFinderRequest, findValidPcFinderLines, pcFinderConditionBlock, PcFinderPlanInput,
    resolvePcFinderNodeId, resolvePcFinderOriginStatus, resolvePcFinderPlan,
} from '../plan';
import { resolvePcFinderStart } from '../start';
import { defaultPcFinderOptions } from '../state';

const FLAGS = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };

// Rows 0 and 1 filled except for the four leftmost columns: two pieces clear them
const board = (): Field => {
    const field = new Field({});
    for (let y = 0; y < 2; y += 1) {
        for (let x = 4; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
    }
    return field;
};

const page = (text: string, extra: Partial<Page> = {}): Page => ({
    index: 0,
    field: { obj: board() },
    comment: { text },
    flags: { ...FLAGS, quiz: text.startsWith('#Q=') },
    ...extra,
});

const input = (overrides: Partial<PcFinderPlanInput> = {}): PcFinderPlanInput => ({
    pages: [page('')],
    pageIndex: 0,
    nodeId: null,
    rotationSystem: 'srs',
    options: { ...defaultPcFinderOptions, lines: 2 },
    queueText: 'OO',
    holdPiece: null,
    holdTouched: false,
    ...overrides,
});

describe('resolvePcFinderPlan', () => {
    test('the slots / quiz notation reads one queue whose hold comes from the queue itself', () => {
        const plan = resolvePcFinderPlan(input({
            queueText: '#Q=[T](O)O', queueFormat: 'fixed', holdPiece: Piece.I, holdTouched: true,
        }));

        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('fixed');
        expect(plan.hold).toBe(Piece.T);
        expect(plan.holdFromInput).toBe(true);
        expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.O] });
    });

    test('a quiz without [H] starts with an empty hold rather than the HOLD option', () => {
        const plan = resolvePcFinderPlan(input({ queueText: 'OOT', queueFormat: 'fixed' }));

        expect(plan.hold).toBeNull();
        expect(plan.holdFromInput).toBe(true);
    });

    test('a pattern typed into the slots / quiz notation is a syntax error', () => {
        expect(resolvePcFinderPlan(input({ queueText: '*p7', queueFormat: 'fixed' })).error)
            .toEqual({ code: 'syntax', position: 0 });
    });

    test('an empty slots / quiz input falls back to the page queue', () => {
        const plan = resolvePcFinderPlan(input({ pages: [page('#Q=[](O)O')], queueText: '', queueFormat: 'fixed' }));

        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('page');
    });

    test('a typed fixed queue runs as one queue cut to the length that matters', () => {
        const plan = resolvePcFinderPlan(input({ queueText: 'OOTIL' }));

        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('fixed');
        expect(plan.required).toBe(2);
        expect(plan.available).toBe(5);
        expect(plan.total).toBe(1);
        expect(plan.warning).toBe(false);
        // With Hold, one draw beyond the two placed pieces still matters
        expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.O, Piece.T] });
        expect(plan.queueLabel).toBe('OOTIL');
    });

    test('without Hold only the placed pieces matter and the hold piece is ignored', () => {
        const plan = resolvePcFinderPlan(input({
            queueText: 'OOT',
            holdPiece: Piece.I,
            holdTouched: true,
            options: { ...defaultPcFinderOptions, lines: 2, useHold: false },
        }));

        expect(plan.required).toBe(2);
        expect(plan.queues).toEqual({ kind: 'fixed', draws: [Piece.O, Piece.O] });
        expect(plan.queueLabel).toBe('OOT');
    });

    test('a hold piece counts as one piece when Hold is used', () => {
        const plan = resolvePcFinderPlan(input({ queueText: 'O', holdPiece: Piece.O, holdTouched: true }));

        expect(plan.error).toBeNull();
        expect(plan.hold).toBe(Piece.O);
        expect(plan.required).toBe(1);
        expect(plan.queueLabel).toBe('[O] O');
    });

    test('a pattern counts its queues without expanding them', () => {
        const plan = resolvePcFinderPlan(input({ queueText: '[OIT]p3' }));

        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('pattern');
        expect(plan.total).toBe(6);
        expect(plan.queues).toEqual({ kind: 'pattern', pattern: '[OIT]P3', length: 3 });
    });

    test('reports a queue that is too short, a syntax error and too many queues', () => {
        expect(resolvePcFinderPlan(input({ queueText: 'O' })).error)
            .toEqual({ code: 'short', required: 2, available: 1 });
        expect(resolvePcFinderPlan(input({ queueText: '[O' })).error).toMatchObject({ code: 'syntax' });

        const empty = [page('', { field: { obj: new Field({}) } })];
        const tooMany = resolvePcFinderPlan(input({
            pages: empty, queueText: '*p7,*p4', options: { ...defaultPcFinderOptions, lines: 4 },
        }));
        expect(tooMany.error).toEqual({ code: 'tooMany', total: 5040 * 840 });

        const warned = resolvePcFinderPlan(input({
            pages: empty, queueText: '*p7,TIO,[SZ]p1', options: { ...defaultPcFinderOptions, lines: 4 },
        }));
        expect(warned.error).toBeNull();
        expect(warned.total).toBe(10080);
        expect(warned.warning).toBe(true);
    });

    test('an empty input uses the page queue and needs one', () => {
        expect(resolvePcFinderPlan(input({ queueText: '' })).error).toEqual({ code: 'needQueue' });

        const plan = resolvePcFinderPlan(input({ queueText: '', pages: [page('#Q=[I](O)O')] }));
        expect(plan.error).toBeNull();
        expect(plan.inputKind).toBe('page');
        expect(plan.hold).toBe(Piece.I);
        expect(plan.holdFromInput).toBe(false);
        expect(plan.queueLabel).toBe('[I] OO');
    });

    test('the HOLD field overrides the page hold once touched, even when emptied', () => {
        const pages = [page('#Q=[I](O)O')];

        expect(resolvePcFinderPlan(input({ pages, queueText: 'OO' })).hold).toBe(Piece.I);
        expect(resolvePcFinderPlan(input({ pages, queueText: 'OO', holdTouched: true })).hold).toBeNull();
        expect(resolvePcFinderPlan(input({
            pages, queueText: 'OO', holdTouched: true, holdPiece: Piece.T,
        })).hold).toBe(Piece.T);
    });

    test('a hold written in the queue text wins over the HOLD field', () => {
        const plan = resolvePcFinderPlan(input({ queueText: '#Q=[T](O)O', holdPiece: Piece.I, holdTouched: true }));

        expect(plan.hold).toBe(Piece.T);
        expect(plan.holdFromInput).toBe(true);
    });

    test('reports Classic and a blocked board before the queue', () => {
        expect(resolvePcFinderPlan(input({ rotationSystem: 'classic', queueText: 'O' })).error)
            .toEqual({ code: 'classic' });
        expect(resolvePcFinderPlan(input({ pages: [page('', { flags: { ...FLAGS, rise: true } })] })).error)
            .toEqual({ code: 'blocked', reason: 'rise' });
        expect(resolvePcFinderPlan(input({ options: { ...defaultPcFinderOptions, lines: 1 } })).error)
            .toEqual({ code: 'blocked', reason: 'aboveLines' });
        // A syntax error is still shown with a blocked board: it is about the input, not the page
        expect(resolvePcFinderPlan(input({ rotationSystem: 'classic', queueText: '[' })).error)
            .toMatchObject({ code: 'syntax' });
    });
});

describe('buildPcFinderOrigin and buildPcFinderRequest', () => {
    test('build what the worker needs from a runnable plan', () => {
        const planInput = input({
            queueText: 'OOT',
            rotationSystem: 'srsPlus',
            options: { ...defaultPcFinderOptions, lines: 2, dropMode: 'hard', timeLimitSec: 30, solutionLimit: 100 },
        });
        const plan = resolvePcFinderPlan(planInput);
        const origin = buildPcFinderOrigin(plan, planInput)!;

        expect(origin).toMatchObject({
            pageIndex: 0, kind: 'none', inputKind: 'fixed', hold: null, queueLabel: 'OOT',
            // The untouched HOLD field follows the page, so the page queue is part of the origin
            rotationSystem: 'srsPlus', includesPageQueue: true, removesOriginPiece: false,
        });
        expect(buildPcFinderRequest(plan, origin, 3, 1000)).toEqual({
            runId: 3,
            memoLimit: 1000,
            rows: [1008, 1008],
            hold: 0,
            queues: { kind: 'fixed', draws: [Piece.O, Piece.O, Piece.T] },
            condition: { kind: 'none' },
            rotationSystem: 'srsPlus',
            use180: true,
            softdrop: false,
            useHold: true,
            solutionLimit: 100,
            findMinimal: false,
            timeLimitMs: 30000,
            enumerateTimeLimitMs: 30000,
        });
    });

    test('conditions the settings rule out stop the plan with their own reasons', () => {
        const options = { ...defaultPcFinderOptions, lines: 2 };
        expect(resolvePcFinderPlan(input({ options: { ...options, condition: 'tspin', dropMode: 'hard' } })).error)
            .toEqual({ code: 'conditionNeedsSoftDrop' });
        expect(resolvePcFinderPlan(input({
            rotationSystem: 'srsPlus', options: { ...options, condition: 'tspin', dropMode: 'hard' },
        })).error).toEqual({ code: 'conditionNeedsSoftDrop' });
        // Quad and B2B can still happen with hard drop only
        expect(resolvePcFinderPlan(input({ options: { ...options, condition: 'quad', dropMode: 'hard' } })).error)
            .toBeNull();
        expect(resolvePcFinderPlan(input({ options: { ...options, condition: 'b2b', dropMode: 'hard' } })).error)
            .toBeNull();
    });

    test('the condition rules do not depend on the rotation system, so a saved condition runs anywhere', () => {
        const options = { ...defaultPcFinderOptions, lines: 2 };
        expect(pcFinderConditionBlock({ ...options, condition: 'tspin', dropMode: 'hard' }))
            .toEqual({ code: 'conditionNeedsSoftDrop' });
        expect(pcFinderConditionBlock({ ...options, condition: 'quad', dropMode: 'hard' })).toBeNull();
    });

    test('a condition goes to the worker with its details and its own time limit', () => {
        const planInput = input({
            rotationSystem: 'srsPlus',
            options: {
                ...defaultPcFinderOptions, lines: 2, timeLimitSec: 30, conditionTimeLimitSec: 600,
                condition: 'tspin', tspinLines: 3, tspinMini: false,
            },
        });
        const plan = resolvePcFinderPlan(planInput);
        const origin = buildPcFinderOrigin(plan, planInput)!;
        expect(buildPcFinderRequest(plan, origin, 1, 1)).toMatchObject({
            condition: { kind: 'tspin', lines: 3, mini: false }, timeLimitMs: 600000,
        });

        const b2b = input({
            rotationSystem: 'srsPlus',
            options: { ...defaultPcFinderOptions, lines: 2, condition: 'b2b' },
        });
        const b2bPlan = resolvePcFinderPlan(b2b);
        expect(buildPcFinderRequest(b2bPlan, buildPcFinderOrigin(b2bPlan, b2b)!, 1, 1)!.condition)
            .toEqual({ kind: 'b2b' });

        const plain = input({ options: { ...defaultPcFinderOptions, lines: 2, timeLimitSec: 30 } });
        const plainPlan = resolvePcFinderPlan(plain);
        expect(buildPcFinderRequest(plainPlan, buildPcFinderOrigin(plainPlan, plain)!, 1, 1)!.timeLimitMs).toBe(30000);
    });

    test('180 is only used with SRS+', () => {
        const planInput = input();
        const plan = resolvePcFinderPlan(planInput);
        const origin = buildPcFinderOrigin(plan, planInput)!;
        expect(buildPcFinderRequest(plan, origin, 1, 1)!.use180).toBe(false);
    });

    test('give nothing for a plan that cannot run', () => {
        const planInput = input({ queueText: 'O' });
        expect(buildPcFinderOrigin(resolvePcFinderPlan(planInput), planInput)).toBeNull();
    });

    test('the origin covers the page queue whenever part of the input came from it', () => {
        const pages = [page('#Q=[I](O)O')];
        const fromPage = input({ pages, queueText: '' });
        expect(buildPcFinderOrigin(resolvePcFinderPlan(fromPage), fromPage)!.includesPageQueue).toBe(true);

        // Typed queue, but the HOLD field still shows the page hold
        const pageHold = input({ pages, queueText: 'OO' });
        expect(buildPcFinderOrigin(resolvePcFinderPlan(pageHold), pageHold)!.includesPageQueue).toBe(true);

        const typedHold = input({ pages, queueText: 'OO', holdTouched: true });
        expect(buildPcFinderOrigin(resolvePcFinderPlan(typedHold), typedHold)!.includesPageQueue).toBe(false);

        const written = input({ pages, queueText: '[T](O)O' });
        expect(buildPcFinderOrigin(resolvePcFinderPlan(written), written)!.includesPageQueue).toBe(false);
    });

    test('a floating piece with Lock on is reported as removed on import', () => {
        const pages = [page('', { piece: { type: Piece.T, rotation: Rotation.Spawn, coordinate: { x: 4, y: 18 } } })];
        const planInput = input({ pages });
        const origin = buildPcFinderOrigin(resolvePcFinderPlan(planInput), planInput)!;
        expect(origin.kind).toBe('pending');
        expect(origin.removesOriginPiece).toBe(true);
    });
});

describe('resolvePcFinderNodeId', () => {
    const nodes = [
        { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
        { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b'] },
        { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
    ];

    test('is null while Tree mode is off or has no nodes', () => {
        expect(resolvePcFinderNodeId({ nodes, enabled: false, rootId: 'v', activeNodeId: 'a' }, 0)).toBeNull();
        expect(resolvePcFinderNodeId({ enabled: true, nodes: [], rootId: null, activeNodeId: null }, 0)).toBeNull();
    });

    test('prefers the active node when it is on the page, else the node of the page', () => {
        expect(resolvePcFinderNodeId({ nodes, enabled: true, rootId: 'v', activeNodeId: 'b' }, 1)).toBe('b');
        expect(resolvePcFinderNodeId({ nodes, enabled: true, rootId: 'v', activeNodeId: 'b' }, 0)).toBe('a');
    });
});

describe('findValidPcFinderLines', () => {
    test('lists every line height within 1..10 whose empty cells are a multiple of 4 and cover all blocks', () => {
        // Two rows with 12 filled cells (4x2 empty): valid for 2 (8 empty), 4 (28 empty), ... 10 (88 empty)
        expect(findValidPcFinderLines([page('')], 0)).toEqual([2, 4, 6, 8, 10]);
        expect(findValidPcFinderLines([page('', { flags: { ...FLAGS, rise: true } })], 0)).toEqual([]);
        expect(findValidPcFinderLines([], 0)).toEqual([]);
    });

    test('agrees with the origin check of every line count', () => {
        const fieldOf = (cells: number[]): Field => {
            const field = new Field({});
            cells.forEach(cell => field.setToPlayField(cell, Piece.Gray));
            return field;
        };
        const row = Array.from({ length: 10 }, (_, x) => x);
        const o = (y: number) => ({ type: Piece.O, rotation: Rotation.Spawn, coordinate: { y, x: 0 } });
        const unlocked = { ...FLAGS, lock: false };
        const cases: Page[] = [
            page('', { field: { obj: new Field({}) } }),
            page('', { field: { obj: fieldOf([0]) } }),
            page('', { field: { obj: fieldOf([0, 1]) } }),
            page('', { field: { obj: fieldOf([100, 101]) } }),
            // A filled row: cleared with Lock on, still there without
            page('', { field: { obj: fieldOf([...row, 10, 11]) } }),
            page('', { field: { obj: fieldOf([...row, 10, 11]) }, flags: unlocked }),
            page('', { flags: { ...FLAGS, mirror: true } }),
            // Placed, floating, unlocked, and clearing two rows
            page('', { piece: o(0) }),
            page('', { piece: o(5) }),
            page('', { piece: o(0), flags: unlocked }),
            page('', { field: { obj: fieldOf(row.slice(2).concat(row.slice(2).map(x => x + 10))) }, piece: o(0) }),
        ];
        const all = cases.map((target) => {
            const expected = Array.from({ length: 10 }, (_, index) => index + 1)
                .filter(lines => resolvePcFinderStart([target], 0, lines).blockReason === null);
            expect(findValidPcFinderLines([target], 0)).toEqual(expected);
            return expected.join();
        });
        // Even counts, odd counts and none at all
        expect(new Set(all).size).toBe(3);
    });
});

describe('resolvePcFinderOriginStatus', () => {
    test('distinguishes match, moved (recoverable), and changed (edited or different rotation)', () => {
        const pages = [page(''), page('')];
        const planInput = input({ pages, pageIndex: 0, queueText: 'OO' });
        const origin = buildPcFinderOrigin(resolvePcFinderPlan(planInput), planInput)!;
        const treeOff = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

        expect(resolvePcFinderOriginStatus({
            pages, pageIndex: 0, tree: treeOff, rotationSystem: 'srs',
        }, origin)).toEqual({ kind: 'match' });

        expect(resolvePcFinderOriginStatus({
            pages, pageIndex: 1, tree: treeOff, rotationSystem: 'srs',
        }, origin)).toEqual({ kind: 'moved', pageIndex: 0, nodeId: null });

        expect(resolvePcFinderOriginStatus({
            pages, pageIndex: 0, tree: treeOff, rotationSystem: 'srsPlus',
        }, origin)).toEqual({ kind: 'changed' });

        const edited = [page(''), page('')];
        edited[0].field.obj!.setToPlayField(0, Piece.Gray);
        expect(resolvePcFinderOriginStatus({
            pages: edited, pageIndex: 1, tree: treeOff, rotationSystem: 'srs',
        }, origin)).toEqual({ kind: 'changed' });
    });

    test('tracks the origin node when Tree mode is enabled', () => {
        const pages = [page(''), page('')];
        const nodes = [
            { id: 'v', parentId: null, pageIndex: -1, childrenIds: ['a'] },
            { id: 'a', parentId: 'v', pageIndex: 0, childrenIds: ['b'] },
            { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: [] },
        ];
        const treeOnA = { nodes, enabled: true, rootId: 'v', activeNodeId: 'a' };
        const treeOnB = { nodes, enabled: true, rootId: 'v', activeNodeId: 'b' };
        const planInput = input({ pages, pageIndex: 0, nodeId: 'a', queueText: 'OO' });
        const origin = buildPcFinderOrigin(resolvePcFinderPlan(planInput), planInput)!;

        expect(resolvePcFinderOriginStatus({
            pages, pageIndex: 0, tree: treeOnA, rotationSystem: 'srs',
        }, origin)).toEqual({ kind: 'match' });

        expect(resolvePcFinderOriginStatus({
            pages, pageIndex: 1, tree: treeOnB, rotationSystem: 'srs',
        }, origin)).toEqual({ kind: 'moved', pageIndex: 0, nodeId: 'a' });
    });
});
