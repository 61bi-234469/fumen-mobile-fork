import { convertActions } from '../convert';
import { OperationTask, toPage, toPrimitivePage } from '../../history_task';
import { Field } from '../../lib/fumen/field';
import { Page } from '../../lib/fumen/types';

const mockTasks: OperationTask[] = [];

jest.mock('../../actions', () => ({
    actions: {
        removeUnsettledItems: () => () => undefined,
        mirrorRectSelection: () => () => undefined,
        reopenCurrentPage: () => () => undefined,
        registerHistoryTask: ({ task }: { task: any }) => () => {
            mockTasks.push(task);
            return undefined;
        },
    },
}));

const page = (index: number, field: Page['field'], comment: Page['comment'], quiz = true): Page => ({
    index, field, comment, flags: { quiz, lock: true, mirror: false, colorize: true, rise: false },
});
const key = (): Page['field'] => ({ obj: new Field({}) });
const comments = (pages: Page[]) => pages.map(({ comment }) => comment.text ?? comment.ref);
const clone = (pages: Page[]) => pages.map(p => toPage(toPrimitivePage(p)));

const mirror = (pages: Page[], currentIndex = 0) => {
    const next = convertActions.convertToMirror()({ fumen: { pages, currentIndex } } as any) as any;
    return next.fumen.pages as Page[];
};

describe('convertToMirror with quiz comments', () => {
    beforeEach(() => {
        mockTasks.length = 0;
    });

    test.each([
        ['its own quiz', { text: '#Q=[S](Z)LJ' }, true, '#Q=[Z](S)JL'],
        ['plain text', { text: 'JLS' }, false, 'JLS'],
        ['a reference to the current page', { ref: 0 }, true, 0],
    ])('mirrors each quiz once when the next page has %s', (_, comment, quiz, expected) => {
        const pages = [page(0, key(), { text: '#Q=[L](J)SZ' }), page(1, { ref: 0 }, comment, quiz)];
        const before = comments(pages);

        const mirrored = clone(mirror(pages));
        expect(comments(mirrored)).toEqual(['#Q=[J](L)ZS', expected]);

        const reverted = mockTasks[0].revert(clone(mirrored)).pages;
        expect(comments(reverted)).toEqual(before);
        expect(comments(mockTasks[0].replay(clone(reverted)).pages)).toEqual(comments(mirrored));
    });

    test('leaves the quiz of the next key page alone when it refers to a mirrored page', () => {
        const pages = [
            page(0, key(), { text: 'memo' }, false),
            page(1, { ref: 0 }, { text: '#Q=[S](Z)LJ' }),
            page(2, key(), { ref: 1 }),
            page(3, { ref: 2 }, { ref: 1 }),
        ];

        // Page 1 locks no piece, so page 2 starts from the same queue
        const mirrored = clone(mirror(pages));
        expect(comments(mirrored)).toEqual(['memo', '#Q=[Z](S)JL', '#Q=[S](Z)LJ', 2]);

        const reverted = mockTasks[0].revert(clone(mirrored)).pages;
        expect(comments(reverted)).toEqual(['memo', '#Q=[S](Z)LJ', 1, 1]);
    });
});
