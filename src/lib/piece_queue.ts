import { buildQueueComment, parseQueueStateComment } from './cold_clear/queueParser';
import { Piece } from './enums';

export const PIECE_QUEUE_ORDER: Piece[] = [Piece.I, Piece.O, Piece.T, Piece.L, Piece.J, Piece.S, Piece.Z];

export const PIECE_QUEUE_TO_CHAR: Record<number, string> = {
    [Piece.I]: 'I',
    [Piece.O]: 'O',
    [Piece.T]: 'T',
    [Piece.L]: 'L',
    [Piece.J]: 'J',
    [Piece.S]: 'S',
    [Piece.Z]: 'Z',
};

const CHAR_TO_PIECE: Record<string, Piece> = {
    I: Piece.I,
    O: Piece.O,
    T: Piece.T,
    L: Piece.L,
    J: Piece.J,
    S: Piece.S,
    Z: Piece.Z,
};

export interface ParsedFlexibleQueueInput {
    hold: Piece | null;
    current: Piece | null;
    queue: Piece[];
    /** Present only when the pasted text explicitly carried b2b/combo metadata. */
    b2bLevel?: number;
    combo?: number;
    /** Trailing quiz section (including leading `;`), or `''` when cleared. */
    suffix?: string;
    /** True when explicit queue syntax (`#Q=`, `[H](C)N`, `H:N`, or metadata) was used. */
    structured: boolean;
}

// Whole-string `#Q=[H](C)NEXT` allowing whitespace/commas inside the piece list.
const FULL_QUIZ_REGEX = /^#Q=\s*\[\s*([IOTLJSZ]?)\s*\]\s*\(\s*([IOTLJSZ]?)\s*\)([IOTLJSZ,\s]*)(;[\s\S]*)?$/i;
// Embedded `#Q=[H](C)NEXT` inside surrounding text; rejects trailing alphanumerics like `#Q=[](T)IOXL`.
const EMBEDDED_QUIZ_REGEX = /#Q=\[([IOTLJSZ]?)\]\(([IOTLJSZ]?)\)([IOTLJSZ]*)(;[^\s]*)?(?![A-Za-z0-9])/i;
// Shorthand without `#Q=` prefix: `[H](C)NEXT`.
const BRACKET_SHORTHAND_REGEX = /^\[\s*([IOTLJSZ]?)\s*\]\s*\(\s*([IOTLJSZ]?)\s*\)([IOTLJSZ,\s]*)(;[\s\S]*)?$/i;
// Legacy `H:NEXT` notation with optional whitespace/commas.
const COLON_SHORTHAND_REGEX = /^([IOTLJSZ])\s*:\s*([IOTLJSZ,\s]*)$/i;

const parsePiecesLoose = (raw: string): Piece[] | null => {
    const cleaned = raw.replace(/[\s,]+/g, '');
    if (cleaned.length === 0) {
        return [];
    }
    const parsed: Piece[] = [];
    for (const char of cleaned.toUpperCase()) {
        const piece = CHAR_TO_PIECE[char];
        if (piece === undefined) {
            return null;
        }
        parsed.push(piece);
    }
    return parsed;
};

const toPieceOrNull = (char: string | undefined): Piece | null => {
    if (!char) {
        return null;
    }
    return CHAR_TO_PIECE[char.toUpperCase()] ?? null;
};

export const pieceQueueToText = (queue: Piece[]): string => {
    return queue.map(piece => PIECE_QUEUE_TO_CHAR[piece]).join('');
};

export const pieceQueuePieceToChar = (piece: Piece): string => PIECE_QUEUE_TO_CHAR[piece] ?? '';

export const formatQuizQueueText = (
    hold: Piece | null,
    current: Piece | null,
    queue: Piece[],
    suffix: string = '',
): string => {
    return buildQueueComment(hold, current, queue, suffix);
};

export const parsePieceQueueText = (text: string): Piece[] | null => {
    return parsePiecesLoose(text);
};

export const parsePieceHoldText = (text: string): Piece | null | undefined => {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
        return null;
    }
    if (trimmed.length !== 1) {
        return undefined;
    }
    return CHAR_TO_PIECE[trimmed.toUpperCase()];
};

