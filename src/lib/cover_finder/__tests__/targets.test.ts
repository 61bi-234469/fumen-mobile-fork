import { Piece, Rotation } from '../../enums';
import { Field, PlayField } from '../../fumen/field';
import { Move, Page } from '../../fumen/types';
import { TreeNode } from '../../fumen/tree_types';
import { PageFieldOperation, Pages, recomputeQuizFlags } from '../../pages';
import { PcFinderTreeRef } from '../../pc_finder/plan';
import {
    clearCoverCongruentCache, CoverTargetInput, CoverTargets, resolveCoverTargets,
} from '../targets';
import { coverPlacementId, coverSetupId } from '../types';

// Rows are written top to bottom; the last one is y = 0
const fieldOf = (...rows: string[]): Field => new Field({ field: PlayField.load(...rows) });

interface PageSpec {
    field?: Field;
    comment?: string;
    piece?: Move;
    lock?: boolean;
    rise?: boolean;
}

const buildPages = (specs: PageSpec[]): Page[] => recomputeQuizFlags(specs.map((spec, index) => ({
    index,
    field: spec.field !== undefined || index === 0 ? { obj: spec.field || new Field({}) } : { ref: index - 1 },
    comment: spec.comment !== undefined || index === 0 ? { text: spec.comment || '' } : { ref: 0 },
    piece: spec.piece,
    flags: { lock: spec.lock !== false, mirror: false, colorize: true, rise: spec.rise === true, quiz: false },
})));

const move = (type: Piece, x: number, y: number, rotation: Rotation = Rotation.Spawn): Move => (
    { type, rotation, coordinate: { x, y } }
);

const NO_TREE: PcFinderTreeRef = { enabled: false, nodes: [], rootId: null, activeNodeId: null };

const resolve = (pages: Page[], overrides: Partial<CoverTargetInput>): CoverTargets => resolveCoverTargets({
    pages,
    pageIndex: 0,
    tree: NO_TREE,
    source: 'colored',
    pagesEnd: null,
    rangeAll: true,
    rangeStart: 0,
    rangeEnd: 0,
    mirror: 'off',
    ...overrides,
});

const cellsOf = (targets: CoverTargets, index = 0) => (
    targets.targets[index].placements.map(p => coverPlacementId(p)).sort()
);

