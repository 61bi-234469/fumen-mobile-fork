jest.mock('../../../states', () => ({}));
// エンジン名の表示だけを使う。実物は Worker 生成（import.meta）まで連れてくる
jest.mock('../../modals/cold_clear_menu', () => ({ engineDisplayName: () => 'Cold Clear' }));

import { ReplayMoveEval } from '../../../states';
import { currentEvalBadge } from '../replay_analysis_panel';

const move = (
    index: number, status: ReplayMoveEval['status'], loss?: number, rank?: number,
): ReplayMoveEval => ({ index, status, loss, rank, frame: index * 10 });

describe('currentEvalBadge', () => {
    test('shows nothing before the move is analyzed', () => {
        expect(currentEvalBadge([], 1)).toBeUndefined();
        expect(currentEvalBadge([move(1, 'pending')], 1)).toBeUndefined();
        // 開始地点（手番 0）には評価する手が無い
        expect(currentEvalBadge([move(1, 'ok', 0, 1)], 0)).toBeUndefined();
    });

    test('marks the best move', () => {
        expect(currentEvalBadge([move(1, 'ok', 0, 1)], 1)!.tone).toEqual('best');
        expect(currentEvalBadge([move(1, 'ok', 0, 3)], 1)!.tone).toEqual('best');
    });

    test('shows the loss of a worse move', () => {
        const badge = currentEvalBadge([move(1, 'ok', 0, 1), move(2, 'ok', 7057.4, 4)], 2)!;
        expect(badge.tone).toEqual('loss');
        expect(badge.text).toEqual('−7,057');
    });

    test('stays neutral for moves outside the AI candidates', () => {
        expect(currentEvalBadge([move(1, 'unmatched')], 1)!.tone).toEqual('neutral');
        expect(currentEvalBadge([move(1, 'skipped')], 1)!.text).toEqual('—');
    });
});
