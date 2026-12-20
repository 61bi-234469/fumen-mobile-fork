import { datatest, emptyPagesFumen, visit } from '../support/common';
import { operations } from '../support/operations';

// 主系列 1-2-3-4-5 と、2 ページ目から分かれる 6-7 の枝を持つ Tree（#TREE= 埋め込み）。末端は 2 つ
const branchedTreeFumen = 'v115@bhzhPeAgWWBFLLwCSIMSAT2J8DJzF7BTPvtCXPvtCX?1bxEBNv3B32bxEFNvtCXIF7BZz93D3GF7BRz9tEXIF7BVDw?3BXJaxEVN/3D3NaxEZdRxDlcJSAT2AAARhTpFeTaPeAgHHh?zwFezSZeAgH9gjlFeTLjeAgHzgj0FejWteAgHpgT4FejH3e?AgHfgDtFezDBfAgH';

// Tree 付きの譜面は既定で編集用 Tree に開くので、Reader に留まる設定で開く
const visitTreeInReader = (options = {}) => visit({
    fumen: branchedTreeFumen,
    userSettings: { openTreeScreenOnTreeData: false },
    ...options,
});

const expectPages = (text) => {
    cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', text);
};

const nodeForPage = page => `${datatest('reader-browse-tree')} [aria-label="Open page ${page}"]`;

const pressKey = (code, key) => {
    cy.get('body').trigger('keydown', { code, key }).trigger('keyup', { code, key });
};

