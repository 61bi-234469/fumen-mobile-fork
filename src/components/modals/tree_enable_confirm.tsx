import { Component, px, style } from '../../lib/types';
import { h } from 'hyperapp';
import { resources, TreeEnableIntent } from '../../states';
import { i18n } from '../../locales/keys';

declare const M: any;

interface TreeEnableConfirmModalProps {
    intent: TreeEnableIntent | null;
    actions: {
        acceptTreeEnable: (data: { dontShowAgain: boolean }) => void;
        cancelTreeEnable: () => void;
    };
}

const CHECKBOX_ID = 'tree-enable-dont-show-again';

export const TreeEnableConfirmModal: Component<TreeEnableConfirmModalProps> = ({ intent, actions }) => {
    const close = () => {
        const modal = resources.modals.treeEnableConfirm;
        if (modal !== undefined) {
            modal.close();
        }
    };

    const destroy = () => {
        resources.modals.treeEnableConfirm = undefined;
    };

    const cancel = () => {
        actions.cancelTreeEnable();
        close();
        destroy();
    };

    const confirm = () => {
        // 印の状態はここでだけ読む。キャンセルでは保存しない
        const checkbox = document.getElementById(CHECKBOX_ID) as HTMLInputElement | null;
        actions.acceptTreeEnable({ dontShowAgain: checkbox !== null && checkbox.checked });
        close();
        destroy();
    };

    const oncreate = (element: HTMLDivElement) => {
        const instance = M.Modal.init(element, {
            onCloseStart: () => {
                actions.cancelTreeEnable();
                destroy();
            },
        });

        instance.open();
        resources.modals.treeEnableConfirm = instance;
    };

    // サイドパネルからは画面が移らないので「開く」を付けない
    const confirmLabel = intent === 'panel'
        ? i18n.TreeView.EnableConfirm.Confirm()
        : i18n.TreeView.EnableConfirm.ConfirmOpen();

    return (
        <div key="tree-enable-confirm-modal-top">
            <div key="mdl-tree-enable-confirm" datatest="mdl-tree-enable-confirm"
                 className="modal" oncreate={oncreate}>
                <div key="modal-content" className="modal-content">
                    <h4>{i18n.TreeView.EnableConfirm.Title()}</h4>
                    <p>{i18n.TreeView.EnableConfirm.Message()}</p>
                    <p>{i18n.TreeView.EnableConfirm.Compatibility()}</p>
                    <label key="dont-show-again" for={CHECKBOX_ID} style={style({
                        display: 'inline-block',
                        marginTop: px(8),
                    })}>
                        <input id={CHECKBOX_ID} datatest="check-tree-enable-dont-show"
                               type="checkbox" className="filled-in"/>
                        <span>{i18n.TreeView.EnableConfirm.DontShowAgain()}</span>
                    </label>
                </div>

                <div key="modal-footer" className="modal-footer">
                    <a href="#" key="btn-cancel" datatest="btn-tree-enable-cancel"
                       className="waves-effect waves-teal btn-flat" onclick={cancel}>
                        {i18n.TreeView.EnableConfirm.Cancel()}
                    </a>
                    <a href="#" key="btn-confirm" datatest="btn-tree-enable-confirm"
                       className="waves-effect waves-light btn" onclick={confirm}>
                        {confirmLabel}
                    </a>
                </div>
            </div>
        </div>
    );
};
