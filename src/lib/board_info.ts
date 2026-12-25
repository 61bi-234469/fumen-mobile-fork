import { FieldConstants } from './enums';
import { Page } from './fumen/types';
import { validPcFinderLinesOf } from './pc_finder/plan';
import { PcFinderBoard, resolvePcFinderBoard } from './pc_finder/start';

export interface BoardInfo {
    // Rows up to the highest block; 0 on an empty board
    height: number;
    blocks: number;
    // Empty cells in those rows
    empty: number;
    // Fewest lines whose empty cells are a multiple of 4; null when no line count can be searched
    pcLines: number | null;
}

// Counted on the board SOLVE starts from: a piece not placed yet is left out, a placed one is locked and its lines
// are cleared
export const boardInfoOf = (board: PcFinderBoard): BoardInfo => {
    let height = 0;
    let blocks = 0;
    board.rows.forEach((bits, y) => {
        for (let rest = bits; rest !== 0; rest &= rest - 1) {
            blocks += 1;
            height = y + 1;
        }
    });
    const [pcLines = null] = validPcFinderLinesOf(board) as (number | undefined)[];
    return { height, blocks, pcLines, empty: height * FieldConstants.Width - blocks };
};

export const resolveBoardInfo = (pages: Page[], pageIndex: number): BoardInfo => (
    boardInfoOf(resolvePcFinderBoard(pages, pageIndex))
);
