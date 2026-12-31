import { FumenError, ViewError } from './errors';
import { isMinoPiece, Piece } from './enums';
import { Quiz } from './fumen/quiz';
import { Page, PreCommand } from './fumen/types';
import { Field } from './fumen/field';
import { clonePageInternal } from './page_internal';

const NEXT_PIECES = 5;

type CommentResult = TextCommentResult | QuizCommentResult;

export interface TextCommentResult {
    text: string;
    next: Piece[];
}

export function isTextCommentResult(result: CommentResult): result is TextCommentResult {
    return (result as TextCommentResult).text !== undefined;
}

export interface QuizCommentResult {
    quiz: string;
    quizAfterOperation: Quiz;
}

export function isQuizCommentResult(result: CommentResult): result is QuizCommentResult {
    return (result as QuizCommentResult).quiz !== undefined;
}

/**
 * Re-derive the quiz flag from the persisted comment/ref graph.
 *
 * quiz is not encoded independently in fumen; treating it as a second source
 * of truth makes tree and storage round-trips drift. References inherit the
 * validity of their referenced comment, including legacy multi-hop references.
 */
export const recomputeQuizFlags = (pages: Page[]): Page[] => {
    const quizByIndex: boolean[] = [];
    const resolving = new Set<number>();

    const resolve = (index: number): boolean => {
        if (index < 0 || index >= pages.length) {
            return false;
        }
        if (quizByIndex[index] !== undefined) {
            return quizByIndex[index];
        }
        if (resolving.has(index)) {
            quizByIndex[index] = false;
            return false;
        }

        resolving.add(index);
        const page = pages[index];
        let valid = false;
        if (page.comment.text !== undefined) {
            valid = Quiz.isQuizComment(page.comment.text);
        } else if (page.comment.ref !== undefined && page.comment.ref < index) {
            valid = resolve(page.comment.ref);
        }
        resolving.delete(index);
        quizByIndex[index] = valid;
        return valid;
    };

    return pages.map((page, index) => ({
        ...page,
        flags: {
            ...page.flags,
            quiz: resolve(index),
        },
    }));
};

export type PageCommentPhase = 'before' | 'after';

/** Resolve the effective comment text at a page, including quiz operations. */
export const resolvePageCommentSnapshot = (
    pages: Page[],
    pageIndex: number,
    phase: PageCommentPhase = 'before',
): string => {
    try {
        const result = new Pages(pages).getComment(pageIndex);
        if (!isQuizCommentResult(result)) {
            return result.text;
        }
        return phase === 'after' ? result.quizAfterOperation.format().toString() : result.quiz;
    } catch (e) {
        const visited = new Set<number>();
        let currentIndex = pageIndex;
        while (!visited.has(currentIndex) && 0 <= currentIndex && currentIndex < pages.length) {
            visited.add(currentIndex);
            const page = pages[currentIndex];
            if (page.comment.text !== undefined) {
                return page.comment.text;
            }
            if (page.comment.ref === undefined) {
                break;
            }
            currentIndex = page.comment.ref;
        }
        return '';
    }
};

export const resolvePageCommentText = (pages: Page[], pageIndex: number): string => {
    return resolvePageCommentSnapshot(pages, pageIndex, 'before');
};

/** Materialize selected page comments before a tree operation changes context. */
export const materializePageComments = (pages: Page[], pageIndices: Set<number>): Page[] => {
    const pagesCopy = pages.map(page => ({ ...page, flags: { ...page.flags } }));
    pageIndices.forEach((pageIndex) => {
        const page = pagesCopy[pageIndex];
        if (!page || !page.flags.quiz) {
            return;
        }
        const text = resolvePageCommentText(pagesCopy, pageIndex);
        pagesCopy[pageIndex] = {
            ...page,
            comment: { text },
            flags: { ...page.flags, quiz: Quiz.isQuizComment(text) },
        };
    });
    return pagesCopy;
};

