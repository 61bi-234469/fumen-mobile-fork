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
