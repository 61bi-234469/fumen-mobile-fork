import { Piece } from '../enums';
import {
    ParsedFlexibleQueueInput, parseFlexibleQueueInput, parseStructuredQueueInput, PIECE_QUEUE_ORDER,
} from '../piece_queue';
import { pcFinderPieceOf } from './types';

export type PcFinderPatternElement =
    | { type: 'pieces'; pieces: Piece[] }
    | { type: 'bag'; set: Piece[]; count: number };

export type ParsedPcFinderInput =
    | { kind: 'page' }
    | { kind: 'fixed'; hold: Piece | null; holdFromInput: boolean; draws: Piece[] }
    | { kind: 'pattern'; pattern: string; elements: PcFinderPatternElement[] }
    | { kind: 'error'; position: number };

// `next` always points at a non-space character or at the end of the text
type Parsed<T> = { value: T; next: number } | { error: number };

const skipSpaces = (text: string, from: number): number => {
    let index = from;
    while (index < text.length && /\s/.test(text[index])) {
        index += 1;
    }
    return index;
};

// ASCII only: toUpperCase alone would also fold letters such as the dotless i
const pieceAt = (text: string, index: number): Piece | undefined => (
    /^[A-Za-z]$/.test(text[index] ?? '') ? pcFinderPieceOf(text[index]) : undefined
);

const parsePieces = (text: string, from: number): Parsed<PcFinderPatternElement> => {
    const pieces: Piece[] = [];
    let index = from;
    let piece = pieceAt(text, index);
    while (piece !== undefined) {
        pieces.push(piece);
        index = skipSpaces(text, index + 1);
        piece = pieceAt(text, index);
    }
    return { value: { pieces, type: 'pieces' }, next: index };
};

const parseListedSet = (text: string, from: number): Parsed<Piece[]> => {
    let index = skipSpaces(text, from + 1);
    const negated = text[index] === '^';
    if (negated) {
        index = skipSpaces(text, index + 1);
    }

    const listed: Piece[] = [];
    while (!(text[index] === ']' && listed.length > 0)) {
        const piece = pieceAt(text, index);
        if (piece === undefined || listed.includes(piece)) {
            return { error: Math.min(index, text.length) };
        }
        listed.push(piece);
        // Excluding the last remaining kind leaves nothing to draw
        if (negated && listed.length === PIECE_QUEUE_ORDER.length) {
            return { error: index };
        }
        index = skipSpaces(text, index + 1);
    }

    return {
        value: negated ? PIECE_QUEUE_ORDER.filter(piece => !listed.includes(piece)) : listed,
        next: skipSpaces(text, index + 1),
    };
};

const parseCount = (text: string, from: number, max: number): Parsed<number> => {
    let index = from;
    while (index < text.length && /^[0-9]$/.test(text[index])) {
        index += 1;
    }
    const digits = text.substring(from, index);
    const count = Number(digits);
    // A bad count is reported at its first digit; a leading zero is rejected along with 0
    if (digits === '' || digits[0] === '0' || count > max) {
        return { error: from };
    }
    return { value: count, next: skipSpaces(text, index) };
};

const parseBag = (text: string, from: number): Parsed<PcFinderPatternElement> => {
    const set: Parsed<Piece[]> = text[from] === '*'
        ? { value: PIECE_QUEUE_ORDER.slice(), next: skipSpaces(text, from + 1) }
        : parseListedSet(text, from);
    if ('error' in set) {
        return set;
    }

    const suffix = text[set.next];
    if (suffix === '!') {
        return {
            value: { type: 'bag', set: set.value, count: set.value.length },
            next: skipSpaces(text, set.next + 1),
        };
    }
    if (suffix === 'p' || suffix === 'P') {
        const count = parseCount(text, skipSpaces(text, set.next + 1), set.value.length);
        if ('error' in count) {
            return count;
        }
        return { value: { type: 'bag', set: set.value, count: count.value }, next: count.next };
    }
    return { value: { type: 'bag', set: set.value, count: 1 }, next: set.next };
};

const parseElement = (text: string, from: number): Parsed<PcFinderPatternElement> => {
    if (text[from] === '*' || text[from] === '[') {
        return parseBag(text, from);
    }
    if (pieceAt(text, from) !== undefined) {
        return parsePieces(text, from);
    }
    return { error: from };
};

/**
 * Parses the pattern grammar. The error is the 0-based index of the first bad character,
 * or the text length when the text ends where more is required.
 */
export const parsePcFinderPattern = (pattern: string): PcFinderPatternElement[] | { error: number } => {
    const elements: PcFinderPatternElement[] = [];
    let index = skipSpaces(pattern, 0);
    let expectsElement = true;
    while (expectsElement) {
        const element = parseElement(pattern, index);
        if ('error' in element) {
            return { error: element.error };
        }
        elements.push(element.value);
        index = element.next;

        expectsElement = pattern[index] === ',';
        if (expectsElement) {
            index = skipSpaces(pattern, index + 1);
        }
    }
    return index < pattern.length ? { error: index } : elements;
};

