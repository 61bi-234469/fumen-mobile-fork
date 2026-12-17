import { Piece, Rotation } from '../../enums';
import { Field, PlayField } from '../../fumen/field';
import { Move, Page } from '../../fumen/types';
import { PageFieldOperation, Pages, recomputeQuizFlags } from '../../pages';
import { buildPcFinderSignature, PcFinderStart, resolvePcFinderOriginKind, resolvePcFinderStart } from '../start';
import { pcFinderPieceLetter, pcFinderQueueText } from '../types';

interface PageSpec {
    field?: Field;
    // Omitted on a later page: the comment of page 0 is inherited by reference
    comment?: string;
    piece?: Move;
    lock?: boolean;
    rise?: boolean;
    mirror?: boolean;
    commands?: Page['commands'];
}

// Quiz flags are derived from the comments, as the app does when it loads pages
const buildPages = (specs: PageSpec[]): Page[] => recomputeQuizFlags(specs.map((spec, index) => ({
    index,
    field: spec.field !== undefined || index === 0 ? { obj: spec.field || new Field({}) } : { ref: 0 },
    comment: spec.comment !== undefined || index === 0 ? { text: spec.comment || '' } : { ref: 0 },
    piece: spec.piece,
    commands: spec.commands,
    flags: {
        lock: spec.lock === true,
        mirror: spec.mirror === true,
        colorize: true,
        rise: spec.rise === true,
        quiz: false,
    },
})));

// Appends the next page the way the editor does: field and comment by reference, no piece after a Lock
const withNextPage = (pages: Page[]): Page[] => {
    const accessor = new Pages(pages);
    accessor.insertRefPage(pages.length);
    return accessor.pages;
};

// Rows are written top to bottom; the last one is y = 0
const fieldOf = (...rows: string[]): Field => new Field({ field: PlayField.load(...rows) });

// Rests on the floor of an empty board for every piece type
const grounded = (type: Piece): Move => ({ type, rotation: Rotation.Spawn, coordinate: { x: 1, y: 0 } });
const floating = (type: Piece): Move => ({ type, rotation: Rotation.Spawn, coordinate: { x: 4, y: 10 } });

const show = (queue: PcFinderStart['pageQueue']): string | null => (
    queue === null
        ? null
        : `[${queue.hold !== null ? pcFinderPieceLetter(queue.hold) : ''}]${pcFinderQueueText(queue.draws)}`
);

const noneQueue = (comment: string): string | null => {
    const start = resolvePcFinderStart(buildPages([{ comment }]), 0, 4);
    expect(start.kind).toBe('none');
    return show(start.pageQueue);
};

const pendingQueue = (comment: string, piece: Piece, lock: boolean = false): string | null => {
    const start = resolvePcFinderStart(buildPages([{ comment, lock, piece: floating(piece) }]), 0, 4);
    expect(start.kind).toBe('pending');
    return show(start.pageQueue);
};

const placedPages = (comment: string, piece: Piece): Page[] => (
    buildPages([{ comment, lock: true, piece: grounded(piece) }])
);

const placedQueue = (comment: string, piece: Piece): string | null => {
    const start = resolvePcFinderStart(placedPages(comment, piece), 0, 4);
    expect(start.kind).toBe('placed');
    return show(start.pageQueue);
};

// The queue the page after the placement shows, read with that page as the origin
const nextPageQueue = (comment: string, piece: Piece): string | null => {
    const start = resolvePcFinderStart(withNextPage(placedPages(comment, piece)), 1, 4);
    expect(start.kind).toBe('none');
    return show(start.pageQueue);
};

type SignatureContext = Parameters<typeof buildPcFinderSignature>[1];

const context: SignatureContext = { nodeId: 'node-1', rotationSystem: 'srs', includePageQueue: true };

