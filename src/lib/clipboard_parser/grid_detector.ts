import { FieldConstants } from '../enums';
import { DetectedGrid, ImageDataLike } from './types';

const COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;
const MIN_CELL_SIZE = 6;
const MAX_TRIM_RATIO = 0.18;
const MIN_ASPECT_RATIO = 0.85;
const MAX_ASPECT_RATIO = 1.18;
const TOP_PARTIAL_ROW_THRESHOLD = 0.45;
const MAX_DETECT_WIDTH = 1200;
const MAX_DETECT_HEIGHT = 2400;

interface GridProfile {
    width: number;
    height: number;
    ex: Float32Array;
    ey: Float32Array;
    colChroma: Float32Array;
    rowChroma: Float32Array;
    colActivity: Float32Array;
    rowActivity: Float32Array;
}

interface PeriodPeak {
    lag: number;
    confidence: number;
}

interface HorizontalCandidate {
    x0: number;
    cw: number;
    score: number;
}

interface VerticalCandidate {
    y0: number;
    bottom: number;
    ch: number;
    rows: number;
    score: number;
}

const clamp = (value: number, min: number, max: number): number => {
    if (value < min) return min;
    if (value > max) return max;
    return value;
};

const downsampleImageData = (imageData: ImageDataLike, factor: number): ImageDataLike => {
    const newWidth = Math.max(1, Math.floor(imageData.width / factor));
    const newHeight = Math.max(1, Math.floor(imageData.height / factor));
    const out = new Uint8ClampedArray(newWidth * newHeight * 4);
    const { width, data } = imageData;

    for (let y = 0; y < newHeight; y += 1) {
        const sy = y * factor;
        for (let x = 0; x < newWidth; x += 1) {
            const sx = x * factor;
            const srcIdx = (sy * width + sx) * 4;
            const dstIdx = (y * newWidth + x) * 4;
            out[dstIdx] = data[srcIdx];
            out[dstIdx + 1] = data[srcIdx + 1];
            out[dstIdx + 2] = data[srcIdx + 2];
            out[dstIdx + 3] = data[srcIdx + 3];
        }
    }

    return { width: newWidth, height: newHeight, data: out };
};

const isChromaticPixel = (r: number, g: number, b: number): boolean => {
    const max = Math.max(r, g, b);
    if (max <= 64) {
        return false;
    }
    const min = Math.min(r, g, b);
    return (max - min) / max > 0.25;
};

const buildProfiles = (imageData: ImageDataLike, alphaThreshold: number): GridProfile => {
    const { width, height, data } = imageData;
    const ex = new Float32Array(width);
    const ey = new Float32Array(height);
    const colChroma = new Float32Array(width);
    const rowChroma = new Float32Array(height);
    const colActivity = new Float32Array(width);
    const rowActivity = new Float32Array(height);

    for (let y = 0; y < height; y += 1) {
        const rowOffset = y * width;
        let rowChromaCount = 0;
        let rowValidCount = 0;
        let eySum = 0;
        let eyCount = 0;
        let rowActSum = 0;
        let rowActCount = 0;

        for (let x = 0; x < width; x += 1) {
            const idx = (rowOffset + x) * 4;
            const a = data[idx + 3];
            if (a < alphaThreshold) {
                continue;
            }
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];

            rowValidCount += 1;
            if (isChromaticPixel(r, g, b)) {
                rowChromaCount += 1;
                colChroma[x] += 1;
            }

            if (x > 0) {
                const leftIdx = idx - 4;
                if (data[leftIdx + 3] >= alphaThreshold) {
                    const diff = Math.abs(r - data[leftIdx])
                        + Math.abs(g - data[leftIdx + 1])
                        + Math.abs(b - data[leftIdx + 2]);
                    const clamped = diff > 180 ? 180 : diff;
                    ex[x] += clamped;
                    rowActSum += clamped;
                    rowActCount += 1;
                }
            }

            if (y > 0) {
                const upIdx = idx - width * 4;
                if (data[upIdx + 3] >= alphaThreshold) {
                    const diff = Math.abs(r - data[upIdx])
                        + Math.abs(g - data[upIdx + 1])
                        + Math.abs(b - data[upIdx + 2]);
                    const clamped = diff > 180 ? 180 : diff;
                    eySum += clamped;
                    eyCount += 1;
                    colActivity[x] += clamped;
                }
            }
        }

        if (rowValidCount > 0) {
            rowChroma[y] = rowChromaCount / rowValidCount;
        }
        if (eyCount > 0) {
            ey[y] = eySum / eyCount;
        }
        if (rowActCount > 0) {
            rowActivity[y] = rowActSum / rowActCount;
        }
    }

    const invH = height > 0 ? 1 / height : 0;
    for (let x = 0; x < width; x += 1) {
        ex[x] *= invH;
        colChroma[x] *= invH;
        colActivity[x] *= invH;
    }

    return { width, height, ex, ey, colChroma, rowChroma, colActivity, rowActivity };
};

