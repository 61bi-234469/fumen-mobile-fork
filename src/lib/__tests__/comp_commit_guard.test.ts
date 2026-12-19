/** @jest-environment jsdom */

import { Screens } from '../enums';
import { hasPendingComp, initCompCommitOnOutsidePress, isOutsideField } from '../comp_commit_guard';

const stateOf = (inferences: number[], screen: Screens = Screens.Editor) => ({
    mode: { screen },
    events: { inferences },
});

const pointerDown = (element: Element) => {
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
};

describe('comp commit guard', () => {
    let field: HTMLElement;
    let fieldCanvas: HTMLElement;
    let button: HTMLElement;

    beforeEach(() => {
        document.body.innerHTML = '<div id="canvas-container"><canvas></canvas></div><button>SOLVE</button>';
        field = document.getElementById('canvas-container')!;
        fieldCanvas = field.querySelector('canvas')!;
        button = document.querySelector('button')!;
    });

    test('a COMP set is pending only in the editor and once it has four cells', () => {
        expect(hasPendingComp(stateOf([0, 1, 2, 3]))).toBe(true);
        expect(hasPendingComp(stateOf([0, 1, 2]))).toBe(false);
        expect(hasPendingComp(stateOf([0, 1, 2, 3], Screens.ListView))).toBe(false);
    });

    test('only presses outside the field container count as outside', () => {
        expect(isOutsideField(fieldCanvas)).toBe(false);
        expect(isOutsideField(field)).toBe(false);
        expect(isOutsideField(button)).toBe(true);
        expect(isOutsideField(document)).toBe(true);
        expect(isOutsideField(null)).toBe(true);
    });

    test('a press outside the field commits a pending COMP before the control handles it', () => {
        const calls: string[] = [];
        let state = stateOf([0, 1, 10, 11]);
        initCompCommitOnOutsidePress(() => state, () => calls.push('commit'), document);
        button.addEventListener('pointerdown', () => calls.push('button'));

        pointerDown(fieldCanvas);
        expect(calls).toEqual([]);

        pointerDown(button);
        expect(calls).toEqual(['commit', 'button']);

        calls.length = 0;
        state = stateOf([0, 1, 10]);
        pointerDown(button);
        expect(calls).toEqual(['button']);
    });
});
