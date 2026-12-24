import { i18n } from '../locales/keys';

// 再読み込み後、バンドルを読み終えるまでアプリは何も描画できない。その間は resources/index.html の
// インラインスクリプトが、ここで残した目印を見て読み込み中の画面を出す。
// i18n も読み込み前なので、表示する文言ごと渡す。キー名と形式は index.html と揃えること。
export const UPDATE_SCREEN_KEY = 'app-updating@1';
export const UPDATE_SCREEN_ID = 'app-update-screen';

// 本番と /preview/ は同じオリジンの sessionStorage を共有するため、どちらの更新かをパスで区別する
const leaveMarker = (title: string, detail: string): void => {
    try {
        sessionStorage.setItem(UPDATE_SCREEN_KEY, JSON.stringify({
            title,
            detail,
            path: window.location.pathname,
            slow: i18n.AppUpdate.Slow(),
            failed: i18n.AppUpdate.Failed(),
            retry: i18n.AppUpdate.Retry(),
        }));
    } catch {
        // サイトデータをブロックしたブラウザでは、再読み込み後の画面が出ないだけで更新は続ける
    }
};

const hasMarker = (): boolean => {
    try {
        return JSON.parse(sessionStorage.getItem(UPDATE_SCREEN_KEY) ?? 'null')?.path === window.location.pathname;
    } catch {
        return false;
    }
};

export const markAppUpdating = (): void => leaveMarker(i18n.AppUpdate.Title(), i18n.AppUpdate.Detail());

// 内容の更新が確認できていない再読み込みでは、アップデートとは表示しない
// 裏で切り替わった更新の目印が既にあれば、次に開くのは新しい版なのでそのまま残す
export const markAppReloading = (): void => {
    if (!hasMarker()) {
        leaveMarker(i18n.AppUpdate.Reloading(), '');
    }
};

export const finishAppUpdating = (): void => {
    try {
        sessionStorage.removeItem(UPDATE_SCREEN_KEY);
    } catch {
        // 目印を残せない環境では消すものもない
    }
    document.getElementById(UPDATE_SCREEN_ID)?.remove();
};