const buildHorizontalProfileInRange = (
    imageData: ImageDataLike,
    xStart: number,
    xEnd: number,
    alphaThreshold: number,
): { ey: Float32Array; rowChroma: Float32Array; rowActivity: Float32Array } => {
    const { width, height, data } = imageData;
    const x0 = clamp(Math.floor(xStart), 0, width - 1);
    const x1 = clamp(Math.ceil(xEnd), x0 + 1, width);
    const ey = new Float32Array(height);
    const rowChroma = new Float32Array(height);
    const rowActivity = new Float32Array(height);

    for (let y = 0; y < height; y += 1) {
        const rowOffset = y * width;
        let eySum = 0;
        let eyCount = 0;
        let chromaCount = 0;
        let validCount = 0;
        let actSum = 0;
        let actCount = 0;

        for (let x = x0; x < x1; x += 1) {
            const idx = (rowOffset + x) * 4;
            if (data[idx + 3] < alphaThreshold) {
                continue;
            }
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            validCount += 1;
            if (isChromaticPixel(r, g, b)) {
                chromaCount += 1;
            }
            if (x > x0 && data[idx - 4 + 3] >= alphaThreshold) {
                const diffX = Math.abs(r - data[idx - 4])
                    + Math.abs(g - data[idx - 3])
                    + Math.abs(b - data[idx - 2]);
                actSum += diffX > 180 ? 180 : diffX;
                actCount += 1;
            }
            if (y > 0) {
                const upIdx = idx - width * 4;
                if (data[upIdx + 3] >= alphaThreshold) {
                    const diff = Math.abs(r - data[upIdx])
                        + Math.abs(g - data[upIdx + 1])
                        + Math.abs(b - data[upIdx + 2]);
                    eySum += diff > 180 ? 180 : diff;
                    eyCount += 1;
                }
            }
        }

        if (eyCount > 0) {
            ey[y] = eySum / eyCount;
        }
        if (validCount > 0) {
            rowChroma[y] = chromaCount / validCount;
        }
        if (actCount > 0) {
            rowActivity[y] = actSum / actCount;
        }
    }

    return { ey, rowChroma, rowActivity };
};

const estimateAutocorrelationPeaks = (
    profile: Float32Array,
    minLag: number,
    maxLag: number,
): PeriodPeak[] => {
    const n = profile.length;
    if (n < 16 || maxLag < minLag) {
        return [];
    }

    let mean = 0;
    for (let i = 1; i < n; i += 1) {
        mean += profile[i];
    }
    mean /= Math.max(1, n - 1);

    const centered = new Float32Array(n);
    for (let i = 1; i < n; i += 1) {
        const v = profile[i] - mean * 0.7;
        centered[i] = v > 0 ? v : 0;
    }

    const rawCorr = new Float32Array(maxLag + 1);
    const values: number[] = [];
    for (let lag = minLag; lag <= maxLag; lag += 1) {
        let sum = 0;
        const limit = n - lag;
        if (limit <= 1) {
            continue;
        }
        for (let i = 1; i < limit; i += 1) {
            sum += centered[i] * centered[i + lag];
        }
        const avg = sum / limit;
        rawCorr[lag] = avg;
        values.push(avg);
    }

    if (values.length === 0) {
        return [];
    }

    const sorted = [...values].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 1e-6;

    // Reinforce lags that also match their 2x harmonic to discourage sub-harmonics
    const scores = new Float32Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag += 1) {
        let score = rawCorr[lag];
        const doubleLag = lag * 2;
        if (doubleLag < n - 2) {
            let sum2 = 0;
            const limit2 = n - doubleLag;
            for (let i = 1; i < limit2; i += 1) {
                sum2 += centered[i] * centered[i + doubleLag];
            }
            score += 0.5 * (sum2 / limit2);
        }
        scores[lag] = score;
    }

    const peaks: PeriodPeak[] = [];
    for (let lag = minLag; lag <= maxLag; lag += 1) {
        const s = scores[lag];
        if (s <= 0) continue;
        const prev = lag > minLag ? scores[lag - 1] : 0;
        const next = lag < maxLag ? scores[lag + 1] : 0;
        if (s >= prev && s >= next) {
            // Parabolic interpolation around peak
            let refinedLag = lag;
            if (lag > minLag && lag < maxLag) {
                const denom = 2 * (2 * s - prev - next);
                if (denom > 1e-6) {
                    refinedLag = lag + (next - prev) / denom;
                }
            }
            const conf = clamp((rawCorr[lag] / (median + 1e-6) - 1.2) / 3.0, 0, 1);
            peaks.push({ lag: refinedLag, confidence: conf });
        }
    }

    peaks.sort((a, b) => b.confidence - a.confidence);
    return peaks.slice(0, 4);
};

