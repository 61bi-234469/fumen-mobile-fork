export const EDITOR_COMPACT_HEIGHT = 520;
export const EDITOR_TWO_COLUMN_RAIL_HEIGHT = 420;
const MIN_RAIL_CELL_HEIGHT = 18;
const MAX_RAIL_CELL_HEIGHT = 32;
export const PALETTE_HEADING_HEIGHT = 16;

export const PIECE_RIGHT_COLUMN_GAP = 10;
export const MIN_PIECE_RAIL_CELL_HEIGHT = 22;
export const PIECE_RAIL_GROUP_GAP_DUAL = 4;
// NEXT見出し・枠線・行区切り。∞7bagトグルは別枠で確保する
export const NEXT_PANEL_CHROME_HEIGHT = 26;
export const INFINITE_TOGGLE_HEIGHT = 32;
export const INPUT_STATS_GAP = 6;
export type InputStatsPanelTier = 'hidden' | 'compact' | 'summary';

export const getInputStatsPanelTier = (availableHeight: number): InputStatsPanelTier => {
    if (availableHeight < 90) return 'hidden';
    if (availableHeight < 140) return 'compact';
    return 'summary';
};

// 操作重視レイアウト。AI、[保存|RESET]、EDITへ戻るの3行を載せる。
export const PLAY_RAIL_ROWS = 3;
export const PLAY_RAIL_GROUP_GAP = 6;
// 画面移動のEDITへ戻るは盤面操作のRESETと押し間違えないよう、広く離す
export const PLAY_RAIL_BACK_GAP = 12;
// 3グループの上下枠線、グループ間gap、2pxの余裕
export const PLAY_RAIL_CHROME_HEIGHT = 3 * 2 + PLAY_RAIL_GROUP_GAP + PLAY_RAIL_BACK_GAP + 2;
export const MAX_PLAY_NEXT_MINO_HEIGHT = 96;
export const MIN_PLAY_NEXT_MINO_HEIGHT = 20;
// HOLD／NEXT列は他クライアントと同じく盤面3.4マス幅を基準にする
export const PIECE_QUEUE_COLUMN_UNITS = 3.4;
export const MIN_PIECE_QUEUE_WIDTH = 66;
export const MAX_PIECE_QUEUE_WIDTH = 132;

// PAINT/SELECTの共通レール行数
const RAIL_ROWS_SINGLE = 20;
const RAIL_ROWS_DUAL = 13;
export const getEditorBottomMetrics = (displayHeight: number) => {
    const compact = displayHeight < EDITOR_COMPACT_HEIGHT;
    return {
        commentHeight: compact ? 30 : 35,
        toolsHeight: compact ? 42 : 50,
    };
};

export const getEditorRailConfig = (canvasHeight: number) => {
    const columns: 1 | 2 = canvasHeight < EDITOR_TWO_COLUMN_RAIL_HEIGHT ? 2 : 1;
    return columns === 2 ? {
        columns,
        reserve: 120,
        minWidth: 88,
        maxWidth: 104,
        widthRatio: 0.72,
    } : {
        columns,
        reserve: 90,
        minWidth: 56,
        maxWidth: 80,
        widthRatio: 0.6,
    };
};

// 幅律速時の1マス寸法。canvasWidth = 盤面10.5マス + キュー2列(各3.4マス) + 列間gap を解いたもの。
// 列が上限幅で止まる大きさでは、止まった列幅を引いた残りを盤面に回す
export const getPlayPieceUnitBound = (canvasWidth: number, gap: number): number => {
    const free = canvasWidth - gap - PIECE_RIGHT_COLUMN_GAP;
    const unit = free / (10.5 + 2 * PIECE_QUEUE_COLUMN_UNITS);
    return unit * PIECE_QUEUE_COLUMN_UNITS <= MAX_PIECE_QUEUE_WIDTH
        ? unit
        : (free - 2 * MAX_PIECE_QUEUE_WIDTH) / 10.5;
};

export const getPlayPieceQueueWidth = (unit: number): number => Math.min(
    MAX_PIECE_QUEUE_WIDTH,
    Math.max(MIN_PIECE_QUEUE_WIDTH, Math.round(unit * PIECE_QUEUE_COLUMN_UNITS)),
);

export const shouldUseCompactEditorRail = (canvasHeight: number, columns: 1 | 2): boolean => (
    columns === 2 || canvasHeight < 560
);

export const getPlayfieldCeilingOffset = (blockSize: number): number => (
    (blockSize + 1) * 2.5 + 1
);

