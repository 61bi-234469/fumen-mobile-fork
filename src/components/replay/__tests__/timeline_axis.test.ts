import {
    TIMELINE_AXIS_INSET, timelineAxisFrame, timelineAxisLeft, timelineAxisX,
} from '../timeline_axis';

describe('timeline_axis', () => {
    test('maps frames onto the range thumb travel, half a thumb in from each end', () => {
        expect(TIMELINE_AXIS_INSET).toEqual(7);
        expect(timelineAxisX(0, 1200, 300)).toEqual(7);
        expect(timelineAxisX(600, 1200, 300)).toEqual(150);
        expect(timelineAxisX(1200, 1200, 300)).toEqual(293);
        // 範囲外は両端へ丸める
        expect(timelineAxisX(-10, 1200, 300)).toEqual(7);
        expect(timelineAxisX(9999, 1200, 300)).toEqual(293);
        // endFrame 0 は range の max と同じく 1 として扱う
        expect(timelineAxisX(5, 0, 300)).toEqual(293);
    });

    test('inverts timelineAxisX and clamps the margins to the ends', () => {
        expect(timelineAxisFrame(7, 1200, 300)).toEqual(0);
        expect(timelineAxisFrame(150, 1200, 300)).toEqual(600);
        expect(timelineAxisFrame(293, 1200, 300)).toEqual(1200);
        expect(timelineAxisFrame(0, 1200, 300)).toEqual(0);
        expect(timelineAxisFrame(300, 1200, 300)).toEqual(1200);
        for (const frame of [0, 1, 333, 1199, 1200]) {
            expect(timelineAxisFrame(timelineAxisX(frame, 1200, 300), 1200, 300)).toBeCloseTo(frame, 6);
        }
    });

    test('builds a CSS left for elements whose width is unknown while rendering', () => {
        expect(timelineAxisLeft(600, 1200, -1)).toEqual('calc(7px + (100% - 14px) * 0.5 + -1px)');
        expect(timelineAxisLeft(0, 1200)).toEqual('calc(7px + (100% - 14px) * 0 + 0px)');
    });
});
