import { action } from '../actions';
import { NextState } from './commons';
import { RotationSystem, State } from '../states';
import { i18n } from '../locales/keys';
import { Page } from '../lib/fumen/types';
import { showToast } from '../lib/toast';
import { buildSolutionPages, buildSolutionResultPage } from '../lib/pc_finder/solution_pages';
import { PcFinderTreeRef } from '../lib/pc_finder/plan';
import { PC_FINDER_IMPORT_LIMIT } from '../lib/pc_finder/types';
import { buildCoverSignature, CoverPlan, resolveCoverOriginStatus, resolveCoverPlan } from '../lib/cover_finder/plan';
import { CoverRun, CoverRunOrigin, CoverUiState, defaultCoverUiState } from '../lib/cover_finder/state';
import { coverSolutionOf } from '../lib/cover_finder/thumbnails';
import { HistoryTreeState } from '../history_task';
import {
    applyFinderImport, buildFinderImport, FinderImportCandidate, FinderImportFailure, finderImportFail,
    FinderImportResult, FinderShareMode, finderTreeStateOf, runFinderImport, runFinderShare,
} from './finder_import';

export interface CoverFinderImportActions {
    importCoverFinderSetups: () => action;
    // The document as the import would leave it, opened in a new tab or copied as a share URL
    shareCoverFinderSetups: (data: { mode: FinderShareMode }) => action;
}

export interface CoverFinderImportInput {
    pages: Page[];
    currentIndex: number;
    tree: HistoryTreeState;
    rotationSystem: RotationSystem;
    // 0 or less: no limit
    pageRotationLimit: number;
    run: CoverRun;
    // Setup indices in the order they are imported
    selected: number[];
    includeSteps: boolean;
    linearLane: boolean;
}

// The condition as the comment names it; document text, so the same in every language
const coverConditionTag = (options: CoverRunOrigin['options']): string => {
    switch (options.condition) {
    case 'tspin': return ['T-Spin', 'TSS', 'TSD', 'TST'][options.tspinLines];
    case 'quad': return 'Quad';
    case 'b2b': return 'B2B';
    default: return '';
    }
};

// The rate a completed pattern search found for this setup, with the condition it met; nothing for a cut-short
// run or a fixed queue
export const coverResultComment = (run: CoverRun, index: number): string => {
    const setup = run.setups[index];
    if (run.status !== 'done' || run.origin === undefined || run.origin.inputKind !== 'pattern'
        || setup === undefined || run.total <= 0) {
        return '';
    }
    const tag = coverConditionTag(run.origin.options);
    return `Cover${tag !== '' ? ` (${tag})` : ''} ${(setup.success / run.total * 100).toFixed(2)}%`;
};

// The plan of the document as it is now, with the choices the result was computed from
const replanAtOrigin = (
    input: Pick<CoverFinderImportInput, 'pages' | 'currentIndex' | 'tree' | 'rotationSystem'>,
    origin: CoverRunOrigin,
): CoverPlan | null => {
    if (input.rotationSystem === 'classic') {
        return null;
    }
    const tree: PcFinderTreeRef = input.tree;
    const plan = resolveCoverPlan({
        tree,
        pages: input.pages,
        pageIndex: input.currentIndex,
        rotationSystem: input.rotationSystem,
        options: origin.options,
        input: {
            source: origin.selection.source,
            pagesEnd: origin.selection.pagesEnd,
            rangeAll: origin.selection.rangeAll,
            rangeStart: origin.selection.rangeStart,
            rangeEnd: origin.selection.rangeEnd,
            // The setups do not depend on the queue: any valid input will do
            queueText: '*p7',
            holdPiece: null,
            holdTouched: false,
        },
    });
    if (plan.targets.error !== null) {
        return null;
    }
    const signature = buildCoverSignature(plan.targets, {
        nodeId: plan.nodeId,
        selection: origin.selection,
        rotationSystem: input.rotationSystem,
        includePageQueue: origin.includesPageQueue,
    });
    return signature === origin.signature ? plan : null;
};

// Every picked setup exists in the run and in its origin, and has a sequence to import
const selectionValid = (run: CoverRun, selected: number[]): boolean => run.origin !== undefined
    && selected.every(index => (
        run.setups[index] !== undefined && run.setups[index].representative !== undefined
        && run.origin!.targets[index] !== undefined
    ));