describe('resolvePcFinderStart: origin kind and board', () => {
    test('a page without a piece is "none" and uses the board after all operations', () => {
        // Lock on clears the filled row; the Command board would still hold it
        const pages = buildPages([{ lock: true, field: fieldOf('XXXX______', 'XXXXXXXXXX') }]);
        const start = resolvePcFinderStart(pages, 0, 2);

        expect(start.kind).toBe('none');
        expect(start.originPiece).toBeNull();
        expect(start.removesOriginPiece).toBe(false);
        expect(start.field.equals(new Pages(pages).getField(0, PageFieldOperation.All))).toBe(true);
        expect(start.rows).toEqual([0b0000001111, 0]);
        expect(start.blockReason).toBeNull();
        expect(start.pieceCount).toBe(4);
    });

    test('a page without a piece and without Lock is "none" as well', () => {
        const start = resolvePcFinderStart(buildPages([{ field: fieldOf('XXXX______') }]), 0, 1);

        expect(start.kind).toBe('none');
        expect(start.rows).toEqual([0b0000001111]);
        expect(start.blockReason).toBe('notMultipleOfFour');
    });

    test('a piece without Lock is "pending" and uses the board before the piece', () => {
        const pages = buildPages([{ piece: grounded(Piece.T) }]);
        const start = resolvePcFinderStart(pages, 0, 4);

        expect(start.kind).toBe('pending');
        expect(start.removesOriginPiece).toBe(false);
        expect(start.originPiece).toEqual({ type: Piece.T, rotation: Rotation.Spawn, x: 1, y: 0, lock: false });
        expect(start.rows).toEqual([0, 0, 0, 0]);
        expect(start.pieceCount).toBe(10);
    });

    test('a floating piece with Lock on is "pending": the piece stays off the board and import removes it', () => {
        const pages = buildPages([{ lock: true, piece: floating(Piece.T), field: fieldOf('XXXX______') }]);
        const start = resolvePcFinderStart(pages, 0, 4);

        expect(start.kind).toBe('pending');
        expect(start.removesOriginPiece).toBe(true);
        expect(start.originPiece).toEqual({ type: Piece.T, rotation: Rotation.Spawn, x: 4, y: 10, lock: true });
        expect(start.field.equals(new Pages(pages).getField(0, PageFieldOperation.Command))).toBe(true);
        // The All board would hold the floating piece at y = 10 and 11
        expect(start.field.equals(new Pages(pages).getField(0, PageFieldOperation.All))).toBe(false);
        expect(start.blockReason).toBeNull();
        expect(start.pieceCount).toBe(9);
    });

    test('a piece with Lock on that overlaps the board is "pending"', () => {
        const pages = buildPages([{ lock: true, piece: grounded(Piece.T), field: fieldOf('XXXX______') }]);
        const start = resolvePcFinderStart(pages, 0, 4);

        expect(start.kind).toBe('pending');
        expect(start.removesOriginPiece).toBe(true);
        expect(start.rows).toEqual([0b0000001111, 0, 0, 0]);
    });

    test('the pending board includes the block commands of the page', () => {
        const pages = buildPages([
            {},
            {
                piece: floating(Piece.T),
                commands: { pre: { 'block-9': { type: 'block', x: 9, y: 0, piece: Piece.Gray } } },
            },
        ]);
        const start = resolvePcFinderStart(pages, 1, 4);

        expect(start.pageIndex).toBe(1);
        expect(start.kind).toBe('pending');
        expect(start.rows).toEqual([0b1000000000, 0, 0, 0]);
    });

    test('a grounded piece with Lock on is "placed" and uses the board after the placement', () => {
        const pages = buildPages([{ lock: true, piece: grounded(Piece.T) }]);
        const start = resolvePcFinderStart(pages, 0, 4);

        expect(start.kind).toBe('placed');
        expect(start.removesOriginPiece).toBe(false);
        expect(start.originPiece).toEqual({ type: Piece.T, rotation: Rotation.Spawn, x: 1, y: 0, lock: true });
        expect(start.field.equals(new Pages(pages).getField(0, PageFieldOperation.All))).toBe(true);
        expect(start.rows).toEqual([0b0000000111, 0b0000000010, 0, 0]);
        expect(start.pieceCount).toBe(9);
    });

    test('the placed board has the lines cleared by the placement removed', () => {
        const piece: Move = { type: Piece.I, rotation: Rotation.Spawn, coordinate: { x: 7, y: 0 } };
        const pages = buildPages([{ piece, lock: true, field: fieldOf('XX________', 'XXXXXX____') }]);
        const start = resolvePcFinderStart(pages, 0, 4);

        expect(start.kind).toBe('placed');
        expect(start.rows).toEqual([0b0000000011, 0, 0, 0]);
        expect(start.blockReason).toBe('notMultipleOfFour');
    });

    test('Lock on without a piece is "none"', () => {
        const start = resolvePcFinderStart(buildPages([{ lock: true }]), 0, 4);

        expect(start.kind).toBe('none');
        expect(start.removesOriginPiece).toBe(false);
        expect(start.originPiece).toBeNull();
        expect(start.pieceCount).toBe(10);
    });

    test('the returned board is a copy', () => {
        const pages = buildPages([{ field: fieldOf('XXXX______') }]);
        resolvePcFinderStart(pages, 0, 4).field.setToPlayField(9, Piece.Gray);

        expect(resolvePcFinderStart(pages, 0, 4).rows[0]).toBe(0b0000001111);
    });
});

