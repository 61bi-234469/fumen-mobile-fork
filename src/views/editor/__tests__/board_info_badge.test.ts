import { default as i18next } from 'i18next';
import { Field } from '../../../lib/fumen/field';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { initialCoverFinderState } from '../../../lib/cover_finder/state';
import { Piece } from '../../../lib/enums';
import { initialPcFinderState } from '../../../lib/pc_finder/state';
import { defaultBoardRateConditionChoices } from '../../../lib/board_rate/conditions';
import { BoardRateResult, initialBoardRateState } from '../../../lib/board_rate/types';
import {
    boardInfoBadge, boardInfoText, BoardRateRow, boardRateValue, resolveBoardInfoBadge,
} from '../board_info_badge';

const info = { height: 4, blocks: 12, empty: 28, pcLines: 4 };

const createActions = () => ({
    syncBoardRate: jest.fn(), stopBoardRate: jest.fn(), commitCommentText: jest.fn(), solveBoardRate: jest.fn(),
});

const createState = ({ mode, ...overrides }: any = {}): any => ({
    fumen: {
        currentIndex: 0,
        pages: [{
            index: 0, field: { obj: new Field({}) }, comment: { text: '' },
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
        }],
    },
    mode: {
        boardInfoVisible: true, boardPcRateVisible: false, boardCoverRateVisible: false, rotationSystem: 'srs',
        boardCongruentRateVisible: false, boardRateConditions: defaultBoardRateConditionChoices,
        ...mode,
    },
    pcFinder: initialPcFinderState,
    coverFinder: initialCoverFinderState,
    boardRate: initialBoardRateState,
    events: { inferences: [] },
    rectSelect: { status: 'none' },
    ...overrides,
});

