import { i18n } from '../locales/keys';

declare const M: any;

const UPDATE_TOAST_DISPLAY_LENGTH = 8000;

export const showAppUpdateAvailableToast = (onReload: () => void): void => {
    if (typeof M === 'undefined' || typeof M.toast !== 'function') {
        return;
    }
    const toast = M.toast({
        html: '<span class="app-update-toast-message"></span>'
            + '<button class="btn-flat toast-action" datatest="btn-app-update-reload"></button>',
        classes: 'top-toast',
        displayLength: UPDATE_TOAST_DISPLAY_LENGTH,
    });
    if (!toast || !toast.el) {
        return;
    }

    const messageElement = toast.el.querySelector('.app-update-toast-message');
    if (messageElement) {
        messageElement.textContent = i18n.Toast.UpdateAvailable();
    }

    const reloadButton = toast.el.querySelector('[datatest="btn-app-update-reload"]');
    if (reloadButton) {
        reloadButton.textContent = i18n.Toast.UpdateAction();
        const onClick = () => {
            reloadButton.removeEventListener('click', onClick);
            if (typeof toast.dismiss === 'function') {
                toast.dismiss();
            }
            onReload();
        };
        reloadButton.addEventListener('click', onClick);
        if (toast.options) {
            toast.options.completeCallback = () => {
                reloadButton.removeEventListener('click', onClick);
            };
        }
    }
};

const resolveScriptUrl = (scriptUrl: string): string | undefined => {
    if (typeof window === 'undefined' || !window.location?.href) {
        return undefined;
    }
    try {
        return new URL(scriptUrl, window.location.href).href;
    } catch {
        return undefined;
    }
};

// 初回インストール時（controller が null だったページ）の controllerchange では通知せず、
// このアプリ自身の Service Worker からの更新で controller が切り替わったときだけ 1 回通知する。
// /preview/ は自分の Service Worker が入るまで本番側（スコープが親ディレクトリ）の制御下で開くため、
// controller の有無だけでは初回インストールを更新と取り違える。
export const registerServiceWorker = (options: {
    scriptUrl?: string;
    onUpdateReady?: () => void;
} = {}): Promise<ServiceWorkerRegistration | undefined> => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !navigator.serviceWorker) {
        return Promise.resolve(undefined);
    }

    const sw = navigator.serviceWorker;
    const scriptUrl = options.scriptUrl ?? './sw.js';
    const resolvedScriptUrl = resolveScriptUrl(scriptUrl);
    const hadOwnController = Boolean(sw.controller)
        && resolvedScriptUrl !== undefined
        && sw.controller?.scriptURL === resolvedScriptUrl;
    let updateNotified = false;

    const notifyUpdate = () => {
        if (!hadOwnController || updateNotified) {
            return;
        }
        updateNotified = true;
        if (options.onUpdateReady) {
            options.onUpdateReady();
        }
    };

    if (typeof sw.addEventListener === 'function') {
        sw.addEventListener('controllerchange', notifyUpdate);
    }

    return sw.register(scriptUrl).then((registration) => {
        console.log('SW registered: ', registration);
        return registration;
    }).catch((registrationError) => {
        console.error('SW registration failed: ', registrationError);
        return undefined;
    });
};

const UPDATE_TIMEOUT_MS = 30000;

// reload: 通常の再読み込みでよい / unregistered: このアプリの登録がない / broken: 更新処理自体が失敗した
export type ServiceWorkerUpdate = 'reload' | 'unregistered' | 'broken';

const waitForActivation = (worker: ServiceWorker): Promise<void> => new Promise((resolve) => {
    const check = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
            worker.removeEventListener('statechange', check);
            resolve();
        }
    };
    worker.addEventListener('statechange', check);
    check();
});

const updateOwnServiceWorker = async (scriptUrl: string): Promise<ServiceWorkerUpdate> => {
    const registration = await navigator.serviceWorker.getRegistration();
    const resolvedScriptUrl = resolveScriptUrl(scriptUrl);
    // /preview/ は自分の Service Worker が入るまで本番側の登録が返るので、更新対象にしない
    const isOwn = registration !== undefined && resolvedScriptUrl !== undefined
        && [registration.active, registration.waiting, registration.installing]
            .some(worker => worker?.scriptURL === resolvedScriptUrl);
    if (registration === undefined || !isOwn) {
        return 'unregistered';
    }
    await registration.update();
    const newestWorker = registration.installing ?? registration.waiting ?? registration.active;
    if (newestWorker) {
        await waitForActivation(newestWorker);
    }
    return 'reload';
};

// 変わったファイルだけを取得して新しい Service Worker に切り替える。
// 取得に失敗したとき（redundant）と、取得しきれないほど遅いときも reload を返す。どちらも稼働中の
// Service Worker は残っているので、手元の版でそのまま開ける。遅いだけならインストールは裏で続く。
export const updateServiceWorker = async (options: {
    scriptUrl?: string;
    timeoutMs?: number;
} = {}): Promise<ServiceWorkerUpdate> => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) {
        return 'unregistered';
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<ServiceWorkerUpdate>((resolve) => {
        timer = setTimeout(() => resolve('reload'), options.timeoutMs ?? UPDATE_TIMEOUT_MS);
    });
    try {
        return await Promise.race([updateOwnServiceWorker(options.scriptUrl ?? './sw.js'), timeout]);
    } catch (error) {
        console.error('SW update failed: ', error);
        return 'broken';
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
};