// 必要があればCacheを作成しつつ、Pageを操作する
export class Pages {
    // Shallow copy
    constructor(public pages: Page[]) {
    }

    private static extractNext(pages: Page[]) {
        const next: Piece[] = [];
        const head = pages[0];
        let currentPiece = head.piece !== undefined ? head.piece.type : Piece.Empty;

        for (const nextPage of pages) {
            // ミノが変わったときは記録する
            if (nextPage.piece !== undefined && currentPiece !== nextPage.piece.type) {
                const pieceType = nextPage.piece.type;
                if (isMinoPiece(pieceType)) {
                    next.push(pieceType);
                }

                currentPiece = pieceType;
            }

            // 必要な数が溜まったら終了する
            if (NEXT_PIECES <= next.length) {
                break;
            }

            // ミノを接着したときは現在の使用ミノをEmptyに置き換える
            if (nextPage.piece === undefined || nextPage.flags.lock) {
                currentPiece = Piece.Empty;
            }
        }

        return next;
    }

    // 指定したページのコメントを取得する
    getComment(index: number): CommentResult {
        const currentPage = this.pages[index];
        return currentPage.flags.quiz ? this.restructureQuiz(index) : this.getDescription(index);
    }

    // 指定したページにコメントを設定する
    setComment(index: number, comment: string): void {
        const currentPage = this.pages[index];
        if (currentPage.comment.text === undefined) {
            this.freezeComment(index);
        }
        if (currentPage.comment.text !== undefined) {
            currentPage.comment.text = comment;
        }
    }

    // 指定したページのフィールドを取得する
    getField(index: number, operation: PageFieldOperation = PageFieldOperation.None): Field {
        return this.restructureField(index, operation);
    }

    /**
     * Reconstruct a contiguous range in one pass.
     *
     * Each returned field has the same value as `getField(index, operation)`.
     * Consumers which need to inspect a sequence of placements should use this
     * instead of repeatedly resolving every page from its reference point.
     * `toIndex` is exclusive.
     */
    replayFields(
        fromIndex: number,
        toIndex: number,
        operation: PageFieldOperation = PageFieldOperation.None,
    ): Field[] {
        if (fromIndex < 0 || toIndex < fromIndex || this.pages.length < toIndex) {
            throw new FumenError(`Illegal replay range: ${fromIndex}..${toIndex}`);
        }
        if (fromIndex === toIndex) {
            return [];
        }

        const values: Field[] = [];
        this.forEachReplayedField(
            Array.from({ length: toIndex - fromIndex }, (_, offset) => fromIndex + offset),
            operation,
            field => values.push(field),
        );
        return values;
    }

    /** Replay ordered page indices, restarting at discontinuities (tree branches) and at new field sources. */
    replayFieldIndices(indices: number[], operation: PageFieldOperation = PageFieldOperation.None): Field[] {
        const values: Field[] = [];
        this.forEachReplayedField(indices, operation, field => values.push(field));
        return values;
    }

    /**
     * Calls `callback` with the same field as `getField(index, operation)` for each index, in order.
     *
     * A page continues from the previous page only when both resolve from the same field source
     * (`getField` replays from the page's own `field.obj` or from its `field.ref`, and never
     * re-reads an intermediate page's `field.obj`). Anything else restarts through `getField`.
     * Fields are not retained, so long exports do not hold every page at once.
     */
    forEachReplayedField(
        indices: number[],
        operation: PageFieldOperation,
        callback: (field: Field, index: number) => void,
    ): void {
        let previous: { index: number, source: number | undefined, field: Field } | undefined;
        for (const index of indices) {
            const { obj, ref } = this.pages[index].field;
            const source = obj !== undefined ? index : ref;
            const continues = previous !== undefined && previous.index === index - 1
                && source !== undefined && source < index && source === previous.source;
            // `None` returns before the page's pre-command, so it is precisely the
            // state from which a forward replay must start.
            const field = continues ? previous!.field : this.getField(index, PageFieldOperation.None);
            const value = this.replayRange(field, index, index, operation);
            previous = { index, source, field };
            callback(value, index);
        }
    }

