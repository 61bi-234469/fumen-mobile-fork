import { Piece } from '../enums';
import { parsePcFinderPattern } from '../pc_finder/pattern';
import {
    activeQueueTextOf, appendPatternToken, classifySolverQueueText, formatSolverSlots, hasManualQueueInput,
    initialSolverQueueInput, parseSolverSlots, samplePatternQueue, solverInputOriginOf, solverPlanQueueOf,
    withActiveQueueText, withCommentQueueOnOpen, withSolverInputOrigin,
} from '../solver_queue';

describe('classifySolverQueueText', () => {
    test('a quiz is a fixed queue whatever the current notation', () => {
        const classified = classifySolverQueueText('#Q=[T](S)ZIO', 'pattern');

        expect(classified).toMatchObject({
            kind: 'fixed', parsed: { hold: Piece.T, current: Piece.S, queue: [Piece.Z, Piece.I, Piece.O] },
        });
    });

    test('a pattern is a pattern whatever the current notation', () => {
        expect(classifySolverQueueText(' [IOT]p2 , *p3 ', 'slots')).toMatchObject({
            kind: 'pattern', text: '[IOT]p2,*p3',
        });
    });

    test('bare pieces follow the current notation', () => {
        expect(classifySolverQueueText('TIO', 'pattern')).toMatchObject({ kind: 'pattern', text: 'TIO' });
        expect(classifySolverQueueText('TIO', 'quiz')).toMatchObject({
            kind: 'fixed', parsed: { hold: null, current: Piece.T, queue: [Piece.I, Piece.O] },
        });
    });

    test('text that is neither is rejected', () => {
        expect(classifySolverQueueText('hello world', 'pattern')).toBeNull();
        expect(classifySolverQueueText('   ', 'slots')).toBeNull();
    });
});

describe('slots', () => {
    test('round-trip through the quiz text', () => {
        const slots = { hold: Piece.T, current: null, next: [Piece.I, Piece.O] };

        expect(formatSolverSlots(slots)).toBe('#Q=[T]()IO');
        expect(parseSolverSlots('#Q=[T]()IO')).toEqual(slots);
    });

    test('empty slots make an empty text, which uses the page queue', () => {
        expect(formatSolverSlots({ hold: null, current: null, next: [] })).toBe('');
    });
});

describe('samplePatternQueue', () => {
    test('a bag deals each of its pieces once', () => {
        const elements = parsePcFinderPattern('*p7') as any;
        const drawn = samplePatternQueue(elements, () => 0.5);

        expect(drawn).toHaveLength(7);
        expect(new Set(drawn).size).toBe(7);
    });

    test('fixed pieces are dealt as written and bags only from their set', () => {
        const elements = parsePcFinderPattern('TI,[SZ]p1') as any;

        expect(samplePatternQueue(elements, () => 0)).toEqual([Piece.T, Piece.I, Piece.S]);
        expect(samplePatternQueue(elements, () => 0.99)).toEqual([Piece.T, Piece.I, Piece.Z]);
    });
});

describe('PC Finder / Cover queue input', () => {
    test('starts as the *p7 pattern, which is not manual input', () => {
        expect(activeQueueTextOf(initialSolverQueueInput)).toBe('*p7');
        expect(hasManualQueueInput(initialSolverQueueInput)).toBe(false);
    });

    test('each notation keeps its own text', () => {
        const quiz = withActiveQueueText({ ...initialSolverQueueInput, queueFormat: 'quiz' }, '#Q=[](T)IO');

        expect(quiz.queueText).toBe('*p7');
        expect(quiz.quizText).toBe('#Q=[](T)IO');
        expect(activeQueueTextOf({ ...quiz, queueFormat: 'slots' })).toBe('#Q=[](T)IO');
        expect(activeQueueTextOf({ ...quiz, queueFormat: 'pattern' })).toBe('*p7');
    });

    test('the HOLD option only reaches the plan with a pattern', () => {
        const input = { ...initialSolverQueueInput, quizText: 'TIO', holdPiece: Piece.O, holdTouched: true };

        expect(solverPlanQueueOf(input)).toEqual({
            queueText: '*p7', queueFormat: 'pattern', holdPiece: Piece.O, holdTouched: true,
        });
        expect(solverPlanQueueOf({ ...input, queueFormat: 'slots' })).toEqual({
            queueText: 'TIO', queueFormat: 'fixed', holdPiece: null, holdTouched: false,
        });
    });

    test('the pattern and the fixed queue each remember the page they were typed on', () => {
        const ui = { inputOriginPageIndex: null };
        const quiz = withActiveQueueText({ ...initialSolverQueueInput, queueFormat: 'quiz' }, 'TIO');
        const typedQuiz = withSolverInputOrigin(ui, quiz, 1);
        const pattern = withActiveQueueText({ ...quiz, queueFormat: 'pattern' }, '*p4');
        const typedBoth = withSolverInputOrigin(typedQuiz, pattern, 2);

        expect(typedBoth).toEqual({ inputOriginPageIndex: 2, quizInputOriginPageIndex: 1 });
        expect(solverInputOriginOf(typedBoth, pattern)).toBe(2);
        expect(solverInputOriginOf(typedBoth, { ...pattern, queueFormat: 'slots' })).toBe(1);
        // Text that follows the page has no origin, whatever was recorded
        expect(solverInputOriginOf(typedBoth, { ...pattern, queueText: '*p7' })).toBeNull();
        expect(withSolverInputOrigin(typedBoth, { ...pattern, queueText: '*p7' }, 3).inputOriginPageIndex).toBeNull();
    });
});

