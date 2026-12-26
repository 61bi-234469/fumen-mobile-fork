// The clear conditions a rate can be shown for. Kept free of the solvers so that the settings can use it
import type { PcFinderOptions } from '../pc_finder/state';

// One name for SOLVE's Condition and the lines of its T-spin
export type BoardRateCondition = 'none' | 'tspin' | 'tss' | 'tsd' | 'tst' | 'quad' | 'b2b';
// In the order they are shown
export const BOARD_RATE_CONDITIONS: BoardRateCondition[] = ['none', 'tspin', 'tss', 'tsd', 'tst', 'quad', 'b2b'];
const TSPIN_CONDITIONS: BoardRateCondition[] = ['tspin', 'tss', 'tsd', 'tst'];

// What the user picks. 'solve' stands for the condition set in SOLVE at that time
export type BoardRateConditionChoice = 'solve' | BoardRateCondition;
export const BOARD_RATE_CONDITION_CHOICES: BoardRateConditionChoice[] = ['solve', ...BOARD_RATE_CONDITIONS];

export interface BoardRateConditionChoices {
    pc: BoardRateConditionChoice[];
    cover: BoardRateConditionChoice[];
    congruent: BoardRateConditionChoice[];
}

export const defaultBoardRateConditionChoices: BoardRateConditionChoices = {
    pc: ['solve'], cover: ['solve'], congruent: ['solve'],
};

type ConditionOptions = Pick<PcFinderOptions, 'condition' | 'tspinLines'>;

export const isTspinCondition = (condition: BoardRateCondition): boolean => (
    TSPIN_CONDITIONS.indexOf(condition) !== -1
);

const conditionOfOptions = ({ condition, tspinLines }: ConditionOptions): BoardRateCondition => (
    condition === 'tspin' ? TSPIN_CONDITIONS[tspinLines] : condition
);

// The options of SOLVE with this condition instead of theirs
export const withBoardRateCondition = <O extends ConditionOptions>(options: O, condition: BoardRateCondition): O => {
    if (condition === 'none' || condition === 'quad' || condition === 'b2b') {
        return { ...options, condition, tspinLines: 0 };
    }
    return { ...options, condition: 'tspin', tspinLines: TSPIN_CONDITIONS.indexOf(condition) };
};

// The conditions to rate, each once even when SOLVE is set to one that is picked as well
export const resolveBoardRateConditions = (
    choices: BoardRateConditionChoice[], options: ConditionOptions,
): BoardRateCondition[] => {
    const ofSolve = conditionOfOptions(options);
    return BOARD_RATE_CONDITIONS.filter(condition => (
        choices.indexOf(condition) !== -1 || (condition === ofSolve && choices.indexOf('solve') !== -1)
    ));
};

export const toggleBoardRateCondition = (
    choices: BoardRateConditionChoice[], toggled: BoardRateConditionChoice,
): BoardRateConditionChoice[] => BOARD_RATE_CONDITION_CHOICES.filter(choice => (
    (choices.indexOf(choice) !== -1) !== (choice === toggled)
));

// Reads the stored setting; undefined when there is none
export const boardRateConditionChoicesFrom = (value: any): BoardRateConditionChoices | undefined => {
    if (value === null || typeof value !== 'object') {
        return undefined;
    }
    const choicesOf = (
        kind: keyof BoardRateConditionChoices, missing = defaultBoardRateConditionChoices[kind],
    ): BoardRateConditionChoice[] => (
        Array.isArray(value[kind])
            ? BOARD_RATE_CONDITION_CHOICES.filter(choice => value[kind].indexOf(choice) !== -1)
            : missing
    );
    const cover = choicesOf('cover');
    // Congruent used to share the conditions of COVER
    return { cover, pc: choicesOf('pc'), congruent: choicesOf('congruent', cover) };
};
