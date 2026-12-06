// このアプリはService Workerのプリキャッシュ(sw.js)から配信されるため、通常のリロードでは
// 古いビルドがそのまま再生成される。登録解除とCache Storageの削除に加え、HTMLのHTTPキャッシュも
// 再検証してから読み込み直す。

const DOCUMENT_REVALIDATE_TIMEOUT_MS = 3000;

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

// GitHub PagesはCache-Control: max-age=600を返すため、SW削除直後のリロードでも
// index.htmlのHTTPキャッシュが再利用されないよう事前に再検証する。
// オフライン等で失敗・タイムアウトしても通常リロード自体は続行する。
export const refreshDocumentHttpCache = async (
    timeoutMs: number = DOCUMENT_REVALIDATE_TIMEOUT_MS,
): Promise<void> => {
    if (typeof fetch !== 'function' || typeof window === 'undefined' || !window.location?.href) {
        return;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timer = controller !== undefined
        ? setTimeout(() => controller.abort(), timeoutMs)
        : undefined;
    try {
        await fetch(window.location.href, {
            cache: 'reload',
            credentials: 'same-origin',
            signal: controller?.signal,
        });
    } catch {
        // Ignore network/timeout errors so reload still runs.
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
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
    await clearAppCaches();
    await refreshDocumentHttpCache();
    window.location.reload();
};
