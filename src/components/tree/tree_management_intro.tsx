/**
 * TreeManagementIntro - shown in place of the tree while tree management is off
 *
 * Choosing the Tree tab only shows this, so a curious tap never changes the data.
 * The tree is created only when the button here (or the view settings switch) is pressed.
 * Shared by the List screen and the editor side panel.
 */

import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { i18n } from '../../locales/keys';

interface Props {
    // サイドパネルは幅が狭いので、余白と文字を詰める
    compact?: boolean;
    actions: {
        onEnable: () => void;
    };
}

const INDIGO = '#3949AB';

export const TreeManagementIntro: Component<Props> = ({ compact = false, actions }) => {
    const rootStyle = style({
        flex: '1 1 auto',
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: px(compact ? 16 : 24),
        boxSizing: 'border-box',
        overflowY: 'auto',
    });

    const bodyStyle = style({
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: px(compact ? 10 : 12),
        maxWidth: px(340),
        textAlign: 'center',
    });

    const iconWrapStyle = style({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: px(compact ? 48 : 64),
        height: px(compact ? 48 : 64),
        borderRadius: '50%',
        backgroundColor: 'rgba(57,73,171,.1)',
        color: INDIGO,
    });

    const titleStyle = style({
        margin: 0,
        fontSize: px(compact ? 15 : 17),
        fontWeight: 600,
        color: '#1E293B',
    });

    const messageStyle = style({
        margin: 0,
        fontSize: px(compact ? 13 : 14),
        lineHeight: 1.6,
        color: '#475569',
    });

    const noteStyle = style({
        margin: 0,
        fontSize: px(12),
        lineHeight: 1.5,
        color: '#64748B',
    });

    return (
        <div key="tree-management-intro" datatest="tree-management-intro" style={rootStyle}>
            <div style={bodyStyle}>
                <span style={iconWrapStyle} aria-hidden="true">
                    <i className="material-icons" style={style({ fontSize: px(compact ? 26 : 34) })}>
                        account_tree
                    </i>
                </span>
                <h2 style={titleStyle}>{i18n.TreeView.Intro.Title()}</h2>
                <p style={messageStyle}>{i18n.TreeView.Intro.Message()}</p>
                <p style={noteStyle}>{i18n.TreeView.Intro.Compatibility()}</p>
                <button key="btn-enable-tree-management" datatest="btn-enable-tree-management" type="button"
                        className="btn" style={style({ marginTop: px(4) })}
                        onclick={() => actions.onEnable()}>
                    {i18n.TreeView.Intro.Enable()}
                </button>
            </div>
        </div>
    );
};