    // TODO: Add test
    insertRefPage(index: number) {
        if (index < 0) {
            throw new FumenError(`Illegal index: ${index}`);
        }

        // ひとつ前のページがないときはエラー
        const prev = this.pages[index - 1];
        if (prev === undefined) {
            throw new FumenError(`Not found prev page: ${index}`);
        }

        const page: Page = {
            index,
            field: { ref: undefined },
            comment: { ref: undefined },
            flags: {
                lock: prev.flags.lock,
                mirror: prev.flags.lock ? false : prev.flags.mirror,
                colorize: prev.flags.colorize,
                rise: prev.flags.lock ? false : prev.flags.rise,
                quiz: prev.flags.quiz,
            },
            piece: prev.flags.lock ? undefined : prev.piece,
        };

        // フィールドの参照
        if (prev.field.ref !== undefined) {
            page.field.ref = prev.field.ref;
        } else if (prev.field.obj !== undefined) {
            page.field.ref = index - 1;
        } else {
            throw new FumenError(`Unexpected field: ${prev.field}`);
        }

        // コメントの参照
        if (prev.comment.ref !== undefined) {
            page.comment.ref = prev.comment.ref;
        } else if (prev.comment.text !== undefined) {
            page.comment.ref = index - 1;
        } else {
            page.comment = {};
            page.flags.quiz = false;
        }

        this.insertPage(index, [page]);
    }

    // TODO: Add test
    insertKeyPage(index: number) {
        if (index < 0) {
            throw new FumenError(`Illegal index: ${index}`);
        }

        // ひとつ前のページがないときはエラー
        const prev = this.pages[index - 1];
        if (prev === undefined) {
            throw new FumenError(`Not found prev page: ${index}`);
        }

        const currentField = this.restructureField(index - 1, PageFieldOperation.All);

        const page: Page = {
            index,
            field: { obj: currentField },
            comment: { ref: undefined },
            flags: {
                lock: prev.flags.lock,
                mirror: prev.flags.lock ? false : prev.flags.mirror,
                colorize: prev.flags.colorize,
                rise: prev.flags.lock ? false : prev.flags.rise,
                quiz: prev.flags.quiz,
            },
            piece: prev.flags.lock ? undefined : prev.piece,
        };

        // コメントの参照
        if (prev.comment.ref !== undefined) {
            page.comment.ref = prev.comment.ref;
        } else if (prev.comment.text !== undefined) {
            page.comment.ref = index - 1;
        } else {
            page.comment = {};
            page.flags.quiz = false;
        }

        this.insertPage(index, [page]);
    }

    insertPage(insertPageIndex: number, insertedPages: Page[]) {
        if (insertedPages[0] === undefined) {
            throw new ViewError('No inserted pages');
        }

        const firstIndex = insertedPages[0].index;
        const pages = insertedPages.map((page, index) => {
            page.index = insertPageIndex + index;

            if (page.field.ref !== undefined) {
                const currentRef = page.field.ref;
                page.field.ref = insertPageIndex + (currentRef - firstIndex);
            }

            if (page.comment.ref !== undefined) {
                const currentRef = page.comment.ref;
                page.comment.ref = insertPageIndex + (currentRef - firstIndex);
            }

            return page;
        });

        const len = pages.length;
        const page = pages[len - 1];
        const ref = {
            field: page.field.ref !== undefined ? page.field.ref : page.index,
            comment: page.comment.ref !== undefined ? page.comment.ref : page.index,
        };

        this.pages = this.pages.slice(0, insertPageIndex)
            .concat(pages)
            .concat(this.pages.slice(insertPageIndex).map((page) => {
                page.index += len;

                if (page.field.ref !== undefined) {
                    const currentRef = page.field.ref;
                    if (currentRef < insertPageIndex) {
                        page.field.ref = ref.field;
                    } else if (insertPageIndex <= currentRef) {
                        page.field.ref += len;
                    }
                }

                if (page.comment.ref !== undefined) {
                    const currentRef = page.comment.ref;
                    if (currentRef < insertPageIndex) {
                        page.comment.ref = ref.comment;
                    } else if (insertPageIndex <= currentRef) {
                        page.comment.ref += len;
                    }
                }
                return page;
            }));
    }

