import { Component } from '../../lib/types';
import { h } from 'hyperapp';
import { main } from '../../actions';
import konva from 'konva';

interface Props {
    fieldBlocks: konva.Rect[];
    sentBlocks: konva.Rect[];
    fieldLayer: konva.Layer;
    actions: {
        ontouchStartField(data: { index: number }): void;
        ontouchMoveField(data: { index: number }): void;

        ontouchStartSentLine(data: { index: number }): void;
        ontouchMoveSentLine(data: { index: number }): void;

        ontouchEnd(): void;

        resetFieldTouchTrail(): void;

        onrightStartField(data: { index: number }): void;
        onrightMoveField(data: { index: number }): void;
        onrightStartSentLine(data: { index: number }): void;
        onrightMoveSentLine(data: { index: number }): void;
        onrightEnd(): void;
    };
}

const bodyClickListner = function (e: any) {
    if (!e.target || (e.target as HTMLElement).nodeName !== 'DIV') {
        return;
    }
    main.fixInferencePiece();
};

// Windows fires `contextmenu` after `mouseup`, possibly in a later task (e.g. Firefox WM_CONTEXTMENU).
// Suppress a single contextmenu within this window after a right-drag ends, then clear on next input or blur.
export const RIGHT_DRAG_CONTEXTMENU_SUPPRESS_MS = 500;

export interface RightDragGuardTarget {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean): void;
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean): void;
}

export interface RightDragGuardOptions {
    isRightDragging: () => boolean;
    onRightDragEnd: () => void;
    now?: () => number;
    suppressWindowMs?: number;
}

export const attachRightDragContextMenuGuard = (
    target: RightDragGuardTarget,
    options: RightDragGuardOptions,
): (() => void) => {
    const now = options.now ?? (() => performance.now());
    const suppressWindowMs = options.suppressWindowMs ?? RIGHT_DRAG_CONTEXTMENU_SUPPRESS_MS;
    let lastRightMouseUpAt: number | null = null;

    const resetPendingAndDrag = () => {
        lastRightMouseUpAt = null;
        if (options.isRightDragging()) {
            options.onRightDragEnd();
        }
    };

    const onMouseUp: EventListener = (event) => {
        const mouseEvent = event as MouseEvent;
        if (options.isRightDragging() && mouseEvent.button === 2) {
            lastRightMouseUpAt = now();
            options.onRightDragEnd();
        }
    };

    const onContextMenu: EventListener = (event) => {
        if (lastRightMouseUpAt === null) {
            return;
        }
        const elapsed = now() - lastRightMouseUpAt;
        lastRightMouseUpAt = null;
        if (elapsed >= 0 && elapsed <= suppressWindowMs) {
            event.preventDefault();
        }
    };

    const onInputDown: EventListener = () => {
        resetPendingAndDrag();
    };

    const onBlur: EventListener = () => {
        resetPendingAndDrag();
    };

    target.addEventListener('mouseup', onMouseUp, true);
    target.addEventListener('contextmenu', onContextMenu, true);
    target.addEventListener('pointerdown', onInputDown, true);
    target.addEventListener('mousedown', onInputDown, true);
    // Use bubble phase so only window blur (not descendant focus changes) resets drag state.
    target.addEventListener('blur', onBlur, false);

    return () => {
        lastRightMouseUpAt = null;
        target.removeEventListener('mouseup', onMouseUp, true);
        target.removeEventListener('contextmenu', onContextMenu, true);
        target.removeEventListener('pointerdown', onInputDown, true);
        target.removeEventListener('mousedown', onInputDown, true);
        target.removeEventListener('blur', onBlur, false);
    };
};

// Hyperapp invokes `ondestroy` from the latest render's VNode, not the `oncreate` closure,
// so store per-element cleanup callbacks keyed by the mounted `<param>` element.
const mountedCleanups = new WeakMap<Element, () => void>();

