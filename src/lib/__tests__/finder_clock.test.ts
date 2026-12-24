/** @jest-environment jsdom */
import { div, span } from '@hyperapp/html';
import { app } from 'hyperapp';
import { startFinderClock } from '../finder_clock';

const format = (ms: number): string => `${ms} ms`;

describe('startFinderClock', () => {
    let stop: () => void = () => undefined;

    beforeEach(() => {
        jest.useFakeTimers();
        document.body.innerHTML = '';
    });

    afterEach(() => {
        stop();
        jest.useRealTimers();
    });

    test('changes the value of the text node it finds, and nothing after it is stopped', () => {
        document.body.innerHTML = '<span id="clock">0 ms</span>';
        const element = document.getElementById('clock')!;
        const text = element.firstChild;

        stop = startFinderClock('clock', Date.now(), format);
        jest.advanceTimersByTime(100);
        expect(element.textContent).toBe('100 ms');
        expect(element.firstChild).toBe(text);

        stop();
        jest.advanceTimersByTime(500);
        expect(element.textContent).toBe('100 ms');
    });

    test('waits while the element is not on screen and picks it up when it is back', () => {
        stop = startFinderClock('clock', Date.now(), format);
        jest.advanceTimersByTime(200);

        document.body.innerHTML = '<span id="clock">0 ms</span>';
        jest.advanceTimersByTime(50);
        expect(document.getElementById('clock')!.textContent).toBe('250 ms');
    });

    describe('with Hyperapp owning the element', () => {
        interface TestState { run: string; elapsed: string; other: number; }
        interface TestActions { set: (changes: Partial<TestState>) => Partial<TestState>; }

        const mount = (): TestActions => app<TestState, TestActions>(
            { run: 'cover-1-failed', elapsed: '0 ms', other: 0 },
            { set: changes => changes },
            state => div({ 'data-other': `${state.other}` }, [
                span({ key: `elapsed-${state.run}`, id: 'clock' }, state.elapsed),
            ]),
            document.body,
        );
        const shown = () => document.getElementById('clock')!.textContent;
        const render = (actions: TestActions, changes: Partial<TestState>) => {
            actions.set(changes);
            // Hyperapp renders on a timer; shorter than one tick of the clock
            jest.advanceTimersByTime(1);
        };

        test('a render with the same text keeps the time, one with another text sets it', () => {
            const actions = mount();
            jest.advanceTimersByTime(1);
            render(actions, { run: 'pc-1-running' });
            stop = startFinderClock('clock', Date.now(), format);
            jest.advanceTimersByTime(100);
            expect(shown()).toBe('100 ms');

            render(actions, { other: 1 });
            expect(shown()).toBe('100 ms');

            render(actions, { elapsed: '7 ms' });
            expect(shown()).toBe('7 ms');
        });

        test('the text of a running search never stays on another run that shows the same string', () => {
            const actions = mount();
            jest.advanceTimersByTime(1);
            render(actions, { run: 'pc-1-running' });
            stop = startFinderClock('clock', Date.now(), format);
            jest.advanceTimersByTime(150);
            expect(shown()).toBe('150 ms');
            stop();

            // The Cover tab, whose run failed to start, was last drawn with the same "0 ms"
            render(actions, { run: 'cover-1-failed' });
            expect(shown()).toBe('0 ms');

            // Back to a second PC run, which also starts at "0 ms"
            render(actions, { run: 'pc-1-running' });
            stop = startFinderClock('clock', Date.now(), format);
            jest.advanceTimersByTime(150);
            render(actions, { run: 'pc-2-running' });
            expect(shown()).toBe('0 ms');
        });
    });
});
