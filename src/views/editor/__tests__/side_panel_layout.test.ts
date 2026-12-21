import { Platforms, Screens } from '../../../lib/enums';
import { canShowSidePanel, getSidePanelWidth } from '../side_panel_layout';

const createState = (override: {
    enabled?: boolean;
    platform?: Platforms;
    screen?: Screens;
    width?: number;
    panelWidth?: number | null;
    inspector?: 'none' | 'utils' | 'flags';
    utilsMenuPinned?: boolean;
    primaryTool?: 'paint' | 'select' | 'piece';
    pieceLayout?: 'select' | 'play';
} = {}) => ({
    editorPanel: {
        enabled: override.enabled ?? true,
        tab: 'list',
        width: override.panelWidth ?? null,
    },
    platform: override.platform ?? Platforms.PC,
    mode: {
        screen: override.screen ?? Screens.Editor,
        utilsMenuPinned: override.utilsMenuPinned ?? false,
    },
    editorUi: {
        inspector: override.inspector ?? 'none',
        primaryTool: override.primaryTool ?? 'paint',
        pieceLayout: override.pieceLayout ?? 'select',
    },
    display: {
        width: override.width ?? 1280,
        height: 800,
    },
}) as any;

describe('canShowSidePanel', () => {
    test('requires a PC platform at or above the display width threshold', () => {
        expect(canShowSidePanel(createState({ width: 1024 }))).toBe(true);
        expect(canShowSidePanel(createState({ width: 1023 }))).toBe(false);
        expect(canShowSidePanel(createState({ platform: Platforms.Mobile }))).toBe(false);
    });

    test('does not depend on the current screen or the setting', () => {
        expect(canShowSidePanel(createState({ screen: Screens.Reader, enabled: false }))).toBe(true);
    });
});

describe('getSidePanelWidth', () => {
    test('returns 0 when the setting is off', () => {
        expect(getSidePanelWidth(createState({ enabled: false }))).toBe(0);
    });

    test('returns 0 on mobile', () => {
        expect(getSidePanelWidth(createState({ platform: Platforms.Mobile }))).toBe(0);
    });

    test('returns 0 outside the editor screen', () => {
        expect(getSidePanelWidth(createState({ screen: Screens.ListView }))).toBe(0);
        expect(getSidePanelWidth(createState({ screen: Screens.Reader }))).toBe(0);
    });

    test('returns 0 below the display width threshold', () => {
        expect(getSidePanelWidth(createState({ width: 1023 }))).toBe(0);
    });

    test('uses otherwise-unused editor width at the display threshold', () => {
        expect(getSidePanelWidth(createState({ width: 1024 }))).toBe(606);
    });

    test('grows by the available editor width', () => {
        expect(getSidePanelWidth(createState({ width: 1300 }))).toBe(882);
    });

    test('keeps all surplus width in the side panel on wide displays', () => {
        expect(getSidePanelWidth(createState({ width: 2000 }))).toBe(1582);
    });

    test('uses a manually selected width within the available bounds', () => {
        expect(getSidePanelWidth(createState({ width: 1300, panelWidth: 500 }))).toBe(500);
    });

    test('clamps a manually selected width to the available editor space', () => {
        expect(getSidePanelWidth(createState({ width: 1300, panelWidth: 1200 }))).toBe(882);
        expect(getSidePanelWidth(createState({ width: 1300, panelWidth: 100 }))).toBe(280);
    });

    describe('with the UTILS window pinned open', () => {
        const pinnedOpen = { utilsMenuPinned: true, inspector: 'utils' as const };

        test('leaves room for the UTILS column next to the rail', () => {
            const reserved = 882 - getSidePanelWidth(createState({ width: 1300, ...pinnedOpen }));
            // 窓の幅 (150〜220) + レールとの間隔 16 + 外側の余白 8
            expect(reserved).toBeGreaterThanOrEqual(150 + 16 + 8);
            expect(reserved).toBeLessThanOrEqual(220 + 16 + 8);
        });

        test('shrinks a manually selected width that would cover the column', () => {
            const max = getSidePanelWidth(createState({ width: 1300, ...pinnedOpen }));
            expect(getSidePanelWidth(createState({ width: 1300, panelWidth: 1200, ...pinnedOpen }))).toBe(max);
        });

        test('reserves nothing while the window is closed or not pinned', () => {
            expect(getSidePanelWidth(createState({ width: 1300, utilsMenuPinned: true }))).toBe(882);
            expect(getSidePanelWidth(createState({ width: 1300, inspector: 'utils' }))).toBe(882);
            expect(getSidePanelWidth(createState({ width: 1300, utilsMenuPinned: true, inspector: 'flags' })))
                .toBe(882);
        });
    });

    describe('with the PIECE INPUT layout', () => {
        const input = { primaryTool: 'piece' as const, pieceLayout: 'play' as const };

        test('leaves room for the HOLD and NEXT columns beside the board', () => {
            // レール 90 の代わりに HOLD/NEXT 列 2 本 + 列間の gap を取る。盤面は INPUT の幅計算と同じ 10.5 マス
            expect(getSidePanelWidth(createState({ width: 1300, ...input }))).toBe(748);
            expect(getSidePanelWidth(createState({ width: 1300, panelWidth: 1200, ...input }))).toBe(748);
        });

        test('keeps the PAINT bound in the PIECE select layout', () => {
            expect(getSidePanelWidth(createState({ width: 1300, primaryTool: 'piece' }))).toBe(882);
        });
    });
});
