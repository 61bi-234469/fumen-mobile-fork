// Queue notation shared by the SOLVE tools (AI, PC Finder, Cover).
// slots: HOLD / CURRENT / NEXT boxes, quiz: `#Q=[H](C)NEXT`, pattern: sfinder-style `*p7`.
import { Piece } from './enums';
import {
    formatQuizQueueText, ParsedFlexibleQueueInput, parseFlexibleQueueInput, parseStructuredQueueInput,
} from './piece_queue';
import { parsePcFinderPattern, PcFinderPatternElement } from './pc_finder/pattern';

export type SolverQueueFormat = 'slots' | 'quiz' | 'pattern';
export type SolverQueueSlot = 'hold' | 'current' | 'next';

// Order of the format pulldown
export const SOLVER_QUEUE_FORMATS: SolverQueueFormat[] = ['slots', 'quiz', 'pattern'];

export const SOLVER_DEFAULT_PATTERN = '*p7';

export const isFixedQueueFormat = (format: SolverQueueFormat): boolean => format !== 'pattern';

export const normalizeSolverQueueFormat = (value: unknown, fallback: SolverQueueFormat): SolverQueueFormat => (
    value === 'slots' || value === 'quiz' || value === 'pattern' ? value : fallback
);

export interface SolverSlots {
    hold: Piece | null;
    current: Piece | null;
    next: Piece[];
}

export const EMPTY_SOLVER_SLOTS: SolverSlots = { hold: null, current: null, next: [] };

/** Reads a fixed queue text (quiz or bare pieces) into slots; null when it is not one. */
export const parseSolverSlots = (text: string): SolverSlots | null => {
    const parsed = parseFlexibleQueueInput(text);
    return parsed === null ? null : { hold: parsed.hold, current: parsed.current, next: parsed.queue };
};

/** Canonical `#Q=[H](C)NEXT`, or '' when every slot is empty. */
export const formatSolverSlots = (slots: SolverSlots): string => (
    formatQuizQueueText(slots.hold, slots.current, slots.next)
);

export type ClassifiedSolverQueue =
    | { kind: 'fixed'; parsed: ParsedFlexibleQueueInput }
    | { kind: 'pattern'; text: string; elements: PcFinderPatternElement[] };

/**
 * Decides which notation a pasted text is written in. Bare pieces such as `TIOSZ` are valid in
 * every format, so they follow `preferred`.
 */
export const classifySolverQueueText = (
    raw: string, preferred: SolverQueueFormat,
): ClassifiedSolverQueue | null => {
    const text = raw.trim();
    if (text === '') {
        return null;
    }
    const structured = parseStructuredQueueInput(text);
    if (structured !== null) {
        return { kind: 'fixed', parsed: structured };
    }
    const elements = parsePcFinderPattern(text);
    const pattern = Array.isArray(elements)
        ? { elements, kind: 'pattern' as const, text: text.replace(/\s+/g, '') } : null;
    const bare = parseFlexibleQueueInput(text);
    if (bare !== null && (pattern === null || isFixedQueueFormat(preferred))) {
        return { kind: 'fixed', parsed: bare };
    }
    return pattern;
};

/** One draw sequence picked at random from a pattern, as a randomizer would deal it. */
export const samplePatternQueue = (
    elements: PcFinderPatternElement[], random: () => number = Math.random,
): Piece[] => {
    const drawn: Piece[] = [];
    for (const element of elements) {
        if (element.type === 'pieces') {
            drawn.push(...element.pieces);
            continue;
        }
        const pool = element.set.slice();
        for (let taken = 0; taken < element.count; taken += 1) {
            const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
            drawn.push(pool[index]);
            pool.splice(index, 1);
        }
    }
    return drawn;
};

// Queue input of PC Finder and Cover. Each notation keeps its own text so switching back and forth
// loses nothing; slots and quiz share one fixed queue.
export interface SolverQueueInput {
    // Pattern text. Empty means: use the page queue
    queueText: string;
    // Slots / quiz queue as `#Q=[H](C)NEXT`. Empty means: use the page queue
    quizText?: string;
    queueFormat?: SolverQueueFormat;
    holdPiece: Piece | null;
    // False until the user edits the HOLD field; until then it shows the origin's hold piece
    holdTouched: boolean;
}

export const initialSolverQueueInput: SolverQueueInput = {
    queueText: SOLVER_DEFAULT_PATTERN,
    quizText: '',
    queueFormat: 'pattern',
    holdPiece: null,
    holdTouched: false,
};

export const queueFormatOf = (input: SolverQueueInput): SolverQueueFormat => (
    normalizeSolverQueueFormat(input.queueFormat, 'pattern')
);

/** The text of the notation being edited. */
export const activeQueueTextOf = (input: SolverQueueInput): string => (
    isFixedQueueFormat(queueFormatOf(input)) ? (input.quizText ?? '') : input.queueText
);

