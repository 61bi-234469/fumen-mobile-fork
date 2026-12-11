import { FieldConstants, Piece } from '../enums';
import { DetectedGrid, ImageDataLike } from './types';
import { RGBColor } from './palette';

const COLS = FieldConstants.Width;

export interface HSVColor {
    h: number; // 0..360
    s: number; // 0..1
    v: number; // 0..1
}

export interface OklabColor {
    L: number;
    a: number;
    b: number;
    C: number;
}

export interface BackgroundProfile {
    kind: 'dark' | 'darkTranslucent' | 'light';
    lab: OklabColor;
    hsv: HSVColor;
    maxV: number;
    minV: number;
    secondaryMask: Uint8Array;
}

export interface CellSample {
    row: number;
    col: number;
    validPixels: number;
    bodyRgb: RGBColor;
    bodyHsv: HSVColor;
    bodyLab: OklabColor;
    coreRgb: RGBColor;
    coreHsv: HSVColor;
    coreLab: OklabColor;
    ringLabSamples: OklabColor[];
    interiorStdDev: number;
    highFreqRatio: number;
    edgeMaxV: number;
    edgeMaxS: number;
    edgeBrightRatio: number;
}

export interface ClassificationResult {
    pieces: Piece[];
    unknownCount: number;
    nonEmptyCount: number;
    background: BackgroundProfile | null;
}

export interface ClassifyOptions {
    alphaThreshold?: number;
    includeSmallMarkers?: boolean;
}

const srgbToLinear = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

export const rgbToHsv = (rgb: RGBColor): HSVColor => {
    const r = rgb.r / 255;
    const g = rgb.g / 255;
    const b = rgb.b / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;

    let h = 0;
    if (d > 1e-6) {
        if (max === r) {
            h = ((g - b) / d) % 6;
        } else if (max === g) {
            h = (b - r) / d + 2;
        } else {
            h = (r - g) / d + 4;
        }
        h *= 60;
        if (h < 0) h += 360;
    }

    const s = max <= 1e-6 ? 0 : d / max;
    return { h, s, v: max };
};

export const rgbToOklab = (rgb: RGBColor): OklabColor => {
    const r = srgbToLinear(rgb.r);
    const g = srgbToLinear(rgb.g);
    const b = srgbToLinear(rgb.b);

    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

    const l3 = Math.cbrt(l);
    const m3 = Math.cbrt(m);
    const s3 = Math.cbrt(s);

    const L = 0.2104542553 * l3 + 0.7936177850 * m3 - 0.0040720468 * s3;
    const a = 1.9779984951 * l3 - 2.4285922050 * m3 + 0.4505937099 * s3;
    const bVal = 0.0259040371 * l3 + 0.7827717662 * m3 - 0.8086757660 * s3;

    return { L, a, b: bVal, C: Math.hypot(a, bVal) };
};

export const oklabDistance = (c1: OklabColor, c2: OklabColor): number => {
    const dL = c1.L - c2.L;
    const da = c1.a - c2.a;
    const db = c1.b - c2.b;
    return Math.sqrt(dL * dL + da * da + db * db);
};

const hueDistance = (h1: number, h2: number): number => {
    const diff = Math.abs(h1 - h2) % 360;
    return diff > 180 ? 360 - diff : diff;
};

interface PixelEntry {
    r: number;
    g: number;
    b: number;
    lum: number;
}

const trimmedMeanRgb = (pixels: PixelEntry[]): RGBColor => {
    const n = pixels.length;
    if (n === 0) {
        return { r: 0, g: 0, b: 0 };
    }
    if (n === 1) {
        return { r: pixels[0].r, g: pixels[0].g, b: pixels[0].b };
    }

    const sorted = [...pixels].sort((a, b) => a.lum - b.lum);
    if (n < 9) {
        const mid = Math.floor(n / 2);
        return { r: sorted[mid].r, g: sorted[mid].g, b: sorted[mid].b };
    }

    const trim = Math.floor(n * 0.15);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    const start = trim;
    const end = n - trim;
    const count = Math.max(1, end - start);
    for (let i = start; i < end; i += 1) {
        rSum += sorted[i].r;
        gSum += sorted[i].g;
        bSum += sorted[i].b;
    }
    return {
        r: Math.round(rSum / count),
        g: Math.round(gSum / count),
        b: Math.round(bSum / count),
    };
};

const clampInt = (v: number, min: number, max: number): number => {
    if (v < min) return min;
    if (v > max) return max;
    return v;
};

