import { FieldConstants } from '../enums';
import { DetectedGrid, ImageDataLike } from './types';

const COLS = FieldConstants.Width;
const MIN_ROWS = 1;
const MAX_ROWS = FieldConstants.Height;
const MIN_CELL_SIZE = 6;
const MAX_TRIM_RATIO = 0.40;
const MIN_BOARD_WIDTH_RATIO = 0.20;
const MIN_ASPECT_RATIO = 0.85;
const MAX_ASPECT_RATIO = 1.18;
const TOP_PARTIAL_ROW_THRESHOLD = 0.45;
const MAX_DETECT_WIDTH = 480;
const MAX_DETECT_HEIGHT = 960;
const MIN_DOWNSAMPLED_WIDTH = 260;

interface GridProfile {
    width: number;
    height: number;
    ex: Float32Array;
    ey: Float32Array;
    colChroma: Float32Array;
    rowChroma: Float32Array;
    colActivity: Float32Array;
    rowActivity: Float32Array;
    exPrefix: Float64Array;
    colChromaPrefix: Float64Array;
    colActivityPrefix: Float64Array;
}

interface HorizontalBandProfile {
    ey: Float32Array;
    rowChroma: Float32Array;
    rowActivity: Float32Array;
    eyPrefix: Float64Array;
    rowChromaPrefix: Float64Array;
    rowActivityPrefix: Float64Array;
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

const buildPrefixSum = (arr: Float32Array): Float64Array => {
    const out = new Float64Array(arr.length + 1);
    let acc = 0;
    for (let i = 0; i < arr.length; i += 1) {
        acc += arr[i];
        out[i + 1] = acc;
    }
    return out;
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

    return {
        width,
        height,
        ex,
        ey,
        colChroma,
        rowChroma,
        colActivity,
        rowActivity,
        exPrefix: buildPrefixSum(ex),
        colChromaPrefix: buildPrefixSum(colChroma),
        colActivityPrefix: buildPrefixSum(colActivity),
    };
};

const buildVerticalProfileInRange = (
    imageData: ImageDataLike,
    yStart: number,
    yEnd: number,
    alphaThreshold: number,
): GridProfile => {
    const { width, height, data } = imageData;
    const y0 = clamp(Math.floor(yStart), 0, Math.max(0, height - 1));
    const y1 = clamp(Math.ceil(yEnd), y0 + 1, height);
    const spanH = Math.max(1, y1 - y0);
    const ex = new Float32Array(width);
    const ey = new Float32Array(height);
    const colChroma = new Float32Array(width);
    const rowChroma = new Float32Array(height);
    const colActivity = new Float32Array(width);
    const rowActivity = new Float32Array(height);

    for (let y = y0; y < y1; y += 1) {
        const rowOffset = y * width;
        for (let x = 0; x < width; x += 1) {
            const idx = (rowOffset + x) * 4;
            if (data[idx + 3] < alphaThreshold) {
                continue;
            }
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];

            if (isChromaticPixel(r, g, b)) {
                colChroma[x] += 1;
            }

            if (x > 0) {
                const leftIdx = idx - 4;
                if (data[leftIdx + 3] >= alphaThreshold) {
                    const diff = Math.abs(r - data[leftIdx])
                        + Math.abs(g - data[leftIdx + 1])
                        + Math.abs(b - data[leftIdx + 2]);
                    ex[x] += diff > 180 ? 180 : diff;
                }
            }

            if (y > y0) {
                const upIdx = idx - width * 4;
                if (data[upIdx + 3] >= alphaThreshold) {
                    const diff = Math.abs(r - data[upIdx])
                        + Math.abs(g - data[upIdx + 1])
                        + Math.abs(b - data[upIdx + 2]);
                    colActivity[x] += diff > 180 ? 180 : diff;
                }
            }
        }
    }

    const invH = 1 / spanH;
    for (let x = 0; x < width; x += 1) {
        ex[x] *= invH;
        colChroma[x] *= invH;
        colActivity[x] *= invH;
    }