describe('resolvePcFinderStart: block reasons', () => {
    test('Rise and Mirror block the search, Rise first', () => {
        expect(resolvePcFinderStart(buildPages([{ rise: true }]), 0, 4).blockReason).toBe('rise');
        expect(resolvePcFinderStart(buildPages([{ mirror: true }]), 0, 4).blockReason).toBe('mirror');
        expect(resolvePcFinderStart(buildPages([{ rise: true, mirror: true }]), 0, 4).blockReason).toBe('rise');
        expect(resolvePcFinderStart(buildPages([{ rise: true }]), 0, 4).pieceCount).toBe(0);
    });

    test('a filled row blocks the search, inside or above the lines', () => {
        const inside = resolvePcFinderStart(buildPages([{ field: fieldOf('XXXXXXXXXX') }]), 0, 4);
        expect(inside.blockReason).toBe('filledLine');
        expect(inside.pieceCount).toBe(0);

        const above = fieldOf('IIIIOOTTTT', '__________', '__________', '__________', '__________', '__________');
        expect(resolvePcFinderStart(buildPages([{ field: above }]), 0, 4).blockReason).toBe('filledLine');
    });

    test('a block above the lines blocks the search', () => {
        const field = fieldOf('X_________', '__________', '__________', '__________', 'X_________');
        const start = resolvePcFinderStart(buildPages([{ field }]), 0, 4);

        expect(start.blockReason).toBe('aboveLines');
        expect(start.pieceCount).toBe(0);
        expect(start.rows).toEqual([0b0000000001, 0, 0, 0]);

        const taller = resolvePcFinderStart(buildPages([{ field }]), 0, 5);
        expect(taller.blockReason).toBeNull();
        expect(taller.pieceCount).toBe(12);
    });

    test('empty cells that are not a multiple of four block the search', () => {
        const start = resolvePcFinderStart(buildPages([{ field: fieldOf('XXX_______') }]), 0, 4);
        expect(start.blockReason).toBe('notMultipleOfFour');
        expect(start.pieceCount).toBe(0);

        const ok = resolvePcFinderStart(buildPages([{ field: fieldOf('XXXX______') }]), 0, 4);
        expect(ok.blockReason).toBeNull();
        expect(ok.pieceCount).toBe(9);
    });

    test('the first reason in the fixed order is reported', () => {
        const field = fieldOf('X_________', '__________', '__________', '__________', 'XXX_______');
        expect(resolvePcFinderStart(buildPages([{ field, mirror: true }]), 0, 4).blockReason).toBe('mirror');

        const filledAbove = fieldOf('XXXXXXXXXX', '__________', '__________', '__________', 'XXX_______');
        expect(resolvePcFinderStart(buildPages([{ field: filledAbove }]), 0, 4).blockReason).toBe('filledLine');
    });

    test('gray and coloured blocks both count as filled', () => {
        const gray = resolvePcFinderStart(buildPages([{ field: fieldOf('XX________', 'XXXXXX____') }]), 0, 4);
        const mixed = resolvePcFinderStart(buildPages([{ field: fieldOf('XT________', 'IIIIXS____') }]), 0, 4);

        expect(gray.rows).toEqual([0b0000111111, 0b0000000011, 0, 0]);
        expect(mixed.rows).toEqual(gray.rows);
        expect(mixed.pieceCount).toBe(8);
        expect(resolvePcFinderStart(buildPages([{ field: fieldOf('IIIIXXXXOO') }]), 0, 4).blockReason)
            .toBe('filledLine');
    });

    test('the garbage row is ignored', () => {
        const plain = fieldOf('XXXX______');
        const withGarbage = new Field({
            field: PlayField.load('XXXX______'),
            sentLine: PlayField.loadMinify('XXXXXXXXXX'),
        });
        expect(withGarbage.get(0, -1)).toBe(Piece.Gray);

        const expected = resolvePcFinderStart(buildPages([{ field: plain }]), 0, 4);
        const start = resolvePcFinderStart(buildPages([{ field: withGarbage }]), 0, 4);

        expect(start.blockReason).toBeNull();
        expect(start.rows).toEqual(expected.rows);
        expect(start.pieceCount).toBe(9);
        expect(buildPcFinderSignature(start, context)).toBe(buildPcFinderSignature(expected, context));
    });
});