const ZERO_RGB: RGBColor = { r: 0, g: 0, b: 0 };
const ZERO_HSV: HSVColor = { h: 0, s: 0, v: 0 };
const ZERO_LAB: OklabColor = { L: 0, a: 0, b: 0, C: 0 };

/**
 * Extracts robust 2-layer color and texture features for every cell in the detected grid.
 */
export const sampleGridCells = (
    imageData: ImageDataLike,
    grid: DetectedGrid,
    alphaThreshold: number = 128,
): CellSample[] => {
    const { width, height, data } = imageData;
    const { x0, y0, cellWidth, cellHeight, rows } = grid;
    const marginX = cellWidth < 12 ? 0.22 : 0.20;
    const marginY = cellHeight < 12 ? 0.22 : 0.20;

    const samples: CellSample[] = [];

    for (let row = 0; row < rows; row += 1) {
        const rawCy0 = y0 + row * cellHeight;
        const rawCy1 = rawCy0 + cellHeight;
        const cy0 = Math.max(0, rawCy0);
        const cy1 = Math.min(height, rawCy1);
        const visH = Math.max(1, cy1 - cy0);

        const iy0 = clampInt(Math.floor(cy0 + visH * marginY), 0, height - 1);
        const iy1 = clampInt(Math.ceil(cy1 - visH * marginY), iy0 + 1, height);

        const coreY0 = clampInt(Math.floor(cy0 + visH * 0.325), iy0, iy1 - 1);
        const coreY1 = clampInt(Math.ceil(cy0 + visH * 0.675), coreY0 + 1, iy1);

        const edgeY0 = clampInt(Math.floor(cy0 + visH * 0.06), 0, height - 1);
        const edgeY1 = clampInt(Math.ceil(cy1 - visH * 0.06), edgeY0 + 1, height);

        const hfY0 = clampInt(Math.floor(cy0 + visH * 0.12), 0, height - 1);
        const hfY1 = clampInt(Math.ceil(cy1 - visH * 0.12), hfY0 + 1, height);

        for (let col = 0; col < COLS; col += 1) {
            const cx0 = x0 + col * cellWidth;
            const cx1 = cx0 + cellWidth;

            const ix0 = clampInt(Math.floor(cx0 + cellWidth * marginX), 0, width - 1);
            const ix1 = clampInt(Math.ceil(cx1 - cellWidth * marginX), ix0 + 1, width);

            const coreX0 = clampInt(Math.floor(cx0 + cellWidth * 0.325), ix0, ix1 - 1);
            const coreX1 = clampInt(Math.ceil(cx0 + cellWidth * 0.675), coreX0 + 1, ix1);

            const edgeX0 = clampInt(Math.floor(cx0 + cellWidth * 0.06), 0, width - 1);
            const edgeX1 = clampInt(Math.ceil(cx1 - cellWidth * 0.06), edgeX0 + 1, width);

            const hfX0 = clampInt(Math.floor(cx0 + cellWidth * 0.12), 0, width - 1);
            const hfX1 = clampInt(Math.ceil(cx1 - cellWidth * 0.12), hfX0 + 1, width);

            const bodyPixels: PixelEntry[] = [];
            const corePixels: PixelEntry[] = [];
            const ringLabSamples: OklabColor[] = [];
            let sumLum = 0;
            let sumLum2 = 0;

            for (let py = iy0; py < iy1; py += 1) {
                const rowOff = py * width;
                const inCoreY = py >= coreY0 && py < coreY1;
                for (let px = ix0; px < ix1; px += 1) {
                    const idx = (rowOff + px) * 4;
                    if (data[idx + 3] < alphaThreshold) continue;
                    const r = data[idx];
                    const g = data[idx + 1];
                    const b = data[idx + 2];
                    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                    const entry: PixelEntry = { r, g, b, lum };
                    bodyPixels.push(entry);
                    sumLum += lum;
                    sumLum2 += lum * lum;
                    if (inCoreY && px >= coreX0 && px < coreX1) {
                        corePixels.push(entry);
                    } else {
                        // Subsample ring pixels slightly on large cells to keep Oklab conversion fast
                        if (bodyPixels.length <= 64 || ((px + py) & 1) === 0) {
                            ringLabSamples.push(rgbToOklab({ r, g, b }));
                        }
                    }
                }
            }

            // High-frequency adjacent luminance transitions for text overlay detection
            let hfPairs = 0;
            let hfSteep = 0;
            for (let py = hfY0; py < hfY1; py += 1) {
                const rowOff = py * width;
                for (let px = hfX0; px < hfX1; px += 1) {
                    const idx = (rowOff + px) * 4;
                    if (data[idx + 3] < alphaThreshold) continue;
                    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
                    if (px + 1 < hfX1 && data[idx + 4 + 3] >= alphaThreshold) {
                        const rLum = 0.299 * data[idx + 4] + 0.587 * data[idx + 5] + 0.114 * data[idx + 6];
                        hfPairs += 1;
                        if (Math.abs(lum - rLum) > 60) hfSteep += 1;
                    }
                    if (py + 1 < hfY1) {
                        const dnIdx = idx + width * 4;
                        if (data[dnIdx + 3] >= alphaThreshold) {
                            const dLum = 0.299 * data[dnIdx] + 0.587 * data[dnIdx + 1] + 0.114 * data[dnIdx + 2];
                            hfPairs += 1;
                            if (Math.abs(lum - dLum) > 60) hfSteep += 1;
                        }
                    }
                }
            }

            // Outer frame band (6%..20%) metrics for hollow ghost detection
            let edgeMaxV = 0;
            let edgeMaxS = 0;
            let edgeValid = 0;
            let edgeBright = 0;
            for (let py = edgeY0; py < edgeY1; py += 1) {
                const rowOff = py * width;
                const insideY = py >= iy0 && py < iy1;
                for (let px = edgeX0; px < edgeX1; px += 1) {
                    if (insideY && px >= ix0 && px < ix1) continue;
                    const idx = (rowOff + px) * 4;
                    if (data[idx + 3] < alphaThreshold) continue;
                    const r = data[idx];
                    const g = data[idx + 1];
                    const b = data[idx + 2];
                    const mx = Math.max(r, g, b);
                    const mn = Math.min(r, g, b);
                    const v = mx / 255;
                    const s = mx === 0 ? 0 : (mx - mn) / mx;
                    edgeValid += 1;
                    if (v > edgeMaxV) edgeMaxV = v;
                    if (s > edgeMaxS) edgeMaxS = s;
                    if (v > 0.35) edgeBright += 1;
                }
            }

            const validPixels = bodyPixels.length;
            if (validPixels === 0) {
                samples.push({
                    row,
                    col,
                    edgeMaxV,
                    edgeMaxS,
                    validPixels: 0,
                    bodyRgb: ZERO_RGB,
                    bodyHsv: ZERO_HSV,
                    bodyLab: ZERO_LAB,
                    coreRgb: ZERO_RGB,
                    coreHsv: ZERO_HSV,
                    coreLab: ZERO_LAB,
                    ringLabSamples: [],
                    interiorStdDev: 0,
                    highFreqRatio: 0,
                    edgeBrightRatio: edgeValid > 0 ? edgeBright / edgeValid : 0,
                });
                continue;
            }

            const bodyRgb = trimmedMeanRgb(bodyPixels);
            const coreRgb = corePixels.length > 0 ? trimmedMeanRgb(corePixels) : bodyRgb;

            // Compute interior luminance stdDev on 10%-90% trimmed inner pixels to resist 1-2px border bleed
            // while keeping busy photos/text high.
            let interiorStdDev = 0;
            if (validPixels >= 5) {
                const sortedLums = bodyPixels.map(p => p.lum).sort((a, b) => a - b);
                const trim = Math.floor(validPixels * 0.10);
                const start = trim;
                const end = Math.max(start + 1, validPixels - trim);
                const count = end - start;
                let tSum = 0;
                let tSum2 = 0;
                for (let i = start; i < end; i += 1) {
                    const lum = sortedLums[i];
                    tSum += lum;
                    tSum2 += lum * lum;
                }
                const meanLum = tSum / count;
                interiorStdDev = Math.sqrt(Math.max(0, tSum2 / count - meanLum * meanLum));
            } else {
                const meanLum = sumLum / validPixels;
                interiorStdDev = Math.sqrt(Math.max(0, sumLum2 / validPixels - meanLum * meanLum));
            }

            samples.push({
                row,
                col,
                validPixels,
                bodyRgb,
                coreRgb,
                ringLabSamples,
                interiorStdDev,
                edgeMaxV,
                edgeMaxS,
                bodyHsv: rgbToHsv(bodyRgb),
                bodyLab: rgbToOklab(bodyRgb),
                coreHsv: rgbToHsv(coreRgb),
                coreLab: rgbToOklab(coreRgb),
                highFreqRatio: hfPairs > 0 ? hfSteep / hfPairs : 0,
                edgeBrightRatio: edgeValid > 0 ? edgeBright / edgeValid : 0,
            });
        }
    }

    return samples;
};