describe('Reader list and tree views', () => {
    it('puts the Field / List / Tree tabs at the left of the toolbar and floats the pencil', () => {
        visitTreeInReader();

        // スマホ幅ではタブではなく、List へ移るボタンひとつがツールバーの左端に入る。横長で読み上げ名に件数が残る
        cy.get(datatest('tools')).find(datatest('reader-view-tabs')).should('be.visible');
        cy.get(datatest('btn-reader-view-list')).should('not.exist');
        operations.readerView.expectSelected('field');
        cy.get(datatest('reader-view-tabs-single')).should('contain.text', 'List')
            .and('have.attr', 'data-view', 'list');
        cy.get(datatest('reader-view-tabs-single')).should('have.attr', 'aria-label').and('contain', '7');
        cy.get(datatest('reader-view-tabs-single')).should(($button) => {
            const rect = $button[0].getBoundingClientRect();
            expect(rect.width).to.be.greaterThan(rect.height);
        });

        // 押すと Reader の List、List 表示中は盤面へ戻るボタンになる。長押しで Tree
        cy.get(datatest('reader-view-tabs-single')).click();
        operations.readerView.expectSelected('list');
        cy.get(datatest('reader-browse-list')).should('be.visible');
        cy.get(datatest('reader-view-tabs-single')).should('contain.text', 'Field');
        operations.editView.longPressSingle('reader-view-tabs');
        operations.readerView.expectSelected('tree');
        cy.get(datatest('reader-browse-tree')).should('be.visible');
        cy.get(datatest('reader-view-tabs-single')).click();
        operations.readerView.expectSelected('field');
        // 再生ボタンは中央の先頭、編集ボタンはツールバーではなく表示エリアの右下
        cy.get(datatest('tools')).find(datatest('btn-play-anime')).should('be.visible');
        cy.get(datatest('tools')).find(datatest('btn-writable-in-reader')).should('not.exist');
        cy.get(datatest('btn-writable-in-reader')).should('be.visible').then(($edit) => {
            cy.get(datatest('text-comment')).then(($comment) => {
                const edit = $edit[0].getBoundingClientRect();
                expect(edit.bottom).to.be.at.most($comment[0].getBoundingClientRect().top);
                expect(edit.right).to.be.greaterThan($edit[0].ownerDocument.documentElement.clientWidth - 20);
            });
        });

        // 広い画面ではラベルと件数が付く
        cy.viewport(1280, 800);
        cy.get(datatest('btn-reader-view-list')).should('contain.text', 'List').and('contain.text', '7');
        cy.get(datatest('btn-reader-view-tree')).should('contain.text', 'Tree').and('contain.text', '2');
        // 編集ボタンはどの幅でも文字のない丸いボタン（List / Tree の横長の Undo / Redo と見分ける）
        cy.get(datatest('btn-writable-in-reader')).should(($edit) => {
            const rect = $edit[0].getBoundingClientRect();
            expect(rect.width).to.equal(rect.height);
            expect(getComputedStyle($edit[0]).borderRadius).to.equal('50%');
            expect($edit.text().trim()).to.equal('mode_edit');
        });
    });

    it('List is read-only and a card returns to the field on that page', () => {
        visitTreeInReader();

        operations.readerView.select('list');
        cy.get(datatest('reader-browse-list')).should('be.visible');
        cy.get(datatest('reader-browse-readonly')).should('contain.text', 'Read-only');
        cy.get(datatest('reader-browse-list')).find('textarea').should('not.exist');
        cy.get(datatest('reader-browse-list')).find('[draggable="true"]').should('not.exist');
        cy.get(datatest('btn-list-view-import')).should('not.exist');
        cy.get(datatest('btn-list-view-export')).should('not.exist');
        // 一覧を出している間はページ表示から帯を開けない
        cy.get(datatest('text-pages')).should('not.have.attr', 'role');
        // 最後の行は右下に浮かぶ編集ボタンの上までスクロールできる
        cy.get(datatest('reader-browse-list')).scrollTo('bottom', { ensureScrollable: false });
        cy.get(datatest('list-view-item-6')).then(($last) => {
            cy.get(datatest('btn-writable-in-reader')).should(($edit) => {
                expect($last[0].getBoundingClientRect().bottom)
                    .to.be.at.most($edit[0].getBoundingClientRect().top);
            });
        });

        cy.get(datatest('list-view-item-4')).click();
        operations.readerView.expectSelected('field');
        cy.get(datatest('reader-browse-list')).should('not.exist');
        expectPages('5 / 7');
    });

    it('Tree is read-only and a node returns to the field on that page', () => {
        visitTreeInReader();

        operations.readerView.select('tree');
        cy.get(datatest('reader-browse-tree')).should('be.visible');
        cy.get(datatest('fumen-graph-container')).should('not.exist');
        cy.get(`${datatest('reader-browse-tree')} [datatest^="btn-tree-"]`).should('not.exist');
        cy.get(`${datatest('reader-browse-tree')} [datatest^="tree-handle-"]`).should('not.exist');
        cy.get(datatest('reader-browse-tree')).find('textarea').should('not.exist');

        cy.get(nodeForPage(7)).click({ force: true });
        operations.readerView.expectSelected('field');
        expectPages('7 / 7');
    });

    it('PC wide screens put the tabs in the toolbar and show only the list or tree', () => {
        cy.viewport(1280, 800);
        visitTreeInReader({ mobile: false });

        cy.get(datatest('tools')).find(datatest('reader-view-tabs')).should('be.visible');

        // 盤面とは並べず、Tree が画面の幅いっぱいに出る
        operations.readerView.select('tree');
        cy.get(datatest('reader-browse-panel')).should('be.visible').invoke('outerWidth').should('eq', 1280);
        cy.get('#field-top').should('not.be.visible');

        cy.get(nodeForPage(3)).click({ force: true });
        expectPages('3 / 7');
        operations.readerView.expectSelected('field');
        cy.get(datatest('reader-browse-panel')).should('not.exist');
        cy.get('#field-top').should('be.visible');
    });

    it('has no Tree tab without tree data and never creates a tree from a shortcut', () => {
        visit({ fumen: emptyPagesFumen(3) });

        // スマホ幅のボタンひとつは、長押ししても Tree へ移らない
        cy.get(datatest('reader-view-tabs-single')).should('have.attr', 'data-view', 'list');
        operations.editView.longPressSingle('reader-view-tabs');
        operations.readerView.expectSelected('field');

        cy.viewport(1280, 800);
        cy.get(datatest('btn-reader-view-list')).should('be.visible');
        cy.get(datatest('btn-reader-view-tree')).should('not.exist');
        cy.viewport(375, 667);

        pressKey('KeyT', 't');
        cy.get('.toast').should('contain.text', 'no Tree data');
        cy.get(datatest('reader-browse-tree')).should('not.exist');
        cy.get(datatest('btn-reader-view-tree')).should('not.exist');
        operations.readerView.expectSelected('field');
    });

    it('shows no tabs for a single-page fumen', () => {
        visit({ fumen: emptyPagesFumen(1) });

        cy.get(datatest('tools')).should('be.visible');
        cy.get(datatest('reader-view-tabs')).should('not.exist');
    });

    it('the pencil edits what is shown: List opens the editing list', () => {
        visitTreeInReader();

        operations.readerView.select('list');
        operations.readerView.edit();

        cy.get(datatest('list-view-tools')).should('be.visible');
        cy.get(datatest('list-view-item-0')).find('textarea').should('exist');
        operations.editView.expectSelected('list');

        // ⋮ の Reader で戻ると、List のまま開く
        operations.menu.open();
        cy.get(datatest('btn-readonly')).click();
        operations.readerView.expectSelected('list');
        cy.get(datatest('reader-browse-list')).should('be.visible');
    });

    it('follows playback and page shortcuts, and Escape returns to the field', () => {
        visit({ fumen: emptyPagesFumen(6) });

        operations.readerView.select('list');
        cy.get(datatest('list-view-item-0')).should('have.attr', 'aria-current', 'page');

        pressKey('Digit2', '2');
        cy.get(datatest('list-view-item-1')).should('have.attr', 'aria-current', 'page');

        cy.get(datatest('btn-play-anime')).click();
        cy.get(datatest('list-view-item-2')).should('have.attr', 'aria-current', 'page');
        cy.get(datatest('btn-play-anime')).click();

        pressKey('Escape', 'Escape');
        operations.readerView.expectSelected('field');
        cy.get(datatest('reader-browse-list')).should('not.exist');
    });

    it('disables Thumbnails in the Menu while a list is shown', () => {
        visit({ fumen: emptyPagesFumen(3) });

        operations.readerView.select('list');
        cy.get(datatest('btn-open-menu')).click();
        cy.get(datatest('btn-page-strip')).should('have.class', 'disabled');
    });
});
