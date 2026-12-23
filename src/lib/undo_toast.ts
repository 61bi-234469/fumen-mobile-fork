import { Screens } from './enums';
import { State } from '../states';
import { getEditorBottomMetrics } from '../views/editor/responsive_layout';
import { i18n } from '../locales/keys';

declare const M: any;

const TOAST_BOTTOM_GAP = 6;
const LIST_TOOLS_HEIGHT = 50;

// Height of the chrome an undo toast has to clear: the bottom toolbar, plus the comment field in the editor.
export const getUndoToastBottomOffset = (state: Readonly<State>, screen: Screens = state.mode.screen): number => {
    if (screen !== Screens.Editor) {
        return LIST_TOOLS_HEIGHT;
    }
    const { commentHeight, toolsHeight } = getEditorBottomMetrics(state.display.height);
    return toolsHeight + commentHeight;
};

/**
 * Show a toast with an Undo action at the bottom center. The Undo listener is attached to the created
 * toast element and detached on click / when the toast finishes.
 */
export const showUndoToast = ({ message, datatest, bottomOffset, onUndo, displayLength = 2000 }: {
    message: string,
    datatest: string,
    bottomOffset: number,
    onUndo: () => void,
    displayLength?: number,
}) => {
    const toast = M.toast({
        displayLength,
        html: '<span class="undo-toast-message"></span>'
            + `<button class="btn-flat toast-action" datatest="${datatest}"></button>`,
        classes: 'undo-toast',
    });
    toast.el.style.bottom = `${bottomOffset + TOAST_BOTTOM_GAP}px`;

    const messageElement = toast.el.querySelector('.undo-toast-message');
    if (messageElement) {
        // textContent (not innerHTML) so no markup is ever injected
        messageElement.textContent = message;
    }
    const undoButton = toast.el.querySelector('.toast-action');
    if (undoButton) {
        undoButton.textContent = i18n.Toast.Undo();
        const onclick = () => {
            undoButton.removeEventListener('click', onclick);
            onUndo();
            toast.dismiss();
        };
        undoButton.addEventListener('click', onclick);
        toast.options.completeCallback = () => {
            undoButton.removeEventListener('click', onclick);
        };
    }
};
