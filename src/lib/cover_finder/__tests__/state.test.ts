import { Field } from '../../fumen/field';
import {
    applyCoverResponse, cancelCoverRun, congruentDisplayNumbers, COVER_RESULT_UI, coverListOf, CoverRunOrigin,
    coverFinderRuntime, coverPlainBuildFails, defaultCoverUiState,
    defaultCoverFinderOptions,
    initialCoverFinderState, normalizeCoverFinderOptions, resetCoverFinderStateForNewDocument, sortCoverSetups,
    startCoverRun,
} from '../state';
import { Piece } from '../../enums';
import { CoverDelta } from '../types';

const origin = (count: number): CoverRunOrigin => ({
    signature: 's',
    includesPageQueue: false,
    selection: { source: 'colored', pagesEnd: null, rangeAll: true, rangeStart: 0, rangeEnd: 0, mirror: 'off' },
    pageIndex: 0,
    nodeId: null,
    baseField: new Field({}),
    targets: Array.from({ length: count }, (_, index) => ({
        label: { kind: 'page' as const, page: index, mirror: false },
        preview: new Field({}),
        canDrawDiagram: true,
        pieceCount: 1,
        pieces: 'O',
        mirrorOf: null,
    })),
    shapes: [],
    inputKind: 'pattern',
    hold: null,
    queueLabel: '*p7',
    options: defaultCoverFinderOptions,
    rotationSystem: 'srs',
});

const delta = (overrides: Partial<CoverDelta>): CoverDelta => ({
    total: 10,
    processed: 4,
    unionSuccess: 3,
    unionFail: 1,
    setupSuccess: [3, 1],
    plainUnionSuccess: 3,
    setupPlainSuccess: [3, 1],
    groupSuccess: [3],
    newFailQueues: ['ZZZ'],
    newRepresentatives: [],
    ...overrides,
});

describe('normalizeCoverFinderOptions', () => {
    test('keeps known values and replaces the rest with defaults', () => {
        expect(normalizeCoverFinderOptions({
            useHold: false, use180: false, dropMode: 'hard', mirror: 'include', timeLimitSec: 30,
        })).toEqual({
            useHold: false, use180: false, dropMode: 'hard', mirror: 'include', timeLimitSec: 30,
            condition: 'none', tspinLines: 0, tspinMini: true,
        });
        // Only was dropped; the option itself is no longer a choice
        expect(normalizeCoverFinderOptions({ mirror: 'only' as any }).mirror).toBe('off');
        expect(normalizeCoverFinderOptions({ mirror: 'both' as any, timeLimitSec: 7, useHold: 'x' as any }))
            .toEqual(defaultCoverFinderOptions);
    });

    test('keeps the PC finder condition and its T-spin details', () => {
        expect(normalizeCoverFinderOptions({ condition: 'tspin', tspinLines: 2, tspinMini: false }))
            .toMatchObject({ condition: 'tspin', tspinLines: 2, tspinMini: false });
        expect(normalizeCoverFinderOptions({ condition: 'allspin' as any, tspinLines: 5 as any, tspinMini: 1 as any }))
            .toMatchObject({ condition: 'none', tspinLines: 0, tspinMini: true });
    });
});

