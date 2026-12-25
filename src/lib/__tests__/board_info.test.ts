import { Piece, Rotation } from '../enums';
import { Field, PlayField } from '../fumen/field';
import { Page } from '../fumen/types';
import { resolveBoardInfo } from '../board_info';
import { PageFieldOperation, Pages } from '../pages';
import { resolvePcFinderBoard } from '../pc_finder/start';

// Rows are written top to bottom; the last one is y = 0
const pageOf = (rows: string[], extra: Partial<Page> = {}): Page => ({
    index: 0,
    field: { obj: rows.length > 0 ? new Field({ field: PlayField.load(...rows) }) : new Field({}) },
    comment: { text: '' },
    flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
    ...extra,
});
const infoOf = (rows: string[], extra?: Partial<Page>) => resolveBoardInfo([pageOf(rows, extra)], 0);
const o = (x: number, y: number) => ({ type: Piece.O, rotation: Rotation.Spawn, coordinate: { x, y } });

describe('resolveBoardInfo', () => {
    test('an empty board', () => {
        expect(infoOf([])).toEqual({ height: 0, blocks: 0, empty: 0, pcLines: 2 });
    });

    test('counts the cells below the highest block and gives the fewest lines for a perfect clear', () => {
        expect(infoOf(['____XXXXXX', '____XXXXXX'])).toEqual({ height: 2, blocks: 12, empty: 8, pcLines: 2 });
        // 18 empty cells in two rows; a third row makes 28
        expect(infoOf(['X_________', 'X_________'])).toEqual({ height: 2, blocks: 2, empty: 18, pcLines: 3 });
        expect(infoOf(['X_________', '__________'])).toEqual({ height: 2, blocks: 1, empty: 19, pcLines: null });
    });

    test('gives no line count above ten rows, with a filled row that stays, or with Rise', () => {
        const eleven = ['XX__XX____', ...Array.from({ length: 10 }, () => '__________')];
        expect(infoOf(eleven)).toMatchObject({ height: 11, blocks: 4, pcLines: null });
        const flags = { lock: false, mirror: false, colorize: true, rise: false, quiz: false };
        expect(infoOf(['XX________', 'XXXXXXXXXX'], { flags })).toMatchObject({ blocks: 12, pcLines: null });
        expect(infoOf(['XXXX______'], { flags: { ...flags, rise: true } })).toMatchObject({ blocks: 4, pcLines: null });
    });

    test('leaves out a piece that is not placed and locks a placed one, clearing its lines', () => {
        const rows = ['__XXXXXXX_', '__XXXXXXXX', '__XXXXXXXX'];
        expect(infoOf(rows, { piece: o(0, 10) })).toMatchObject({ height: 3, blocks: 23 });
        // The O fills the two lower rows; seven blocks drop to the floor
        expect(infoOf(rows, { piece: o(0, 0) })).toMatchObject({ height: 1, blocks: 7, empty: 3 });
    });
});

describe('resolvePcFinderBoard', () => {
    const cellsOf = (field: Field): Piece[] => (
        Array.from({ length: 240 }, (_, i) => field.get(i % 10, Math.floor(i / 10) - 1))
    );
    // The O fills the lower two rows, over a full row that only Lock clears; one gray cell waits below the field
    const rows = ['T_________', 'XXXXXXXXXX', '__XXXXXXXL', '__XXXXXXXX'];
    const flagSets = [true, false].flatMap(lock => [true, false].flatMap(rise => [true, false].map(mirror => (
        { lock, rise, mirror, colorize: true, quiz: false }
    ))));

    test.each<[string, Page['piece']]>([
        ['no piece', undefined], ['a placed piece', o(0, 0)], ['a piece in the air', o(4, 10)],
    ])('resolves the same board as the whole page: %s', (name, piece) => {
        for (const flags of flagSets) {
            const pages = [pageOf(rows, { piece, flags })];
            pages[0].field.obj!.add(3, -1, Piece.Gray);
            pages.push({
                ...pages[0], index: 1, field: { ref: 0 },
                commands: { pre: { 'block-55': { type: 'block', x: 5, y: 5, piece: Piece.S } } },
            });
            for (const index of [0, 1]) {
                const board = resolvePcFinderBoard(pages, index);
                // A piece that is not placed stays out of the search's board, whatever the flags say
                const pending = piece !== undefined && board.kind === 'pending';
                const operation = pending ? PageFieldOperation.Command : PageFieldOperation.All;
                expect(cellsOf(board.field)).toEqual(cellsOf(new Pages(pages).getField(index, operation)));
                expect(cellsOf(board.commandField))
                    .toEqual(cellsOf(new Pages(pages).getField(index, PageFieldOperation.Command)));
            }
            if (name === 'a placed piece') {
                expect(resolvePcFinderBoard(pages, 0).kind).toBe(flags.lock ? 'placed' : 'pending');
            }
        }
    });
});
