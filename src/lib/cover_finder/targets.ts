// Turns the document into the setups a Cover run judges: one origin board shared by every setup, and each
// setup as a set of placements in tracked coordinates. Pure; the modal calls it on every render.
import { isMinoPiece, Piece, Rotation } from '../enums';
import { Field } from '../fumen/field';
import { Page } from '../fumen/types';
import { SerializedTree, TreeNode } from '../fumen/tree_types';
import { findNode } from '../fumen/tree_utils';
import { PageFieldOperation, Pages } from '../pages';
import { getBlockPositions, getBlocks } from '../piece';
import { PcFinderTreeRef, resolvePcFinderNodeId } from '../pc_finder/plan';
import { PcFinderPageQueue, resolvePcFinderOriginKind } from '../pc_finder/start';
import { coverFullRows, coverPieceRows } from './split_rows';
import {
    COVER_FULL_ROW, COVER_HEIGHT, COVER_MAX_PIECES, COVER_MAX_SETUPS, COVER_WIDTH, CoverPlacement, coverSetupId,
    COVER_GROUP_MIRROR, COVER_GROUP_NORMAL,
} from './types';

export type CoverSource = 'colored' | 'pages' | 'multiPage' | 'tree' | 'congruent' | 'congruentMultiPage';
export type CoverMirror = 'off' | 'include';

// Sources that rate every way to build the shape of the coloured cells
export const isCongruentSource = (source: CoverSource): boolean => (
    source === 'congruent' || source === 'congruentMultiPage'
);
// Sources that read a range of pages
export const isMultiPageSource = (source: CoverSource): boolean => (
    source === 'multiPage' || source === 'congruentMultiPage'
);

// Page numbers are page indices (0-based); the modal shows them 1-based
export type CoverTargetError =
    | { code: 'noColored'; page: number | null }
    | { code: 'notMultipleOfFour' | 'shape' | 'ambiguous'; page: number; piece: Piece }
    | { code: 'baseFilledLine' | 'rise' | 'mirrorFlag' | 'baseMismatch'; page: number }
    | { code: 'pageNotPlaced' | 'terrainEdited' | 'pendingLockOrigin'; page: number }
    | { code: 'noPlacedPage' | 'noLeaf' | 'notTree' | 'mirrorAsymmetric' }
    | { code: 'tooManyPieces'; page: number; count: number }
    | { code: 'tooManySetups'; count: number }
    // Congruent: the coloured cells are not a whole number of pieces, or a part of them is not
    | { code: 'shapeNotMultipleOfFour'; page: number; count: number }
    | { code: 'shapeUntileable'; page: number };

export type CoverTargetLabel =
    | { kind: 'page'; page: number; mirror: boolean }
    | { kind: 'path'; from: number; to: number; mirror: boolean }
    // A congruent setup, numbered from 0 in the order the worker listed it; `page` is the page its shape is drawn
    // on when the run has more than one page
    | { kind: 'congruent'; index: number; mirror: boolean; page: number | null };

export { COVER_GROUP_NORMAL, COVER_GROUP_MIRROR };

export interface CoverTarget {
    // Sorted placement ids joined by `|`; equal ids are the same setup
    id: string;
    placements: CoverPlacement[];
    label: CoverTargetLabel;
    // Index in `targets` of the setup this one mirrors (include mode)
    mirrorOf: number | null;
    // The completed setup when it fits one diagram, the final board otherwise
    preview: Field;
    // Every tracked row is a row of the origin board, so one page can show the whole setup
    canDrawDiagram: boolean;
    // Groups the setup stands for: bit 0 the setups as given, bit 1 their mirrors (include mode).
    // A setup merged with a duplicate stands for the groups of both
    groups: number;
}

// One shape of a Congruent run: every coloured cell of a page, whatever its colour, or the mirror of them
export interface CoverShape {
    // Tracked ids (row * 10 + column), ascending; rows are all 0-22
    cells: number[];
    pieceCount: number;
    // Stands for the setups in the signature; equal ids are the same shape
    id: string;
    page: number;
    mirror: boolean;
    // Groups the shape stands for, as in CoverTarget
    groups: number;
    // The page as drawn, or its mirror
    preview: Field;
}

