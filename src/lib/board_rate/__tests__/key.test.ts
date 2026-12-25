import { defaultCoverFinderOptions, defaultCoverUiState, initialCoverFinderInput } from '../../cover_finder/state';
import { Piece, Rotation } from '../../enums';
import { Field } from '../../fumen/field';
import { Page } from '../../fumen/types';
import { resolvePcFinderBoard } from '../../pc_finder/start';
import { defaultPcFinderOptions, defaultPcFinderUiState } from '../../pc_finder/state';
import { initialSolverQueueInput } from '../../solver_queue';
import { buildBoardRateKeys } from '../key';
import { planCoverRate, planPcRate } from '../plan';
import { BoardRateKeys, BoardRateKind, BoardRateLine, BoardRateSource } from '../types';

const pageOf = (extra: Partial<Page> = {}): Page => ({
    index: 0,
    field: { obj: new Field({}) },
    comment: { text: '' },
    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
    ...extra,
});

const sourceOf = (extra: Partial<BoardRateSource> = {}): BoardRateSource => ({
    pages: [pageOf()],
    pageIndex: 0,
    rotationSystem: 'srs',
    pcFinder: {
        options: defaultPcFinderOptions, input: initialSolverQueueInput, ui: defaultPcFinderUiState,
    },
    coverFinder: {
        options: defaultCoverFinderOptions, input: initialCoverFinderInput, ui: defaultCoverUiState,
    },
    ...extra,
});

const keysOf = (source: BoardRateSource, kinds: BoardRateKind[] = ['pc', 'cover']): BoardRateKeys => (
    buildBoardRateKeys(source, resolvePcFinderBoard(source.pages, source.pageIndex), kinds)
);

const PC: BoardRateLine[] = ['pc', 'pcMin'];
const ALL: BoardRateLine[] = [...PC, 'cover'];

// Which keys a change moves, from a board that allows 2, 4, 6... lines
const changedBy = (change: (source: BoardRateSource) => BoardRateSource | void): BoardRateLine[] => {
    const source = sourceOf();
    [0, 12, 13, 14].forEach(index => source.pages[0].field.obj!.setToPlayField(index, Piece.Gray));
    const before = keysOf(source);
    const after = keysOf(change(source) || source);
    return ALL.filter(line => before[line] !== after[line]);
};

