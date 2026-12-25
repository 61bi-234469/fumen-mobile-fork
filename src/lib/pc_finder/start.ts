import { FieldConstants, isMinoPiece, Piece, Rotation } from '../enums';
import { parseQueueStateComment } from '../cold_clear/queueParser';
import { Field } from '../fumen/field';
import { Page } from '../fumen/types';
import { PageFieldOperation, Pages, resolvePageCommentText } from '../pages';

export type PcFinderOriginKind = 'none' | 'pending' | 'placed';
export type PcFinderBlockReason = 'rise' | 'mirror' | 'filledLine' | 'aboveLines' | 'notMultipleOfFour';

export interface PcFinderPageQueue {
    hold: Piece | null;
    draws: Piece[];
}

export interface PcFinderStart {
    pageIndex: number;
    kind: PcFinderOriginKind;
    // The origin board; a copy the caller may keep
    field: Field;
    // Bottom `lines` rows, lowest first; bit x is column x. Coloured and gray blocks both count as filled
    rows: number[];
    // Empty cells in those rows / 4; 0 when blocked
    pieceCount: number;
    blockReason: PcFinderBlockReason | null;
    // null: the page queue cannot be used and the queue has to be typed in
    pageQueue: PcFinderPageQueue | null;
    // The page has Lock on and a piece that is not placed: importing removes that piece
    removesOriginPiece: boolean;
    originPiece: { type: Piece; rotation: Rotation; x: number; y: number; lock: boolean } | null;
}

// Same separator as parseQueueStateComment, which does not export it
const METADATA_SEPARATOR = ' | ';
const QUIZ_PREFIX = '#Q=';
const FULL_ROW = (1 << FieldConstants.Width) - 1;

// Only y >= 0 is read: the garbage row (y = -1) is never part of the search
const rowBits = (field: Field, y: number): number => {
    let bits = 0;
    for (let x = 0; x < FieldConstants.Width; x += 1) {
        if (field.get(x, y) !== Piece.Empty) {
            bits |= 1 << x;
        }
    }
    return bits;
};

const countBits = (bits: number): number => {
    let count = 0;
    for (let rest = bits; rest !== 0; rest &= rest - 1) {
        count += 1;
    }
    return count;
};

// Empty cells in the bottom `lines` rows
const emptyCellsOf = (rows: number[], lines: number): number => (
    rows.slice(0, lines).reduce((sum, bits) => sum + FieldConstants.Width - countBits(bits), 0)
);

// All a solver takes from a page comment
export const readPageQueue = (comment: string): PcFinderPageQueue | null => {
    const parsed = parseQueueStateComment(comment);
    if (parsed === null) {
        return null;
    }
    // parseQueueStateComment also accepts `I:TO` and metadata-only comments; neither is a page queue.
    // Once it has accepted the comment, a last segment starting with `#Q=` is the quiz section it read.
    const segments = comment.split(METADATA_SEPARATOR);
    if (!segments[segments.length - 1].startsWith(QUIZ_PREFIX)) {
        return null;
    }
    return {
        hold: parsed.hold,
        draws: parsed.current === null ? parsed.queue.slice() : [parsed.current, ...parsed.queue],
    };
};

// The queue after taking `piece` out, by the first matching rule; null when no rule applies.
// Computed here on purpose: the Quiz class treats an empty CURRENT and `;` sections differently.
const consumePiece = (queue: PcFinderPageQueue, piece: Piece): PcFinderPageQueue | null => {
    const { hold, draws } = queue;
    if (draws[0] === piece) {
        return { hold, draws: draws.slice(1) };
    }
    if (hold === piece) {
        return { hold: 0 < draws.length ? draws[0] : null, draws: draws.slice(1) };
    }
    if (hold === null && draws[1] === piece) {
        return { hold: draws[0], draws: draws.slice(2) };
    }
    return null;
};

const resolvePageQueue = (
    comment: string,
    kind: PcFinderOriginKind,
    piece: Piece | null,
): PcFinderPageQueue | null => {
    const queue = readPageQueue(comment);
    if (queue === null || kind === 'none' || piece === null) {
        return queue;
    }

    const consumed = consumePiece(queue, piece);
    if (consumed === null) {
        return null;
    }
    if (kind === 'pending') {
        // The piece only has to be reachable from the queue; nothing is consumed before it is placed
        return queue;
    }
    // The app moves a lone HOLD piece to CURRENT on the next page; match it so both pages give the same queue
    if (consumed.draws.length === 0 && consumed.hold !== null) {
        return { hold: null, draws: [consumed.hold] };
    }
    return consumed;
};

// The board a search from this page starts on, without the page queue
export interface PcFinderBoard {
    kind: PcFinderOriginKind;
    piece: NonNullable<Page['piece']> | null;
    // The board before the page's piece; the same object as `field` while that piece is not placed
    commandField: Field;
    // A copy the caller may keep
    field: Field;
    // Every row, lowest first; bit x is column x. Coloured and gray blocks both count as filled
    rows: number[];
    flags: Page['flags'];
}

// Why `lines` rows of the board cannot be searched, or null
export const pcFinderBlockReason = (board: PcFinderBoard, lines: number): PcFinderBlockReason | null => {
    if (board.flags.rise) {
        return 'rise';
    }
    if (board.flags.mirror) {
        return 'mirror';
    }
    if (board.rows.some(bits => bits === FULL_ROW)) {
        return 'filledLine';
    }
    if (board.rows.some((bits, y) => lines <= y && bits !== 0)) {
        return 'aboveLines';
    }
    return emptyCellsOf(board.rows, lines) % 4 !== 0 ? 'notMultipleOfFour' : null;
};

