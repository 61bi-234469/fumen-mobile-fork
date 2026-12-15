import { parseQueueStateComment } from '../../cold_clear/queueParser';
import { Piece } from '../../enums';
import { Field } from '../../fumen/field';
import { Page } from '../../fumen/types';
import { advanceStats, computeInputStats, evaluatePlacement, InputStats } from '../../input_stats';
import { PageFieldOperation, Pages, recomputeQuizFlags } from '../../pages';
import { runPcFinderSearch } from '../search';
import { buildSolutionPages, clearPcFinderThumbnailPages, getPcFinderThumbnailPages } from '../solution_pages';
import { PcFinderRequest, PcFinderResponse, PcFinderSolution } from '../types';

const toField = (rows: number[]): Field => {
    const field = new Field({});
    rows.forEach((row, y) => {
        for (let x = 0; x < 10; x += 1) {
            if ((row >> x) & 1) {
                field.setToPlayField(x + y * 10, Piece.Gray);
            }
        }
    });
    return field;
};

const search = (overrides: Partial<PcFinderRequest>): PcFinderSolution[] => {
    const solutions: PcFinderSolution[] = [];
    const post = (response: PcFinderResponse) => {
        if (response.type !== 'error') {
            solutions.push(...response.newSolutions);
        }
    };
    runPcFinderSearch({
        runId: 1,
        rows: [63, 63, 63, 63],
        hold: 0,
        queues: { kind: 'pattern', pattern: '[ILJSZ]p5', length: 5 },
        rotationSystem: 'srs',
        use180: false,
        softdrop: true,
        useHold: true,
        solutionLimit: 500,
        timeLimitMs: 600000,
        enumerateTimeLimitMs: 600000,
        memoLimit: 8000000,
        ...overrides,
    }, { post, now: () => 0 });
    return solutions;
};

const ROWS = [63, 63, 63, 63];

// A page after the last placement, as the editor would add it, so the last move is counted too
const withCheckPage = (pages: Page[]): Page[] => recomputeQuizFlags([
    ...pages,
    {
        index: pages.length,
        field: { ref: pages.length - 1 },
        comment: { ref: pages.length - 1 },
        flags: { ...pages[pages.length - 1].flags, lock: true, quiz: true },
    },
]);

