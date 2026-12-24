import { updateServiceWorker } from './service_worker';

// このアプリはService Workerのプリキャッシュ(sw.js)から配信されるため、通常のリロードでは
// 古いビルドがそのまま再生成される。まずService Workerを更新し、変わったファイルだけを取得する。
// それができないときは、登録解除とCache Storageの削除に加え、HTMLのHTTPキャッシュも
// 再検証してから読み込み直す。

const DOCUMENT_REVALIDATE_TIMEOUT_MS = 3000;
const SERVER_CHECK_TIMEOUT_MS = 3000;

const unregisterServiceWorkers = async (): Promise<void> => {
    if (typeof navigator === 'undefined' || navigator.serviceWorker === undefined) {
        return;
    }
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map(registration => registration.unregister()));
};

const deleteCacheStorage = async (): Promise<void> => {
    if (typeof caches === 'undefined') {
        return;
    }
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
};

const fetchWithTimeout = async (url: string, timeoutMs: number, init: RequestInit): Promise<Response> => {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timer = controller !== undefined
        ? setTimeout(() => controller.abort(), timeoutMs)
        : undefined;
    try {
        return await fetch(url, { ...init, credentials: 'same-origin', signal: controller?.signal });
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
};

// sw.js はプリキャッシュに含まれないので、Service Worker の制御下でも必ずサーバーへ届く
const isServerReachable = async (): Promise<boolean> => {
    try {
        await fetchWithTimeout('./sw.js', SERVER_CHECK_TIMEOUT_MS, { cache: 'no-store' });
        return true;
    } catch {
        return false;
    }
};

// GitHub PagesはCache-Control: max-age=600を返すため、SW削除直後のリロードでも
// index.htmlのHTTPキャッシュが再利用されないよう事前に再検証する。
// オフライン等で失敗・タイムアウトしても通常リロード自体は続行する。
export const refreshDocumentHttpCache = async (
    timeoutMs: number = DOCUMENT_REVALIDATE_TIMEOUT_MS,
): Promise<void> => {
    if (typeof fetch !== 'function' || typeof window === 'undefined' || !window.location?.href) {
        return;
    }
    try {
        await fetchWithTimeout(window.location.href, timeoutMs, { cache: 'reload' });
    } catch {
        // Ignore network/timeout errors so reload still runs.
    }
};

// 片方が失敗しても、もう片方の掃除とリロードは続ける
export const clearAppCaches = async (): Promise<void> => {
    const results = await Promise.all([
        unregisterServiceWorkers().catch(error => error as Error),
        deleteCacheStorage().catch(error => error as Error),
    ]);
    for (const result of results) {
        if (result !== undefined) {
            console.error(result);
        }
    }
};

export const forceReload = async (): Promise<void> => {
    // 圏外でキャッシュを消すとアプリ自体が開けなくなるため、取り直せるときだけ消す
    if (!(await updateServiceWorker()) && (await isServerReachable())) {
        await clearAppCaches();
        await refreshDocumentHttpCache();
    }
    window.location.reload();
};
