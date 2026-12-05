import {
    attachRightDragContextMenuGuard,
    DrawingEventCanvas,
    RIGHT_DRAG_CONTEXTMENU_SUPPRESS_MS,
    RightDragGuardTarget,
} from '../drawing_event_canvas';
import konva from 'konva';

jest.mock('../../../actions', () => ({
    main: {
        fixInferencePiece: jest.fn(),
    },
}));

interface RegisteredListener {
    type: string;
    listener: EventListenerOrEventListenerObject;
    capture: boolean;
}

const toCapture = (options?: boolean | AddEventListenerOptions): boolean => (
    typeof options === 'boolean' ? options : Boolean(options?.capture)
);

const createFakeWindowTarget = () => {
    const listeners: RegisteredListener[] = [];

    const target: RightDragGuardTarget = {
        addEventListener(type, listener, options = false) {
            listeners.push({ type, listener, capture: toCapture(options) });
        },
        removeEventListener(type, listener, options = false) {
            const capture = toCapture(options);
            const index = listeners.findIndex(
                entry => entry.type === type && entry.listener === listener && entry.capture === capture,
            );
            if (index >= 0) {
                listeners.splice(index, 1);
            }
        },
    };

    const dispatch = (type: string, event: Record<string, unknown> = {}) => {
        const snapshot = listeners.filter(entry => entry.type === type);
        for (const entry of snapshot) {
            if (typeof entry.listener === 'function') {
                entry.listener(event as unknown as Event);
            } else {
                entry.listener.handleEvent(event as unknown as Event);
            }
        }
    };

    return { target, listeners, dispatch };
};

const createContextMenuEvent = () => {
    const event = {
        defaultPrevented: false,
        preventDefault: jest.fn(() => {
            event.defaultPrevented = true;
        }),
    };
    return event;
};

describe('attachRightDragContextMenuGuard', () => {
    it('suppresses a single contextmenu within the window after right-drag mouseup', () => {
        const fake = createFakeWindowTarget();
        let currentTime = 1000;
        let rightDragging = true;
        const onRightDragEnd = jest.fn(() => {
            rightDragging = false;
        });

        const detach = attachRightDragContextMenuGuard(fake.target, {
            onRightDragEnd,
            isRightDragging: () => rightDragging,
            now: () => currentTime,
        });

        fake.dispatch('mouseup', { button: 2 });
        expect(onRightDragEnd).toHaveBeenCalledTimes(1);
        expect(rightDragging).toBe(false);

        currentTime += RIGHT_DRAG_CONTEXTMENU_SUPPRESS_MS;
        const firstContextMenu = createContextMenuEvent();
        fake.dispatch('contextmenu', firstContextMenu);
        expect(firstContextMenu.defaultPrevented).toBe(true);

        // Consumed once: a second contextmenu within the same window is not suppressed.
        const secondContextMenu = createContextMenuEvent();
        fake.dispatch('contextmenu', secondContextMenu);
        expect(secondContextMenu.defaultPrevented).toBe(false);

        detach();
    });

    it('does not suppress contextmenu once the time window expires', () => {
        const fake = createFakeWindowTarget();
        let currentTime = 1000;
        let rightDragging = true;

        const detach = attachRightDragContextMenuGuard(fake.target, {
            isRightDragging: () => rightDragging,
            onRightDragEnd: () => {
                rightDragging = false;
            },
            now: () => currentTime,
        });

        fake.dispatch('mouseup', { button: 2 });
        currentTime += RIGHT_DRAG_CONTEXTMENU_SUPPRESS_MS + 1;

        const contextMenu = createContextMenuEvent();
        fake.dispatch('contextmenu', contextMenu);
        expect(contextMenu.defaultPrevented).toBe(false);

        detach();
    });

    it('clears pending suppression on next pointerdown or mousedown so subsequent right-clicks still work', () => {
        for (const downEvent of ['pointerdown', 'mousedown']) {
            const fake = createFakeWindowTarget();
            let currentTime = 1000;
            let rightDragging = true;

            const detach = attachRightDragContextMenuGuard(fake.target, {
                isRightDragging: () => rightDragging,
                onRightDragEnd: () => {
                    rightDragging = false;
                },
                now: () => currentTime,
            });

            fake.dispatch('mouseup', { button: 2 });
            currentTime += 50;
            fake.dispatch(downEvent, { button: 2 });

            const contextMenu = createContextMenuEvent();
            fake.dispatch('contextmenu', contextMenu);
            expect(contextMenu.defaultPrevented).toBe(false);

            detach();
        }
    });

    it('ends an active right-drag and clears pending suppression on window blur', () => {
        const fake = createFakeWindowTarget();
        let currentTime = 1000;
        let rightDragging = true;
        const onRightDragEnd = jest.fn(() => {
            rightDragging = false;
        });

        const detach = attachRightDragContextMenuGuard(fake.target, {
            onRightDragEnd,
            isRightDragging: () => rightDragging,
            now: () => currentTime,
        });

        fake.dispatch('blur');
        expect(onRightDragEnd).toHaveBeenCalledTimes(1);
        expect(rightDragging).toBe(false);

        const afterActiveBlur = createContextMenuEvent();
        fake.dispatch('contextmenu', afterActiveBlur);
        expect(afterActiveBlur.defaultPrevented).toBe(false);

        // Also clears pending suppression if blur happens between mouseup and contextmenu.
        rightDragging = true;
        fake.dispatch('mouseup', { button: 2 });
        currentTime += 20;
        fake.dispatch('blur');

        const afterMouseUpBlur = createContextMenuEvent();
        fake.dispatch('contextmenu', afterMouseUpBlur);
        expect(afterMouseUpBlur.defaultPrevented).toBe(false);

        detach();
    });

    it('ignores non-right mouseup and mouseup when not right-dragging', () => {
        const fake = createFakeWindowTarget();
        let rightDragging = true;
        const onRightDragEnd = jest.fn(() => {
            rightDragging = false;
        });

        const detach = attachRightDragContextMenuGuard(fake.target, {
            onRightDragEnd,
            isRightDragging: () => rightDragging,
            now: () => 1000,
        });

        fake.dispatch('mouseup', { button: 0 });
        expect(onRightDragEnd).not.toHaveBeenCalled();

        const contextMenuDuringDrag = createContextMenuEvent();
        fake.dispatch('contextmenu', contextMenuDuringDrag);
        expect(contextMenuDuringDrag.defaultPrevented).toBe(false);

        rightDragging = false;
        fake.dispatch('mouseup', { button: 2 });
        expect(onRightDragEnd).not.toHaveBeenCalled();

        const contextMenuIdle = createContextMenuEvent();
        fake.dispatch('contextmenu', contextMenuIdle);
        expect(contextMenuIdle.defaultPrevented).toBe(false);

        detach();
    });

    it('registers capture listeners for pointer/mouse events, bubble for blur, and detaches all cleanly', () => {
        const fake = createFakeWindowTarget();
        const detach = attachRightDragContextMenuGuard(fake.target, {
            isRightDragging: () => false,
            onRightDragEnd: jest.fn(),
        });

        expect(fake.listeners.map(entry => [entry.type, entry.capture])).toEqual([
            ['mouseup', true],
            ['contextmenu', true],
            ['pointerdown', true],
            ['mousedown', true],
            ['blur', false],
        ]);

        detach();
        expect(fake.listeners).toHaveLength(0);
    });
});

