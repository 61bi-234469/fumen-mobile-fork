/** @jest-environment jsdom */
const mockOpenPage = jest.fn((_: { index: number }) => () => ({ opened: true }));

jest.mock('../../actions', () => ({
    actions: { openPage: (data: { index: number }) => mockOpenPage(data) },
    main: {},
}));
jest.mock('../../memento', () => ({ memento: {}, localStorageWrapper: {} }));
jest.mock('../../states', () => ({ resources: { konva: { stage: { isReady: false } }, modals: {} } }));
jest.mock('../../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));
jest.mock('../cold_clear', () => ({ coldClearActions: {} }));

import { TouchTypes } from '../../lib/enums';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { fieldEditorActions } = require('../field_editor');

const createState = (touch: TouchTypes, inferences: number[]): any => ({
    fumen: { pages: [], currentIndex: 2 },
    mode: { touch },
    events: { inferences },
    cache: {},
});

describe.each([
    ['Drawing', TouchTypes.Drawing],
    ['Piece', TouchTypes.Piece],
])('resetInferencePiece in %s mode', (_, touch) => {
    beforeEach(() => mockOpenPage.mockClear());

    test('does not recompute the page without inferences', () => {
        const next = fieldEditorActions.resetInferencePiece()(createState(touch, []));

        expect(next.events.inferences).toEqual([]);
        expect(mockOpenPage).not.toHaveBeenCalled();
    });

    test('redraws the page to remove pending inferences', () => {
        const next = fieldEditorActions.resetInferencePiece()(createState(touch, [4]));

        expect(next.events.inferences).toEqual([]);
        expect(next.opened).toBe(true);
        expect(mockOpenPage).toHaveBeenCalledWith({ index: 2 });
    });
});