describe('colored board', () => {
    test('splits each colour into its pieces, keeping a row the colours fill', () => {
        const pages = buildPages([{
            lock: false,
            field: fieldOf(
                'OO__T_____',
                'OO_TTT____',
                'XXXXXXIIII',
            ),
        }]);
        const targets = resolve(pages, {});
        expect(targets.error).toBeNull();
        expect(cellsOf(targets)).toEqual([
            `${Piece.I}:6.7.8.9`, `${Piece.O}:10.11.20.21`, `${Piece.T}:13.14.15.24`,
        ].sort());
        expect(targets.baseRows[0]).toBe(0b0000111111);
        expect(targets.baseRows[1]).toBe(0);
        expect(targets.targets[0].canDrawDiagram).toBe(true);
    });

    test('reports cells that are not whole pieces', () => {
        const base = { lock: false };
        expect(resolve(buildPages([{ ...base, field: fieldOf('OOO_______') }]), {}).error)
            .toEqual({ code: 'notMultipleOfFour', page: 0, piece: Piece.O });
        expect(resolve(buildPages([{ ...base, field: fieldOf('TTTT______') }]), {}).error)
            .toEqual({ code: 'shape', page: 0, piece: Piece.T });
        const square = fieldOf('IIII______', 'IIII______', 'IIII______', 'IIII______');
        expect(resolve(buildPages([{ ...base, field: square }]), {}).error)
            .toEqual({ code: 'ambiguous', page: 0, piece: Piece.I });
        expect(resolve(buildPages([{ ...base, field: fieldOf('XXXXXXXXXX', 'TTT_______', '_T________') }]), {}).error)
            .toEqual({ code: 'baseFilledLine', page: 0 });
        expect(resolve(buildPages([{ ...base }]), {}).error).toEqual({ code: 'noColored', page: 0 });
    });

    test('a piece split by a row that another piece fills is one piece', () => {
        // The S clears row 1, which joins the T's stem in row 0 to its other cells in row 2
        const pages = buildPages([{
            lock: false,
            field: fieldOf(
                'XXXXXTTTXX',
                'XXXXXSSXXX',
                'XXXXSSTXXX',
            ),
        }]);
        const targets = resolve(pages, {});
        expect(targets.error).toBeNull();
        expect(cellsOf(targets)).toEqual([`${Piece.S}:4.5.15.16`, `${Piece.T}:6.25.26.27`].sort());
        expect(targets.targets[0].canDrawDiagram).toBe(true);
    });

    test('a piece can be split by several rows, together or apart', () => {
        const together = fieldOf('I_________', 'I_________', 'XXXXXXOOXX', 'XXXXXXOOXX', 'I_________', 'I_________');
        expect(cellsOf(resolve(buildPages([{ lock: false, field: together }]), {})))
            .toEqual([`${Piece.I}:0.10.40.50`, `${Piece.O}:26.27.36.37`]);
        const apart = fieldOf('I_________', 'I_________', 'XXXXXXOOXX', 'I_____OO__', 'XXXXXXTTTX', 'I______T__');
        expect(cellsOf(resolve(buildPages([{ lock: false, field: apart }]), {})))
            .toEqual([`${Piece.I}:0.20.40.50`, `${Piece.O}:26.27.36.37`, `${Piece.T}:7.16.17.18`]);
    });

    test('a row that is not full does not split a piece', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('XXXXXTTTXX', 'XXXXXSSXX_', 'XXXXSSTXXX') }]);
        expect(resolve(pages, {}).error).toEqual({ code: 'shape', page: 0, piece: Piece.T });
    });

    test('cells are read as split pieces only when they have to be', () => {
        // Four upright I split by row 1 would fit too
        const whole = fieldOf('IIII______', 'IIII______', 'IIII______', 'XXXXXXXXOO', 'IIII____OO');
        expect(cellsOf(resolve(buildPages([{ lock: false, field: whole }]), {}))).toEqual([
            `${Piece.I}:0.1.2.3`, `${Piece.I}:20.21.22.23`, `${Piece.I}:30.31.32.33`, `${Piece.I}:40.41.42.43`,
            `${Piece.O}:8.9.18.19`,
        ]);
        // Every L here is split, in more than one way
        const many = fieldOf(
            'LLLL______', 'XXXXXXIIII', 'LLLL______', 'XXXXXXIIII', 'LLLL______', 'XXXXXXIIII', 'LLLL______',
        );
        expect(resolve(buildPages([{ lock: false, field: many }]), {}).error)
            .toEqual({ code: 'ambiguous', page: 0, piece: Piece.L });
    });

    test('the reading with the fewest split pieces is taken, however many more there are', () => {
        const well = (...heights: number[]) => fieldOf(...heights.flatMap((height, k) => (
            Array.from({ length: height }, () => (k % 2 === 0 ? 'IXXXXXXXXX' : 'XXXXXXXXOO'))
        )));
        const upright = (targets: CoverTargets) => cellsOf(targets).filter(id => id.startsWith(`${Piece.I}:`));
        // Every row is full, so any four I cells could be one piece
        expect(upright(resolve(buildPages([{ lock: false, field: well(2, 2, 4, 2, 2) }]), {})))
            .toEqual([`${Piece.I}:0.10.100.110`, `${Piece.I}:40.50.60.70`]);
        expect(upright(resolve(buildPages([{ lock: false, field: well(2, 2, 8, 2, 2) }]), {})))
            .toEqual([`${Piece.I}:0.10.140.150`, `${Piece.I}:40.50.60.70`, `${Piece.I}:80.90.100.110`]);
    });

    test('a colour with too many ways to try is not read', () => {
        const pages = buildPages([{
            lock: false, field: fieldOf(...Array.from({ length: 22 }, () => 'IIXXXXXXXX')),
        }]);
        expect(resolve(pages, {}).error).toEqual({ code: 'shape', page: 0, piece: Piece.I });
    });

    test('a deep well of one colour is read without trying every split', () => {
        const pages = buildPages([{
            lock: false, field: fieldOf(...Array.from({ length: 20 }, () => 'IXXXXXXXXX')),
        }]);
        expect(cellsOf(resolve(pages, {}))).toHaveLength(5);
    });

    test('two separate pieces of one colour are both found', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('OO____OO__', 'OO____OO__') }]);
        expect(cellsOf(resolve(pages, {}))).toEqual([`${Piece.O}:0.1.10.11`, `${Piece.O}:6.7.16.17`]);
    });

    test('a placed piece counts and its full row is not cleared', () => {
        const pages = buildPages([{ field: fieldOf('XXXXXX____'), piece: move(Piece.I, 7, 0) }]);
        const targets = resolve(pages, {});
        expect(targets.error).toBeNull();
        expect(cellsOf(targets)).toEqual([`${Piece.I}:6.7.8.9`]);
    });

    test('Lock without a piece does not clear the drawn row', () => {
        const pages = buildPages([{ field: fieldOf('XXXXXXIIII') }]);
        expect(cellsOf(resolve(pages, {}))).toEqual([`${Piece.I}:6.7.8.9`]);
    });

    test('a piece in the air is ignored', () => {
        const pages = buildPages([{ field: fieldOf('OO________', 'OO________'), piece: move(Piece.T, 4, 10) }]);
        expect(cellsOf(resolve(pages, {}))).toEqual([`${Piece.O}:0.1.10.11`]);
    });
});

