import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { measureTextWidth, MeasureText } from '../../lib/text_measure';

// Reader の表示エリア左下に浮かせる編集ボタン。編集用 List の Undo / Redo ピルと同じ見た目の系統にする

interface Props {
    left: number;
    bottom: number;
    // 盤面にかかる幅ではアイコンだけにする
    labeled: boolean;
    shortcutLabel?: string;
    onClick: () => void;
}

const PILL_PADDING = 5;
const BUTTON_SIZE = 44;
const ICON_SIZE = 24;
const LABEL_FONT_SIZE = 14;
const LABEL_FONT_WEIGHT = 500;
const LABEL_GAP = 6;
const LABEL_PADDING_X = 12;

export const FLOATING_EDIT_BUTTON_HEIGHT = BUTTON_SIZE + PILL_PADDING * 2;

export const estimateFloatingEditButtonWidth = (
    labeled: boolean, measure: MeasureText = measureTextWidth,
): number => {
    if (!labeled) {
        return BUTTON_SIZE + PILL_PADDING * 2;
    }
    const label = measure(i18n.ReaderView.Edit(), LABEL_FONT_SIZE, LABEL_FONT_WEIGHT);
    return Math.ceil(LABEL_PADDING_X * 2 + ICON_SIZE + LABEL_GAP + label) + PILL_PADDING * 2;
};

export const FloatingEditButton: Component<Props> = ({ left, bottom, labeled, shortcutLabel, onClick }) => {
    const title = i18n.ReaderView.EditTitle();
    return h('div', {
        key: 'floating-edit-button',
        className: 'corner-glass',
        style: style({
            position: 'fixed',
            left: px(left),
            bottom: px(bottom),
            padding: px(PILL_PADDING),
            borderRadius: px(28),
            zIndex: 100,
        }),
    }, [
        h('button', {
            title,
            key: 'btn-writable-in-reader',
            datatest: 'btn-writable-in-reader',
            type: 'button',
            'aria-label': title,
            className: 'corner-btn',
            style: style({
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: px(LABEL_GAP),
                minWidth: px(BUTTON_SIZE),
                height: px(BUTTON_SIZE),
                padding: labeled ? `0 ${px(LABEL_PADDING_X)}` : '0',
                border: 'none',
                borderRadius: px(22),
                backgroundColor: 'transparent',
                color: '#00796b',
                fontSize: px(LABEL_FONT_SIZE),
                fontWeight: `${LABEL_FONT_WEIGHT}`,
                lineHeight: '1',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
            }),
            onclick: () => onClick(),
        }, [
            h('i', {
                key: 'icon',
                className: 'material-icons',
                'aria-hidden': 'true',
                style: style({ fontSize: px(ICON_SIZE) }),
            }, 'mode_edit'),
            labeled ? h('span', { key: 'label' }, i18n.ReaderView.Edit()) : undefined as any,
            shortcutLabel !== undefined
                ? h('span', {
                    key: 'shortcut',
                    'aria-hidden': 'true',
                    style: style({
                        position: 'absolute',
                        right: px(4),
                        bottom: px(1),
                        fontSize: px(9),
                        lineHeight: '1',
                        opacity: .75,
                        pointerEvents: 'none',
                    }),
                }, shortcutLabel)
                : undefined as any,
        ]),
    ]);
};
