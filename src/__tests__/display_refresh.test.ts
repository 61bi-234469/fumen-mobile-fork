/** @jest-environment jsdom */
// 実際の actions を通して、操作のあとに表示が古いまま残らないことを確かめる
jest.mock('../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));
jest.mock('hyperapp', () => ({
    h: () => ({}),
    app: () => new Proxy({}, { get: () => () => undefined }),
}));
jest.mock('konva', () => {
    const node = () => new Proxy({}, { get: () => () => undefined });
    const nodeClass = new Proxy(class {}, { construct: node });
    return { __esModule: true, default: new Proxy({}, { get: () => nodeClass }) };
});
jest.mock('../lib/cold_clear/ColdClearWrapper', () => ({ ColdClearWrapper: class {} }));
jest.mock('../lib/ttrm/ReplayWorkerWrapper', () => ({ ReplayWorkerWrapper: class {} }));
jest.mock('../view', () => ({ view: () => undefined }));
(global as any).__DEBUG__ = false;

import { actions } from '../actions';
import { Piece, Screens } from '../lib/enums';
import { Field } from '../lib/fumen/field';
import { Page } from '../lib/fumen/types';
import { HighlightType } from '../state_types';
import { initState, State } from '../states';

const run = (state: State, ...steps: ((state: State) => any)[]): State => (
    steps.reduce((current, step) => ({ ...current, ...(step(current) ?? {}) }), state)
);

const createPage = (index: number, text: string): Page => ({
    index,
    comment: { text },
    field: { obj: new Field({}) },
    flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
});

const open = (pages: Page[]): State => run(
    { ...initState, fumen: { ...initState.fumen, pages, maxPage: pages.length, currentIndex: 0 } },
    actions.openPage({ index: 0 }),
);

const hasMinoHighlight = (state: State): boolean => (
    state.field.some(block => block.highlight === HighlightType.Highlight2)
);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a row fill continues on the page opened during the stroke', () => {
    const state = run(
        open([createPage(0, ''), createPage(1, '')]),
        actions.changePaintTool({ tool: 'fillRow' }),
        actions.selectEditorPalette({ selection: Piece.Gray }),
        actions.ontouchStartField({ index: 25 }),
        actions.nextPage({ loop: false }),
        actions.ontouchMoveField({ index: 25 }),
    );

    expect(state.fumen.currentIndex).toBe(1);
    expect(state.field[20].piece).toBe(Piece.Gray);
    expect(state.field[25].piece).toBe(Piece.Empty);
});

describe('SPAWN mino candidates', () => {
    const armed = () => {
        const page = createPage(0, '');
        for (const index of [1, 2, 3, 12]) {
            page.field.obj!.setToPlayField(index, Piece.T);
        }
        const state = run(open([page]), actions.toggleSpawnMinoAndBlocks());
        expect(state.editorUi.spawnMinoToggle.pickArmed).toBe(true);
        expect(hasMinoHighlight(state)).toBe(true);
        return state;
    };

    test('lose the highlight when the tool changes', () => {
        const state = run(armed(), actions.changePaintTool({ tool: 'fill' }));

        expect(state.editorUi.spawnMinoToggle.pickArmed).toBe(false);
        expect(hasMinoHighlight(state)).toBe(false);
    });

    test('lose the highlight when an empty cell is tapped', () => {
        const state = run(armed(), actions.ontouchStartField({ index: 100 }), actions.ontouchEnd());

        expect(state.editorUi.spawnMinoToggle.pickArmed).toBe(false);
        expect(hasMinoHighlight(state)).toBe(false);
    });

    // 画面の切り替えは遅延実行されるので、本番と同じ順に changeScreen まで通す
    test.each([
        ['Reader', () => [actions.changeToReaderScreen(), actions.changeScreen({ screen: Screens.Reader })]],
        ['List', () => [actions.changeToListViewScreen(), actions.changeScreen({ screen: Screens.ListView })]],
        ['Replay', () => [actions.changeScreen({ screen: Screens.Replay })]],
    ])('lose the highlight when %s opens', (_, steps) => {
        const state = run(armed(), ...steps());

        expect(state.editorUi.spawnMinoToggle.pickArmed).toBe(false);
        expect(hasMinoHighlight(state)).toBe(false);
    });
});

describe('Reader comment', () => {
    const openPages = () => open([createPage(0, 'a'), createPage(1, 'b')]);
    const enterReader = [actions.changeToReaderScreen(), actions.changeScreen({ screen: Screens.Reader })];

    test('is not marked as just changed when Reader opens', () => {
        const moved = run(openPages(), actions.nextPage({ loop: false }));
        expect(moved.comment.isChanged).toBe(true);

        const state = run(moved, ...enterReader);

        expect(state.mode.screen).toBe(Screens.Reader);
        expect(state.comment).toMatchObject({ text: 'b', isChanged: false });
    });

    test('loses the mark when a menu operation settles the page', () => {
        const moved = run(openPages(), ...enterReader, actions.nextPage({ loop: false }));
        expect(moved.comment.isChanged).toBe(true);

        expect(run(moved, actions.removeUnsettledItems()).comment).toMatchObject({ text: 'b', isChanged: false });
    });
});
