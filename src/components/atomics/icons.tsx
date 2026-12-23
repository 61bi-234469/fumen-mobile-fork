import { Component, ComponentWithText, px, style } from '../../lib/types';
import { h } from 'hyperapp';

interface SettingButtonProps {
    key: string;
    classNames?: string[];
    iconSize: number;
}

export const Icon: ComponentWithText<SettingButtonProps> = (
    { key, classNames = [], iconSize }, children,
) => {
    const className = ['notranslate', 'material-icons'].concat(classNames).join(' ');
    return <i
        key={key}
        class={className}
        style={style({
            fontSize: px(iconSize),
        })}
    >
        {children}
    </i>;
};

export const BlockIcon: ComponentWithText<SettingButtonProps> = (
    { key, classNames = [], iconSize }, children,
) => {
    const className = ['notranslate', 'material-icons'].concat(classNames).join(' ');
    return <i
        key={key}
        class={className}
        style={style({
            display: 'block',
            fontSize: px(iconSize),
            margin: px(0),
        })}
    >
        {children}
    </i>;
};

export const ICON_LABEL_FONT_SIZE = 13;
export const ICON_LABEL_GAP = 4;
// .material-icons の中では body の書体を継承できないので、同じ指定を書く
const ICON_LABEL_FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans, Ubuntu, '
    + 'Cantarell, "Helvetica Neue", sans-serif';

export interface SizedIconProps {
    height: number;
    fontSize: number;
    enable?: boolean;
    // アイコンの右に添える文字
    label?: string;
    colors: {
        baseClass: string;
        baseCode: string;
        darkCode: string;
    };
}

export const SizedIcon: Component<SizedIconProps> = (
    { height, fontSize, colors, enable, label }, children,
) => {
    const colorCode = enable ? colors.darkCode : colors.baseCode;
    const properties = style({
        // ラベルは素の文字列のアイコン名と並べて中央にそろえる
        ...(label !== undefined ? {
            alignItems: 'center', display: 'flex', gap: px(ICON_LABEL_GAP), justifyContent: 'center',
        } : { display: 'block' }),
        fontSize: px(fontSize),
        height: px(height),
        lineHeight: px(height),
        width: '100%',
        border: `solid 1px ${colorCode}`,
        boxSizing: 'border-box',
        textAlign: 'center',
        cursor: 'pointer',
        // 無効でもアイコンは描き、文字色だけ薄くする（opacity だと背景と枠線まで薄くなる）
        color: enable ? '#fff' : 'rgba(255,255,255,.4)',
    });

    const className = ['notranslate', 'material-icons', `darken-${enable ? 3 : 1}`, colors.baseClass].join(' ');

    return <i className={className} style={properties}>
        {children}
        {label !== undefined ? <span key="label" style={style({
            fontFamily: ICON_LABEL_FONT_FAMILY, fontSize: px(ICON_LABEL_FONT_SIZE), fontWeight: 600,
        })}>{label}</span> : undefined as any}
    </i>;
};