describe('resolvePcFinderStart: page queue', () => {
    test('a page without a piece uses the queue as read', () => {
        expect(noneQueue('#Q=[I](T)OS')).toBe('[I]TOS');
        expect(noneQueue('#Q=[](T)OS')).toBe('[]TOS');
        // CURRENT is left out of the draws when it is empty
        expect(noneQueue('#Q=[I]()TO')).toBe('[I]TO');
        // A queue written on the page itself keeps a lone HOLD piece in HOLD
        expect(noneQueue('#Q=[I]()')).toBe('[I]');
    });

    test('rule 1: the first draw is the placed piece', () => {
        expect(placedQueue('#Q=[](T)TI', Piece.T)).toBe('[]TI');
        expect(placedQueue('#Q=[O](T)IS', Piece.T)).toBe('[O]IS');
        // Rule 1 wins over rule 2 when both apply
        expect(placedQueue('#Q=[T](T)I', Piece.T)).toBe('[T]I');
    });

    test('rule 2: HOLD is the placed piece', () => {
        expect(placedQueue('#Q=[I](T)OS', Piece.I)).toBe('[T]OS');
        expect(placedQueue('#Q=[I]()', Piece.I)).toBe('[]');
    });

    test('rule 3: HOLD is empty and the second draw is the placed piece', () => {
        expect(placedQueue('#Q=[](T)IO', Piece.I)).toBe('[T]O');
    });

    test('no rule applies: the page queue cannot be used', () => {
        expect(placedQueue('#Q=[](T)IO', Piece.O)).toBeNull();
        // Rule 3 needs an empty HOLD
        expect(placedQueue('#Q=[S](T)I', Piece.I)).toBeNull();
        expect(placedQueue('#Q=[]()', Piece.T)).toBeNull();
    });

    test('a pending piece is matched but not consumed', () => {
        expect(pendingQueue('#Q=[](T)IO', Piece.T)).toBe('[]TIO');
        expect(pendingQueue('#Q=[I](T)O', Piece.I)).toBe('[I]TO');
        expect(pendingQueue('#Q=[](T)IO', Piece.I)).toBe('[]TIO');
        expect(pendingQueue('#Q=[](T)IO', Piece.T, true)).toBe('[]TIO');
        // The lone HOLD piece is moved only after a placement
        expect(pendingQueue('#Q=[I]()', Piece.I)).toBe('[I]');
    });

    test('a pending piece that matches no rule makes the page queue unusable', () => {
        expect(pendingQueue('#Q=[](T)IO', Piece.O)).toBeNull();
        expect(pendingQueue('#Q=[](T)IO', Piece.O, true)).toBeNull();
    });

    test.each<[string, Piece, string]>([
        ['#Q=[I](T)', Piece.T, '[]I'],
        ['#Q=[I](T)', Piece.I, '[]T'],
        ['#Q=[](T)I', Piece.I, '[]T'],
    ])('%s placing piece %d: a lone HOLD piece becomes the single draw, as on the next page', (
        comment, piece, expected,
    ) => {
        expect(placedQueue(comment, piece)).toBe(expected);
        expect(nextPageQueue(comment, piece)).toBe(expected);
    });

    test('ordinary queues give the same queue on the placed page and on the next page', () => {
        expect(placedQueue('#Q=[](T)TI', Piece.T)).toBe('[]TI');
        expect(nextPageQueue('#Q=[](T)TI', Piece.T)).toBe('[]TI');
        expect(placedQueue('#Q=[I](T)OS', Piece.I)).toBe('[T]OS');
        expect(nextPageQueue('#Q=[I](T)OS', Piece.I)).toBe('[T]OS');
        expect(placedQueue('#Q=[](T)IO', Piece.I)).toBe('[T]O');
        expect(nextPageQueue('#Q=[](T)IO', Piece.I)).toBe('[T]O');
    });
});