export interface CoverTargets {
    source: CoverSource;
    originPageIndex: number;
    // The origin board as the import starts from it; the garbage row is kept as it is
    baseField: Field;
    // 23 rows, lowest first; bit x is column x
    baseRows: number[];
    // The page queue of the origin page with its own piece still in it
    pageQueue: PcFinderPageQueue | null;
    targets: CoverTarget[];
    duplicates: CoverTargetLabel[];
    symmetricBase: boolean;
    // Pages the page-sequence source can end at (its default end is the last one)
    pageEnds: number[];
    // Congruent sources only, and only without an error; by page, each shape before its mirror
    shapes: CoverShape[];
    error: CoverTargetError | null;
}

export interface CoverTargetInput {
    pages: Page[];
    pageIndex: number;
    tree: PcFinderTreeRef;
    source: CoverSource;
    pagesEnd: number | null;
    rangeAll: boolean;
    rangeStart: number;
    rangeEnd: number;
    mirror: CoverMirror;
}

const MINOS: Piece[] = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S];
const MIRROR_PIECE: { [piece: number]: Piece } = {
    [Piece.I]: Piece.I, [Piece.O]: Piece.O, [Piece.T]: Piece.T,
    [Piece.L]: Piece.J, [Piece.J]: Piece.L, [Piece.S]: Piece.Z, [Piece.Z]: Piece.S,
};

// The distinct cell shapes of each piece (rotations that cover the same cells merged), as [dx, dy] lists
const TILES: { [piece: number]: number[][][] } = {};
for (const piece of MINOS) {
    const seen = new Set<string>();
    TILES[piece] = [];
    for (let rot = 0; rot < 4; rot += 1) {
        const blocks = getBlocks(piece, rot as Rotation);
        const minX = Math.min(...blocks.map(b => b[0]));
        const minY = Math.min(...blocks.map(b => b[1]));
        const normalized = blocks.map(([x, y]) => [x - minX, y - minY])
            .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const key = normalized.map(b => b.join(',')).join(';');
        if (!seen.has(key)) {
            seen.add(key);
            TILES[piece].push(normalized);
        }
    }
}

const rowsOf = (field: Field, onlyGray: boolean = false): number[] => {
    const rows: number[] = [];
    for (let y = 0; y < COVER_HEIGHT; y += 1) {
        let bits = 0;
        for (let x = 0; x < COVER_WIDTH; x += 1) {
            const cell = field.get(x, y);
            if (onlyGray ? cell === Piece.Gray : cell !== Piece.Empty) bits |= 1 << x;
        }
        rows.push(bits);
    }
    return rows;
};

const sameRows = (a: number[], b: number[]): boolean => a.every((row, y) => row === b[y]);

const mirrorRow = (row: number): number => {
    let result = 0;
    for (let x = 0; x < COVER_WIDTH; x += 1) if ((row >> x) & 1) result |= 1 << (COVER_WIDTH - 1 - x);
    return result;
};

interface Tiling {
    // 0 none, 1 one, 2 more than one
    ways: number;
    // One of them
    tiles: number[][];
}

const NO_TILING: Tiling = { ways: 0, tiles: [] };
// Tiles tried to read one colour with split pieces. The modal reads the page on every render, and a board with
// many full rows has far more ways to split a piece than a drawn setup needs
const SPLIT_TILE_BUDGET = 10000;

// The cells of one colour (tracked ids, ascending) as pieces: whole ones when they can be, otherwise with the
// fewest pieces split by full rows. Past the budget the cells are not read
const tileCells = (cells: number[], piece: Piece, fullRows: boolean[]): Tiling => {
    const memo = new Map<string, Tiling>();
    let tried = 0;
    // Exact covers of `left` with at most `splits` split tiles, up to two
    const solve = (left: number[], splits: number): Tiling => {
        if (left.length === 0) return { ways: 1, tiles: [] };
        const key = `${splits}:${left.join('.')}`;
        const known = memo.get(key);
        if (known !== undefined) return known;
        let found = NO_TILING;
        // The lowest, then leftmost, uncovered cell must be the lowest-leftmost cell of its tile
        const fx = left[0] % COVER_WIDTH;
        const fy = Math.floor(left[0] / COVER_WIDTH);
        for (const shape of TILES[piece]) {
            for (const rows of coverPieceRows(fy, shape[3][1] + 1, splits > 0 ? fullRows : [])) {
                if (splits > 0) tried += 1;
                if (found.ways > 1 || tried > SPLIT_TILE_BUDGET) break;
                const tile = shape
                    .filter(([dx]) => fx + dx - shape[0][0] >= 0 && fx + dx - shape[0][0] < COVER_WIDTH)
                    .map(([dx, dy]) => rows[dy] * COVER_WIDTH + fx + dx - shape[0][0]);
                if (tile.length !== 4 || tile.some(cell => left.indexOf(cell) === -1)) continue;
                const split = rows[rows.length - 1] - rows[0] >= rows.length ? 1 : 0;
                const rest = solve(left.filter(cell => tile.indexOf(cell) === -1), splits - split);
                if (rest.ways === 0) continue;
                found = found.ways > 0 ? { ...found, ways: 2 } : { ways: rest.ways, tiles: [tile, ...rest.tiles] };
            }
        }
        memo.set(key, found);
        return found;
    };
    const whole = solve(cells, 0);
    const pieces = cells.length / 4;
    if (whole.ways > 0 || fullRows.indexOf(true) === -1 || pieces > COVER_MAX_PIECES) return whole;
    // Fewer splits had no cover, so the first ones found have the fewest
    for (let splits = 1; splits <= pieces; splits += 1) {
        const found = solve(cells, splits);
        if (tried > SPLIT_TILE_BUDGET) break;
        if (found.ways > 0) return found;
    }
    return NO_TILING;
};

