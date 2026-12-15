import { PcFinderRequest, PcFinderResponse } from './types';

export class PcFinderWorkerWrapper {
    private worker: Worker | null = null;

    // Starts a fresh worker for one search; any earlier one is stopped first
    start(request: PcFinderRequest, onMessage: (response: PcFinderResponse) => void): void {
        this.terminate();
        const fail = (message: string) => onMessage({ message, runId: request.runId, type: 'error' });
        let worker: Worker;
        try {
            worker = new Worker(
                /* webpackChunkName: "pc-finder-worker" */ new URL('./pc_finder.worker.ts', import.meta.url),
            );
        } catch (error) {
            fail(error instanceof Error ? error.message : String(error));
            return;
        }
        this.worker = worker;
        worker.onmessage = (event: MessageEvent<PcFinderResponse>) => {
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
        worker.postMessage(request);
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