const createFakeKonvaNode = () => {
    const handlers = new Map<string, ((event?: unknown) => void)[]>();
    return {
        on(events: string, handler: (event?: unknown) => void) {
            for (const name of events.split(' ')) {
                const list = handlers.get(name) ?? [];
                list.push(handler);
                handlers.set(name, list);
            }
        },
        off(events: string) {
            for (const name of events.split(' ')) {
                handlers.delete(name);
            }
        },
        fire(name: string, event?: unknown) {
            for (const handler of handlers.get(name) ?? []) {
                handler(event);
            }
        },
        listenerCount() {
            let total = 0;
            handlers.forEach((list) => {
                total += list.length;
            });
            return total;
        },
    };
};

describe('DrawingEventCanvas lifecycle', () => {
    const originalWindow = (global as any).window;
    const originalDocument = (global as any).document;

    afterEach(() => {
        (global as any).window = originalWindow;
        (global as any).document = originalDocument;
    });

    it('cleans up window and body listeners even when ondestroy comes from a later render VNode', () => {
        const fakeWindow = createFakeWindowTarget();
        const fakeBody = createFakeWindowTarget();
        (global as any).window = fakeWindow.target;
        (global as any).document = { body: fakeBody.target };

        const fieldBlock = createFakeKonvaNode();
        const sentBlock = createFakeKonvaNode();
        const fieldLayer = createFakeKonvaNode();
        const actions = {
            ontouchStartField: jest.fn(),
            ontouchMoveField: jest.fn(),
            ontouchStartSentLine: jest.fn(),
            ontouchMoveSentLine: jest.fn(),
            ontouchEnd: jest.fn(),
            resetFieldTouchTrail: jest.fn(),
            onrightStartField: jest.fn(),
            onrightMoveField: jest.fn(),
            onrightStartSentLine: jest.fn(),
            onrightMoveSentLine: jest.fn(),
            onrightEnd: jest.fn(),
        };
        const props = {
            actions,
            fieldBlocks: [fieldBlock as unknown as konva.Rect],
            sentBlocks: [sentBlock as unknown as konva.Rect],
            fieldLayer: fieldLayer as unknown as konva.Layer,
        };

        const mountedElement = {} as Element;
        const firstVNode = DrawingEventCanvas(props) as any;
        firstVNode.attributes.oncreate(mountedElement);

        expect(fakeWindow.listeners).toHaveLength(5);

        // Start a right-drag, leave the field so body mouseup attaches, then finish on window mouseup.
        fieldBlock.fire('mousedown', { evt: { button: 2, preventDefault: jest.fn() } });
        fieldLayer.fire('mouseleave');
        expect(fakeBody.listeners).toHaveLength(1);

        // Window capture mouseup ends the right-drag once; a follow-up rect mouseup must not double-end.
        fakeWindow.dispatch('mouseup', { button: 2 });
        fieldBlock.fire('mouseup', { evt: { button: 2 } });
        expect(actions.onrightEnd).toHaveBeenCalledTimes(1);

        // Subsequent contextmenu after mouseup outside the field is suppressed once.
        const contextMenu = createContextMenuEvent();
        fakeWindow.dispatch('contextmenu', contextMenu);
        expect(contextMenu.defaultPrevented).toBe(true);

        // Simulate a Hyperapp re-render: ondestroy is called from a brand-new VNode closure with the same element.
        const laterVNode = DrawingEventCanvas(props) as any;
        laterVNode.attributes.ondestroy(mountedElement);

        expect(fakeWindow.listeners).toHaveLength(0);
        expect(fakeBody.listeners).toHaveLength(0);
        expect(fieldBlock.listenerCount()).toBe(0);
        expect(sentBlock.listenerCount()).toBe(0);
        expect(fieldLayer.listenerCount()).toBe(0);
    });
});