export const getPlayPieceRailMetrics = (
    availableHeight: number,
    queueWidth: number,
    targetCellHeight: number,
    maxExtensionHeight = 0,
) => {
    const fixedHeight = PLAY_RAIL_CHROME_HEIGHT + INFINITE_TOGGLE_HEIGHT + NEXT_PANEL_CHROME_HEIGHT;
    const minimumLayoutHeight = fixedHeight + PLAY_RAIL_ROWS * MIN_PIECE_RAIL_CELL_HEIGHT
        + 5 * MIN_PLAY_NEXT_MINO_HEIGHT;
    const railExtensionHeight = Math.min(Math.max(0, maxExtensionHeight),
        Math.max(0, minimumLayoutHeight - availableHeight));
    const effectiveAvailableHeight = availableHeight + railExtensionHeight;
    const fittingCellHeight = Math.floor((effectiveAvailableHeight - fixedHeight
        - 5 * MIN_PLAY_NEXT_MINO_HEIGHT) / PLAY_RAIL_ROWS);
    const railCellHeight = Math.min(MAX_RAIL_CELL_HEIGHT,
        Math.max(MIN_PIECE_RAIL_CELL_HEIGHT, targetCellHeight),
        Math.max(MIN_PIECE_RAIL_CELL_HEIGHT, fittingCellHeight));
    // ミノ描画は最大4マス幅なので、枠幅の9割までを1個分の高さの上限にする
    const maxMinoHeight = Math.min(MAX_PLAY_NEXT_MINO_HEIGHT, Math.floor(queueWidth * .9));
    const nextMinoHeight = Math.min(maxMinoHeight, Math.max(MIN_PLAY_NEXT_MINO_HEIGHT,
        Math.floor((effectiveAvailableHeight - fixedHeight
            - PLAY_RAIL_ROWS * railCellHeight) / 5)));
    const nextPanelHeight = NEXT_PANEL_CHROME_HEIGHT + nextMinoHeight * 5;
    return { nextMinoHeight, nextPanelHeight, railCellHeight, railExtensionHeight };
};

// 右レールの全幅セル。グループの左右の外枠1pxずつ、セル内の左右余白2pxずつ。
export const RAIL_GROUP_BORDER_WIDTH = 2;
export const RAIL_CELL_PADDING_WIDTH = 4;
export const RAIL_LABEL_ICON_MAX_SIZE = 18;
export const RAIL_LABEL_GAP = 2;
export const RAIL_LABEL_MIN_FONT_SIZE = 9;
// 選択中のセルは太字になるため、太い方で測って選択時の文字切れを防ぐ
export const RAIL_LABEL_MEASURE_WEIGHT = 600;
export const RAIL_PAIRED_LABEL_FONT_SIZE = 9;
const RAIL_LABEL_FONT_STEP = .5;

type MeasureLabel = (text: string, fontSizePx: number, fontWeight: number) => number;

export const getRailLabelAvailableWidth = (railWidth: number, iconSize: number): number => (
    railWidth - RAIL_GROUP_BORDER_WIDTH - RAIL_CELL_PADDING_WIDTH - iconSize - RAIL_LABEL_GAP
);

// 全幅セルのラベルに共通の文字サイズを返す。9pxでも入らなければ undefined（アイコンだけにする）。
export const getRailLabelFontSize = ({ railWidth, iconSize, baseFontSize, labels, measure }: {
    railWidth: number;
    iconSize: number;
    baseFontSize: number;
    labels: string[];
    measure: MeasureLabel;
}): number | undefined => {
    const available = getRailLabelAvailableWidth(railWidth, iconSize);
    const widestAt = (fontSize: number) => labels.reduce(
        (widest, label) => Math.max(widest, measure(label, fontSize, RAIL_LABEL_MEASURE_WEIGHT)), 0);
    const baseWidth = widestAt(baseFontSize);
    if (baseWidth <= available) {
        return baseFontSize;
    }
    // 文字幅は文字サイズにほぼ比例するので、比率から当たりを付けてから実測で確かめる。
    // 候補は0.5px刻みに揃え（下限の9pxも必ず試す）、丸め誤差に備えて1段大きいところから試す
    const toStep = (size: number) => Math.floor(size / RAIL_LABEL_FONT_STEP + 1e-9) * RAIL_LABEL_FONT_STEP;
    const largestBelowBase = Math.ceil(baseFontSize / RAIL_LABEL_FONT_STEP - 1e-9) * RAIL_LABEL_FONT_STEP
        - RAIL_LABEL_FONT_STEP;
    const estimated = toStep(baseFontSize * available / baseWidth);
    let fontSize = Math.min(estimated + RAIL_LABEL_FONT_STEP, largestBelowBase);
    while (fontSize >= RAIL_LABEL_MIN_FONT_SIZE) {
        if (widestAt(fontSize) <= available) {
            return fontSize;
        }
        fontSize -= RAIL_LABEL_FONT_STEP;
    }
    return undefined;
};

// 2分割セル（UTILS｜FLAGS）で、上下に積んだ9pxのラベルがすべて収まるか。
export const fitsRailPairedLabels = (innerWidth: number, labels: string[], measure: MeasureLabel): boolean => (
    labels.every(label => measure(label, RAIL_PAIRED_LABEL_FONT_SIZE, RAIL_LABEL_MEASURE_WEIGHT) <= innerWidth)
);

export const getResponsiveRailCellHeight = (fieldHeight: number, columns: 1 | 2): number => {
    const railRows = columns === 2 ? RAIL_ROWS_DUAL : RAIL_ROWS_SINGLE;
    // 5 frames, a divider per row after the first in each frame, and the palette heading.
    const chromeHeight = railRows + 5 + PALETTE_HEADING_HEIGHT + 1;
    const gaps = 4 + 3 * 2; // UTILS to INPUT, then three spaces between groups
    return Math.min(MAX_RAIL_CELL_HEIGHT, Math.max(MIN_RAIL_CELL_HEIGHT,
        Math.floor((fieldHeight - chromeHeight - gaps) / railRows)));
};

// INPUT keeps its original target size independently of the palette heading.
export const getPlayRailTargetHeight = (fieldHeight: number) => Math.min(MAX_RAIL_CELL_HEIGHT,
    Math.max(MIN_RAIL_CELL_HEIGHT, Math.floor((fieldHeight - 40) / RAIL_ROWS_SINGLE)));