// Builds the document as it would be after the import, without touching the given pages
export const buildCoverFinderImport = (input: CoverFinderImportInput): FinderImportResult => {
    const { run, selected } = input;
    const origin = run.origin;
    if (origin === undefined || selected.length === 0 || selected.length > PC_FINDER_IMPORT_LIMIT
        || !selectionValid(run, selected) || input.pages[input.currentIndex] === undefined) {
        return finderImportFail('invalid');
    }
    // The result is only valid for the origin it was computed from; the board and setups come from the
    // document as it is now, which the signature shows to be the same
    const plan = replanAtOrigin(input, origin);
    if (plan === null) {
        return finderImportFail('changed');
    }
    const baseField = plan.targets.baseField;
    const colorize = input.pages[0].flags.colorize;
    return buildFinderImport({
        pages: input.pages,
        currentIndex: input.currentIndex,
        tree: input.tree,
        rotationSystem: input.rotationSystem,
        pageRotationLimit: input.pageRotationLimit,
        // Every source keeps the origin page as it is: the imported pages carry their own boards
        removesOriginPiece: false,
        linearLane: !input.includeSteps && input.linearLane,
        buildChains: () => {
            const chains: Page[][] = [];
            for (const index of input.tree.enabled ? selected : selected.slice(0, 1)) {
                const setup = run.setups[index];
                // The origin's own targets: a Congruent plan lists none, and for the other sources the
                // signature shows the plan's targets to be the same setups
                const target = origin.targets[index];
                if (setup === undefined || setup.representative === undefined || target === undefined) {
                    return null;
                }
                // Rows filled in after a clear have no place on the origin board
                if (!input.includeSteps && !target.canDrawDiagram) {
                    return null;
                }
                const solution = coverSolutionOf(setup.representative, target.pieces);
                const chain = input.includeSteps
                    ? buildSolutionPages(baseField, solution, colorize)
                    : buildSolutionResultPage(baseField, solution, colorize, coverResultComment(run, index));
                if (chain === null || chain.length === 0) {
                    return null;
                }
                chains.push(chain);
            }
            return chains;
        },
    });
};

const failureMessage = (reason: FinderImportFailure): string => {
    switch (reason) {
    case 'changed': return i18n.CoverFinder.Toast.OriginChanged();
    case 'virtualRoot': return i18n.PcFinder.Toast.VirtualRoot();
    case 'treeLimit': return i18n.PcFinder.Toast.TreeLimit();
    case 'pageLimit': return i18n.PcFinder.Toast.PageLimit();
    case 'inputSnapshot': return i18n.PcFinder.Toast.InputStateLimit();
    default: return i18n.PcFinder.Toast.ImportFailed();
    }
};

export type CoverImportBlock = 'running' | 'ai' | 'originChanged' | 'noSelection' | 'tooMany' | 'diagram' | null;

// Why the import cannot start now; null when it can. originMatches is passed by a caller that already
// resolved the origin status for this render
export const coverImportBlock = (state: Readonly<State>, originMatches?: boolean): CoverImportBlock => {
    const run = state.coverFinder.run;
    if (run.status === 'running') {
        return 'running';
    }
    if (state.coldClear.isRunning || state.replay.analysis.status === 'running') {
        return 'ai';
    }
    if (run.origin === undefined || run.selected.length === 0 || !selectionValid(run, run.selected)) {
        return 'noSelection';
    }
    if (run.selected.length > PC_FINDER_IMPORT_LIMIT) {
        return 'tooMany';
    }
    const matches = originMatches !== undefined ? originMatches : resolveCoverOriginStatus(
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
    const ui: CoverUiState = state.coverFinder.ui ?? defaultCoverUiState;
    const origin = run.origin;
    if (!ui.importIncludeSteps && run.selected.some(index => !origin.targets[index].canDrawDiagram)) {
        return 'diagram';
    }
    return null;
};

// The document after importing the selected setups; null, with a toast, when it cannot be built
const buildCurrentCoverFinderImport = (state: State): FinderImportCandidate | null => {
    const run = state.coverFinder.run;
    const ui = state.coverFinder.ui ?? defaultCoverUiState;
    let result: FinderImportResult;
    try {
        result = buildCoverFinderImport({
            run,
            selected: run.selected,
            pages: state.fumen.pages,
            currentIndex: state.fumen.currentIndex,
            tree: finderTreeStateOf(state),
            rotationSystem: state.mode.rotationSystem,
            pageRotationLimit: state.mode.pageRotationLimit,
            includeSteps: ui.importIncludeSteps,
            linearLane: ui.importLinearLane,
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
    const candidate = buildCurrentCoverFinderImport(state);
    if (candidate === null) {
        return undefined;
    }
    const ui = state.coverFinder.ui ?? defaultCoverUiState;
    return applyFinderImport(state, candidate, {
        imported: state.coverFinder.run.selected.length,
        toast: imported => i18n.CoverFinder.Toast.Imported(imported),
        closeModal: modal => ({ ...modal, coverFinder: false }),
        openTreeAfterImport: ui.openTreeAfterImport,
    });
};

const toastBlock = (block: CoverImportBlock): void => {
    if (block === 'ai') {
        showToast(i18n.PcFinder.Toast.AiRunning(), 5000);
    } else if (block === 'originChanged') {
        showToast(i18n.CoverFinder.Toast.OriginChanged(), 5000);
    } else if (block === 'diagram') {
        showToast(i18n.CoverFinder.Import.DiagramUnavailable(), 5000);
    }
};

export const coverFinderImportActions: Readonly<CoverFinderImportActions> = {
    importCoverFinderSetups: () => (state): NextState => {
        const block = coverImportBlock(state);
        if (block !== null) {
            toastBlock(block);
            return undefined;
        }
        return runFinderImport(state, importInto);
    },
    shareCoverFinderSetups: ({ mode }) => (state): NextState => {
        // A running AI only keeps the import from changing this document; sharing leaves it as it is
        const block = coverImportBlock(state);
        if (block !== null && block !== 'ai') {
            toastBlock(block);
            return undefined;
        }
        return runFinderShare(state, mode, buildCurrentCoverFinderImport);
    },
};