// These differences between the placed page and the page after it are documented and left as they are
describe('resolvePcFinderStart: page queue, remaining differences from the inherited queue', () => {
    test('an empty CURRENT follows the table on the placed page', () => {
        expect(placedQueue('#Q=[I]()TO', Piece.I)).toBe('[T]O');
        expect(nextPageQueue('#Q=[I]()TO', Piece.I)).toBe('[]TO');

        expect(placedQueue('#Q=[I]()IO', Piece.I)).toBe('[I]O');
        expect(nextPageQueue('#Q=[I]()IO', Piece.I)).toBe('[]IO');

        expect(placedQueue('#Q=[]()TOI', Piece.O)).toBe('[T]I');
        expect(nextPageQueue('#Q=[]()TOI', Piece.O)).toBe('[]TOI');
    });

    test('the section after ";" is ignored', () => {
        expect(noneQueue('#Q=[](T)I;#Q=[](O)')).toBe('[]TI');
        expect(placedQueue('#Q=[](T);#Q=[](I)', Piece.T)).toBe('[]');
        expect(nextPageQueue('#Q=[](T);#Q=[](I)', Piece.T)).toBe('[]I');
    });

    test('a metadata prefix is skipped on its own page; the next page shows the same comment', () => {
        expect(noneQueue('b2b=1 | #Q=[](T)I')).toBe('[]TI');
        expect(noneQueue('b2b=1 combo=2 | #Q=[O](T)I')).toBe('[O]TI');
        expect(placedQueue('b2b=1 | #Q=[](T)I', Piece.T)).toBe('[]I');
        expect(nextPageQueue('b2b=1 | #Q=[](T)I', Piece.T)).toBe('[]TI');
    });

    test('lower-case piece letters are read as pieces', () => {
        expect(noneQueue('#Q=[i](t)o')).toBe('[I]TO');
        expect(placedQueue('#Q=[I](t)O', Piece.T)).toBe('[I]O');
        expect(nextPageQueue('#Q=[I](t)O', Piece.T)).toBe('[I]TO');
    });

    test('a queue containing a space is unusable on its own page', () => {
        expect(noneQueue('#Q=[](T) O')).toBeNull();
        expect(placedQueue('#Q=[](T) O', Piece.T)).toBeNull();
        expect(nextPageQueue('#Q=[](T) O', Piece.T)).toBe('[]O');
    });
});

