// Slow reference for the Cover engine, written only on the editor's own modules: Field, the kick test
// functions and evaluatePlacement. Every pose is walked from the real spawn on the whole 23-row board,
// and every order of placements a queue allows is tried, with no memo and no graph.
import { InputRotationEvidence } from '../../../comment_metadata';
import { Piece, Rotation } from '../../../enums';
import { Field } from '../../../fumen/field';
import { advanceStats, evaluatePlacement, InputStats, PlacementResult } from '../../../input_stats';
import { PcFinderCondition } from '../../../pc_finder/types';
import { createSpawnMove, getBlockPositions } from '../../../piece';
import { testLeftRotation, testRightRotation } from '../../../srs';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../../../srs_plus';
import { CoverPlacement } from '../../types';

export interface RefRules {
    rotationSystem: 'srs' | 'srsPlus';
    use180: boolean;
    softdrop: boolean;
}

export const SPIN_RANK: { [spin: string]: number } = { none: 0, mini: 1, full: 2 };

export const toField = (rows: number[]): Field => {
    const field = new Field({});
    rows.forEach((row, y) => {
        for (let x = 0; x < 10; x += 1) {
            if ((row >> x) & 1) {
                field.setToPlayField(x + y * 10, Piece.Gray);
            }
        }
    });
    return field;
};

export interface RefLanding {
    cells: number[];
    rotation: Rotation;
    x: number;
    y: number;
    evidence?: InputRotationEvidence;
    result: PlacementResult;
    // Of all poses that rest on these cells, the one with the lowest rotation, then the highest, then the leftmost
    first: Pose;
}

interface Pose { rot: Rotation; x: number; y: number; }

export const comparePoses = (a: Pose, b: Pose): number => a.rot - b.rot || b.y - a.y || a.x - b.x;

// Resting placements on the whole board, keyed by their sorted screen cells, each with its best spin
export const refLandings = (field: Field, piece: Piece, rules: RefRules): Map<string, RefLanding> => {
    const out = new Map<string, RefLanding>();
    const spawn = createSpawnMove(piece, true);
    if (!field.canPut(piece, spawn.rotation, spawn.coordinate.x, spawn.coordinate.y)) {
        return out;
    }
    const key = (s: Pose) => `${s.rot},${s.x},${s.y}`;
    const poses = new Map<string, Pose>();
    const evidence = new Map<string, InputRotationEvidence[]>();
    const queue: Pose[] = [];
    const push = (s: Pose) => {
        if (!poses.has(key(s))) {
            poses.set(key(s), s);
            queue.push(s);
        }
    };
    const srsPlus = rules.rotationSystem === 'srsPlus';
    push({ rot: spawn.rotation, x: spawn.coordinate.x, y: spawn.coordinate.y });
    for (let head = 0; head < queue.length; head += 1) {
        const s = queue[head];
        if (field.canPut(piece, s.rot, s.x - 1, s.y)) push({ ...s, x: s.x - 1 });
        if (field.canPut(piece, s.rot, s.x + 1, s.y)) push({ ...s, x: s.x + 1 });
        if (rules.softdrop && field.canPut(piece, s.rot, s.x, s.y - 1)) push({ ...s, y: s.y - 1 });
        const tests: { direction: InputRotationEvidence['direction']; rotation: Rotation; test: number[][] }[] = [
            {
                direction: 'cw',
                ...(srsPlus ? testRightRotationSrsPlus(piece, s.rot) : testRightRotation(piece, s.rot)),
            },
            {
                direction: 'ccw',
                ...(srsPlus ? testLeftRotationSrsPlus(piece, s.rot) : testLeftRotation(piece, s.rot)),
            },
        ];
        if (srsPlus && rules.use180) {
            tests.push({ direction: '180', ...test180Rotation(piece, s.rot) });
        }
        for (const test of tests) {
            const index = test.test.findIndex(v => field.canPut(piece, test.rotation, v[0] + s.x, v[1] + s.y));
            if (index < 0) continue;
            const target = { rot: test.rotation, x: test.test[index][0] + s.x, y: test.test[index][1] + s.y };
            push(target);
            const list = evidence.get(key(target)) || [];
            list.push({ direction: test.direction, kickIndex: index });
            evidence.set(key(target), list);
        }
    }
    const preset = srsPlus ? 'tetrioS2' : 'ppt';
    const record = (s: Pose, candidates: (InputRotationEvidence | undefined)[]) => {
        const cells = getBlockPositions(piece, s.rot, s.x, s.y).map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b);
        const move = { type: piece, rotation: s.rot, coordinate: { x: s.x, y: s.y } };
        for (const ev of candidates) {
            const result = evaluatePlacement(field, move, preset, ev);
            const cellsKey = cells.join(',');
            const known = out.get(cellsKey);
            const first = known === undefined || comparePoses(s, known.first) < 0 ? s : known.first;
            if (known === undefined || SPIN_RANK[known.result.spin] < SPIN_RANK[result.spin]) {
                out.set(cellsKey, { cells, result, first, rotation: s.rot, x: s.x, y: s.y, evidence: ev });
            } else {
                known.first = first;
            }
        }
    };
    poses.forEach((s, poseKey) => {
        if (rules.softdrop) {
            if (!field.canPut(piece, s.rot, s.x, s.y - 1)) {
                record(s, [undefined, ...(evidence.get(poseKey) || [])]);
            }
            return;
        }
        // Hard drop only: drop straight down; the rotation counts only when the piece does not fall
        let y = s.y;
        while (field.canPut(piece, s.rot, s.x, y - 1)) y -= 1;
        record({ ...s, y }, y === s.y ? [undefined, ...(evidence.get(poseKey) || [])] : [undefined]);
    });
    return out;
};

