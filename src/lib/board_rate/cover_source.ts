// What the COVER rates on the board are for: the sources of SOLVE that read nothing but the current page
import type { CoverSource } from '../cover_finder/targets';

// 'cover' takes the coloured minos as they are drawn, 'congruent' every way to build their shape
export type BoardCoverRateKind = 'cover' | 'congruent';
export const boardCoverRateSources: { [kind in BoardCoverRateKind]: CoverSource } = {
    cover: 'colored', congruent: 'congruent',
};

export interface BoardCoverRateVisibility {
    boardCoverRateVisible: boolean | undefined;
    boardCongruentRateVisible: boolean | undefined;
}

// Reads the stored settings. They used to have one line with a source to pick, which is now the line of that source
export const boardCoverRateVisibilityFrom = (obj: any): BoardCoverRateVisibility => {
    const booleanOf = (value: any): boolean | undefined => (typeof value === 'boolean' ? value : undefined);
    const cover = booleanOf(obj.boardCoverRateVisible);
    const congruent = booleanOf(obj.boardCongruentRateVisible);
    return congruent === undefined && obj.boardCoverRateSource === 'congruent'
        ? { boardCoverRateVisible: false, boardCongruentRateVisible: cover }
        : { boardCoverRateVisible: cover, boardCongruentRateVisible: congruent };
};
