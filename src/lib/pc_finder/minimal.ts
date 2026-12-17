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
    if (elements.length === 0) {
        return { ids: [], optimal: true };
    }

    const solutionCount = coverage.length;
    const elementsOf: number[][] = coverage.map(() => []);
    elements.forEach((solutions, element) => {
        for (const solution of solutions) {
            elementsOf[solution].push(element);
        }
    });

    // A solution whose elements another solution also covers is never needed. Of equal ones the first stays
    const alive = new Uint8Array(solutionCount);
    const member = new Uint8Array(elements.length);
    for (let a = 0; a < solutionCount; a += 1) {
        alive[a] = elementsOf[a].length > 0 ? 1 : 0;
    }
    let reduced = true;
    for (let a = 0; a < solutionCount && reduced; a += 1) {
        if (!alive[a]) {
            continue;
        }
        if (limits.now() > limits.deadline) {
            reduced = false;
            break;
        }
        const own = elementsOf[a];
        let smallest = own[0];
        for (const element of own) {
            if (elements[element].length < elements[smallest].length) {
                smallest = element;
            }
        }
        for (const b of elements[smallest]) {
            if (b === a || !alive[b] || elementsOf[b].length < own.length) {
                continue;
            }
            if (elementsOf[b].length === own.length && b > a) {
                continue;
            }
            for (const element of elementsOf[b]) {
                member[element] = 1;
            }
            const covers = own.every(element => member[element] === 1);
            for (const element of elementsOf[b]) {
                member[element] = 0;
            }
            if (covers) {
                alive[a] = 0;
                break;
            }
        }
    }
    const candidates: number[][] = elements.map(solutions => solutions.filter(solution => alive[solution] === 1));

    // Greedy cover: the starting upper bound
    const greedy = (): number[] => {
        const covered = new Uint8Array(elements.length);
        let remaining = elements.length;
        const chosen: number[] = [];
        while (remaining > 0) {
            let best = -1;
            let bestGain = 0;
            for (let solution = 0; solution < solutionCount; solution += 1) {
                if (!alive[solution]) {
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
    const coverCount = new Int32Array(elements.length);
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
        const open: number[] = [];
        for (let element = 0; element < elements.length; element += 1) {
            if (coverCount[element] > 0) {
                continue;
            }
            let size = 0;
            for (const solution of candidates[element]) {
                size += banned[solution] ? 0 : 1;
            }
            if (size === 0) {
                return;
            }
            if (size < branchSize) {
                branch = element;
                branchSize = size;
            }
            open.push(element);
        }
        if (branch === -1) {
            if (chosen.length < best.length) {
                best = chosen.slice();
            }
            return;
        }
        for (const element of open) {
            let free = true;
            for (const solution of candidates[element]) {
                if (!banned[solution] && mark[solution] === markStamp) {
                    free = false;
                    break;
                }
            }
            if (free) {
                bound += 1;
                for (const solution of candidates[element]) {
                    mark[solution] = markStamp;
                }
            }
        }
        if (chosen.length + bound >= best.length) {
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
    return { optimal, ids: best.map(solution => coverage[solution].id) };
};
