import { Piece } from './lib/enums';
import { Pages } from './lib/pages';
import { generateKey } from './lib/random';
import { Move, Page, PreCommand } from './lib/fumen/types';
import { decode } from './lib/fumen/fumen';
import { Field, PlayField } from './lib/fumen/field';
import { clonePageInternal } from './lib/page_internal';
import type { TreeNode, TreeNodeId } from './lib/fumen/tree_types';

export type HistoryTask = OperationTask | FixedTask;

// The tree as a task wants it restored, nodes and selection included, whether Tree mode is on or off
export interface HistoryTreeState {
    enabled: boolean;
    nodes: TreeNode[];
    rootId: TreeNodeId | null;
    activeNodeId: TreeNodeId | null;
}

interface TaskResult {
    pages: Page[];
    index: number;
    // Set by tasks that restore Tree mode as a whole: true turns it off, false keeps the tree
    // that the restored pages embed. Page-only tasks leave it unset.
    treeDisabled?: boolean;
    // The pages now belong to another document (a load was undone or redone)
    documentReplaced?: boolean;
    // Applied as it is, instead of deriving the tree from the pages or from the current state
    treeState?: HistoryTreeState;
}

export interface OperationTask {
    replay: (pages: Page[]) => TaskResult;
    revert: (pages: Page[]) => TaskResult;
    fixed: false;
    key: string;
    // Always undone and redone on its own: grouped undo/redo stops next to it and nothing merges into it
    standalone?: boolean;
}

export function isOperationTask(task: HistoryTask): task is OperationTask {
    return !task.fixed;
}

interface FixedTask {
    replay: () => Promise<TaskResult>;
    revert: () => Promise<TaskResult>;
    fixed: true;
    key: string;
    standalone?: boolean;
}

// Replaces every page. Both sides are snapshots of the pages as the editor held them (with #TREE=
// embedded while Tree mode is on), so redo restores the load's result exactly instead of decoding
// the fumen again and missing what the load changed (tree, colorize, comment tokens, INPUT state).
export const toFumenTask = (
    primitivePrev: PrimitivePage[],
    primitiveNext: PrimitivePage[],
    prevIndex: number,
    { prevTreeDisabled = false, nextTreeDisabled = false }: {
        prevTreeDisabled?: boolean,
        nextTreeDisabled?: boolean,
    } = {},
): FixedTask => {
    return {
        replay: async () => {
            return {
                pages: primitiveNext.map(toPage),
                index: 0,
                treeDisabled: nextTreeDisabled,
                documentReplaced: true,
            };
        },
        revert: async () => {
            return {
                pages: primitivePrev.map(toPage),
                index: prevIndex,
                treeDisabled: prevTreeDisabled,
                documentReplaced: true,
            };
        },
        fixed: true,
        key: generateKey(),
    };
};

export interface HistorySnapshot {
    pages: PrimitivePage[];
    index: number;
    tree: HistoryTreeState;
}

const cloneTreeState = (tree: HistoryTreeState): HistoryTreeState => ({
    ...tree,
    nodes: tree.nodes.map(node => ({ ...node, childrenIds: node.childrenIds.slice() })),
});

// Replaces every page and the tree with a snapshot taken before or after one operation. Unlike the
// #TREE= snapshots it restores the tree nodes when Tree mode is off too, and leaves the mode as it was.
export const toSnapshotTask = (prev: HistorySnapshot, next: HistorySnapshot): OperationTask => {
    const restore = (snapshot: HistorySnapshot) => (): TaskResult => ({
        pages: snapshot.pages.map(toPage),
        index: snapshot.index,
        treeState: cloneTreeState(snapshot.tree),
    });
    return {
        replay: restore(next),
        revert: restore(prev),
        fixed: false,
        key: generateKey(),
        standalone: true,
    };
};