// Pages as INPUT makes them: each page places one piece and the next page starts from the result
const sequence = (base: Field, moves: (Move | undefined)[]): Page[] => {
    const pages = buildPages([{ field: base, piece: moves[0], lock: true }]);
    const accessor = new Pages(pages);
    for (let k = 1; k < moves.length; k += 1) {
        accessor.insertRefPage(k);
        accessor.pages[k].piece = moves[k];
        accessor.pages[k].flags.lock = true;
    }
    return accessor.pages;
};

describe('page sequence', () => {
    test('a placed origin page is the first placement', () => {
        const pages = sequence(new Field({}), [move(Piece.I, 1, 0), move(Piece.O, 4, 0), move(Piece.T, 7, 0)]);
        const targets = resolve(pages, { source: 'pages' });
        expect(targets.error).toBeNull();
        expect(targets.targets[0].label).toEqual({ kind: 'path', from: 0, to: 2, mirror: false });
        expect(targets.targets[0].placements.map(p => p.piece)).toEqual([Piece.I, Piece.O, Piece.T]);
        expect(targets.pageEnds).toEqual([0, 1, 2]);
        expect(resolve(pages, { source: 'pages', pagesEnd: 1 }).targets[0].placements.length).toBe(2);
    });

    test('an origin without a piece starts from the next page', () => {
        const pages = sequence(new Field({}), [undefined, move(Piece.I, 1, 0), move(Piece.O, 4, 0)]);
        const targets = resolve(pages, { source: 'pages' });
        expect(targets.targets[0].label).toEqual({ kind: 'path', from: 1, to: 2, mirror: false });
    });

    test('pages at the end without a placed piece are left out', () => {
        const pages = sequence(new Field({}), [move(Piece.I, 1, 0), move(Piece.O, 4, 0), undefined]);
        expect(resolve(pages, { source: 'pages' }).targets[0].label)
            .toEqual({ kind: 'path', from: 0, to: 1, mirror: false });
        expect(resolve(sequence(new Field({}), [undefined, undefined]), { source: 'pages' }).error)
            .toEqual({ code: 'noPlacedPage' });
    });

    test('a locked piece in the air on the origin stops the run', () => {
        const pages = sequence(new Field({}), [move(Piece.T, 4, 10), move(Piece.O, 4, 0)]);
        expect(resolve(pages, { source: 'pages' }).error).toEqual({ code: 'pendingLockOrigin', page: 0 });
    });

    test('a page whose board was edited by hand is reported', () => {
        const pages = sequence(new Field({}), [move(Piece.I, 1, 0), move(Piece.O, 4, 0), move(Piece.T, 7, 0)]);
        // One gray cell added in the air, away from the T
        const edited = new Pages(pages).getField(1, PageFieldOperation.All);
        edited.setToPlayField(50, Piece.Gray);
        pages[2] = { ...pages[2], field: { obj: edited } };
        expect(resolve(pages, { source: 'pages' }).error).toEqual({ code: 'terrainEdited', page: 2 });
        // A colour change alone is not an edit
        const recolored = sequence(new Field({}), [move(Piece.I, 1, 0), move(Piece.O, 4, 0), move(Piece.T, 7, 0)]);
        const after = new Pages(recolored).getField(1, PageFieldOperation.All);
        const gray = after.copy();
        gray.convertToGray();
        recolored[2] = { ...recolored[2], field: { obj: gray } };
        expect(resolve(recolored, { source: 'pages' }).error).toBeNull();
    });

    test('a page that is not placed inside the range is reported', () => {
        const pages = sequence(new Field({}), [move(Piece.I, 1, 0), move(Piece.T, 4, 10), move(Piece.O, 4, 0)]);
        expect(resolve(pages, { source: 'pages' }).error).toEqual({ code: 'pageNotPlaced', page: 1 });
    });

    test('tracks rows through a clear and numbers the filled-in rows', () => {
        // Rows 1-21 are full but for column 0, so the O on top lands in a row that appears after the clear
        const rows: string[] = ['__________'];
        for (let y = 21; y >= 1; y -= 1) rows.push('_XXXXXXXXX');
        rows.push('XXXXXX____');
        const pages = sequence(fieldOf(...rows), [move(Piece.I, 7, 0), move(Piece.O, 8, 21)]);
        const targets = resolve(pages, { source: 'pages' });
        expect(targets.error).toBeNull();
        expect(cellsOf(targets)).toEqual([`${Piece.I}:6.7.8.9`, `${Piece.O}:228.229.238.239`].sort());
        expect(targets.targets[0].canDrawDiagram).toBe(false);
    });
});