describe('resolvePcFinderStart: comments that are not a page queue', () => {
    test('the legacy HOLD:NEXT form is not a page queue', () => {
        expect(noneQueue('I:TO')).toBeNull();
        expect(noneQueue('TIO')).toBeNull();
    });

    test('a metadata-only comment is not a page queue', () => {
        expect(noneQueue('b2b=1')).toBeNull();
        expect(noneQueue('b2b=1 combo=2')).toBeNull();
        expect(noneQueue('b2b=1 | ')).toBeNull();
        expect(noneQueue('b2b=1 | I:TO')).toBeNull();
    });

    test('lower-case #q= is not a page queue', () => {
        expect(noneQueue('#q=[](T)I')).toBeNull();
        expect(placedQueue('#q=[](T)I', Piece.T)).toBeNull();
        expect(nextPageQueue('#q=[](T)I', Piece.T)).toBeNull();
    });

    test('an unreadable comment gives no page queue', () => {
        expect(noneQueue('')).toBeNull();
        expect(noneQueue('hello')).toBeNull();
        expect(noneQueue('#Q=[IT](O)')).toBeNull();
        expect(noneQueue('#Q=[](T)X')).toBeNull();
        expect(noneQueue('#Q=[](T)I | b2b=1')).toBeNull();
        expect(noneQueue('note | #Q=[](T)I')).toBeNull();
    });

    test('a page without any comment gives no page queue', () => {
        const pages = buildPages([{}]);
        pages[0].comment = {};

        expect(resolvePcFinderStart(pages, 0, 4).pageQueue).toBeNull();
    });
});

