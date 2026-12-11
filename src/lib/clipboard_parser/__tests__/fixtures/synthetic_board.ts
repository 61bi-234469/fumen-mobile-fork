import { Piece } from '../../../enums';
import { ImageDataLike } from '../../types';
import { RGBColor } from '../../palette';

export interface BoardRenderOptions {
    cellWidth?: number;
    cellHeight?: number;
    bgColor?: RGBColor;
    gridLineColor?: RGBColor | null;
    palette?: Partial<Record<Piece, RGBColor>>;
    marginLeft?: number;
    marginRight?: number;
    marginTop?: number;
    marginBottom?: number;
    marginColor?: RGBColor;
    topCropPx?: number;
    glossHighlight?: boolean;
    noiseAmplitude?: number;
    customCellDrawer?: (
        img: ImageDataLike,
        row: number,
        col: number,
        x0: number,
        y0: number,
        cw: number,
        ch: number,
    ) => boolean;
}

export const DEFAULT_SYNTHETIC_PALETTE: Record<Piece, RGBColor> = {
    [Piece.Empty]: { r: 0, g: 0, b: 0 },
    [Piece.I]: { r: 60, g: 191, b: 143 },
    [Piece.O]: { r: 192, g: 166, b: 60 },
    [Piece.T]: { r: 173, g: 72, b: 163 },
    [Piece.L]: { r: 193, g: 111, b: 61 },
    [Piece.J]: { r: 88, g: 71, b: 173 },
    [Piece.S]: { r: 141, g: 191, b: 60 },
    [Piece.Z]: { r: 195, g: 63, b: 70 },
    [Piece.Gray]: { r: 68, g: 67, b: 68 },
};

const CHAR_TO_PIECE: Record<string, Piece> = {
    '.': Piece.Empty,
    I: Piece.I,
    O: Piece.O,
    T: Piece.T,
    L: Piece.L,
    J: Piece.J,
    S: Piece.S,
    Z: Piece.Z,
    G: Piece.Gray,
};

export const setPixel = (img: ImageDataLike, x: number, y: number, rgb: RGBColor, a: number = 255): void => {
    if (x < 0 || x >= img.width || y < 0 || y >= img.height) return;
    const idx = (y * img.width + x) * 4;
    img.data[idx] = Math.max(0, Math.min(255, Math.round(rgb.r)));
    img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(rgb.g)));
    img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(rgb.b)));
    img.data[idx + 3] = a;
};

export const fillRect = (
    img: ImageDataLike,
    x0: number,
    y0: number,
    w: number,
    h: number,
    rgb: RGBColor,
): void => {
    const startX = Math.max(0, Math.floor(x0));
    const endX = Math.min(img.width, Math.ceil(x0 + w));
    const startY = Math.max(0, Math.floor(y0));
    const endY = Math.min(img.height, Math.ceil(y0 + h));
    for (let y = startY; y < endY; y += 1) {
        for (let x = startX; x < endX; x += 1) {
            setPixel(img, x, y, rgb);
        }
    }
};

export const drawHollowGhostCell = (
    img: ImageDataLike,
    x0: number,
    y0: number,
    cw: number,
    ch: number,
    frameColor: RGBColor,
    bgColor: RGBColor,
): void => {
    fillRect(img, x0, y0, cw, ch, bgColor);
    const border = Math.max(1, Math.round(Math.min(cw, ch) * 0.18));
    fillRect(img, x0 + 1, y0 + 1, cw - 2, border, frameColor);
    fillRect(img, x0 + 1, y0 + ch - 1 - border, cw - 2, border, frameColor);
    fillRect(img, x0 + 1, y0 + 1, border, ch - 2, frameColor);
    fillRect(img, x0 + cw - 1 - border, y0 + 1, border, ch - 2, frameColor);
};

export const drawSmallMarkerCell = (
    img: ImageDataLike,
    x0: number,
    y0: number,
    cw: number,
    ch: number,
    markerColor: RGBColor,
    bgColor: RGBColor,
): void => {
    fillRect(img, x0, y0, cw, ch, bgColor);
    const mx = Math.round(cw * 0.28);
    const my = Math.round(ch * 0.28);
    fillRect(img, x0 + mx, y0 + my, cw - 2 * mx, ch - 2 * my, markerColor);
};

export const drawTextNoiseOverlay = (
    img: ImageDataLike,
    x0: number,
    y0: number,
    cw: number,
    ch: number,
    baseColor: RGBColor,
): void => {
    fillRect(img, x0, y0, cw, ch, baseColor);
    for (let y = Math.floor(y0 + ch * 0.15); y < Math.ceil(y0 + ch * 0.85); y += 1) {
        for (let x = Math.floor(x0 + cw * 0.15); x < Math.ceil(x0 + cw * 0.85); x += 1) {
            const stripe = ((x - Math.floor(x0)) % 3 === 0) !== ((y - Math.floor(y0)) % 4 === 0);
            if (stripe) {
                setPixel(img, x, y, { r: 245, g: 245, b: 245 });
            } else if ((x + y) % 2 === 0) {
                setPixel(img, x, y, { r: 10, g: 10, b: 10 });
            }
        }
    }
};