    return {
        width,
        height,
        ex,
        ey,
        colChroma,
        rowChroma,
        colActivity,
        rowActivity,
        exPrefix: buildPrefixSum(ex),
        colChromaPrefix: buildPrefixSum(colChroma),
        colActivityPrefix: buildPrefixSum(colActivity),
    };
};

const buildHorizontalProfileInRange = (
    imageData: ImageDataLike,
    xStart: number,
    xEnd: number,
    alphaThreshold: number,
): HorizontalBandProfile => {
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

    return {
        ey,
        rowChroma,
        rowActivity,
        eyPrefix: buildPrefixSum(ey),
        rowChromaPrefix: buildPrefixSum(rowChroma),
        rowActivityPrefix: buildPrefixSum(rowActivity),
    };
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
        if (doubleLag <= maxLag) {
            score += 0.5 * rawCorr[doubleLag];
        } else if (doubleLag < n - 2) {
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

const sampleMidpointEdge = (
    profile: Float32Array,
    start: number,
    cellSize: number,
    count: number,
): number => {
    const n = profile.length;
    let sum = 0;
    let samples = 0;
    for (let k = 0; k < count; k += 1) {
        const mid = start + (k + 0.5) * cellSize;
        if (mid >= 1 && mid <= n - 1) {
            sum += sampleBoundaryEdge(profile, mid, cellSize);
            samples += 1;
        }
    }
    return samples > 0 ? sum / samples : 0;
};

const sampleInteriorNoise = (
    prefix: Float64Array,
    length: number,
    start: number,
    cellSize: number,
    count: number,
): number => {
    let sum = 0;
    let samples = 0;

    for (let k = 0; k < count; k += 1) {
        const cellStart = start + k * cellSize;
        const from = Math.max(1, Math.ceil(cellStart + cellSize * 0.25));
        const to = Math.min(length - 1, Math.floor(cellStart + cellSize * 0.75));
        if (to >= from) {
            sum += prefix[to + 1] - prefix[from];
            samples += to - from + 1;
        }
    }

    return samples > 0 ? sum / samples : 0;
};

const meanSlicePrefix = (prefix: Float64Array, length: number, from: number, to: number): number => {
    const s = Math.max(0, Math.floor(from));
    const e = Math.min(length, Math.ceil(to));
    if (e <= s) return 0;
    return (prefix[e] - prefix[s]) / (e - s);
};

const computeSideOverTrimPenalty = (
    chromaPrefix: Float64Array,
    actPrefix: Float64Array,
    length: number,
    trimStart: number,
    trimEnd: number,
    adjacentStart: number,
    adjacentEnd: number,
    cellSize: number,
    boardActivity: number,
    minActTrimRatio: number,
    actWeight: number,
    actBoardRatio: number,
    actFloor: number,
): number => {
    const trimWidth = trimEnd - trimStart;
    if (trimWidth < 0.35 * cellSize) {
        return 0;
    }

    const trimCells = trimWidth / cellSize;
    let penalty = 0;

    // Adjacent 1-cell band touching the candidate edge guards against slicing off a real board column/row
    const adjChroma = meanSlicePrefix(chromaPrefix, length, adjacentStart, adjacentEnd);
    const adjAct = meanSlicePrefix(actPrefix, length, adjacentStart, adjacentEnd);
    const adjWeightCells = Math.min(1.5, trimCells);

    // Ignore completely flat wide single-color margins (e.g. solid colored background/padding with ~0 activity)
    // while still guarding against trimming off a single solid-colored board column/row.
    if (adjChroma > 0.04 && (adjAct > 0.25 || trimCells < 1.25)) {
        penalty += adjChroma * 120 * adjWeightCells;
    }
    if (trimWidth >= minActTrimRatio * cellSize && boardActivity > 0.8) {
        if (adjAct > Math.max(actFloor, boardActivity * actBoardRatio)) {
            penalty += (adjAct / Math.max(boardActivity, 1)) * actWeight * adjWeightCells;
        }
    }

    // Far region beyond the adjacent 1-cell band: attenuate strongly when separated by an empty gap
    // so nearby HUD elements (e.g. HOLD / NEXT / score headers) in wider crops do not drag the grid outward.
    const farSpan = trimWidth - (adjacentEnd - adjacentStart);
    if (farSpan >= 0.35 * cellSize) {
        const farStart = adjacentStart > trimStart ? trimStart : adjacentEnd;
        const farEnd = adjacentStart > trimStart ? adjacentStart : trimEnd;
        const farChroma = meanSlicePrefix(chromaPrefix, length, farStart, farEnd);
        const farAct = meanSlicePrefix(actPrefix, length, farStart, farEnd);
        const hasGap = adjChroma <= 0.03 && adjAct <= Math.max(actFloor * 0.85, boardActivity * (actBoardRatio * 0.75));
        const farFactor = hasGap ? 0.08 : 0.75;
        const farCells = Math.min(1.5, farSpan / cellSize);

        if (farChroma > 0.04 && farAct > 0.25) {
            penalty += farChroma * 120 * farCells * farFactor;
        }
        if (!hasGap && boardActivity > 0.8 && farAct > Math.max(actFloor, boardActivity * actBoardRatio)) {
            penalty += (farAct / Math.max(boardActivity, 1)) * actWeight * farCells * farFactor;
        }
    }

    return penalty;
};

const scoreHorizontal = (
    profile: GridProfile,
    x0: number,
    cw: number,
    periodPeaks: PeriodPeak[],
): number => {
    const { width, ex, exPrefix, colChromaPrefix, colActivityPrefix } = profile;
    const xEnd = x0 + COLS * cw;
    if (cw < MIN_CELL_SIZE || x0 < -0.5 || xEnd > width + 0.5) {
        return -1e9;
    }

    let innerSum = 0;
    let activeInner = 0;
    const interiorNoise = sampleInteriorNoise(exPrefix, width, x0, cw, COLS);
    const activeThresh = Math.max(1.5, interiorNoise * 1.25);
    for (let k = 1; k < COLS; k += 1) {
        const e = sampleBoundaryEdge(ex, x0 + k * cw, cw);
        innerSum += e;
        if (e >= activeThresh) {
            activeInner += 1;
        }
    }
    const innerMean = innerSum / (COLS - 1);

    // Cap outer edge to prevent trimming off a real column just to land on a stronger interior edge
    const outerCap = innerMean * 1.05;
    const leftEdge = x0 <= 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ex, x0, cw));
    const rightEdge = xEnd >= width - 1 ? innerMean : Math.min(outerCap, sampleBoundaryEdge(ex, xEnd, cw));
    const outerMean = (leftEdge + rightEdge) * 0.5;

    // Penalize strong edges at cell midpoints (catches 2x cellWidth harmonics spanning into margins)
    const midpointEdge = sampleMidpointEdge(ex, x0, cw, COLS);
    let score = (0.82 * innerMean + 0.18 * outerMean) - 0.65 * interiorNoise - 0.55 * midpointEdge;

    // Coverage factor: discourage candidates that stretch across empty margins so only a few boundaries fire
    if (activeInner < 4 && (x0 > 2 || xEnd < width - 2)) {
        score *= 0.55 + 0.1 * activeInner;
    }

    // Penalize outer columns that extend needlessly into flat margins outside the board
    if (x0 > 2 && leftEdge < Math.max(2.0, innerMean * 0.25)) {
        const firstColChroma = meanSlicePrefix(colChromaPrefix, width, x0 + 2, x0 + cw - 2);
        const firstColAct = meanSlicePrefix(colActivityPrefix, width, x0 + 2, x0 + cw - 2);
        if (firstColChroma < 0.01 && firstColAct < 0.8) {
            score -= Math.max(3.5, innerMean * 0.35);
        }
    }
    if (xEnd < width - 2 && rightEdge < Math.max(2.0, innerMean * 0.25)) {
        const lastColChroma = meanSlicePrefix(colChromaPrefix, width, xEnd - cw + 2, xEnd - 2);
        const lastColAct = meanSlicePrefix(colActivityPrefix, width, xEnd - cw + 2, xEnd - 2);
        if (lastColChroma < 0.01 && lastColAct < 0.8) {
            score -= Math.max(3.5, innerMean * 0.35);
        }
    }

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

    // Over-trim penalty (chromatic blocks OR structured non-chromatic columns like gray garbage),
    // distinguishing adjacent board columns from distant HUD elements separated by a margin gap.
    const leftTrim = Math.max(0, x0);
    const rightTrim = Math.max(0, width - xEnd);
    const boardActivity = meanSlicePrefix(colActivityPrefix, width, x0, xEnd);
    score -= computeSideOverTrimPenalty(
        colChromaPrefix,
        colActivityPrefix,
        width,
        0,
        leftTrim,
        Math.max(0, leftTrim - cw),
        Math.max(0, leftTrim - 2),
        cw,
        boardActivity,
        0.65,
        20,
        0.35,
        1.5,
    );
    score -= computeSideOverTrimPenalty(
        colChromaPrefix,
        colActivityPrefix,
        width,
        xEnd,
        width,
        Math.min(width, xEnd + 2),
        Math.min(width, xEnd + cw),
        cw,
        boardActivity,
        0.65,
        20,
        0.35,
        1.5,
    );

    // Gentle preference against needless shrinking (capped so wide margins up to 40% are not penalized)
    score -= Math.min(0.25, (leftTrim + rightTrim) / width) * 2.5;
    return score;
};

