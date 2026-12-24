import { i18n } from '../locales/keys';

// 再読み込み後、バンドルを読み終えるまでアプリは何も描画できない。その間は resources/index.html の
// インラインスクリプトが、ここで残した目印を見て読み込み中の画面を出す。
// i18n も読み込み前なので、表示する文言ごと渡す。キー名と形式は index.html と揃えること。
export const UPDATE_SCREEN_KEY = 'app-updating@1';
export const UPDATE_SCREEN_SNAPSHOT_KEY = 'app-updating-snapshot@1';
export const UPDATE_SCREEN_ID = 'app-update-screen';

// 本番と /preview/ は同じオリジンの sessionStorage を共有するため、どちらの更新かをパスで区別する
const leaveMarker = (title: string, detail: string): void => {
    try {
        // 前に残した画像が別の譜面として出ないようにする
        sessionStorage.removeItem(UPDATE_SCREEN_SNAPSHOT_KEY);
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

const drawScreenSnapshot = (): string | undefined => {
    const canvas = document.createElement('canvas');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const context = canvas.getContext('2d');
    if (!context) {
        return undefined;
    }
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Tree のサムネイルは SVG の image。取り込み中の画像など、モーダルの中身は写さない
    const boards = document.querySelectorAll<HTMLCanvasElement | HTMLImageElement | SVGImageElement>(
        'canvas, img, svg image',
    );
    boards.forEach((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const visible = !element.closest('.modal') && 0 < width && 0 < height
            && left < canvas.width && top < canvas.height && 0 < left + width && 0 < top + height;
        if (visible) {
            context.drawImage(element, left, top, width, height);
        }
    });
    return canvas.toDataURL('image/jpeg', 0.6);
};

// 再読み込み後の画面でも譜面が後ろに見えるよう、直前の盤面やサムネイルを1枚の画像で残す。
// 暗くして敷くだけなので、CSSピクセルの解像度で足りる
export const saveScreenSnapshot = (): void => {
    try {
        sessionStorage.removeItem(UPDATE_SCREEN_SNAPSHOT_KEY);
        const snapshot = drawScreenSnapshot();
        if (snapshot !== undefined) {
            sessionStorage.setItem(UPDATE_SCREEN_SNAPSHOT_KEY, snapshot);
        }
    } catch {
        // 描けない・保存できないときは、譜面なしの画面になるだけで再読み込みは続ける
    }
};

export const finishAppUpdating = (): void => {
    try {
        sessionStorage.removeItem(UPDATE_SCREEN_KEY);
        sessionStorage.removeItem(UPDATE_SCREEN_SNAPSHOT_KEY);
    } catch {
        // 目印を残せない環境では消すものもない
    }
    document.getElementById(UPDATE_SCREEN_ID)?.remove();
};
