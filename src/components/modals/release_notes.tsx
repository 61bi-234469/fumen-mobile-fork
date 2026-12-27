import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { resources } from '../../states';
import { i18n } from '../../locales/keys';
import { getAppLanguage } from '../../locales/language';
import { ReleaseNoteKind, releaseNotes } from '../../locales/release_notes';

declare const M: any;

interface ReleaseNotesModalProps {
    actions: {
        closeReleaseNotesModal: () => void;
    };
}

const kindLabel = (kind: ReleaseNoteKind): string => {
    switch (kind) {
    case 'added':
        return i18n.ReleaseNotes.Kinds.Added();
    case 'improved':
        return i18n.ReleaseNotes.Kinds.Improved();
    case 'fixed':
        return i18n.ReleaseNotes.Kinds.Fixed();
    }
};

const kindColors: Record<ReleaseNoteKind, string> = {
    added: '#1976d2',
    improved: '#00796b',
    fixed: '#6d4c41',
};

export const ReleaseNotesModal: Component<ReleaseNotesModalProps> = ({ actions }) => {
    const language = getAppLanguage();

    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                actions.closeReleaseNotesModal();
            },
        });

        instance.open();

        resources.modals.releaseNotes = instance;
    };

    const ondestroy = () => {
        const modal = resources.modals.releaseNotes;
        if (modal !== undefined) {
            modal.close();
        }
        resources.modals.releaseNotes = undefined;
    };

    return (
        <div key="release-notes-modal-top">
            <div key="mdl-release-notes" datatest="mdl-release-notes"
                 className="modal modal-fixed-footer" oncreate={oncreate} ondestroy={ondestroy}
                 style={style({ height: '80%', maxHeight: px(640), maxWidth: px(560), width: '92%' })}>
                <div key="modal-content" className="modal-content" style={style({ padding: '16px 20px' })}>
                    <div key="title" style={style({
                        color: '#333', fontSize: px(20), fontWeight: '500', lineHeight: px(28),
                    })}>
                        {i18n.ReleaseNotes.Title()}
                    </div>

                    {releaseNotes.map(({ date, items }, index) => (
                        <section key={`release-note-${date}`} datatest="release-note" style={style({
                            borderTop: index === 0 ? undefined : '1px solid #ddd',
                            marginTop: px(12),
                            paddingTop: index === 0 ? undefined : px(12),
                        })}>
                            <div key="date" datatest="release-note-date" style={style({
                                color: '#333', fontSize: px(15), fontWeight: '700', lineHeight: px(22),
                            })}>
                                {date}
                            </div>
                            <ul key="items" style={style({ margin: '0' })}>
                                {items.map((item, itemIndex) => (
                                    <li key={`item-${itemIndex}`} style={style({
                                        alignItems: 'flex-start', display: 'flex', marginTop: px(8),
                                    })}>
                                        <span key="kind" style={style({
                                            backgroundColor: kindColors[item.kind],
                                            borderRadius: px(3),
                                            color: '#fff',
                                            flexShrink: 0,
                                            fontSize: px(11),
                                            lineHeight: px(18),
                                            marginRight: px(8),
                                            marginTop: px(1),
                                            textAlign: 'center',
                                            width: px(language === 'ja' ? 34 : 58),
                                        })}>
                                            {kindLabel(item.kind)}
                                        </span>
                                        <span key="text" style={style({
                                            color: '#333', fontSize: px(14), lineHeight: px(20),
                                        })}>
                                            {item[language]}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>

                <div key="modal-footer" className="modal-footer">
                    <a key="link-all" datatest="link-release-notes-all"
                       className="waves-effect waves-teal btn-flat left"
                       href={i18n.ReleaseNotes.AllPath()} target="_blank" rel="noopener">
                        {i18n.ReleaseNotes.All()}
                    </a>
                    <a href="#" key="btn-close" datatest="btn-release-notes-close"
                       className="waves-effect waves-teal btn-flat"
                       onclick={(event: MouseEvent) => {
                           event.preventDefault();
                           resources.modals.releaseNotes?.close();
                       }}>
                        {i18n.ReleaseNotes.Close()}
                    </a>
                </div>
            </div>
        </div>
    );
};
