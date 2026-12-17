import { Piece } from '../enums';
import { PcFinderHoldUse } from './types';

export interface PcFinderTransition { piece: Piece; nextHold: number; nextI: number; hold: PcFinderHoldUse; }

// The pieces that can be played next from (hold, draws[i..]). Order: place the current piece, swap with hold,
// stock into an empty hold, place the last held piece. Shared by the PC finder and the Cover engine
export const pcFinderTransitions = (
    hold: number, draws: Piece[], i: number, useHold: boolean,
): PcFinderTransition[] => {
    const result: PcFinderTransition[] = [];
    const len = draws.length;
    if (i < len) result.push({ piece: draws[i], nextHold: hold, nextI: i + 1, hold: 'none' });
    if (!useHold) return result;
    if (hold !== 0) {
        if (i >= len) {
            result.push({ piece: hold, nextHold: 0, nextI: i, hold: 'last' });
        } else if (hold !== draws[i]) {
            result.push({ piece: hold, nextHold: draws[i], nextI: i + 1, hold: 'swap' });
        }
    } else if (i + 1 < len && draws[i] !== draws[i + 1]) {
        // Stocking a piece to play the same piece reaches the state placing the current one reaches
        result.push({ piece: draws[i + 1], nextHold: draws[i], nextI: i + 2, hold: 'stock' });
    }
    return result;
};
