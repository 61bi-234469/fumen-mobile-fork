/** @jest-environment jsdom */
jest.mock('../../../env', () => ({ PageEnv: { Version: 'test', Debug: false } }));
jest.mock('../../../actions', () => ({ actions: {}, main: {} }));
jest.mock('../../../lib/cold_clear/ColdClearWrapper', () => ({ ColdClearWrapper: class {} }));
jest.mock('../../../lib/ttrm/ReplayWorkerWrapper', () => ({ ReplayWorkerWrapper: class {} }));
jest.mock('konva', () => {
    const node = () => new Proxy({}, { get: () => () => undefined });
    const nodeClass = new Proxy(class {}, { construct: node });
    return { __esModule: true, default: new Proxy({}, { get: () => nodeClass }) };
});
jest.mock('../../../lib/input_stats', () => {
    const original = jest.requireActual('../../../lib/input_stats');
    return { ...original, computeInputStats: jest.fn(original.computeInputStats) };
});

import { Piece, Screens } from '../../../lib/enums';
import { Field } from '../../../lib/fumen/field';
import { computeInputStats } from '../../../lib/input_stats';
import { initState } from '../../../states';
import { view } from '../editor';

const render = (editorUi: object, height = 844) => {
    const state: any = {
        ...initState,
        fumen: {
            ...initState.fumen,
            currentIndex: 0,
            maxPage: 1,
            pages: [{
                index: 0,
                field: { obj: new Field({}) },
                comment: { text: '' },
                flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
            }],
        },
        mode: { ...initState.mode, screen: Screens.Editor, piece: Piece.Gray },
        editorUi: { ...initState.editorUi, ...editorUi },
        display: { ...initState.display, height, width: 390 },
    };
    const actions: any = new Proxy({}, { get: () => () => undefined });
    return JSON.stringify(view(state, actions));
};

describe('INPUT statistics in the editor', () => {
    beforeEach(() => {
        (computeInputStats as jest.Mock).mockClear();
        // jsdom has no canvas; text measuring falls back without a context
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    });

    test.each(['paint', 'select'])('are not computed in %s', (primaryTool) => {
        render({ primaryTool });
        expect(computeInputStats).not.toHaveBeenCalled();
    });

    test('are not computed in the PIECE edit layout', () => {
        render({ primaryTool: 'piece', pieceLayout: 'select' });
        expect(computeInputStats).not.toHaveBeenCalled();
    });

    // 盤面の高さに応じて、全部入り → 簡略 → 連鎖のみ → 非表示と切り替わる
    test('are computed only while a panel fits in INPUT', () => {
        const shown = new Set<string>();
        for (let height = 844; 200 <= height; height -= 4) {
            (computeInputStats as jest.Mock).mockClear();
            const html = render({ primaryTool: 'piece', pieceLayout: 'play' }, height);
            const panel = html.includes('"input-stats-rules"') ? 'summary'
                : html.includes('"input-stats-action"') ? 'compact'
                    : html.includes('"input-stats"') ? 'chain' : 'none';
            shown.add(panel);
            expect(computeInputStats).toHaveBeenCalledTimes(panel === 'none' ? 0 : 1);
        }
        expect([...shown]).toEqual(['summary', 'compact', 'chain', 'none']);
    });

    test('are computed once and shown in INPUT', () => {
        const html = render({ primaryTool: 'piece', pieceLayout: 'play' });
        expect(computeInputStats).toHaveBeenCalledTimes(1);
        expect(html).toContain('input-stats');
    });
});
