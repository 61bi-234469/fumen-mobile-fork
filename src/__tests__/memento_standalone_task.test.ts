/** @jest-environment jsdom */

import { HistoryTask, OperationTask, toDecoratorOperationTask } from '../history_task';
import { Page } from '../lib/fumen/types';

// memento is a module singleton: load a fresh one for every test
const loadMemento = () => {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('../memento').memento as typeof import('../memento').memento;
};

const createTask = (name: string, log: string[], extra: Partial<OperationTask> = {}): OperationTask => ({
    replay: (pages: Page[]) => {
        log.push(`replay:${name}`);
        return { pages, index: 0 };
    },
    revert: (pages: Page[]) => {
        log.push(`revert:${name}`);
        return { pages, index: 0 };
    },
    fixed: false,
    key: name,
    ...extra,
});

// A whole-document load: both directions say that the document was replaced
const createLoadTask = (name: string, log: string[]): HistoryTask => ({
    replay: async () => {
        log.push(`replay:${name}`);
        return { pages: [] as Page[], index: 0, treeDisabled: true, documentReplaced: true };
    },
    revert: async () => {
        log.push(`revert:${name}`);
        return { pages: [] as Page[], index: 0, treeDisabled: true, documentReplaced: true };
    },
    fixed: true,
    key: name,
});