const findLocalMaxima = (
    profile: Float32Array,
    start: number,
    end: number,
    maxCount: number,
): number[] => {
    const s = Math.max(1, start);
    const e = Math.min(profile.length - 1, end);
    const candidates: { idx: number; val: number }[] = [];

    for (let i = s; i <= e; i += 1) {
        const val = profile[i];
        if (val <= 0) continue;
        const left = i > 0 ? profile[i - 1] : 0;
        const right = i + 1 < profile.length ? profile[i + 1] : 0;
        if (val >= left && val >= right) {
            candidates.push({ val, idx: i });
        }
    }

    candidates.sort((a, b) => b.val - a.val);
    return candidates.slice(0, maxCount).map(c => c.idx);
};

const sampleBoundaryEdge = (profile: Float32Array, pos: number, cellSize: number): number => {
    const idx = Math.round(pos);
    const n = profile.length;
    if (idx <= 0 || idx >= n) {
        return 0;
    }
    let best = profile[idx];
    const sideWeight = cellSize < 12 ? 0.72 : 0.85;
    if (idx - 1 >= 1) {
        best = Math.max(best, profile[idx - 1] * sideWeight);
    }
    if (idx + 1 < n) {
        best = Math.max(best, profile[idx + 1] * sideWeight);
    }
    return best;
};

const sampleInteriorNoise = (
    profile: Float32Array,
    start: number,
    cellSize: number,
    count: number,
): number => {
    const n = profile.length;
    let sum = 0;
    let samples = 0;

    for (let k = 0; k < count; k += 1) {
        const cellStart = start + k * cellSize;
        const from = Math.max(1, Math.ceil(cellStart + cellSize * 0.25));
        const to = Math.min(n - 1, Math.floor(cellStart + cellSize * 0.75));
        for (let i = from; i <= to; i += 1) {
            sum += profile[i];
            samples += 1;
        }
    }

    return samples > 0 ? sum / samples : 0;
};

const meanSlice = (arr: Float32Array, from: number, to: number): number => {
    const s = Math.max(0, Math.floor(from));
    const e = Math.min(arr.length, Math.ceil(to));
    if (e <= s) return 0;
    let sum = 0;
    for (let i = s; i < e; i += 1) {
        sum += arr[i];
    }
    return sum / (e - s);
};

const scoreHorizontal = (
    profile: GridProfile,
    x0: number,
    cw: number,
    periodPeaks: PeriodPeak[],
): number => {
    const { width, ex, colChroma, colActivity } = profile;
    const xEnd = x0 + COLS * cw;
    if (cw < MIN_CELL_SIZE || x0 < -0.5 || xEnd > width + 0.5) {
        return -1e9;
    }

    let innerSum = 0;
    for (let k = 1; k < COLS; k += 1) {
        innerSum += sampleBoundaryEdge(ex, x0 + k * cw, cw);
    }
    const innerMean = innerSum / (COLS - 1);

    // Cap outer edge to prevent trimming off a real column just to land on a stronger interior edge
    const outerCap = innerMean * 1.05;
    const leftEdge = x0 <= 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ex, x0, cw));
    const rightEdge = xEnd >= width - 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ex, xEnd, cw));
    const outerMean = (leftEdge + rightEdge) * 0.5;

    const interiorNoise = sampleInteriorNoise(ex, x0, cw, COLS);
    let score = (0.82 * innerMean + 0.18 * outerMean) - 0.85 * interiorNoise;

    // Autocorrelation period match bonus
    let periodBonus = 0;
    for (const peak of periodPeaks) {
        if (peak.confidence <= 0.1) continue;
        const relErr = Math.abs(cw - peak.lag) / peak.lag;
        if (relErr <= 0.06) {
            const match = (1 - relErr / 0.06) * peak.confidence;
            periodBonus = Math.max(periodBonus, match * Math.max(4, innerMean * 0.45));
        }
    }
    score += periodBonus;

    // Over-trim penalty (chromatic blocks OR structured non-chromatic columns like gray garbage)
    const leftTrim = Math.max(0, x0);
    const rightTrim = Math.max(0, width - xEnd);
    const boardActivity = meanSlice(colActivity, x0, xEnd);
    if (leftTrim >= 0.35 * cw) {
        const chroma = meanSlice(colChroma, 0, leftTrim);
        if (chroma > 0.04) {
            score -= chroma * 120 * (leftTrim / cw);
        }
        if (leftTrim >= 0.65 * cw && boardActivity > 1) {
            const trimAct = meanSlice(colActivity, 0, Math.max(1, leftTrim - 2));
            if (trimAct > Math.max(1.5, boardActivity * 0.35)) {
                score -= (trimAct / Math.max(boardActivity, 1)) * 20 * (leftTrim / cw);
            }
        }
    }
    if (rightTrim >= 0.35 * cw) {
        const chroma = meanSlice(colChroma, xEnd, width);
        if (chroma > 0.04) {
            score -= chroma * 120 * (rightTrim / cw);
        }
        if (rightTrim >= 0.65 * cw && boardActivity > 1) {
            const trimAct = meanSlice(colActivity, Math.min(width - 1, xEnd + 2), width);
            if (trimAct > Math.max(1.5, boardActivity * 0.35)) {
                score -= (trimAct / Math.max(boardActivity, 1)) * 20 * (rightTrim / cw);
            }
        }
    }

    // Gentle preference against needless shrinking
    score -= ((leftTrim + rightTrim) / width) * 2.5;
    return score;
};

