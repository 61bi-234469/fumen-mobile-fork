import { ReleaseNote } from '../locales/release_notes';

export const toReleaseNoteId = ({ date, revision }: Pick<ReleaseNote, 'date' | 'revision'>): string => (
    `${date}.${revision}`
);

const parseReleaseNoteId = (id: string): { date: string; revision: number } | undefined => {
    const matched = /^(\d{4}-\d{2}-\d{2})\.(\d+)$/.exec(id);
    return matched ? { date: matched[1], revision: Number(matched[2]) } : undefined;
};

// unread: 未読がある / read: 読んだものが最新 / firstVisit: 初めての利用者なので知らせない
export type ReleaseNotesStatus = 'unread' | 'read' | 'firstVisit';

export const resolveReleaseNotesStatus = ({ latest, seenId, hasStoredData }: {
    latest: Pick<ReleaseNote, 'date' | 'revision'>;
    seenId: string | undefined;
    hasStoredData: boolean;
}): ReleaseNotesStatus => {
    const seen = seenId !== undefined ? parseReleaseNoteId(seenId) : undefined;
    if (seen === undefined) {
        // 既読の記録がなくても保存済みのデータがあれば、この機能が入る前からの利用者
        return hasStoredData ? 'unread' : 'firstVisit';
    }
    // 前の版に戻したときは既読の方が新しくなる。その場合も未読とはしない
    const isNewer = seen.date !== latest.date ? seen.date < latest.date : seen.revision < latest.revision;
    return isNewer ? 'unread' : 'read';
};

// 本番と /preview/ は localStorage を共有する。先に載るプレビューで読んだ分まで本番で既読にならないよう、
// 開いている場所ごとに記録する
export const getReleaseNotesScope = (href: string): string => new URL('./', href).pathname;
