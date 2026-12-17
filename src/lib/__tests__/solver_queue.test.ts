import { Piece } from '../enums';
import { parsePcFinderPattern } from '../pc_finder/pattern';
import {
    activeQueueTextOf, appendPatternToken, classifySolverQueueText, formatSolverSlots, hasManualQueueInput,
    initialSolverQueueInput, parseSolverSlots, samplePatternQueue, solverInputOriginOf, solverPlanQueueOf,
    withActiveQueueText, withSolverInputOrigin,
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