const searchHorizontalCandidates = (
    profile: GridProfile,
    periodPeaks: PeriodPeak[],
): HorizontalCandidate[] => {
    const { width, ex, colChroma } = profile;
    const maxTrimX = Math.floor(width * MAX_TRIM_RATIO);

    const leftSet = new Set<number>([0]);
    const rightSet = new Set<number>([width]);

    for (const idx of findLocalMaxima(ex, 1, maxTrimX, 14)) {
        leftSet.add(idx);
    }
    for (const idx of findLocalMaxima(ex, width - maxTrimX, width - 1, 14)) {
        rightSet.add(idx);
    }

    // Add first/last chromatic boundaries if within trim range
    for (let x = 0; x <= maxTrimX; x += 1) {
        if (colChroma[x] > 0.04) {
            leftSet.add(x);
            if (x > 0) leftSet.add(x - 1);
            break;
        }
    }
    for (let x = width - 1; x >= width - maxTrimX; x -= 1) {
        if (colChroma[x] > 0.04) {
            rightSet.add(x + 1);
            rightSet.add(x);
            break;
        }
    }

    // Coarse grid sampling across trim bands
    const step = Math.max(1, Math.floor(maxTrimX / 10));
    for (let x = 0; x <= maxTrimX; x += step) {
        leftSet.add(x);
        rightSet.add(width - x);
    }

    const lefts = Array.from(leftSet);
    const rights = Array.from(rightSet);

    const evaluated = new Map<string, HorizontalCandidate>();
    const consider = (x0: number, cw: number) => {
        if (cw < MIN_CELL_SIZE) return;
        const xEnd = x0 + COLS * cw;
        if (x0 < 0 || xEnd > width + 0.5) return;
        if (x0 > maxTrimX + 1 || width - xEnd > maxTrimX + 1) return;
        const key = `${Math.round(x0 * 2)}:${Math.round(cw * 4)}`;
        if (evaluated.has(key)) return;
        const score = scoreHorizontal(profile, x0, cw, periodPeaks);
        evaluated.set(key, { x0, cw, score });
    };

    for (const l of lefts) {
        for (const r of rights) {
            if (r <= l) continue;
            consider(l, (r - l) / COLS);
        }
    }

    // Autocorrelation-anchored candidates
    for (const peak of periodPeaks.slice(0, 3)) {
        const span = peak.lag * COLS;
        if (span > width + 0.5) continue;
        for (const l of lefts) {
            if (l + span <= width + 0.5) {
                consider(l, peak.lag);
            }
        }
        for (const r of rights) {
            if (r - span >= 0) {
                consider(r - span, peak.lag);
            }
        }
    }

    const ranked = Array.from(evaluated.values()).sort((a, b) => b.score - a.score);

    // Keep diverse top 6 candidates before local refinement
    const diverse: HorizontalCandidate[] = [];
    for (const cand of ranked) {
        const duplicate = diverse.some(
            d => Math.abs(d.x0 - cand.x0) < 1.5 && Math.abs(d.cw - cand.cw) < 0.4,
        );
        if (!duplicate) {
            diverse.push(cand);
            if (diverse.length >= 6) break;
        }
    }

    // Local subpixel refinement
    const refined: HorizontalCandidate[] = diverse.map((cand) => {
        let best = cand;
        for (let dx = -2; dx <= 2; dx += 0.5) {
            const x0 = cand.x0 + dx;
            if (x0 < 0) continue;
            for (let dc = -0.4; dc <= 0.401; dc += 0.1) {
                const cw = cand.cw + dc;
                if (cw < MIN_CELL_SIZE || x0 + COLS * cw > width + 0.5) continue;
                const score = scoreHorizontal(profile, x0, cw, periodPeaks);
                if (score > best.score) {
                    best = { x0, cw, score };
                }
            }
        }
        return best;
    });

    refined.sort((a, b) => b.score - a.score);
    return refined.slice(0, 4);
};

