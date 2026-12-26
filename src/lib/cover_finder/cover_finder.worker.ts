import { CoverShapeGraphCache, runCoverSearch } from './search';
import { CoverRequest, CoverResponse } from './types';

// The board rates send every condition of a board to one worker, which keeps the graphs for the next one
const cache: CoverShapeGraphCache = {};

// One request at a time: the search runs to its end synchronously, and the main thread
// cancels by terminating the worker
(self as any).onmessage = (event: MessageEvent<CoverRequest>) => {
    runCoverSearch(event.data, {
        now: () => Date.now(),
        post: (response: CoverResponse) => {
            (self as any).postMessage(response);
        },
    }, cache);
};
