import { default as i18next } from 'i18next';
import { Field } from '../../../lib/fumen/field';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { boardInfoBadge, boardInfoText, resolveBoardInfoBadge } from '../board_info_badge';

const info = { height: 4, blocks: 12, empty: 28, pcLines: 4 };

const createState = (overrides: any = {}): any => ({
    fumen: {
        currentIndex: 0,
        pages: [{
            index: 0, field: { obj: new Field({}) }, comment: { text: '' },
            flags: { lock: true, mirror: false, colorize: true, rise: false, quiz: false },
        }],
    },
    mode: { boardInfoVisible: true },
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
        expect(boardInfoText(info, 264)).toBe('HEIGHT 4 · BLOCKS 12 · EMPTY 28 (4n) · PC 4L');
        expect(boardInfoText(info, 263)).toBe('H 4 · B 12 · E 28 (4n) · PC 4L');
        expect(boardInfoText(info, 175)).toBe('E28(4n) PC4L');
        expect(boardInfoText({ height: 2, blocks: 1, empty: 19, pcLines: null }, 200))
            .toBe('H 2 · B 1 · E 19 (4n+3) · PC —');
    });

    test('is shown only with the setting on', () => {
        expect(resolveBoardInfoBadge(createState())).toEqual({ height: 0, blocks: 0, empty: 0, pcLines: 2 });
        expect(resolveBoardInfoBadge(createState({ mode: { boardInfoVisible: false } }))).toBeUndefined();
    });

    test('is hidden while blocks on screen are not in the page', () => {
        expect(resolveBoardInfoBadge(createState({ events: { inferences: [0] } }))).toBeUndefined();
        expect(resolveBoardInfoBadge(createState({ rectSelect: { status: 'floating' } }))).toBeUndefined();
        expect(resolveBoardInfoBadge(createState({ rectSelect: { status: 'selected' } }))).toBeDefined();
    });

    test('sits in the gap above the field, never above the canvas, and takes no pointer', () => {
        const styleOf = (fieldTop: number) => (
            (boardInfoBadge(info, { fieldTop, fieldWidth: 200 }) as any).attributes.style
        );
        expect(styleOf(30)).toMatchObject({ top: '16px', pointerEvents: 'none' });
        expect(styleOf(3)).toMatchObject({ top: '0px' });
    });
});