const emptyField = (): Field => new Field({});

// The completed setup: the origin board with every placement's cells coloured in their tracked rows
const diagramOf = (baseField: Field, placements: CoverPlacement[]): Field => {
    const field = baseField.copy();
    for (const placement of placements) {
        for (const cell of placement.cells) field.setToPlayField(cell, placement.piece);
    }
    return field;
};

const mirrorField = (field: Field): Field => {
    const result = field.copy();
    for (let y = 0; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) {
            const cell = field.get(COVER_WIDTH - 1 - x, y);
            result.setToPlayField(y * COVER_WIDTH + x, isMinoPiece(cell) ? MIRROR_PIECE[cell] : cell);
        }
    }
    return result;
};

const mirrorPlacements = (placements: CoverPlacement[]): CoverPlacement[] => placements.map(placement => ({
    piece: MIRROR_PIECE[placement.piece],
    cells: placement.cells
        .map(cell => Math.floor(cell / COVER_WIDTH) * COVER_WIDTH + (COVER_WIDTH - 1 - cell % COVER_WIDTH))
        .sort((a, b) => a - b),
}));

type Built = { placements: CoverPlacement[]; preview: Field; canDrawDiagram: boolean };
type Failure = { error: CoverTargetError };
const isFailure = (value: unknown): value is Failure => (value as Failure).error !== undefined;

// The board a coloured page shows: before its piece, plus the piece only when it is placed (never a clear)
const readColoredPage = (pages: Page[], index: number): Field => {
    const origin = resolvePcFinderOriginKind(pages, index);
    const field = origin.commandField.copy();
    if (origin.kind === 'placed' && origin.piece !== null) field.put(origin.piece);
    return field;
};

const decomposeColored = (field: Field, page: number): { base: Field; placements: CoverPlacement[] } | Failure => {
    const base = emptyField();
    const byPiece = new Map<Piece, number[]>();
    for (let y = 0; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) {
            const cell = field.get(x, y);
            if (cell === Piece.Gray) {
                base.setToPlayField(y * COVER_WIDTH + x, Piece.Gray);
            } else if (isMinoPiece(cell)) {
                const list = byPiece.get(cell) || [];
                list.push(y * COVER_WIDTH + x);
                byPiece.set(cell, list);
            }
        }
    }
    // The garbage row stays with the origin board
    for (let x = 0; x < COVER_WIDTH; x += 1) {
        const cell = field.get(x, -1);
        if (cell !== Piece.Empty) base.add(x, -1, cell);
    }
    if (byPiece.size === 0) return { base, placements: [] };
    if (rowsOf(base).some(row => row === COVER_FULL_ROW)) return { error: { page, code: 'baseFilledLine' } };
    const fullRows = rowsOf(field).map(row => row === COVER_FULL_ROW);
    const placements: CoverPlacement[] = [];
    for (const piece of MINOS) {
        const cells = byPiece.get(piece);
        if (cells === undefined) continue;
        if (cells.length % 4 !== 0) return { error: { page, piece, code: 'notMultipleOfFour' } };
        const { ways, tiles } = tileCells(cells, piece, fullRows);
        if (ways === 0) return { error: { page, piece, code: 'shape' } };
        if (ways > 1) return { error: { page, piece, code: 'ambiguous' } };
        for (const tile of tiles) placements.push({ piece, cells: tile });
    }
    return { base, placements };
};

