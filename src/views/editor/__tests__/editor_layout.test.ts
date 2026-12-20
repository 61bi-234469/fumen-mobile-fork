import { getRailLabelAvailableWidth, shouldUseCompactEditorRail } from '../responsive_layout';
import { getLayout, getSidePanelFieldCenterX } from '../editor';
import { getSidePanelWidth } from '../side_panel_layout';
import { Platforms, Screens } from '../../../lib/enums';

jest.mock('../../../env', () => ({
    PageEnv: {
        Version: 'test',
        Debug: false,
    },
}));

jest.mock('../../../actions', () => ({}));

jest.mock('../../../actions/cold_clear', () => ({
    resolveCurrentColdClearMenuQueueState: () => null,
}));

jest.mock('konva', () => ({}));

jest.mock('../../../states', () => ({
    resources: {
        konva: {
            stage: {},
        },
    },
}));

describe('editor layout', () => {
    test('keeps text labels on a normal-height single-column rail', () => {
        expect(shouldUseCompactEditorRail(725, 1)).toBe(false);
        expect(shouldUseCompactEditorRail(559, 1)).toBe(true);
        expect(shouldUseCompactEditorRail(725, 2)).toBe(true);
    });

    const pieceCommon = (width: number, height: number, topLeftY: number) => ({
        topLeftY,
        width,
        height,
        sidePanelWidth: 0,
        rightInspectorWidth: 0,
        trayInBottom: true,
        commentVisible: false,
        reserveCommentHeight: true,
    });

    test('keeps the select layout field identical to PAINT and reserves hidden comment space', () => {
        const common = {
            topLeftY: 30,
            width: 674,
            height: 802,
            sidePanelWidth: 0,
            rightInspectorWidth: 0,
            trayInBottom: true,
        };
        const paintLayout = getLayout({
            ...common,
            pieceModeVisible: false,
            commentVisible: true,
            reserveCommentHeight: true,
        });
        const selectLayout = getLayout({
            ...common,
            pieceModeVisible: true,
            pieceLayout: 'select',
            commentVisible: false,
            reserveCommentHeight: true,
        });

        expect(selectLayout.field.size).toEqual(paintLayout.field.size);
        expect(selectLayout.field.topLeft).toEqual(paintLayout.field.topLeft);
        expect(selectLayout.buttons.size.width).toBe(paintLayout.buttons.size.width);
        expect(selectLayout.pieceQueue.visible).toBe(false);
        expect(selectLayout.pieceQueue.ceilingOffset).toBe(0);
        expect(selectLayout.comment.size.height).toBe(0);
        expect(selectLayout.comment.reservedHeight).toBe(35);
        // PIECE通常はPAINT/SELECTと同じ10セル配置で、セル高も揃える
        expect(selectLayout.buttons.cellHeight).toBe(31);
        expect(paintLayout.buttons.cellHeight).toBe(31);
    });

    test('widens the play layout queues to the reference proportion without shrinking the board', () => {
        const paintLayout = getLayout({
            ...pieceCommon(674, 802, 30),
            pieceModeVisible: false,
            commentVisible: true,
        });
        const playLayout = getLayout({ ...pieceCommon(674, 802, 30), pieceModeVisible: true, pieceLayout: 'play' });

        // PCは高さ律速のため、キューを広げても盤面は縮まない
        expect(playLayout.field.size.width).toBeCloseTo(paintLayout.field.size.width, 6);
        expect(playLayout.pieceQueue.width).toBe(97);
        expect(playLayout.pieceQueue.width / playLayout.field.size.width).toBeGreaterThan(0.30);
        expect(playLayout.pieceQueue.width / playLayout.field.size.width).toBeLessThan(0.36);
        // 依頼の「キューが狭い」への回帰ガード（従来は26px）
        expect(playLayout.pieceQueue.nextMinoHeight).toBeGreaterThanOrEqual(50);
        // PIECE/[PAINT|SELECT] の2行をEDITへ戻る1行にまとめた分、NEXTへ回る高さが増える。
        // EDITへ戻るをRESETから広く離した6px分だけ、1個あたり1px低くなる
        expect(playLayout.pieceQueue.nextMinoHeight).toBe(84);
        expect(playLayout.pieceQueue.ceilingOffset).toBeGreaterThan(0);
        expect(playLayout.buttons.columns).toBe(1);
    });

    test('keeps a desktop play layout inside the queue width cap', () => {
        const layout = getLayout({ ...pieceCommon(1920, 1080, 30), pieceModeVisible: true, pieceLayout: 'play' });

        expect(layout.pieceQueue.width).toBe(132);
        expect(layout.pieceQueue.nextMinoHeight).toBe(96);
    });

    test.each([
        [320, 568, 0],
        [375, 667, 0],
        [844, 390, 0],
        [674, 802, 30],
    ])('fits the play layout columns into %ix%i', (width, height, topLeftY) => {
        const layout = getLayout({ ...pieceCommon(width, height, topLeftY), pieceModeVisible: true,
            pieceLayout: 'play' });

        expect(layout.field.size.width + layout.pieceQueue.width * 2 + layout.pieceQueue.gap + 10)
            .toBeLessThanOrEqual(width);
        expect(layout.pieceQueue.width).toBeGreaterThanOrEqual(66);
        expect(layout.buttons.cellHeight).toBeGreaterThanOrEqual(22);
        expect(layout.pieceQueue.nextMinoHeight).toBeGreaterThanOrEqual(20);
    });

    test('no longer needs the rail extension on a short landscape display', () => {
        const layout = getLayout({ ...pieceCommon(844, 390, 0), pieceModeVisible: true, pieceLayout: 'play' });

        expect(layout.buttons.columns).toBe(1);
        expect(layout.pieceQueue.railExtensionHeight).toBe(0);
        expect(layout.pieceQueue.nextMinoHeight).toBeGreaterThan(16);
    });

    // 下部トレイとレールのラベル判定に使う幅（設計書 §3-3・§3-6 の前提値）
    test.each([
        [375, 812, 272.4],
        [320, 812, 220],
        [320, 568, 200.4],
    ])('uses the field width as the tray width at %ix%i', (width, height, trayWidth) => {
        const layout = getLayout({
            width, height, topLeftY: 0, sidePanelWidth: 0, rightInspectorWidth: 0, trayInBottom: true,
        });
        expect(layout.field.size.width).toBeCloseTo(trayWidth, 1);
    });

    test('leaves room for an 11px-class rail label budget on a 375px phone', () => {
        const layout = getLayout({
            topLeftY: 0, width: 375, height: 812, sidePanelWidth: 0, rightInspectorWidth: 0, trayInBottom: true,
        });
        expect(layout.buttons.size.width).toBeCloseTo(61.543, 3);
        expect(getRailLabelAvailableWidth(layout.buttons.size.width, 18)).toBeCloseTo(35.543, 3);
    });

    describe('with the side panel at its automatic width', () => {
        const panelWidth = (width: number, height: number, input: boolean) => getSidePanelWidth({
            editorPanel: { enabled: true, tab: 'list', width: null },
            platform: Platforms.PC,
            mode: { screen: Screens.Editor, utilsMenuPinned: false },
            editorUi: { inspector: 'none', primaryTool: input ? 'piece' : 'paint', pieceLayout: 'play' },
            display: { width, height },
        } as any);

        // HOLD/NEXT 列が上限幅で止まる高い画面も含め、INPUT に切り替えても盤面は PAINT と同じ大きさのまま
        test.each([[1280, 800], [1920, 1080], [2560, 1440], [3840, 2160]])(
            'keeps the board size in INPUT at %ix%i', (width, height) => {
                const layoutOf = (input: boolean, gauge: boolean) => getLayout({
                    width, height, topLeftY: 30, rightInspectorWidth: 0, trayInBottom: true,
                    sidePanelWidth: panelWidth(width, height, input),
                    pieceModeVisible: input, pieceLayout: 'play', inputGarbageGaugeVisible: gauge,
                });
                const paint = layoutOf(false, false);
                [false, true].forEach((gauge) => {
                    const input = layoutOf(true, gauge);
                    expect(input.field.size.width).toBeCloseTo(paint.field.size.width, 6);
                    expect(input.pieceQueue.width * 2 + input.pieceQueue.gap + input.field.size.width)
                        .toBeLessThanOrEqual(width - panelWidth(width, height, true));
                });
            });
    });

    describe('getSidePanelFieldCenterX', () => {
        const layoutWith = (pieceModeVisible: boolean) => getLayout({
            pieceModeVisible,
            ...pieceCommon(1440, 900, 30),
            sidePanelWidth: 700,
            pieceLayout: 'play',
        });

        test('is undefined while the side panel is hidden', () => {
            expect(getSidePanelFieldCenterX(0, layoutWith(false))).toBeUndefined();
        });

        test('puts the center after the panel, its gap and half the field', () => {
            const layout = layoutWith(false);
            expect(getSidePanelFieldCenterX(700, layout)).toBeCloseTo(700 + 16 + layout.field.size.width / 2, 6);
        });

        test('adds the HOLD column in the INPUT layout', () => {
            const layout = layoutWith(true);
            expect(getSidePanelFieldCenterX(700, layout)).toBeCloseTo(
                700 + 16 + layout.pieceQueue.width + layout.pieceQueue.gap + layout.field.size.width / 2, 6);
        });
    });
});
