import { HistoryTask, HistoryTreeState, isOperationTask, toDecoratorOperationTask } from './history_task';
import { Page } from './lib/fumen/types';
import { SerializedTree, TreeOperationScope, TreeViewMode, VIRTUAL_PAGE_INDEX } from './lib/fumen/tree_types';
import { createTreeFromPages, embedTreeInPages, extractTreeFromPages } from './lib/fumen/tree_utils';
import { encodeSync } from './lib/fumen/fumen';
import { createAutosaveScheduler } from './lib/autosave_scheduler';
import { EditorSidePanelTab, PieceLayoutMode, QueueInputMode, RotationSystem, SolverTool } from './states';
import { InitialScreenSetting, initialScreenSettingFrom } from './lib/initial_screen';
import { isValidSpawnRotationMode, SpawnRotationMode } from './lib/spawn_rotation';
// Per-method imports keep the full Lodash build out of the vendor bundle.
import isBoolean from 'lodash/isBoolean';
import isNumber from 'lodash/isNumber';
import isString from 'lodash/isString';
import type { PcFinderConditionKind, PcFinderDropMode, PcFinderPreset } from './lib/pc_finder/state';
import type { CoverFinderPreset } from './lib/cover_finder/state';
import { BoardRateConditionChoices, boardRateConditionChoicesFrom } from './lib/board_rate/conditions';
import { BoardCoverRateSource, boardCoverRateSourceFrom } from './lib/board_rate/cover_source';
import type { CoverMirror } from './lib/cover_finder/targets';
import { showToast } from './lib/toast';
import { i18n } from './locales/keys';

// 自動保存は編集のたびに走るため、失敗し始めたときに1回だけ知らせ、成功したら再び知らせられるようにする
let fumenSaveFailureNotified = false;
const notifyFumenSaveResult = (saved: boolean) => {
    if (saved) {
        fumenSaveFailureNotified = false;
        return;
    }
    if (!fumenSaveFailureNotified) {
        fumenSaveFailureNotified = true;
        showToast(i18n.Toast.AutosaveFailed(), 8000);
    }
};

const writeFumen = (pages: Page[], sourceUrlKey: string | undefined) => {
    notifyFumenSaveResult(localStorageWrapper.saveFumen(`v115@${encodeSync(pages)}`, sourceUrlKey));
};

// 保存ページの組み立て（ツリー・INPUT状態の埋め込み）ごと遅らせるので、ページ数が多いときの編集のたびの負担が減る
const autosaveScheduler = createAutosaveScheduler();

interface Result {
    pages: Page[];
    index: number;
    undoCount: number;
    redoCount: number;
    treeViewMode?: TreeViewMode;
    treeDisabled?: boolean;
    documentReplaced?: boolean;
    treeState?: HistoryTreeState;
}