const tooManyPieces = (placements: CoverPlacement[], page: number): Failure | null => (
    placements.length > COVER_MAX_PIECES ? { error: { page, code: 'tooManyPieces', count: placements.length } } : null
);

const filledEqual = (a: Field, b: Field): boolean => sameRows(rowsOf(a), rowsOf(b));

interface SequenceOrigin {
    kind: 'none' | 'pending' | 'placed';
    base: Field;
}

// One page sequence: `steps` are the pages whose pieces are placed in order, starting on `origin.base`
const buildSequence = (pages: Page[], steps: number[], originBase: Field): Built | Failure => {
    const accessor = new Pages(pages);
    let field = originBase.copy();
    let tracked: number[] = Array.from({ length: COVER_HEIGHT }, (_, r) => r);
    let nextId = COVER_HEIGHT;
    const placements: CoverPlacement[] = [];
    for (const index of steps) {
        const page = pages[index];
        if (page.flags.rise) return { error: { page: index, code: 'rise' } };
        if (page.flags.mirror) return { error: { page: index, code: 'mirrorFlag' } };
        const origin = resolvePcFinderOriginKind(pages, index);
        if (origin.kind !== 'placed' || origin.piece === null) return { error: { page: index, code: 'pageNotPlaced' } };
        // The search only sees which cells are filled, so a colour change is not an edit
        if (!filledEqual(accessor.getField(index, PageFieldOperation.Command), field)) {
            return { error: { page: index, code: 'terrainEdited' } };
        }
        const { type, rotation, coordinate } = origin.piece;
        const cells = getBlockPositions(type, rotation, coordinate.x, coordinate.y)
            .map(([x, y]) => tracked[y] * COVER_WIDTH + x)
            .sort((a, b) => a - b);
        placements.push({ cells, piece: type });
        const next = field.copy();
        next.put(origin.piece);
        const rows = rowsOf(next);
        tracked = tracked.filter((_, y) => rows[y] !== COVER_FULL_ROW);
        while (tracked.length < COVER_HEIGHT) {
            tracked.push(nextId);
            nextId += 1;
        }
        next.clearLine();
        field = next;
    }
    const last = steps[steps.length - 1];
    const tooMany = tooManyPieces(placements, last);
    if (tooMany !== null) return tooMany;
    const canDrawDiagram = placements.every(p => p.cells.every(cell => cell < COVER_HEIGHT * COVER_WIDTH));
    return { placements, canDrawDiagram, preview: canDrawDiagram ? diagramOf(originBase, placements) : field };
};

const isPlacedPage = (pages: Page[], index: number): boolean => resolvePcFinderOriginKind(pages, index).kind === 'placed';

// Pages after the last placed one do not belong to the sequence
const trimTail = (pages: Page[], steps: number[]): number[] => {
    let end = steps.length;
    while (end > 0 && !isPlacedPage(pages, steps[end - 1])) end -= 1;
    return steps.slice(0, end);
};

const serializedOf = (tree: PcFinderTreeRef): SerializedTree | null => (
    tree.enabled && tree.rootId !== null && tree.nodes.length > 0
        ? { nodes: tree.nodes, rootId: tree.rootId, version: 1 } : null
);

const currentNode = (
    tree: PcFinderTreeRef, pageIndex: number,
): { serialized: SerializedTree; node: TreeNode } | null => {
    const serialized = serializedOf(tree);
    const nodeId = resolvePcFinderNodeId(tree, pageIndex);
    if (serialized === null || nodeId === null) return null;
    const node = findNode(serialized, nodeId);
    return node !== undefined ? { serialized, node } : null;
};

// The pages that follow the origin: to the last page without the tree, and down single children with it
export const coverFollowingPages = (pages: Page[], pageIndex: number, tree: PcFinderTreeRef): number[] => {
    const current = currentNode(tree, pageIndex);
    if (current === null) {
        return Array.from({ length: Math.max(0, pages.length - pageIndex - 1) }, (_, k) => pageIndex + 1 + k);
    }
    const result: number[] = [];
    let node: TreeNode | undefined = current.node;
    while (node !== undefined && node.childrenIds.length === 1) {
        node = findNode(current.serialized, node.childrenIds[0]);
        if (node === undefined || node.pageIndex < 0) break;
        result.push(node.pageIndex);
    }
    return result;
};