const mergePeriodPeaks = (a: PeriodPeak[], b: PeriodPeak[]): PeriodPeak[] => {
    const merged: PeriodPeak[] = [];
    for (const peak of [...a, ...b]) {
        const existing = merged.find(p => Math.abs(p.lag - peak.lag) / Math.max(1, p.lag) < 0.04);
        if (existing) {
            if (peak.confidence > existing.confidence) {
                existing.lag = peak.lag;
                existing.confidence = peak.confidence;
            }
        } else {
            merged.push({ ...peak });
        }
    }
    merged.sort((p1, p2) => p2.confidence - p1.confidence);
    return merged.slice(0, 6);
};

const searchHorizontalCandidates = (
    profile: GridProfile,
    centerProfile: GridProfile,
    periodPeaks: PeriodPeak[],
): HorizontalCandidate[] => {
    const { width, ex, colChroma, colActivity } = profile;
    const maxTrimX = Math.floor(width * MAX_TRIM_RATIO);
    const minBoardWidth = Math.max(COLS * MIN_CELL_SIZE, width * MIN_BOARD_WIDTH_RATIO);

    const leftSet = new Set<number>([0]);
    const rightSet = new Set<number>([width]);

    for (const idx of findLocalMaxima(ex, 1, maxTrimX, 12)) {
        leftSet.add(idx);
    }
    for (const idx of findLocalMaxima(ex, width - maxTrimX, width - 1, 12)) {
        rightSet.add(idx);
    }
    for (const idx of findLocalMaxima(centerProfile.ex, 1, maxTrimX, 12)) {
        leftSet.add(idx);
    }
    for (const idx of findLocalMaxima(centerProfile.ex, width - maxTrimX, width - 1, 12)) {
        rightSet.add(idx);
    }

    const addContentEdges = (chromaArr: Float32Array, actArr: Float32Array) => {
        let maxAct = 0;
        for (let x = 0; x < width; x += 1) {
            if (actArr[x] > maxAct) maxAct = actArr[x];
        }
        const actThresh = Math.max(1.2, maxAct * 0.12);

        for (let x = 0; x <= maxTrimX; x += 1) {
            if (chromaArr[x] > 0.04) {
                leftSet.add(x);
                if (x > 0) leftSet.add(x - 1);
                break;
            }
        }
        for (let x = width - 1; x >= width - maxTrimX; x -= 1) {
            if (chromaArr[x] > 0.04) {
                rightSet.add(x + 1);
                rightSet.add(x);
                break;
            }
        }
        for (let x = 0; x <= maxTrimX; x += 1) {
            if (actArr[x] > actThresh) {
                leftSet.add(x);
                if (x > 0) leftSet.add(x - 1);
                break;
            }
        }
        for (let x = width - 1; x >= width - maxTrimX; x -= 1) {
            if (actArr[x] > actThresh) {
                rightSet.add(x + 1);
                rightSet.add(x);
                break;
            }
        }
    };

    addContentEdges(colChroma, colActivity);
    addContentEdges(centerProfile.colChroma, centerProfile.colActivity);

    // Coarse grid sampling across trim bands
    const step = Math.max(1, Math.floor(maxTrimX / 10));
    for (let x = 0; x <= maxTrimX; x += step) {
        leftSet.add(x);
        rightSet.add(width - x);
    }

    const lefts = Array.from(leftSet);
    const rights = Array.from(rightSet);

    const evaluatedFull = new Map<number, HorizontalCandidate>();
    const evaluatedCenter = new Map<number, HorizontalCandidate>();
    const consider = (x0: number, cw: number) => {
        const boardWidth = COLS * cw;
        if (cw < MIN_CELL_SIZE || boardWidth < minBoardWidth) return;
        const xEnd = x0 + boardWidth;
        if (x0 < 0 || xEnd > width + 0.5) return;
        if (x0 > maxTrimX + 1 || width - xEnd > maxTrimX + 1) return;
        const key = Math.round(x0 * 2) * 65536 + Math.round(cw * 4);
        if (evaluatedFull.has(key)) return;
        evaluatedFull.set(key, { x0, cw, score: scoreHorizontal(profile, x0, cw, periodPeaks) });
        evaluatedCenter.set(key, { x0, cw, score: scoreHorizontal(centerProfile, x0, cw, periodPeaks) });
    };

    for (const l of lefts) {
        for (const r of rights) {
            if (r - l < minBoardWidth) continue;
            consider(l, (r - l) / COLS);
        }
    }

    // Autocorrelation-anchored candidates
    for (const peak of periodPeaks.slice(0, 4)) {
        const span = peak.lag * COLS;
        if (span > width + 0.5 || span < minBoardWidth) continue;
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

    const rankedFull = Array.from(evaluatedFull.values()).sort((a, b) => b.score - a.score);
    const rankedCenter = Array.from(evaluatedCenter.values()).sort((a, b) => b.score - a.score);

    // Keep diverse top candidates from both full-height and center-band profiles
    const diverse: { cand: HorizontalCandidate; targetProfile: GridProfile }[] = [];
    const addDiverse = (ranked: HorizontalCandidate[], targetProfile: GridProfile, limit: number) => {
        let added = 0;
        for (const cand of ranked) {
            const duplicate = diverse.some(
                d => Math.abs(d.cand.x0 - cand.x0) < 1.5 && Math.abs(d.cand.cw - cand.cw) < 0.4,
            );
            if (!duplicate) {
                diverse.push({ cand, targetProfile });
                added += 1;
                if (added >= limit) break;
            }
        }
    };
    addDiverse(rankedFull, profile, 4);
    addDiverse(rankedCenter, centerProfile, 3);

    // Local subpixel refinement
    const refined: HorizontalCandidate[] = diverse.map(({ cand, targetProfile }) => {
        let best = cand;
        for (let dx = -2; dx <= 2; dx += 0.5) {
            const x0 = cand.x0 + dx;
            if (x0 < 0) continue;
            for (let dc = -0.4; dc <= 0.401; dc += 0.1) {
                const cw = cand.cw + dc;
                if (cw < MIN_CELL_SIZE || COLS * cw < minBoardWidth || x0 + COLS * cw > width + 0.5) continue;
                const score = scoreHorizontal(targetProfile, x0, cw, periodPeaks);
                if (score > best.score) {
                    best = { x0, cw, score };
                }
            }
        }
        return {
            x0: best.x0,
            cw: best.cw,
            score: scoreHorizontal(profile, best.x0, best.cw, periodPeaks),
        };
    });

    refined.sort((a, b) => b.score - a.score);
    const uniqueRefined: HorizontalCandidate[] = [];
    for (const cand of refined) {
        const duplicate = uniqueRefined.some(
            u => Math.abs(u.x0 - cand.x0) < 1.2 && Math.abs(u.cw - cand.cw) < 0.35,
        );
        if (!duplicate) {
            uniqueRefined.push(cand);
            if (uniqueRefined.length >= 4) break;
        }
    }
    return uniqueRefined;
};

const resolveRowsFromBottom = (
    bottom: number,
    ch: number,
    topLimit: number,
    height: number,
    rowChromaPrefix?: Float64Array,
    rowActivityPrefix?: Float64Array,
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
            const topChroma = rowChromaPrefix ? meanSlicePrefix(rowChromaPrefix, height, 0, visibleTop) : 0;
            const topAct = rowActivityPrefix
                ? meanSlicePrefix(rowActivityPrefix, height, 0, Math.max(1, visibleTop - 1))
                : 0;
            if (topChroma > 0.02 || topAct > 1.2) {
                rows = fullRows + 1;
            }
        }
    }

    const y0 = bottom - rows * ch;
    return { rows, y0 };
};

