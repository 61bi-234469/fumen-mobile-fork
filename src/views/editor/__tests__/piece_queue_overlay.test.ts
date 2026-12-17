import { default as i18next } from 'i18next';
import { resources as resourcesEn } from '../../../locales/en/translation';
import { resources as resourcesJa } from '../../../locales/ja/translation';
import { pieceQueueOverlays } from '../piece_queue_overlay';

const findByKey = (vnode: any, key: string): any => {
    if (!vnode || typeof vnode !== 'object') {
        return undefined;
    }
    if (vnode.attributes && vnode.attributes.key === key) {
        return vnode;
    }
    if (!Array.isArray(vnode.children)) {
        return undefined;
    }
    for (const child of vnode.children) {
        const found = findByKey(child, key);
        if (found !== undefined) {
            return found;
        }
    }
    return undefined;
};

const renderReplaySlot = (overrides: {
    width?: number;
    ceilingOffset?: number;
    replayLoaded?: boolean;
} = {}) => pieceQueueOverlays({
    queueState: null,
    width: overrides.width ?? 88,
    gap: 8,
    fieldHeight: 480,
    ceilingOffset: overrides.ceilingOffset ?? 64,
    nextMinoHeight: 36,
    guideLineColor: true,
    infinitePieceQueue: false,
    sevenBagGrayEnabled: false,
    openSettings: jest.fn(),
    toggleInfinitePieceQueue: jest.fn(),
    toggleSevenBagGray: jest.fn(),
    openReplay: jest.fn(),
    replayLoaded: overrides.replayLoaded,
    inputAiGuide: { enabled: false, status: 'idle' },
    toggleInputAiGuide: jest.fn(),
    inputAiEngine: { engine: 'coldClear', switchable: false, busy: false },
    toggleAiEngine: jest.fn(),
}).replayLaunchSlot;

describe('pieceQueueOverlays replay button', () => {
    beforeAll(async () => {
        await i18next.init({
            lng: 'en',
            resources: { en: { translation: resourcesEn }, ja: { translation: resourcesJa } },
        });
    });

    it('hides the replay button when no replay is loaded while keeping the ceiling slot', async () => {
        await i18next.changeLanguage('en');
        const slot = renderReplaySlot({ width: 88, ceilingOffset: 64, replayLoaded: false });
        expect(slot.attributes?.['aria-hidden']).toBe('true');
        expect(findByKey(slot, 'btn-open-replay-input')).toBeUndefined();
    });

    it('shows the return button with movie icon, Replay / TETR.IO, and tooltip when a replay is loaded', async () => {
        await i18next.changeLanguage('ja');
        const slot = renderReplaySlot({ width: 66, ceilingOffset: 52, replayLoaded: true });
        const btn = findByKey(slot, 'btn-open-replay-input');
        expect(btn.attributes['data-replay-loaded']).toBe('true');
        expect(btn.attributes.title).toBe('TETR.IO Replayに戻る');
        expect(btn.attributes['aria-label']).toBe('TETR.IO Replayに戻る');
        expect(findByKey(btn, 'btn-open-replay-input-icon').children).toEqual(['movie']);
        expect(findByKey(btn, 'btn-open-replay-input-badge').children).toEqual(['open_in_new']);
        expect(findByKey(btn, 'btn-open-replay-input-label').children).toEqual(['Replay']);
        expect(findByKey(btn, 'btn-open-replay-input-sub').children).toEqual(['TETR.IO']);
    });

    it('hides the badge, icon, and sub-row cleanly when ceiling height is very tight', async () => {
        await i18next.changeLanguage('en');
        const slot = renderReplaySlot({ width: 66, ceilingOffset: 28, replayLoaded: true });
        const btn = findByKey(slot, 'btn-open-replay-input');
        expect(findByKey(btn, 'btn-open-replay-input-badge')).toBeUndefined();
        expect(findByKey(btn, 'btn-open-replay-input-sub')).toBeUndefined();
        expect(findByKey(btn, 'btn-open-replay-input-label').children).toEqual(['Replay']);
    });
});