describe('multiple pages', () => {
    test('one setup per coloured page, pages without colour skipped', () => {
        const pages = buildPages([
            { lock: false, field: fieldOf('XX________', 'XXOO______', 'XXOO______') },
            { lock: false, field: fieldOf('XX________', 'XX________') },
            { lock: false, field: fieldOf('XXII______', 'XXII______', 'XXII______', 'XXII______') },
        ]);
        pages[1].field = { obj: fieldOf('XX________', 'XX________') };
        pages[2].field = { obj: fieldOf('XX________', 'XXIIII____', 'XX________') };
        const targets = resolve(pages, { source: 'multiPage' });
        expect(targets.error).toBeNull();
        expect(targets.targets.map(t => t.label)).toEqual([
            { kind: 'page', page: 0, mirror: false }, { kind: 'page', page: 2, mirror: false },
        ]);
    });

    test('a different origin board is reported', () => {
        const pages = buildPages([
            { lock: false, field: fieldOf('XXOO______', 'XXOO______') },
            { lock: false, field: fieldOf('X_OO______', 'XXOO______') },
        ]);
        expect(resolve(pages, { source: 'multiPage' }).error).toEqual({ code: 'baseMismatch', page: 1 });
    });

    test('equal setups are merged, the first kept', () => {
        const pages = buildPages([
            { lock: false, field: fieldOf('OO________', 'OO________') },
            { lock: false, field: fieldOf('OO________', 'OO________') },
        ]);
        const targets = resolve(pages, { source: 'multiPage' });
        expect(targets.targets.length).toBe(1);
        expect(targets.duplicates).toEqual([{ kind: 'page', page: 1, mirror: false }]);
    });

    test('a range limits the pages', () => {
        const pages = buildPages([
            { lock: false, field: fieldOf('OO________', 'OO________') },
            { lock: false, field: fieldOf('____OO____', '____OO____') },
            { lock: false, field: fieldOf('________OO', '________OO') },
        ]);
        const targets = resolve(pages, { source: 'multiPage', rangeAll: false, rangeStart: 1, rangeEnd: 2 });
        expect(targets.targets.map(t => t.label.kind === 'page' ? t.label.page : -1)).toEqual([1, 2]);
    });
});