describe('buildBoardRateKeys', () => {
    test('has a key only for the lines that are on, and the same key for the same board', () => {
        expect(keysOf(sourceOf(), [])).toEqual({});
        expect(Object.keys(keysOf(sourceOf(), ['cover']))).toEqual(['cover']);
        expect(keysOf(sourceOf())).toEqual(keysOf(sourceOf()));
        expect(changedBy(() => undefined)).toEqual([]);
    });

    test('changes when the page is edited in place', () => {
        expect(changedBy(({ pages }) => {
            pages[0].field.obj!.setToPlayField(1, Piece.Gray);
            pages[0].field.obj!.setToPlayField(0, Piece.Empty);
        })).toEqual(ALL);
        expect(changedBy(({ pages }) => {
            pages[0].commands = { pre: {
                'block-1': { type: 'block', x: 1, y: 0, piece: Piece.Gray },
                'block-0': { type: 'block', x: 0, y: 0, piece: Piece.Empty },
            } };
        })).toEqual(ALL);
        expect(changedBy(({ pages }) => {
            pages[0].piece = { type: Piece.T, rotation: Rotation.Spawn, coordinate: { x: 4, y: 0 } };
        })).toEqual(ALL);
        for (const flag of ['lock', 'rise', 'mirror'] as const) {
            expect(changedBy(({ pages }) => {
                pages[0].flags[flag] = !pages[0].flags[flag];
            })).toEqual(ALL);
        }
        expect(changedBy(({ pages }) => {
            pages[0].comment = { text: '#Q=[](I)TO' };
        })).toEqual(ALL);
    });

    test('follows a comment and a board kept on an earlier page', () => {
        const pages = [pageOf(), pageOf({ index: 1, field: { ref: 0 }, comment: { ref: 0 } })];
        const source = sourceOf({ pages, pageIndex: 1 });
        const first = keysOf(source);
        pages[0].comment = { text: '#Q=[](I)O' };
        const second = keysOf(source);
        expect(second.pc).not.toBe(first.pc);
        pages[0].field.obj!.setToPlayField(5, Piece.I);
        expect(keysOf(source).cover).not.toBe(second.cover);
    });

    test('a comment without a queue changes neither the keys nor what is calculated', () => {
        const source = sourceOf();
        // Four rows open on three columns, with an O in them
        for (let y = 0; y < 4; y += 1) {
            for (let x = 3; x < 10; x += 1) {
                source.pages[0].field.obj!.setToPlayField(x + y * 10, Piece.Gray);
            }
        }
        [1, 2, 11, 12].forEach(index => source.pages[0].field.obj!.setToPlayField(index, Piece.O));
        const resultOf = () => ({
            keys: keysOf(source), pc: planPcRate(source, 'pc', 1), cover: planCoverRate(source, 1),
        });
        const empty = resultOf();
        expect('request' in empty.pc && 'request' in empty.cover).toBe(true);
        for (const text of ['a note', 'I:TO', 'Q=[](I)TO']) {
            source.pages[0].comment = { text };
            expect(resultOf()).toEqual(empty);
        }
        source.pages[0].comment = { text: '#Q=[](I)TO' };
        const queued = resultOf();
        expect(queued.keys.pc).not.toBe(empty.keys.pc);
        expect(queued.keys.cover).not.toBe(empty.keys.cover);
    });

    test('a colour only matters to COVER', () => {
        expect(changedBy(({ pages }) => pages[0].field.obj!.setToPlayField(0, Piece.T))).toEqual(['cover']);
    });

    test('a page index or a rotation system changes both', () => {
        expect(changedBy(source => ({ ...source, rotationSystem: 'srsPlus' }))).toEqual(ALL);
        expect(changedBy(source => ({ ...source, pages: [source.pages[0], source.pages[0]], pageIndex: 1 })))
            .toEqual(ALL);
    });

    test('the settings and the input of one solver leave the other alone', () => {
        const pc = (part: Partial<BoardRateSource['pcFinder']>) => changedBy(source => (
            { ...source, pcFinder: { ...source.pcFinder, ...part } }
        ));
        const cover = (part: Partial<BoardRateSource['coverFinder']>) => changedBy(source => (
            { ...source, coverFinder: { ...source.coverFinder, ...part } }
        ));
        expect(pc({ options: { ...defaultPcFinderOptions, condition: 'b2b' } })).toEqual(PC);
        expect(pc({ input: { ...initialSolverQueueInput, queueText: '*p6' } })).toEqual(PC);
        expect(pc({ ui: { ...defaultPcFinderUiState, inputOriginPageIndex: 0 } })).toEqual(PC);
        expect(pc({ ui: { ...defaultPcFinderUiState, quizInputOriginPageIndex: 0 } })).toEqual(PC);
        expect(pc({ ui: { ...defaultPcFinderUiState, commentQueueText: '#Q=[](I)' } })).toEqual(PC);
        expect(cover({ options: { ...defaultCoverFinderOptions, mirror: 'include' } })).toEqual(['cover']);
        expect(cover({ input: { ...initialCoverFinderInput, holdPiece: Piece.I, holdTouched: true } }))
            .toEqual(['cover']);
    });

    test('the lines count as they are rated, not as they are set', () => {
        const linesTo = (lines: number) => changedBy(source => ({
            ...source, pcFinder: { ...source.pcFinder, options: { ...defaultPcFinderOptions, lines } },
        }));
        // Four either way
        expect(linesTo(5)).toEqual([]);
        expect(linesTo(6)).toEqual(['pc']);
        // Two, which are the fewest too
        expect(linesTo(3)).toEqual(PC);
        const source = sourceOf();
        source.pages[0].field.obj!.setToPlayField(0, Piece.Gray);
        expect(Object.keys(keysOf(source))).toEqual(['cover']);
    });

    test('settings without an effect on the rate change nothing', () => {
        expect(changedBy(source => ({
            ...source,
            pcFinder: {
                ...source.pcFinder,
                options: {
                    ...defaultPcFinderOptions,
                    solutionLimit: 100, findMinimal: true, timeLimitSec: 30, conditionTimeLimitSec: 30,
                },
                ui: { ...defaultPcFinderUiState, setupCollapsed: true, stepIndex: 2 },
            },
            coverFinder: {
                ...source.coverFinder,
                options: { ...defaultCoverFinderOptions, timeLimitSec: 30 },
                input: {
                    ...initialCoverFinderInput,
                    source: 'multiPage', pagesEnd: 1, rangeAll: false, rangeStart: 1, rangeEnd: 2,
                },
            },
        }))).toEqual([]);
    });
});