// Every path from the origin node's children down to a leaf, cut at `limit` paths
export const coverLeafPaths = (pages: Page[], pageIndex: number, tree: PcFinderTreeRef, limit: number)
    : number[][] | null => {
    const current = currentNode(tree, pageIndex);
    if (current === null) return null;
    const paths: number[][] = [];
    const walk = (node: TreeNode, path: number[]): void => {
        if (paths.length >= limit) return;
        if (node.childrenIds.length === 0) {
            paths.push(path);
            return;
        }
        for (const childId of node.childrenIds) {
            const child = findNode(current.serialized, childId);
            if (child !== undefined && child.pageIndex >= 0) walk(child, path.concat([child.pageIndex]));
            if (paths.length >= limit) return;
        }
    };
    if (current.node.childrenIds.length > 0) walk(current.node, []);
    return paths;
};

const resolveSequenceOrigin = (pages: Page[], pageIndex: number): SequenceOrigin | Failure => {
    const page = pages[pageIndex];
    const origin = resolvePcFinderOriginKind(pages, pageIndex);
    // replayRange puts a locked piece even in the air, so the next page would hold it as terrain
    if (origin.kind === 'pending' && page.flags.lock) return { error: { page: pageIndex, code: 'pendingLockOrigin' } };
    if (page.flags.rise) return { error: { page: pageIndex, code: 'rise' } };
    if (page.flags.mirror) return { error: { page: pageIndex, code: 'mirrorFlag' } };
    if (rowsOf(origin.commandField).some(row => row === COVER_FULL_ROW)) {
        return { error: { page: pageIndex, code: 'baseFilledLine' } };
    }
    return { kind: origin.kind, base: origin.commandField.copy() };
};

interface Collected {
    baseField: Field;
    items: { built: Built; label: CoverTargetLabel }[];
    pageEnds: number[];
}

const collectPages = (input: CoverTargetInput): Collected | Failure => {
    const { pages, pageIndex } = input;
    const origin = resolveSequenceOrigin(pages, pageIndex);
    if (isFailure(origin)) return origin;
    const following = coverFollowingPages(pages, pageIndex, input.tree);
    const head = origin.kind === 'placed' ? [pageIndex] : [];
    const pageEnds = trimTail(pages, head.concat(following));
    let steps = pageEnds;
    if (input.pagesEnd !== null && steps.indexOf(input.pagesEnd) !== -1) {
        steps = steps.slice(0, steps.indexOf(input.pagesEnd) + 1);
    }
    if (steps.length === 0) return { error: { code: 'noPlacedPage' } };
    const built = buildSequence(pages, steps, origin.base);
    if (isFailure(built)) return built;
    return {
        pageEnds,
        baseField: origin.base,
        items: [{ built, label: { kind: 'path', from: steps[0], to: steps[steps.length - 1], mirror: false } }],
    };
};

const collectTree = (input: CoverTargetInput): Collected | Failure => {
    const { pages, pageIndex } = input;
    if (!input.tree.enabled) return { error: { code: 'notTree' } };
    const origin = resolveSequenceOrigin(pages, pageIndex);
    if (isFailure(origin)) return origin;
    const paths = coverLeafPaths(pages, pageIndex, input.tree, COVER_MAX_SETUPS + 1);
    if (paths === null) return { error: { code: 'notTree' } };
    if (paths.length > COVER_MAX_SETUPS) return { error: { code: 'tooManySetups', count: paths.length } };
    const head = origin.kind === 'placed' ? [pageIndex] : [];
    const items: Collected['items'] = [];
    for (const path of paths) {
        const steps = trimTail(pages, head.concat(path));
        if (steps.length === 0) continue;
        const built = buildSequence(pages, steps, origin.base);
        if (isFailure(built)) return built;
        items.push({ built, label: { kind: 'path', from: steps[0], to: steps[steps.length - 1], mirror: false } });
    }
    if (items.length === 0) return { error: { code: 'noLeaf' } };
    return { items, baseField: origin.base, pageEnds: [] };
};

const collectColoredPage = (pages: Page[], index: number): { base: Field; built: Built } | Failure | null => {
    const page = pages[index];
    const field = readColoredPage(pages, index);
    const decomposed = decomposeColored(field, index);
    if (isFailure(decomposed)) {
        return decomposed;
    }
    if (decomposed.placements.length === 0) return null;
    if (page.flags.rise) return { error: { page: index, code: 'rise' } };
    if (page.flags.mirror) return { error: { page: index, code: 'mirrorFlag' } };
    const tooMany = tooManyPieces(decomposed.placements, index);
    if (tooMany !== null) return tooMany;
    return {
        base: decomposed.base,
        built: { placements: decomposed.placements, preview: field, canDrawDiagram: true },
    };
};

