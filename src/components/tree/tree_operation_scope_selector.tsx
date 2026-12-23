import { h } from 'hyperapp';
import { Component, px, style } from '../../lib/types';
import { i18n } from '../../locales/keys';
import { TreeOperationScope } from '../../lib/fumen/tree_types';

interface Props {
    scope: TreeOperationScope;
    opened: boolean;
    compact?: boolean;
    floating?: { type: 'fixed' | 'absolute'; left: number; bottom: number };
    onToggle: () => void;
    onClose: () => void;
    onSelect: (scope: TreeOperationScope) => void;
}

const scopeOptions: { scope: TreeOperationScope; label: () => string }[] = [
    { scope: 'node', label: i18n.TreeView.OperationScope.Node },
    { scope: 'subtree', label: i18n.TreeView.OperationScope.Subtree },
    { scope: 'descendants', label: i18n.TreeView.OperationScope.Descendants },
];

const labelFor = (scope: TreeOperationScope): string => {
    return scopeOptions.find(option => option.scope === scope)?.label() ?? i18n.TreeView.OperationScope.Node();
};
export const TreeOperationScopeSelector: Component<Props> = ({
    scope,
    opened,
    compact = false,
    floating,
    onToggle,
    onClose,
    onSelect,
}) => {
    // 選択中の範囲だけでは何の設定か分からないので、対象の操作（移動/削除）を添える
    const chipLabel = `${i18n.TreeView.OperationScope.Label()}: ${labelFor(scope)}`;
    const rootStyle = style({
        position: floating === undefined ? 'relative' : floating.type,
        ...(floating === undefined ? {} : {
            bottom: px(floating.bottom),
            left: px(floating.left),
        }),
        zIndex: 125,
    });
    const chipStyle = style({
        height: px(compact ? 30 : 36),
        border: 'none',
        borderRadius: px(compact ? 15 : 18),
        padding: compact ? '0 10px' : '0 14px',
        backgroundColor: '#fff',
        color: '#334155',
        boxShadow: '0 4px 14px rgba(15,23,42,0.14)',
        cursor: 'pointer',
        fontSize: px(compact ? 12 : 13),
        fontWeight: 600,
        whiteSpace: 'nowrap',
    });
    const popoverStyle = style({
        position: 'absolute',
        left: 0,
        bottom: 'calc(100% + 8px)',
        minWidth: px(compact ? 170 : 230),
        padding: '6px 0',
        borderRadius: px(14),
        backgroundColor: '#fff',
        boxShadow: '0 10px 30px rgba(15,23,42,0.2)',
        border: '1px solid rgba(148,163,184,0.25)',
    });
    const popoverTitleStyle = style({
        padding: '8px 14px 6px',
        color: '#64748B',
        fontSize: px(12),
        fontWeight: 600,
        lineHeight: 1.2,
    });
    const optionStyle = (selected: boolean) => style({
        width: '100%',
        minHeight: px(38),
        display: 'flex',
        alignItems: 'center',
        gap: px(10),
        border: 'none',
        backgroundColor: selected ? '#EFF6FF' : '#fff',
        color: selected ? '#1D4ED8' : '#334155',
        padding: '8px 14px',
        textAlign: 'left',
        cursor: 'pointer',
        fontSize: px(13),
    });

    return h('div', {
        key: 'tree-operation-scope-selector',
        datatest: 'tree-operation-scope-selector',
        style: rootStyle,
    }, [
        ...(opened ? [h('div', {
            key: 'tree-scope-scrim',
            datatest: 'tree-scope-scrim',
            style: style({
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 0,
            }),
            onclick: onClose,
        })] : []),
        h('button', {
            key: 'btn-tree-scope-chip',
            datatest: 'btn-tree-scope-chip',
            type: 'button',
            title: chipLabel,
            style: chipStyle,
            onclick: onToggle,
        }, `${chipLabel} ▼`),
        ...(opened ? [h('div', {
            key: 'tree-scope-popover',
            datatest: 'tree-scope-popover',
            className: 'corner-glass',
            style: popoverStyle,
        }, [
            h('div', {
                key: 'tree-scope-popover-title',
                datatest: 'tree-scope-popover-title',
                style: popoverTitleStyle,
            }, i18n.TreeView.OperationScope.Label()),
            ...scopeOptions.map(option => h('button', {
                key: `tree-scope-option-${option.scope}`,
                datatest: `tree-scope-option-${option.scope}`,
                type: 'button',
                style: optionStyle(option.scope === scope),
                onclick: () => onSelect(option.scope),
            }, [
                h('i', {
                    className: 'material-icons',
                    style: style({ fontSize: px(18), width: px(18) }),
                }, option.scope === scope ? 'radio_button_checked' : 'radio_button_unchecked'),
                option.label(),
            ])),
        ])] : []),
    ]);
};
