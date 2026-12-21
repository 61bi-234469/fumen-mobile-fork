/**
 * @jest-environment jsdom
 */

import { scrollIntoViewMinimal } from '../reader_browse';

const container = { scrollLeft: 0, scrollTop: 100, clientWidth: 300, clientHeight: 400 };

describe('scrollIntoViewMinimal', () => {
    test('stays put when the target is already visible', () => {
        expect(scrollIntoViewMinimal(container, { left: 20, top: 150, width: 100, height: 100 }))
            .toEqual({ left: 0, top: 100 });
    });

    test('moves only as far as needed below and to the right', () => {
        expect(scrollIntoViewMinimal(container, { left: 250, top: 520, width: 100, height: 100 }, 8))
            .toEqual({ left: 250 + 100 - 300 + 8, top: 520 + 100 - 400 + 8 });
    });

    test('aligns the start edge when the target is above or left of the view', () => {
        const scrolled = { ...container, scrollLeft: 200 };
        expect(scrollIntoViewMinimal(scrolled, { left: 50, top: 40, width: 80, height: 80 }, 8))
            .toEqual({ left: 42, top: 32 });
    });

    test('shows the start of a target larger than the view', () => {
        expect(scrollIntoViewMinimal(container, { left: 10, top: 300, width: 500, height: 900 }, 8))
            .toEqual({ left: 2, top: 292 });
    });
});