export const memento = (() => {
    const undoQueue: HistoryTask[] = [];
    const undoViewModes: (TreeViewMode | undefined)[] = [];
    // undoQueue[i] を適用し終えた状態が「ミノのスポーン直後」であることを示す
    const undoSpawnFlags: boolean[] = [];
    let redoQueue: HistoryTask[] = [];
    let redoViewModes: (TreeViewMode | undefined)[] = [];
    let redoSpawnFlags: boolean[] = [];

    // undoQueue[0] はフメン読み込みの基点タスクで戻せないため、境界探索は1以上に限る。
    // フメン読み込み (toFumenTask) はページ全体を差し替える fixed タスクで、
    // 読み込みより前は別のキューセッションになる。そこを越えて巻き戻すと1回の戻るで
    // 以前のフメンへ戻ってしまうため、探索の停止点にする。
    const lastSpawnIndexAtMost = (maxIndex: number): number => {
        for (let i = Math.min(maxIndex, undoQueue.length - 1); 1 <= i; i -= 1) {
            if (undoQueue[i].fixed) {
                return -1;
            }
            if (undoSpawnFlags[i]) {
                return i;
            }
        }
        return -1;
    };

    // 巻き戻し先として残すインデックス。undefinedのときは単発undoへフォールバックする
    const findRewindTarget = (currentPieceSpawned: boolean): number | undefined => {
        const top = undoQueue.length - 1;
        if (top < 1) {
            return undefined;
        }

        const current = lastSpawnIndexAtMost(top);
        if (current < 0) {
            return undefined;
        }
        const previous = lastSpawnIndexAtMost(current - 1);

        // カレントミノがあるときは一つ手前のスポーンまで、ないときは直近のスポーンまで戻す
        const candidates = currentPieceSpawned ? [previous, current] : [current, previous];
        for (const candidate of candidates) {
            if (1 <= candidate && candidate < top) {
                return candidate;
            }
        }
        return undefined;
    };

    // Multi-step undo/redo applies tasks one after another to the same pages. A step that restores
    // Tree mode as a whole returns pages with #TREE= embedded, and a later page-only step may
    // replace the first page and drop it. Take the tree out at that step and put it back at the end.
    const treeFitsPages = (tree: SerializedTree, pages: Page[]): boolean => {
        const indices = tree.nodes.map(node => node.pageIndex).filter(index => index !== VIRTUAL_PAGE_INDEX);
        return indices.length === pages.length && new Set(indices).size === pages.length
            && indices.every(index => 0 <= index && index < pages.length);
    };

    const treeAcrossSteps = () => {
        let tree: SerializedTree | null | undefined;
        return {
            take: (step: Result): Result => {
                if (step.treeDisabled === true) {
                    tree = null;
                    return step;
                }
                if (step.treeDisabled === false) {
                    const extracted = extractTreeFromPages(step.pages);
                    // Without #TREE= there is nothing to carry; loadPagesViaHistory decides as for one step
                    tree = extracted.tree ?? undefined;
                    return { ...step, pages: extracted.cleanedPages };
                }
                return step;
            },
            finish: (last: Result): Result => {
                if (tree === undefined) {
                    return last;
                }
                if (tree === null) {
                    return { ...last, treeDisabled: true };
                }
                // Later steps may have inserted or removed pages the carried tree does not know
                // about; rebuild it from the pages then, as loadPagesViaHistory does for one step.
                const fitting = treeFitsPages(tree, last.pages) ? tree : createTreeFromPages(last.pages);
                return { ...last, pages: embedTreeInPages(last.pages, fitting, true), treeDisabled: false };
            },
        };
    };

    const revertOnce = async (pages: Page[]): Promise<Result | undefined> => {
        const lastTask = undoQueue.pop();
        const lastViewMode = undoViewModes.pop();
        const lastSpawnFlag = undoSpawnFlags.pop() ?? false;
        if (lastTask === undefined) {
            return undefined;
        }

        redoQueue.push(lastTask);
        redoViewModes.push(lastViewMode);
        redoSpawnFlags.push(lastSpawnFlag);

        const result = lastTask.fixed ? (await lastTask.revert()) : lastTask.revert(pages);
        return {
            pages: result.pages,
            index: result.index,
            undoCount: undoQueue.length - 1,
            redoCount: redoQueue.length,
            treeViewMode: lastViewMode,
            treeDisabled: result.treeDisabled,
            documentReplaced: result.documentReplaced,
            treeState: result.treeState,
        };
    };

    const replayOnce = async (pages: Page[]): Promise<Result | undefined> => {
        const lastTask = redoQueue.pop();
        const lastViewMode = redoViewModes.pop();
        const lastSpawnFlag = redoSpawnFlags.pop() ?? false;
        if (lastTask === undefined) {
            return undefined;
        }

        undoQueue.push(lastTask);
        undoViewModes.push(lastViewMode);
        undoSpawnFlags.push(lastSpawnFlag);

        const result = lastTask.fixed ? (await lastTask.replay()) : lastTask.replay(pages);
        return {
            pages: result.pages,
            index: result.index,
            undoCount: undoQueue.length - 1,
            redoCount: redoQueue.length,
            treeViewMode: lastViewMode,
            treeDisabled: result.treeDisabled,
            documentReplaced: result.documentReplaced,
            treeState: result.treeState,
        };
    };

    const isOnSpawnBoundary = (): boolean => {
        return 1 <= undoQueue.length && undoSpawnFlags[undoQueue.length - 1];
    };

    const isStandalone = (task: HistoryTask | undefined): boolean => task !== undefined && task.standalone === true;

    // The nearest standalone task under the top, not crossing a load (a fixed task) or a spawn. Index 0
    // counts too: stopping there keeps the task itself, which is where grouped redo starts from.
    const lastStandaloneBelow = (top: number): number | undefined => {
        if (top < 0 || undoQueue[top].fixed) {
            return undefined;
        }
        for (let i = top - 1; 0 <= i; i -= 1) {
            if (isStandalone(undoQueue[i])) {
                return i;
            }
            if (undoQueue[i].fixed || undoSpawnFlags[i]) {
                return undefined;
            }
        }
        return undefined;
    };

    // A grouped step switched documents if any of its steps did, not only the last one
    const withDocumentReplaced = (result: Result, replaced: boolean): Result => (
        replaced ? { ...result, documentReplaced: true } : result
    );

    // 保存データがどのURLの d= から始まったか（toUrlFumenKey）。それ以外から読み込んだときは undefined
    let autosaveSourceUrlKey: string | undefined;
    const writeBuiltFumen = (buildPages: () => Page[], sourceUrlKey: string | undefined) => {
        try {
            writeFumen(buildPages(), sourceUrlKey);
        } catch (error) {
            console.error(error);
        }
    };

    return {
        // 即時保存。強制リロードのように直後にページが破棄される場面で、遅延保存の取りこぼしを防ぐ
        saveImmediately: (pages: Page[]) => {
            // 待機中の保存は古い状態なので、後から上書きさせない
            autosaveScheduler.cancel();
            writeFumen(pages, autosaveSourceUrlKey);
        },
        // 自動保存。ページは書き込む直前に組み立てる
        save: (buildPages: () => Page[]) => {
            const sourceUrlKey = autosaveSourceUrlKey;
            autosaveScheduler.schedule(() => writeBuiltFumen(buildPages, sourceUrlKey));
        },
        // 書き込み待ちの自動保存があるときだけ、すぐに保存する。
        // 起動時の読み込み前（初期状態の空ページ）や保存済みの状態で書き込むと、保存データを不要に上書きしてしまう。
        // pagehide でも書き込めるよう、同期で完了させる
        flush: (buildPages: () => Page[]) => {
            autosaveScheduler.flush(() => writeBuiltFumen(buildPages, autosaveSourceUrlKey));
        },
        setAutosaveSource: (sourceUrlKey: string | undefined) => {
            autosaveSourceUrlKey = sourceUrlKey;
        },
        // タスクの追加
        register: (
            task: HistoryTask, mergeKey?: string, viewMode?: TreeViewMode, pieceSpawn: boolean = false,
        ): number => {
            const lastTask = undoQueue[undoQueue.length - 1];

            if (lastTask !== undefined && lastTask.key === mergeKey
                && isOperationTask(lastTask) && isOperationTask(task)
                && !isStandalone(lastTask) && !isStandalone(task)
            ) {
                // keyが同じときはくっつける
                // 現時点では OperationTask 同士のみ対応
                // 結合後のエントリの終端状態は新しいタスクの終端状態になるため、フラグも上書きする
                undoQueue[undoQueue.length - 1] = toDecoratorOperationTask(lastTask, task);
                undoViewModes[undoViewModes.length - 1] = viewMode;
                undoSpawnFlags[undoSpawnFlags.length - 1] = pieceSpawn;
            } else {
                // そのまま追加する
                if (undoQueue.length < 200) {
                    undoQueue.push(task);
                    undoViewModes.push(viewMode);
                    undoSpawnFlags.push(pieceSpawn);
                } else {
                    undoQueue.shift();
                    undoViewModes.shift();
                    undoSpawnFlags.shift();
                    undoQueue.push(task);
                    undoViewModes.push(viewMode);
                    undoSpawnFlags.push(pieceSpawn);
                }
            }

            redoQueue = [];
            redoViewModes = [];
            redoSpawnFlags = [];
            return undoQueue.length - 1;
        },
        undo: async (pages: Page[]): Promise<Result | undefined> => {
            return revertOnce(pages);
        },
        // INPUT + NEXTキュー用。一つ手前のミノがスポーンされた直後の状態まで一括で戻す
        undoToPieceSpawn: async (
            pages: Page[], { currentPieceSpawned }: { currentPieceSpawned: boolean },
        ): Promise<Result | undefined> => {
            const top = undoQueue.length - 1;
            let target = isStandalone(undoQueue[top]) ? undefined : findRewindTarget(currentPieceSpawned);
            if (target === undefined && !isStandalone(undoQueue[top])) {
                // No spawn to stop at since a standalone task: go back to the state right after it,
                // as grouped redo goes forward from there
                target = lastStandaloneBelow(top);
            }
            if (target === undefined) {
                return revertOnce(pages);
            }
            // Stop with a standalone task on top: its result is as far back as one grouped undo goes
            for (let i = top - 1; target < i; i -= 1) {
                if (isStandalone(undoQueue[i])) {
                    target = i;
                    break;
                }
            }

            const steps = treeAcrossSteps();
            let result: Result | undefined;
            let currentPages = pages;
            let replaced = false;
            while (target < undoQueue.length - 1) {
                const reverted = await revertOnce(currentPages);
                if (reverted === undefined) {
                    break;
                }
                replaced = replaced || reverted.documentReplaced === true;
                result = steps.take(reverted);
                currentPages = result.pages;
            }
            return result !== undefined ? withDocumentReplaced(steps.finish(result), replaced) : undefined;
        },
        redo: async (pages: Page[]): Promise<Result | undefined> => {
            return replayOnce(pages);
        },
        // undoToPieceSpawn と対称。境界上にいるときだけ次のスポーン直後まで一括で進める
        redoToPieceSpawn: async (pages: Page[]): Promise<Result | undefined> => {
            // The state right after a standalone task also starts a group; otherwise a grouped undo
            // that stopped there could not be redone as one group
            const onBoundary = isOnSpawnBoundary() || isStandalone(undoQueue[undoQueue.length - 1]);
            if (!onBoundary || isStandalone(redoQueue[redoQueue.length - 1])) {
                return replayOnce(pages);
            }

            const steps = treeAcrossSteps();
            let result: Result | undefined;
            let currentPages = pages;
            let replaced = false;
            while (0 < redoQueue.length) {
                // A standalone task is never part of a group: stop in front of it
                if (isStandalone(redoQueue[redoQueue.length - 1])) {
                    break;
                }
                const replayed = await replayOnce(currentPages);
                if (replayed === undefined) {
                    break;
                }
                replaced = replaced || replayed.documentReplaced === true;
                result = steps.take(replayed);
                currentPages = result.pages;
                if (isOnSpawnBoundary()) {
                    break;
                }
            }
            return result !== undefined ? withDocumentReplaced(steps.finish(result), replaced) : undefined;
        },
        lastKey: (): (string | undefined) => {
            const lastTask = undoQueue[undoQueue.length - 1];
            return lastTask !== undefined ? lastTask.key : undefined;
        },
    };
})();

