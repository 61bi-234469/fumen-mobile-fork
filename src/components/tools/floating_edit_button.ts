import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';

// Reader の表示エリア左下に浮かせる編集ボタン。編集用 List / Tree の Undo / Redo ピル（白いガラスの横長）と
// 同じ位置に来るが役割がまったく違うので、塗りつぶした丸いボタンにして見分けられるようにする

interface Props {
    left: number;
    bottom: number;
    shortcutLabel?: string;
    onClick: () => void;
}

export const FLOATING_EDIT_BUTTON_SIZE = 52;
// 表示エリアの左端・下端からの距離
export const FLOATING_EDIT_BUTTON_OFFSET = 8;
// 表示エリアの下端に置いた一覧が、最後の行をボタンの上までスクロールできるように取る余白
export const FLOATING_EDIT_BUTTON_CLEARANCE = FLOATING_EDIT_BUTTON_OFFSET * 2 + FLOATING_EDIT_BUTTON_SIZE;
const ICON_SIZE = 26;
const COLOR = '#00796b';

export const FloatingEditButton: Component<Props> = ({ left, bottom, shortcutLabel, onClick }) => {
    const title = i18n.ReaderView.EditTitle();
    return h('button', {
        title,
        key: 'btn-writable-in-reader',
        datatest: 'btn-writable-in-reader',
        type: 'button',
        'aria-label': title,
        className: 'reader-edit-fab',
        style: style({
            position: 'fixed',
            left: px(left),
            bottom: px(bottom),
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(FLOATING_EDIT_BUTTON_SIZE),
            height: px(FLOATING_EDIT_BUTTON_SIZE),
            padding: '0',
            border: 'none',
            borderRadius: '50%',
            backgroundColor: COLOR,
            color: '#fff',
            boxShadow: '0 6px 16px rgba(0, 0, 0, .28), 0 2px 5px rgba(0, 0, 0, .2)',
            cursor: 'pointer',
        }),
        onclick: () => onClick(),
    }, [
        h('i', {
            key: 'icon',
            className: 'material-icons',
            'aria-hidden': 'true',
            style: style({ fontSize: px(ICON_SIZE) }),
        }, 'mode_edit'),
        shortcutLabel !== undefined
            ? h('span', {
                key: 'shortcut',
                'aria-hidden': 'true',
                style: style({
                    position: 'absolute',
                    left: '0',
                    right: '0',
                    bottom: px(4),
                    textAlign: 'center',
                    fontSize: px(9),
                    lineHeight: '1',
                    opacity: .8,
                    pointerEvents: 'none',
                }),
            }, shortcutLabel)
            : undefined as any,
    ]);
};