const collectColored = (input: CoverTargetInput): Collected | Failure => {
    const found = collectColoredPage(input.pages, input.pageIndex);
    if (found === null) return { error: { code: 'noColored', page: input.pageIndex } };
    if (isFailure(found)) return found;
    return {
        baseField: found.base,
        items: [{ built: found.built, label: { kind: 'page', page: input.pageIndex, mirror: false } }],
        pageEnds: [],
    };
};

// First and last page index of a multi-page source
const pageRangeOf = ({ pages, rangeAll, rangeStart, rangeEnd }: CoverTargetInput): [number, number] => {
    const last = pages.length - 1;
    const clamp = (value: number) => Math.max(0, Math.min(last, value));
    return rangeAll ? [0, last]
        : [clamp(Math.min(rangeStart, rangeEnd)), clamp(Math.max(rangeStart, rangeEnd))];
};

const collectMultiPage = (input: CoverTargetInput): Collected | Failure => {
    const { pages } = input;
    const [start, end] = pageRangeOf(input);
    let baseField: Field | null = null;
    let baseRows: number[] = [];
    const items: Collected['items'] = [];
    for (let index = start; index <= end; index += 1) {
        const found = collectColoredPage(pages, index);
        if (found === null) continue;
        if (isFailure(found)) return found;
        const rows = rowsOf(found.base);
        if (baseField === null) {
            baseField = found.base;
            baseRows = rows;
        } else if (!sameRows(rows, baseRows)) {
            return { error: { page: index, code: 'baseMismatch' } };
        }
        items.push({ built: found.built, label: { kind: 'page', page: index, mirror: false } });
    }
    if (baseField === null) return { error: { code: 'noColored', page: null } };
    return { baseField, items, pageEnds: [] };
};

type CongruentCells = Pick<CoverShape, 'cells' | 'id' | 'preview'>;

interface CongruentRead {
    base: Field;
    baseRows: number[];
    // Set when the cells cannot be a shape whatever the flags say
    error: CoverTargetError | null;
    // The shape and its mirror (x -> 9 - x); null with an error
    shape: { normal: CongruentCells; mirror: CongruentCells } | null;
}

// The last pages read for Congruent, by the page and its cells as drawn: the modal plans on every render, and reads
// both its own pages and those of a result from another page
const CONGRUENT_CACHE_SIZE = 256;
const congruentCache = new Map<string, CongruentRead>();

export const clearCoverCongruentCache = (): void => {
    congruentCache.clear();
};

const congruentCells = (cells: number[], preview: Field): CongruentCells => (
    { cells, preview, id: `shape:${cells.join('.')}` }
);

const readCongruent = (field: Field, page: number): CongruentRead => {
    let key = `${page}:`;
    for (let y = -1; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) key += String.fromCharCode(48 + field.get(x, y));
    }
    const cached = congruentCache.get(key);
    if (cached !== undefined) {
        // Most recently used last
        congruentCache.delete(key);
        congruentCache.set(key, cached);
        return cached;
    }
    const base = emptyField();
    const cells: number[] = [];
    for (let y = 0; y < COVER_HEIGHT; y += 1) {
        for (let x = 0; x < COVER_WIDTH; x += 1) {
            const cell = field.get(x, y);
            if (cell === Piece.Gray) base.setToPlayField(y * COVER_WIDTH + x, Piece.Gray);
            else if (isMinoPiece(cell)) cells.push(y * COVER_WIDTH + x);
        }
    }
    // The garbage row stays with the origin board, as for the coloured page
    for (let x = 0; x < COVER_WIDTH; x += 1) {
        const cell = field.get(x, -1);
        if (cell !== Piece.Empty) base.add(x, -1, cell);
    }
    const baseRows = rowsOf(base);
    const read: CongruentRead = { base, baseRows, error: null, shape: null };
    if (cells.length === 0) {
        read.error = { page, code: 'noColored' };
    } else if (baseRows.some(row => row === COVER_FULL_ROW)) {
        read.error = { page, code: 'baseFilledLine' };
    } else if (cells.length % 4 !== 0) {
        read.error = { page, code: 'shapeNotMultipleOfFour', count: cells.length };
    } else if (cells.length / 4 > COVER_MAX_PIECES) {
        read.error = { page, code: 'tooManyPieces', count: cells.length / 4 };
    } else if (!partsFit(cells, coverFullRows(baseRows, cells))) {
        read.error = { page, code: 'shapeUntileable' };
    } else {
        const mirrorCells = cells
            .map(cell => Math.floor(cell / COVER_WIDTH) * COVER_WIDTH + (COVER_WIDTH - 1 - cell % COVER_WIDTH))
            .sort((a, b) => a - b);
        read.shape = {
            normal: congruentCells(cells, field), mirror: congruentCells(mirrorCells, mirrorField(field)),
        };
    }
    congruentCache.set(key, read);
    if (congruentCache.size > CONGRUENT_CACHE_SIZE) {
        congruentCache.delete(congruentCache.keys().next().value as string);
    }
    return read;
};

