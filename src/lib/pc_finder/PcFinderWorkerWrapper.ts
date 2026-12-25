import { PcFinderErrorResponse, PcFinderRequest, PcFinderResponse } from './types';

// The request decides what the worker runs: a whole search, or with PcFinderRateRequest the rate alone
export class PcFinderWorkerWrapper<
    TRequest extends { runId: number } = PcFinderRequest, TResponse = PcFinderResponse,
> {
    private worker: Worker | null = null;

    // Starts a fresh worker for one search; any earlier one is stopped first. Returns the error when the
    // worker could not be started: it is not reported through onMessage, whose run does not exist yet.
    start(request: TRequest, onMessage: (response: TResponse | PcFinderErrorResponse) => void): string | null {
        this.terminate();
        const fail = (message: string) => onMessage({ message, runId: request.runId, type: 'error' });
        let worker: Worker;
        try {
            worker = new Worker(
                /* webpackChunkName: "pc-finder-worker" */ new URL('./pc_finder.worker.ts', import.meta.url),
            );
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
        this.worker = worker;
        worker.onmessage = (event: MessageEvent<TResponse>) => {
            if (this.worker === worker) {
                onMessage(event.data);
            }
        };
        worker.onerror = (error) => {
            if (this.worker === worker) {
                fail(String(error.message));
            }
        };
        worker.onmessageerror = () => {
            if (this.worker === worker) {
                fail('message could not be read');
            }
        };
        try {
            worker.postMessage(request);
        } catch (error) {
            this.terminate();
            return error instanceof Error ? error.message : String(error);
        }
        return null;
    }

    get running(): boolean {
        return this.worker !== null;
    }

    terminate(): void {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
    }
}