interface UserSettings {
    ghostVisible: boolean;
    deleteSpawnMinoOnPaintDrag: boolean;
    paintPaletteMinoDesign: boolean;
    keepGrayOnPaintDrag: boolean;
    flagsHidden: boolean;
    boardInfoVisible: boolean;
    boardPcRateVisible: boolean;
    boardCoverRateVisible: boolean;
    boardCoverRateSource: BoardCoverRateSource;
    boardRateConditions: BoardRateConditionChoices;
    initialScreen: InitialScreenSetting;
    openTreeScreenOnTreeData: boolean;
    utilsMenuPinned: boolean;
    loop: boolean;
    shortcutLabelVisible: boolean;
    gradient: string;  // Pieceの順に数字で保存する e.g., 112233001
    paletteShortcuts: string;  // JSON文字列で保存
    editShortcuts: string;  // JSON文字列で保存
    pieceShortcuts: string;  // JSON文字列で保存
    pieceShortcutDasFrames: number;
    pieceShortcutArrFrames: number;
    pieceShortcutDasCutFrames: number;
    pieceShortcutSdf: number | string;
    pieceShortcutSoftDropPriority: boolean;
    pieceSpawnRotation: SpawnRotationMode;
    pieceShortcutDasMs?: number;
    pieceShortcutArrMs?: number;
    gifFrameDelayMs: number;
    rotationSystem: RotationSystem;
    sevenBagGrayEnabled: boolean;
    pageRotationLimit: number;
}

