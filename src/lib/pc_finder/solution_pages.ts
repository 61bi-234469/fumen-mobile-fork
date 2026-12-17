// Turns one solution into fumen pages, and into the single page its thumbnail is drawn from.
import { buildQueueComment } from '../cold_clear/queueParser';
import { withInputRotationEvidence } from '../comment_metadata';
import { Piece } from '../enums';
import { Field } from '../fumen/field';
import { Quiz } from '../fumen/quiz';
import { Page } from '../fumen/types';
import { PcFinderSolution, pcFinderPieceOf } from './types';

const queueOf = (text: string): Piece[] => {
    const pieces: Piece[] = [];
    for (const letter of text.split('')) {
        const piece = pcFinderPieceOf(letter);
        if (piece !== undefined) {
            pieces.push(piece);
        }
    }
    return pieces;
};

// One page per placement, starting from the origin board. Every page owns its field and its comment,
// so nothing it shows depends on the pages around it. Returns null when a step does not fit the board
// or the queue, which would mean the engine and the editor disagree.
export const buildSolutionPages = (
    originField: Field, solution: PcFinderSolution, colorize: boolean,
): Page[] | null => {
    const field = originField.copy();
    const draws = queueOf(solution.queue);
    let hold: Piece | null = solution.hold === 0 ? null : solution.hold;
    let next = 0;
    const pages: Page[] = [];
    for (const step of solution.steps) {
        // CURRENT is always the piece this page places: the comment shows the state after the hold action
        let commentHold: Piece | null = hold;
        let rest: Piece[];
        let expected: Piece | null;
        switch (step.hold) {
        case 'none':
            expected = next < draws.length ? draws[next] : null;
            rest = draws.slice(next + 1);
            next += 1;
            break;
        case 'swap':
            expected = hold;
            commentHold = next < draws.length ? draws[next] : null;
            rest = draws.slice(next + 1);
            hold = commentHold;
            next += 1;
            break;
        case 'stock':
            expected = hold === null && next + 1 < draws.length ? draws[next + 1] : null;
            commentHold = next < draws.length ? draws[next] : null;
            rest = draws.slice(next + 2);
            hold = commentHold;
            next += 2;
            break;
        default:
            expected = next >= draws.length ? hold : null;
            commentHold = null;
            rest = [];
            hold = null;
            break;
        }
        if (expected !== step.piece || (step.hold !== 'none' && step.hold !== 'last' && commentHold === null)) {
            return null;
        }
        if (!field.canPut(step.piece, step.rotation, step.x, step.y)
            || !field.isOnGround(step.piece, step.rotation, step.x, step.y)) {
            return null;
        }
        // A spin carries the rotation that made it, so INPUT counts the same spin (FR-IMP-03). The
        // token goes first, which also stops the page from being read as a quiz
        const queueText = buildQueueComment(commentHold, step.piece, rest);
        const text = step.spin !== 'none' && step.evidence !== undefined
            ? withInputRotationEvidence(queueText, step.evidence) : queueText;
        const piece = { type: step.piece, rotation: step.rotation, coordinate: { x: step.x, y: step.y } };
        pages.push({
            piece,
            index: pages.length,
            field: { obj: field.copy() },
            comment: { text },
            flags: { colorize, lock: true, mirror: false, rise: false, quiz: Quiz.isQuizComment(text) },
        });
        field.put(piece);
        field.clearLine();
    }
    return pages;
};

// One page showing the completed PC diagram (origin board with every piece of the solution placed
// in its tracked cells, no line cleared). Validates the steps first so invalid data still returns null.
export const buildSolutionResultPage = (
    originField: Field, solution: PcFinderSolution, colorize: boolean, commentText: string = '',
): Page[] | null => {
    const steps = buildSolutionPages(originField, solution, colorize);
    if (steps === null || steps.length === 0) {
        return null;
    }
    const field = originField.copy();
    for (const step of solution.steps) {
        for (const cell of step.cells) {
            field.setToPlayField(cell, step.piece);
        }
    }
    return [{
        index: 0,
        field: { obj: field },
        comment: { text: commentText },
        flags: { colorize, lock: true, mirror: false, rise: false, quiz: false },
    }];
};

// The thumbnail shows the origin board with every piece of the solution in place and no line cleared.
// Tracked rows are the origin's own rows in a perfect-clear search, so the cells can be set directly.
const buildThumbnailPages = (originField: Field, solution: PcFinderSolution): Page[] => {
    const field = originField.copy();
    for (const step of solution.steps) {
        for (const cell of step.cells) {
            field.setToPlayField(cell, step.piece);
        }
    }
    return [{
        index: 0,
        field: { obj: field },
        comment: { text: '' },
        flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
    }];
};

// generateThumbnail caches by the identity of the pages array, so each solution keeps one array
const thumbnailPages = new Map<string, Page[]>();
const stepPagesCache = new Map<string, Page[] | null>();
let originThumbnailCache: { key: string; pages: Page[] } | null = null;

export const getPcFinderOriginThumbnailPages = (originField: Field, cacheKey: string): Page[] => {
    if (originThumbnailCache !== null && originThumbnailCache.key === cacheKey) {
        return originThumbnailCache.pages;
    }
    const pages: Page[] = [{
        index: 0,
        field: { obj: originField.copy() },
        comment: { text: '' },
        flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
    }];
    originThumbnailCache = { pages, key: cacheKey };
    return pages;
};

export const getPcFinderThumbnailPages = (originField: Field, solution: PcFinderSolution): Page[] => {
    let pages = thumbnailPages.get(solution.id);
    if (pages === undefined) {
        pages = buildThumbnailPages(originField, solution);
        thumbnailPages.set(solution.id, pages);
    }
    return pages;
};

export const getPcFinderStepPages = (
    originField: Field, solution: PcFinderSolution, colorize: boolean,
): Page[] | null => {
    const key = `${solution.id}:${colorize ? 1 : 0}`;
    if (stepPagesCache.has(key)) {
        return stepPagesCache.get(key)!;
    }
    const pages = buildSolutionPages(originField, solution, colorize);
    stepPagesCache.set(key, pages);
    return pages;
};

export const clearPcFinderThumbnailPages = (): void => {
    thumbnailPages.clear();
    stepPagesCache.clear();
    originThumbnailCache = null;
};