// The same landings kept per filled cells: refCanBuild comes to the same board from many queues
const landingsOf = new Map<string, Map<string, RefLanding>>();
const cachedLandings = (field: Field, piece: Piece, rules: RefRules): Map<string, RefLanding> => {
    let key = `${piece},${rules.rotationSystem},${rules.use180},${rules.softdrop}:`;
    for (let y = 0; y < 23; y += 1) {
        let row = 0;
        for (let x = 0; x < 10; x += 1) if (field.get(x, y) !== Piece.Empty) row |= 1 << x;
        key += `${row.toString(32)}.`;
    }
    let landings = landingsOf.get(key);
    if (landings === undefined) {
        landings = refLandings(field, piece, rules);
        landingsOf.set(key, landings);
    }
    return landings;
};

// The condition as INPUT would judge the sequence: a T-spin or Quad among its placements (evaluatePlacement),
// or B2B never broken (advanceStats, from an active B2B)
interface RefConditionState { met: boolean; stats: InputStats; }

const refStep = (
    state: RefConditionState, result: PlacementResult, condition: PcFinderCondition, rules: RefRules,
): RefConditionState => {
    const preset = rules.rotationSystem === 'srsPlus' ? 'tetrioS2' : 'ppt';
    let met = state.met;
    if (condition.kind === 'tspin' && result.piece === Piece.T && result.clearedLines > 0
        && SPIN_RANK[result.spin] >= (condition.mini ? 1 : 2)
        && (condition.lines === 0 || result.clearedLines === condition.lines)) {
        met = true;
    }
    if (condition.kind === 'quad' && result.clearedLines === 4) met = true;
    return { met, stats: advanceStats(state.stats, result, preset) };
};

const refSatisfied = (state: RefConditionState, condition: PcFinderCondition): boolean => {
    switch (condition.kind) {
    case 'tspin':
    case 'quad':
        return state.met;
    case 'b2b':
        return state.stats.b2bChain > 0;
    default:
        return true;
    }
};

