// Short enough that the hundredths of the shown elapsed time keep moving
const CLOCK_INTERVAL_MS = 50;

// Writes the elapsed time of a running search straight into the text of its element, so that the time moves
// without drawing the whole app again. Only the text node's value changes: Hyperapp keeps the node and sets it
// again when a render brings another string. While the element is not on screen a tick does nothing.
// Returns the function that stops the clock.
export const startFinderClock = (
    elementId: string, startedAt: number, format: (elapsedMs: number) => string,
): (() => void) => {
    const timer = setInterval(() => {
        const element = document.getElementById(elementId);
        const text = element !== null ? element.firstChild : null;
        if (text !== null) {
            text.nodeValue = format(Date.now() - startedAt);
        }
    }, CLOCK_INTERVAL_MS);
    return () => clearInterval(timer);
};