export interface PcFinderOriginKindResult {
    kind: PcFinderOriginKind;
    piece: NonNullable<Page['piece']> | null;
    // The board before the page's piece (PageFieldOperation.Command)
    commandField: Field;
    // The page queue as the page shows it, with the page's own piece still in it; null when unusable
    queueBefore: PcFinderPageQueue | null;
    // The page queue the PC finder starts from: the placed piece taken out (see resolvePageQueue)
    queueAfter: PcFinderPageQueue | null;
}

const resolveOriginPiece = (
    pages: Page[], pageIndex: number,
): Pick<PcFinderOriginKindResult, 'kind' | 'piece' | 'commandField'> => {
    const page = pages[pageIndex];
    const piece = page.piece !== undefined && isMinoPiece(page.piece.type) ? page.piece : null;
    const commandField = new Pages(pages).getField(pageIndex, PageFieldOperation.Command);
    let kind: PcFinderOriginKind = 'none';
    if (piece !== null) {
        // Grounding is judged on the board before the piece is put
        const { x, y } = piece.coordinate;
        const placed = page.flags.lock
            && commandField.canPut(piece.type, piece.rotation, x, y)
            && commandField.isOnGround(piece.type, piece.rotation, x, y);
        kind = placed ? 'placed' : 'pending';
    }
    return { kind, piece, commandField };
};

// The page queue before and after the page's own piece
export const resolvePcFinderPageQueues = (
    pages: Page[], pageIndex: number, { kind, piece }: Pick<PcFinderOriginKindResult, 'kind' | 'piece'>,
): Pick<PcFinderOriginKindResult, 'queueBefore' | 'queueAfter'> => {
    const comment = resolvePageCommentText(pages, pageIndex);
    return {
        queueBefore: readPageQueue(comment),
        queueAfter: resolvePageQueue(comment, kind, piece !== null ? piece.type : null),
    };
};

// Whether the page has no piece, a piece not placed yet, or a placed one; and its page queue before and after
// that piece. Shared by the PC finder and the Cover finder, which reads its own boards
export const resolvePcFinderOriginKind = (pages: Page[], pageIndex: number): PcFinderOriginKindResult => {
    const origin = resolveOriginPiece(pages, pageIndex);
    return { ...origin, ...resolvePcFinderPageQueues(pages, pageIndex, origin) };
};

// The board after the page's own lock step. The same as PageFieldOperation.All, which would follow the page
// references a second time
const lockedField = (commandField: Field, piece: Page['piece'] | null, flags: Page['flags']): Field => {
    const field = commandField.copy();
    if (flags.lock) {
        if (piece) {
            field.put(piece);
        }
        field.clearLine();
        if (flags.rise) {
            field.up();
        }
        if (flags.mirror) {
            field.mirror();
        }
    }
    return field;
};

export const resolvePcFinderBoard = (pages: Page[], pageIndex: number): PcFinderBoard => {
    const { kind, piece, commandField } = resolveOriginPiece(pages, pageIndex);
    const { flags } = pages[pageIndex];
    const field = kind === 'pending' ? commandField : lockedField(commandField, piece, flags);
    const rows: number[] = [];
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        rows.push(rowBits(field, y));
    }
    return { kind, piece, commandField, field, rows, flags };
};

export const resolvePcFinderStart = (pages: Page[], pageIndex: number, lines: number): PcFinderStart => {
    const page = pages[pageIndex];
    const board = resolvePcFinderBoard(pages, pageIndex);
    const { kind, piece, field } = board;
    const blockReason = pcFinderBlockReason(board, lines);
    const comment = resolvePageCommentText(pages, pageIndex);

    return {
        pageIndex,
        kind,
        field,
        blockReason,
        rows: board.rows.slice(0, lines),
        pieceCount: blockReason === null ? emptyCellsOf(board.rows, lines) / 4 : 0,
        pageQueue: resolvePageQueue(comment, kind, piece !== null ? piece.type : null),
        removesOriginPiece: kind === 'pending' && page.flags.lock,
        originPiece: piece !== null ? {
            type: piece.type,
            rotation: piece.rotation,
            x: piece.coordinate.x,
            y: piece.coordinate.y,
            lock: page.flags.lock,
        } : null,
    };
};

// Any change in the origin that would make stored results stale changes this string.
// Colours are left out because the search treats every filled cell alike.
export const buildPcFinderSignature = (start: PcFinderStart, context: {
    nodeId: string | null;
    rotationSystem: string;
    includePageQueue: boolean;
}): string => {
    const cells: string[] = [];
    for (let y = 0; y < FieldConstants.Height; y += 1) {
        cells.push(rowBits(start.field, y).toString(32));
    }

    const piece = start.originPiece;
    return JSON.stringify([
        start.pageIndex,
        context.nodeId,
        start.kind,
        piece !== null ? [piece.type, piece.rotation, piece.x, piece.y, piece.lock] : null,
        cells.join('.'),
        context.rotationSystem,
        // A typed queue replaces the page queue, so the page queue must not invalidate the results then
        context.includePageQueue
            ? (start.pageQueue !== null ? [start.pageQueue.hold, start.pageQueue.draws] : 'unusable')
            : 'ignored',
    ]);
};