export const DrawingEventCanvas: Component<Props> = ({ fieldBlocks, sentBlocks, fieldLayer, actions }) => {
    const oncreate = (element: Element) => {
        const flags = {
            mouseOnField: false,
            addBodyEvent: false,
            fieldDragging: false,
            sentLineDragging: false,
            rightDragging: false,
        };

        const finishRightDrag = () => {
            if (!flags.rightDragging) {
                return;
            }
            flags.fieldDragging = false;
            flags.sentLineDragging = false;
            flags.rightDragging = false;
            actions.onrightEnd();
        };

        const detachWindowGuard = attachRightDragContextMenuGuard(window, {
            isRightDragging: () => flags.rightDragging,
            onRightDragEnd: finishRightDrag,
        });

        const onBodyMouseUp = () => {
            flags.addBodyEvent = false;
            if (!flags.mouseOnField) {
                if (flags.rightDragging) {
                    finishRightDrag();
                } else if (flags.fieldDragging || flags.sentLineDragging) {
                    flags.fieldDragging = false;
                    flags.sentLineDragging = false;
                    actions.ontouchEnd();
                }
            }
        };

        fieldBlocks.forEach((rect, index) => {
            rect.on('touchstart mousedown', (e: konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
                if (e.evt && 'button' in e.evt && e.evt.button === 2) {
                    e.evt.preventDefault();
                    flags.fieldDragging = true;
                    flags.rightDragging = true;
                    actions.onrightStartField({ index });
                    return;
                }
                flags.fieldDragging = true;
                actions.ontouchStartField({ index });
            });
            rect.on('touchmove mouseenter', () => {
                if (!flags.fieldDragging) {
                    return;
                }
                if (flags.rightDragging) {
                    actions.onrightMoveField({ index });
                    return;
                }
                actions.ontouchMoveField({ index });
            });
            rect.on('touchend mouseup', (e: konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
                if (!flags.fieldDragging && !flags.rightDragging) {
                    return;
                }
                if (flags.rightDragging || (e.evt && 'button' in e.evt && e.evt.button === 2)) {
                    flags.fieldDragging = false;
                    flags.rightDragging = false;
                    actions.onrightEnd();
                    return;
                }
                flags.fieldDragging = false;
                actions.ontouchEnd();
            });
        });

        sentBlocks.forEach((rect, index) => {
            rect.on('touchstart mousedown', (e: konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
                if (e.evt && 'button' in e.evt && e.evt.button === 2) {
                    e.evt.preventDefault();
                    flags.sentLineDragging = true;
                    flags.rightDragging = true;
                    actions.onrightStartSentLine({ index });
                    return;
                }
                flags.sentLineDragging = true;
                actions.ontouchStartSentLine({ index });
            });
            rect.on('touchmove mouseenter', () => {
                if (!flags.sentLineDragging) {
                    return;
                }
                if (flags.rightDragging) {
                    actions.onrightMoveSentLine({ index });
                    return;
                }
                actions.ontouchMoveSentLine({ index });
            });
            rect.on('touchend mouseup', (e: konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
                if (!flags.sentLineDragging && !flags.rightDragging) {
                    return;
                }
                if (flags.rightDragging || (e.evt && 'button' in e.evt && e.evt.button === 2)) {
                    flags.sentLineDragging = false;
                    flags.rightDragging = false;
                    actions.onrightEnd();
                    return;
                }
                flags.sentLineDragging = false;
                actions.ontouchEnd();
            });
        });

        fieldLayer.on('touchleave mouseleave', () => {
            flags.mouseOnField = false;
            // The pointer left the field; do not interpolate across the gap on re-entry.
            actions.resetFieldTouchTrail();

            if (!flags.addBodyEvent) {
                flags.addBodyEvent = true;
                document.body.addEventListener('mouseup', onBodyMouseUp, { once: true });
            }
        });
        fieldLayer.on('touchenter mouseenter', () => {
            flags.mouseOnField = true;
        });

        mountedCleanups.set(element, () => {
            detachWindowGuard();
            if (flags.addBodyEvent) {
                document.body.removeEventListener('mouseup', onBodyMouseUp);
                flags.addBodyEvent = false;
            }
        });
    };

    const ondestroy = (element: Element) => {
        const cleanup = mountedCleanups.get(element);
        if (cleanup !== undefined) {
            cleanup();
            mountedCleanups.delete(element);
        }

        fieldBlocks.forEach((rect) => {
            rect.off('touchstart mousedown');
            rect.off('touchmove mouseenter');
            rect.off('touchend mouseup');
        });

        sentBlocks.forEach((rect) => {
            rect.off('touchstart mousedown');
            rect.off('touchmove mouseenter');
            rect.off('touchend mouseup');
        });

        fieldLayer.off('touchleave mouseleave');
        fieldLayer.off('touchenter mouseenter');
    };

    return <param key="drawing-event-canvas" name="konva" value="draw-event-box"
                  oncreate={oncreate} ondestroy={ondestroy}/>;
};
