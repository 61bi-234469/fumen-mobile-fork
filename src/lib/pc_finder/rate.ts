// The perfect-clear success rate alone, for the board info badge. On a small board the tilings of the empty cells come
// first; elsewhere every queue goes through PcFinderEngine.canClear. Both give the same verdicts.
import { PC_FINDER_SEEN_LIMIT, PC_FINDER_SUFFIX_LIMIT, PcFinderEngine } from './engine';
import { resolvePcFinderQueues, stopReasonOf } from './search';
import { judgeByTilings, PcFinderTilingLimits, usesTilings } from './tilings';
import { PcFinderRateRequest, PcFinderRateResponse } from './types';

export interface PcFinderRateHooks {
    now: () => number;
    post: (response: PcFinderRateResponse) => void;
}

export const runPcFinderRate = (
    request: PcFinderRateRequest, hooks: PcFinderRateHooks, limits?: PcFinderTilingLimits,
): void => {
    const { runId, rows, hold, useHold } = request;
    try {
        const engine = new PcFinderEngine(
            {
                rotationSystem: request.rotationSystem,
                use180: request.use180,
                softdrop: request.softdrop,
                hold: useHold,
                condition: request.condition,
            },
            { memoLimit: request.memoLimit, suffixLimit: PC_FINDER_SUFFIX_LIMIT, seenLimit: PC_FINDER_SEEN_LIMIT },
        );
        engine.now = hooks.now;
        engine.deadline = hooks.now() + request.timeLimitMs;
        const queues = resolvePcFinderQueues(request.queues);
        const tiled = usesTilings(rows, hold, queues, useHold)
            ? judgeByTilings(engine, rows, hold, queues, limits) : null;
        let success = 0;
        queues.forEach((draws, index) => {
            const cleared = tiled !== null && (tiled.complete || tiled.verdicts[index])
                ? tiled.verdicts[index] : engine.canClear(rows, rows.length, hold, draws);
            if (cleared) success += 1;
        });
        // Every queue has its verdict, so the rate stands even if the last one ended past the deadline
        hooks.post({ runId, success, type: 'rate', total: queues.length });
    } catch (error) {
        const reason = stopReasonOf(error);
        hooks.post(reason !== undefined
            ? { runId, reason, type: 'stopped' }
            : { runId, type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
};