describe('board info badge', () => {
    beforeAll(async () => {
        await i18next.init({
            lng: 'en',
            resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
        });
    });

    it.each(['en', 'ja'])('shortens the text with the field and keeps the labels in English (%s)', async (lng) => {
        await i18next.changeLanguage(lng);
        expect(boardInfoText(info, 272)).toBe('HEIGHT 4 · BLOCKS 12 · EMPTY 28 (4n) · MIN 4L');
        expect(boardInfoText(info, 271)).toBe('H 4 · B 12 · E 28 (4n) · MIN 4L');
        expect(boardInfoText(info, 183)).toBe('E28(4n) MIN4L');
        expect(boardInfoText({ height: 2, blocks: 1, empty: 19, pcLines: null }, 200))
            .toBe('H 2 · B 1 · E 19 (4n+3) · MIN —');
    });

    const badgeOf = (overrides: any = {}, commentPending = false) => (
        resolveBoardInfoBadge(createState(overrides), commentPending)
    );

    test('is shown with any of the settings on, each with its own line', () => {
        const info0 = { height: 0, blocks: 0, empty: 0, pcLines: 2 };
        expect(badgeOf()).toEqual({ info: info0, rates: [], keys: {}, tappable: true });
        expect(badgeOf({ mode: { boardInfoVisible: false } })).toBeUndefined();
        const linesOf = (mode: any) => {
            const badge = badgeOf({ mode })!;
            // An empty board has the four lines of the setting and the fewest
            expect(Object.keys(badge.keys)).toEqual(badge.rates.flatMap(
                ({ kind }) => (kind === 'pc' ? ['pc:none', 'pcMin:none'] : [`${kind}:none`]),
            ));
            return [badge.info !== null, ...badge.rates.map(rate => rate.kind)];
        };
        const on = { boardPcRateVisible: true, boardCoverRateVisible: true };
        expect(linesOf(on)).toEqual([true, 'pc', 'cover']);
        expect(linesOf({ ...on, boardInfoVisible: false })).toEqual([false, 'pc', 'cover']);
        expect(linesOf({ ...on, boardPcRateVisible: false })).toEqual([true, 'cover']);
        expect(linesOf({ ...on, boardInfoVisible: false, boardCoverRateVisible: false })).toEqual([false, 'pc']);
        expect(linesOf({ ...on, boardCongruentRateVisible: true })).toEqual([true, 'pc', 'cover', 'congruent']);
        expect(linesOf({ boardCongruentRateVisible: true })).toEqual([true, 'congruent']);
    });

    test('is hidden while blocks on screen are not in the page', () => {
        const mode = { boardPcRateVisible: true };
        expect(badgeOf({ mode, events: { inferences: [0] } })).toBeUndefined();
        expect(badgeOf({ mode, rectSelect: { status: 'floating' } })).toBeUndefined();
        expect(badgeOf({ mode, rectSelect: { status: 'selected' } })).toBeDefined();
    });

    test('shows a result only for the board it was calculated on', () => {
        const mode = { boardPcRateVisible: true, boardCoverRateVisible: true };
        const result: BoardRateResult = { status: 'done', success: 83, total: 100 };
        // Enough pieces for four lines
        const input = { ...initialPcFinderState.input, queueText: '*p7,*p4' };
        const state = createState({ mode, pcFinder: { ...initialPcFinderState, input } });
        const keys = resolveBoardInfoBadge(state, false)!.keys;
        const textsOf = (commentPending = false) => (
            resolveBoardInfoBadge(state, commentPending)!.rates.map(
                ({ text, fewest, settings }) => `${text}${fewest !== null ? fewest.text : ''} | ${settings}`,
            )
        );
        const waiting = ['PC 4L … · 2L … | *p7,*p4', 'COVER … | *p7'];
        expect(textsOf()).toEqual(waiting);
        const entryOf = (key: any, success: number) => ({ key, result: { ...result, success } });
        state.boardRate = {
            'pc:none': entryOf(keys['pc:none'], 83), 'pcMin:none': entryOf(keys['pcMin:none'], 20),
            'cover:none': entryOf(keys['cover:none'], 66),
        };
        const rated = ['PC 4L 83.00% · 2L 20.00% | *p7,*p4', 'COVER 66.00% | *p7'];
        expect(textsOf()).toEqual(rated);
        // A comment being typed is not in the page yet, and may hold another queue; without a change the result
        // comes back
        expect(textsOf(true)).toEqual(['PC 4L … · 2L … | ', 'COVER … | ']);
        expect(textsOf()).toEqual(rated);
        [0, 1, 2, 3].forEach(index => state.fumen.pages[0].field.obj.setToPlayField(index, Piece.Gray));
        expect(textsOf()).toEqual(waiting);
        // Two lines fewer blocks: only an odd number of lines is left, then none
        [4, 5].forEach(index => state.fumen.pages[0].field.obj.setToPlayField(index, Piece.Gray));
        expect(textsOf()[0]).toBe('PC 3L … · 1L … | LINES 4 · *p7,*p4');
        state.fumen.pages[0].field.obj.setToPlayField(6, Piece.Gray);
        expect(textsOf()[0]).toBe('PC — | LINES 4 · *p7,*p4');
    });

    describe('when the queue is too short for the larger line count', () => {
        // 24 cells are left up to five lines, and 44 up to seven: 6 and 11 pieces
        const stateOf = (
            { queueText = '*p7', conditions = ['none'], options = {} }:
            { queueText?: string; conditions?: string[]; options?: any } = {},
        ) => {
            const state = createState({
                mode: { boardPcRateVisible: true, boardRateConditions: { pc: conditions, cover: [], congruent: [] } },
                pcFinder: {
                    ...initialPcFinderState,
                    options: { ...initialPcFinderState.options, lines: 8, ...options },
                    input: { ...initialPcFinderState.input, queueText },
                },
            });
            for (let index = 0; index < 26; index += 1) {
                // Five cells on each of five rows, then one more on the top one
                const cell = index < 25 ? Math.floor(index / 5) * 10 + index % 5 : 45;
                state.fumen.pages[0].field.obj.setToPlayField(cell, Piece.Gray);
            }
            return state;
        };
        const rowsOf = (state: any, commentPending = false) => resolveBoardInfoBadge(state, commentPending)!.rates;
        const textsOf = (state: any, commentPending = false) => rowsOf(state, commentPending).map(
            ({ text, fewest, settings }) => `${text}${fewest !== null ? fewest.text : ''} | ${settings}`,
        );
        const apply = (state: any, line: string, result: BoardRateResult) => {
            const { keys } = resolveBoardInfoBadge(state, false)!;
            state.boardRate = { ...state.boardRate, [line]: { result, key: (keys as any)[line] } };
        };
        const need = (required: number): BoardRateResult => ({ required, status: 'need' });
        const done = (success: number, total: number): BoardRateResult => ({ success, total, status: 'done' });

        test.each<[string, BoardRateResult, string]>([
            ['none', done(5040, 5040), 'PC 5L 100.00%'],
            ['tspin', done(3842, 5040), 'PC 5L T-SPIN 76.23%'],
            ['tst', done(0, 5040), 'PC 5L TST 0.00%'],
            ['none', { status: 'time' }, 'PC 5L TIME'],
            ['none', { status: 'memory' }, 'PC 5L MEM'],
            ['none', { status: 'error' }, 'PC 5L ERR'],
            ['none', { status: 'none' }, 'PC 5L —'],
        ])('leaves it out under %s with %j', (condition, fewestResult, text) => {
            const state = stateOf({ conditions: [condition] });
            const waiting = text.replace(/[^ ]+$/, '…');
            // The same form from the start, whichever result comes first
            expect(textsOf(state)).toEqual([`${waiting} | LINES 8 · *p7`]);
            apply(state, `pcMin:${condition}`, fewestResult);
            expect(textsOf(state)).toEqual([`${text} | LINES 8 · *p7`]);
            apply(state, `pc:${condition}`, need(11));
            expect(textsOf(state)).toEqual([`${text} | LINES 8 · *p7`]);
            expect(rowsOf(state)[0]).toMatchObject({ result: fewestResult, fewest: null });
            state.boardRate = {};
            apply(state, `pc:${condition}`, need(11));
            expect(textsOf(state)).toEqual([`${waiting} | LINES 8 · *p7`]);
            // Typing a comment does not bring it back either
            expect(textsOf(state, true)).toEqual([`${waiting} | LINES 8`]);
        });

        test('shows the smaller NEED when it is too short for both', () => {
            const state = stateOf({ queueText: '*p5' });
            apply(state, 'pcMin:none', need(6));
            apply(state, 'pc:none', need(11));
            expect(textsOf(state)).toEqual(['PC 5L NEED 6 | LINES 8 · *p5']);
        });

        test('keeps NEED when there is no smaller line count', () => {
            const state = stateOf({ queueText: '*p5', options: { lines: 5 } });
            apply(state, 'pc:none', need(6));
            expect(textsOf(state)).toEqual(['PC 5L NEED 6 | *p5']);
        });

        test('keeps both line counts when the queue is long enough', () => {
            const state = stateOf({ queueText: '*p7,*p4' });
            expect(textsOf(state)).toEqual(['PC 7L … · 5L … | LINES 8 · *p7,*p4']);
            apply(state, 'pcMin:none', done(1, 4));
            apply(state, 'pc:none', { status: 'none' });
            expect(textsOf(state)).toEqual(['PC 7L — · 5L 25.00% | LINES 8 · *p7,*p4']);
        });

        test('shows the smaller line count in a narrow field, with a condition too', () => {
            const state = stateOf({ conditions: ['none', 'tspin'] });
            apply(state, 'pcMin:none', done(5040, 5040));
            apply(state, 'pcMin:tspin', done(3842, 5040));
            const actions = createActions();
            const node = boardInfoBadge(
                resolveBoardInfoBadge(state, false)!, { actions, fieldWidth: 183, fieldTop: 30 },
            ) as any;
            expect(node.children.slice(1).map((row: any) => row.children.map((child: any) => child.children[0])))
                .toEqual([['PC 5L 100.00%'], ['PC 5L T-SPIN 76.23%']]);
            expect(node.children[2].children[0].attributes).toMatchObject({
                datatest: 'board-info-pc-rate', 'data-status': 'done', 'data-success': '3842',
            });
        });
    });

    it.each(['en', 'ja'])('writes the settings in English (%s)', async (lng) => {
        await i18next.changeLanguage(lng);
        const options = { useHold: false, use180: false, dropMode: 'hard', condition: 'tspin', tspinMini: false };
        const state = createState({
            mode: { boardPcRateVisible: true, boardCoverRateVisible: true, rotationSystem: 'srsPlus' },
            pcFinder: { ...initialPcFinderState, options: { ...initialPcFinderState.options, ...options, lines: 5 } },
            coverFinder: {
                ...initialCoverFinderState,
                options: { ...initialCoverFinderState.options, ...options, mirror: 'include' },
            },
        });
        const changed = '*p7 · HOLD OFF · 180° OFF · HARD DROP · MINI OFF';
        expect(resolveBoardInfoBadge(state, false)!.rates.map(rate => rate.settings))
            .toEqual([`LINES 5 · ${changed}`, `${changed} · MIRROR`]);
    });

    test.each<[BoardRateResult | null, string]>([
        [null, '…'],
        [{ status: 'done', success: 352, total: 840 }, '41.90%'],
        [{ status: 'done', success: 0, total: 5040 }, '0.00%'],
        [{ status: 'done', success: 1, total: 5040 }, '0.02%'],
        [{ status: 'done', success: 5039, total: 5040 }, '99.98%'],
        [{ status: 'done', success: 2, total: 50000 }, '<0.01%'],
        [{ status: 'done', success: 49998, total: 50000 }, '>99.99%'],
        [{ status: 'done', success: 5040, total: 5040 }, '100.00%'],
        [{ status: 'done', success: 1, total: 1 }, 'OK'],
        [{ status: 'done', success: 0, total: 1 }, 'NG'],
        [{ status: 'need', required: 10 }, 'NEED 10'],
        [{ status: 'none' }, '—'],
        [{ status: 'time' }, 'TIME'],
        [{ status: 'memory' }, 'MEM'],
        [{ status: 'error' }, 'ERR'],
    ])('writes the result %j as %s', (result, text) => {
        expect(boardRateValue(result)).toBe(text);
    });

    it.each(['en', 'ja'])('names the lines and the condition, unescaped (%s)', async (lng) => {
        await i18next.changeLanguage(lng);
        const mode = { boardPcRateVisible: true, boardCoverRateVisible: true, boardCongruentRateVisible: true };
        const result: BoardRateResult = { status: 'done', success: 1, total: 50000 };
        const textsOf = (condition: string, tspinLines = 0) => {
            const options = { ...initialPcFinderState.options, condition, tspinLines, lines: 2 };
            const state = createState({
                mode,
                pcFinder: { ...initialPcFinderState, options },
                coverFinder: { ...initialCoverFinderState, options },
            });
            const { keys } = resolveBoardInfoBadge(state, false)!;
            state.boardRate = {};
            Object.keys(keys).forEach((line) => {
                state.boardRate[line] = { result, key: (keys as any)[line] };
            });
            return resolveBoardInfoBadge(state, false)!.rates.map(rate => rate.text);
        };
        expect(textsOf('none')).toEqual(['PC 2L <0.01%', 'COVER <0.01%', 'CONGRUENT <0.01%']);
        expect(textsOf('b2b')).toEqual(['PC 2L B2B <0.01%', 'COVER B2B <0.01%', 'CONGRUENT B2B <0.01%']);
        expect(textsOf('quad')).toEqual(['PC 2L QUAD <0.01%', 'COVER QUAD <0.01%', 'CONGRUENT QUAD <0.01%']);
        expect([0, 1, 2, 3].map(lines => textsOf('tspin', lines)[0]))
            .toEqual(['T-SPIN', 'TSS', 'TSD', 'TST'].map(name => `PC 2L ${name} <0.01%`));
    });

    test('has a row for every condition picked, with the settings on the first of each kind', () => {
        const state = createState({
            mode: {
                boardPcRateVisible: true, boardCoverRateVisible: true, boardCongruentRateVisible: true,
                boardRateConditions: { pc: ['solve', 'none', 'tsd'], cover: ['b2b', 'quad'], congruent: ['tsd'] },
            },
            pcFinder: { ...initialPcFinderState, options: { ...initialPcFinderState.options, lines: 2 } },
        });
        const rowsOf = () => resolveBoardInfoBadge(state, false)!.rates.map(({ text, settings }) => [text, settings]);
        const cover = [['COVER QUAD …', '*p7'], ['COVER B2B …', ''], ['CONGRUENT TSD …', '*p7']];
        // SOLVE has no condition, which is picked as well
        expect(rowsOf()).toEqual([['PC 2L …', '*p7'], ['PC 2L TSD …', ''], ...cover]);
        state.pcFinder.options = { ...state.pcFinder.options, condition: 'b2b' };
        expect(rowsOf()).toEqual([['PC 2L …', '*p7'], ['PC 2L TSD …', ''], ['PC 2L B2B …', ''], ...cover]);
        const { keys } = resolveBoardInfoBadge(state, false)!;
        state.boardRate = {
            'pc:tsd': { key: keys['pc:tsd'], result: { status: 'done', success: 1, total: 4 } },
        };
        expect(rowsOf()[1]).toEqual(['PC 2L TSD 25.00%', '']);
        // No perfect clear is possible under any condition
        state.fumen.pages[0].field.obj.setToPlayField(0, Piece.Gray);
        expect(rowsOf()).toEqual([['PC —', 'LINES 2 · *p7'], ...cover]);
        state.mode.boardRateConditions = { pc: [], cover: [], congruent: [] };
        expect(resolveBoardInfoBadge(state, false)!.rates).toEqual([]);
        state.mode.boardInfoVisible = false;
        expect(resolveBoardInfoBadge(state, false)).toBeUndefined();
    });

    test('sits in the gap above the field, never above the canvas, and leaves the pointer to it', () => {
        const actions = createActions();
        const badge = { info, rates: [], keys: {}, tappable: true };
        const styleOf = (fieldTop: number) => (
            (boardInfoBadge(badge, { actions, fieldTop, fieldWidth: 200 }) as any).attributes.style
        );
        expect(styleOf(30)).toMatchObject({ top: '16px', pointerEvents: 'none' });
        expect(styleOf(3)).toMatchObject({ top: '0px' });
    });

    test('stacks the lines and tells the scheduler about every render', () => {
        const actions = createActions();
        const keys = { 'pc:none': 'a', 'pcMin:none': 'b', 'cover:none': null };
        const pcRow = (condition: BoardRateRow['condition']): BoardRateRow => ({
            condition, kind: 'pc', text: 'PC 4L 0.00%', result: { status: 'done', success: 0, total: 5040 },
            fewest: { text: ' · 2L 28.57%', result: { status: 'done', success: 12, total: 42 }, lines: 2 },
            lines: 4, settings: '*p7',
        });
        const coverRow: BoardRateRow = {
            kind: 'cover', text: 'COVER …', result: null, fewest: null, condition: 'none', settings: '',
            lines: null,
        };
        const nodeOf = (fieldWidth: number, condition: BoardRateRow['condition'] = 'none') => boardInfoBadge(
            { info, keys, rates: [pcRow(condition), coverRow], tappable: true }, { actions, fieldWidth, fieldTop: 30 },
        ) as any;
        const textsOf = (node: any): string[][] => node.children.slice(1).map(
            (row: any) => row.children.map((child: any) => child.children[0]),
        );
        const node = nodeOf(200);
        expect(node.children[0].children[0]).toBe('H 4 · B 12 · E 28 (4n) · MIN 4L');
        expect(textsOf(node)).toEqual([['PC 4L 0.00%', ' · 2L 28.57%', '*p7'], ['COVER …']]);
        expect(node.children[1].children.map((child: any) => child.attributes)).toMatchObject([
            { datatest: 'board-info-pc-rate', 'data-status': 'done', 'data-success': '0', 'data-total': '5040' },
            {
                datatest: 'board-info-pc-fewest-rate', 'data-status': 'done', 'data-success': '12', 'data-total': '42',
            },
            { datatest: 'board-info-pc-settings' },
        ]);
        expect(node.children[2].children[0].attributes).toMatchObject({
            datatest: 'board-info-cover-rate', 'data-status': 'pending', 'data-success': '', 'data-total': '',
        });
        // A narrow field has no room for the settings, nor for a second rate behind a condition
        expect(textsOf(nodeOf(183))[0]).toEqual(['PC 4L 0.00%', ' · 2L 28.57%']);
        expect(textsOf(nodeOf(183, 'b2b'))[0]).toEqual(['PC 4L 0.00%']);
        expect(textsOf(nodeOf(184, 'b2b'))[0]).toHaveLength(3);

        node.attributes.oncreate();
        node.attributes.onupdate();
        expect(actions.syncBoardRate.mock.calls).toEqual([[{ keys }], [{ keys }]]);
        node.attributes.ondestroy();
        expect(actions.stopBoardRate).toHaveBeenCalledTimes(1);
    });

    describe('tapping a rate', () => {
        const createRatedState = () => createState({
            mode: { boardPcRateVisible: true, boardCoverRateVisible: true },
            pcFinder: {
                ...initialPcFinderState,
                options: { ...initialPcFinderState.options, condition: 'tspin', tspinLines: 2, lines: 4 },
                input: { ...initialPcFinderState.input, queueText: '*p7,*p4' },
            },
        });
        const nodeOf = (state: any, actions = createActions()) => boardInfoBadge(
            resolveBoardInfoBadge(state, false)!, { actions, fieldWidth: 300, fieldTop: 30 },
        ) as any;
        const clickEvent = () => ({ preventDefault: jest.fn(), stopPropagation: jest.fn() });

        test('solves with its lines and condition, after the comment being typed', () => {
            const state = createRatedState();
            // Two rows of six blocks: four lines, and two at the fewest
            for (let index = 0; index < 20; index += 1) {
                if (4 <= index % 10) {
                    state.fumen.pages[0].field.obj.setToPlayField(index, Piece.Gray);
                }
            }
            const actions = createActions();
            const [, pcRow, coverRow] = nodeOf(state, actions).children;
            const [aim, fewest, settings] = pcRow.children;
            for (const [target, lines] of [[aim, 4], [fewest, 2], [settings, 4]] as const) {
                const event = clickEvent();
                target.attributes.onclick(event);
                expect(actions.solveBoardRate).toHaveBeenLastCalledWith({ lines, kind: 'pc', condition: 'tsd' });
                // The field must not take the focus back from SOLVE
                expect(event.stopPropagation).toHaveBeenCalledTimes(1);
            }
            coverRow.children[0].attributes.onclick(clickEvent());
            expect(actions.solveBoardRate).toHaveBeenLastCalledWith({ kind: 'cover', condition: 'none', lines: null });
            expect(actions.commitCommentText).toHaveBeenCalledTimes(4);
            expect(actions.commitCommentText.mock.invocationCallOrder[3])
                .toBeLessThan(actions.solveBoardRate.mock.invocationCallOrder[3]);
        });

        test('works from the keyboard', () => {
            const actions = createActions();
            const [, pcRow] = nodeOf(createRatedState(), actions).children;
            const { onkeydown, role, tabindex } = pcRow.children[0].attributes;
            expect([role, tabindex]).toEqual(['button', 0]);
            onkeydown({ ...clickEvent(), key: 'a' });
            expect(actions.solveBoardRate).not.toHaveBeenCalled();
            onkeydown({ ...clickEvent(), key: 'Enter' });
            onkeydown({ ...clickEvent(), key: ' ' });
            expect(actions.solveBoardRate).toHaveBeenCalledTimes(2);
        });

        test.each<[string, any]>([
            ['a stroke', { events: { inferences: [], piece: Piece.Empty } }],
            ['a drag of the piece', { events: { inferences: [], drawing: true } }],
            ['a right-click stroke', { events: { inferences: [], rightStroke: 'erase' } }],
            ['a selection being drawn', { rectSelect: { status: 'selecting' } }],
        ])('leaves the pointer to the field during %s', (_, changes) => {
            const pointersOf = (state: any): string[] => nodeOf(state).children.slice(1).flatMap((row: any) => (
                row.children.map((child: any) => child.attributes.style.pointerEvents)
            ));
            const state = createRatedState();
            expect(new Set(pointersOf(state))).toEqual(new Set(['auto']));
            expect(new Set(pointersOf({ ...state, ...changes }))).toEqual(new Set(['none']));
        });
    });
});