const averageOklab = (labs: OklabColor[]): OklabColor => {
    if (labs.length === 0) return ZERO_LAB;
    let L = 0;
    let a = 0;
    let b = 0;
    for (const c of labs) {
        L += c.L;
        a += c.a;
        b += c.b;
    }
    L /= labs.length;
    a /= labs.length;
    b /= labs.length;
    return { L, a, b, C: Math.hypot(a, b) };
};

const averageRgb = (rgbs: RGBColor[]): RGBColor => {
    if (rgbs.length === 0) return ZERO_RGB;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const c of rgbs) {
        r += c.r;
        g += c.g;
        b += c.b;
    }
    return {
        r: Math.round(r / rgbs.length),
        g: Math.round(g / rgbs.length),
        b: Math.round(b / rgbs.length),
    };
};

const findDominantCluster = (
    cells: CellSample[],
    radius: number,
): CellSample[] => {
    if (cells.length === 0) return [];
    let bestCluster: CellSample[] = [];
    for (const seed of cells) {
        const cluster = cells.filter(c => oklabDistance(c.bodyLab, seed.bodyLab) <= radius);
        if (cluster.length > bestCluster.length) {
            bestCluster = cluster;
        }
    }
    return bestCluster;
};

/**
 * Estimates image-adaptive background profile with spatial constraints for 2nd-layer dark background
 * so bottom-stacked dark gray garbage can never be absorbed into background.
 */