describe('tree branches', () => {
    // Page 0 is the origin; one branch places I then O (pages 1, 2), the other places T (page 3)
    const treePages = (): { pages: Page[]; tree: PcFinderTreeRef } => {
        const pages = sequence(new Field({}), [undefined, move(Piece.I, 1, 0), move(Piece.O, 4, 0)]);
        pages.push({
            index: 3,
            field: { obj: new Field({}) },
            comment: { ref: 0 },
            piece: move(Piece.T, 7, 0),
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
        });
        const nodes: TreeNode[] = [
            { id: 'a', parentId: null, pageIndex: 0, childrenIds: ['b', 'd'] },
            { id: 'b', parentId: 'a', pageIndex: 1, childrenIds: ['c'] },
            { id: 'c', parentId: 'b', pageIndex: 2, childrenIds: [] },
            { id: 'd', parentId: 'a', pageIndex: 3, childrenIds: [] },
        ];
        return { pages, tree: { nodes, enabled: true, rootId: 'a', activeNodeId: 'a' } };
    };

    test('one setup per leaf, a later branch compared with its parent page', () => {
        const { pages, tree } = treePages();
        const targets = resolve(pages, { tree, source: 'tree' });
        expect(targets.error).toBeNull();
        expect(targets.targets.map(t => t.label)).toEqual([
            { kind: 'path', from: 1, to: 2, mirror: false }, { kind: 'path', from: 3, to: 3, mirror: false },
        ]);
    });

    test('needs the tree', () => {
        const { pages } = treePages();
        expect(resolve(pages, { source: 'tree' }).error).toEqual({ code: 'notTree' });
    });

    test('a leaf origin has no branch', () => {
        const { pages, tree } = treePages();
        expect(resolve(pages, { tree, source: 'tree', pageIndex: 3 }).error).toEqual({ code: 'noLeaf' });
    });

    test('the page sequence follows single children only', () => {
        const { pages, tree } = treePages();
        expect(resolve(pages, { tree: { ...tree, activeNodeId: 'b' }, source: 'pages', pageIndex: 1 }).targets[0].label)
            .toEqual({ kind: 'path', from: 1, to: 2, mirror: false });
        expect(resolve(pages, { tree, source: 'pages' }).error).toEqual({ code: 'noPlacedPage' });
    });
});

