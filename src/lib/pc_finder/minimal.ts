// The minimal solution set: the fewest solutions that together clear every successful queue, as
// solution-finder's path_minimal lists them. An exact set cover, so the search has a budget and
// falls back to the best cover found when the budget runs out.

export interface PcFinderMinimal {
    // Solution ids of the cover
    ids: string[];
    // False when the budget ran out before the cover was proven to be the smallest
    optimal: boolean;
}

export interface PcFinderMinimalLimits {
    now: () => number;
    deadline: number;
    // Search nodes allowed; keeps the search bounded where the clock does not move
    nodeLimit?: number;
}

// The search checks the clock once every this many nodes
const CLOCK_INTERVAL = 256;
export const PC_FINDER_MINIMAL_NODE_LIMIT = 2000000;

const transpose = (sets: number[][], size: number): number[][] => {
    const inverse: number[][] = Array.from({ length: size }, () => []);
    sets.forEach((set, i) => {
        for (const value of set) inverse[value].push(i);
    });
    return inverse;
};

// Compare each nonempty set only with possible supersets containing its rarest member.
// Equal sets keep the first index. A partial pass is discarded when the deadline expires.
const dominated = (
    sets: number[][], inverse: number[][], removeSupersets: boolean, limits: PcFinderMinimalLimits,
): Uint8Array | undefined => {
    const removed = new Uint8Array(sets.length);
    const member = new Uint8Array(inverse.length);
    for (let a = 0; a < sets.length; a += 1) {
        const own = sets[a];
        if (removed[a] || own.length === 0) continue;
        if (limits.now() > limits.deadline) return undefined;
        let rare = own[0];
        for (const value of own) {
            if (inverse[value].length < inverse[rare].length) rare = value;
        }
        for (const b of inverse[rare]) {
            const other = sets[b];
            if (a === b || removed[b] || other.length < own.length) continue;
            if (other.length === own.length && (removeSupersets ? a > b : b > a)) continue;
            for (const value of other) member[value] = 1;
            const contained = own.every(value => member[value] === 1);
            for (const value of other) member[value] = 0;
            if (!contained) continue;
            if (removeSupersets) {
                removed[b] = 1;
            } else {
                removed[a] = 1;
                break;
            }
        }
    }
    return removed;
};

/**
 * Finds the smallest set of solutions covering every queue.
 * @param coverage For each solution id, the indices of the queues it clears. Queues no solution
 *     clears are ignored.
 */
export const findPcFinderMinimal = (
    coverage: { id: string; queues: number[] }[], limits: PcFinderMinimalLimits,
): PcFinderMinimal => {
    // Queues reached by the same solutions are one element: covering one covers all of them
    const elementOf = new Map<string, number>();
    const byQueue = new Map<number, number[]>();
    coverage.forEach(({ queues }, solution) => {
        for (const queue of queues) {
            const list = byQueue.get(queue);
            if (list === undefined) {
                byQueue.set(queue, [solution]);
            } else if (list[list.length - 1] !== solution) {
                list.push(solution);
            }
        }
    });
    const elements: number[][] = [];
    byQueue.forEach((solutions) => {
        const key = solutions.join(',');
        if (!elementOf.has(key)) {
            elementOf.set(key, elements.length);
            elements.push(solutions);
        }
    });
    const { chosen, optimal } = findMinimalCover(elements, coverage.length, limits);
    return { optimal, ids: chosen.map(solution => coverage[solution].id) };
};

/**
 * The smallest set of candidates that has a member in every element.
 * @param elements Per element, the candidates (0 to candidateCount - 1) in it, ascending and without
 *     repeats; each element is a distinct set. The order decides which cover wins a tie.
 */
