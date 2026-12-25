import { default as i18next } from 'i18next';
import { Field } from '../../../lib/fumen/field';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { initialCoverFinderState } from '../../../lib/cover_finder/state';
import { Piece } from '../../../lib/enums';
import { initialPcFinderState } from '../../../lib/pc_finder/state';
import { BoardRateResult, initialBoardRateState } from '../../../lib/board_rate/types';
import {
    boardInfoBadge, boardInfoText, BoardRateRow, boardRateValue, resolveBoardInfoBadge,
} from '../board_info_badge';

const info = { height: 4, blocks: 12, empty: 28, pcLines: 4 };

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
        expect(badgeOf()).toEqual({ info: info0, rates: [], keys: {} });
        expect(badgeOf({ mode: { boardInfoVisible: false } })).toBeUndefined();
        const linesOf = (mode: any) => {
            const badge = badgeOf({ mode })!;
            // An empty board has the four lines of the setting and the fewest
            expect(Object.keys(badge.keys)).toEqual(badge.rates.flatMap(
                ({ kind }) => (kind === 'pc' ? ['pc', 'pcMin'] : [kind]),
            ));
            return [badge.info !== null, ...badge.rates.map(rate => rate.kind)];
        };
        const on = { boardPcRateVisible: true, boardCoverRateVisible: true };
        expect(linesOf(on)).toEqual([true, 'pc', 'cover']);
        expect(linesOf({ ...on, boardInfoVisible: false })).toEqual([false, 'pc', 'cover']);
        expect(linesOf({ ...on, boardPcRateVisible: false })).toEqual([true, 'cover']);
        expect(linesOf({ ...on, boardInfoVisible: false, boardCoverRateVisible: false })).toEqual([false, 'pc']);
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
        const state = createState({ mode });
        const keys = resolveBoardInfoBadge(state, false)!.keys;
        const textsOf = (commentPending = false) => (
            resolveBoardInfoBadge(state, commentPending)!.rates.map(
                ({ text, fewest, settings }) => `${text}${fewest !== null ? fewest.text : ''} | ${settings}`,
            )
        );
        const waiting = ['PC 4L … · 2L … | *p7', 'COVER … | *p7'];
        expect(textsOf()).toEqual(waiting);
        const entryOf = (key: any, success: number) => ({ key, result: { ...result, success } });
        state.boardRate = {
            pc: entryOf(keys.pc, 83), pcMin: entryOf(keys.pcMin, 20), cover: entryOf(keys.cover, 66),
        };
        const rated = ['PC 4L 83.00% · 2L 20.00% | *p7', 'COVER 66.00% | *p7'];
        expect(textsOf()).toEqual(rated);
        // A comment being typed is not in the page yet, and may hold another queue; without a change the result
        // comes back
        expect(textsOf(true)).toEqual(['PC 4L … · 2L … | ', 'COVER … | ']);
        expect(textsOf()).toEqual(rated);
        [0, 1, 2, 3].forEach(index => state.fumen.pages[0].field.obj.setToPlayField(index, Piece.Gray));
        expect(textsOf()).toEqual(waiting);
        // Two lines fewer blocks: only an odd number of lines is left, then none
        [4, 5].forEach(index => state.fumen.pages[0].field.obj.setToPlayField(index, Piece.Gray));
        expect(textsOf()[0]).toBe('PC 3L … · 1L … | LINES 4 · *p7');
        state.fumen.pages[0].field.obj.setToPlayField(6, Piece.Gray);
        expect(textsOf()[0]).toBe('PC — | LINES 4 · *p7');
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
        const mode = { boardPcRateVisible: true, boardCoverRateVisible: true };
        const result: BoardRateResult = { status: 'done', success: 1, total: 50000 };
        const textsOf = (condition: string, tspinLines = 0) => {
            const options = { ...initialPcFinderState.options, condition, tspinLines, lines: 2 };
            const state = createState({
                mode,
                pcFinder: { ...initialPcFinderState, options },
                coverFinder: { ...initialCoverFinderState, options },
            });
            const { keys } = resolveBoardInfoBadge(state, false)!;
            state.boardRate = {
                pc: { result, key: keys.pc }, pcMin: null, cover: { result, key: keys.cover },
            };
            return resolveBoardInfoBadge(state, false)!.rates.map(rate => rate.text);
        };
        expect(textsOf('none')).toEqual(['PC 2L <0.01%', 'COVER <0.01%']);
        expect(textsOf('b2b')).toEqual(['PC 2L B2B <0.01%', 'COVER B2B <0.01%']);
        expect(textsOf('quad')).toEqual(['PC 2L QUAD <0.01%', 'COVER QUAD <0.01%']);
        expect([0, 1, 2, 3].map(lines => textsOf('tspin', lines)[0]))
            .toEqual(['T-SPIN', 'TSS', 'TSD', 'TST'].map(name => `PC 2L ${name} <0.01%`));
    });

    test('sits in the gap above the field, never above the canvas, and takes no pointer', () => {
        const actions = { syncBoardRate: jest.fn(), stopBoardRate: jest.fn() };
        const badge = { info, rates: [], keys: {} };
        const styleOf = (fieldTop: number) => (
            (boardInfoBadge(badge, { actions, fieldTop, fieldWidth: 200 }) as any).attributes.style
        );
        expect(styleOf(30)).toMatchObject({ top: '16px', pointerEvents: 'none' });
        expect(styleOf(3)).toMatchObject({ top: '0px' });
    });

    test('stacks the lines and tells the scheduler about every render', () => {
        const actions = { syncBoardRate: jest.fn(), stopBoardRate: jest.fn() };
        const keys = { pc: 'a', pcMin: 'b', cover: null };
        const pcRow = (hasCondition: boolean): BoardRateRow => ({
            hasCondition, kind: 'pc', text: 'PC 4L 0.00%', result: { status: 'done', success: 0, total: 5040 },
            fewest: { text: ' · 2L 28.57%', result: { status: 'done', success: 12, total: 42 } }, settings: '*p7',
        });
        const coverRow: BoardRateRow = {
            kind: 'cover', text: 'COVER …', result: null, fewest: null, hasCondition: false, settings: '',
        };
        const nodeOf = (fieldWidth: number, hasCondition = false) => boardInfoBadge(
            { info, keys, rates: [pcRow(hasCondition), coverRow] }, { actions, fieldWidth, fieldTop: 30 },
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
        expect(textsOf(nodeOf(183, true))[0]).toEqual(['PC 4L 0.00%']);
        expect(textsOf(nodeOf(184, true))[0]).toHaveLength(3);

        node.attributes.oncreate();
        node.attributes.onupdate();
        expect(actions.syncBoardRate.mock.calls).toEqual([[{ keys }], [{ keys }]]);
        node.attributes.ondestroy();
        expect(actions.stopBoardRate).toHaveBeenCalledTimes(1);
    });
});