describe('pc finder solution pages', () => {
    const solutions = search({});

    test('the search found solutions that use every way of holding but the last', () => {
        const uses = new Set<string>();
        solutions.forEach(solution => solution.steps.forEach(step => uses.add(step.hold)));
        expect(solutions.length).toBeGreaterThan(20);
        expect(uses.has('none') && uses.has('swap') && uses.has('stock')).toBe(true);
    });

    test('every page rests on its board, owns its field and comment, and names the placed piece as CURRENT', () => {
        for (const solution of solutions) {
            const pages = buildSolutionPages(toField(ROWS), solution, true);
            expect(pages).not.toBeNull();
            if (pages === null) {
                continue;
            }
            expect(pages.length).toBe(solution.steps.length);
            const pagesObj = new Pages(pages);
            pages.forEach((page, index) => {
                const piece = page.piece!;
                const before = pagesObj.getField(index, PageFieldOperation.Command);
                const { x, y } = piece.coordinate;
                expect(before.canPut(piece.type, piece.rotation, x, y)).toBe(true);
                expect(before.isOnGround(piece.type, piece.rotation, x, y)).toBe(true);
                expect(page.field.obj).toBeDefined();
                expect(page.field.ref).toBeUndefined();
                expect(page.comment.ref).toBeUndefined();
                expect(page.flags).toEqual({ lock: true, mirror: false, rise: false, colorize: true, quiz: true });
                const parsed = parseQueueStateComment(page.comment.text!);
                expect(parsed).not.toBeNull();
                expect(parsed!.current).toBe(piece.type);
                expect(() => pagesObj.getComment(index)).not.toThrow();
            });
            const after = pagesObj.getField(pages.length - 1, PageFieldOperation.All);
            for (let y = 0; y < 23; y += 1) {
                for (let x = 0; x < 10; x += 1) {
                    expect(after.get(x, y)).toBe(Piece.Empty);
                }
            }
        }
    });

    test('the comments follow the hold action of each step', () => {
        const solution = solutions.find(candidate => candidate.steps.some(step => step.hold === 'stock'))!;
        const pages = buildSolutionPages(toField(ROWS), solution, false)!;
        let hold = '';
        let rest = solution.queue;
        solution.steps.forEach((step, index) => {
            let current = '';
            if (step.hold === 'none') {
                current = rest[0];
                rest = rest.slice(1);
            } else if (step.hold === 'swap') {
                current = hold;
                hold = rest[0];
                rest = rest.slice(1);
            } else if (step.hold === 'stock') {
                hold = rest[0];
                current = rest[1];
                rest = rest.slice(2);
            }
            expect(pages[index].comment.text).toBe(`#Q=[${hold}](${current})${rest}`);
            expect(pages[index].flags.colorize).toBe(false);
        });
    });

    test('a held piece placed after the draws run out is written as CURRENT with nothing else', () => {
        const oneRow = [1023 & ~(15 << 3)];
        const [solution] = search({ rows: oneRow, hold: Piece.I, queues: { kind: 'fixed', draws: [] } });
        const pages = buildSolutionPages(toField(oneRow), solution, true)!;
        expect(pages.map(page => page.comment.text)).toEqual(['#Q=[](I)']);
    });

    test('a step that does not fit the board or the queue is refused', () => {
        const solution = solutions[0];
        const steps = solution.steps.map((step, i) => (i === 0 ? { ...step, y: step.y + 3 } : step));
        const floating = { ...solution, steps };
        expect(buildSolutionPages(toField(ROWS), floating, true)).toBeNull();
        expect(buildSolutionPages(toField(ROWS), { ...solution, queue: 'OOOOO' }, true)).toBeNull();
    });

    test('INPUT statistics of the imported pages match a step-by-step evaluation', () => {
        for (const solution of solutions.slice(0, 30)) {
            const pages = buildSolutionPages(toField(ROWS), solution, true)!;
            const field = toField(ROWS);
            let expected: InputStats = { b2bChain: 0, renChain: 0, pieces: 0, lines: 0, perfectClears: 0 };
            for (const page of pages) {
                const result = evaluatePlacement(field, page.piece!, 'ppt', undefined);
                expected = advanceStats(expected, result, 'ppt');
                field.put(page.piece!);
                field.clearLine();
            }
            const checked = withCheckPage(pages);
            const stats = computeInputStats(checked, checked.length - 1, 'srs');
            expect(stats.pieces).toBe(solution.steps.length);
            expect(stats.lines).toBe(4);
            expect(stats.perfectClears).toBe(expected.perfectClears);
            expect(stats.perfectClears).toBeGreaterThanOrEqual(1);
            expect(stats.b2bChain).toBe(expected.b2bChain);
            expect(stats.renChain).toBe(expected.renChain);
        }
    });
});

describe('pc finder thumbnail pages', () => {
    test('one array per solution, showing every piece on the origin board', () => {
        clearPcFinderThumbnailPages();
        const [solution] = search({});
        const origin = toField(ROWS);
        const pages = getPcFinderThumbnailPages(origin, solution);
        expect(getPcFinderThumbnailPages(origin, solution)).toBe(pages);
        const field = pages[0].field.obj!;
        for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < 10; x += 1) {
                expect(field.get(x, y)).not.toBe(Piece.Empty);
            }
        }
        expect(field.get(0, 0)).toBe(Piece.Gray);
        expect(origin.get(9, 0)).toBe(Piece.Empty);
        clearPcFinderThumbnailPages();
        expect(getPcFinderThumbnailPages(origin, solution)).not.toBe(pages);
    });
});
