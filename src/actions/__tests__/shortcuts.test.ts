/** @jest-environment jsdom */

import type { Actions } from '../../actions';
import { Screens } from '../../lib/enums';
import type { State } from '../../states';
import { allowedEditShortcuts, initShortcutHandlers } from '../shortcuts';

describe('allowedEditShortcuts', () => {
    test('allows undo and redo on list view for list and tree modes', () => {
        expect(allowedEditShortcuts[Screens.ListView]).toContain('Undo');
        expect(allowedEditShortcuts[Screens.ListView]).toContain('Redo');
    });
});

describe('clipboard insert shortcut', () => {
    let state: State;
    let actions: Actions;
    let importPagesFromClipboard: jest.Mock;
    let insertPageFromClipboard: jest.Mock;
    let replaceAllFromClipboard: jest.Mock;
    let duplicatePageOnly: jest.Mock;
    let harddrop: jest.Mock;
    let hold: jest.Mock;
    let softdrop: jest.Mock;
    let softdropStep: jest.Mock;
    let moveToLeft: jest.Mock;
    let moveToRight: jest.Mock;
    let rotateToRight: jest.Mock;
    let resetPieceOrField: jest.Mock;
    let selectEditorPalette: jest.Mock;
    let backPage: jest.Mock;
    let nextPage: jest.Mock;
    let undo: jest.Mock;
    let toggleSpawnMinoAndBlocks: jest.Mock;
    let stepReplayLock: jest.Mock;
    let toggleReplayPlayback: jest.Mock;
    let applyQuizQueueToCurrentPage: jest.Mock;
    let importPagesFromText: jest.Mock;
    let setListViewImportText: jest.Mock;
    let openImageImportFromBlob: jest.Mock;

    beforeAll(() => {
        initShortcutHandlers(() => state, () => actions);
    });

    beforeEach(() => {
        jest.useFakeTimers();
        importPagesFromClipboard = jest.fn();
        insertPageFromClipboard = jest.fn();
        replaceAllFromClipboard = jest.fn();
        duplicatePageOnly = jest.fn();
        harddrop = jest.fn();
        hold = jest.fn();
        softdrop = jest.fn();
        softdropStep = jest.fn();
        moveToLeft = jest.fn();
        moveToRight = jest.fn();
        rotateToRight = jest.fn();
        resetPieceOrField = jest.fn();
        selectEditorPalette = jest.fn();
        backPage = jest.fn();
        nextPage = jest.fn();
        undo = jest.fn();
        toggleSpawnMinoAndBlocks = jest.fn();
        stepReplayLock = jest.fn();
        toggleReplayPlayback = jest.fn();
        applyQuizQueueToCurrentPage = jest.fn();
        importPagesFromText = jest.fn();
        setListViewImportText = jest.fn();
        openImageImportFromBlob = jest.fn();
        state = {
            modal: {
                coldClearMenu: false,
                imageImport: false,
                imagePreview: false,
                inputWindow: false,
                listViewMenu: false,
                listViewReplace: false,
                menu: false,
                treeDisableConfirm: false,
                userSettings: false,
            },
            mode: {
                editShortcuts: {
                    Add: 'KeyN',
                    Copy: 'Mod+KeyC',
                    Cut: 'Mod+KeyX',
                    EditHome: 'KeyH',
                    Insert: 'Mod+KeyV',
                    InsertPage: 'Space',
                    ListView: 'Tab',
                    Menu: 'KeyM',
                    NextPage: 'Digit2',
                    PrevPage: 'Digit1',
                    Redo: 'Mod+KeyY',
                    TreeView: 'KeyT',
                    Undo: 'Mod+KeyZ',
                    MinoBlockToggle: 'KeyB',
                },
                loop: false,
                pieceShortcutDasFrames: 10,
                pieceShortcutArrFrames: 1,
                pieceShortcutDasCutFrames: 0,
                pieceShortcutSdf: 5,
                pieceShortcutSoftDropPriority: false,
                paletteShortcuts: {
                    Comp: 'KeyC',
                },
                pieceShortcuts: {
                    HardDrop: 'Space',
                    Hold: 'KeyC',
                    MoveRight: 'KeyN',
                    Reset: 'KeyR',
                },
                screen: Screens.Editor,
            },
            editorUi: {
                inspector: 'none',
                primaryTool: 'paint',
            },
            listView: {
                menuTab: 'export',
            },
            fumen: {
                currentIndex: 0,
                pages: [{ piece: {} }],
            },
        } as State;
        actions = {
            backPage,
            duplicatePageOnly,
            harddrop,
            hold,
            softdrop,
            softdropStep,
            moveToLeft,
            importPagesFromClipboard,
            insertPageFromClipboard,
            moveToRight,
            rotateToRight,
            resetPieceOrField,
            nextPage,
            replaceAllFromClipboard,
            selectEditorPalette,
            toggleSpawnMinoAndBlocks,
            undo,
            stepReplayLock,
            toggleReplayPlayback,
            applyQuizQueueToCurrentPage,
            importPagesFromText,
            setListViewImportText,
            openImageImportFromBlob,
        } as unknown as Actions;
    });

    afterEach(() => {
        window.dispatchEvent(new Event('blur'));
        jest.useRealTimers();
    });

    const dispatchPasteShortcut = (type: 'keydown' | 'keyup') => {
        window.dispatchEvent(new KeyboardEvent(type, {
            bubbles: true,
            code: 'KeyV',
            ctrlKey: true,
            key: 'v',
        }));
    };

    const dispatchSpaceShortcut = (type: 'keydown' | 'keyup') => {
        window.dispatchEvent(new KeyboardEvent(type, {
            bubbles: true,
            code: 'Space',
            key: ' ',
        }));
    };

    const dispatchPageShortcut = (code: 'Digit1' | 'Digit2') => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    };

    const dispatchMinoBlockToggleShortcut = () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyB', bubbles: true }));
    };

    const dispatchReplayShortcut = (code: 'ArrowLeft' | 'ArrowRight' | 'Space', options: any = {}) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, ...options }));
    };

    test('KeyB toggles the spawn mino and paint blocks on the editor screen', () => {
        dispatchMinoBlockToggleShortcut();

        expect(toggleSpawnMinoAndBlocks).toHaveBeenCalledTimes(1);
    });

    test('edit shortcuts commit a pending COMP mino before they act', () => {
        const calls: string[] = [];
        (actions as any).fixInferencePiece = jest.fn(() => calls.push('commit'));
        nextPage.mockImplementation(() => calls.push('nextPage'));
        (state as any).events = { inferences: [0, 1, 10, 11] };

        dispatchPageShortcut('Digit2');
        expect(calls).toEqual(['commit', 'nextPage']);

        calls.length = 0;
        (state as any).events = { inferences: [0, 1, 10] };
        dispatchPageShortcut('Digit2');
        expect(calls).toEqual(['nextPage']);
    });

    test('KeyB does nothing outside the editor screen', () => {
        state.mode.screen = Screens.ListView;

        dispatchMinoBlockToggleShortcut();

        expect(toggleSpawnMinoAndBlocks).not.toHaveBeenCalled();
    });

    test('KeyB does nothing while a modal is open', () => {
        state.modal.menu = true;

        dispatchMinoBlockToggleShortcut();

        expect(toggleSpawnMinoAndBlocks).not.toHaveBeenCalled();
    });

    test('editor page shortcuts pass loop false when disabled', () => {
        dispatchPageShortcut('Digit1');
        dispatchPageShortcut('Digit2');

        expect(backPage).toHaveBeenCalledWith({ loop: false });
        expect(nextPage).toHaveBeenCalledWith({ loop: false });
    });

    test('editor page shortcuts pass loop true when enabled', () => {
        state.mode.loop = true;

        dispatchPageShortcut('Digit1');
        dispatchPageShortcut('Digit2');

        expect(backPage).toHaveBeenCalledWith({ loop: true });
        expect(nextPage).toHaveBeenCalledWith({ loop: true });
    });

    test('short press uses the same add import as the modal', () => {
        dispatchPasteShortcut('keydown');
        dispatchPasteShortcut('keyup');

        expect(importPagesFromClipboard).toHaveBeenCalledWith({ mode: 'add' });
        expect(insertPageFromClipboard).not.toHaveBeenCalled();
        expect(replaceAllFromClipboard).not.toHaveBeenCalled();
    });

    test('long press uses the same replace import as the modal', () => {
        dispatchPasteShortcut('keydown');
        jest.advanceTimersByTime(500);
        dispatchPasteShortcut('keyup');

        expect(importPagesFromClipboard).toHaveBeenCalledWith({ mode: 'import' });
        expect(insertPageFromClipboard).not.toHaveBeenCalled();
        expect(replaceAllFromClipboard).not.toHaveBeenCalled();
    });

    test('Space hard-drops while PIECE mode is active', () => {
        state.editorUi.primaryTool = 'piece';

        dispatchSpaceShortcut('keydown');
        dispatchSpaceShortcut('keyup');

        expect(harddrop).toHaveBeenCalledTimes(1);
        expect(duplicatePageOnly).not.toHaveBeenCalled();
    });

    test('Space inserts a page while PIECE mode is inactive', () => {
        dispatchSpaceShortcut('keydown');
        dispatchSpaceShortcut('keyup');

        expect(harddrop).not.toHaveBeenCalled();
        expect(duplicatePageOnly).toHaveBeenCalledWith({ index: 1 });
    });

    test('Space remains reserved when PIECE mode has no active piece', () => {
        state.editorUi.primaryTool = 'piece';
        state.fumen.pages = [{ ...state.fumen.pages[0], piece: undefined }];

        dispatchSpaceShortcut('keydown');
        dispatchSpaceShortcut('keyup');

        expect(harddrop).not.toHaveBeenCalled();
        expect(duplicatePageOnly).not.toHaveBeenCalled();
    });

    test('Reset remains available in INPUT when there is no active piece', () => {
        state.editorUi.primaryTool = 'piece';
        state.editorUi.pieceLayout = 'play';
        state.fumen.pages = [{ ...state.fumen.pages[0], piece: undefined }];

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r' }));

        expect(resetPieceOrField).toHaveBeenCalledTimes(1);
    });

    test('piece shortcut wins over an edit shortcut in PIECE mode', () => {
        state.editorUi.primaryTool = 'piece';

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyN', key: 'n' }));

        expect(moveToRight).toHaveBeenCalledTimes(1);
        expect(duplicatePageOnly).not.toHaveBeenCalled();
    });

    test('piece movement and rotation shortcuts can be pressed simultaneously', () => {
        state.editorUi.primaryTool = 'piece';
        state.mode.pieceShortcuts = {
            MoveLeft: 'ArrowLeft',
            MoveRight: 'ArrowRight',
            RotateRight: 'KeyX',
        } as State['mode']['pieceShortcuts'];

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', bubbles: true }));

        expect(moveToLeft).toHaveBeenCalledTimes(1);
        expect(rotateToRight).toHaveBeenCalledTimes(1);

        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyX', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft', bubbles: true }));
    });

    test('piece soft drop follows SDF while the key is held', () => {
        state.editorUi.primaryTool = 'piece';
        state.mode.pieceShortcutSdf = 5;
        state.mode.pieceShortcuts = {
            SoftDrop: 'ArrowDown',
        } as State['mode']['pieceShortcuts'];

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true }));

        expect(softdropStep).toHaveBeenCalledTimes(1);
        expect(softdrop).not.toHaveBeenCalled();

        jest.advanceTimersByTime(100);
        expect(softdropStep.mock.calls.length).toBeGreaterThan(1);

        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowDown', bubbles: true }));
        const callsAfterRelease = softdropStep.mock.calls.length;
        jest.advanceTimersByTime(1000);
        expect(softdropStep).toHaveBeenCalledTimes(callsAfterRelease);
    });

    test('piece shortcut is inactive outside PIECE mode', () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', key: 'c' }));

        expect(hold).not.toHaveBeenCalled();
        expect(selectEditorPalette).toHaveBeenCalledWith({ selection: 'comp' });
    });

    test('Hold uses the default C shortcut in PIECE mode', () => {
        state.editorUi.primaryTool = 'piece';

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', key: 'c' }));

        expect(hold).toHaveBeenCalledTimes(1);
        expect(selectEditorPalette).not.toHaveBeenCalled();
    });

    test('PIECE shortcuts stay disabled while the INPUT window is open', () => {
        state.editorUi.primaryTool = 'piece';
        (state.modal as State['modal']).inputWindow = true;

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' }));

        expect(harddrop).not.toHaveBeenCalled();
    });

    test('edit shortcuts stay disabled while the tree-enable confirm modal is open', () => {
        (state.modal as State['modal']).treeEnableConfirm = true;

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', ctrlKey: true, bubbles: true }));

        expect(undo).not.toHaveBeenCalled();
    });

    test('edit shortcuts stay disabled while the tree-disable confirm modal is open', () => {
        (state.modal as State['modal']).treeDisableConfirm = true;

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', ctrlKey: true, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', ctrlKey: true, bubbles: true }));

        expect(undo).not.toHaveBeenCalled();
    });

    describe('page thumbnail strip', () => {
        let closePageStrip: jest.Mock;
        let closeEditorInspector: jest.Mock;

        beforeEach(() => {
            closePageStrip = jest.fn();
            closeEditorInspector = jest.fn();
            (state as any).pageStrip = { open: true };
            (state.editorUi as any).inspector = 'flags';
            Object.assign(actions, { closePageStrip, closeEditorInspector });
        });

        test('Escape closes the strip before the inspector', () => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
            window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));

            expect(closePageStrip).toHaveBeenCalledTimes(1);
            expect(closeEditorInspector).not.toHaveBeenCalled();
        });

        test('page shortcuts keep working while the strip is open', () => {
            dispatchPageShortcut('Digit1');

            expect(backPage).toHaveBeenCalledWith({ loop: false });
            expect(closePageStrip).not.toHaveBeenCalled();
        });
    });

    describe('Reader list and tree views', () => {
        let selectReaderViewFromShortcut: jest.Mock;
        let setReaderView: jest.Mock;
        let editCurrentReaderView: jest.Mock;
        let changeToListViewScreen: jest.Mock;
        let changeToTreeViewScreen: jest.Mock;
        let requestTreeEnable: jest.Mock;
        let changeToDrawerScreen: jest.Mock;
        let closePageStrip: jest.Mock;

        const press = (code: string, holdMs = 0) => {
            window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
            if (holdMs > 0) {
                jest.advanceTimersByTime(holdMs);
            }
            window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        };
        const pressEscape = () => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
            window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
        };

        beforeEach(() => {
            selectReaderViewFromShortcut = jest.fn();
            setReaderView = jest.fn();
            editCurrentReaderView = jest.fn();
            changeToListViewScreen = jest.fn();
            changeToTreeViewScreen = jest.fn();
            requestTreeEnable = jest.fn();
            changeToDrawerScreen = jest.fn();
            closePageStrip = jest.fn();
            Object.assign(actions, {
                selectReaderViewFromShortcut, setReaderView, editCurrentReaderView,
                changeToListViewScreen, changeToTreeViewScreen, changeToDrawerScreen, closePageStrip,
                requestTreeEnable,
            });
            state.mode.screen = Screens.Reader;
            (state as any).pageStrip = { open: false };
            (state as any).fumen = { currentIndex: 0, pages: [{ piece: {} }, { piece: {} }] };
            (state as any).tree = { enabled: false, rootId: null, nodes: [] };
            (state as any).reader = { view: 'list', listScale: 1, treeScale: 1, session: 1 };
            (state as any).rectSelect = { status: 'idle' };
        });

        test('ListView and TreeView stay in Reader instead of opening the editing screens', () => {
            press('Tab');
            press('KeyT');
            expect(selectReaderViewFromShortcut.mock.calls).toEqual([[{ view: 'list' }], [{ view: 'tree' }]]);
            expect(changeToListViewScreen).not.toHaveBeenCalled();
            expect(changeToTreeViewScreen).not.toHaveBeenCalled();
        });

        test('a long press on ListView asks for the Reader tree and never creates one', () => {
            press('Tab', 600);
            expect(selectReaderViewFromShortcut).toHaveBeenCalledWith({ view: 'tree' });
            expect(changeToTreeViewScreen).not.toHaveBeenCalled();
        });

        test('EditHome edits what Reader shows', () => {
            press('KeyH');
            expect(editCurrentReaderView).toHaveBeenCalledTimes(1);
            expect(changeToDrawerScreen).not.toHaveBeenCalled();
        });

        test('Escape returns from List to Field', () => {
            pressEscape();
            expect(setReaderView).toHaveBeenCalledWith({ view: 'field' });
        });

        test('Escape closes an open strip first', () => {
            (state as any).pageStrip = { open: true };
            pressEscape();
            expect(closePageStrip).toHaveBeenCalledTimes(1);
            expect(setReaderView).not.toHaveBeenCalled();
        });

        test('Escape does nothing extra while the field is shown', () => {
            (state as any).reader.view = 'field';
            pressEscape();
            expect(setReaderView).not.toHaveBeenCalled();
        });

        test('the editing screens open List directly and ask before creating a tree', () => {
            state.mode.screen = Screens.Editor;
            press('Tab');
            press('KeyT');
            expect(changeToListViewScreen).toHaveBeenCalledTimes(1);
            // Tree がなければ確認を出すので、画面遷移を直接は呼ばない
            expect(requestTreeEnable).toHaveBeenCalledWith({ intent: 'screen' });
            expect(changeToTreeViewScreen).not.toHaveBeenCalled();
            expect(selectReaderViewFromShortcut).not.toHaveBeenCalled();
        });
    });

    describe('Replay fixed shortcuts', () => {
        beforeEach(() => {
            state.mode.screen = Screens.Replay;
            (state as any).replay = { phase: 'playing' };
        });

        test('ArrowLeft and ArrowRight step one replay point', () => {
            dispatchReplayShortcut('ArrowLeft');
            dispatchReplayShortcut('ArrowRight');

            expect(stepReplayLock).toHaveBeenNthCalledWith(1, { step: -1 });
            expect(stepReplayLock).toHaveBeenNthCalledWith(2, { step: 1 });
        });

        test('repeats after 500 ms, then every 33 ms until release', () => {
            dispatchReplayShortcut('ArrowRight');
            jest.advanceTimersByTime(499);
            dispatchReplayShortcut('ArrowRight', { repeat: true });
            expect(stepReplayLock).toHaveBeenCalledTimes(1);
            jest.advanceTimersByTime(1);
            expect(stepReplayLock).toHaveBeenCalledTimes(2);
            jest.advanceTimersByTime(66);
            expect(stepReplayLock).toHaveBeenCalledTimes(4);
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
            jest.advanceTimersByTime(500);
            expect(stepReplayLock).toHaveBeenCalledTimes(4);
        });

        test('switches direction and stops on blur', () => {
            dispatchReplayShortcut('ArrowRight');
            jest.advanceTimersByTime(400);
            dispatchReplayShortcut('ArrowLeft');
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
            jest.advanceTimersByTime(500);
            expect(stepReplayLock).toHaveBeenCalledTimes(3);
            expect(stepReplayLock).toHaveBeenLastCalledWith({ step: -1 });
            window.dispatchEvent(new Event('blur'));
            jest.advanceTimersByTime(500);
            expect(stepReplayLock).toHaveBeenCalledTimes(3);
        });

        test('stops repeating when leaving Replay', () => {
            dispatchReplayShortcut('ArrowLeft');
            state.mode.screen = Screens.Editor;
            jest.advanceTimersByTime(500);
            expect(stepReplayLock).toHaveBeenCalledTimes(1);
        });

        test('Space toggles replay playback', () => {
            dispatchReplayShortcut('Space');
            dispatchReplayShortcut('Space', { repeat: true });
            expect(toggleReplayPlayback).toHaveBeenCalledTimes(1);
        });

        test('ignores repeats, modifiers, and non-playing replay phases', () => {
            dispatchReplayShortcut('ArrowLeft', { repeat: true });
            dispatchReplayShortcut('ArrowRight', { ctrlKey: true });
            state.replay.phase = 'parsing';
            dispatchReplayShortcut('Space');

            expect(stepReplayLock).not.toHaveBeenCalled();
            expect(toggleReplayPlayback).not.toHaveBeenCalled();
        });
    });

    describe('global paste handler', () => {
        const dispatchPaste = ({ text = '', items = [], files = [] }: {
            text?: string;
            items?: { type: string; getAsFile: () => Blob | null }[];
            files?: Blob[];
        }) => {
            const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
            Object.defineProperty(event, 'clipboardData', {
                value: {
                    files,
                    items,
                    getData: (format: string) => (format === 'text' ? text : ''),
                },
            });
            document.dispatchEvent(event);
            return event;
        };

        test('applies explicit #Q= quiz queue on editor without calling importPagesFromText', () => {
            const event = dispatchPaste({ text: '#Q=[I](T)OJL' });

            expect(event.defaultPrevented).toBe(true);
            expect(applyQuizQueueToCurrentPage).toHaveBeenCalledTimes(1);
            expect(importPagesFromText).not.toHaveBeenCalled();
        });

        test('imports pasted fumen URL on editor, reader, and list view', () => {
            const url = 'https://example.com/#?d=v115%40vhAAgH';

            for (const screen of [Screens.Editor, Screens.Reader, Screens.ListView]) {
                importPagesFromText.mockClear();
                state.mode.screen = screen;

                const event = dispatchPaste({ text: url });

                expect(event.defaultPrevented).toBe(true);
                expect(importPagesFromText).toHaveBeenCalledWith({
                    text: url,
                    mode: 'add',
                    source: 'clipboard',
                });
            }
        });

        test('imports pasted field image blob via importPagesFromText', () => {
            const imageBlob = new Blob(['png'], { type: 'image/png' });
            const event = dispatchPaste({
                items: [{ type: 'image/png', getAsFile: () => imageBlob }],
            });

            expect(event.defaultPrevented).toBe(true);
            expect(importPagesFromText).toHaveBeenCalledWith({
                imageBlob,
                text: '',
                mode: 'add',
                source: 'clipboard',
            });
        });

        test('ignores unrelated text, non-fumen URLs with d=, replay screen, and focused inputs', () => {
            const plainEvent = dispatchPaste({ text: 'plain memo text' });
            expect(plainEvent.defaultPrevented).toBe(false);
            expect(importPagesFromText).not.toHaveBeenCalled();

            const nonFumenUrlEvent = dispatchPaste({ text: 'https://example.com/?d=2024-12-08' });
            expect(nonFumenUrlEvent.defaultPrevented).toBe(false);
            expect(importPagesFromText).not.toHaveBeenCalled();

            state.mode.screen = Screens.Replay;
            const replayEvent = dispatchPaste({ text: 'v115@vhAAgH' });
            expect(replayEvent.defaultPrevented).toBe(false);
            expect(importPagesFromText).not.toHaveBeenCalled();

            state.mode.screen = Screens.Editor;
            const textarea = document.createElement('textarea');
            document.body.appendChild(textarea);
            textarea.focus();
            const focusedEvent = dispatchPaste({ text: 'v115@vhAAgH' });
            expect(focusedEvent.defaultPrevented).toBe(false);
            expect(importPagesFromText).not.toHaveBeenCalled();
            document.body.removeChild(textarea);
        });

        test('captures native paste during Mod+KeyV short press without duplicate execution', () => {
            const keydownEvent = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                code: 'KeyV',
                ctrlKey: true,
                key: 'v',
            });
            window.dispatchEvent(keydownEvent);
            expect(keydownEvent.defaultPrevented).toBe(false);

            const pasteEvent = dispatchPaste({ text: 'v115@vhAAgH' });
            expect(pasteEvent.defaultPrevented).toBe(true);
            expect(importPagesFromText).not.toHaveBeenCalled();
            expect(importPagesFromClipboard).not.toHaveBeenCalled();

            dispatchPasteShortcut('keyup');

            expect(importPagesFromText).toHaveBeenCalledTimes(1);
            expect(importPagesFromText).toHaveBeenCalledWith({
                mode: 'add',
                text: 'v115@vhAAgH',
                imageBlob: undefined,
                source: 'clipboard',
            });
            expect(importPagesFromClipboard).not.toHaveBeenCalled();
        });

        test('uses captured native paste for Mod+KeyV long press and suppresses repeat keydown', () => {
            const imageBlob = new Blob(['png'], { type: 'image/png' });
            dispatchPasteShortcut('keydown');
            dispatchPaste({
                items: [{ type: 'image/png', getAsFile: () => imageBlob }],
            });

            const repeatEvent = new KeyboardEvent('keydown', {
                bubbles: true,
                cancelable: true,
                code: 'KeyV',
                ctrlKey: true,
                key: 'v',
                repeat: true,
            });
            window.dispatchEvent(repeatEvent);
            expect(repeatEvent.defaultPrevented).toBe(true);

            jest.advanceTimersByTime(500);
            dispatchPasteShortcut('keyup');

            expect(importPagesFromText).toHaveBeenCalledTimes(1);
            expect(importPagesFromText).toHaveBeenCalledWith({
                imageBlob,
                mode: 'import',
                text: '',
                source: 'clipboard',
            });
            expect(importPagesFromClipboard).not.toHaveBeenCalled();
        });

        test('applies captured #Q= quiz queue on editor during Mod+KeyV short press', () => {
            dispatchPasteShortcut('keydown');
            dispatchPaste({ text: '#Q=[I](T)OJL' });
            dispatchPasteShortcut('keyup');

            expect(applyQuizQueueToCurrentPage).toHaveBeenCalledTimes(1);
            expect(importPagesFromText).not.toHaveBeenCalled();
            expect(importPagesFromClipboard).not.toHaveBeenCalled();
        });

        test('populates the import modal text area when pasted with the import modal open', () => {
            state.modal.listViewMenu = true;
            state.listView.menuTab = 'import';

            const event = dispatchPaste({ text: 'v115@vhAAgH' });

            expect(event.defaultPrevented).toBe(true);
            expect(setListViewImportText).toHaveBeenCalledWith({ text: 'v115@vhAAgH' });
            expect(importPagesFromText).not.toHaveBeenCalled();
        });

        test('opens image import confirm modal when an image is pasted with the import modal open', () => {
            state.modal.listViewMenu = true;
            state.listView.menuTab = 'import';
            const imageBlob = new Blob(['png'], { type: 'image/png' });

            const event = dispatchPaste({
                items: [{ type: 'image/png', getAsFile: () => imageBlob }],
            });

            expect(event.defaultPrevented).toBe(true);
            expect(openImageImportFromBlob).toHaveBeenCalledWith({ blob: imageBlob });
            expect(importPagesFromText).not.toHaveBeenCalled();
        });

        test('ignores paste when export modal is open', () => {
            state.modal.listViewMenu = true;
            state.listView.menuTab = 'export';

            const event = dispatchPaste({ text: 'v115@vhAAgH' });

            expect(event.defaultPrevented).toBe(false);
            expect(setListViewImportText).not.toHaveBeenCalled();
            expect(importPagesFromText).not.toHaveBeenCalled();
        });
    });
});