export const findMinimalCover = (
    elements: number[][], candidateCount: number, limits: PcFinderMinimalLimits,
): { chosen: number[]; optimal: boolean } => {
    if (elements.length === 0) {
        return { chosen: [], optimal: true };
    }

    const solutionCount = candidateCount;
    // A harder queue makes easier ones redundant. Conversely a solution that covers more
    // queues can replace a weaker one. Alternate the two reductions until neither changes.
    let candidates = elements;
    const forced: number[] = [];
    let reduced = true;
    while (candidates.length > 0) {
        const bySolution = transpose(candidates, solutionCount);
        const weaker = dominated(bySolution, candidates, false, limits);
        if (!weaker) { reduced = false; break; }
        const rows = candidates.map(row => row.filter(solution => !weaker[solution]));
        const redundant = dominated(rows, transpose(rows, solutionCount), true, limits);
        if (!redundant) { reduced = false; break; }
        candidates = rows.filter((row, index) => {
            if (redundant[index]) return false;
            // Every other queue this solution covers was just removed as a superset.
            if (row.length > 1) return true;
            forced.push(row[0]);
            return false;
        });
        if (candidates.length === rows.length) break;
    }
    candidates.sort((a, b) => a.length - b.length);
    const elementsOf = transpose(candidates, solutionCount);
    for (const row of candidates) {
        row.sort((a, b) => elementsOf[b].length - elementsOf[a].length || a - b);
    }

    // Greedy cover: the starting upper bound
    const greedy = (): number[] => {
        const covered = new Uint8Array(candidates.length);
        let remaining = candidates.length;
        const chosen: number[] = [];
        while (remaining > 0) {
            let best = -1;
            let bestGain = 0;
            for (let solution = 0; solution < solutionCount; solution += 1) {
                if (elementsOf[solution].length === 0) {
                    continue;
                }
                let gain = 0;
                for (const element of elementsOf[solution]) {
                    gain += covered[element] ? 0 : 1;
                }
                if (gain > bestGain) {
                    best = solution;
                    bestGain = gain;
                }
            }
            chosen.push(best);
            for (const element of elementsOf[best]) {
                if (!covered[element]) {
                    covered[element] = 1;
                    remaining -= 1;
                }
            }
        }
        return chosen;
    };

    let best = greedy();
    let optimal = true;

    // Branch and bound: branch on the uncovered element with the fewest live candidates. A candidate tried
    // in an earlier branch is banned in the later ones, so no cover is visited twice
    const coverCount = new Int32Array(candidates.length);
    const banned = new Uint8Array(solutionCount);
    const mark = new Int32Array(solutionCount);
    let markStamp = 0;
    const chosen: number[] = [];
    let nodes = 0;
    const nodeLimit = limits.nodeLimit ?? PC_FINDER_MINIMAL_NODE_LIMIT;

    const choose = (solution: number, delta: number) => {
        for (const element of elementsOf[solution]) {
            coverCount[element] += delta;
        }
    };

    const visit = (): void => {
        nodes += 1;
        if (nodes > nodeLimit || (nodes % CLOCK_INTERVAL === 0 && limits.now() > limits.deadline)) {
            optimal = false;
        }
        if (!optimal) {
            return;
        }
        // Lower bound: uncovered elements that share no live candidate each need their own solution
        markStamp += 1;
        let branch = -1;
        let branchSize = Infinity;
        let bound = 0;
        for (let element = 0; element < candidates.length; element += 1) {
            if (coverCount[element] > 0) {
                continue;
            }
            let size = 0;
            let free = true;
            for (const solution of candidates[element]) {
                if (banned[solution]) continue;
                size += 1;
                if (mark[solution] === markStamp) free = false;
            }
            if (size === 0) {
                return;
            }
            if (size < branchSize) {
                branch = element;
                branchSize = size;
            }
            // As soon as the disjoint queues rule out an improvement, the branch choice is irrelevant.
            if (free) {
                bound += 1;
                if (chosen.length + bound >= best.length) return;
                for (const solution of candidates[element]) {
                    mark[solution] = markStamp;
                }
            }
        }
        if (branch === -1) {
            if (chosen.length < best.length) {
                best = chosen.slice();
            }
            return;
        }
        const tried: number[] = [];
        for (const solution of candidates[branch]) {
            if (banned[solution]) {
                continue;
            }
            chosen.push(solution);
            choose(solution, 1);
            visit();
            choose(solution, -1);
            chosen.pop();
            if (!optimal) {
                break;
            }
            banned[solution] = 1;
            tried.push(solution);
        }
        for (const solution of tried) {
            banned[solution] = 0;
        }
    };

    if (reduced) {
        visit();
    } else {
        optimal = false;
    }
    return { optimal, chosen: forced.concat(best) };
};