export interface ViewSettings {
    trimTopBlank: boolean;
    shortenUrls: boolean;
    exportShowPageNumbers: boolean;
    exportShowComments: boolean;
    exportImageOptionsOpen: boolean;
    exportOtherSitesOpen: boolean;
    imagePreviewOptionsOpen: boolean;
    treeOperationScope: TreeOperationScope;
    grayAfterLineClear: boolean;
    editorSidePanel: boolean;
    editorSidePanelTab: EditorSidePanelTab;
    editorSidePanelWidth: number | null;
    pieceLayout: PieceLayoutMode;
    queueInputMode: QueueInputMode;
    solverTool: SolverTool;
    coldClearTopBranchCount: number;
    coldClearHoldAllowed: boolean;
    coldClearSpeculate: boolean;
    coldClearNextLimit: number | null;
    coldClearWeightsPreset: number;
    coldClearThinkMs: number;
    coldClearInputGuideEnabled: boolean;
    // 値の検証（未知値・このビルドで使えないエンジンの扱い）は復元側のアクションで行う
    aiEngine: string;
    soldSlearBudget: string;
    replaySelfPlayer: string | null;
    replayShowOpponent: boolean;
    replayAnalysisThinkMs: number;
    replaySoldSlearBudget: string;
    pcFinderLines: number;
    pcFinderUseHold: boolean;
    pcFinderUse180: boolean;
    pcFinderDropMode: PcFinderDropMode;
    pcFinderSolutionLimit: number;
    pcFinderFindMinimal: boolean;
    pcFinderTimeLimitSec: number;
    pcFinderCondition: PcFinderConditionKind;
    pcFinderTspinLines: number;
    pcFinderTspinMini: boolean;
    pcFinderConditionTimeLimitSec: number;
    coverFinderUseHold: boolean;
    coverFinderUse180: boolean;
    coverFinderDropMode: PcFinderDropMode;
    coverFinderMirror: CoverMirror;
    coverFinderTimeLimitSec: number;
    coverFinderCondition: PcFinderConditionKind;
    coverFinderTspinLines: number;
    coverFinderTspinMini: boolean;
}