    // TODO: Add test
    duplicatePage(index: number) {
        if (index < 0) {
            throw new FumenError(`Illegal index: ${index}`);
        }

        // ひとつ前のページがないときはエラー
        const prev = this.pages[index - 1];
        if (prev === undefined) {
            throw new FumenError(`Not found prev page: ${index}`);
        }

        const currentField = this.restructureField(index - 1, PageFieldOperation.Command);

        const page: Page = {
            index,
            internal: clonePageInternal(prev.internal),
            field: { obj: currentField },
            comment: { ref: undefined },
            flags: {
                ...prev.flags,
            },
            piece: prev.piece !== undefined ? {
                type: prev.piece.type,
                rotation: prev.piece.rotation,
                coordinate: {
                    ...prev.piece.coordinate,
                },
            } : undefined,
        };

        // コメントの参照
        if (prev.comment.ref !== undefined) {
            page.comment.ref = prev.comment.ref;
        } else if (prev.comment.text !== undefined) {
            page.comment.ref = index - 1;
        } else {
            page.comment = {};
            page.flags.quiz = false;
        }

        this.insertPage(index, [page]);
    }

    // TODO: Add unit test
    // from: include, to: exclude
    deletePage(fromPageIndex: number, toPageIndex: number) {
        const nextPage = this.pages[toPageIndex];

        const ref = {
            field: 0,
            comment: 0,
        };

        const reversedHeadPages = this.pages.slice(0, fromPageIndex).reverse();
        if (nextPage !== undefined && nextPage.field.obj !== undefined) {
            ref.field = fromPageIndex;
        } else {
            const lastKeyIndex = reversedHeadPages.findIndex(page => page.field.obj !== undefined);
            ref.field = 0 <= lastKeyIndex ? fromPageIndex - lastKeyIndex - 1 : 0;
        }

        if (nextPage !== undefined && nextPage.comment.text !== undefined) {
            ref.comment = fromPageIndex;
        } else {
            const lastKeyIndex = reversedHeadPages.findIndex(page => page.comment.text !== undefined);
            ref.comment = 0 <= lastKeyIndex ? fromPageIndex - lastKeyIndex - 1 : 0;
        }

        const len = toPageIndex - fromPageIndex;
        this.pages = this.pages.slice(0, fromPageIndex)
            .concat(this.pages.slice(toPageIndex).map((page) => {
                page.index -= len;

                if (page.field.ref !== undefined) {
                    const currentRef = page.field.ref;
                    if (currentRef <= fromPageIndex) {
                        page.field.ref = ref.field;
                    } else if (fromPageIndex < currentRef) {
                        page.field.ref -= len;
                    }
                }

                if (page.comment.ref !== undefined) {
                    const currentRef = page.comment.ref;
                    if (currentRef <= fromPageIndex) {
                        page.comment.ref = ref.comment;
                    } else if (fromPageIndex < currentRef) {
                        page.comment.ref -= len;
                    }
                }
                return page;
            }));
    }