const resolveRowsFromBottom = (
    bottom: number,
    ch: number,
    topLimit: number,
    rowChroma?: Float32Array,
    rowActivity?: Float32Array,
): { rows: number; y0: number } | null => {
    const avail = bottom - topLimit;
    if (avail < ch * 0.85) {
        return null;
    }
    const fullRows = Math.floor(avail / ch);
    if (fullRows < MIN_ROWS) {
        return null;
    }

    let rows = Math.min(MAX_ROWS, fullRows);
    if (topLimit === 0 && fullRows < MAX_ROWS) {
        const visibleTop = avail - fullRows * ch;
        const partialRatio = visibleTop / ch;
        if (partialRatio >= TOP_PARTIAL_ROW_THRESHOLD && visibleTop >= 3) {
            // Only treat the top strip as a clipped partial row if it is not a flat uniform margin bar
            const topChroma = rowChroma ? meanSlice(rowChroma, 0, visibleTop) : 0;
            const topAct = rowActivity ? meanSlice(rowActivity, 0, Math.max(1, visibleTop - 1)) : 0;
            if (topChroma > 0.02 || topAct > 1.2) {
                rows = fullRows + 1;
            }
        }
    }

    const y0 = bottom - rows * ch;
    return { rows, y0 };
};

const scoreVertical = (
    ey: Float32Array,
    rowChroma: Float32Array,
    rowActivity: Float32Array,
    height: number,
    cw: number,
    bottom: number,
    ch: number,
    rows: number,
    y0: number,
    periodPeaksY: PeriodPeak[],
): number => {
    const aspect = ch / cw;
    if (aspect < MIN_ASPECT_RATIO || aspect > MAX_ASPECT_RATIO) {
        return -1e9;
    }

    let innerSum = 0;
    let innerCount = 0;
    for (let r = 1; r < rows; r += 1) {
        const y = y0 + r * ch;
        if (y >= 1 && y <= height - 1) {
            innerSum += sampleBoundaryEdge(ey, y, ch);
            innerCount += 1;
        }
    }
    const innerMean = innerCount > 0 ? innerSum / innerCount : 0;

    // Cap outer edges so chopping off a real row onto a strong interior edge never gains score
    const outerCap = innerMean * 1.05;
    const topEdge = y0 <= 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ey, y0, ch));
    const bottomEdge = bottom >= height - 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ey, bottom, ch));
    const outerMean = (topEdge + bottomEdge) * 0.5;

    const interiorNoise = sampleInteriorNoise(ey, y0, ch, rows);
    let score = (0.82 * innerMean + 0.18 * outerMean) - 0.85 * interiorNoise;

    // Strong preference for square cells (ch ≈ cw)
    const sqDiff = Math.abs(aspect - 1.0);
    score -= sqDiff * Math.max(25, innerMean * 1.4);

    // Autocorrelation Y match bonus
    let periodBonus = 0;
    for (const peak of periodPeaksY) {
        if (peak.confidence <= 0.1) continue;
        const relErr = Math.abs(ch - peak.lag) / peak.lag;
        if (relErr <= 0.06) {
            const match = (1 - relErr / 0.06) * peak.confidence;
            periodBonus = Math.max(periodBonus, match * Math.max(3, innerMean * 0.35));
        }
    }
    score += periodBonus;

    const boardAct = meanSlice(rowActivity, Math.max(0, y0), bottom);

    // Bottom over-trim penalty (chromatic blocks OR structured rows such as gray/white garbage)
    const bottomTrim = Math.max(0, height - bottom);
    if (bottomTrim >= 0.35 * ch) {
        const chroma = meanSlice(rowChroma, bottom, height);
        if (chroma > 0.04) {
            score -= chroma * 120 * (bottomTrim / ch);
        }
        if (bottomTrim >= 0.60 * ch && boardAct > 0.8) {
            const trimAct = meanSlice(rowActivity, Math.min(height - 1, bottom + 2), height);
            if (trimAct > Math.max(1.2, boardAct * 0.25)) {
                score -= (trimAct / Math.max(boardAct, 1)) * 25 * (bottomTrim / ch);
            }
        }
    }

    // Top over-trim penalty ONLY when trimming more than a partial row (>= 0.55 * ch)
    if (y0 >= 0.55 * ch) {
        const chroma = meanSlice(rowChroma, 0, y0);
        if (chroma > 0.04) {
            score -= chroma * 120 * (y0 / ch);
        }
        if (y0 >= 0.70 * ch && boardAct > 0.8) {
            // Check if the trimmed top strip contains cell grid structure (e.g. empty board rows with grid lines)
            const trimAct = meanSlice(rowActivity, 0, Math.max(1, y0 - 2));
            if (trimAct > Math.max(0.8, boardAct * 0.12)) {
                score -= (trimAct / Math.max(boardAct, 1)) * 18 * (y0 / ch);
            }
        }
    }

    // Gentle trim regularization
    score -= ((bottomTrim + Math.max(0, y0)) / height) * 4.0;
    return score;
};