const safer = {
    fumenV115: (value: any): string | undefined => {
        const safeString = safer.string(value);
        const re = /^v115@[a-zA-Z0-9+/?]+$/;
        return safeString && re.test(safeString) ? safeString : undefined;
    },
    string: (value: any): string | undefined => {
        return isString(value) ? value : undefined;
    },
    boolean: (value: any): boolean | undefined => {
        return isBoolean(value) ? value : undefined;
    },
    number: (value: any): number | undefined => {
        return isNumber(value) && !isNaN(value) ? value : undefined;
    },
    // 欠損・不正値時はguideline SRS相当の 'srs' にフォールバックする（後方互換重視）。
    rotationSystem: (value: any): RotationSystem => {
        return value === 'classic' || value === 'srs' || value === 'srsPlus' ? value : 'srs';
    },
    // 未知の値は復元せず、既定値（off）のままにする。
    spawnRotation: (value: any): SpawnRotationMode | undefined => {
        return isValidSpawnRotationMode(value) ? value : undefined;
    },
    editorSidePanelTab: (value: any): EditorSidePanelTab | undefined => {
        return value === 'list' || value === 'tree' ? value : undefined;
    },
    pieceLayout: (value: any): PieceLayoutMode | undefined => {
        return value === 'play' || value === 'select' ? value : undefined;
    },
    queueInputMode: (value: any): QueueInputMode | undefined => {
        return value === 'slots' || value === 'quiz' ? value : undefined;
    },
    solverTool: (value: any): SolverTool | undefined => {
        return value === 'ai' || value === 'pc' || value === 'cover' ? value : undefined;
    },
    treeOperationScope: (value: any): TreeOperationScope | undefined => {
        return value === 'node' || value === 'subtree' || value === 'descendants' ? value : undefined;
    },
};