describe('standalone history tasks', () => {
    const pages = [] as Page[];
    const spawn = [undefined, undefined, true] as const;

    // [0]base [1]spawnT [2]moveT [3]import(standalone) [4]moveA [5]spawnI [6]moveI
    const registerAroundImport = (memento: ReturnType<typeof loadMemento>, log: string[]) => {
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createTask('moveT', log));
        memento.register(createTask('import', log, { standalone: true }));
        memento.register(createTask('moveA', log));
        memento.register(createTask('spawnI', log), ...spawn);
        memento.register(createTask('moveI', log));
    };

    test('a grouped undo undoes a standalone task on top alone', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createTask('moveT', log));
        memento.register(createTask('import', log, { standalone: true }));

        const result = await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });

        expect(log).toEqual(['revert:import']);
        expect(result!.undoCount).toBe(2);
        expect(result!.redoCount).toBe(1);
    });

    test('a grouped undo stops right after a standalone task instead of crossing it', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createTask('import', log, { standalone: true }));
        memento.register(createTask('moveA', log));
        memento.register(createTask('moveB', log));

        // No current piece: the target would be spawnT, on the far side of the import
        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: false });
        expect(log).toEqual(['revert:moveB', 'revert:moveA']);

        log.length = 0;
        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: false });
        expect(log).toEqual(['revert:import']);
    });

    test('with no spawn before it, a grouped undo of the first spawn returns to right after the import', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createLoadTask('load', log));
        memento.register(createTask('import', log, { standalone: true }));
        memento.register(createTask('moveA', log));
        memento.register(createTask('insert', log));
        memento.register(createTask('spawnI', log), ...spawn);

        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });
        expect(log).toEqual(['revert:spawnI', 'revert:insert', 'revert:moveA']);

        // Symmetric with the grouped redo that starts right after the import
        log.length = 0;
        await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:moveA', 'replay:insert', 'replay:spawnI']);
    });

    test('a grouped undo of a load undoes only the load, even with an import before it', async () => {
        for (const currentPieceSpawned of [true, false]) {
            const memento = loadMemento();
            const log: string[] = [];
            memento.register(createTask('base', log));
            memento.register(createTask('import', log, { standalone: true }));
            memento.register(createTask('edit', log));
            memento.register(createLoadTask('load', log));

            await memento.undoToPieceSpawn(pages, { currentPieceSpawned });
            expect(log).toEqual(['revert:load']);
        }
    });

    test('an import that became the oldest entry still bounds a grouped undo and redo', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('import', log, { standalone: true }));
        for (let index = 0; index < 198; index += 1) {
            memento.register(createTask(`edit${index}`, log));
        }
        // The history keeps 200 entries: this drops 'base' and leaves the import at index 0
        memento.register(createTask('spawnI', log), ...spawn);

        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });
        expect(log).toHaveLength(199);
        expect(log[0]).toBe('revert:spawnI');
        expect(log[198]).toBe('revert:edit0');

        log.length = 0;
        await memento.redoToPieceSpawn(pages);
        expect(log).toHaveLength(199);
        expect(log[198]).toBe('replay:spawnI');
    });

    test('without a standalone task, a grouped undo with no earlier spawn still undoes one step', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createLoadTask('load', log));
        memento.register(createTask('moveA', log));
        memento.register(createTask('spawnI', log), ...spawn);

        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });
        expect(log).toEqual(['revert:spawnI']);
    });

    test('a grouped redo applies a standalone task alone and stops in front of one', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        registerAroundImport(memento, log);
        for (let count = 0; count < 5; count += 1) {
            await memento.undo(pages);
        }
        // undo stack: base, spawnT (a spawn boundary); redo: moveT, import, moveA, spawnI, moveI
        log.length = 0;

        await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:moveT']);

        log.length = 0;
        await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:import']);
    });

    test('the state right after a standalone task starts a grouped redo', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        registerAroundImport(memento, log);

        // The current piece is spawnI's: the grouped undo goes back to the previous boundary,
        // which is the import, and stops with the import on top
        await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });
        expect(log).toEqual(['revert:moveI', 'revert:spawnI', 'revert:moveA']);

        // Redo returns by the same unit, up to the next spawn
        log.length = 0;
        const result = await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:moveA', 'replay:spawnI']);
        expect(result!.redoCount).toBe(1);
    });

    test('never merges with a neighbour that has the same key', () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        expect(memento.register(createTask('edit', log), 'edit')).toBe(1);
        expect(memento.register(createTask('edit', log, { standalone: true }), 'edit')).toBe(2);
        expect(memento.register(createTask('edit', log), 'edit')).toBe(3);
        // Unmarked tasks still merge
        expect(memento.register(createTask('edit', log), 'edit')).toBe(3);
    });

    test('the mark stays with its task when the oldest entries are dropped', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('import', log, { standalone: true }));
        for (let index = 0; index < 205; index += 1) {
            memento.register(createTask(`edit${index}`, log), undefined, undefined, index === 100);
        }
        memento.register(createTask('late', log, { standalone: true }));

        const result = await memento.undoToPieceSpawn(pages, { currentPieceSpawned: false });

        expect(log).toEqual(['revert:late']);
        expect(result!.redoCount).toBe(1);
    });

    test('a new task discards the redo side together with its marks', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createTask('import', log, { standalone: true }));
        await memento.undo(pages);
        memento.register(createTask('moveA', log));
        memento.register(createTask('spawnI', log), ...spawn);
        await memento.undo(pages);
        await memento.undo(pages);
        log.length = 0;

        // On the spawnT boundary with moveA and spawnI to redo: nothing standalone is left in between
        await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:moveA', 'replay:spawnI']);
    });

    test('unmarked histories behave as before', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createTask('moveT', log));
        memento.register(createTask('spawnI', log), ...spawn);
        memento.register(createTask('moveI', log));

        const undone = await memento.undoToPieceSpawn(pages, { currentPieceSpawned: true });
        expect(log).toEqual(['revert:moveI', 'revert:spawnI', 'revert:moveT']);
        expect(undone!.documentReplaced).toBeUndefined();
        expect(undone!.treeState).toBeUndefined();

        log.length = 0;
        await memento.redoToPieceSpawn(pages);
        expect(log).toEqual(['replay:moveT', 'replay:spawnI']);
    });

    test('a grouped redo that crosses a document load reports the replacement', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        memento.register(createTask('base', log));
        memento.register(createTask('spawnT', log), ...spawn);
        memento.register(createLoadTask('load', log));
        memento.register(createTask('moveA', log));
        memento.register(createTask('spawnI', log), ...spawn);
        for (let count = 0; count < 3; count += 1) {
            await memento.undo(pages);
        }
        log.length = 0;

        const result = await memento.redoToPieceSpawn(pages);

        // The last step is a plain move, yet the group as a whole switched documents
        expect(log).toEqual(['replay:load', 'replay:moveA', 'replay:spawnI']);
        expect(result!.documentReplaced).toBe(true);
    });

    test('single undo and redo pass the replacement mark and the tree state through', async () => {
        const memento = loadMemento();
        const log: string[] = [];
        const tree = { enabled: false, nodes: [], rootId: null, activeNodeId: null };
        memento.register(createTask('base', log));
        memento.register(createLoadTask('load', log));
        memento.register({
            ...createTask('import', log, { standalone: true }),
            revert: (current: Page[]) => ({ pages: current, index: 0, treeState: tree }),
        });

        expect((await memento.undo(pages))!.treeState).toBe(tree);
        expect((await memento.undo(pages))!.documentReplaced).toBe(true);
        expect((await memento.redo(pages))!.documentReplaced).toBe(true);
    });

    test('merging two operation tasks keeps the first key and drops no mark', () => {
        const log: string[] = [];
        const merged = toDecoratorOperationTask(createTask('a', log), createTask('b', log));
        expect(merged.key).toBe('a');
        expect(merged.standalone).toBeUndefined();
    });
});