const searchVerticalForHorizontal = (
    imageData: ImageDataLike,
    horiz: HorizontalCandidate,
    alphaThreshold: number,
): VerticalCandidate | null => {
    const { height } = imageData;
    const { x0, cw } = horiz;
    const { ey, rowChroma, rowActivity } = buildHorizontalProfileInRange(
        imageData, x0, x0 + COLS * cw, alphaThreshold,
    );

    const minLagY = Math.max(MIN_CELL_SIZE, Math.floor(cw * MIN_ASPECT_RATIO));
    const maxLagY = Math.min(Math.ceil(cw * MAX_ASPECT_RATIO), Math.floor(height / 2));
    const periodPeaksY = estimateAutocorrelationPeaks(ey, minLagY, maxLagY);

    const maxTrimY = Math.floor(height * MAX_TRIM_RATIO);
    const bottomSet = new Set<number>([height]);
    const topSet = new Set<number>([0]);

    for (const idx of findLocalMaxima(ey, height - maxTrimY, height - 1, 12)) {
        bottomSet.add(idx);
    }
    for (const idx of findLocalMaxima(ey, 1, maxTrimY, 12)) {
        topSet.add(idx);
    }

    for (let y = height - 1; y >= height - maxTrimY; y -= 1) {
        if (rowChroma[y] > 0.04) {
            bottomSet.add(y + 1);
            bottomSet.add(y);
            break;
        }
    }
    for (let y = 0; y <= maxTrimY; y += 1) {
        if (rowChroma[y] > 0.04) {
            topSet.add(y);
            if (y > 0) topSet.add(y - 1);
            break;
        }
    }

    const stepY = Math.max(1, Math.floor(maxTrimY / 8));
    for (let d = 0; d <= maxTrimY; d += stepY) {
        bottomSet.add(height - d);
        topSet.add(d);
    }

    const bottoms = Array.from(bottomSet);
    const tops = Array.from(topSet);
    const squareFactors = [0.92, 0.96, 0.98, 1.0, 1.02, 1.04, 1.08];

    let best: VerticalCandidate | null = null;
    const consider = (bottom: number, ch: number, topLimit: number) => {
        if (ch < MIN_CELL_SIZE) return;
        const aspect = ch / cw;
        if (aspect < MIN_ASPECT_RATIO || aspect > MAX_ASPECT_RATIO) return;
        const resolved = resolveRowsFromBottom(bottom, ch, topLimit, rowChroma, rowActivity);
        if (!resolved) return;
        const score = scoreVertical(
            ey, rowChroma, rowActivity, height, cw, bottom, ch, resolved.rows, resolved.y0, periodPeaksY,
        );
        if (best === null || score > best.score) {
            best = {
                bottom,
                ch,
                score,
                y0: resolved.y0,
                rows: resolved.rows,
            };
        }
    };

    for (const bottom of bottoms) {
        // Mode 1: bottom-anchored with ch near cw (supports top partial rows)
        for (const factor of squareFactors) {
            consider(bottom, cw * factor, 0);
        }
        for (const peak of periodPeaksY.slice(0, 2)) {
            consider(bottom, peak.lag, 0);
        }

        // Mode 2: exact integer rows between top candidate and bottom candidate
        for (const top of tops) {
            const span = bottom - top;
            if (span < MIN_CELL_SIZE) continue;
            const approxRows = Math.round(span / cw);
            for (let r = Math.max(MIN_ROWS, approxRows - 1); r <= Math.min(MAX_ROWS, approxRows + 1); r += 1) {
                const ch = span / r;
                if (ch / cw < MIN_ASPECT_RATIO || ch / cw > MAX_ASPECT_RATIO) continue;
                const score = scoreVertical(
                    ey, rowChroma, rowActivity, height, cw, bottom, ch, r, top, periodPeaksY,
                );
                if (best === null || score > best.score) {
                    best = {
                        bottom,
                        ch,
                        score,
                        y0: top,
                        rows: r,
                    };
                }
            }
        }
    }

    if (best === null) {
        return null;
    }

    // Local subpixel refinement of (bottom, ch)
    const seed: VerticalCandidate = best;
    const lockedTop = seed.y0 >= 0 && Math.abs(seed.bottom - seed.rows * seed.ch - seed.y0) < 0.01
        ? seed.y0
        : 0;
    const usePartialMode = seed.y0 < 0 || lockedTop === 0;

    let refined: VerticalCandidate = seed;
    for (let db = -2; db <= 2; db += 0.5) {
        const bottom = seed.bottom + db;
        if (bottom > height + 0.5 || bottom < height - maxTrimY - 1) continue;
        for (let dc = -0.4; dc <= 0.401; dc += 0.1) {
            const ch = seed.ch + dc;
            if (ch < MIN_CELL_SIZE) continue;
            const aspect = ch / cw;
            if (aspect < MIN_ASPECT_RATIO || aspect > MAX_ASPECT_RATIO) continue;

            if (usePartialMode) {
                const resolved = resolveRowsFromBottom(bottom, ch, 0, rowChroma, rowActivity);
                if (!resolved) continue;
                const score = scoreVertical(
                    ey, rowChroma, rowActivity, height, cw, bottom, ch, resolved.rows, resolved.y0, periodPeaksY,
                );
                if (score > refined.score) {
                    refined = { bottom, ch, score, y0: resolved.y0, rows: resolved.rows };
                }
            } else {
                const y0 = bottom - seed.rows * ch;
                if (y0 < -0.5) continue;
                const score = scoreVertical(
                    ey, rowChroma, rowActivity, height, cw, bottom, ch, seed.rows, y0, periodPeaksY,
                );
                if (score > refined.score) {
                    refined = { y0, bottom, ch, score, rows: seed.rows };
                }
            }
        }
    }

    return refined;
};