const scoreVertical = (
    band: HorizontalBandProfile,
    height: number,
    cw: number,
    bottom: number,
    ch: number,
    rows: number,
    y0: number,
    periodPeaksY: PeriodPeak[],
): number => {
    const { ey, eyPrefix, rowChromaPrefix, rowActivityPrefix } = band;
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
    // Normalize inner boundary strength against the natural row capacity (up to MAX_ROWS) when
    // trimming empty top rows, preventing artificial mean inflation from slicing off blank upper rows.
    const rawInnerMean = innerCount > 0 ? innerSum / innerCount : 0;
    const maxCapRows = Math.min(MAX_ROWS, Math.max(rows, Math.floor(height / ch)));
    const normDenom = y0 > ch * 0.5
        ? Math.max(1, Math.max(innerCount, Math.min(maxCapRows - 1, rows + 6)))
        : Math.max(1, innerCount);
    const innerMean = 0.45 * rawInnerMean + 0.55 * (innerSum / normDenom);

    // Cap outer edges so chopping off a real row onto a strong interior edge never gains score
    const outerCap = rawInnerMean * 1.05;
    const topEdgeRaw = sampleBoundaryEdge(ey, y0, ch);
    const bottomEdgeRaw = sampleBoundaryEdge(ey, bottom, ch);
    const topEdge = y0 <= 1 ? rawInnerMean : Math.min(outerCap, topEdgeRaw);
    const bottomEdge = bottom >= height - 1 ? rawInnerMean : Math.min(outerCap, bottomEdgeRaw);
    const outerMean = (topEdge + bottomEdge) * 0.5;

    const interiorNoise = sampleInteriorNoise(eyPrefix, height, y0, ch, rows);
    let score = (0.82 * innerMean + 0.18 * outerMean) - 0.85 * interiorNoise;

    // Penalize extending the bottom edge into a flat margin below the true board floor
    if (bottom < height - 2 && bottomEdgeRaw < Math.max(2.0, rawInnerMean * 0.25)) {
        const lastRowChroma = meanSlicePrefix(rowChromaPrefix, height, bottom - ch + 2, bottom - 2);
        const lastRowAct = meanSlicePrefix(rowActivityPrefix, height, bottom - ch + 2, bottom - 2);
        if (lastRowChroma < 0.02 && (lastRowAct < 0.8 || bottomEdgeRaw < 1.5)) {
            score -= Math.max(6.0, rawInnerMean * 0.65);
        }
    }

    // Penalize extending the top edge into a flat margin when a stronger board boundary lies just inside
    if (y0 > 2 && topEdgeRaw < Math.max(2.0, rawInnerMean * 0.20)) {
        const firstRowChroma = meanSlicePrefix(rowChromaPrefix, height, y0 + 2, y0 + ch - 2);
        const firstRowAct = meanSlicePrefix(rowActivityPrefix, height, y0 + 2, y0 + ch - 2);
        if (firstRowChroma < 0.01 && firstRowAct < 0.8) {
            score -= Math.max(2.5, rawInnerMean * 0.25);
        }
    }

    // Strong preference for square cells (ch ≈ cw)
    const sqDiff = Math.abs(aspect - 1.0);
    score -= sqDiff * Math.max(25, rawInnerMean * 1.4);

    // Autocorrelation Y match bonus
    let periodBonus = 0;
    for (const peak of periodPeaksY) {
        if (peak.confidence <= 0.1) continue;
        const relErr = Math.abs(ch - peak.lag) / peak.lag;
        if (relErr <= 0.06) {
            const match = (1 - relErr / 0.06) * peak.confidence;
            periodBonus = Math.max(periodBonus, match * Math.max(3, rawInnerMean * 0.35));
        }
    }
    score += periodBonus;

    const boardAct = meanSlicePrefix(rowActivityPrefix, height, Math.max(0, y0), bottom);

    // Bottom over-trim penalty (chromatic blocks OR structured rows such as gray/white garbage)
    const bottomTrim = Math.max(0, height - bottom);
    score -= computeSideOverTrimPenalty(
        rowChromaPrefix,
        rowActivityPrefix,
        height,
        bottom,
        height,
        Math.min(height, bottom + 2),
        Math.min(height, bottom + ch),
        ch,
        boardAct,
        0.60,
        25,
        0.25,
        1.2,
    );

    // Top over-trim penalty ONLY when trimming more than a partial row (>= 0.55 * ch)
    if (y0 >= 0.55 * ch) {
        score -= computeSideOverTrimPenalty(
            rowChromaPrefix,
            rowActivityPrefix,
            height,
            0,
            y0,
            Math.max(0, y0 - ch),
            Math.max(0, y0 - 2),
            ch,
            boardAct,
            0.70,
            18,
            0.12,
            0.8,
        );
    }

    // Gentle trim regularization (capped so wide margins up to 40% are not penalized)
    score -= Math.min(0.25, (bottomTrim + Math.max(0, y0)) / height) * 4.0;
    return score;
};

