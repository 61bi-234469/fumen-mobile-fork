import { runPcFinderSearch } from './search';
import { PcFinderRequest, PcFinderResponse } from './types';

// One request per worker: the search runs to its end synchronously, and the main thread
// cancels by terminating the worker
(self as any).onmessage = (event: MessageEvent<PcFinderRequest>) => {
    runPcFinderSearch(event.data, {
        now: () => Date.now(),
        post: (response: PcFinderResponse) => {
            (self as any).postMessage(response);
        },
    });
};
