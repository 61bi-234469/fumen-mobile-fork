import { Coordinate, Size } from './commons';

export const READER_COMMENT_HEIGHT = 35;
export const READER_TOOLS_HEIGHT = 50;
const FIELD_BOTTOM_BORDER = 2.4;

export interface ReaderLayout {
    canvas: {
        topLeft: Coordinate;
        size: Size;
    };
    field: {
        blockSize: number;
        bottomBorderWidth: number;
        topLeft: Coordinate;
        size: Size;
    };
    hold: {
        boxSize: number;
        size: Size;
        topLeft: Coordinate;
    };
    nexts: {
        boxSize: number;
        size: Size;
        topLeft: (index: number) => Coordinate;
    };
    comment: {
        topLeft: Coordinate;
        size: Size;
    };
    tools: {
        topLeft: Coordinate;
        size: Size;
    };
}

interface LayoutInput {
    topLeftY: number;
    width: number;
    height: number;
    // 盤面とコメント帯の間に挟む表示切替タブの高さ
    bandHeight?: number;
    // 左に一覧パネルを並べるときの盤面の幅。省略時は画面の全幅
    canvasWidth?: number;
}

export const getLayout = (
    { topLeftY, width, height, bandHeight = 0, canvasWidth = width }: LayoutInput,
): ReaderLayout => {
    const commentHeight = READER_COMMENT_HEIGHT;
    const toolsHeight = READER_TOOLS_HEIGHT;
    const borderWidthBottomField = FIELD_BOTTOM_BORDER;

    // キャンバスの大きさ
    const canvasSize = {
        width: canvasWidth,
        height: height - (toolsHeight + commentHeight + bandHeight + topLeftY),
    };

    // フィールドのブロックサイズ
    const blockSize = Math.min(
        Math.floor(Math.min(canvasSize.height / 23.5, canvasSize.width / 10)) - 2,
        (canvasSize.width / 16),
    );

    // フィールドの大きさ
    const fieldSize = {
        width: (blockSize + 1) * 10 + 1,
        height: (blockSize + 1) * 23.5 + 1 + borderWidthBottomField + 1,
    };

    // Hold・Nextのボックスサイズ
    const boxSize = Math.max(
        Math.min(fieldSize.width / 5 * 1.15, (canvasSize.width - fieldSize.width) / 2 - 15),
        5,
    );
    const boxMargin = boxSize / 4;

    // フィールドの左上
    const fieldTopLeft = {
        x: (canvasSize.width - fieldSize.width) / 2,
        y: (canvasSize.height - fieldSize.height) / 2,
    };

    return {
        canvas: {
            topLeft: {
                x: 0,
                y: topLeftY,
            },
            size: canvasSize,
        },
        field: {
            blockSize,
            bottomBorderWidth: borderWidthBottomField,
            topLeft: fieldTopLeft,
            size: fieldSize,
        },
        hold: {
            boxSize,
            size: {
                width: boxSize,
                height: boxSize,
            },
            topLeft: {
                x: fieldTopLeft.x - (boxSize + boxMargin / 2),
                y: fieldTopLeft.y,
            },
        },
        nexts: {
            boxSize,
            size: {
                width: boxSize,
                height: boxSize,
            },
            topLeft: (index: number) => ({
                x: fieldTopLeft.x + fieldSize.width + boxMargin / 2,
                y: fieldTopLeft.y + index * (boxSize + boxMargin),
            }),
        },
        comment: {
            topLeft: {
                x: 0,
                y: height - (toolsHeight + commentHeight),
            },
            size: {
                width,
                height: commentHeight,
            },
        },
        tools: {
            topLeft: {
                x: 0,
                y: height - toolsHeight,
            },
            size: {
                width,
                height: toolsHeight,
            },
        },
    };
};

// HOLD の左端から NEXT の右端までの幅
export const getBoardSpan = (layout: ReaderLayout): number => (
    layout.nexts.topLeft(0).x + layout.nexts.boxSize - layout.hold.topLeft.x
);
