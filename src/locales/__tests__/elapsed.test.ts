import { default as i18next } from 'i18next';
import { i18n } from '../keys';
import { resources as en } from '../en/translation';
import { resources as ja } from '../ja/translation';

describe('finder elapsed time', () => {
    beforeAll(async () => {
        await i18next.init({ lng: 'en', resources: { en: { translation: en }, ja: { translation: ja } } });
    });

    test('shows seconds with two decimals, truncated rather than rounded', () => {
        expect(i18n.PcFinder.Progress.Elapsed(0)).toBe('0.00 s');
        expect(i18n.PcFinder.Progress.Elapsed(1239)).toBe('1.23 s');
        expect(i18n.PcFinder.Progress.Elapsed(59999)).toBe('59.99 s');
    });

    test('uses the Japanese unit', async () => {
        await i18next.changeLanguage('ja');
        expect(i18n.PcFinder.Progress.Elapsed(1500)).toBe('1.50 秒');
    });
});
