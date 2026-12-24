import { i18n } from '../locales/keys';

// 再読み込み後、バンドルを読み終えるまでアプリは何も描画できない。その間は resources/index.html の
// インラインスクリプトが、ここで残した目印を見てアップデート中の画面を出す。
// i18n も読み込み前なので、表示する文言ごと渡す。キー名と形式は index.html と揃えること。
export const UPDATE_SCREEN_KEY = 'app-updating@1';
export const UPDATE_SCREEN_ID = 'app-update-screen';

// 本番と /preview/ は同じオリジンの sessionStorage を共有するため、どちらの更新かをパスで区別する
export const markAppUpdating = (): void => {
    try {
        sessionStorage.setItem(UPDATE_SCREEN_KEY, JSON.stringify({
            path: window.location.pathname,
            title: i18n.AppUpdate.Title(),
            detail: i18n.AppUpdate.Detail(),
            slow: i18n.AppUpdate.Slow(),
            failed: i18n.AppUpdate.Failed(),
            retry: i18n.AppUpdate.Retry(),
        }));
    } catch {
        // サイトデータをブロックしたブラウザでは、再読み込み後の画面が出ないだけで更新は続ける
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
