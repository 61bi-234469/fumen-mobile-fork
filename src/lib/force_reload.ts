import { updateServiceWorker } from './service_worker';
import { markAppReloading, markAppUpdating, saveScreenSnapshot } from './update_screen';

// このアプリはService Workerのプリキャッシュ(sw.js)から配信されるため、通常のリロードでは
// 古いビルドがそのまま再生成される。そこで先にService Workerを更新し、変わったファイルだけを取得する。
// 更新処理自体が壊れているときに限り、このアプリの登録とプリキャッシュを消して読み込み直す。

const DOCUMENT_REVALIDATE_TIMEOUT_MS = 3000;
const SERVER_CHECK_TIMEOUT_MS = 3000;

// 本番と /preview/ は同じオリジンにあるため、消すのはこのスコープのものだけにする。
// Workbox のプリキャッシュ名はスコープで終わる。スコープを含まない実行時キャッシュは両者の共有なので残す。
const getAppScope = (): string => new URL('./', window.location.href).href;

const unregisterServiceWorkers = async (): Promise<void> => {
    if (typeof navigator === 'undefined' || navigator.serviceWorker === undefined) {
        return;
    }
    const registrations = await navigator.serviceWorker.getRegistrations();
    const scope = getAppScope();
    await Promise.all(
        registrations.filter(registration => registration.scope === scope)
            .map(registration => registration.unregister()),
    );
};

const deleteCacheStorage = async (): Promise<void> => {
    if (typeof caches === 'undefined') {
        return;
    }
    const keys = await caches.keys();
    const scope = getAppScope();
    await Promise.all(keys.filter(key => key.endsWith(scope)).map(key => caches.delete(key)));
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

// sw.js はプリキャッシュに含まれないので、Service Worker の制御下でも必ずサーバーへ届く。
// サーバー障害や Wi-Fi のログイン画面の応答を、取り直せる状態と取り違えないよう中身の種類まで見る。
const canFetchServiceWorker = async (): Promise<boolean> => {
    try {
        const response = await fetchWithTimeout('./sw.js', SERVER_CHECK_TIMEOUT_MS, { cache: 'no-store' });
        return response.ok && !response.redirected
            && /javascript/.test(response.headers.get('content-type') ?? '');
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

let reloading = false;

// 描画を待たずに分かるよう、state ではなくここで持つ。必ず再読み込みで終わるので戻さない
export const isForceReloading = (): boolean => reloading;

export const forceReload = async (onUpdateFound?: () => void): Promise<void> => {
    reloading = true;
    const update = await updateServiceWorker({ onUpdateFound });
    if (update === 'updated') {
        markAppUpdating();
    } else {
        // 新しい版とは限らないが、起動までの空白と読み込みの失敗に備えて画面は出す
        markAppReloading();
    }
    if (update === 'unregistered') {
        await refreshDocumentHttpCache();
    } else if (update === 'broken' && (await canFetchServiceWorker())) {
        await clearAppCaches();
        await refreshDocumentHttpCache();
    }
    saveScreenSnapshot();
    window.location.reload();
};
