import { resolveCoverPlan } from '../../cover_finder/plan';
import { defaultCoverFinderOptions, defaultCoverUiState, initialCoverFinderInput } from '../../cover_finder/state';
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { Page } from '../../fumen/types';
import { resolvePcFinderPlan } from '../../pc_finder/plan';
import { resolvePcFinderBoard } from '../../pc_finder/start';
import { defaultPcFinderOptions, defaultPcFinderUiState } from '../../pc_finder/state';
import { initialSolverQueueInput, solverPlanQueueOf, SolverQueueInput } from '../../solver_queue';
import { BoardRateCondition } from '../conditions';
import { boardRateSettingsOf, pcRateLinesOf } from '../settings';
import { BoardRateSource } from '../types';

const FLAGS = { lock: true, mirror: false, colorize: true, rise: false, quiz: false };

// Rows filled from the given column on, the lowest first
const pageOf = (opens: number[], extra: Partial<Page> = {}): Page => {
    const field = new Field({});
    opens.forEach((open, y) => {
        for (let x = open; x < 10; x += 1) {
            field.setToPlayField(x + y * 10, Piece.Gray);
        }
    });
    return { index: 0, field: { obj: field }, comment: { text: '' }, flags: { ...FLAGS }, ...extra };
};

describe('pcRateLinesOf', () => {
    test.each<[string, number[], number, number[]]>([
        ['the setting, on a board as high', [3, 3, 3, 3], 4, [4]],
        ['what a cleared line leaves of it', [4, 4, 4], 4, [3]],
        ['the same with one row left, and the fewest', [4], 4, [3, 1]],
        ['the setting and the last two lines', [2, 2], 4, [4, 2]],
        ['the setting and the fewest on an empty board', [], 4, [4, 2]],
        ['the fewest, on a board that is higher', [2, 2, 2, 2, 2, 2], 4, [6]],
        ['none for an odd number of blocks', [3, 4], 4, []],
    ])('rates %s', (_, opens, setting, expected) => {
        expect(pcRateLinesOf(resolvePcFinderBoard([pageOf(opens)], 0), setting)).toEqual(expected);
    });

    test('rates nothing on a page with Rise or Mirror', () => {
        for (const flag of ['rise', 'mirror']) {
            const page = pageOf([2, 2], { flags: { ...FLAGS, [flag]: true } });
            expect(pcRateLinesOf(resolvePcFinderBoard([page], 0), 4)).toEqual([]);
        }
    });
});