const computeGridConfidence = (
    imageData: ImageDataLike,
    grid: { x0: number; y0: number; cellWidth: number; cellHeight: number; rows: number },
    alphaThreshold: number,
): number => {
    const { width, height, data } = imageData;
    const { x0, y0, cellWidth, cellHeight, rows } = grid;

    // 1. Boundary vs interior edge contrast restricted strictly to detected board rect
    const xStart = clamp(Math.floor(x0), 0, width - 1);
    const xEnd = clamp(Math.ceil(x0 + COLS * cellWidth), xStart + 1, width);
    const yStart = clamp(Math.floor(Math.max(0, y0)), 0, height - 1);
    const yEnd = clamp(Math.ceil(y0 + rows * cellHeight), yStart + 1, height);

    const exBoard = new Float32Array(width);
    const eyBoard = new Float32Array(height);
    const boardH = Math.max(1, yEnd - yStart);
    const boardW = Math.max(1, xEnd - xStart);

    for (let y = yStart; y < yEnd; y += 1) {
        const rowOffset = y * width;
        let eySum = 0;
        for (let x = xStart; x < xEnd; x += 1) {
            const idx = (rowOffset + x) * 4;
            if (data[idx + 3] < alphaThreshold) continue;
            if (x > xStart && data[idx - 4 + 3] >= alphaThreshold) {
                const diff = Math.abs(data[idx] - data[idx - 4])
                    + Math.abs(data[idx + 1] - data[idx - 3])
                    + Math.abs(data[idx + 2] - data[idx - 2]);
                exBoard[x] += diff > 180 ? 180 : diff;
            }
            if (y > yStart && data[idx - width * 4 + 3] >= alphaThreshold) {
                const upIdx = idx - width * 4;
                const diff = Math.abs(data[idx] - data[upIdx])
                    + Math.abs(data[idx + 1] - data[upIdx + 1])
                    + Math.abs(data[idx + 2] - data[upIdx + 2]);
                eySum += diff > 180 ? 180 : diff;
            }
        }
        eyBoard[y] = eySum / boardW;
    }
    for (let x = xStart; x < xEnd; x += 1) {
        exBoard[x] /= boardH;
    }

    let boundarySum = 0;
    let boundaryCount = 0;
    let activeVertical = 0;
    let activeHorizontal = 0;
    const interiorX = sampleInteriorNoise(exBoard, x0, cellWidth, COLS);
    const interiorY = sampleInteriorNoise(eyBoard, y0, cellHeight, rows);
    const meanInterior = (interiorX + interiorY) * 0.5;
    const activeThreshX = Math.max(1.5, interiorX * 1.25);
    const activeThreshY = Math.max(1.5, interiorY * 1.25);

    for (let k = 1; k < COLS; k += 1) {
        const edge = sampleBoundaryEdge(exBoard, x0 + k * cellWidth, cellWidth);
        boundarySum += edge;
        boundaryCount += 1;
        if (edge >= activeThreshX) {
            activeVertical += 1;
        }
    }
    let horizontalBoundaryCount = 0;
    for (let r = 1; r < rows; r += 1) {
        const y = y0 + r * cellHeight;
        if (y >= yStart + 1 && y <= yEnd - 1) {
            const edge = sampleBoundaryEdge(eyBoard, y, cellHeight);
            boundarySum += edge;
            boundaryCount += 1;
            horizontalBoundaryCount += 1;
            if (edge >= activeThreshY) {
                activeHorizontal += 1;
            }
        }
    }
    const meanBoundary = boundaryCount > 0 ? boundarySum / boundaryCount : 0;

    let edgeRatio = clamp((meanBoundary / (meanInterior + 1.0) - 1.0) / 3.0, 0, 1);

    // Require genuine multi-boundary alignment so sparse UI boxes (1-2 stray borders) do not score high
    if (activeVertical < 2) {
        edgeRatio *= activeVertical === 0 ? 0 : 0.12;
    } else if (activeVertical < 4) {
        edgeRatio *= activeVertical / 4;
    }
    if (horizontalBoundaryCount >= 3 && activeHorizontal < 2) {
        edgeRatio *= activeHorizontal === 0 ? 0.1 : 0.35;
    }

    // 2. Interior cell luminance uniformity
    let uniformCells = 0;
    let totalCells = 0;
    const marginX = cellWidth < 12 ? 0.22 : 0.20;
    const marginY = cellHeight < 12 ? 0.22 : 0.20;

    for (let r = 0; r < rows; r += 1) {
        const cy0 = Math.max(0, y0 + r * cellHeight);
        const cy1 = Math.min(height, y0 + (r + 1) * cellHeight);
        const visH = cy1 - cy0;
        if (visH < 2) continue;

        const sy0 = Math.max(0, Math.floor(cy0 + visH * marginY));
        const sy1 = Math.min(height, Math.ceil(cy1 - visH * marginY));

        for (let c = 0; c < COLS; c += 1) {
            const cx0 = x0 + c * cellWidth;
            const cx1 = cx0 + cellWidth;
            const sx0 = Math.max(0, Math.floor(cx0 + cellWidth * marginX));
            const sx1 = Math.min(width, Math.ceil(cx1 - cellWidth * marginX));

            let sumY = 0;
            let sumY2 = 0;
            let count = 0;
            for (let py = sy0; py < sy1; py += 1) {
                const rowOff = py * width;
                for (let px = sx0; px < sx1; px += 1) {
                    const idx = (rowOff + px) * 4;
                    if (data[idx + 3] < alphaThreshold) continue;
                    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
                    sumY += lum;
                    sumY2 += lum * lum;
                    count += 1;
                }
            }
            totalCells += 1;
            if (count === 0) {
                uniformCells += 1;
            } else {
                const mean = sumY / count;
                const variance = Math.max(0, sumY2 / count - mean * mean);
                if (Math.sqrt(variance) <= 28) {
                    uniformCells += 1;
                }
            }
        }
    }

    const uniformCellRatio = totalCells > 0 ? uniformCells / totalCells : 0;

    // Without periodic grid-aligned boundaries (e.g. smooth gradient, blank canvas, or sparse UI boxes),
    // attenuate sharply so flat uniform regions alone cannot pass as a 10-column grid.
    if (edgeRatio < 0.15 || activeVertical < 2) {
        if (uniformCellRatio < 0.70) {
            return edgeRatio * 0.5;
        }
        return edgeRatio * 1.5;
    }

    return clamp(0.55 * edgeRatio + 0.45 * uniformCellRatio, 0, 1);
};