const drawsOf = (parsed: ParsedFlexibleQueueInput): Piece[] => (
    parsed.current !== null ? [parsed.current, ...parsed.queue] : parsed.queue.slice()
);

/** Decides how the queue text box is read: page queue, fixed queue, pattern, or a grammar error. */
export const parsePcFinderInput = (text: string): ParsedPcFinderInput => {
    if (text.trim().length === 0) {
        return { kind: 'page' };
    }

    const structured = parseStructuredQueueInput(text);
    if (structured !== null) {
        return { kind: 'fixed', hold: structured.hold, holdFromInput: true, draws: drawsOf(structured) };
    }

    // Structured forms are handled above, so anything accepted here is a bare piece list
    const bare = parseFlexibleQueueInput(text);
    if (bare !== null) {
        return { kind: 'fixed', hold: null, holdFromInput: false, draws: drawsOf(bare) };
    }

    const elements = parsePcFinderPattern(text);
    if (!Array.isArray(elements)) {
        return { kind: 'error', position: elements.error };
    }
    return { elements, kind: 'pattern', pattern: text.replace(/\s+/g, '').toUpperCase() };
};

/**
 * Reads the slots / quiz input, which is always one fixed queue. Its hold is part of the queue:
 * a queue without `[H]` starts with an empty hold rather than the HOLD option.
 */
export const parsePcFinderFixedInput = (text: string): ParsedPcFinderInput => {
    if (text.trim().length === 0) {
        return { kind: 'page' };
    }
    const parsed = parseFlexibleQueueInput(text);
    if (parsed === null) {
        return { kind: 'error', position: 0 };
    }
    return { kind: 'fixed', hold: parsed.hold, holdFromInput: true, draws: drawsOf(parsed) };
};

const elementLength = (element: PcFinderPatternElement): number => (
    element.type === 'pieces' ? element.pieces.length : element.count
);

export const patternDrawLength = (elements: PcFinderPatternElement[]): number => (
    elements.reduce((sum, element) => sum + elementLength(element), 0)
);

export const resolvePcFinderLength = (
    { pieceCount, useHold, hasHold }: { pieceCount: number; useHold: boolean; hasHold: boolean },
): { required: number; length: number } => {
    // Without hold the initial hold piece can never be placed, so it does not count
    const held = useHold && hasHold ? 1 : 0;
    return {
        required: Math.max(0, pieceCount - held),
        // With hold, one draw beyond the placed pieces still changes which piece can be skipped
        length: useHold ? pieceCount + 1 - held : pieceCount,
    };
};

// Cuts the pattern to its first `length` draws; the element that reaches the cut is shortened
const truncateElements = (elements: PcFinderPatternElement[], length: number): PcFinderPatternElement[] => {
    const result: PcFinderPatternElement[] = [];
    let remaining = length;
    for (const element of elements) {
        if (remaining <= 0) {
            break;
        }
        const taken = Math.min(elementLength(element), remaining);
        result.push(element.type === 'pieces'
            ? { type: 'pieces', pieces: element.pieces.slice(0, taken) }
            : { type: 'bag', set: element.set, count: taken });
        remaining -= taken;
    }
    return result;
};

/**
 * Number of distinct draw sequences within the first `length` draws, without expanding them.
 * Returns Infinity once the product is no longer an exact integer.
 */
export const countPcFinderPattern = (elements: PcFinderPatternElement[], length: number): number => {
    let total = 1;
    for (const element of truncateElements(elements, length)) {
        if (element.type === 'bag') {
            for (let taken = 0; taken < element.count; taken += 1) {
                total *= element.set.length - taken;
            }
            if (total > Number.MAX_SAFE_INTEGER) {
                return Infinity;
            }
        }
    }
    return total;
};

// Ordered draws of `count` pieces without repetition, lexicographic by position in `set`
const bagPermutations = (set: Piece[], count: number): Piece[][] => {
    const result: Piece[][] = [];
    const used = set.map(() => false);
    const drawn: Piece[] = [];
    const visit = () => {
        if (drawn.length === count) {
            result.push(drawn.slice());
            return;
        }
        for (let index = 0; index < set.length; index += 1) {
            if (!used[index]) {
                used[index] = true;
                drawn.push(set[index]);
                visit();
                drawn.pop();
                used[index] = false;
            }
        }
    };
    visit();
    return result;
};

/**
 * Every distinct draw sequence within the first `length` draws: the cartesian product of the
 * truncated elements with earlier elements varying slowest. Callers check the count first.
 */
export const expandPcFinderPattern = (elements: PcFinderPatternElement[], length: number): Piece[][] => {
    let sequences: Piece[][] = [[]];
    for (const element of truncateElements(elements, length)) {
        const options = element.type === 'pieces' ? [element.pieces] : bagPermutations(element.set, element.count);
        const next: Piece[][] = [];
        for (const prefix of sequences) {
            for (const option of options) {
                next.push(prefix.concat(option));
            }
        }
        sequences = next;
    }
    return sequences;
};