test('appendPatternToken joins with a comma', () => {
    expect(appendPatternToken('', '*p7')).toBe('*p7');
    expect(appendPatternToken('*p7', '*p4')).toBe('*p7,*p4');
    expect(appendPatternToken('*p7,', '*!')).toBe('*p7,*!');
});

describe('withCommentQueueOnOpen', () => {
    const pageQueue = { hold: Piece.T, draws: [Piece.S, Piece.Z, Piece.I] };
    const ui = { inputOriginPageIndex: null, quizInputOriginPageIndex: null };

    test('switches the default pattern to Slots holding the comment queue', () => {
        const loaded = withCommentQueueOnOpen(initialSolverQueueInput, ui, 2, pageQueue);

        expect(loaded).not.toBeNull();
        expect(loaded!.input).toMatchObject({ queueFormat: 'slots', quizText: '#Q=[T](S)ZI', queueText: '*p7' });
        expect(loaded!.ui).toMatchObject({ quizInputOriginPageIndex: 2, commentQueueText: '#Q=[T](S)ZI' });
        // The loaded queue counts as this page's input, so it is not shown as carried over
        expect(solverInputOriginOf(loaded!.ui, loaded!.input)).toBe(2);
    });

    test('keeps Quiz when it is the notation shown', () => {
        const input = { ...initialSolverQueueInput, queueFormat: 'quiz' as const };
        expect(withCommentQueueOnOpen(input, ui, 0, pageQueue)!.input.queueFormat).toBe('quiz');
    });

    test('changes nothing without a usable comment queue', () => {
        expect(withCommentQueueOnOpen(initialSolverQueueInput, ui, 0, null)).toBeNull();
        expect(withCommentQueueOnOpen(initialSolverQueueInput, ui, 0, { hold: null, draws: [] })).toBeNull();
    });

    test('keeps a queue or pattern typed on this page', () => {
        const typed = { ...initialSolverQueueInput, queueFormat: 'slots' as const, quizText: '#Q=[](O)O' };
        expect(withCommentQueueOnOpen(typed, { ...ui, quizInputOriginPageIndex: 1 }, 1, pageQueue)).toBeNull();
        const pattern = { ...initialSolverQueueInput, queueText: '[IO]p2' };
        expect(withCommentQueueOnOpen(pattern, { ...ui, inputOriginPageIndex: 1 }, 1, pageQueue)).toBeNull();
    });

    test('keeps the default pattern when it was chosen for this page as a preset', () => {
        const input = { ...initialSolverQueueInput, quizText: '#Q=[](O)O' };
        expect(withCommentQueueOnOpen(input, { ...ui, inputOriginPageIndex: 1 }, 1, pageQueue)).toBeNull();
        expect(withCommentQueueOnOpen(input, { ...ui, inputOriginPageIndex: 1 }, 2, pageQueue)!.input.queueFormat)
            .toBe('slots');
        // It fits any page, so it is not shown as carried over
        expect(solverInputOriginOf({ ...ui, inputOriginPageIndex: 1 }, input)).toBeNull();
    });

    test('replaces input carried over from another page', () => {
        const typed = { ...initialSolverQueueInput, queueFormat: 'slots' as const, quizText: '#Q=[](O)O' };
        const loaded = withCommentQueueOnOpen(typed, { ...ui, quizInputOriginPageIndex: 0 }, 1, pageQueue);
        expect(loaded!.input.quizText).toBe('#Q=[T](S)ZI');
        const pattern = { ...initialSolverQueueInput, queueText: '[IO]p2' };
        expect(withCommentQueueOnOpen(pattern, { ...ui, inputOriginPageIndex: 0 }, 1, pageQueue)!.input)
            .toMatchObject({ queueFormat: 'slots', queueText: '[IO]p2' });
    });

    test('follows a comment edited after an earlier load, but not a loaded queue the user edited', () => {
        const first = withCommentQueueOnOpen(initialSolverQueueInput, ui, 0, pageQueue)!;
        expect(withCommentQueueOnOpen(first.input, first.ui, 0, pageQueue)).toBeNull();

        const edited = withCommentQueueOnOpen(first.input, first.ui, 0, { hold: null, draws: [Piece.L, Piece.J] });
        expect(edited!.input.quizText).toBe('#Q=[](L)J');

        const userEdited = { ...first.input, quizText: '#Q=[T](S)ZIO' };
        expect(withCommentQueueOnOpen(userEdited, first.ui, 0, { hold: null, draws: [Piece.L] })).toBeNull();
    });

    test('keeps the pattern the user picked after the queue was loaded on this page', () => {
        const first = withCommentQueueOnOpen(initialSolverQueueInput, ui, 0, pageQueue)!;
        const pattern = { ...first.input, queueFormat: 'pattern' as const };
        expect(withCommentQueueOnOpen(pattern, first.ui, 0, pageQueue)).toBeNull();
        expect(withCommentQueueOnOpen(pattern, first.ui, 1, pageQueue)!.input.queueFormat).toBe('slots');
    });
});