describe('buildPcFinderSignature', () => {
    const signatureOf = (pages: Page[], pageIndex: number = 0, overrides: Partial<SignatureContext> = {}) => (
        buildPcFinderSignature(resolvePcFinderStart(pages, pageIndex, 4), { ...context, ...overrides })
    );

    const comment = '#Q=[](T)IO';
    const base = () => buildPages([{ comment, field: fieldOf('XXXX______') }]);

    test('is stable for the same origin', () => {
        expect(signatureOf(base())).toBe(signatureOf(base()));
    });

    test('changes with any cell of the board, including cells above the lines', () => {
        const changed = buildPages([{ comment, field: fieldOf('XXXXX_____') }]);
        expect(signatureOf(changed)).not.toBe(signatureOf(base()));

        const top = new Field({ field: PlayField.load('XXXX______') });
        top.setToPlayField(229, Piece.Gray);
        expect(signatureOf(buildPages([{ comment, field: top }]))).not.toBe(signatureOf(base()));
    });

    test('ignores a colour-only change', () => {
        const recoloured = buildPages([{ comment, field: fieldOf('IIII______') }]);
        expect(signatureOf(recoloured)).toBe(signatureOf(base()));
    });

    test('changes with the page queue, and with its usability', () => {
        const otherQueue = buildPages([{ comment: '#Q=[](T)OI', field: fieldOf('XXXX______') }]);
        const otherHold = buildPages([{ comment: '#Q=[T]()IO', field: fieldOf('XXXX______') }]);
        const unusable = buildPages([{ comment: 'hello', field: fieldOf('XXXX______') }]);
        const empty = buildPages([{ comment: '#Q=[]()', field: fieldOf('XXXX______') }]);

        const signatures = [base(), otherQueue, otherHold, unusable, empty].map(pages => signatureOf(pages));
        expect(new Set(signatures).size).toBe(signatures.length);
    });

    test('ignores the page queue when the user typed a queue', () => {
        const otherQueue = buildPages([{ comment: '#Q=[](T)OI', field: fieldOf('XXXX______') }]);
        const unusable = buildPages([{ comment: 'hello', field: fieldOf('XXXX______') }]);
        const typed = { includePageQueue: false };

        expect(signatureOf(otherQueue, 0, typed)).toBe(signatureOf(base(), 0, typed));
        expect(signatureOf(unusable, 0, typed)).toBe(signatureOf(base(), 0, typed));
        // The board still counts
        const changed = buildPages([{ comment, field: fieldOf('XXXXX_____') }]);
        expect(signatureOf(changed, 0, typed)).not.toBe(signatureOf(base(), 0, typed));
    });

    test('changes with the rotation system, the node id and the page index', () => {
        expect(signatureOf(base(), 0, { rotationSystem: 'srsPlus' })).not.toBe(signatureOf(base()));
        expect(signatureOf(base(), 0, { nodeId: 'node-2' })).not.toBe(signatureOf(base()));
        expect(signatureOf(base(), 0, { nodeId: null })).not.toBe(signatureOf(base()));
        expect(signatureOf(base(), 0, { nodeId: null })).not.toBe(signatureOf(base(), 0, { nodeId: 'null' }));

        // The next page has the same board, queue and kind
        const pages = withNextPage(base());
        expect(signatureOf(pages, 1)).not.toBe(signatureOf(pages, 0));
    });

    test('changes with the origin piece: type, rotation, position and Lock', () => {
        const pending = (piece: Move, lock: boolean = false) => signatureOf(buildPages([{ comment, piece, lock }]));
        const piece = floating(Piece.T);
        const signatures = [
            pending(piece),
            pending({ ...piece, coordinate: { x: 5, y: 10 } }),
            pending({ ...piece, coordinate: { x: 4, y: 11 } }),
            pending({ ...piece, rotation: Rotation.Right }),
            pending(floating(Piece.I)),
            // Still pending on the same board: only the Lock flag differs
            pending(piece, true),
            signatureOf(buildPages([{ comment }])),
        ];

        expect(new Set(signatures).size).toBe(signatures.length);
    });

    test('changes with the origin kind alone', () => {
        const start = resolvePcFinderStart(buildPages([{ comment, piece: floating(Piece.T) }]), 0, 4);
        expect(start.kind).toBe('pending');

        expect(buildPcFinderSignature({ ...start, kind: 'placed' }, context))
            .not.toBe(buildPcFinderSignature(start, context));
        expect(buildPcFinderSignature({ ...start, kind: 'none' }, context))
            .not.toBe(buildPcFinderSignature(start, context));
    });

    test('differs between a pending and a placed piece at the same position', () => {
        const piece = grounded(Piece.T);
        expect(signatureOf(buildPages([{ comment, piece, lock: true }])))
            .not.toBe(signatureOf(buildPages([{ comment, piece }])));
    });
});

describe('resolvePcFinderOriginKind', () => {
    test('a placed piece keeps the page queue before it and takes it out after it', () => {
        const origin = resolvePcFinderOriginKind(placedPages('#Q=[](T)IO', Piece.T), 0);
        expect(origin.kind).toBe('placed');
        expect(show(origin.queueBefore)).toBe('[]TIO');
        expect(show(origin.queueAfter)).toBe('[]IO');
        expect(origin.piece!.type).toBe(Piece.T);
    });

    test('the board before the piece is the command board', () => {
        const pages = buildPages([{ field: fieldOf('XXXXXX____'), lock: true, piece: grounded(Piece.I) }]);
        const origin = resolvePcFinderOriginKind(pages, 0);
        expect(origin.commandField.equals(new Pages(pages).getField(0, PageFieldOperation.Command))).toBe(true);
    });

    test('a piece in the air is pending and a page without one is none', () => {
        expect(resolvePcFinderOriginKind(buildPages([{ lock: true, piece: floating(Piece.T) }]), 0).kind)
            .toBe('pending');
        expect(resolvePcFinderOriginKind(buildPages([{}]), 0).kind).toBe('none');
    });
});