describe('a run', () => {
    test('progress, then done, keeps the counts and adds fail queues and representatives', () => {
        let run = startCoverRun(5, origin(2), 10, 1000);
        expect(run.setups).toEqual([{ success: 0, plainSuccess: 0 }, { success: 0, plainSuccess: 0 }]);
        run = applyCoverResponse(run, {
            runId: 5, type: 'prepared', states: [3, 4], buildable: [true, false], conditionReachable: [true, false],
        }, 1100);
        expect(run.setups[1]).toEqual({
            success: 0, plainSuccess: 0, states: 4, buildable: false, conditionReachable: false,
        });
        run = applyCoverResponse(run, {
            runId: 5, type: 'progress',
            ...delta({ newRepresentatives: [{ setup: 0, hold: 0, queue: 'O', steps: [] }] }),
        }, 1200);
        expect(run.status).toBe('running');
        expect(run.setups[0].representative!.queue).toBe('O');
        run = applyCoverResponse(run, {
            runId: 5, type: 'done', ...delta({ processed: 10, newFailQueues: ['SSS'] }),
        }, 1500);
        expect(run.status).toBe('done');
        expect(run.failQueues).toEqual(['ZZZ', 'SSS']);
        expect(run.elapsedMs).toBe(500);
        expect(run.setups[0].representative).toBeDefined();
    });

    test('keeps the counts without the condition apart from the conditional ones', () => {
        let run = startCoverRun(5, origin(2), 10, 1000);
        run = applyCoverResponse(run, {
            runId: 5, type: 'done',
            ...delta({
                processed: 10, unionSuccess: 4, unionFail: 6, setupSuccess: [4, 0],
                plainUnionSuccess: 9, setupPlainSuccess: [8, 5],
            }),
        }, 1500);
        expect(run.plainUnionSuccess).toBe(9);
        expect(run.setups.map(setup => [setup.success, setup.plainSuccess])).toEqual([[4, 8], [0, 5]]);
        expect(coverPlainBuildFails(run)).toBe(5);
    });

    test('a stop keeps the reason, an error keeps the message, a cancel only applies while running', () => {
        const run = startCoverRun(1, origin(2), 10, 0);
        expect(applyCoverResponse(run, { runId: 1, type: 'stopped', reason: 'time', ...delta({}) }, 10).stopReason)
            .toBe('time');
        expect(applyCoverResponse(run, { runId: 1, type: 'error', message: 'x' }, 10))
            .toMatchObject({ status: 'failed', errorMessage: 'x' });
        const cancelled = cancelCoverRun(run, 20);
        expect(cancelled).toMatchObject({ status: 'stopped', stopReason: 'cancel', elapsedMs: 20 });
        expect(cancelCoverRun(cancelled, 30)).toBe(cancelled);
    });

    test('sorts by rate with ties in input order', () => {
        const run = {
            ...startCoverRun(1, origin(3), 10, 0),
            setups: [{ success: 2, plainSuccess: 2 }, { success: 5, plainSuccess: 5 }, { success: 2, plainSuccess: 2 }],
        };
        expect(sortCoverSetups(run, 'rate')).toEqual([1, 0, 2]);
        expect(sortCoverSetups(run, 'input')).toEqual([0, 1, 2]);
    });
});

describe('a new document', () => {
    test('stops the run, clears the input and makes late messages stale', () => {
        const stop = jest.fn();
        const clear = jest.fn();
        coverFinderRuntime.stop = stop;
        coverFinderRuntime.clearCaches = clear;
        const coverFinder = {
            ...initialCoverFinderState,
            input: { ...initialCoverFinderState.input, queueText: '*p7' },
            run: startCoverRun(4, origin(1), 1, 0),
        };
        const next = resetCoverFinderStateForNewDocument({ coverFinder })!.coverFinder;
        expect(stop).toHaveBeenCalled();
        expect(clear).toHaveBeenCalled();
        expect(next.run).toMatchObject({ status: 'idle', runId: 5 });
        expect(next.input).toBe(initialCoverFinderState.input);
        expect(next.options).toBe(coverFinder.options);
        expect(resetCoverFinderStateForNewDocument({ coverFinder: initialCoverFinderState })).toBeUndefined();
    });
});