    // TODO: Add test
    toRefPage(index: number) {
        const pages = this.pages;

        if (index <= 0 || pages.length <= index) {
            throw new FumenError(`Illegal index: ${index}`);
        }

        if (pages[index].field.obj === undefined) {
            throw new FumenError(`Not found field obj: ${index}`);
        }

        // フィールドの差分をコマンドにする
        const prevField = this.getField(index - 1, PageFieldOperation.All);
        const currentField = this.getField(index, PageFieldOperation.Command);

        pages[index].commands = parseToCommands(prevField, currentField);

        // 前のページで最も近いobjのインデックスを取得
        let ref = 0;
        for (let i = index - 1; 0 <= i; i -= 1) {
            if (pages[i].field.obj !== undefined) {
                ref = i;
                break;
            }
        }

        // 次のページ以降で、現在のページをrefにしていたページの参照先を置き換える
        for (let i = ref + 1; i < pages.length; i += 1) {
            const fieldRef = pages[i].field.ref;
            if (fieldRef === index) {
                pages[i].field.ref = ref;
            }
        }

        // 現在のフィールドを参照に置き換える
        pages[index].field = { ref };
    }

    // TODO: Add test
    toKeyPage(index: number) {
        const pages = this.pages;

        if (index <= 0 || pages.length <= index) {
            return;
        }

        const ref = pages[index].field.ref;
        if (ref === undefined) {
            return;
        }

        // 現在のフィールドを取得
        const currentField = this.getField(index, PageFieldOperation.None);

        // 次のページ以降で、現在のページより前をrefにしているページの参照先を置き換える
        for (let i = index + 1; i < pages.length; i += 1) {
            const fieldRef = pages[i].field.ref;
            if (fieldRef !== undefined && fieldRef < index) {
                pages[i].field.ref = index;
            }
        }

        // 反映
        pages[index].field = {
            obj: currentField,
        };
    }

    // TODO: Add test
    freezeComment(index: number) {
        const pages = this.pages;

        if (index <= 0 || pages.length <= index) {
            return;
        }

        const page = pages[index];
        if (page === undefined) {
            throw new FumenError('Not found page');
        }

        if (page.comment.text !== undefined) {
            return;
        }

        const ref = page.comment.ref;
        if (ref === undefined) {
            return;
        }

        // 現在のコメントを取得
        const currentCommentResult = this.getComment(index);
        if (isTextCommentResult(currentCommentResult)) {
            page.comment = { text: currentCommentResult.text };
        } else {
            page.comment = { text: currentCommentResult.quiz };
        }

        // 次のページ以降で、現在のページより前をrefにしているページの参照先を置き換える
        for (let i = index + 1; i < pages.length; i += 1) {
            const commentRef = pages[i].comment.ref;
            if (commentRef !== undefined && commentRef < index) {
                pages[i].comment.ref = index;
            }
        }
    }

    // TODO: Add test
    unfreezeComment(index: number) {
        const pages = this.pages;

        if (index <= 0 || pages.length <= index) {
            return;
        }

        const page = pages[index];
        if (page === undefined) {
            throw new FumenError('Not found page');
        }

        if (page.comment.ref !== undefined) {
            return;
        }

        const text = page.comment.text;
        if (text === undefined) {
            return;
        }

        // 参照させるページを取得
        let ref = 0;
        for (let i = index - 1; 0 <= i; i -= 1) {
            if (pages[i].comment.ref === undefined) {
                ref = i;
                break;
            }
        }

        // 次のページ以降で、現在のページをrefにしているページの参照先を置き換える
        for (let i = index + 1; i < pages.length; i += 1) {
            const commentRef = pages[i].comment.ref;
            if (commentRef !== undefined && commentRef === index) {
                pages[i].comment.ref = ref;
            }
        }

        // 反映
        pages[index].comment = { ref };
    }