export const toSinglePageTask = (index: number, primitivePrev: PrimitivePage, next: Page): OperationTask => {
    const primitiveNext = toPrimitivePage(next);
    return {
        replay: (pages: Page[]) => {
            pages[index] = toPage(primitiveNext);
            return { pages, index };
        },
        revert: (pages: Page[]) => {
            pages[index] = toPage(primitivePrev);
            return { pages, index };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toRemovePageTask = (
    removeFromIndex: number,
    removeToIndex: number,
    primitivePrevs: PrimitivePage[],
    indexAfterReverting: number,
): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.deletePage(removeFromIndex, removeToIndex);
            const newPages = pagesObj.pages;
            return {
                pages: newPages,
                index: removeFromIndex < newPages.length ? removeFromIndex : newPages.length - 1,
            };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.insertPage(removeFromIndex, primitivePrevs.map(toPage));
            return { pages: pagesObj.pages, index: indexAfterReverting };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toInsertPageTask = (
    insertIndex: number,
    primitiveNexts: PrimitivePage[],
    indexAfterReverting: number,
): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.insertPage(insertIndex, primitiveNexts.map(toPage));
            return { pages: pagesObj.pages, index: insertIndex };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.deletePage(insertIndex, insertIndex + primitiveNexts.length);
            return { pages: pagesObj.pages, index: indexAfterReverting };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toKeyPageTask = (index: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.toKeyPage(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.toRefPage(index);
            return { index, pages: pagesObj.pages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toRefPageTask = (index: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.toRefPage(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.toKeyPage(index);
            return { index, pages: pagesObj.pages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toFreezeCommentTask = (index: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.freezeComment(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.unfreezeComment(index);
            return { index, pages: pagesObj.pages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toUnfreezeCommentTask = (index: number, prevComment: string): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.unfreezeComment(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.freezeComment(index);
            const newPages = pagesObj.pages;
            newPages[index].comment = { text: prevComment };
            return { index, pages: newPages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toSetQuizFlagTask = (index: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.setQuizFlag(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.unsetQuizFlag(index);
            return { index, pages: pagesObj.pages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toUnsetQuizFlagTask = (index: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.unsetQuizFlag(index);
            return { index, pages: pagesObj.pages };
        },
        revert: (pages: Page[]) => {
            const pagesObj = new Pages(pages);
            pagesObj.setQuizFlag(index);
            return { index, pages: pagesObj.pages };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toPageTaskStack = (tasks: OperationTask[], pageIndexAfterReverting?: number): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            let result: TaskResult = { pages, index: 0 };
            for (const task of tasks) {
                result = task.replay(result.pages);
            }
            return result;
        },
        revert: (pages: Page[]) => {
            let result: TaskResult = { pages, index: 0 };
            for (const task of tasks.concat().reverse()) {
                result = task.revert(result.pages);
            }
            return {
                pages: result.pages,
                index: pageIndexAfterReverting !== undefined ? pageIndexAfterReverting : result.index,
            };
        },
        fixed: false,
        key: generateKey(),
    };
};

export const toDecoratorOperationTask = (first: OperationTask, second: OperationTask): OperationTask => {
    return {
        replay: (pages: Page[]) => {
            const result1: TaskResult = first.replay(pages);
            return second.replay(result1.pages);
        },
        revert: (pages: Page[]) => {
            const result1 = second.revert(pages);
            return first.revert(result1.pages);
        },
        fixed: false,
        key: first.key,
    };
};

export interface PrimitivePage {
    index: number;
    field: {
        obj?: {
            play: Piece[];
            sentLine: Piece[];
        };
        ref?: number;
    };
    piece?: Move;
    comment: {
        text?: string;
        ref?: number;
    };
    commands?: {
        pre: {
            [key in string]: PreCommand;
        };
    };
    flags: {
        lock: boolean;
        mirror: boolean;
        colorize: boolean;
        rise: boolean;
        quiz: boolean;
    };
    internal?: Page['internal'];
}

export const toPrimitivePage = (page: Page): PrimitivePage => {
    const field = page.field.obj;
    const commands = page.commands;
    return {
        index: page.index,
        field: {
            obj: field !== undefined ? {
                play: field.toPlayFieldPieces(),
                sentLine: field.toSentLintPieces(),
            } : undefined,
            ref: page.field.ref,
        },
        piece: page.piece !== undefined ? {
            type: page.piece.type,
            coordinate: {
                ...page.piece.coordinate,
            },
            rotation: page.piece.rotation,
        } : undefined,
        comment: {
            text: page.comment.text,
            ref: page.comment.ref,
        },
        commands: commands !== undefined ? {
            pre: {
                ...commands.pre,
            },
        } : undefined,
        flags: {
            lock: page.flags.lock,
            mirror: page.flags.mirror,
            colorize: page.flags.colorize,
            rise: page.flags.rise,
            quiz: page.flags.quiz,
        },
        internal: clonePageInternal(page.internal),
    };
};

export const toPage = (page: PrimitivePage): Page => {
    const field = page.field.obj;
    const commands = page.commands;
    return {
        index: page.index,
        field: {
            obj: field !== undefined ? new Field({
                field: new PlayField({ pieces: field.play }),
                sentLine: new PlayField({ pieces: field.sentLine }),
            }) : undefined,
            ref: page.field.ref,
        },
        // Copy so that later edits of the restored page do not change the stored snapshot
        piece: page.piece !== undefined ? {
            type: page.piece.type,
            rotation: page.piece.rotation,
            coordinate: { ...page.piece.coordinate },
        } : undefined,
        comment: {
            text: page.comment.text,
            ref: page.comment.ref,
        },
        commands: commands !== undefined ? {
            pre: {
                ...commands.pre,
            },
        } : undefined,
        flags: {
            lock: page.flags.lock,
            mirror: page.flags.mirror,
            colorize: page.flags.colorize,
            rise: page.flags.rise,
            quiz: page.flags.quiz,
        },
        internal: clonePageInternal(page.internal),
    };
};
