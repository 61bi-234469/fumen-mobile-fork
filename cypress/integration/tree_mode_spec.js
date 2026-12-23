import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

const enterTreeGraphView = () => {
    operations.editView.select('list');
    operations.tree.enable();
};

const buildThreeNodeChain = () => {
    cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
    cy.get('[datatest^="tree-node-"]').should('have.length', 2);
    cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
    cy.get('[datatest^="tree-node-"]').should('have.length', 3);
};

const buildWideTree = () => {
    buildThreeNodeChain();
    for (let count = 0; count < 3; count += 1) {
        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', count + 4);
    }
};

const findTreeNodeIdByPageNumber = pageNumber => (
    cy.get('[datatest^="tree-page-link-"]').then(($links) => {
        const link = Array.from($links).find(element => element.textContent.trim() === `#${pageNumber}`);
        expect(link, `tree node for page #${pageNumber}`).to.exist;
        return link.getAttribute('datatest').replace('tree-page-link-', '');
    })
);

const addBranchToPage = pageNumber => (
    findTreeNodeIdByPageNumber(pageNumber).then((nodeId) => {
        cy.get('[datatest^="tree-node-"]').then(($nodes) => {
            const count = $nodes.length;
            cy.get(`[datatest="btn-tree-branch-${nodeId}"]`).click({ force: true });
            cy.get('[datatest^="tree-node-"]').should('have.length', count + 1);
        });
    })
);

// #1 -> #2 -> #3 on the first lane, #4 branching from #1 on the second lane.
const buildForkedTree = () => {
    buildThreeNodeChain();
    addBranchToPage(1);
    expectTreeLanes(['#1 #2 #3', '#4']);
};

// Page numbers as drawn: lanes top to bottom, nodes left to right.
// Node ids are reassigned on reload, so the drawn structure is the stable thing to compare.
const expectTreeLanes = (expected) => {
    cy.get('[datatest^="tree-node-"]').should(($nodes) => {
        const container = $nodes[0].ownerDocument.querySelector('[datatest="fumen-graph-container"]');
        const lanes = new Map();
        Array.from($nodes).forEach((node) => {
            const nodeId = node.getAttribute('datatest').replace('tree-node-', '');
            const link = node.ownerDocument.querySelector(`[datatest="tree-page-link-${nodeId}"]`);
            const rect = node.getBoundingClientRect();
            // Lanes are several hundred pixels apart; the active halo shifts a card by a few.
            const lane = Math.round((rect.top + container.scrollTop) / 100);
            lanes.set(lane, [...(lanes.get(lane) || []), { left: rect.left, page: link.textContent.trim() }]);
        });
        const drawn = Array.from(lanes.keys()).sort((a, b) => a - b)
            .map(lane => lanes.get(lane).sort((a, b) => a.left - b.left).map(entry => entry.page).join(' '));
        expect(drawn).to.deep.equal(expected);
    });
};

const centerOf = (element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

// A point on a card body, away from the add buttons and the copy position.
const pointOnCard = (win, nodeId, verticalRatio) => {
    const rect = win.document.querySelector(`[datatest="tree-node-${nodeId}"]`).getBoundingClientRect();
    return { x: rect.left + rect.width * 0.3, y: rect.top + rect.height * verticalRatio };
};

const createTouchDispatcher = (win, target) => (type, point) => {
    const touch = new win.Touch({
        identifier: 987,
        target,
        clientX: point.x,
        clientY: point.y,
        screenX: point.x,
        screenY: point.y,
        pageX: point.x + win.scrollX,
        pageY: point.y + win.scrollY,
        radiusX: 2,
        radiusY: 2,
        force: 1,
    });
    const event = new win.TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchend' ? [] : [touch],
        targetTouches: type === 'touchend' ? [] : [touch],
        changedTouches: [touch],
    });
    target.dispatchEvent(event);
};

