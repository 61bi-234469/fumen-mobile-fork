// The rows a piece can take on the diagram. A row that fills up is cleared on the way, and a piece placed after
// that lies over it: on the diagram such a piece is split, with the cleared row between its parts.
import { COVER_FULL_ROW, COVER_HEIGHT, COVER_WIDTH } from './types';

// Rows of the finished diagram that are full, the only ones a piece can be split by.
// `cells`: tracked ids in rows 0-22
export const coverFullRows = (baseRows: number[], cells: number[]): boolean[] => {
    const rows = Array.from({ length: COVER_HEIGHT }, (_, r) => baseRows[r] || 0);
    for (const cell of cells) rows[Math.floor(cell / COVER_WIDTH)] |= 1 << (cell % COVER_WIDTH);
    return rows.map(row => row === COVER_FULL_ROW);
};

// Every way to lay `height` rows of a piece from row `bottom` up, each as the diagram row of each piece row: the
// next row is the one above, or one further up when every row skipped is full. The way without a split is first.
// Necessary only: whether the skipped rows are cleared in time depends on the order, which the engine judges
export const coverPieceRows = (bottom: number, height: number, fullRows: boolean[]): number[][] => {
    let ways: number[][] = [[bottom]];
    for (let k = 1; k < height; k += 1) {
        const longer: number[][] = [];
        for (const way of ways) {
            for (let r = way[k - 1] + 1; r < COVER_HEIGHT; r += 1) {
                longer.push(way.concat([r]));
                if (!fullRows[r]) break;
            }
        }
        ways = longer;
    }
    return ways;
};