    private restructureQuiz(pageIndex: number): TextCommentResult | QuizCommentResult {
        const currentPage = this.pages[pageIndex];

        const createQuizObj = (comment: string): Quiz | undefined => {
            if (!Quiz.isQuizComment(comment)) {
                return undefined;
            }

            try {
                return new Quiz(comment);
            } catch (e) {
                return undefined;
            }
        };

        const getQuiz = (): TextCommentResult | QuizCommentResult => {
            let state: undefined | {
                comment: string;
                quiz: Quiz | undefined;
                startIndex: number;
            } = undefined;

            // コメントがあるときはそのまま返却
            if (currentPage.comment.text !== undefined) {
                const comment = currentPage.comment.text;
                state = {
                    comment,
                    quiz: createQuizObj(comment),
                    startIndex: pageIndex,
                };
            } else {
                // 参照先から持ってくる
                const ref = currentPage.comment.ref;
                if (ref === undefined) {
                    throw new ViewError('Cannot open reference for comment');
                }

                const refPage = this.pages[ref];
                if (refPage.comment.text === undefined) {
                    throw new ViewError('Not found quiz');
                }

                const comment = refPage.comment.text;
                state = {
                    comment,
                    quiz: createQuizObj(comment),
                    startIndex: ref,
                };
            }

            // Quizのフォーマットが正しくないときは、通常コメントに切り返る
            if (!state.quiz) {
                return this.getDescription(pageIndex);
            }

            // 参照ページから現在のページまで操作を再現する
            let cache = { quiz: state.quiz, comment: state.comment };
            let result: QuizCommentResult = { quizAfterOperation: cache.quiz, quiz: cache.comment };
            for (let index = state.startIndex; index <= pageIndex; index += 1) {
                const quizPage = this.pages[index];

                if (!quizPage.flags.quiz) {
                    throw new ViewError('Unexpected quiz operation');
                }

                const currentQuiz = cache.quiz;
                if (!currentQuiz.canOperate()) {
                    // Quizが終了した後、変化することはないため、目的のページのNext, Holdを直接算出
                    return {
                        text: cache.comment,
                        next: Pages.extractNext(this.pages.slice(pageIndex)),
                    };
                }

                if (quizPage.flags.lock) {
                    if (quizPage.piece !== undefined && isMinoPiece(quizPage.piece.type)) {
                        try {
                            // ミノを操作をする
                            const nextQuiz = currentQuiz.nextIfEnd();
                            const operation = nextQuiz.getOperation(quizPage.piece.type);
                            const quizAfterOperation = nextQuiz.operate(operation);

                            result = { quizAfterOperation, quiz: cache.comment };
                            cache = { quiz: quizAfterOperation, comment: quizAfterOperation.format().toString() };
                        } catch {
                            // Keep the last valid queue state while a page is being edited.
                            result = { quizAfterOperation: cache.quiz, quiz: cache.comment };
                            const nextQuiz = currentQuiz.format();
                            cache = { quiz: nextQuiz, comment: nextQuiz.toString() };
                        }
                    } else {
                        result = { quizAfterOperation: cache.quiz, quiz: cache.comment };
                        const nextQuiz = currentQuiz.format();
                        cache = { quiz: nextQuiz, comment: nextQuiz.toString() };
                    }
                } else {
                    result = { quizAfterOperation: cache.quiz, quiz: cache.comment };
                }
            }

            return result;
        };

        return getQuiz();
    }

    // 通常のコメントを取得
    private getDescription(index: number): TextCommentResult {
        const page = this.pages[index];

        const getText = () => {
            // textがあるとき
            if (page.comment.text !== undefined) {
                return page.comment.text;
            }

            // 参照先から持ってくる
            if (page.comment.ref !== undefined) {
                const refPage = this.pages[page.comment.ref];

                if (refPage.comment.text === undefined) {
                    throw new ViewError('Unexpected comment');
                }

                return refPage.comment.text;
            }

            // A page may intentionally have no serialized comment.
            return '';
        };

        // Next, Holdを算出
        const next = Pages.extractNext(this.pages.slice(index));

        return {
            next,
            text: getText(),
        };
    }