describe('a congruent run', () => {
    const congruentOrigin = (mirror: 'off' | 'include'): CoverRunOrigin => ({
        ...origin(0),
        selection: { ...origin(0).selection, mirror, source: 'congruent' },
        shapes: [{ page: 0, mirror: false, pieceCount: 1, preview: new Field({}) }],
    });
    const prepared = {
        type: 'prepared' as const,
        runId: 1,
        states: [3, 5],
        buildable: [true, true],
        conditionReachable: [true, false],
        congruent: {
            outcome: 'ok' as const,
            shapeOutcomes: ['ok' as const],
            count: { kind: 'exact' as const, count: 2 },
            shapeStates: [9],
            setups: [
                {
                    placements: [{ piece: Piece.O, cells: [0, 1, 10, 11] }],
                    shape: 0, groups: 1, mirrorOf: null, mirror: false,
                },
                {
                    placements: [{ piece: Piece.I, cells: [2, 3, 4, 5] }],
                    shape: 0, groups: 1, mirrorOf: null, mirror: true,
                },
            ],
        },
    };

    test('has its groups from the start and no setups until the worker prepares them', () => {
        expect(startCoverRun(1, congruentOrigin('off'), 10, 0).groupSuccess).toEqual([0]);
        expect(startCoverRun(1, congruentOrigin('include'), 10, 0).groupSuccess).toEqual([0, 0]);
        const run = startCoverRun(1, congruentOrigin('off'), 10, 0);
        expect(run.setups).toEqual([]);
        const stopped = applyCoverResponse(run, { ...delta({ processed: 0, unionSuccess: 0, unionFail: 0,
            setupSuccess: [], setupPlainSuccess: [], plainUnionSuccess: 0, groupSuccess: [0], newFailQueues: [] }),
            type: 'stopped', runId: 1, reason: 'time' }, 5);
        expect(stopped.setups).toEqual([]);
        expect(stopped.origin!.targets).toEqual([]);
        expect(stopped.congruent).toBeUndefined();
    });

    test('prepared makes the origin targets and the setups together, in one order', () => {
        const run = applyCoverResponse(startCoverRun(1, congruentOrigin('off'), 10, 0), prepared, 5);
        expect(run.congruent).toEqual({ outcome: 'ok', count: { kind: 'exact', count: 2 }, shapeStates: [9] });
        expect(run.origin!.targets.length).toBe(2);
        expect(run.setups.length).toBe(2);
        expect(run.origin!.targets[1]).toMatchObject({
            label: { kind: 'congruent', index: 1, mirror: true, page: null },
            pieces: 'I', pieceCount: 1, canDrawDiagram: true,
        });
        expect(run.origin!.targets[0].preview.get(1, 1)).toBe(Piece.O);
        expect(run.setups[1]).toEqual({
            success: 0, plainSuccess: 0, buildable: true, states: 5, conditionReachable: false, shape: 0,
        });
    });

    test('over several pages, names the page of each setup and rates each shape', () => {
        const pages: CoverRunOrigin = {
            ...congruentOrigin('off'),
            selection: { ...origin(0).selection, source: 'congruentMultiPage' },
            shapes: [1, 4].map(page => ({ page, mirror: false, pieceCount: 1, preview: new Field({}) })),
        };
        const started = startCoverRun(1, pages, 10, 0);
        expect(started.groupSuccess).toEqual([0]);
        expect(started.shapes).toEqual([{ success: 0, plainSuccess: 0 }, { success: 0, plainSuccess: 0 }]);
        const setups = prepared.congruent.setups.map((setup, shape) => ({ ...setup, shape }));
        let run = applyCoverResponse(started, {
            ...prepared,
            congruent: { ...prepared.congruent, setups, shapeOutcomes: ['ok', 'conditionUnreachable'] },
        }, 5);
        expect(run.origin!.targets.map(target => target.label)).toEqual([
            { kind: 'congruent', index: 0, mirror: false, page: 1 },
            { kind: 'congruent', index: 1, mirror: true, page: 4 },
        ]);
        expect(run.setups.map(setup => setup.shape)).toEqual([0, 1]);
        run = applyCoverResponse(run, {
            ...delta({ shapeSuccess: [3, 0], shapePlainSuccess: [3, 2] }), type: 'progress', runId: 1,
        }, 6);
        expect(run.shapes).toEqual([
            { success: 3, plainSuccess: 3, outcome: 'ok' },
            { success: 0, plainSuccess: 2, outcome: 'conditionUnreachable' },
        ]);
    });

    test('keeps the first example and the Minimal set of a finished run', () => {
        let run = applyCoverResponse(startCoverRun(1, congruentOrigin('off'), 10, 0), prepared, 5);
        const example = (queue: string) => ({ queue, setup: -1, hold: 0 as const, steps: [] });
        run = applyCoverResponse(run, {
            ...delta({ setupSuccess: [3, 0], setupPlainSuccess: [3, 0] }), type: 'progress', runId: 1,
            newUnionRepresentative: example('OI'),
        }, 6);
        run = applyCoverResponse(run, {
            ...delta({ setupSuccess: [3, 0], setupPlainSuccess: [3, 0] }), type: 'done', runId: 1,
            newUnionRepresentative: example('IO'), minimal: { setups: [0], optimal: true },
        }, 7);
        expect(run.unionRepresentative!.queue).toBe('OI');
        expect(run.minimal).toEqual({ setups: [0], optimal: true });
        expect(run.status).toBe('done');
    });
});