// localStorage は、サイトデータをブロックしたブラウザではアクセス自体が例外になる。
// 容量超過でも setItem が例外になる。どちらも起動や action を止めないよう握りつぶす。
const safeGetItem = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const safeSetItem = (key: string, value: string): boolean => {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch (error) {
        console.warn(`Failed to save ${key} to localStorage:`, error);
        return false;
    }
};

const safeRemoveItem = (key: string): void => {
    try {
        localStorage.removeItem(key);
    } catch (error) {
        console.warn(`Failed to remove ${key} from localStorage:`, error);
    }
};

const safeParseJson = (data: string): any => {
    try {
        return JSON.parse(data);
    } catch {
        return undefined;
    }
};

// 読めないときは null。空と区別しないと、続く保存で既存の一覧を消してしまう。中身の検査は restoreSolverPresets
const loadPresetList = (key: string): unknown[] | null => {
    let data: string | null;
    try {
        data = localStorage.getItem(key);
    } catch {
        return null;
    }
    const presets = data === null ? [] : safeParseJson(data);
    return Array.isArray(presets) ? presets : [];
};

export const localStorageWrapper = {
    // 本体を書けなかったときに保存元だけ更新すると、次回起動で古い本体を今のURLの続きとして復元してしまう
    saveFumen: (data: string, sourceUrlKey?: string): boolean => {
        if (!safeSetItem('data@1', data)) {
            return false;
        }
        if (sourceUrlKey !== undefined) {
            if (!safeSetItem('data-source@1', sourceUrlKey)) {
                // 古い保存元を残すと、別のURLのタブが今の本体を自分の続きとして復元してしまう
                safeRemoveItem('data-source@1');
            }
        } else {
            safeRemoveItem('data-source@1');
        }
        return true;
    },
    loadFumen: (): string | undefined => {
        const data = safeGetItem('data@1');
        return safer.fumenV115(data);
    },
    loadFumenSourceUrlKey: (): string | undefined => {
        return safer.string(safeGetItem('data-source@1'));
    },
    savePageIndex: (index: number) => {
        safeSetItem('data-page@1', String(index));
    },
    loadPageIndex: (): number | undefined => {
        const data = safeGetItem('data-page@1');
        if (data === null || !/^\d+$/.test(data)) {
            return undefined;
        }
        return Number(data);
    },
    saveUserSettings: (data: UserSettings) => {
        safeSetItem('user-settings@1', JSON.stringify(data));
    },
    loadUserSettings: (): Partial<UserSettings> => {
        const data = safeGetItem('user-settings@1');
        if (!data) {
            return {};
        }
        const obj = safeParseJson(data);
        if (obj === null || typeof obj !== 'object') {
            return {};
        }

        return {
            ghostVisible: safer.boolean(obj.ghostVisible),
            deleteSpawnMinoOnPaintDrag: safer.boolean(obj.deleteSpawnMinoOnPaintDrag),
            paintPaletteMinoDesign: safer.boolean(obj.paintPaletteMinoDesign),
            keepGrayOnPaintDrag: safer.boolean(obj.keepGrayOnPaintDrag),
            flagsHidden: safer.boolean(obj.flagsHidden),
            boardInfoVisible: safer.boolean(obj.boardInfoVisible),
            boardPcRateVisible: safer.boolean(obj.boardPcRateVisible),
            boardCoverRateVisible: safer.boolean(obj.boardCoverRateVisible),
            boardCoverRateSource: boardCoverRateSourceFrom(obj.boardCoverRateSource),
            boardRateConditions: boardRateConditionChoicesFrom(obj.boardRateConditions),
            initialScreen: initialScreenSettingFrom(obj),
            openTreeScreenOnTreeData: safer.boolean(obj.openTreeScreenOnTreeData),
            utilsMenuPinned: safer.boolean(obj.utilsMenuPinned),
            loop: safer.boolean(obj.loop),
            shortcutLabelVisible: safer.boolean(obj.shortcutLabelVisible),
            gradient: safer.string(obj.gradient),
            paletteShortcuts: safer.string(obj.paletteShortcuts),
            editShortcuts: safer.string(obj.editShortcuts),
            pieceShortcuts: safer.string(obj.pieceShortcuts),
            pieceShortcutDasFrames: safer.number(obj.pieceShortcutDasFrames),
            pieceShortcutArrFrames: safer.number(obj.pieceShortcutArrFrames),
            pieceShortcutDasCutFrames: safer.number(obj.pieceShortcutDasCutFrames),
            pieceShortcutSdf: obj.pieceShortcutSdf === 'Infinity' ? Infinity : safer.number(obj.pieceShortcutSdf),
            pieceShortcutSoftDropPriority: safer.boolean(obj.pieceShortcutSoftDropPriority),
            pieceSpawnRotation: safer.spawnRotation(obj.pieceSpawnRotation),
            pieceShortcutDasMs: safer.number(obj.pieceShortcutDasMs),
            pieceShortcutArrMs: safer.number(obj.pieceShortcutArrMs),
            gifFrameDelayMs: safer.number(obj.gifFrameDelayMs),
            rotationSystem: safer.rotationSystem(obj.rotationSystem),
            sevenBagGrayEnabled: safer.boolean(obj.sevenBagGrayEnabled),
            pageRotationLimit: safer.number(obj.pageRotationLimit),
        };
    },
    // 本番とプレビューは localStorage を共有する。view-settings に入れると、この項目を知らないビルドの保存で消えるため分ける
    savePcFinderPresets: (presets: PcFinderPreset[]): boolean => (
        safeSetItem('pc-finder-presets@1', JSON.stringify(presets))
    ),
    loadPcFinderPresets: () => loadPresetList('pc-finder-presets@1'),
    // PC Finder と同じキーにはしない。項目が違い、Cover を知らないビルドが保存すると消えるため
    saveCoverFinderPresets: (presets: CoverFinderPreset[]): boolean => (
        safeSetItem('cover-finder-presets@1', JSON.stringify(presets))
    ),
    loadCoverFinderPresets: () => loadPresetList('cover-finder-presets@1'),
    saveSeenReleaseNote: (scope: string, id: string): boolean => (
        safeSetItem(`release-notes-seen@1:${scope}`, id)
    ),
    loadSeenReleaseNote: (scope: string): string | undefined => (
        safer.string(safeGetItem(`release-notes-seen@1:${scope}`))
    ),
    // 以前からの利用者かどうか。閲覧しかしていないと、どれも残っていないことがある
    hasStoredData: (): boolean => (
        ['data@1', 'user-settings@1', 'view-settings@1'].some(key => safeGetItem(key) !== null)
    ),
    saveViewSettings: (data: ViewSettings) => {
        safeSetItem('view-settings@1', JSON.stringify(data));
    },
    loadViewSettings: (): Partial<ViewSettings> => {
        const data = safeGetItem('view-settings@1');
        if (!data) {
            return {};
        }

        const obj = safeParseJson(data);
        if (obj === null || typeof obj !== 'object') {
            return {};
        }

        const legacyScope = safer.boolean(obj.buttonDropMovesSubtree);
        return {
            trimTopBlank: safer.boolean(obj.trimTopBlank),
            shortenUrls: safer.boolean(obj.shortenUrls),
            exportShowPageNumbers: safer.boolean(obj.exportShowPageNumbers),
            exportShowComments: safer.boolean(obj.exportShowComments),
            exportImageOptionsOpen: safer.boolean(obj.exportImageOptionsOpen),
            exportOtherSitesOpen: safer.boolean(obj.exportOtherSitesOpen),
            imagePreviewOptionsOpen: safer.boolean(obj.imagePreviewOptionsOpen),
            treeOperationScope: safer.treeOperationScope(obj.treeOperationScope)
                ?? (legacyScope === undefined ? undefined : legacyScope ? 'subtree' : 'node'),
            grayAfterLineClear: safer.boolean(obj.grayAfterLineClear),
            editorSidePanel: safer.boolean(obj.editorSidePanel),
            editorSidePanelTab: safer.editorSidePanelTab(obj.editorSidePanelTab),
            editorSidePanelWidth: obj.editorSidePanelWidth === null
                ? null
                : safer.number(obj.editorSidePanelWidth),
            pieceLayout: safer.pieceLayout(obj.pieceLayout),
            queueInputMode: safer.queueInputMode(obj.queueInputMode),
            solverTool: safer.solverTool(obj.solverTool),
            coldClearTopBranchCount: safer.number(obj.coldClearTopBranchCount),
            coldClearHoldAllowed: safer.boolean(obj.coldClearHoldAllowed),
            coldClearSpeculate: safer.boolean(obj.coldClearSpeculate),
            coldClearNextLimit: obj.coldClearNextLimit === null
                ? null
                : safer.number(obj.coldClearNextLimit),
            coldClearWeightsPreset: safer.number(obj.coldClearWeightsPreset),
            coldClearThinkMs: safer.number(obj.coldClearThinkMs),
            coldClearInputGuideEnabled: safer.boolean(obj.coldClearInputGuideEnabled),
            aiEngine: safer.string(obj.aiEngine),
            soldSlearBudget: safer.string(obj.soldSlearBudget),
            replaySelfPlayer: obj.replaySelfPlayer === null ? null : safer.string(obj.replaySelfPlayer),
            replayShowOpponent: safer.boolean(obj.replayShowOpponent),
            replayAnalysisThinkMs: safer.number(obj.replayAnalysisThinkMs),
            replaySoldSlearBudget: safer.string(obj.replaySoldSlearBudget),
            // 値の範囲は復元側（normalizePcFinderOptions）で丸める
            pcFinderLines: safer.number(obj.pcFinderLines),
            pcFinderUseHold: safer.boolean(obj.pcFinderUseHold),
            pcFinderUse180: safer.boolean(obj.pcFinderUse180),
            pcFinderDropMode: obj.pcFinderDropMode === 'soft' || obj.pcFinderDropMode === 'hard'
                ? obj.pcFinderDropMode : undefined,
            pcFinderSolutionLimit: safer.number(obj.pcFinderSolutionLimit),
            pcFinderFindMinimal: safer.boolean(obj.pcFinderFindMinimal),
            pcFinderTimeLimitSec: safer.number(obj.pcFinderTimeLimitSec),
            pcFinderCondition: ['none', 'tspin', 'quad', 'b2b'].indexOf(obj.pcFinderCondition) !== -1
                ? obj.pcFinderCondition : undefined,
            pcFinderTspinLines: safer.number(obj.pcFinderTspinLines),
            pcFinderTspinMini: safer.boolean(obj.pcFinderTspinMini),
            pcFinderConditionTimeLimitSec: safer.number(obj.pcFinderConditionTimeLimitSec),
            // 値の範囲は復元側（normalizeCoverFinderOptions）で丸める
            coverFinderUseHold: safer.boolean(obj.coverFinderUseHold),
            coverFinderUse180: safer.boolean(obj.coverFinderUse180),
            coverFinderDropMode: obj.coverFinderDropMode === 'soft' || obj.coverFinderDropMode === 'hard'
                ? obj.coverFinderDropMode : undefined,
            // 旧 Only は廃止したので On（include）として読む
            coverFinderMirror: obj.coverFinderMirror === 'only' ? 'include'
                : ['off', 'include'].indexOf(obj.coverFinderMirror) !== -1 ? obj.coverFinderMirror : undefined,
            coverFinderTimeLimitSec: safer.number(obj.coverFinderTimeLimitSec),
            coverFinderCondition: ['none', 'tspin', 'quad', 'b2b'].indexOf(obj.coverFinderCondition) !== -1
                ? obj.coverFinderCondition : undefined,
            coverFinderTspinLines: safer.number(obj.coverFinderTspinLines),
            coverFinderTspinMini: safer.boolean(obj.coverFinderTspinMini),
        };
    },
};
