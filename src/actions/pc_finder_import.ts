import { action } from '../actions';
import { NextState } from './commons';
import { RotationSystem, State } from '../states';
import { i18n } from '../locales/keys';
import { Page } from '../lib/fumen/types';
import { showToast } from '../lib/toast';
import { buildSolutionPages, buildSolutionResultPage } from '../lib/pc_finder/solution_pages';
import { buildPcFinderSignature, resolvePcFinderStart } from '../lib/pc_finder/start';
import { resolvePcFinderNodeId, resolvePcFinderOriginStatus } from '../lib/pc_finder/plan';
import {
    defaultPcFinderUiState, PcFinderRun, PcFinderRunOrigin, pcFinderImportTargets,
} from '../lib/pc_finder/state';
import { PcFinderSolution } from '../lib/pc_finder/types';
import { HistoryTreeState } from '../history_task';
import {
    applyFinderImport, buildFinderImport, buildFinderShare, FinderImportCandidate, FinderImportFailure,
    finderConditionTag, finderImportFail, FinderImportResult, finderSharePage, FinderShareMode, finderTreeStateOf,
    runFinderImport, runFinderShare,
} from './finder_import';

export interface PcFinderImportActions {
    importPcFinderSolutions: () => action;
    // The document as the import would leave it, opened in a new tab or copied as a share URL
    sharePcFinderSolutions: (data: { mode: FinderShareMode }) => action;
}

export type PcFinderImportFailure = FinderImportFailure;

export interface PcFinderImportInput {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
    rotationSystem: RotationSystem;
    // 0 or less: no limit
    pageRotationLimit: number;
    origin: PcFinderRunOrigin;
    // In the order they are imported; the first one is opened
    solutions: PcFinderSolution[];
    // False (default): one completed-diagram page per solution; true: one page per placement step
    includeSteps?: boolean;
    // Applies only when tree is enabled and includeSteps is false.
    // 'branch' (default): each solution branches under origin; 'linear': chained to the right on the same lane
    treeLayout?: 'branch' | 'linear';
    // Present for completed pattern searches; used to annotate result-only pages with each solution's PC %
    queueCounts?: { [solutionId: string]: number };
    totalQueues?: number;
}

export type PcFinderImportCandidate = FinderImportCandidate;
export type PcFinderImportResult = FinderImportResult;

const resultCommentOf = (
    origin: PcFinderRunOrigin,
    solution: PcFinderSolution,
    queueCounts: { [solutionId: string]: number } | undefined,
    totalQueues: number | undefined,
): string => {
    if (origin.inputKind !== 'pattern' || queueCounts === undefined
        || totalQueues === undefined || totalQueues <= 0) {
        return '';
    }
    const percent = ((queueCounts[solution.id] || 0) / totalQueues * 100).toFixed(2);
    return `PC ${percent}%`;
};

// The first page of a shared result: the rate of a pattern search once it is final
export const pcFinderSummaryComment = (run: PcFinderRun, origin: PcFinderRunOrigin): string => {
    const label = `PC${finderConditionTag(origin.options)}`;
    if (origin.inputKind !== 'pattern' || !run.rateFinal || run.total <= 0) {
        return label;
    }
    return `${label} ${(run.success / run.total * 100).toFixed(2)}%`;
};

type PcFinderStartOf = ReturnType<typeof resolvePcFinderStart>;

// The search's starting point as the document has it now; null when the result no longer belongs to it
const resolveMatchingStart = (input: PcFinderImportInput): PcFinderStartOf | null => {
    const { pages, origin } = input;
    const start = resolvePcFinderStart(pages, input.currentIndex, origin.options.lines);
    const signature = buildPcFinderSignature(start, {
        nodeId: resolvePcFinderNodeId(input.tree, input.currentIndex),
        rotationSystem: input.rotationSystem,
        includePageQueue: origin.includesPageQueue,
    });
    return signature === origin.signature ? start : null;
};

const buildChainsOf = (
    input: PcFinderImportInput, start: PcFinderStartOf, solutions: PcFinderSolution[],
): Page[][] | null => {
    const colorize = input.pages[0].flags.colorize;
    const chains: Page[][] = [];
    for (const solution of solutions) {
        const chain = input.includeSteps === true
            ? buildSolutionPages(start.field, solution, colorize)
            : buildSolutionResultPage(
                start.field,
                solution,
                colorize,
                resultCommentOf(input.origin, solution, input.queueCounts, input.totalQueues),
            );
        if (chain === null || chain.length === 0) {
            return null;
        }
        chains.push(chain);
    }
    return chains;
};

// Builds the document as it would be after the import, without touching the given pages.
// Every existing page keeps the board and the comment it showed before.
export const buildPcFinderImport = (input: PcFinderImportInput): PcFinderImportResult => {
    const { pages, solutions } = input;
    if (solutions.length === 0 || pages[input.currentIndex] === undefined) {
        return finderImportFail('invalid');
    }
    // The search result is only valid for the origin it was computed from
    const start = resolveMatchingStart(input);
    if (start === null) {
        return finderImportFail('changed');
    }
    const includeSteps = input.includeSteps === true;
    return buildFinderImport({
        pages,
        currentIndex: input.currentIndex,
        tree: input.tree,
        rotationSystem: input.rotationSystem,
        pageRotationLimit: input.pageRotationLimit,
        removesOriginPiece: start.removesOriginPiece,
        linearLane: !includeSteps && input.treeLayout === 'linear',
        buildChains: () => buildChainsOf(input, start, solutions),
    });
};

