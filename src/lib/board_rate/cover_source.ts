// What the COVER rate on the board is for: the sources of SOLVE that read nothing but the current page
import type { CoverSource } from '../cover_finder/targets';

// 'colored' takes the coloured minos as they are drawn, 'congruent' every way to build their shape
export type BoardCoverRateSource = Extract<CoverSource, 'colored' | 'congruent'>;
export const BOARD_COVER_RATE_SOURCES: BoardCoverRateSource[] = ['colored', 'congruent'];
export const defaultBoardCoverRateSource: BoardCoverRateSource = 'colored';

// Reads the stored setting; undefined when there is none
export const boardCoverRateSourceFrom = (value: any): BoardCoverRateSource | undefined => (
    BOARD_COVER_RATE_SOURCES.find(source => source === value)
);