export const estimateBackground = (
    samples: CellSample[],
    rows: number,
): BackgroundProfile | null => {
    const valid = samples.filter(s => s.validPixels > 0);
    if (valid.length === 0) {
        return null;
    }

    const upperRowLimit = Math.max(1, Math.ceil(rows / 2));
    const secondaryMask = new Uint8Array(samples.length);

    // 1a. Primary very-dark background (black / near-black)
    const veryDark = valid.filter(s => s.bodyHsv.v <= 0.14);
    if (veryDark.length > 0) {
        const cluster = findDominantCluster(veryDark, 0.10);
        const avgRgb = averageRgb(cluster.map(c => c.bodyRgb));
        const primaryLab = averageOklab(cluster.map(c => c.bodyLab));
        const primaryHsv = rgbToHsv(avgRgb);

        // 2nd-layer dark background (e.g. fumen top rows #333333) with spatial condition:
        // must be low-saturation dark, connected to row 0, and NOT connected to the bottom row.
        const isLayer2Cand = (s: CellSample): boolean => {
            if (s.validPixels === 0) return false;
            if (s.bodyHsv.v > 0.25 || s.bodyHsv.s > 0.12) return false;
            return oklabDistance(s.bodyLab, primaryLab) > 0.12;
        };

        const visited = new Uint8Array(samples.length);
        for (let col = 0; col < COLS; col += 1) {
            const startIdx = col;
            if (visited[startIdx] || !isLayer2Cand(samples[startIdx])) continue;

            const queue: number[] = [startIdx];
            const component: number[] = [];
            visited[startIdx] = 1;
            let touchesBottom = false;

            while (queue.length > 0) {
                const cur = queue.shift()!;
                component.push(cur);
                const r = Math.floor(cur / COLS);
                const c = cur % COLS;
                if (r === rows - 1) {
                    touchesBottom = true;
                }
                const neighbors = [
                    r > 0 ? (r - 1) * COLS + c : -1,
                    r + 1 < rows ? (r + 1) * COLS + c : -1,
                    c > 0 ? r * COLS + (c - 1) : -1,
                    c + 1 < COLS ? r * COLS + (c + 1) : -1,
                ];
                for (const nb of neighbors) {
                    if (nb >= 0 && !visited[nb] && isLayer2Cand(samples[nb])) {
                        visited[nb] = 1;
                        queue.push(nb);
                    }
                }
            }

            if (!touchesBottom && component.length > 0) {
                for (const idx of component) {
                    secondaryMask[idx] = 1;
                }
            }
        }

        return {
            secondaryMask,
            kind: 'dark',
            lab: primaryLab,
            hsv: primaryHsv,
            maxV: 0.18,
            minV: 0,
        };
    }

    // 1b. Dark translucent background (e.g. Puyo Puyo Tetris navy/brown)
    const upperCells = valid.filter(s => s.row < upperRowLimit);
    const upperDark = upperCells.filter(s => s.bodyHsv.v <= 0.36);
    const brightCells = valid.filter(s => s.bodyHsv.v >= 0.55);
    if (upperDark.length >= 2 && upperDark.length / Math.max(1, upperCells.length) >= 0.12 && brightCells.length >= 2) {
        const cluster = findDominantCluster(upperDark, 0.10);
        if (cluster.length >= 2) {
            const avgRgb = averageRgb(cluster.map(c => c.bodyRgb));
            const primaryLab = averageOklab(cluster.map(c => c.bodyLab));
            const primaryHsv = rgbToHsv(avgRgb);
            return {
                secondaryMask,
                kind: 'darkTranslucent',
                lab: primaryLab,
                hsv: primaryHsv,
                maxV: Math.min(0.42, primaryHsv.v + 0.15),
                minV: 0,
            };
        }
    }

    // 1c. Light (white) background
    const whiteCells = valid.filter(
        s => s.bodyHsv.v >= 0.93 && s.bodyHsv.s <= 0.08 && s.highFreqRatio < 0.15,
    );
    const upperWhite = whiteCells.filter(s => s.row < upperRowLimit);
    if (whiteCells.length >= 2 && (upperWhite.length >= 1 || whiteCells.length / valid.length >= 0.10)) {
        const avgRgb = averageRgb(whiteCells.map(c => c.bodyRgb));
        const primaryLab = averageOklab(whiteCells.map(c => c.bodyLab));
        const primaryHsv = rgbToHsv(avgRgb);
        return {
            secondaryMask,
            kind: 'light',
            lab: primaryLab,
            hsv: primaryHsv,
            maxV: 1.0,
            minV: 0.90,
        };
    }

    // 1d. Full-filled board (no empty background cells)
    return null;
};

