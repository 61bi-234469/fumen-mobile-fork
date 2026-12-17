import { findPcFinderMinimal } from '../minimal';

const unlimited = { now: () => 0, deadline: 1 };

const coverage = (sets: { [id: string]: number[] }) => (
    Object.keys(sets).map(id => ({ id, queues: sets[id] }))
);

const covers = (sets: { [id: string]: number[] }, ids: string[]): boolean => {
    const covered = new Set<number>();
    ids.forEach(id => sets[id].forEach(queue => covered.add(queue)));
    const all = new Set<number>();
    Object.keys(sets).forEach(id => sets[id].forEach(queue => all.add(queue)));
    return covered.size === all.size;
};

// Smallest cover size by trying every subset; only for small inputs
const bruteForce = (sets: { [id: string]: number[] }): number => {
    const ids = Object.keys(sets);
    let best = ids.length;
    for (let mask = 1; mask < 1 << ids.length; mask += 1) {
        const chosen = ids.filter((_, index) => (mask & (1 << index)) !== 0);
        if (chosen.length < best && covers(sets, chosen)) {
            best = chosen.length;
        }
    }
    return best;
};

describe('pc finder minimal solution set', () => {
    test('nothing to cover gives an empty set', () => {
        expect(findPcFinderMinimal([], unlimited)).toEqual({ ids: [], optimal: true });
    });

    test('a solution that clears every queue is the whole set', () => {
        const sets = { a: [0, 1], b: [0, 1, 2, 3], c: [2, 3] };
        expect(findPcFinderMinimal(coverage(sets), unlimited)).toEqual({ ids: ['b'], optimal: true });
    });

    test('a queue only one solution clears forces that solution', () => {
        const sets = { a: [0, 1, 2], b: [2, 3], c: [3] };
        const result = findPcFinderMinimal(coverage(sets), unlimited);
        expect(result.optimal).toBe(true);
        expect(result.ids.slice().sort()).toEqual(['a', 'b']);
    });

    test('beats the greedy choice when the largest solution is a trap', () => {
        // Greedy takes c (6 queues) and then needs a and b anyway; a + b alone is enough
        const sets = { a: [0, 1, 2, 3, 4, 5, 6], b: [7, 8, 9, 10, 11, 12, 13], c: [3, 4, 5, 6, 7, 8, 9, 10] };
        const result = findPcFinderMinimal(coverage(sets), unlimited);
        expect(result.optimal).toBe(true);
        expect(result.ids.slice().sort()).toEqual(['a', 'b']);
    });

    test('of solutions that clear the same queues the first one stays', () => {
        const sets = { a: [0, 1], b: [0, 1] };
        expect(findPcFinderMinimal(coverage(sets), unlimited)).toEqual({ ids: ['a'], optimal: true });
    });

    test('forced solutions survive reduction of redundant queues and a later search cutoff', () => {
        const sets = { a: [0, 1], b: [1, 2, 3], c: [2, 4], d: [3, 4] };
        const result = findPcFinderMinimal(coverage(sets), { ...unlimited, nodeLimit: 0 });
        expect(result.optimal).toBe(false);
        expect(result.ids).toContain('a');
        expect(covers(sets, result.ids)).toBe(true);
    });

    test('matches an exhaustive search on random inputs', () => {
        let seed = 12345;
        const random = (n: number): number => {
            seed = (seed * 1103515245 + 12345) % 2147483648;
            return seed % n;
        };
        for (let round = 0; round < 60; round += 1) {
            const solutionCount = 3 + random(8);
            const queueCount = 4 + random(20);
            const sets: { [id: string]: number[] } = {};
            for (let solution = 0; solution < solutionCount; solution += 1) {
                const queues: number[] = [];
                for (let queue = 0; queue < queueCount; queue += 1) {
                    if (random(3) === 0) {
                        queues.push(queue);
                    }
                }
                sets[`s${solution}`] = queues;
            }
            const result = findPcFinderMinimal(coverage(sets), unlimited);
            expect(result.optimal).toBe(true);
            expect(covers(sets, result.ids)).toBe(true);
            expect(result.ids.length).toBe(bruteForce(sets));
        }
    });

    test('a spent budget still returns a cover, marked as not proven', () => {
        let clock = 0;
        const limits = { now: () => (clock += 1), deadline: 0 };
        const sets: { [id: string]: number[] } = {};
        for (let solution = 0; solution < 40; solution += 1) {
            sets[`s${solution}`] = [solution, (solution + 1) % 40, (solution + 7) % 40];
        }
        const result = findPcFinderMinimal(coverage(sets), limits);
        expect(result.optimal).toBe(false);
        expect(covers(sets, result.ids)).toBe(true);
    });

    test('a spent node budget stops the search even when the clock stands still', () => {
        const sets: { [id: string]: number[] } = {};
        for (let solution = 0; solution < 40; solution += 1) {
            sets[`s${solution}`] = [solution, (solution + 1) % 40, (solution + 7) % 40];
        }
        const result = findPcFinderMinimal(coverage(sets), { ...unlimited, nodeLimit: 10 });
        expect(result.optimal).toBe(false);
        expect(covers(sets, result.ids)).toBe(true);
    });
});
