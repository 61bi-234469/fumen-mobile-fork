export type ReleaseNoteKind = 'added' | 'improved' | 'fixed';

export interface ReleaseNote {
    // 本番へ出した日（日本時間）。YYYY-MM-DD
    date: string;
    // 1 から始める。同じ日に追記して、もう一度未読の印を付けるときに 1 増やす。誤字の修正では変えない
    revision: number;
    items: ReadonlyArray<{ kind: ReleaseNoteKind; ja: string; en: string }>;
}

// プリキャッシュの容量に上限があるため、古いものから外す
export const MAX_RELEASE_NOTES = 10;

// 利用者に見える変更だけを、新しい日付から並べる。項目は added、improved、fixed の順。
// 翻訳キーにすると日英の書き漏れや対応の食い違いに気づきにくいので、隣に並べて書く
export const releaseNotes: ReadonlyArray<ReleaseNote> = [
    {
        date: '2026-12-27',
        revision: 1,
        items: [
            {
                kind: 'improved',
                ja: 'SOLVEの下部のボタンを右側にまとめ、探索ボタンを右端に統一',
                en: 'SOLVE footer buttons are now grouped at the right, with the search button always at the right end',
            },
        ],
    },
    {
        date: '2026-12-26',
        revision: 2,
        items: [
            {
                kind: 'added',
                ja: '更新内容を確認できるRelease notesをMenuに追加。未読があれば点で通知',
                en: 'Release notes in the Menu, with a dot while there is something unread',
            },
            {
                kind: 'added',
                ja: 'CoverのSourceに「Congruent · Multi-page」を追加。複数ページの形をまとめて調べ、ページごとの成功率を表示',
                en: 'Congruent · Multi-page source in Cover, which checks the shapes of several pages at once '
                    + 'and shows a rate for each page',
            },
            {
                kind: 'added',
                ja: '盤面のPC / COVER成功率を、選んだ条件ごとに表示',
                en: 'PC and COVER success rates on the board can be shown for each condition you pick',
            },
            {
                kind: 'added',
                ja: '盤面にCONGRUENT成功率を追加。色付きミノと同じ形をどの組み方でも組める確率を、COVERとは別の条件で表示',
                en: 'CONGRUENT success rate on the board, for building the shape of the coloured minos in any way, '
                    + 'with conditions apart from COVER',
            },
            {
                kind: 'added',
                ja: '盤面の成功率をタップすると、その条件でSOLVEの探索を開始',
                en: 'Tap a success rate on the board to search with its conditions in SOLVE',
            },
            {
                kind: 'improved',
                ja: 'Coverが、消えた行をまたいで分かれたミノに対応',
                en: 'Cover now reads pieces split by a cleared row',
            },
            {
                kind: 'improved',
                ja: 'PC FinderとCoverのCongruentの計算を高速化',
                en: 'Faster PC Finder and Congruent calculations in Cover',
            },
        ],
    },
    {
        date: '2026-12-25',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'Editの盤面に、PC成功率とCOVER成功率を表示する設定を追加',
                en: 'Settings to show PC and COVER success rates on the Edit board',
            },
            {
                kind: 'added',
                ja: '高さ・ブロック数・空きマス数などの盤面情報を表示する設定を追加',
                en: 'Setting to show board info such as height, blocks and empty cells',
            },
            {
                kind: 'added',
                ja: 'PC FinderとCoverの条件をプリセットとして保存可能に',
                en: 'PC Finder and Cover conditions can be saved as presets',
            },
            {
                kind: 'improved',
                ja: 'MenuのReloadは、変わったファイルだけを取得。再読み込み中の画面も追加',
                en: 'Reload in the Menu fetches only changed files, with a screen shown while the app reloads',
            },
            {
                kind: 'fixed',
                ja: '別のタブから戻ったときに盤面が小さく表示されることがある問題',
                en: 'The board could be drawn small after returning from another tab',
            },
        ],
    },
    {
        date: '2026-12-24',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'UTILSに「このページ」の削除を追加。直後ならUndoで復元可能',
                en: 'This page in the delete section of UTILS, with Undo right after',
            },
            {
                kind: 'improved',
                ja: '設定に未保存の変更があるとき、枠外のタップやEscでは閉じないように変更',
                en: 'Settings stay open on an outside tap or Esc while there are unsaved changes',
            },
            {
                kind: 'fixed',
                ja: '「+」を含むテト譜URLを取り込めない問題',
                en: 'Fumen URLs containing + could not be imported',
            },
            {
                kind: 'fixed',
                ja: '左右反転で、後ろのページのキューが正しく反転しない問題',
                en: 'Mirror did not flip the queues of later pages correctly',
            },
        ],
    },
    {
        date: '2026-12-21',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'ReaderのままListとTreeを閲覧可能に',
                en: 'List and Tree can be browsed without leaving the Reader',
            },
            {
                kind: 'improved',
                ja: '画面下のバーにField / List / Treeの切り替えを統一',
                en: 'Field / List / Tree tabs are now in the same place on every bottom bar',
            },
            {
                kind: 'improved',
                ja: 'ツリー管理がOFFのときにTreeを開くと、ツリー管理の説明を表示',
                en: 'The Tree tab explains tree management before you turn it on',
            },
        ],
    },
    {
        date: '2026-12-19',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'MenuにSOLVEとManualを追加',
                en: 'SOLVE and Manual in the Menu',
            },
            {
                kind: 'improved',
                ja: 'PC FinderとCoverの結果を、ツリー管理がOFFでもまとめて取り込み可能に',
                en: 'Several PC Finder and Cover results can be imported at once even with tree management off',
            },
            {
                kind: 'improved',
                ja: 'SOLVEを開くと、コメントのキューをSlotsに読み込むように変更',
                en: 'Opening SOLVE loads the queue in the comment into Slots',
            },
            {
                kind: 'fixed',
                ja: 'COMPで組み上がった直後のミノが、SOLVEの探索に含まれない問題',
                en: 'A mino just completed with COMP was left out of SOLVE searches',
            },
        ],
    },
    {
        date: '2026-12-18',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'Coverに、形だけを指定してすべての組み方を調べるCongruentを追加',
                en: 'Congruent in Cover, which checks every way to build a shape',
            },
            {
                kind: 'improved',
                ja: 'PC Finderが10ラインまでの探索に対応し、探索も高速化',
                en: 'PC Finder searches up to ten lines, and faster',
            },
        ],
    },
    {
        date: '2026-12-17',
        revision: 1,
        items: [
            {
                kind: 'added',
                ja: 'パフェの手順と成功率を調べるPC Finderを追加',
                en: 'PC Finder, which finds perfect clears and their success rate',
            },
            {
                kind: 'added',
                ja: '指定した形を組める確率を調べるCoverを追加',
                en: 'Cover, which finds how often a setup can be built',
            },
            {
                kind: 'improved',
                ja: 'AI・PC Finder・CoverをSOLVEの画面に統合。AIの結果は取り込む前に確認可能',
                en: 'AI, PC Finder and Cover now share the SOLVE window, and AI results can be previewed before '
                    + 'import',
            },
        ],
    },
];