type HueBandResult =
    | { kind: 'sure'; piece: Piece }
    | { kind: 'ambiguousIJ' }
    | { kind: 'ambiguousLO' };

const classifyHueBand = (h: number): HueBandResult => {
    if (h >= 338 || h < 17) return { kind: 'sure', piece: Piece.Z };
    if (h < 40) return { kind: 'sure', piece: Piece.L };
    if (h < 48) return { kind: 'ambiguousLO' };
    if (h < 72) return { kind: 'sure', piece: Piece.O };
    if (h < 150) return { kind: 'sure', piece: Piece.S };
    if (h < 194) return { kind: 'sure', piece: Piece.I };
    if (h < 222) return { kind: 'ambiguousIJ' };
    if (h < 268) return { kind: 'sure', piece: Piece.J };
    return { kind: 'sure', piece: Piece.T };
};

interface ChromaticCandidate {
    index: number;
    rgb: RGBColor;
    hsv: HSVColor;
    lab: OklabColor;
}

const runTwoMeansOklab = (
    items: ChromaticCandidate[],
): [ChromaticCandidate[], ChromaticCandidate[]] | null => {
    if (items.length < 2) return null;

    // Seed with lowest-hue and highest-hue items (ties broken by highest vs lowest L)
    const sorted = [...items].sort((a, b) => (a.hsv.h - b.hsv.h) || (b.lab.L - a.lab.L));
    let c0 = sorted[0].lab;
    let c1 = sorted[sorted.length - 1].lab;

    let g0: ChromaticCandidate[] = [];
    let g1: ChromaticCandidate[] = [];

    for (let iter = 0; iter < 8; iter += 1) {
        g0 = [];
        g1 = [];
        for (const item of items) {
            const d0 = oklabDistance(item.lab, c0);
            const d1 = oklabDistance(item.lab, c1);
            if (d0 <= d1) {
                g0.push(item);
            } else {
                g1.push(item);
            }
        }
        if (g0.length === 0 || g1.length === 0) {
            return null;
        }
        c0 = averageOklab(g0.map(x => x.lab));
        c1 = averageOklab(g1.map(x => x.lab));
    }

    return [g0, g1];
};

const meanHue = (items: ChromaticCandidate[]): number => {
    let sinSum = 0;
    let cosSum = 0;
    for (const item of items) {
        const rad = (item.hsv.h * Math.PI) / 180;
        sinSum += Math.sin(rad);
        cosSum += Math.cos(rad);
    }
    let deg = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
};

