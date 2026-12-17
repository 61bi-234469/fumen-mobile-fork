// The Cover finder's own page arrays for thumbnails and step previews. generateThumbnail caches by the
// identity of the pages array, so each picture keeps one array for as long as it can be shown. Kept
// apart from the PC finder's cache, whose keys are solution ids that could collide with these.
import { Field } from '../fumen/field';
import { Page } from '../fumen/types';
import { buildSolutionPages } from '../pc_finder/solution_pages';
import { PcFinderSolution } from '../pc_finder/types';
import { CoverRepresentative } from './types';

// One generation per run (or per plan while nothing ran); the previous one stays so that switching
// between the plan and the result does not rebuild every picture
const MAX_GENERATIONS = 2;
const generations = new Map<string, Map<string, Page[] | null>>();

const generationOf = (generation: string): Map<string, Page[] | null> => {
    let pages = generations.get(generation);
    if (pages !== undefined) {
        // Most recently used last
        generations.delete(generation);
        generations.set(generation, pages);
        return pages;
    }
    pages = new Map();
    generations.set(generation, pages);
    while (generations.size > MAX_GENERATIONS) {
        generations.delete(generations.keys().next().value as string);
    }
    return pages;
};

const fieldPages = (field: Field): Page[] => [{
    index: 0,
    field: { obj: field.copy() },
    comment: { text: '' },
    flags: { lock: false, mirror: false, colorize: true, rise: false, quiz: false },
}];

export const coverRunGeneration = (runId: number): string => `run:${runId}`;
export const coverPlanGeneration = (signature: string): string => `plan:${signature}`;

// Every cell's piece, garbage row included, so recolouring the origin board also renews its picture
export const coverFieldKey = (field: Field): string => (
    `${field.toPlayFieldPieces().join('')}:${field.toSentLintPieces().join('')}`
);

export const getCoverFieldPages = (generation: string, key: string, field: Field): Page[] => {
    const pages = generationOf(generation);
    const cacheKey = `field:${key}`;
    let found = pages.get(cacheKey);
    if (found === undefined || found === null) {
        found = fieldPages(field);
        pages.set(cacheKey, found);
    }
    return found;
};

// The representative sequence in the shape the PC finder's page builders take
export const coverSolutionOf = (representative: CoverRepresentative, pieces: string): PcFinderSolution => ({
    pieces,
    id: `cover:${representative.setup}`,
    hold: representative.hold,
    queue: representative.queue,
    steps: representative.steps,
    hasEarlyPc: false,
});

export const getCoverStepPages = (
    generation: string, baseField: Field, representative: CoverRepresentative, pieces: string, colorize: boolean,
): Page[] | null => {
    const pages = generationOf(generation);
    const cacheKey = `steps:${representative.setup}:${colorize ? 1 : 0}`;
    if (!pages.has(cacheKey)) {
        pages.set(cacheKey, buildSolutionPages(baseField, coverSolutionOf(representative, pieces), colorize));
    }
    return pages.get(cacheKey)!;
};

export const clearCoverThumbnailPages = (): void => {
    generations.clear();
};