// Every connected part of the cells has a multiple of four cells, cells with only full rows between them counted
// as neighbours: the shape test that is sure and cheap. Whether it splits into tetrominoes is decided by the worker
const partsFit = (cells: number[], fullRows: boolean[]): boolean => {
    const left = new Set(cells);
    for (const start of cells) {
        if (!left.has(start)) continue;
        left.delete(start);
        const stack = [start];
        let size = 0;
        while (stack.length > 0) {
            const cell = stack.pop()!;
            size += 1;
            const x = cell % COVER_WIDTH;
            const near = [x > 0 ? cell - 1 : -1, x < COVER_WIDTH - 1 ? cell + 1 : -1];
            for (const step of [-1, 1]) {
                let r = Math.floor(cell / COVER_WIDTH) + step;
                near.push(r * COVER_WIDTH + x);
                while (fullRows[r]) {
                    r += step;
                    near.push(r * COVER_WIDTH + x);
                }
            }
            for (const other of near) {
                if (left.has(other)) {
                    left.delete(other);
                    stack.push(other);
                }
            }
        }
        if (size % 4 !== 0) return false;
    }
    return true;
};

// The shapes of the pages read, equal ones merged. A shape some page draws keeps that page's name even when it is
// also the mirror of another one
const collectShapes = (
    items: { page: number; shape: { normal: CongruentCells; mirror: CongruentCells } }[], mirror: CoverMirror,
): Pick<CoverTargets, 'shapes' | 'duplicates'> => {
    const byId = new Map<string, CoverShape>();
    const duplicates: CoverTargetLabel[] = [];
    const add = (cells: CongruentCells, page: number, mirrored: boolean): boolean => {
        const group = mirrored ? COVER_GROUP_MIRROR : COVER_GROUP_NORMAL;
        const known = byId.get(cells.id);
        if (known !== undefined) {
            known.groups |= group;
            return false;
        }
        byId.set(cells.id, { ...cells, page, mirror: mirrored, groups: group, pieceCount: cells.cells.length / 4 });
        return true;
    };
    for (const { page, shape } of items) {
        if (!add(shape.normal, page, false)) duplicates.push({ page, kind: 'page', mirror: false });
    }
    if (mirror === 'include') {
        for (const { page, shape } of items) add(shape.mirror, page, true);
    }
    const shapes = Array.from(byId.values())
        .sort((a, b) => a.page - b.page || Number(a.mirror) - Number(b.mirror));
    return { shapes, duplicates };
};

const resolveCongruent = (input: CoverTargetInput, empty: CoverTargets): CoverTargets => {
    const { pages, pageIndex } = input;
    const multiPage = isMultiPageSource(input.source);
    const [start, end] = multiPage ? pageRangeOf(input) : [pageIndex, pageIndex];
    const items: Parameters<typeof collectShapes>[0] = [];
    // The board of the first page with a shape; every other page has to have the same one
    let found = empty;
    for (let index = start; index <= end; index += 1) {
        const { flags } = pages[index];
        const { base, baseRows, error, shape } = readCongruent(readColoredPage(pages, index), index);
        const noColored = error !== null && error.code === 'noColored';
        if (noColored && multiPage) continue;
        if (items.length === 0) {
            found = {
                ...empty, baseRows, baseField: base, symmetricBase: baseRows.every(row => mirrorRow(row) === row),
            };
        }
        if (!noColored && flags.rise) return { ...found, error: { page: index, code: 'rise' } };
        if (!noColored && flags.mirror) return { ...found, error: { page: index, code: 'mirrorFlag' } };
        if (shape === null) return { ...found, error };
        if (!sameRows(baseRows, found.baseRows)) return { ...found, error: { page: index, code: 'baseMismatch' } };
        items.push({ shape, page: index });
    }
    if (items.length === 0) return { ...found, error: { code: 'noColored', page: null } };
    if (input.mirror !== 'off' && !found.symmetricBase) return { ...found, error: { code: 'mirrorAsymmetric' } };
    const { shapes, duplicates } = collectShapes(items, input.mirror);
    return shapes.length > COVER_MAX_SETUPS
        ? { ...found, error: { code: 'tooManySetups', count: shapes.length } } : { ...found, shapes, duplicates };
};