const resolveAmbiguousIJ = (
    ambiguous: ChromaticCandidate[],
    sureI: ChromaticCandidate[],
    sureJ: ChromaticCandidate[],
    pieces: Piece[],
): void => {
    if (ambiguous.length === 0) return;

    const anchorI = sureI.length > 0 ? { lab: averageOklab(sureI.map(x => x.lab)), h: meanHue(sureI) } : null;
    const anchorJ = sureJ.length > 0 ? { lab: averageOklab(sureJ.map(x => x.lab)), h: meanHue(sureJ) } : null;

    if (anchorI && anchorJ) {
        for (const item of ambiguous) {
            const dI = oklabDistance(item.lab, anchorI.lab);
            const dJ = oklabDistance(item.lab, anchorJ.lab);
            pieces[item.index] = dI <= dJ ? Piece.I : Piece.J;
        }
        return;
    }

    if (anchorI && !anchorJ) {
        for (const item of ambiguous) {
            const nearI = oklabDistance(item.lab, anchorI.lab) <= 0.12 && hueDistance(item.hsv.h, anchorI.h) <= 8;
            pieces[item.index] = nearI ? Piece.I : Piece.J;
        }
        return;
    }

    if (!anchorI && anchorJ) {
        for (const item of ambiguous) {
            const nearJ = oklabDistance(item.lab, anchorJ.lab) <= 0.12 && hueDistance(item.hsv.h, anchorJ.h) <= 8;
            pieces[item.index] = nearJ ? Piece.J : Piece.I;
        }
        return;
    }

    // Neither sure band has cells: attempt conditional 2-means requiring hue separation
    const split = runTwoMeansOklab(ambiguous);
    if (split) {
        const [g0, g1] = split;
        const h0 = meanHue(g0);
        const h1 = meanHue(g1);
        const l0 = averageOklab(g0.map(x => x.lab)).L;
        const l1 = averageOklab(g1.map(x => x.lab)).L;
        const dH = hueDistance(h0, h1);
        const dL = Math.abs(l0 - l1);

        if ((dH >= 4 && dL >= 0.06) || dH >= 10) {
            // Cyan (I) has lower hue / higher lightness than Blue (J)
            const g0IsI = h0 < h1 || (Math.abs(h0 - h1) < 1 && l0 > l1);
            for (const item of g0) {
                pieces[item.index] = g0IsI ? Piece.I : Piece.J;
            }
            for (const item of g1) {
                pieces[item.index] = g0IsI ? Piece.J : Piece.I;
            }
            return;
        }
    }

    // Single-cluster fallback rule
    for (const item of ambiguous) {
        const gbRatio = item.rgb.g / Math.max(item.rgb.b, 1);
        const isI = item.hsv.h < 205 && gbRatio >= 0.70 && item.lab.L >= 0.65;
        pieces[item.index] = isI ? Piece.I : Piece.J;
    }
};

const resolveAmbiguousLO = (
    ambiguous: ChromaticCandidate[],
    sureL: ChromaticCandidate[],
    sureO: ChromaticCandidate[],
    pieces: Piece[],
): void => {
    if (ambiguous.length === 0) return;

    const anchorL = sureL.length > 0 ? { lab: averageOklab(sureL.map(x => x.lab)), h: meanHue(sureL) } : null;
    const anchorO = sureO.length > 0 ? { lab: averageOklab(sureO.map(x => x.lab)), h: meanHue(sureO) } : null;

    if (anchorL && anchorO) {
        // Compare hue distance first so bright line-clear highlights on L do not get pulled toward O by lightness
        for (const item of ambiguous) {
            const dhL = hueDistance(item.hsv.h, anchorL.h);
            const dhO = hueDistance(item.hsv.h, anchorO.h);
            if (Math.abs(dhL - dhO) >= 2) {
                pieces[item.index] = dhL <= dhO ? Piece.L : Piece.O;
            } else {
                const dL = oklabDistance(item.lab, anchorL.lab);
                const dO = oklabDistance(item.lab, anchorO.lab);
                pieces[item.index] = dL <= dO ? Piece.L : Piece.O;
            }
        }
        return;
    }

    if (anchorL && !anchorO) {
        for (const item of ambiguous) {
            const nearL = hueDistance(item.hsv.h, anchorL.h) <= 8;
            pieces[item.index] = nearL ? Piece.L : Piece.O;
        }
        return;
    }

    if (!anchorL && anchorO) {
        for (const item of ambiguous) {
            const nearO = hueDistance(item.hsv.h, anchorO.h) <= 8;
            pieces[item.index] = nearO ? Piece.O : Piece.L;
        }
        return;
    }

    for (const item of ambiguous) {
        pieces[item.index] = item.hsv.h < 45 ? Piece.L : Piece.O;
    }
};

/**
 * Classifies all cells in a detected grid into Tetris pieces using image-adaptive background,
 * hollow ghost exclusion, small-marker core classification, adaptive Gray, text-overlay suppression,
 * and anchor-first HSV/Oklab chromatic classification.
 */
