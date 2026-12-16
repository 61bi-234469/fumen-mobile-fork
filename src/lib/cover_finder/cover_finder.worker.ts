import { runCoverSearch } from './search';
import { CoverRequest, CoverResponse } from './types';

// One request per worker: the search runs to its end synchronously, and the main thread
// cancels by terminating the worker
(self as any).onmessage = (event: MessageEvent<CoverRequest>) => {
    runCoverSearch(event.data, {
        now: () => Date.now(),
        post: (response: CoverResponse) => {
            (self as any).postMessage(response);
        },
    });
};
