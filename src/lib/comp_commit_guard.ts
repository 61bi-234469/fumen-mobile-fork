import { Screens } from './enums';

// A COMP set that resolves into a mino is drawn as one, but it stays in events.inferences until
// something commits it, and everything else reads the page. A tap on the field commits it through
// the field handlers; a press anywhere else (a button, a menu, a panel) commits it here first, so the
// control acts on the page the editor shows. Edit shortcuts do the same in actions/shortcuts.ts.

export const FIELD_CONTAINER_SELECTOR = '#canvas-container';

interface CompState {
    mode?: { screen: Screens };
    events?: { inferences?: number[] };
}

// Fewer than four cells cannot form a mino. A set that does not resolve is left as it is by the commit.
export const hasPendingComp = (state: CompState): boolean => (
    state.mode?.screen === Screens.Editor && 4 <= (state.events?.inferences?.length ?? 0)
);

export const isOutsideField = (target: EventTarget | null): boolean => {
    const element = target as Element | null;
    if (element === null || typeof element.closest !== 'function') {
        return true;
    }
    return element.closest(FIELD_CONTAINER_SELECTOR) === null;
};

export const initCompCommitOnOutsidePress = (
    getState: () => CompState,
    commit: () => void,
    target: Pick<Document, 'addEventListener'> = document,
) => {
    // Capture runs before the control's own handlers, and pointerdown before the click or
    // pointerup that the rail and tool buttons act on.
    target.addEventListener('pointerdown', (event: Event) => {
        if (hasPendingComp(getState()) && isOutsideField(event.target)) {
            commit();
        }
    }, true);
};