describe('Tree mode in list view', () => {
    it('selects list cards first, then jumps on a second click with tree off and on', () => {
        const openList = () => {
            cy.viewport(1280, 800);
            cy.clearLocalStorage();
            visit({ mode: 'edit', mobile: false, fumen: 'v115@vhF0MJ9NJXDJ2OJzEJi/I', lng: 'en' });
            operations.editView.select('list');
        };
        const selectThenJump = () => {
            cy.get('[datatest^="list-view-item-"]').then(($items) => {
                const item = Array.from($items).find((element) => {
                    return getComputedStyle(element).borderTopColor !== 'rgb(37, 99, 235)';
                });
                expect(item).to.exist;

                const pageIndex = Number(item.getAttribute('datatest').replace('list-view-item-', ''));
                const selector = datatest(`list-view-item-${pageIndex}`);
                cy.get(selector).children('div').first().click({ force: true });
                cy.get(selector).should('have.css', 'border-top-color', 'rgb(37, 99, 235)');
                cy.get(datatest('list-view-tools')).should('exist');

                cy.get(selector).children('div').first().click({ force: true });
                cy.get(datatest('list-view-tools')).should('not.exist');
                cy.get(datatest('tools')).find(datatest('text-pages'))
                    .should('have.text', `${pageIndex + 1} / 6`);
            });
        };

        openList();
        selectThenJump();

        openList();
        operations.tree.enableInList();
        selectThenJump();
    });

    it('disables list reordering and confirms before deleting the tree structure', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        operations.editView.select('list');
        operations.tree.enableInList();

        cy.get(datatest('list-view-item-0')).should('have.prop', 'draggable', false);

        operations.tree.requestDisable();
        cy.get(datatest('mdl-tree-disable-confirm')).should('be.visible');
        cy.get(datatest('btn-tree-disable-cancel')).click();
        cy.get(datatest('mdl-tree-disable-confirm')).should('not.exist');
        operations.tree.expectEnabled(true);

        operations.tree.requestDisable();
        cy.get(datatest('btn-tree-disable-confirm')).click();
        operations.tree.expectEnabled(false);
    });

    it('keeps Tree mode on after a reload with no edit since enabling it', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        operations.editView.select('list');
        operations.tree.enableInList();
        operations.tree.expectEnabled(true);

        // The restored session reopens the Tree screen by itself.
        cy.reload();
        operations.tree.expectEnabled(true);
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
    });

    it('shows an intro on the Tree tab and creates the tree only from its button', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'ja' });
        operations.editView.select('list');

        // OFF: ツールバーにはスイッチがなく、List / Tree のタブだけがある
        cy.get(datatest('list-view-tools')).find(datatest('switch-tree-management')).should('not.exist');
        operations.editView.expectSelected('list');

        cy.get(datatest('edit-view-tabs')).then(($tabs) => {
            const left = $tabs[0].getBoundingClientRect().left;

            // Tree タブを押しても Tree は作らず、ダイアログも出さずに案内だけを出す
            operations.tree.showTree();
            cy.get(datatest('tree-management-intro')).should('be.visible')
                .and('contain.text', 'ツリー管理はOFFです')
                .and('contain.text', '他のFumenツールでも読み込めますが、ツリー構造は再現されません。');
            cy.get('.modal.open').should('not.exist');
            cy.get('[datatest^="tree-node-"]').should('not.exist');

            // 案内のあいだは表示設定にツリー管理のスイッチだけを出す
            operations.tree.openViewSettings();
            cy.get(datatest('switch-tree-management')).should('have.attr', 'aria-checked', 'false');
            cy.get(datatest('range-view-zoom')).should('not.exist');
            operations.tree.closeViewSettings();

            // List に戻ると何も変わっていない
            operations.tree.showList();
            cy.get(datatest('tree-management-intro')).should('not.exist');
            cy.get(datatest('list-view-item-0')).should('have.prop', 'draggable', true);

            operations.tree.showTree();
            cy.get(datatest('btn-enable-tree-management')).should('have.text', 'ツリー管理をONにする');
            operations.tree.enableFromIntro();

            // ON: その場で Tree を表示する。List の位置は動かない
            operations.editView.expectSelected('tree');
            cy.get('[datatest^="tree-node-"]').should('have.length', 1);
            operations.tree.expectEnabled(true);
            cy.get(datatest('edit-view-tabs')).should(($after) => {
                expect($after[0].getBoundingClientRect().left).to.equal(left);
            });
        });
    });

    it('turns tree management on and off from the view settings switch', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });
        operations.editView.select('list');

        // List 表示のまま ON にできる。確認は出さない
        operations.tree.openViewSettings();
        cy.get(datatest('switch-tree-management')).should('have.attr', 'aria-checked', 'false')
            .and('contain.text', 'Tree management')
            .click();
        cy.get(datatest('switch-tree-management')).should('have.attr', 'aria-checked', 'true');
        cy.get('.modal.open').should('not.exist');
        operations.tree.closeViewSettings();
        operations.editView.expectSelected('list');
        cy.get(datatest('list-view-item-0')).should('have.prop', 'draggable', false);

        operations.tree.showTree();
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);

        // OFF はツリー構造が消えるので確認する。OFF にすると Tree タブには案内が戻る
        operations.tree.requestDisable();
        cy.get(datatest('btn-tree-disable-confirm')).click();
        cy.get(datatest('tree-management-intro')).should('be.visible');
        operations.tree.expectEnabled(false);
    });

    it('opens the Tree tab intro from the Menu, the Edit Tree tab and the shortcut', () => {
        const expectIntroThenBack = () => {
            cy.get(datatest('list-view-tools')).should('be.visible');
            operations.editView.expectSelected('tree');
            cy.get(datatest('tree-management-intro')).should('be.visible');
            cy.get('[datatest^="tree-node-"]').should('not.exist');
            operations.editView.select('field');
            cy.get(datatest('tools')).should('be.visible');
        };

        cy.clearLocalStorage();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        operations.menu.open();
        cy.get(datatest('btn-tree-screen')).click();
        expectIntroThenBack();

        // Edit 画面のツールバーの Tree（スマホ幅では List ボタンの長押し）
        cy.get(datatest('tools')).find(datatest('edit-view-tabs-single')).should('have.attr', 'data-view', 'list');
        operations.editView.longPressSingle();
        expectIntroThenBack();

        cy.get('body').trigger('keydown', { code: 'KeyT', key: 't' }).trigger('keyup', { code: 'KeyT', key: 't' });
        cy.get(datatest('tree-management-intro')).should('be.visible');
        operations.tree.enableFromIntro();
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);

        // URL で Tree を指定した場合は、そのまま Tree を表示する
        cy.clearLocalStorage();
        cy.visit('fumen-mobile-fork/#?screen=list&tree=1&treeView=tree&lng=en&mobile=1');
        cy.get(datatest('list-view-tools')).should('be.visible');
        cy.get(datatest('tree-management-intro')).should('not.exist');
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
    });

    it('splits the tabs into a Field button and List / Tree tabs on narrow screens', () => {
        const expectFit = ({ split }) => {
            cy.get(datatest('btn-edit-view-list')).should('contain.text', 'List');
            cy.get(datatest('btn-edit-view-tree')).should('contain.text', 'Tree');
            cy.get(datatest('btn-edit-view-field')).should('contain.text', 'Field');
            if (split) {
                // 盤面（Edit）へ戻るボタンはタブではない。どのボタンも縦長にしない
                cy.get(datatest('edit-view-tabs-single')).should('not.exist');
                cy.get(datatest('btn-edit-view-field')).should('not.have.attr', 'role');
                cy.get(datatest('edit-view-tabs')).find('button').should(($buttons) => {
                    expect($buttons).to.have.length(3);
                    $buttons.each((index, button) => {
                        const rect = button.getBoundingClientRect();
                        expect(rect.width, `button ${index} is not taller than wide`).to.be.at.least(rect.height);
                    });
                });
            } else {
                cy.get(datatest('btn-edit-view-field')).should('have.attr', 'role', 'radio');
            }
            cy.get(datatest('btn-list-view-import')).should('be.visible');
            cy.get(datatest('list-view-tools')).find('.nav-wrapper').should(($row) => {
                expect($row[0].scrollWidth, 'toolbar does not overflow').to.be.at.most($row[0].clientWidth);
            });
            cy.get(datatest('btn-open-menu')).should(($menu) => {
                const rect = $menu[0].getBoundingClientRect();
                expect(rect.right, 'menu button stays on screen').to.be.at.most($menu[0].ownerDocument.defaultView.innerWidth);
            });
        };

        cy.clearLocalStorage();
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });
        operations.editView.select('list');

        [
            // タブの密度は Edit と共通なので、Edit でタブが入らない幅では分けて並べる。
            // 狭い幅ではラベルをアイコンの下に置き、320px でも取り込み・書き出しを残す
            { width: 320, split: true },
            { width: 360, split: true },
            { width: 460, split: true },
            { width: 800, split: false },
        ].forEach(({ width, split }) => {
            cy.viewport(width, 667);

            expectFit({ split });
            operations.tree.enable();
            expectFit({ split });
            cy.get(datatest('btn-edit-view-tree')).should('have.attr', 'aria-checked', 'true');

            operations.tree.requestDisable();
            cy.get(datatest('btn-tree-disable-confirm')).click();
            operations.tree.expectEnabled(false);
        });
    });

    it('deletes nodes with the permanent delete button and restores via the undo toast', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        // Every rendered node has a delete button (the virtual root has none)
        cy.get('[datatest^="btn-tree-node-delete-"]').should('have.length', 3);

        // Leaf delete removes only that node and shows the Undo toast
        cy.get('[datatest^="btn-tree-node-delete-"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('[datatest="btn-tree-delete-undo"]').click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // No legacy drag-delete UI (red badge / red parent button) is rendered
        cy.get('svg circle[fill="#F87171"]').should('not.exist');

        // Subtree scope: deleting the middle node removes its subtree
        operations.tree.setScope('subtree');
        cy.get('[datatest^="btn-tree-node-delete-"]').eq(1).click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);

        // Deleting the last remaining page is rejected (button disabled)
        cy.get('[datatest^="btn-tree-node-delete-"]').first().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
    });

    it('preserves a promoted page field after node-only deletion and undo/redo', () => {
        visit({
            mode: 'edit',
            fumen: 'v115@vhDAg0EAynTeERnWHAy4WNE2oaCADnHFnl',
            lng: 'en',
        });

        enterTreeGraphView();
        operations.tree.setScope('node');

        let promotedNodeId;
        let promotedThumbnail;
        findTreeNodeIdByPageNumber(3).then((nodeId) => {
            promotedNodeId = nodeId;
            cy.get(datatest(`tree-node-${nodeId}`)).find('image')
                .should('have.attr', 'href')
                .then(href => {
                    promotedThumbnail = href;
                });
        });

        findTreeNodeIdByPageNumber(2).then((nodeId) => {
            cy.get(datatest(`btn-tree-node-delete-${nodeId}`)).click({ force: true });
        });
        cy.then(() => {
            cy.get(datatest(`tree-page-link-${promotedNodeId}`)).should('contain.text', '#2');
            cy.get(datatest(`tree-node-${promotedNodeId}`)).find('image')
                .should('have.attr', 'href', promotedThumbnail);
        });

        // undo/redoはページ経由でツリーを復元するため、ノードIDは操作ごとに再採番される。
        // 復元後はページ番号でノードを引き直し、サムネイル（=フィールド内容）で同一性を確認する。
        cy.get(datatest('btn-undo')).click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 4);
        findTreeNodeIdByPageNumber(3).then((nodeId) => {
            cy.get(datatest(`tree-node-${nodeId}`)).find('image')
                .should('have.attr', 'href', promotedThumbnail);
        });

        cy.get(datatest('btn-redo')).click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);
        findTreeNodeIdByPageNumber(2).then((nodeId) => {
            cy.get(datatest(`tree-node-${nodeId}`)).find('image')
                .should('have.attr', 'href', promotedThumbnail);
        });
    });

    it('keeps the topmost lane delete buttons usable while the delete toast is shown', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        // A second top-level node gives the topmost lane two delete buttons
        cy.get(datatest('btn-tree-root-add-ghost')).click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 4);

        // The topmost lane sits ~28px below the viewport top
        const inTopLane = ($buttons) => Array.from($buttons)
            .filter(button => button.getBoundingClientRect().top < 100);

        cy.get('[datatest^="btn-tree-node-delete-"]').then(($buttons) => {
            const topLane = inTopLane($buttons);
            expect(topLane.length, 'delete buttons in the topmost lane').to.be.at.least(2);
            // No force: nothing covers the button before the first delete
            cy.wrap(topLane[0]).click();
        });
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // The toast is placed at the bottom, clear of the tree
        cy.get('.toast.undo-toast').should('exist').then(($toast) => {
            const rect = $toast[0].getBoundingClientRect();
            expect(rect.top, 'toast stays in the bottom half')
                .to.be.greaterThan(Cypress.config('viewportHeight') / 2);
        });

        cy.get('[datatest^="btn-tree-node-delete-"]').then(($buttons) => {
            const topLane = inTopLane($buttons);
            expect(topLane.length, 'delete buttons in the topmost lane').to.be.at.least(1);

            // The delete button, not the toast, is what a tap would hit
            const rect = topLane[0].getBoundingClientRect();
            cy.document().then((doc) => {
                const hit = doc.elementFromPoint(
                    rect.left + rect.width / 2, rect.top + rect.height / 2);
                expect(hit && hit.closest('[datatest^="btn-tree-node-delete-"]'),
                    'delete button is on top while the toast is visible').to.exist;
            });

            // Consecutive delete succeeds without force while the toast is still up
            cy.wrap(topLane[0]).click();
        });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
    });

    it('applies descendants scope to deletion and disables it for leaves', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();
        operations.tree.setScope('descendants');
        cy.get(datatest('btn-tree-scope-chip'))
            .should('have.text', 'Move/Delete: Descendants only ▼')
            .and('not.contain', 'Target:');
        cy.get(datatest('btn-tree-scope-chip')).click();
        cy.get(datatest('tree-scope-popover-title')).should('have.text', 'Move/Delete');
        cy.get(datatest('tree-scope-option-descendants')).click();

        // The middle node remains while its child is removed.
        cy.get('[datatest^="btn-tree-node-delete-"]').eq(1).click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('[datatest="btn-tree-delete-undo"]').click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // A leaf has no descendants to target, so both delete and drag are disabled.
        cy.get('[datatest^="btn-tree-node-delete-"]').last()
            .should('have.attr', 'aria-disabled', 'true');
        cy.get('[datatest^="tree-handle-"]').last()
            .should('have.attr', 'aria-disabled', 'true');
        // A node that still has descendants keeps both enabled.
        cy.get('[datatest^="btn-tree-node-delete-"]').first()
            .should('not.have.attr', 'aria-disabled');
        cy.get('[datatest^="tree-handle-"]').first()
            .should('not.have.attr', 'aria-disabled');
    });

    it('keeps comments, branch, and copy working while seven bag gray is enabled', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en', userSettings: { sevenBagGrayEnabled: true } });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('tree comment').blur();

        enterTreeGraphView();
        cy.get('textarea').last().should('have.value', 'tree comment').clear().type('edited tree comment');

        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);

        cy.get('[datatest^="btn-tree-copy-"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);
        cy.get('textarea').then($inputs => {
            expect(Array.from($inputs).map(input => input.value)).to.include('edited tree comment');
        });

        operations.editView.select('field');
        cy.get(datatest('editor-field-frame')).should('be.visible');
    });

    it('activates a card first and navigates from a second card click', () => {
        cy.viewport('iphone-6');
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        // A click at the visible card body reaches the card (not the controls overlay),
        // changes only the active node, and keeps the tree visible.
        cy.window().then((win) => {
            const node = win.document.querySelectorAll('[datatest^="tree-node-"]')[1];
            const rect = node.getBoundingClientRect();
            const point = { x: rect.left + 40, y: rect.top + 60 };
            const target = win.document.elementFromPoint(point.x, point.y);

            expect(target.closest('[datatest^="tree-node-"]')).to.equal(node);
            target.dispatchEvent(new win.MouseEvent('click', {
                bubbles: true,
                clientX: point.x,
                clientY: point.y,
            }));
        });
        cy.get('[datatest="fumen-graph-container"]').should('exist');
        cy.get('[datatest^="tree-page-link-"]').eq(1)
            .find('rect[fill="#2563EB"]')
            .should('exist');

        // Swipe across a card body: no drag state, no ghost
        cy.window().then(async (win) => {
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            const nodes = win.document.querySelectorAll('[datatest^="tree-node-"]');
            const source = nodes[1];
            const rect = source.getBoundingClientRect();
            const start = { x: rect.left + 40, y: rect.top + 60 };
            const target = win.document.elementFromPoint(start.x, start.y) || source;
            const fireTouch = createTouchDispatcher(win, target);

            const contextMenu = new win.MouseEvent('contextmenu', {
                bubbles: true,
                cancelable: true,
            });
            target.dispatchEvent(contextMenu);
            expect(contextMenu.defaultPrevented).to.equal(true);

            fireTouch('touchstart', start);
            await wait(60);
            fireTouch('touchmove', { x: start.x + 40, y: start.y + 10 });
            await wait(60);
            fireTouch('touchmove', { x: start.x + 80, y: start.y + 20 });
            await wait(60);
            fireTouch('touchend', { x: start.x + 80, y: start.y + 20 });
        });

        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // A second click on the active card follows the same page jump behavior as #number.
        cy.window().then((win) => {
            const node = win.document.querySelectorAll('[datatest^="tree-node-"]')[1];
            node.dispatchEvent(new win.MouseEvent('click', {
                bubbles: true,
            }));
        });
        cy.get('[datatest="fumen-graph-container"]').should('not.exist');
    });

    it('moves a node by dragging its handle onto an insert button', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        // The handle is the header strip of the card: as wide as the card, at its top.
        cy.get('[datatest^="tree-node-"]').first().then(($node) => {
            const nodeId = $node.attr('datatest').replace('tree-node-', '');
            const cardRect = $node.children('g').children('rect').last()[0].getBoundingClientRect();
            cy.get(`[datatest="tree-handle-${nodeId}"]`).then(($handle) => {
                const handleRect = $handle[0].getBoundingClientRect();
                expect(handleRect.width).to.be.closeTo(cardRect.width, 2);
                expect(handleRect.left).to.be.closeTo(cardRect.left, 2);
                expect(handleRect.top).to.be.lessThan(cardRect.top + 1);
                expect(handleRect.bottom).to.be.lessThan(cardRect.top + cardRect.height / 4);
            });
        });
        cy.get('[datatest^="btn-tree-insert-"]').first()
            .find('circle').eq(1)
            .should('have.attr', 'r', '12');

        cy.window().then(async (win) => {
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            const handles = win.document.querySelectorAll('[datatest^="tree-handle-"]');
            const parentNodeId = win.document.querySelectorAll('[datatest^="tree-node-"]')[1]
                .getAttribute('datatest')
                .replace('tree-node-', '');
            const handle = handles[2]; // last node in the chain
            const handleRect = handle.getBoundingClientRect();
            const start = {
                x: handleRect.left + handleRect.width / 2,
                y: handleRect.top + handleRect.height / 2,
            };

            // First node's insert button (green) is the drop target
            const insertCircle = win.document.querySelectorAll('svg circle[fill="#10B981"]')[0];
            const targetRect = insertCircle.getBoundingClientRect();
            const end = {
                x: targetRect.left + targetRect.width / 2,
                y: targetRect.top + targetRect.height / 2,
            };
            const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
            const fireTouch = createTouchDispatcher(win, handle);

            fireTouch('touchstart', start);
            await wait(60);
            fireTouch('touchmove', mid);
            await wait(60);

            // The source's parent cannot receive the move, so neither of its
            // Insert/Branch controls should remain visible during the drag.
            expect(win.document.querySelector(
                `[datatest="btn-tree-insert-${parentNodeId}"]`,
            )).to.equal(null);
            expect(win.document.querySelector(
                `[datatest="btn-tree-branch-${parentNodeId}"]`,
            )).to.equal(null);

            // Valid Insert/Branch targets visibly grow from 24px to 32px.
            const expandedInsert = win.document.querySelector(
                '[datatest^="btn-tree-insert-"] circle:nth-of-type(2)',
            );
            expect(expandedInsert.getAttribute('r')).to.equal('16');

            // The destructive controls disappear while moving, and the copy
            // positions become blue-plus branch targets.
            expect(win.document.querySelector('[datatest^="btn-tree-node-delete-"]'))
                .to.equal(null);
            expect(win.document.querySelector(
                '[datatest^="btn-tree-copy-"] circle:nth-of-type(2)[r="16"]',
            )).to.not.equal(null);

            fireTouch('touchmove', end);
            await wait(120);
            fireTouch('touchend', end);
        });

        // The dragged page is inserted between the first and second page:
        // node order in the DOM stays creation order, so the second node now
        // shows #3 and the third one #2.
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);
        cy.get('[datatest^="tree-page-link-"]').eq(1).contains('#3');
        cy.get('[datatest^="tree-page-link-"]').eq(2).contains('#2');
        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
    });

    it('selects from the header strip without opening the page, and drags from the page number', () => {
        // Wide enough to show the whole chain, so the drop target is on screen
        cy.viewport(1000, 1000);
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        const expectActive = index => cy.get('[datatest^="tree-page-link-"]').eq(index)
            .find('rect[fill="#2563EB"]').should('exist');

        // A click on the strip selects the card. Repeating it on the active card
        // stays on the tree: a press meant as a grab must not open the page.
        cy.get('[datatest^="tree-handle-"]').eq(1).click({ force: true });
        expectActive(1);
        cy.get('[datatest^="tree-handle-"]').eq(1).click({ force: true });
        cy.get('[datatest="fumen-graph-container"]').should('exist');
        expectActive(1);

        // A tap on the strip selects as well (the strip cancels the browser's own click).
        cy.window().then((win) => {
            const handle = win.document.querySelectorAll('[datatest^="tree-handle-"]')[0];
            const rect = handle.getBoundingClientRect();
            const point = { x: rect.left + 12, y: rect.top + rect.height / 2 };
            const fireTouch = createTouchDispatcher(win, handle);
            fireTouch('touchstart', point);
            fireTouch('touchend', point);
        });
        expectActive(0);
        cy.get('[datatest="fumen-graph-container"]').should('exist');

        const mouse = win => (target, type, point) => target.dispatchEvent(new win.MouseEvent(type, {
            bubbles: type !== 'mouseleave',
            cancelable: true,
            clientX: point.x,
            clientY: point.y,
            button: 0,
            buttons: type === 'mouseup' || type === 'click' ? 0 : 1,
        }));
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

        // The delete icon sits inside the strip too. A press on it that travels is a drag,
        // and no click may delete afterwards - not even one that arrives before the view
        // has re-rendered into the drag state (each press below is dispatched in one go),
        // and not even when the pointer comes back to where it was pressed.
        ['released away', 'released back at the press point'].forEach((label, index) => {
            cy.window().then(async (win) => {
                const fire = mouse(win);
                const deleteIcon = win.document.querySelectorAll('[datatest^="btn-tree-node-delete-"]')[2];
                const pageLink = win.document.querySelectorAll('[datatest^="tree-page-link-"]')[2];
                // Where a wide page number reaches the icon's invisible margin, the number is on top.
                expect(deleteIcon.compareDocumentPosition(pageLink) & win.Node.DOCUMENT_POSITION_FOLLOWING)
                    .to.not.equal(0);

                const start = centerOf(deleteIcon);
                const moved = { x: start.x + 12, y: start.y };
                const release = index === 0 ? moved : start;
                fire(deleteIcon, 'mousedown', start);
                fire(win.document, 'mousemove', moved);
                fire(win.document, 'mousemove', release);
                fire(deleteIcon, 'mouseup', release);
                fire(deleteIcon, 'click', release);
                await wait(120);

                // The drag is alive; leaving the tree cancels it.
                expect(win.document.querySelector('[datatest="tree-drag-ghost"]'), label).to.not.equal(null);
                const container = win.document.querySelector('[datatest="fumen-graph-container"]');
                const rect = container.getBoundingClientRect();
                fire(container, 'mouseleave', { x: rect.left + 100, y: rect.bottom + 20 });
            });
            cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
            cy.get('[datatest^="tree-node-"]').should('have.length', 3);
        });

        // A press on the delete icon that stays put still deletes (and Undo restores it).
        cy.get('[datatest^="btn-tree-node-delete-"]').eq(2).click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get('[datatest="btn-tree-delete-undo"]').click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);

        // The page number sits inside the strip as well. Dragging from it and releasing back
        // on it ends the drag without opening the page.
        cy.window().then(async (win) => {
            const fire = mouse(win);
            const pageLink = win.document.querySelectorAll('[datatest^="tree-page-link-"]')[2];
            const start = centerOf(pageLink);

            fire(pageLink, 'mousedown', start);
            await wait(60);
            fire(win.document, 'mousemove', { x: start.x + 30, y: start.y });
            await wait(120);
            expect(win.document.querySelector('[datatest="tree-drag-ghost"]')).to.not.equal(null);

            const under = win.document.elementFromPoint(start.x, start.y);
            expect(under.closest('[datatest^="tree-page-link-"]')).to.equal(pageLink);
            fire(under, 'mousemove', start);
            await wait(60);
            fire(under, 'mouseup', start);
            fire(under, 'click', start);
        });
        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        cy.get('[datatest="fumen-graph-container"]').should('exist');
        cy.get('[datatest^="tree-page-link-"]').eq(2).contains('#3');

        // A press on the page number that travels onto an Insert button moves the node.
        cy.window().then(async (win) => {
            const fire = mouse(win);
            const pageLink = win.document.querySelectorAll('[datatest^="tree-page-link-"]')[2];
            const start = centerOf(pageLink);
            const end = centerOf(win.document.querySelectorAll('svg circle[fill="#10B981"]')[0]);

            fire(pageLink, 'mousedown', start);
            await wait(60);
            fire(win.document, 'mousemove', { x: start.x + 30, y: start.y });
            await wait(120);
            expect(win.document.querySelector('[datatest="tree-drag-ghost"]')).to.not.equal(null);
            fire(win.document.elementFromPoint(end.x, end.y), 'mousemove', end);
            await wait(120);
            fire(win.document.elementFromPoint(end.x, end.y), 'mouseup', end);
        });

        // Same result as dragging the handle: the last page moved between the first two.
        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        cy.get('[datatest="fumen-graph-container"]').should('exist');
        cy.get('[datatest^="tree-page-link-"]').eq(1).contains('#3');
        cy.get('[datatest^="tree-page-link-"]').eq(2).contains('#2');

        // A plain click on the page number still opens that page.
        cy.get('[datatest^="tree-page-link-"]').eq(1).click({ force: true });
        cy.get('[datatest="fumen-graph-container"]').should('not.exist');
    });

    it('starts moving from a node body after a long press', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildThreeNodeChain();

        cy.window().then(async (win) => {
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            const nodes = win.document.querySelectorAll('[datatest^="tree-node-"]');
            const source = nodes[2];
            const rect = source.getBoundingClientRect();
            const start = { x: rect.left + 40, y: rect.top + 60 };
            const target = win.document.elementFromPoint(start.x, start.y) || source;
            const fireTouch = createTouchDispatcher(win, target);

            fireTouch('touchstart', start);
            await wait(550);

            expect(win.document.querySelector('[datatest="tree-drag-ghost"]'))
                .to.not.equal(null);

            const insertCircle = win.document.querySelector('svg circle[fill="#10B981"]');
            const targetRect = insertCircle.getBoundingClientRect();
            const end = {
                x: targetRect.left + targetRect.width / 2,
                y: targetRect.top + targetRect.height / 2,
            };
            fireTouch('touchmove', end);
            await wait(120);
            fireTouch('touchend', end);

            // A real touch drag may synthesize a click after touchend. It must
            // not activate the source node after the drop has completed.
            source.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
        });

        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        cy.get('[datatest="fumen-graph-container"]').should('exist');
        cy.get('[datatest^="tree-node-"]').should('have.length', 3);
    });

    it('hides the source parent insert button even when the parent is branched', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        cy.get('svg circle[fill="#10B981"]').last().click({ force: true });
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);

        cy.get('[datatest^="tree-node-"]').first().then(($parent) => {
            const parentNodeId = $parent.attr('datatest').replace('tree-node-', '');
            cy.get(`[datatest="btn-tree-branch-${parentNodeId}"]`).click({ force: true });
            cy.get('[datatest^="tree-node-"]').should('have.length', 3);

            cy.window().then(async (win) => {
                const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
                const handle = win.document.querySelectorAll('[datatest^="tree-handle-"]')[2];
                const rect = handle.getBoundingClientRect();
                const start = {
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2,
                };
                const moved = { x: start.x + 30, y: start.y };
                const fireTouch = createTouchDispatcher(win, handle);

                fireTouch('touchstart', start);
                await wait(60);
                fireTouch('touchmove', moved);
                await wait(60);

                expect(win.document.querySelector(
                    `[datatest="btn-tree-insert-${parentNodeId}"]`,
                )).to.equal(null);
                expect(win.document.querySelector(
                    `[datatest="btn-tree-branch-${parentNodeId}"]`,
                )).to.not.equal(null);

                fireTouch('touchend', moved);
            });
        });
    });

    it('auto-scrolls the tree while dragging near the container edge', () => {
        cy.viewport('iphone-6');
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildWideTree();

        cy.get('[datatest="fumen-graph-container"]').should(($container) => {
            expect($container[0].scrollWidth).to.be.greaterThan($container[0].clientWidth);
        });

        cy.window().then(async (win) => {
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            const container = win.document.querySelector('[datatest="fumen-graph-container"]');
            // ノード追加直後はアクティブノードへ寄せられていることがあるので、
            // 自動スクロールの判定は左端に戻した位置を基準にする。
            container.scrollLeft = 0;
            const handle = win.document.querySelectorAll('[datatest^="tree-handle-"]')[0];
            const handleRect = handle.getBoundingClientRect();
            const start = {
                x: handleRect.left + handleRect.width / 2,
                y: handleRect.top + handleRect.height / 2,
            };
            const edge = { x: win.innerWidth - 8, y: start.y };
            const fireTouch = createTouchDispatcher(win, handle);

            const before = container.scrollLeft;
            fireTouch('touchstart', start);
            await wait(60);
            fireTouch('touchmove', { x: start.x + 30, y: start.y });
            await wait(60);
            fireTouch('touchmove', edge);
            // 自動スクロールのrAFループはCIの負荷で遅れることがあるため、固定待ちではなく
            // スクロール量が増えるまでポーリングする（touchendでループが止まるので終了前に確認）。
            for (let count = 0; count < 40 && container.scrollLeft <= before; count += 1) {
                await wait(50);
            }
            const scrolled = container.scrollLeft;
            fireTouch('touchend', edge);
            expect(scrolled).to.be.greaterThan(before);
        });
        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
    });

    it('reorders lanes by dragging a handle onto a lane guide, and keeps the order after a reload', () => {
        cy.viewport(1000, 1000);
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildForkedTree();

        findTreeNodeIdByPageNumber(2).then((mainNodeId) => {
            findTreeNodeIdByPageNumber(4).then((branchNodeId) => {
                cy.window().then(async (win) => {
                    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
                    const handle = win.document.querySelector(`[datatest="tree-handle-${branchNodeId}"]`);
                    const start = centerOf(handle);
                    const fireTouch = createTouchDispatcher(win, handle);

                    fireTouch('touchstart', start);
                    await wait(60);
                    fireTouch('touchmove', { x: start.x + 30, y: start.y });
                    await wait(120);

                    // Guides show where the branch can go; the two slots around it are not drawn.
                    expect(win.document.querySelector('[datatest="tree-lane-block"]')).to.not.equal(null);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-0"]')).to.not.equal(null);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-1"]')).to.equal(null);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-2"]')).to.equal(null);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-active"]')).to.equal(null);

                    // Upper half of the main lane: the line above it becomes the candidate.
                    const end = pointOnCard(win, mainNodeId, 0.25);
                    fireTouch('touchmove', end);
                    await wait(120);
                    expect(win.document.querySelector(
                        '[datatest="tree-lane-guide-0"] [datatest="tree-lane-guide-active"]',
                    )).to.not.equal(null);

                    fireTouch('touchend', end);
                });
            });
        });

        // The branch became the main line of #1; the old main line moved below it.
        expectTreeLanes(['#1 #2', '#3 #4']);
        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        cy.get('[datatest="tree-lane-block"]').should('not.exist');

        // No other edit happens before the reload: the autosave must hold the reordered tree.
        // The restored session reopens the Tree screen by itself.
        cy.reload();
        expectTreeLanes(['#1 #2', '#3 #4']);
    });

    it('does not reorder lanes when released on the moving lane or outside the tree', () => {
        cy.viewport(1000, 1000);
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildForkedTree();

        findTreeNodeIdByPageNumber(2).then((mainNodeId) => {
            findTreeNodeIdByPageNumber(4).then((branchNodeId) => {
                cy.window().then(async (win) => {
                    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
                    const handle = win.document.querySelector(`[datatest="tree-handle-${branchNodeId}"]`);
                    const start = centerOf(handle);
                    const fireTouch = createTouchDispatcher(win, handle);

                    // Released on its own lane
                    const ownLane = pointOnCard(win, branchNodeId, 0.4);
                    fireTouch('touchstart', start);
                    await wait(60);
                    fireTouch('touchmove', { x: start.x + 30, y: start.y });
                    await wait(60);
                    fireTouch('touchmove', ownLane);
                    await wait(120);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-active"]')).to.equal(null);
                    fireTouch('touchend', ownLane);
                    await wait(120);

                    // A candidate is showing, but the finger is lifted below the tree viewport.
                    // touchend still reaches the handle, so only the release position can tell.
                    const candidate = pointOnCard(win, mainNodeId, 0.25);
                    const container = win.document.querySelector('[datatest="fumen-graph-container"]');
                    const outside = { x: candidate.x, y: container.getBoundingClientRect().bottom + 20 };
                    fireTouch('touchstart', start);
                    await wait(60);
                    fireTouch('touchmove', { x: start.x + 30, y: start.y });
                    await wait(60);
                    fireTouch('touchmove', candidate);
                    await wait(120);
                    expect(win.document.querySelector('[datatest="tree-lane-guide-active"]')).to.not.equal(null);
                    fireTouch('touchend', outside);
                });
            });
        });

        cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
        expectTreeLanes(['#1 #2 #3', '#4']);
    });

    it('moves the main line of a fork when its handle is dragged straight down with the descendants scope', () => {
        cy.viewport(1000, 1000);
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildForkedTree();
        operations.tree.setScope('descendants');

        findTreeNodeIdByPageNumber(1).then((forkNodeId) => {
            findTreeNodeIdByPageNumber(4).then((branchNodeId) => {
                cy.window().then(async (win) => {
                    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
                    const handle = win.document.querySelector(`[datatest="tree-handle-${forkNodeId}"]`);
                    const start = centerOf(handle);
                    const fireTouch = createTouchDispatcher(win, handle);
                    // Same x as the fork's handle, which is left of the guide lines.
                    const end = { x: start.x, y: pointOnCard(win, branchNodeId, 0.75).y };

                    fireTouch('touchstart', start);
                    await wait(60);
                    fireTouch('touchmove', { x: start.x, y: start.y + 30 });
                    await wait(60);
                    fireTouch('touchmove', end);
                    await wait(120);
                    expect(win.document.querySelector(
                        '[datatest="tree-lane-guide-2"] [datatest="tree-lane-guide-active"]',
                    )).to.not.equal(null);
                    fireTouch('touchend', end);
                });
            });

            // The fork keeps its place; its two branches swapped.
            expectTreeLanes(['#1 #2', '#3 #4']);
            cy.get(`[datatest="tree-page-link-${forkNodeId}"]`).contains('#1');
        });
    });

    it('reorders lanes with the mouse, and cancels when the pointer leaves the tree', () => {
        cy.viewport(1000, 1000);
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        enterTreeGraphView();
        buildForkedTree();

        const dragBranchOverMainLane = (win, branchNodeId, mainNodeId) => {
            const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            const fire = (target, type, point) => target.dispatchEvent(new win.MouseEvent(type, {
                bubbles: type !== 'mouseleave',
                cancelable: true,
                clientX: point.x,
                clientY: point.y,
                button: 0,
                buttons: type === 'mouseup' ? 0 : 1,
            }));
            const handle = win.document.querySelector(`[datatest="tree-handle-${branchNodeId}"]`);
            const start = centerOf(handle);
            const end = pointOnCard(win, mainNodeId, 0.25);

            return (async () => {
                fire(handle, 'mousedown', start);
                await wait(60);
                fire(win.document, 'mousemove', { x: start.x + 30, y: start.y });
                await wait(120);
                fire(win.document.elementFromPoint(end.x, end.y), 'mousemove', end);
                await wait(120);
                expect(win.document.querySelector('[datatest="tree-lane-guide-active"]')).to.not.equal(null);
                return { fire, end };
            })();
        };

        findTreeNodeIdByPageNumber(2).then((mainNodeId) => {
            findTreeNodeIdByPageNumber(4).then((branchNodeId) => {
                cy.window().then(async (win) => {
                    const { fire } = await dragBranchOverMainLane(win, branchNodeId, mainNodeId);
                    const container = win.document.querySelector('[datatest="fumen-graph-container"]');
                    const rect = container.getBoundingClientRect();
                    fire(container, 'mouseleave', { x: rect.left + 100, y: rect.bottom + 20 });
                });
                cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
                expectTreeLanes(['#1 #2 #3', '#4']);

                cy.window().then(async (win) => {
                    const { fire, end } = await dragBranchOverMainLane(win, branchNodeId, mainNodeId);
                    fire(win.document.elementFromPoint(end.x, end.y), 'mouseup', end);
                });
                cy.get('[datatest="tree-drag-ghost"]').should('not.exist');
                expectTreeLanes(['#1 #2', '#3 #4']);
            });
        });
    });

    it('toggles back and forth between editor and list view from the same corner button', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        cy.get(datatest('tools')).should('exist');
        operations.editView.select('list');
        cy.get(datatest('list-view-tools')).should('exist');
        operations.editView.select('field');
        cy.get(datatest('tools')).should('exist');
    });

    it('opens UTIL without leaving list or tree view', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        operations.editView.select('list');
        cy.get(datatest('list-view-tools')).find(datatest('btn-utils-mode')).click();
        cy.get(datatest('list-view-tools')).should('exist');
        cy.get(datatest('overlay-utils')).should('be.visible')
            .find(datatest('btn-slide-mode')).should('not.exist');
        cy.get(datatest('overlay-utils')).find(datatest('btn-comment-mode')).should('not.exist');
        cy.get(datatest('overlay-utils'))
            .find(datatest('btn-inspector-close')).click();
        cy.get(datatest('overlay-utils')).should('not.exist');

        operations.tree.enable();
        cy.get(datatest('list-view-tools')).find(datatest('btn-utils-mode')).should('be.visible').click();
        cy.get(datatest('list-view-tools')).should('exist');
        cy.get(datatest('fumen-graph-container')).should('exist');

        cy.get(datatest('overlay-utils')).should('be.visible')
            .find(datatest('btn-slide-mode')).should('not.exist');
        cy.get(datatest('overlay-utils')).find(datatest('btn-comment-mode')).should('not.exist');
        cy.get(datatest('overlay-utils'))
            .find(datatest('btn-replace')).should('be.visible').click();
        cy.get(datatest('mdl-list-view-replace')).should('be.visible')
            .find(datatest('btn-cancel')).click();
        cy.get(datatest('mdl-list-view-replace')).should('not.exist');
    });

    it('allows undo immediately after switching to list view, with no post-transition lock', () => {
        visit({ mode: 'edit', fumen: 'v115@vhAAgH', lng: 'en' });

        cy.get(datatest('btn-insert-page')).click();
        operations.editView.select('list');
        cy.get(datatest('btn-undo')).click();
        operations.editView.select('field');
        cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', '1 / 1');
    });
});
