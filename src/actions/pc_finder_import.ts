import { action } from '../actions';
import { NextState } from './commons';
import { RotationSystem, State } from '../states';
import { i18n } from '../locales/keys';
import { Page } from '../lib/fumen/types';
import { showToast } from '../lib/toast';
import { buildSolutionPages, buildSolutionResultPage } from '../lib/pc_finder/solution_pages';
import { buildPcFinderSignature, resolvePcFinderStart } from '../lib/pc_finder/start';
import { resolvePcFinderNodeId, resolvePcFinderOriginStatus } from '../lib/pc_finder/plan';
import { PcFinderRunOrigin } from '../lib/pc_finder/state';
import { PcFinderSolution } from '../lib/pc_finder/types';
import { HistoryTreeState } from '../history_task';
import {
    applyFinderImport, buildFinderImport, FinderImportCandidate, FinderImportFailure, finderImportFail,
    FinderImportResult, FinderShareMode, finderTreeStateOf, runFinderImport, runFinderShare,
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

// Builds the document as it would be after the import, without touching the given pages.
// Every existing page keeps the board and the comment it showed before.
export const buildPcFinderImport = (input: PcFinderImportInput): PcFinderImportResult => {
    const { pages, origin, solutions } = input;
    const originIndex = input.currentIndex;
    if (solutions.length === 0 || pages[originIndex] === undefined) {
        return finderImportFail('invalid');
    }

    // The search result is only valid for the origin it was computed from
    const start = resolvePcFinderStart(pages, originIndex, origin.options.lines);
    const signature = buildPcFinderSignature(start, {
        nodeId: resolvePcFinderNodeId(input.tree, originIndex),
        rotationSystem: input.rotationSystem,
        includePageQueue: origin.includesPageQueue,
    });
    if (signature !== origin.signature) {
        return finderImportFail('changed');
    }

    const colorize = pages[0].flags.colorize;
    const includeSteps = input.includeSteps === true;
    return buildFinderImport({
        pages,
        currentIndex: originIndex,
        tree: input.tree,
        rotationSystem: input.rotationSystem,
        pageRotationLimit: input.pageRotationLimit,
        removesOriginPiece: start.removesOriginPiece,
        linearLane: !includeSteps && input.treeLayout === 'linear',
        buildChains: () => {
            const chains: Page[][] = [];
            for (const solution of input.tree.enabled ? solutions : solutions.slice(0, 1)) {
                const chain = includeSteps
                    ? buildSolutionPages(start.field, solution, colorize)
                    : buildSolutionResultPage(
                        start.field,
                        solution,
                        colorize,
                        resultCommentOf(origin, solution, input.queueCounts, input.totalQueues),
                    );
                if (chain === null || chain.length === 0) {
                    return null;
                }
                chains.push(chain);
            }
            return chains;
        },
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

// Why the import cannot start now; null when it can
export const pcFinderImportBlock = (
    state: Readonly<State>,
): 'running' | 'ai' | 'originChanged' | 'noSelection' | null => {
    const run = state.pcFinder.run;
    if (run.status === 'running') {
        return 'running';
    }
    if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
        return 'ai';
    }
    if (run.origin !== undefined && resolvePcFinderOriginStatus(
        {
            pages: state.fumen.pages,
            pageIndex: state.fumen.currentIndex,
            tree: state.tree,
            rotationSystem: state.mode.rotationSystem,
        },
        run.origin,
    ).kind !== 'match') {
        return 'originChanged';
    }
    return run.origin === undefined || run.selectedIds.length === 0 ? 'noSelection' : null;
};

const selectedSolutionsOf = (state: Readonly<State>): PcFinderSolution[] => {
    const run = state.pcFinder.run;
    return run.selectedIds
        .map(id => run.solutions.find(solution => solution.id === id))
        .filter((solution): solution is PcFinderSolution => solution !== undefined);
};

// The document after importing the selected solutions; null, with a toast, when it cannot be built
const buildCurrentPcFinderImport = (state: State): PcFinderImportCandidate | null => {
    const run = state.pcFinder.run;
    const origin = run.origin;
    if (origin === undefined) {
        return null;
    }
    const solutions = selectedSolutionsOf(state);

    let result: PcFinderImportResult;
    try {
        result = buildPcFinderImport({
            origin,
            solutions,
            pages: state.fumen.pages,
            currentIndex: state.fumen.currentIndex,
            tree: finderTreeStateOf(state),
            rotationSystem: state.mode.rotationSystem,
            pageRotationLimit: state.mode.pageRotationLimit,
            includeSteps: Boolean(state.pcFinder.ui?.importIncludeSteps),
            treeLayout: state.pcFinder.ui?.importLinearLane ? 'linear' : 'branch',
            queueCounts: run.queueCounts,
            totalQueues: run.total,
        });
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
    const candidate = buildCurrentPcFinderImport(state);
    if (candidate === null) {
        return undefined;
    }
    return applyFinderImport(state, candidate, {
        imported: selectedSolutionsOf(state).length,
        toast: imported => i18n.PcFinder.Toast.Imported(imported),
        closeModal: modal => ({ ...modal, pcFinder: false }),
        openTreeAfterImport: Boolean(state.pcFinder.ui?.openTreeAfterImport),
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
        return runFinderShare(state, mode, buildCurrentPcFinderImport);
    },
};