/** Writes the text of the notation being edited. */
export const withActiveQueueText = <T extends SolverQueueInput>(input: T, text: string): T => (
    isFixedQueueFormat(queueFormatOf(input)) ? { ...input, quizText: text } : { ...input, queueText: text }
);

// Input tied to the page it was typed on. An empty text follows each page's own queue and the default
// pattern fits any page. The HOLD option only applies to a pattern: slots and quiz carry their own hold
export const hasManualQueueInput = (input: SolverQueueInput): boolean => {
    const text = activeQueueTextOf(input).trim();
    if (isFixedQueueFormat(queueFormatOf(input))) {
        return text !== '';
    }
    return (text !== '' && text !== SOLVER_DEFAULT_PATTERN) || input.holdTouched;
};

// Page each notation's manual input was typed on. The pattern (with its HOLD option) and the fixed queue
// keep separate texts, so they keep separate origins: switching format must not borrow the other's page
export interface SolverInputOriginUi {
    // Pattern text / HOLD option
    inputOriginPageIndex: number | null;
    // Slots / quiz queue
    quizInputOriginPageIndex?: number | null;
}

export interface SolverCommentQueueUi extends SolverInputOriginUi {
    // Fixed queue last loaded from the page comment; the user has not edited it while it still matches
    commentQueueText?: string | null;
}

/**
 * Loads the page comment's queue into the fixed notation when a solver opens. Input the user typed on this
 * same page is kept; input carried over from another page, the default pattern and a queue loaded earlier
 * give way. A pattern applied as a preset counts as typed on that page, even the default one.
 * Null when nothing changes.
 */
export const withCommentQueueOnOpen = <I extends SolverQueueInput, U extends SolverCommentQueueUi>(
    input: I, ui: U, pageIndex: number, pageQueue: { hold: Piece | null; draws: Piece[] } | null,
): { input: I; ui: U } | null => {
    if (pageQueue === null) {
        return null;
    }
    const text = formatQuizQueueText(pageQueue.hold, pageQueue.draws[0] ?? null, pageQueue.draws.slice(1));
    if (text === '') {
        return null;
    }
    const format = queueFormatOf(input);
    if (isFixedQueueFormat(format)) {
        const typed = (input.quizText ?? '').trim();
        const here = ui.quizInputOriginPageIndex === pageIndex;
        if (here && typed === text && ui.commentQueueText === text) {
            return null;
        }
        if (here && typed !== '' && typed !== text && typed !== ui.commentQueueText) {
            return null;
        }
    } else if (ui.inputOriginPageIndex === pageIndex) {
        return null;
    } else if ((input.quizText ?? '').trim() === text && ui.quizInputOriginPageIndex === pageIndex) {
        // Loaded on this page already, then the user picked the pattern
        return null;
    }
    return {
        input: { ...input, queueFormat: isFixedQueueFormat(format) ? format : 'slots', quizText: text },
        ui: { ...ui, quizInputOriginPageIndex: pageIndex, commentQueueText: text },
    };
};

/** The page the active notation's manual input came from; null when it follows the current page. */
export const solverInputOriginOf = (ui: SolverInputOriginUi, input: SolverQueueInput): number | null => {
    if (!hasManualQueueInput(input)) {
        return null;
    }
    return isFixedQueueFormat(queueFormatOf(input))
        ? (ui.quizInputOriginPageIndex ?? null)
        : ui.inputOriginPageIndex;
};

/** Records that the active notation was just edited on `pageIndex`. */
export const withSolverInputOrigin = <T extends SolverInputOriginUi>(
    ui: T, input: SolverQueueInput, pageIndex: number,
): T => {
    const origin = hasManualQueueInput(input) ? pageIndex : null;
    return isFixedQueueFormat(queueFormatOf(input))
        ? { ...ui, quizInputOriginPageIndex: origin }
        : { ...ui, inputOriginPageIndex: origin };
};

/** What the PC Finder / Cover plan reads for the queue. */
export const solverPlanQueueOf = (input: SolverQueueInput): {
    queueText: string; queueFormat: 'fixed' | 'pattern'; holdPiece: Piece | null; holdTouched: boolean;
} => (
    isFixedQueueFormat(queueFormatOf(input))
        ? { queueText: input.quizText ?? '', queueFormat: 'fixed', holdPiece: null, holdTouched: false }
        : {
            queueText: input.queueText, queueFormat: 'pattern',
            holdPiece: input.holdPiece, holdTouched: input.holdTouched,
        }
);

/** Appends a preset token such as `*p7` to a pattern, joining with a comma. */
export const appendPatternToken = (value: string, token: string): string => {
    const trimmed = value.trim();
    return trimmed === '' || trimmed.endsWith(',') ? trimmed + token : `${trimmed},${token}`;
};