export const classifyGridCells = (
    imageData: ImageDataLike,
    grid: DetectedGrid,
    options: ClassifyOptions = {},
): ClassificationResult => {
    const alphaThreshold = options.alphaThreshold ?? 128;
    const includeSmallMarkers = options.includeSmallMarkers ?? true;
    const samples = sampleGridCells(imageData, grid, alphaThreshold);
    const background = estimateBackground(samples, grid.rows);

    const total = samples.length;
    const pieces: Piece[] = Array.from({ length: total }, () => Piece.Empty);
    const isUnknown = new Uint8Array(total);
    const isSmallMarker = new Uint8Array(total);

    const sureI: ChromaticCandidate[] = [];
    const sureJ: ChromaticCandidate[] = [];
    const sureL: ChromaticCandidate[] = [];
    const sureO: ChromaticCandidate[] = [];
    const ambiguousIJ: ChromaticCandidate[] = [];
    const ambiguousLO: ChromaticCandidate[] = [];

    for (let idx = 0; idx < total; idx += 1) {
        const s = samples[idx];

        // 1. Transparent cell
        if (s.validPixels === 0) {
            pieces[idx] = Piece.Empty;
            continue;
        }

        let sampleRgb = s.bodyRgb;
        let sampleHsv = s.bodyHsv;
        let sampleLab = s.bodyLab;
        let forceChromatic = false;

        // 2. Small marker detection (ring matches background while core is clearly chromatic)
        if (includeSmallMarkers && background !== null && s.ringLabSamples.length > 0) {
            const bgTol = background.kind === 'light' ? 0.12 : 0.15;
            let ringBgHits = 0;
            for (const rl of s.ringLabSamples) {
                if (oklabDistance(rl, background.lab) <= bgTol) {
                    ringBgHits += 1;
                }
            }
            const ringBgRatio = ringBgHits / s.ringLabSamples.length;
            if (
                ringBgRatio >= 0.55
                && s.coreHsv.s >= 0.30
                && s.coreHsv.v >= 0.25
                && oklabDistance(s.coreLab, background.lab) >= 0.20
            ) {
                sampleRgb = s.coreRgb;
                sampleHsv = s.coreHsv;
                sampleLab = s.coreLab;
                forceChromatic = true;
                isSmallMarker[idx] = 1;
            }
        }

        if (!forceChromatic) {
            // 3. Background match
            if (background !== null) {
                if (background.kind === 'dark') {
                    const nearBlack = s.bodyHsv.v <= 0.16 && s.bodyLab.C <= 0.04;
                    if (
                        background.secondaryMask[idx] === 1
                        || nearBlack
                        || (s.bodyHsv.v <= background.maxV && oklabDistance(s.bodyLab, background.lab) <= 0.22)
                    ) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                } else if (background.kind === 'darkTranslucent') {
                    const directBg = s.bodyHsv.v <= background.maxV
                        && oklabDistance(s.bodyLab, background.lab) <= 0.14;
                    // Semi-transparent white trail/glow over a tinted translucent background keeps the
                    // background hue with equal-or-lower Oklab chroma while remaining non-achromatic.
                    const bgTrail = s.bodyHsv.v <= 0.68
                        && s.bodyLab.C > 0.025
                        && s.bodyLab.C <= background.lab.C + 0.018
                        && hueDistance(s.bodyHsv.h, background.hsv.h) <= 15;
                    if (directBg || bgTrail) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                } else if (background.kind === 'light') {
                    if (
                        s.bodyHsv.v >= background.minV
                        && s.bodyHsv.s <= 0.10
                        && oklabDistance(s.bodyLab, background.lab) <= 0.08
                    ) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                }
            }

            // 4. Hollow ghost exclusion (core matches background while outer edge is bright/colored)
            if (background !== null) {
                if (background.kind === 'dark') {
                    const coreDark = s.coreHsv.v <= 0.22 && oklabDistance(s.coreLab, background.lab) <= 0.18;
                    if (coreDark && s.edgeMaxV >= s.coreHsv.v + 0.18) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                } else if (background.kind === 'darkTranslucent') {
                    const coreCloseBg = s.coreHsv.v <= 0.38 && oklabDistance(s.coreLab, background.lab) <= 0.22;
                    const hollowContrast = s.edgeMaxV >= s.coreHsv.v + 0.20;
                    if (coreCloseBg && hollowContrast) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                } else if (background.kind === 'light') {
                    const coreWhite = s.coreHsv.v >= 0.92 && s.coreHsv.s <= 0.08;
                    if (coreWhite && s.edgeMaxS >= 0.25) {
                        pieces[idx] = Piece.Empty;
                        continue;
                    }
                }
            }

            // 5. Adaptive Gray (garbage) detection
            const isLowSat = s.bodyHsv.s <= 0.18 || s.bodyLab.C <= 0.038;
            if (isLowSat) {
                const isGarbage = background !== null
                    ? Math.abs(s.bodyLab.L - background.lab.L) >= 0.14
                    : (s.bodyHsv.v >= 0.18 && s.bodyHsv.v <= 0.95);
                if (isGarbage) {
                    if (s.interiorStdDev > 55) {
                        // Extremely busy non-uniform achromatic cell (e.g. photo or text badge)
                        isUnknown[idx] = 1;
                        pieces[idx] = Piece.Empty;
                    } else {
                        pieces[idx] = Piece.Gray;
                    }
                    continue;
                }
                // Low saturation too close to background or out of range
                if (background !== null && oklabDistance(s.bodyLab, background.lab) <= 0.16) {
                    pieces[idx] = Piece.Empty;
                    continue;
                }
                isUnknown[idx] = 1;
                pieces[idx] = Piece.Empty;
                continue;
            }
        }

        // 7. Chromatic 7-piece classification precondition
        const chromaticOk = sampleHsv.s >= 0.24
            && sampleHsv.v >= 0.22
            && (forceChromatic || s.interiorStdDev <= 55);
        if (!chromaticOk) {
            isUnknown[idx] = 1;
            pieces[idx] = Piece.Empty;
            continue;
        }

        const cand: ChromaticCandidate = {
            index: idx,
            rgb: sampleRgb,
            hsv: sampleHsv,
            lab: sampleLab,
        };
        const band = classifyHueBand(sampleHsv.h);
        if (band.kind === 'sure') {
            pieces[idx] = band.piece;
            if (band.piece === Piece.I) sureI.push(cand);
            else if (band.piece === Piece.J) sureJ.push(cand);
            else if (band.piece === Piece.L) sureL.push(cand);
            else if (band.piece === Piece.O) sureO.push(cand);
        } else if (band.kind === 'ambiguousIJ') {
            ambiguousIJ.push(cand);
        } else {
            ambiguousLO.push(cand);
        }
    }

    // 7b. Resolve ambiguous I/J and L/O bands using anchors from sure bands
    resolveAmbiguousIJ(ambiguousIJ, sureI, sureJ, pieces);
    resolveAmbiguousLO(ambiguousLO, sureL, sureO, pieces);

    // 6. Post-processing pass across all rows:
    //    - Recover high-variance achromatic cells surrounded by stable Gray (e.g. number badge over garbage)
    //    - Suppress isolated high-frequency / bimodal text overlays (e.g. REPLAY badge over empty cells)
    const stableGray = new Uint8Array(total);
    for (let idx = 0; idx < total; idx += 1) {
        const s = samples[idx];
        if (pieces[idx] === Piece.Gray && s.highFreqRatio < 0.15 && s.interiorStdDev < 30) {
            stableGray[idx] = 1;
        }
    }

    for (let idx = 0; idx < total; idx += 1) {
        if (pieces[idx] !== Piece.Gray && isUnknown[idx] === 0) continue;
        const s = samples[idx];
        const r = Math.floor(idx / COLS);
        const c = idx % COLS;
        let stableNeighbors = 0;
        if (r > 0 && stableGray[(r - 1) * COLS + c]) stableNeighbors += 1;
        if (r + 1 < grid.rows && stableGray[(r + 1) * COLS + c]) stableNeighbors += 1;
        if (c > 0 && stableGray[r * COLS + (c - 1)]) stableNeighbors += 1;
        if (c + 1 < COLS && stableGray[r * COLS + (c + 1)]) stableNeighbors += 1;

        if (isUnknown[idx] === 1 && (s.bodyHsv.s <= 0.18 || s.bodyLab.C <= 0.038) && stableNeighbors >= 2) {
            const separatedFromBg = background === null || Math.abs(s.bodyLab.L - background.lab.L) >= 0.14;
            if (separatedFromBg) {
                pieces[idx] = Piece.Gray;
                isUnknown[idx] = 0;
                continue;
            }
        }

        const isTextOverlayNoise = s.bodyHsv.s <= 0.22
            && (s.highFreqRatio >= 0.20 || (s.interiorStdDev >= 42 && s.highFreqRatio >= 0.08));
        if (!isTextOverlayNoise) continue;

        if (stableNeighbors < 2) {
            pieces[idx] = Piece.Empty;
            isUnknown[idx] = 0;
        }
    }

    let unknownCount = 0;
    let nonEmptyCount = 0;
    for (let idx = 0; idx < total; idx += 1) {
        if (isUnknown[idx]) unknownCount += 1;
        if (pieces[idx] !== Piece.Empty) nonEmptyCount += 1;
    }

    return {
        pieces,
        unknownCount,
        nonEmptyCount,
        background,
    };
};