export const renderSyntheticBoard = (
    rowsText: string[],
    options: BoardRenderOptions = {},
): ImageDataLike => {
    const cw = options.cellWidth ?? 20;
    const ch = options.cellHeight ?? cw;
    const rows = rowsText.length;
    const marginLeft = options.marginLeft ?? 0;
    const marginRight = options.marginRight ?? 0;
    const marginTop = options.marginTop ?? 0;
    const marginBottom = options.marginBottom ?? 0;
    const topCropPx = options.topCropPx ?? 0;

    const fullWidth = marginLeft + 10 * cw + marginRight;
    const fullHeight = marginTop + rows * ch + marginBottom;
    const width = fullWidth;
    const height = Math.max(1, fullHeight - topCropPx);

    const img: ImageDataLike = {
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4),
    };

    const bgColor = options.bgColor ?? { r: 0, g: 0, b: 0 };
    const marginColor = options.marginColor ?? bgColor;
    const palette: Record<Piece, RGBColor> = {
        ...DEFAULT_SYNTHETIC_PALETTE,
        [Piece.Empty]: bgColor,
        ...(options.palette ?? {}),
    };

    fillRect(img, 0, 0, width, height, marginColor);
    fillRect(img, marginLeft, marginTop - topCropPx, 10 * cw, rows * ch, bgColor);

    for (let r = 0; r < rows; r += 1) {
        const rowStr = rowsText[r];
        for (let c = 0; c < 10; c += 1) {
            const x0 = marginLeft + c * cw;
            const y0 = marginTop + r * ch - topCropPx;
            if (options.customCellDrawer && options.customCellDrawer(img, r, c, x0, y0, cw, ch)) {
                continue;
            }
            const piece = CHAR_TO_PIECE[rowStr[c]] ?? Piece.Empty;
            const rgb = palette[piece];
            fillRect(img, x0, y0, cw, ch, rgb);

            if (options.glossHighlight && piece !== Piece.Empty) {
                const glossH = Math.max(1, Math.round(ch * 0.20));
                fillRect(img, x0 + 1, y0 + 1, cw - 2, glossH, {
                    r: Math.min(255, rgb.r + 95),
                    g: Math.min(255, rgb.g + 95),
                    b: Math.min(255, rgb.b + 95),
                });
            }
        }
    }

    if (options.gridLineColor !== null && options.gridLineColor !== undefined) {
        const lineColor = options.gridLineColor;
        for (let c = 0; c <= 10; c += 1) {
            const gx = marginLeft + c * cw;
            const yStart = Math.max(0, marginTop - topCropPx);
            const yEnd = Math.min(height, marginTop + rows * ch - topCropPx);
            for (let y = yStart; y < yEnd; y += 1) {
                setPixel(img, gx, y, lineColor);
            }
        }
        for (let r = 0; r <= rows; r += 1) {
            const gy = marginTop + r * ch - topCropPx;
            if (gy < 0 || gy >= height) continue;
            for (let x = marginLeft; x < marginLeft + 10 * cw; x += 1) {
                setPixel(img, x, gy, lineColor);
            }
        }
    }

    if (options.noiseAmplitude && options.noiseAmplitude > 0) {
        let seed = 1337;
        const amp = options.noiseAmplitude;
        for (let i = 0; i < img.data.length; i += 4) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const delta = Math.round(((seed / 4294967296) * 2 - 1) * amp);
            img.data[i] = Math.max(0, Math.min(255, img.data[i] + delta));
            img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + delta));
            img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + delta));
        }
    }

    return img;
};

export const makeSyntheticNegativeImage = (
    kind: 'solid' | 'gradient' | 'photo' | 'text' | 'ui',
): ImageDataLike => {
    const build = (w: number, h: number, fn: (x: number, y: number) => RGBColor): ImageDataLike => {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let y = 0; y < h; y += 1) {
            for (let x = 0; x < w; x += 1) {
                const rgb = fn(x, y);
                const idx = (y * w + x) * 4;
                data[idx] = rgb.r;
                data[idx + 1] = rgb.g;
                data[idx + 2] = rgb.b;
                data[idx + 3] = 255;
            }
        }
        return { data, width: w, height: h };
    };

    if (kind === 'solid') {
        return build(200, 400, () => ({ r: 30, g: 30, b: 30 }));
    }
    if (kind === 'gradient') {
        return build(200, 400, (x, y) => ({
            r: Math.round((255 * x) / 200),
            g: Math.round((255 * y) / 400),
            b: 128,
        }));
    }
    if (kind === 'photo') {
        let seed = 42;
        const rnd = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        return build(200, 400, (x, y) => {
            const rVal = 128 + 80 * Math.sin(x * 0.13) * Math.cos(y * 0.11) + 40 * (rnd() - 0.5);
            const gVal = 120 + 60 * Math.cos(x * 0.07 + y * 0.09) + 40 * (rnd() - 0.5);
            const bVal = 90 + 70 * Math.sin((x + y) * 0.05) + 40 * (rnd() - 0.5);
            return {
                r: Math.max(0, Math.min(255, Math.round(rVal))),
                g: Math.max(0, Math.min(255, Math.round(gVal))),
                b: Math.max(0, Math.min(255, Math.round(bVal))),
            };
        });
    }
    if (kind === 'text') {
        return build(200, 300, (x, y) => {
            const line = y % 14;
            const inLine = line >= 3 && line <= 10 && x >= 12 && x <= 185;
            const word = (x % 17) < 11 && ((x * 3 + y * 7) % 5 !== 0);
            return inLine && word ? { r: 25, g: 25, b: 25 } : { r: 250, g: 250, b: 250 };
        });
    }
    return build(240, 360, (x, y) => {
        if (y < 42) return { r: 33, g: 150, b: 243 };
        if (y > 310) return { r: 240, g: 240, b: 240 };
        if (x > 16 && x < 224 && y > 60 && y < 115) return { r: 255, g: 255, b: 255 };
        if (x > 24 && x < 110 && y > 140 && y < 175) return { r: 76, g: 175, b: 80 };
        return { r: 245, g: 245, b: 245 };
    });
};