const searchVerticalForHorizontal = (
    imageData: ImageDataLike,
    horiz: HorizontalCandidate,
    alphaThreshold: number,
): VerticalCandidate | null => {
    const { height } = imageData;
    const { x0, cw } = horiz;
    const band = buildHorizontalProfileInRange(
        imageData, x0, x0 + COLS * cw, alphaThreshold,
    );
    const { ey, rowChroma, rowActivity, rowChromaPrefix, rowActivityPrefix } = band;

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

    let maxRowAct = 0;
    for (let y = 0; y < height; y += 1) {
        if (rowActivity[y] > maxRowAct) maxRowAct = rowActivity[y];
    }
    const rowActThresh = Math.max(1.2, maxRowAct * 0.12);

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
    for (let y = height - 1; y >= height - maxTrimY; y -= 1) {
        if (rowActivity[y] > rowActThresh) {
            bottomSet.add(y + 1);
            bottomSet.add(y);
            break;
        }
    }
    for (let y = 0; y <= maxTrimY; y += 1) {
        if (rowActivity[y] > rowActThresh) {
            topSet.add(y);
            if (y > 0) topSet.add(y - 1);
            break;
        }
    }

    const stepY = Math.max(1, Math.floor(maxTrimY / 10));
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
        const resolved = resolveRowsFromBottom(bottom, ch, topLimit, height, rowChromaPrefix, rowActivityPrefix);
        if (!resolved) return;
        const score = scoreVertical(
            band, height, cw, bottom, ch, resolved.rows, resolved.y0, periodPeaksY,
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
                    band, height, cw, bottom, ch, r, top, periodPeaksY,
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
                const resolved = resolveRowsFromBottom(bottom, ch, 0, height, rowChromaPrefix, rowActivityPrefix);
                if (!resolved) continue;
                const score = scoreVertical(
                    band, height, cw, bottom, ch, resolved.rows, resolved.y0, periodPeaksY,
                );
                if (score > refined.score) {
                    refined = { bottom, ch, score, y0: resolved.y0, rows: resolved.rows };
                }
            } else {
                const y0 = bottom - seed.rows * ch;
                if (y0 < -0.5) continue;
                const score = scoreVertical(
                    band, height, cw, bottom, ch, seed.rows, y0, periodPeaksY,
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
    const exBoardPrefix = buildPrefixSum(exBoard);
    const eyBoardPrefix = buildPrefixSum(eyBoard);
    const interiorX = sampleInteriorNoise(exBoardPrefix, width, x0, cellWidth, COLS);
    const interiorY = sampleInteriorNoise(eyBoardPrefix, height, y0, cellHeight, rows);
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
        const desiredScale = Math.ceil(Math.max(width / MAX_DETECT_WIDTH, height / MAX_DETECT_HEIGHT));
        const maxSafeScale = Math.max(1, Math.floor(width / MIN_DOWNSAMPLED_WIDTH));
        scale = Math.max(1, Math.min(desiredScale, maxSafeScale));
        if (scale > 1) {
            workImage = downsampleImageData(imageData, scale);
        }
    }

    const profile = buildProfiles(workImage, alphaThreshold);
    const centerY0 = Math.floor(workImage.height * 0.25);
    const centerY1 = Math.max(centerY0 + 1, Math.ceil(workImage.height * 0.75));
    const centerProfile = buildVerticalProfileInRange(workImage, centerY0, centerY1, alphaThreshold);

    const minLagX = Math.max(MIN_CELL_SIZE, Math.floor(workImage.width / 42));
    const maxLagX = Math.min(Math.ceil(workImage.width / 9.5), Math.floor(workImage.width / 2));
    const fullPeaksX = estimateAutocorrelationPeaks(profile.ex, minLagX, maxLagX);
    const centerPeaksX = estimateAutocorrelationPeaks(centerProfile.ex, minLagX, maxLagX);
    const periodPeaksX = mergePeriodPeaks(fullPeaksX, centerPeaksX);

    const horizontalCandidates = searchHorizontalCandidates(profile, centerProfile, periodPeaksX);
    if (horizontalCandidates.length === 0) {
        return null;
    }

    let bestPair: {
        origHoriz: HorizontalCandidate;
        horiz: HorizontalCandidate;
        vert: VerticalCandidate;
        totalScore: number;
    } | null = null;
    const minBoardWidth = Math.max(COLS * MIN_CELL_SIZE, workImage.width * MIN_BOARD_WIDTH_RATIO);

    for (const horiz of horizontalCandidates) {
        const vert = searchVerticalForHorizontal(workImage, horiz, alphaThreshold);
        if (vert === null) continue;

        // Re-evaluate horizontal alignment strictly inside the detected vertical board band
        // so large top/bottom margins or HUD headers do not dilute the horizontal score.
        const boardBandProfile = buildVerticalProfileInRange(
            workImage,
            Math.max(0, vert.y0),
            vert.bottom,
            alphaThreshold,
        );
        const bandPeaksX = mergePeriodPeaks(
            estimateAutocorrelationPeaks(boardBandProfile.ex, minLagX, maxLagX),
            periodPeaksX,
        );
        let refinedHoriz: HorizontalCandidate = {
            x0: horiz.x0,
            cw: horiz.cw,
            score: scoreHorizontal(boardBandProfile, horiz.x0, horiz.cw, bandPeaksX),
        };
        for (let dx = -1.5; dx <= 1.5; dx += 0.5) {
            const x0 = horiz.x0 + dx;
            if (x0 < 0) continue;
            for (let dc = -0.3; dc <= 0.301; dc += 0.1) {
                const cw = horiz.cw + dc;
                if (cw < MIN_CELL_SIZE || COLS * cw < minBoardWidth || x0 + COLS * cw > workImage.width + 0.5) continue;
                const s = scoreHorizontal(boardBandProfile, x0, cw, bandPeaksX);
                if (s > refinedHoriz.score) {
                    refinedHoriz = { x0, cw, score: s };
                }
            }
        }

        const totalScore = 0.35 * horiz.score + 0.65 * refinedHoriz.score + vert.score;
        if (bestPair === null || totalScore > bestPair.totalScore) {
            bestPair = { vert, totalScore, origHoriz: horiz, horiz: refinedHoriz };
        }
    }

    if (bestPair === null) {
        return null;
    }

    // Re-align vertical fit once with the final refined horizontal grid if horizontal shifted slightly
    if (Math.abs(bestPair.horiz.x0 - bestPair.origHoriz.x0) > 1e-6
        || Math.abs(bestPair.horiz.cw - bestPair.origHoriz.cw) > 1e-6) {
        const finalVert = searchVerticalForHorizontal(workImage, bestPair.horiz, alphaThreshold);
        if (finalVert !== null) {
            bestPair = { ...bestPair, vert: finalVert };
        }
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