describe('mirror', () => {
    const lPage = () => buildPages([{ lock: false, field: fieldOf('__L_______', 'LLL_______') }]);

    test('include adds the mirrored setup with L and J swapped', () => {
        const targets = resolve(lPage(), { mirror: 'include' });
        expect(targets.targets.length).toBe(2);
        expect(targets.targets[1].mirrorOf).toBe(0);
        expect(targets.targets[1].label.mirror).toBe(true);
        expect(targets.targets.map(t => t.groups)).toEqual([1, 2]);
        expect(cellsOf(targets, 1)).toEqual([`${Piece.J}:7.8.9.17`]);
        expect(targets.targets[1].preview.get(7, 1)).toBe(Piece.J);
    });

    test('a symmetric setup is merged with its mirror', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('____OO____', '____OO____') }]);
        const targets = resolve(pages, { mirror: 'include' });
        expect(targets.targets.length).toBe(1);
        expect(targets.duplicates.length).toBe(1);
        // The one setup left stands for both groups, so the Mirror rate is not left empty
        expect(targets.targets[0].groups).toBe(3);
    });

    test('a page that mirrors another page keeps both groups whole', () => {
        const pages = buildPages([
            { lock: false, field: fieldOf('__L_______', 'LLL_______') },
            { lock: false, field: fieldOf('_______J__', '_______JJJ') },
        ]);
        const targets = resolve(pages, { source: 'multiPage', mirror: 'include' });
        // L, mirror(L) = J; J is a duplicate of mirror(L) and mirror(J) of L
        expect(targets.targets.length).toBe(2);
        expect(targets.targets.map(t => t.groups)).toEqual([3, 3]);
    });

    test('an asymmetric origin board cannot be mirrored', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('OO________', 'OOX_______') }]);
        expect(resolve(pages, { mirror: 'include' }).error).toEqual({ code: 'mirrorAsymmetric' });
        expect(resolve(pages, {}).error).toBeNull();
        expect(resolve(pages, {}).symmetricBase).toBe(false);
    });
});

