export type InitialScreenSetting = 'reader' | 'editor' | 'list' | 'tree';

// 空のテト譜の自動保存。未編集でも保存されるため、2回目以降の訪問も「保存データなし」と同じに扱う。
// 末尾は先頭ページの colorize フラグの有無（Classic では付かない）
const BLANK_FUMENS = ['v115@vhAAgH', 'v115@vhAAAA'];

// 起動時に開く画面。Reader は読むものがないと空の盤面になるため、URLにも保存データにも譜面がなければ Edit で開く
export const startupScreenSettingFrom = ({ settings, urlFumen, storedFumen }: {
    settings: any,
    urlFumen: string | undefined,
    storedFumen: string | null | undefined,
}): InitialScreenSetting => {
    const setting = initialScreenSettingFrom(settings);
    const nothingToRead = urlFumen === undefined && (!storedFumen || BLANK_FUMENS.includes(storedFumen));
    return setting === 'reader' && nothingToRead ? 'editor' : setting;
};

// 旧設定 skipReaderMode(boolean) からの移行読み取り。保存し直すと新キーのみになる。
export const initialScreenSettingFrom = (settings: any): InitialScreenSetting => {
    const value = settings?.initialScreen;
    if (value === 'reader' || value === 'editor' || value === 'list' || value === 'tree') {
        return value;
    }
    return settings?.skipReaderMode === true ? 'editor' : 'reader';
};