/**
 * Automatically detects the 10-column Tetris field grid within an image,
 * tolerating borders, margins, asymmetric cropping, and clipped top partial rows.
 */
export const detectFieldGrid = (
    imageData: ImageDataLike,
    alphaThreshold: number = 128,
): DetectedGrid | null => {
    const { width, height } = imageData;
    if (width < COLS * MIN_CELL_SIZE || height < MIN_CELL_SIZE) {
        return null;
    }

    let workImage = imageData;
    let scale = 1;
    if (width > MAX_DETECT_WIDTH || height > MAX_DETECT_HEIGHT) {
        scale = Math.ceil(Math.max(width / MAX_DETECT_WIDTH, height / MAX_DETECT_HEIGHT));
        workImage = downsampleImageData(imageData, scale);
    }

    const profile = buildProfiles(workImage, alphaThreshold);
    const minLagX = Math.max(MIN_CELL_SIZE, Math.floor(workImage.width / 16));
    const maxLagX = Math.min(Math.ceil(workImage.width / 9.5), Math.floor(workImage.width / 2));
    const periodPeaksX = estimateAutocorrelationPeaks(profile.ex, minLagX, maxLagX);

    const horizontalCandidates = searchHorizontalCandidates(profile, periodPeaksX);
    if (horizontalCandidates.length === 0) {
        return null;
    }

    let bestPair: { horiz: HorizontalCandidate; vert: VerticalCandidate; totalScore: number } | null = null;

    for (const horiz of horizontalCandidates) {
        const vert = searchVerticalForHorizontal(workImage, horiz, alphaThreshold);
        if (vert === null) continue;
        const totalScore = horiz.score + vert.score;
        if (bestPair === null || totalScore > bestPair.totalScore) {
            bestPair = { horiz, vert, totalScore };
        }
    }

    if (bestPair === null) {
        return null;
    }

    const scaledGrid = {
        x0: bestPair.horiz.x0 * scale,
        y0: bestPair.vert.y0 * scale,
        cellWidth: bestPair.horiz.cw * scale,
        cellHeight: bestPair.vert.ch * scale,
        rows: bestPair.vert.rows,
    };

    const confidence = computeGridConfidence(workImage, {
        x0: bestPair.horiz.x0,
        y0: bestPair.vert.y0,
        cellWidth: bestPair.horiz.cw,
        cellHeight: bestPair.vert.ch,
        rows: bestPair.vert.rows,
    }, alphaThreshold);

    return {
        ...scaledGrid,
        confidence,
    };
};
