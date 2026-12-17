// Slow reference for spins, written only on the editor's own modules: Field, the kick test functions and
// evaluatePlacement. Every pose is walked from the real spawn, and every rotation that ends in a pose is
// kept as evidence for it, as INPUT would record it.
import { Piece, Rotation } from '../../../enums';
import { Field } from '../../../fumen/field';
import { InputRotationEvidence } from '../../../comment_metadata';
import { evaluatePlacement, InputRulesPreset, PlacementResult } from '../../../input_stats';
import { createSpawnMove, getBlockPositions } from '../../../piece';
import { testLeftRotation, testRightRotation } from '../../../srs';
import { test180Rotation, testLeftRotationSrsPlus, testRightRotationSrsPlus } from '../../../srs_plus';
import { PcFinderRules } from '../../engine';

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

export const presetOf = (rules: PcFinderRules): InputRulesPreset => (
    rules.rotationSystem === 'srsPlus' ? 'tetrioS2' : 'ppt'
);

export const SPIN_RANK: { [spin: string]: number } = { none: 0, mini: 1, full: 2 };

export interface RefPlacement {
    cells: number[];
    // The pose and evidence behind the best result; the result is what evaluatePlacement says for them
    rotation: Rotation;
    x: number;
    y: number;
    evidence?: InputRotationEvidence;
    result: PlacementResult;
}

interface Pose { rot: Rotation; x: number; y: number; }

// Resting placements inside the bottom h rows, keyed by their sorted cells, each with its best spin.
// Soft drop only: with hard drop only a rotation never ends inside these rows, so there is no spin to check
export const refSpinPlacements = (
    field: Field, h: number, piece: Piece, rules: PcFinderRules,
): Map<string, RefPlacement> => {
    if (!rules.softdrop) {
        throw new Error('the spin reference walks soft-drop moves only');
    }
    const out = new Map<string, RefPlacement>();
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
        if (field.canPut(piece, s.rot, s.x - 1, s.y)) {
            push({ ...s, x: s.x - 1 });
        }
        if (field.canPut(piece, s.rot, s.x + 1, s.y)) {
            push({ ...s, x: s.x + 1 });
        }
        if (field.canPut(piece, s.rot, s.x, s.y - 1)) {
            push({ ...s, y: s.y - 1 });
        }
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
            if (index < 0) {
                continue;
            }
            const target = { rot: test.rotation, x: test.test[index][0] + s.x, y: test.test[index][1] + s.y };
            push(target);
            const list = evidence.get(key(target)) || [];
            list.push({ direction: test.direction, kickIndex: index });
            evidence.set(key(target), list);
        }
    }
    const preset = presetOf(rules);
    poses.forEach((s, poseKey) => {
        if (field.canPut(piece, s.rot, s.x, s.y - 1)) {
            return;
        }
        const cells = getBlockPositions(piece, s.rot, s.x, s.y).map(([bx, by]) => by * 10 + bx).sort((a, b) => a - b);
        if (!cells.every(c => c < h * 10)) {
            return;
        }
        const move = { type: piece, rotation: s.rot, coordinate: { x: s.x, y: s.y } };
        const candidates: (InputRotationEvidence | undefined)[] = [undefined, ...(evidence.get(poseKey) || [])];
        for (const ev of candidates) {
            const result = evaluatePlacement(field, move, preset, ev);
            const cellsKey = cells.join(',');
            const known = out.get(cellsKey);
            if (known === undefined || SPIN_RANK[known.result.spin] < SPIN_RANK[result.spin]) {
                out.set(cellsKey, { cells, result, rotation: s.rot, x: s.x, y: s.y, evidence: ev });
            }
        }
    });
    return out;
};