describe('congruent shape', () => {
    const shapeOf = (pages: Page[], overrides: Partial<CoverTargetInput> = {}) => (
        resolve(pages, { source: 'congruent', ...overrides })
    );

    test('takes every coloured cell whatever its colour, the gray ones as the board', () => {
        clearCoverCongruentCache();
        const targets = shapeOf(buildPages([{
            lock: false,
            field: fieldOf(
                'TS________',
                'IIZ_______',
                'XJLL______',
            ),
        }]));
        expect(targets.error).toBeNull();
        expect(targets.targets).toEqual([]);
        expect(targets.shapes).toEqual([expect.objectContaining({
            cells: [1, 2, 3, 10, 11, 12, 20, 21], id: 'shape:1.2.3.10.11.12.20.21', pieceCount: 2, page: 0,
            mirror: false, groups: 1,
        })]);
        expect(targets.baseRows[0]).toBe(1);
        expect(targets.baseField.get(1, 0)).toBe(Piece.Empty);
    });

    test('the colours do not change the shape', () => {
        const a = shapeOf(buildPages([{ lock: false, field: fieldOf('IIII______') }]));
        const b = shapeOf(buildPages([{ lock: false, field: fieldOf('TSZO______') }]));
        expect(a.shapes[0].id).toBe(b.shapes[0].id);
    });

    test('Mirror adds the mirrored shape, and a symmetric one stands for both', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('_J________', '_JJJ______') }]);
        expect(shapeOf(pages).shapes.map(shape => shape.groups)).toEqual([1]);
        const { shapes, duplicates } = shapeOf(pages, { mirror: 'include' });
        expect(shapes.map(({ cells, groups, mirror }) => [cells, groups, mirror])).toEqual([
            [[1, 2, 3, 11], 1, false], [[6, 7, 8, 18], 2, true],
        ]);
        expect(shapes[1].preview.get(8, 1)).toBe(Piece.L);
        expect(duplicates).toEqual([]);
        const symmetric = shapeOf(
            buildPages([{ lock: false, field: fieldOf('____OO____', '____OO____') }]), { mirror: 'include' },
        );
        expect(symmetric.shapes.map(shape => shape.groups)).toEqual([3]);
        expect(symmetric.duplicates).toEqual([]);
    });

    test('reports a shape that cannot be pieces', () => {
        const page = (field: Field, extra: Partial<PageSpec> = {}) => buildPages([{ field, lock: false, ...extra }]);
        expect(shapeOf(page(new Field({}))).error).toEqual({ code: 'noColored', page: 0 });
        expect(shapeOf(page(fieldOf('TTT_______'))).error)
            .toEqual({ code: 'shapeNotMultipleOfFour', page: 0, count: 3 });
        // Four cells, but in two parts of two
        expect(shapeOf(page(fieldOf('TT______TT'))).error).toEqual({ code: 'shapeUntileable', page: 0 });
        expect(shapeOf(page(fieldOf('TTTT______', 'XXXXXXXXXX'))).error)
            .toEqual({ code: 'baseFilledLine', page: 0 });
        expect(shapeOf(page(fieldOf('TTTT______'), { rise: true })).error).toEqual({ code: 'rise', page: 0 });
        const many = fieldOf('TTTTTTTTTT', 'TTTTTTTTTT', 'TTTTTTTTTT', 'TTTTTTTTTT', 'TTTTTTTTTT', 'TTTTTTTTTT');
        expect(shapeOf(page(many)).error).toEqual({ code: 'tooManyPieces', page: 0, count: 15 });
        expect(shapeOf(page(fieldOf('TTT_______'))).shapes).toEqual([]);
    });

    test('parts joined through a full row count together', () => {
        const page = (row: string) => buildPages([{
            lock: false, field: fieldOf('_____TTT__', row, '______T___'),
        }]);
        expect(shapeOf(page('IIIIXXXXXX')).error).toBeNull();
        expect(shapeOf(page('IIIIXXXXX_')).error).toEqual({ code: 'shapeUntileable', page: 0 });
    });

    test('mirror needs a symmetric board, and the error leaves no shape', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('OO________', 'OOX_______') }]);
        const mirrored = shapeOf(pages, { mirror: 'include' });
        expect(mirrored.error).toEqual({ code: 'mirrorAsymmetric' });
        expect(mirrored.shapes).toEqual([]);
        expect(shapeOf(pages).error).toBeNull();
    });

    test('the page is read again once it changes or the cache is cleared', () => {
        const pages = buildPages([{ lock: false, field: fieldOf('IIII______') }]);
        const cells = () => shapeOf(pages).shapes[0].cells;
        const first = cells();
        expect(cells()).toBe(first);
        pages[0].field.obj!.setToPlayField(4, Piece.I);
        pages[0].field.obj!.setToPlayField(5, Piece.I);
        pages[0].field.obj!.setToPlayField(6, Piece.I);
        pages[0].field.obj!.setToPlayField(7, Piece.I);
        expect(cells()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
        const before = cells();
        clearCoverCongruentCache();
        expect(cells()).not.toBe(before);
        expect(cells()).toEqual(before);
    });

    test('the rising row stays with the board and out of the shape, and is part of what is read', () => {
        clearCoverCongruentCache();
        const field = fieldOf('IIII______');
        field.setToSentLine(3, Piece.Gray);
        const pages = buildPages([{ field, lock: false }]);
        const targets = shapeOf(pages);
        expect(targets.shapes[0].cells).toEqual([0, 1, 2, 3]);
        expect(targets.baseField.get(3, -1)).toBe(Piece.Gray);
        expect(targets.baseRows[0]).toBe(0);
        pages[0].field.obj!.setToSentLine(3, Piece.Empty);
        expect(shapeOf(pages).baseField.get(3, -1)).toBe(Piece.Empty);
    });

    describe('over several pages', () => {
        const pagesOf = (...fields: Field[]) => buildPages(fields.map(field => ({ field, lock: false })));
        const shapesOf = (pages: Page[], overrides: Partial<CoverTargetInput> = {}) => (
            resolve(pages, { source: 'congruentMultiPage', ...overrides })
        );
        const named = ({ shapes }: CoverTargets) => shapes.map(({ page, mirror, groups }) => [page, mirror, groups]);
        const block = fieldOf('X_TTTT___X', 'X_TTTT___X');
        const bar = fieldOf('XIIII____X', 'X________X');
        const gray = fieldOf('X________X', 'X________X');

        test('reads a shape from each coloured page of the range, whatever the current page', () => {
            const pages = pagesOf(gray, block, bar, gray, fieldOf('X_____OO_X', 'X_____OO_X'));
            for (const pageIndex of [0, 2, 3]) {
                const targets = shapesOf(pages, { pageIndex });
                expect(targets.error).toBeNull();
                expect(targets.targets).toEqual([]);
                expect(named(targets)).toEqual([[1, false, 1], [2, false, 1], [4, false, 1]]);
                expect(targets.baseRows.slice(0, 3)).toEqual([0b1000000001, 0b1000000001, 0]);
            }
            expect(named(shapesOf(pages, { rangeAll: false, rangeStart: 4, rangeEnd: 2 })))
                .toEqual([[2, false, 1], [4, false, 1]]);
        });

        test('merges the pages with the same shape, whatever their colours', () => {
            const recoloured = fieldOf('X_IIOO___X', 'X_IIOO___X');
            const targets = shapesOf(pagesOf(block, bar, recoloured));
            expect(named(targets)).toEqual([[0, false, 1], [1, false, 1]]);
            expect(targets.duplicates).toEqual([{ kind: 'page', page: 2, mirror: false }]);
        });

        test('a page that mirrors another one keeps its own name and stands for both groups', () => {
            const mirrored = fieldOf('X___TTTT_X', 'X___TTTT_X');
            const targets = shapesOf(pagesOf(block, bar, mirrored), { mirror: 'include' });
            expect(named(targets)).toEqual([[0, false, 3], [1, false, 1], [1, true, 2], [2, false, 3]]);
            expect(targets.duplicates).toEqual([]);
        });

        test('reports the page that cannot be read', () => {
            expect(shapesOf(pagesOf(gray, gray)).error).toEqual({ code: 'noColored', page: null });
            expect(shapesOf(pagesOf(block, fieldOf('X_TTT____X', 'X________X'))).error)
                .toEqual({ code: 'shapeNotMultipleOfFour', page: 1, count: 3 });
            const other = shapesOf(pagesOf(gray, block, fieldOf('X_TTTT____', 'X________X')));
            expect(other.error).toEqual({ code: 'baseMismatch', page: 2 });
            expect(other.shapes).toEqual([]);
            const rising = buildPages([
                { field: block, lock: false }, { field: gray, lock: false, rise: true },
                { field: bar, lock: false, rise: true },
            ]);
            // A page without colours is not read, so its flags do not matter
            expect(shapesOf(rising).error).toEqual({ code: 'rise', page: 2 });
            const uneven = shapesOf(pagesOf(fieldOf('XTTTT_____'), fieldOf('X_TTTT____')), { mirror: 'include' });
            expect(uneven.error).toEqual({ code: 'mirrorAsymmetric' });
            expect(uneven.symmetricBase).toBe(false);
        });

        test('refuses more shapes than a run can have', () => {
            const fields: Field[] = [];
            for (let y = 0; y < 21; y += 1) {
                for (let x = 0; x < 5; x += 1) {
                    const field = new Field({});
                    for (let i = 0; i < 4; i += 1) field.setToPlayField(y * 10 + x + i, Piece.I);
                    fields.push(field);
                }
            }
            expect(shapesOf(pagesOf(...fields.slice(0, 100))).shapes).toHaveLength(100);
            expect(shapesOf(pagesOf(...fields)).error).toEqual({ code: 'tooManySetups', count: 105 });
        });
    });
});

test('placement and setup ids keep cells at index 64 and above apart', () => {
    expect(coverPlacementId({ piece: Piece.I, cells: [0, 1, 2, 70] }))
        .not.toBe(coverPlacementId({ piece: Piece.I, cells: [0, 1, 3, 6] }));
    expect(coverSetupId([{ piece: Piece.O, cells: [0, 1, 10, 11] }, { piece: Piece.I, cells: [2, 3, 4, 5] }]))
        .toBe(coverSetupId([{ piece: Piece.I, cells: [2, 3, 4, 5] }, { piece: Piece.O, cells: [0, 1, 10, 11] }]));
});