    private restructureField(index: number, operation: PageFieldOperation): Field {
        const currentPage = this.pages[index];

        const getField = () => {
            let state: undefined | {
                field: Field;
                startIndex: number;
                cache: boolean;
            } = undefined;

            if (currentPage.field.obj !== undefined) {
                state = {
                    field: currentPage.field.obj.copy(),
                    startIndex: index,
                    cache: false,
                };
            } else {
                // 参照先から持ってくる
                const ref = currentPage.field.ref;
                if (ref === undefined) {
                    throw new ViewError('Cannot open reference for comment');
                }

                // キャッシュが見つからなかったとき
                const refPage = this.pages[ref];

                if (refPage.field.obj === undefined) {
                    throw new ViewError('Not found quiz');
                }

                state = {
                    field: refPage.field.obj.copy(),
                    startIndex: ref,
                    cache: false,
                };
            }

            return this.replayRange(state.field, state.startIndex, index, operation);
        };

        return getField();
    }

    // Moves `field` past `toIndex` and returns a copy taken at `operation` of that page.
    private replayRange(field: Field, fromIndex: number, toIndex: number, operation: PageFieldOperation): Field {
        let value: Field | undefined;
        for (let index = fromIndex; index <= toIndex; index += 1) {
            const isTarget = index === toIndex;
            if (isTarget && operation === PageFieldOperation.None) value = field.copy();
            const { flags, piece, commands } = this.pages[index];
            if (commands !== undefined) {
                Object.keys(commands.pre).map(key => commands.pre[key]).forEach((command: PreCommand) => {
                    if (command.type === 'block') field.setToPlayField(command.x + command.y * 10, command.piece);
                    if (command.type === 'sentBlock') field.setToSentLine(command.x + command.y * 10, command.piece);
                });
            }
            if (isTarget && operation === PageFieldOperation.Command) value = field.copy();
            if (flags.lock) {
                if (piece !== undefined && isMinoPiece(piece.type)) field.put(piece);
                field.clearLine();
                if (flags.rise) field.up();
                if (flags.mirror) field.mirror();
            }
            if (isTarget && operation === PageFieldOperation.All) value = field.copy();
        }
        return value!;
    }

    setQuizFlag(pageIndex: number): void {
        this.changeQuizFlag(pageIndex, true);
    }

    unsetQuizFlag(pageIndex: number): void {
        this.changeQuizFlag(pageIndex, false);
    }

    private changeQuizFlag(pageIndex: number, flag: boolean): void {
        const currentPage = this.pages[pageIndex];

        if (currentPage.comment.text === undefined) {
            throw new FumenError(`Comment does not exist in page: index=${pageIndex}, flag=${flag}`);
        }

        currentPage.flags.quiz = flag;
        for (let index = pageIndex + 1; index < this.pages.length; index += 1) {
            const page = this.pages[index];
            if (page.comment.ref === pageIndex) {
                page.flags.quiz = flag;
            } else {
                break;
            }
        }
    }
}

export enum PageFieldOperation {
    None = 'None',
    Command = 'Command',  // ミノをおく前のコマンドまで
    All = 'All',
}

// targetと同じ地形になるようなコマンドに変換
export const parseToCommands = (current: Field, goal: Field): Page['commands'] => {
    const commands: Page['commands'] = {
        pre: {},
    };

    // 地形の差をコマンドに変換
    for (let y = -1; y < 23; y += 1) {
        for (let x = 0; x < 10; x += 1) {
            const currentPiece = current.get(x, y);
            const goalPiece = goal.get(x, y);

            const isField = 0 <= y;
            const i = isField ? x + y * 10 : x;
            const type = isField ? 'block' : 'sentBlock';
            const key = `${type}-${i}`;

            if (currentPiece !== goalPiece) {
                // 操作の結果、最初のフィールドの状態から変化するとき
                commands.pre[key] = { x, type, y: isField ? y : y + 1, piece: goalPiece };
            }
        }
    }

    return commands;
};