// Whether the queue can build the whole setup (meeting the condition, if given): every order the hold rules
// allow, every placement that matches the piece, each judged on the board as it stands with Field and the
// reference flood
export const refCanBuild = (
    baseRows: number[], placements: CoverPlacement[], hold: Piece | 0, draws: Piece[], useHold: boolean,
    rules: RefRules, condition: PcFinderCondition = { kind: 'none' },
): boolean => {
    const n = placements.length;
    const full = (1 << n) - 1;
    const visit = (
        mask: number, field: Field, trackedOf: number[], nextId: number, h: Piece | 0, i: number,
        state: RefConditionState,
    ): boolean => {
        if (condition.kind === 'b2b' && !refSatisfied(state, condition)) return false;
        if (mask === full) return refSatisfied(state, condition);
        const options: { piece: Piece; hold: Piece | 0; i: number }[] = [];
        if (i < draws.length) options.push({ piece: draws[i], hold: h, i: i + 1 });
        if (useHold) {
            if (h !== 0 && i < draws.length) options.push({ piece: h, hold: draws[i], i: i + 1 });
            if (h === 0 && i + 1 < draws.length) options.push({ piece: draws[i + 1], hold: draws[i], i: i + 2 });
            if (h !== 0 && i >= draws.length) options.push({ i, piece: h, hold: 0 });
        }
        for (const option of options) {
            const landings = cachedLandings(field, option.piece, rules);
            for (let j = 0; j < n; j += 1) {
                if ((mask >> j) & 1 || placements[j].piece !== option.piece) continue;
                const screen: number[] = [];
                for (const cell of placements[j].cells) {
                    const y = trackedOf.indexOf(Math.floor(cell / 10));
                    if (y < 0) break;
                    screen.push(y * 10 + cell % 10);
                }
                if (screen.length !== 4) continue;
                const landing = landings.get(screen.sort((a, b) => a - b).join(','));
                if (landing === undefined) continue;
                const next = field.copy();
                const { rotation, x, y } = landing;
                next.put({ rotation, type: option.piece, coordinate: { x, y } });
                const nextTracked: number[] = [];
                for (let y = 0; y < 23; y += 1) {
                    let filled = true;
                    for (let x = 0; x < 10; x += 1) if (next.get(x, y) === Piece.Empty) filled = false;
                    if (!filled) nextTracked.push(trackedOf[y]);
                }
                let id = nextId;
                while (nextTracked.length < 23) {
                    nextTracked.push(id);
                    id += 1;
                }
                next.clearLine();
                const nextState = refStep(state, landing.result, condition, rules);
                if (visit(mask | (1 << j), next, nextTracked, id, option.hold, option.i, nextState)) return true;
            }
        }
        return false;
    };
    const tracked: number[] = [];
    for (let r = 0; r < 23; r += 1) tracked.push(r);
    const start: RefConditionState = {
        met: false, stats: { b2bChain: 1, renChain: 0, pieces: 0, lines: 0, perfectClears: 0 },
    };
    return visit(0, toField(baseRows), tracked, 23, useHold ? hold : 0, 0, start);
};

// A setup that some order surely builds: n random reachable placements made one after another on the board,
// in tracked coordinates. Pieces are drawn from `pieces` with `random`
export const randomSetup = (
    baseRows: number[], n: number, rules: RefRules, random: () => number,
    pieces: Piece[] = [Piece.I, Piece.L, Piece.O, Piece.Z, Piece.T, Piece.J, Piece.S],
): CoverPlacement[] => {
    let field = toField(baseRows);
    let tracked: number[] = [];
    for (let r = 0; r < 23; r += 1) tracked.push(r);
    let nextId = 23;
    const result: CoverPlacement[] = [];
    for (let attempt = 0; result.length < n && attempt < n * 20; attempt += 1) {
        const piece = pieces[Math.floor(random() * pieces.length)];
        const landings = Array.from(refLandings(field, piece, rules).values())
            // Keep it low so later pieces still fit; prefer placements that touch the floor or the stack
            .filter(landing => landing.cells.every(cell => cell < 120));
        if (landings.length === 0) continue;
        const landing = landings[Math.floor(random() * landings.length)];
        result.push({
            piece,
            cells: landing.cells.map(cell => tracked[Math.floor(cell / 10)] * 10 + cell % 10).sort((a, b) => a - b),
        });
        const next = field.copy();
        next.put({ type: piece, rotation: landing.rotation, coordinate: { x: landing.x, y: landing.y } });
        const nextTracked: number[] = [];
        for (let y = 0; y < 23; y += 1) {
            let filled = true;
            for (let x = 0; x < 10; x += 1) if (next.get(x, y) === Piece.Empty) filled = false;
            if (!filled) nextTracked.push(tracked[y]);
        }
        while (nextTracked.length < 23) {
            nextTracked.push(nextId);
            nextId += 1;
        }
        next.clearLine();
        field = next;
        tracked = nextTracked;
    }
    return result;
};