// A new document of the board the search started from, with the summary as its comment, and the solutions
export const buildPcFinderShare = (input: PcFinderImportInput & { summary: string }): PcFinderImportResult => {
    const { pages, solutions } = input;
    if (solutions.length === 0 || pages[input.currentIndex] === undefined) {
        return finderImportFail('invalid');
    }
    const start = resolveMatchingStart(input);
    if (start === null) {
        return finderImportFail('changed');
    }
    return buildFinderShare({
        basePage: finderSharePage(start.field, pages[0].flags.colorize, input.summary),
        chains: buildChainsOf(input, start, solutions),
        treeEnabled: input.tree.enabled,
        linearLane: input.includeSteps !== true && input.treeLayout === 'linear',
        rotationSystem: input.rotationSystem,
    });
};

const failureMessage = (reason: PcFinderImportFailure): string => {
    switch (reason) {
    case 'changed': return i18n.PcFinder.Toast.OriginChanged();
    case 'virtualRoot': return i18n.PcFinder.Toast.VirtualRoot();
    case 'treeLimit': return i18n.PcFinder.Toast.TreeLimit();
    case 'pageLimit': return i18n.PcFinder.Toast.PageLimit();
    case 'inputSnapshot': return i18n.PcFinder.Toast.InputStateLimit();
    default: return i18n.PcFinder.Toast.ImportFailed();
    }
};

const selectedSolutionsOf = (state: Readonly<State>): PcFinderSolution[] => (
    pcFinderImportTargets(state.pcFinder.run, state.pcFinder.ui ?? defaultPcFinderUiState)
);

// Why the import cannot start now; null when it can. A caller that has already compared the origin with this
// state passes the answer in
export const pcFinderImportBlock = (
    state: Readonly<State>, originMatches?: boolean,
): 'running' | 'ai' | 'originChanged' | 'noSelection' | null => {
    const run = state.pcFinder.run;
    if (run.status === 'running') {
        return 'running';
    }
    if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
        return 'ai';
    }
    if (run.origin === undefined) {
        return 'noSelection';
    }
    const matches = originMatches !== undefined ? originMatches : resolvePcFinderOriginStatus(
        {
            pages: state.fumen.pages,
            pageIndex: state.fumen.currentIndex,
            tree: state.tree,
            rotationSystem: state.mode.rotationSystem,
        },
        run.origin,
    ).kind === 'match';
    if (!matches) {
        return 'originChanged';
    }
    return selectedSolutionsOf(state).length === 0 ? 'noSelection' : null;
};

// The document after importing the selected solutions, or the shared one; null, with a toast, when it cannot
// be built
const buildCurrentPcFinderResult = (state: State, share: boolean): PcFinderImportCandidate | null => {
    const run = state.pcFinder.run;
    const origin = run.origin;
    if (origin === undefined) {
        return null;
    }
    const ui = state.pcFinder.ui ?? defaultPcFinderUiState;
    const input: PcFinderImportInput = {
        origin,
        solutions: selectedSolutionsOf(state),
        pages: state.fumen.pages,
        currentIndex: state.fumen.currentIndex,
        tree: finderTreeStateOf(state),
        rotationSystem: state.mode.rotationSystem,
        pageRotationLimit: state.mode.pageRotationLimit,
        includeSteps: ui.importIncludeSteps,
        treeLayout: ui.importAsBranches ? 'branch' : 'linear',
        queueCounts: run.queueCounts,
        totalQueues: run.total,
    };

    let result: PcFinderImportResult;
    try {
        result = share
            ? buildPcFinderShare({ ...input, summary: pcFinderSummaryComment(run, origin) })
            : buildPcFinderImport(input);
    } catch (error) {
        console.error(error);
        result = finderImportFail('invalid');
    }
    if (!result.ok) {
        showToast(failureMessage(result.reason), 5000);
        return null;
    }
    return result.candidate;
};

const importInto = (state: State): NextState => {
    const candidate = buildCurrentPcFinderResult(state, false);
    if (candidate === null) {
        return undefined;
    }
    return applyFinderImport(state, candidate, {
        imported: selectedSolutionsOf(state).length,
        toast: imported => i18n.PcFinder.Toast.Imported(imported),
        closeModal: modal => ({ ...modal, pcFinder: false }),
        openTreeAfterImport: (state.pcFinder.ui ?? defaultPcFinderUiState).openTreeAfterImport,
    });
};

export const pcFinderImportActions: Readonly<PcFinderImportActions> = {
    importPcFinderSolutions: () => (state): NextState => {
        const block = pcFinderImportBlock(state);
        if (block !== null) {
            if (block === 'ai') {
                showToast(i18n.PcFinder.Toast.AiRunning(), 5000);
            } else if (block === 'originChanged') {
                showToast(i18n.PcFinder.Toast.OriginChanged(), 5000);
            }
            return undefined;
        }

        return runFinderImport(state, importInto);
    },
    sharePcFinderSolutions: ({ mode }) => (state): NextState => {
        // A running AI only keeps the import from changing this document; sharing leaves it as it is
        const block = pcFinderImportBlock(state);
        if (block !== null && block !== 'ai') {
            if (block === 'originChanged') {
                showToast(i18n.PcFinder.Toast.OriginChanged(), 5000);
            }
            return undefined;
        }
        return runFinderShare(state, mode, settled => buildCurrentPcFinderResult(settled, true));
    },
};