export const resolveCoverTargets = (input: CoverTargetInput): CoverTargets => {
    const { pages, pageIndex } = input;
    const pageQueue = pages[pageIndex] !== undefined ? resolvePcFinderOriginKind(pages, pageIndex).queueBefore : null;
    const empty: CoverTargets = {
        pageQueue,
        source: input.source,
        originPageIndex: pageIndex,
        baseField: emptyField(),
        baseRows: Array.from({ length: COVER_HEIGHT }, () => 0),
        targets: [],
        duplicates: [],
        symmetricBase: true,
        pageEnds: [],
        shapes: [],
        error: null,
    };
    if (pages[pageIndex] === undefined) return { ...empty, error: { code: 'noColored', page: pageIndex } };
    if (isCongruentSource(input.source)) return resolveCongruent(input, empty);

    let collected: Collected | Failure;
    switch (input.source) {
    case 'pages': collected = collectPages(input); break;
    case 'tree': collected = collectTree(input); break;
    case 'multiPage': collected = collectMultiPage(input); break;
    default: collected = collectColored(input); break;
    }
    if (isFailure(collected)) {
        // The page-sequence ends stay listed so the user can pick an end that works
        const pageEnds = input.source === 'pages'
            ? trimTail(pages, (resolvePcFinderOriginKind(pages, pageIndex).kind === 'placed' ? [pageIndex] : [])
                .concat(coverFollowingPages(pages, pageIndex, input.tree)))
            : [];
        return { ...empty, pageEnds, error: collected.error };
    }

    const baseRows = rowsOf(collected.baseField);
    const symmetricBase = baseRows.every(row => mirrorRow(row) === row);
    const expanded: { built: Built; label: CoverTargetLabel; mirrorOf: number | null }[] = [];
    collected.items.forEach((item) => {
        const mirrored = (): Built => ({
            placements: mirrorPlacements(item.built.placements),
            preview: mirrorField(item.built.preview),
            canDrawDiagram: item.built.canDrawDiagram,
        });
        expanded.push({ built: item.built, label: item.label, mirrorOf: null });
        if (input.mirror === 'include') {
            expanded.push({ built: mirrored(), label: { ...item.label, mirror: true }, mirrorOf: expanded.length - 1 });
        }
    });

    const targets: CoverTarget[] = [];
    const duplicates: CoverTargetLabel[] = [];
    const indexOfId = new Map<string, number>();
    const remap = new Map<number, number>();
    expanded.forEach((entry, index) => {
        const id = coverSetupId(entry.built.placements);
        const known = indexOfId.get(id);
        const group = input.mirror === 'include' && entry.label.mirror ? COVER_GROUP_MIRROR : COVER_GROUP_NORMAL;
        if (known !== undefined) {
            targets[known] = { ...targets[known], groups: targets[known].groups | group };
            duplicates.push(entry.label);
            remap.set(index, known);
            return;
        }
        indexOfId.set(id, targets.length);
        remap.set(index, targets.length);
        targets.push({
            id,
            placements: entry.built.placements,
            label: entry.label,
            mirrorOf: entry.mirrorOf !== null ? remap.get(entry.mirrorOf)! : null,
            preview: entry.built.preview,
            canDrawDiagram: entry.built.canDrawDiagram,
            groups: group,
        });
    });

    let error: CoverTargetError | null = null;
    if (input.mirror !== 'off' && !symmetricBase) {
        error = { code: 'mirrorAsymmetric' };
    } else if (targets.length > COVER_MAX_SETUPS) {
        error = { code: 'tooManySetups', count: targets.length };
    }
    return {
        ...empty,
        targets,
        duplicates,
        baseRows,
        symmetricBase,
        error,
        baseField: collected.baseField,
        pageEnds: collected.pageEnds,
    };
};