describe('boardRateSettingsOf', () => {
    const settingsOf = (
        {
            page = pageOf([2, 2]), input = {}, ui = {}, options = {}, rotationSystem = 'srsPlus' as const, conditions,
        }: {
            page?: Page; input?: Partial<SolverQueueInput>; ui?: any; options?: any;
            rotationSystem?: BoardRateSource['rotationSystem']; conditions?: BoardRateCondition[];
        },
    ) => {
        const source: BoardRateSource = {
            rotationSystem,
            pages: [page],
            pageIndex: 0,
            pcFinder: {
                options: { ...defaultPcFinderOptions, ...options },
                input: { ...initialSolverQueueInput, ...input }, ui: { ...defaultPcFinderUiState, ...ui },
            },
            coverFinder: {
                options: { ...defaultCoverFinderOptions, ...options },
                input: { ...initialCoverFinderInput, ...input }, ui: { ...defaultCoverUiState, ...ui },
            },
            coverSource: 'colored',
        };
        const board = resolvePcFinderBoard(source.pages, 0);
        return {
            source,
            pc: boardRateSettingsOf(source, board, 'pc', conditions ?? [source.pcFinder.options.condition]),
            cover: boardRateSettingsOf(source, board, 'cover', conditions ?? [source.coverFinder.options.condition]),
        };
    };

    test.each<[string, Partial<SolverQueueInput>, string, any]>([
        ['*p7', {}, '', {}],
        ['[T] *p7', { holdPiece: Piece.T, holdTouched: true }, '', {}],
        ['*p7', { holdPiece: Piece.T, holdTouched: true }, '', { useHold: false }],
        ['[OI]p1,*p7', { queueText: ' [OI]p1, *p7 ' }, '', {}],
        ['[T] IOS', { queueFormat: 'slots', quizText: '#Q=[T](I)OS' }, '', {}],
        ['IOS', { queueFormat: 'quiz', quizText: '#Q=[](I)OS' }, '', {}],
        ['[L] JSZ', { queueFormat: 'slots' }, '#Q=[L](J)SZ', {}],
        ['[L] JSZ', { queueText: '' }, '#Q=[L](J)SZ', {}],
    ])('writes the queue as SOLVE sums it up: %s', (expected, input, text, options) => {
        // Typed on this page
        const ui = { inputOriginPageIndex: 0, quizInputOriginPageIndex: 0 };
        const page = pageOf([2, 2], { comment: { text } });
        [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([x, y]) => page.field.obj!.setToPlayField(x + y * 10, Piece.O));
        const withRoom = pageOf([2, 2], { comment: { text } });
        const { pc } = settingsOf({ input, ui, options, page: withRoom });
        const { cover, source } = settingsOf({ input, ui, options, page });
        expect([pc.queue, cover.queue]).toEqual([expected, expected]);
        const queue = solverPlanQueueOf(source.pcFinder.input);
        const common = { pageIndex: 0, rotationSystem: 'srsPlus' as const };
        expect(resolvePcFinderPlan({
            ...common, ...queue, pages: [withRoom], nodeId: null, options: { ...source.pcFinder.options, lines: 2 },
        }).queueLabel).toBe(expected.toUpperCase());
        expect(resolveCoverPlan({
            ...common, pages: [page], options: source.coverFinder.options,
            tree: { enabled: false, nodes: [], rootId: null, activeNodeId: null }, input: source.coverFinder.input,
        }).queueLabel).toBe(expected.toUpperCase());
    });

    test('takes the placed piece out for PC, and leaves out a queue that is not of this page', () => {
        const piece = { type: Piece.I, rotation: Rotation.Spawn, coordinate: { x: 1, y: 0 } };
        const page = pageOf([4, 4], { piece, comment: { text: '#Q=[L](I)SZ' } });
        const { pc, cover } = settingsOf({ page });
        expect([pc.queue, cover.queue]).toEqual(['[L] SZ', '[L] ISZ']);
        const other = settingsOf({
            input: { queueFormat: 'slots', quizText: '#Q=[](I)OS' }, ui: { quizInputOriginPageIndex: 3 },
        });
        expect([other.pc.queue, other.cover.queue]).toEqual(['', '']);
    });

    test('shows a text that cannot be read as it was typed', () => {
        expect(settingsOf({ input: { queueText: '*p9' } }).pc.queue).toBe('*p9');
    });

    test('names the settings that are not at their default and change the rate', () => {
        expect(settingsOf({}).pc.changed).toEqual([]);
        const options = { useHold: false, use180: false, dropMode: 'hard', tspinMini: false, condition: 'tspin' };
        const all = settingsOf({ options: { ...options, mirror: 'include' } });
        expect(all.pc.changed).toEqual(['holdOff', 'no180', 'hardDrop', 'miniOff', 'mirror']);
        const { pc, cover } = settingsOf({ options });
        expect([pc.changed, cover.changed]).toEqual(Array(2).fill(['holdOff', 'no180', 'hardDrop', 'miniOff']));
        // SRS has no 180° spin, and minis only matter to a T-spin
        expect(settingsOf({ options: { ...options, condition: 'b2b' }, rotationSystem: 'srs' }).pc.changed)
            .toEqual(['holdOff', 'hardDrop']);
        // The conditions shown count, not the one set in SOLVE
        expect(settingsOf({ options: { tspinMini: false }, conditions: ['none', 'tsd'] }).pc.changed)
            .toEqual(['miniOff']);
        expect(settingsOf({ options: { solutionLimit: 100, findMinimal: true, timeLimitSec: 30 } }).pc.changed)
            .toEqual([]);
    });
});
