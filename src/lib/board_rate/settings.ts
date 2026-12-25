// What a line is rated with: the number of lines, the queue and the settings of SOLVE
import { CoverFinderOptions, defaultCoverUiState } from '../cover_finder/state';
import { parsePcFinderFixedInput, parsePcFinderInput } from '../pc_finder/pattern';
import { formatPcFinderQueue, validPcFinderLinesOf } from '../pc_finder/plan';
import { PcFinderBoard, PcFinderPageQueue, resolvePcFinderPageQueues } from '../pc_finder/start';
import { defaultPcFinderUiState, PcFinderOptions } from '../pc_finder/state';
import { pcFinderQueueText } from '../pc_finder/types';
import {
    activeQueueTextOf, isFixedQueueFormat, queueFormatOf, SolverCommentQueueUi, solverInputOriginOf,
    solverPlanQueueOf, SolverQueueInput, withCommentQueueOnOpen,
} from '../solver_queue';
import { BoardRateCondition, isTspinCondition } from './conditions';
import { BoardRateKind, BoardRateSource } from './types';

/**
 * The line counts a perfect clear is rated with, none when the cells allow no perfect clear. SOLVE's setting is the
 * aim: the most lines up to it, which is what is left of it after a line was cleared, or the fewest on a board that
 * is higher. Other than those, the fewest come second: the board alone does not tell the start of a four-line clear
 * from its last two lines.
 */
export const pcRateLinesOf = (board: PcFinderBoard, setting: number): number[] => {
    const valid = validPcFinderLinesOf(board);
    if (valid.length === 0) {
        return [];
    }
    const upToSetting = valid.filter(lines => lines <= setting);
    const aim = upToSetting.length > 0 ? upToSetting[upToSetting.length - 1] : valid[0];
    return aim === valid[0] ? [aim] : [aim, valid[0]];
};

// A fixed queue that is not this page's: typed on another page, or loaded from this page's comment, which has no
// queue left. SOLVE shows such a queue in its input, but the badge would show a rate for pieces nobody can see
const isLeftoverQueue = (
    input: SolverQueueInput, ui: SolverCommentQueueUi, pageIndex: number, pageQueue: PcFinderPageQueue | null,
): boolean => {
    if (!isFixedQueueFormat(queueFormatOf(input))) {
        return false;
    }
    const origin = solverInputOriginOf(ui, input);
    if (origin === null) {
        return false;
    }
    const queueIsEmpty = pageQueue === null || (pageQueue.hold === null && pageQueue.draws.length === 0);
    return origin !== pageIndex || (queueIsEmpty && activeQueueTextOf(input).trim() === ui.commentQueueText);
};

/** The input SOLVE would show after opening on this page; null when it is a leftover */
export const boardRateInputOf = <I extends SolverQueueInput>(
    input: I, ui: SolverCommentQueueUi, pageIndex: number, pageQueue: PcFinderPageQueue | null,
): I | null => {
    const opened = withCommentQueueOnOpen(input, ui, pageIndex, pageQueue) ?? { input, ui };
    return isLeftoverQueue(opened.input, opened.ui, pageIndex, pageQueue) ? null : opened.input;
};

// As SOLVE sums it up, `[T] *p7`, but with the pattern as it was typed
const queueTextOf = (input: SolverQueueInput, pageQueue: PcFinderPageQueue | null, useHold: boolean): string => {
    const { queueText, queueFormat, holdPiece, holdTouched } = solverPlanQueueOf(input);
    const parsed = queueFormat === 'fixed' ? parsePcFinderFixedInput(queueText) : parsePcFinderInput(queueText);
    const pageHold = pageQueue !== null ? pageQueue.hold : null;
    const hold = holdTouched ? holdPiece : pageHold;
    const format = (held: typeof hold, text: string) => formatPcFinderQueue(useHold ? held : null, text);
    switch (parsed.kind) {
    case 'pattern': return format(hold, queueText.replace(/\s+/g, ''));
    case 'fixed': return format(parsed.holdFromInput ? parsed.hold : hold, pcFinderQueueText(parsed.draws));
    case 'page': return pageQueue !== null ? format(hold, pcFinderQueueText(pageQueue.draws)) : '';
    default: return queueText.trim();
    }
};

export type BoardRateOption = 'holdOff' | 'no180' | 'hardDrop' | 'miniOff' | 'mirror';

const changedOptionsOf = (
    options: PcFinderOptions | CoverFinderOptions, rotationSystem: BoardRateSource['rotationSystem'],
    conditions: BoardRateCondition[],
): BoardRateOption[] => {
    const changed: [BoardRateOption, boolean][] = [
        ['holdOff', !options.useHold],
        ['no180', !options.use180 && rotationSystem === 'srsPlus'],
        ['hardDrop', options.dropMode === 'hard'],
        ['miniOff', !options.tspinMini && conditions.some(isTspinCondition)],
        ['mirror', 'mirror' in options && options.mirror === 'include'],
    ];
    return changed.filter(([, isChanged]) => isChanged).map(([option]) => option);
};

export interface BoardRateSettings {
    // '' when there is none to show
    queue: string;
    // Settings that change a rate and are not at their default. The conditions stand beside the rates themselves
    changed: BoardRateOption[];
}

export const boardRateSettingsOf = (
    source: BoardRateSource, board: PcFinderBoard, kind: BoardRateKind, conditions: BoardRateCondition[],
): BoardRateSettings => {
    const { pages, pageIndex, rotationSystem } = source;
    const { queueBefore, queueAfter } = resolvePcFinderPageQueues(pages, pageIndex, board);
    const pageQueue = kind === 'pc' ? queueAfter : queueBefore;
    const { options, ui } = kind === 'pc' ? source.pcFinder : source.coverFinder;
    const input = boardRateInputOf(
        kind === 'pc' ? source.pcFinder.input : source.coverFinder.input,
        ui ?? (kind === 'pc' ? defaultPcFinderUiState : defaultCoverUiState), pageIndex, pageQueue,
    );
    return {
        queue: input !== null ? queueTextOf(input, pageQueue, options.useHold) : '',
        changed: changedOptionsOf(options, rotationSystem, conditions),
    };
};
