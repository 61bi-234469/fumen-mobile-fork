import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';

interface Props {
    key: string;
    datatest: string;
    color: string;
    top: number;
    right: number;
}

// 親のボタンに重ねて描く。幅と並びを変えず、クリックも親に通す。親は position: relative にすること
export const UnreadDot: Component<Props> = ({ key, datatest, color, top, right }) => (
    <span key={key} datatest={datatest} aria-hidden="true" style={style({
        backgroundColor: color,
        borderRadius: '50%',
        height: px(8),
        pointerEvents: 'none',
        position: 'absolute',
        right: px(right),
        top: px(top),
        width: px(8),
    })}/>
);
