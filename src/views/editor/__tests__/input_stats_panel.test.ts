import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { Piece } from '../../../lib/enums';
import { InputStats } from '../../../lib/input_stats';
import { inputChainPanel, inputStatsPanel, shownB2b, shownCombo } from '../input_stats_panel';

const stats: InputStats = { b2bChain: 0, renChain: 0, pieces: 3, lines: 2, perfectClears: 0 };

const rowByDatatest = (vnode: any, name: string) => vnode.children.find(
    (row: any) => row.attributes && row.attributes.datatest === name,
);

const labelsOf = (vnode: any): { [datatest: string]: string } => {
    const labels: { [datatest: string]: string } = {};
    for (const row of vnode.children) {
        const key = row.attributes && row.attributes.datatest;
        const label = row.children && row.children[0] && row.children[0].children;
        if (typeof key === 'string' && Array.isArray(label) && typeof label[0] === 'string') {
            labels[key] = label[0];
        }
    }
    return labels;
};

describe('inputStatsPanel', () => {
    beforeAll(async () => {
        await i18next.init({
            lng: 'en',
            resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
        });
    });

    it.each(['en', 'ja'])('writes every row label in upper case and omits attack/cancel rows (%s)', async (lng) => {
        await i18next.changeLanguage(lng);
        const panel = inputStatsPanel(stats, 'summary');
        const labels = labelsOf(panel);
        expect(labels).toMatchObject({
            'input-stats-b2b': 'B2B',
            'input-stats-combo': 'COMBO',
        });
        expect(rowByDatatest(panel, 'input-garbage-damage')).toBeUndefined();
        Object.values(labels).forEach(label => expect(label).toBe(label.toUpperCase()));
    });

    it('keeps the action line empty when idle and shows ALL CLEAR only on a perfect clear', () => {
        const idle = inputStatsPanel(stats, 'summary');
        expect(rowByDatatest(idle, 'input-stats-action').children[0]).toBe('');
        expect(rowByDatatest(idle, 'input-stats-all-clear')).toBeUndefined();

        const nonPc = inputStatsPanel({
            ...stats,
            lastAction: { clearedLines: 2, spin: 'full', perfectClear: false, piece: Piece.T },
        }, 'summary');
        expect(rowByDatatest(nonPc, 'input-stats-action').children[0]).toBe('TSD');
        expect(rowByDatatest(nonPc, 'input-stats-all-clear')).toBeUndefined();

        const pc = inputStatsPanel({
            ...stats,
            lastAction: { clearedLines: 4, spin: 'none', perfectClear: true, piece: Piece.I },
        }, 'summary');
        expect(rowByDatatest(pc, 'input-stats-action').children[0]).toBe('QUAD');
        expect(rowByDatatest(pc, 'input-stats-all-clear').children[0]).toBe('ALL CLEAR');
    });

    it('names the kick table only in the summary tier', () => {
        const rulesRowOf = (vnode: any) => rowByDatatest(vnode, 'input-stats-rules');
        const summary = inputStatsPanel(
            stats, 'summary', { preset: 'none', rotationSystem: 'classic' },
        );
        expect(rulesRowOf(summary).attributes['data-preset']).toBe('none');
        expect(rulesRowOf(summary).children[0]).toBe('CLASSIC');
        const srsPlus = inputStatsPanel(
            stats, 'summary', { preset: 'tetrioS2', rotationSystem: 'srsPlus' },
        );
        expect(rulesRowOf(srsPlus).children[0]).toBe('SRS+');
        expect(rulesRowOf(inputStatsPanel(stats, 'summary', { preset: 'none' }))).toBeUndefined();
        expect(rulesRowOf(inputChainPanel(stats, { preset: 'none', rotationSystem: 'classic' }))).toBeUndefined();
        expect(rulesRowOf(inputStatsPanel(
            stats, 'compact', { preset: 'none', rotationSystem: 'classic' },
        ))).toBeUndefined();
    });

    it('counts B2B and COMBO like s2-bot-lab', () => {
        expect([0, 1, 5].map(chain => shownB2b(chain))).toEqual(['—', '0', '4']);
    });

    it('caps B2B at 1 for SRS and shows none for classic', () => {
        expect([0, 1, 5].map(chain => shownB2b(chain, 'ppt'))).toEqual(['—', '1', '1']);
        expect([0, 1, 5].map(chain => shownB2b(chain, 'none'))).toEqual(['—', '—', '—']);
        const [srsB2b] = inputChainPanel({ ...stats, b2bChain: 6 }, { preset: 'ppt', surgeChargeAt: 4 }).children
            .map((row: any) => row.attributes);
        expect(srsB2b).toMatchObject({ 'data-active': 'true' });
        expect(srsB2b['data-surge']).toBeUndefined();
        const [classicB2b] = inputChainPanel({ ...stats, b2bChain: 6 }, { preset: 'none' }).children
            .map((row: any) => row.attributes);
        expect(classicB2b).toMatchObject({ 'data-active': 'false', 'data-value': '' });
        expect([0, 1, 2, 4].map(shownCombo)).toEqual(['—', '—', '1', '3']);
    });

    it('marks active chains and a charged Surge', () => {
        const rows = (vnode: any) => vnode.children.map((row: any) => row.attributes);
        const [b2b, combo] = rows(inputChainPanel({ ...stats, b2bChain: 5, renChain: 1 }, { surgeChargeAt: 4 }));
        expect(b2b).toMatchObject({ 'data-active': 'true', 'data-surge': 'true' });
        expect(combo).toMatchObject({ 'data-active': 'false' });
        const [quiet] = rows(inputChainPanel({ ...stats, b2bChain: 4 }, { surgeChargeAt: 4 }));
        expect(quiet['data-surge']).toBeUndefined();
    });
});
