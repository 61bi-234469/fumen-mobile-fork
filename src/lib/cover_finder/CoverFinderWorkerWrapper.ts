import { CoverRequest, CoverResponse } from './types';

export class CoverFinderWorkerWrapper {
    private worker: Worker | null = null;

    // Starts a fresh worker for one search; any earlier one is stopped first. With `reuse` the earlier one, whose
    // search must have ended, gets this search too. Returns the error when the worker could not be started: it is
    // not reported through onMessage, whose run does not exist yet.
    start(request: CoverRequest, onMessage: (response: CoverResponse) => void, reuse = false): string | null {
        if (!reuse) {
            this.terminate();
        }
        const fail = (message: string) => onMessage({ message, runId: request.runId, type: 'error' });
        let worker: Worker;
        try {
            worker = this.worker ?? new Worker(
                /* webpackChunkName: "cover-finder-worker" */ new URL('./cover_finder.worker.ts', import.meta.url),
            );
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
        this.worker = worker;
        worker.onmessage = (event: MessageEvent<CoverResponse>) => {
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
