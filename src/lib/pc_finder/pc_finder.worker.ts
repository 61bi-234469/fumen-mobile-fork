import { runPcFinderRate } from './rate';
import { runPcFinderSearch } from './search';
import { PcFinderRateRequest, PcFinderRateResponse, PcFinderRequest, PcFinderResponse } from './types';

const now = () => Date.now();
const post = (response: PcFinderResponse | PcFinderRateResponse) => {
    (self as any).postMessage(response);
};

// One request per worker: the search runs to its end synchronously, and the main thread
// cancels by terminating the worker
(self as any).onmessage = ({ data }: MessageEvent<PcFinderRequest | PcFinderRateRequest>) => {
    if ('rateOnly' in data) {
        runPcFinderRate(data, { now, post });
    } else {
        runPcFinderSearch(data, { now, post });
    }
};