const parseQuizMatch = (match: RegExpExecArray): ParsedFlexibleQueueInput | null => {
    const [, holdChar, currentChar, queueRaw, suffixRaw] = match;
    const queue = parsePiecesLoose(queueRaw);
    if (queue === null) {
        return null;
    }
    const suffix = suffixRaw !== undefined ? suffixRaw.trim() : '';
    return {
        queue,
        suffix,
        hold: toPieceOrNull(holdChar),
        current: toPieceOrNull(currentChar),
        structured: true,
    };
};

/**
 * Parses an explicit `#Q=[...](...)...` quiz queue (including app metadata such as
 * `b2b=2 combo=1 | #Q=...` or `#Q=...` embedded inside copied messages).
 * Suitable for zero-modal paste where arbitrary text must not be misread as a queue.
 */
export const parseExplicitQuizQueueInput = (text: string): ParsedFlexibleQueueInput | null => {
    const trimmed = text.trim();
    if (trimmed.length === 0 || !/#Q=/i.test(trimmed)) {
        return null;
    }

    // Check full app queue-state comments first (e.g. `score=1.20 | b2b=2 combo=1 | #Q=[T](J)IOLSTZ`).
    const lines = trimmed.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 0);
    for (const line of lines) {
        if (!/#Q=/i.test(line)) {
            continue;
        }
        const stateParsed = parseQueueStateComment(line);
        if (stateParsed !== null) {
            const hasChainMetadata = /\b(?:b2b|combo)=/.test(line);
            return {
                hold: stateParsed.hold,
                current: stateParsed.current,
                queue: stateParsed.queue,
                suffix: stateParsed.suffix ?? '',
                ...(hasChainMetadata ? { b2bLevel: stateParsed.b2bLevel, combo: stateParsed.combo } : {}),
                structured: true,
            };
        }
    }

    // Whole-string `#Q=...` with tolerant spaces/commas inside NEXT.
    const fullMatch = FULL_QUIZ_REGEX.exec(trimmed);
    if (fullMatch) {
        return parseQuizMatch(fullMatch);
    }

    // Embedded `#Q=...` inside surrounding text (e.g. Discord/X post or sfinder output).
    const embeddedMatch = EMBEDDED_QUIZ_REGEX.exec(trimmed);
    if (embeddedMatch) {
        return parseQuizMatch(embeddedMatch);
    }

    return null;
};

/**
 * Parses any structured queue syntax (`#Q=...`, `[H](C)NEXT`, `H:NEXT`, or metadata + `#Q=`).
 * Used by Smart Paste in the 3-slot inputs so bare piece lists like `IOLSTZ` stay scoped to NEXT.
 */
export const parseStructuredQueueInput = (text: string): ParsedFlexibleQueueInput | null => {
    const explicit = parseExplicitQuizQueueInput(text);
    if (explicit !== null) {
        return explicit;
    }

    const trimmed = text.trim();
    if (trimmed.length === 0) {
        return null;
    }

    const bracketMatch = BRACKET_SHORTHAND_REGEX.exec(trimmed);
    if (bracketMatch) {
        return parseQuizMatch(bracketMatch);
    }

    const colonMatch = COLON_SHORTHAND_REGEX.exec(trimmed);
    if (colonMatch) {
        const [, holdChar, queueRaw] = colonMatch;
        const queue = parsePiecesLoose(queueRaw);
        if (queue === null) {
            return null;
        }
        return {
            queue,
            hold: toPieceOrNull(holdChar),
            current: null,
            suffix: '',
            structured: true,
        };
    }

    return null;
};

/**
 * Parses either structured queue syntax or a bare piece sequence (first piece -> current, rest -> next).
 * Empty text clears the queue.
 */
export const parseFlexibleQueueInput = (text: string): ParsedFlexibleQueueInput | null => {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
        return {
            hold: null,
            current: null,
            queue: [],
            suffix: '',
            structured: false,
        };
    }

    const structured = parseStructuredQueueInput(trimmed);
    if (structured !== null) {
        return structured;
    }

    const pieces = parsePiecesLoose(trimmed);
    if (pieces === null) {
        return null;
    }

    return {
        hold: null,
        current: pieces.length > 0 ? pieces[0] : null,
        queue: pieces.slice(1),
        suffix: '',
        structured: false,
    };
};

export const hasAnyQueuePiece = (parsed: Pick<ParsedFlexibleQueueInput, 'hold' | 'current' | 'queue'>): boolean => (
    parsed.hold !== null || parsed.current !== null || parsed.queue.length > 0
);