describe('the list of a congruent run', () => {
    const run = (successes: number[], minimal?: number[]) => ({
        ...startCoverRun(1, { ...origin(0), selection: { ...origin(0).selection, source: 'congruent' } }, 10, 0),
        setups: successes.map(success => ({ success, plainSuccess: success })),
        ...(minimal !== undefined ? { minimal: { setups: minimal, optimal: true } } : {}),
    });
    const order = (length: number) => Array.from({ length }, (_, index) => length - 1 - index);

    test('the UI of a new run starts from these values', () => {
        expect(COVER_RESULT_UI).toEqual({
            listLimit: 50, minimalOnly: false, previewExample: false, shapeFilter: null,
        });
        expect(defaultCoverUiState).toMatchObject(COVER_RESULT_UI);
    });

    test('never lists 0%, keeps the order and cuts at the limit', () => {
        const ui = { ...defaultCoverUiState, listLimit: 2 };
        expect(coverListOf(run([0, 3, 1, 2]), ui, order(4))).toEqual({ matching: [3, 2, 1], shown: [3, 2] });
        expect(coverListOf(run([0, 3, 1, 2]), { ...ui, listLimit: 50 }, order(4)))
            .toEqual({ matching: [3, 2, 1], shown: [3, 2, 1] });
        expect(coverListOf(run([0, 0]), defaultCoverUiState, order(2))).toEqual({ matching: [], shown: [] });
    });

    test('Minimal shows its setups', () => {
        const ui = { ...defaultCoverUiState, minimalOnly: true };
        expect(coverListOf(run([0, 3, 1, 2], [1, 3]), ui, order(4)).matching).toEqual([3, 1]);
        // Without a Minimal set the chip has nothing to show: the list stays as it was
        expect(coverListOf(run([0, 3, 1, 2]), ui, order(4)).matching).toEqual([3, 2, 1]);
    });

    test('a picked page lists only its own setups, together with Minimal', () => {
        const base = run([0, 3, 1, 2], [1, 3]);
        const paged = { ...base, setups: base.setups.map((setup, index) => ({ ...setup, shape: index < 2 ? 0 : 1 })) };
        const ui = { ...defaultCoverUiState, shapeFilter: 1 };
        expect(coverListOf(paged, ui, order(4)).matching).toEqual([3, 2]);
        expect(coverListOf(paged, { ...ui, shapeFilter: 0 }, order(4)).matching).toEqual([1]);
        expect(coverListOf(paged, { ...ui, minimalOnly: true }, order(4)).matching).toEqual([3]);
        expect(coverListOf(paged, { ...ui, shapeFilter: null }, order(4)).matching).toEqual([3, 2, 1]);
    });

    test('numbers the listed setups in the order they were found, whatever the list order', () => {
        expect(congruentDisplayNumbers(run([0, 3, 0, 1, 2]))).toEqual([null, 1, null, 2, 3]);
        expect(congruentDisplayNumbers(run([0, 0]))).toEqual([null, null]);
        expect(congruentDisplayNumbers(run([]))).toEqual([]);
    });

    test('other sources list every setup', () => {
        const colored = { ...run([0, 1]), origin: origin(2) };
        expect(coverListOf(colored, defaultCoverUiState, [0, 1])).toEqual({ matching: [0, 1], shown: [0, 1] });
    });
});
