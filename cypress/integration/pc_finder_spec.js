import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

// Four bottom rows filled except for the two leftmost columns: two pieces (OO, II or L and J) clear them.
// QUIZ_FUMEN carries the queue `#Q=[](O)O` in its comment, PLAIN_FUMEN has no comment.
const QUIZ_FUMEN = 'v115@/gH8BeH8BeH8BeH8JeAgWVAFLDmClcJSAVDEHBEooRBPoAVBvAAAA';
const PLAIN_FUMEN = 'v115@/gH8BeH8BeH8BeH8JeAgH';
// Three rows with a T-spin double slot under an overhang at column 1 and four cells for an I above it.
// The comment carries the queue `#Q=[](T)I`.
const TSD_FUMEN = 'v115@HhB8DeE8CeH8AeG8JeAgWVAFLDmClcJSAVDEHBEooRBUoAVBpAAAA';

const expectPages = (text) => {
    cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', text);
};

const readFumen = (store) => {
    operations.menu.copyToClipboard();
    cy.get(datatest('copied-fumen-data')).invoke('attr', 'data').then((value) => {
        store.value = value;
    });
};

const enableTreeMode = () => {
    cy.get(datatest('btn-list-view')).click();
    cy.get('[title="Enable tree mode"]').click();
    cy.get(datatest('btn-back-to-editor')).click();
};

const countTreeNodes = (store) => {
    cy.get(datatest('btn-list-view')).click();
    cy.get('[title="Show pages in tree view"]').click();
    cy.get('[datatest^="tree-node-"]').then(($nodes) => {
        store.value = $nodes.length;
    });
    cy.get(datatest('btn-back-to-editor')).click();
};

describe('PC finder', () => {
    it('finds a perfect clear from the page queue, imports it and undoes the import in one step', () => {
        // The default viewport (375x667) is the portrait phone layout the design asks for
        visit({ mode: 'edit', fumen: QUIZ_FUMEN });
        expectPages('1 / 1');

        operations.mode.utils.openPcFinder();
        cy.get(datatest('pc-finder-hint')).should('contain.text', 'Pieces needed: 2');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');
        cy.get(datatest('pc-finder-progress')).should('contain.text', 'Success 1');
        cy.get(datatest('pc-finder-list-status')).should('have.attr', 'data-list', 'complete');

        operations.pcFinder.selectSolution(0);
        cy.get(datatest('pc-finder-solution-detail')).should('be.visible');
        operations.pcFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 1 solution(s).');
        expectPages('2 / 3');

        operations.mode.tools.undo();
        expectPages('1 / 1');
        operations.mode.tools.redo();
        expectPages('2 / 3');
    });

    it('removes a floating PIECE mino on import, and one undo brings it back', () => {
        const withPiece = {};
        const afterUndo = {};

        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        readFumen(withPiece);

        operations.mode.utils.openPcFinder({ home: false });
        cy.get(datatest('mdl-pc-finder')).should('contain.text', 'Importing removes the piece shown on this page.');
        operations.pcFinder.setQueue('OO');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        operations.pcFinder.selectSolution(0);
        operations.pcFinder.importSelected();
        expectPages('2 / 3');

        operations.mode.tools.undo();
        expectPages('1 / 1');
        readFumen(afterUndo);
        cy.then(() => {
            expect(afterUndo.value).to.eq(withPiece.value);
        });

        // The search only read the page; the import is what removed the piece
        operations.mode.tools.redo();
        operations.mode.tools.backPage();
        expectPages('1 / 3');
        readFumen(afterUndo);
        cy.then(() => {
            expect(afterUndo.value).not.to.eq(withPiece.value);
        });
    });

    it('imports two solutions as two branches under the origin in Tree mode', () => {
        const before = {};
        const after = {};

        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        enableTreeMode();
        countTreeNodes(before);

        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('LJ');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-list-status')).should('contain.text', 'all 2');
        operations.pcFinder.selectSolution(0);
        operations.pcFinder.selectSolution(1);
        cy.get(datatest('btn-pc-finder-import')).should('contain.text', 'Import (2)');
        operations.pcFinder.importSelected();
        expectPages('2 / 5');

        countTreeNodes(after);
        cy.then(() => {
            expect(after.value).to.eq(before.value + 4);
        });

        operations.mode.tools.undo();
        expectPages('1 / 1');
        countTreeNodes(after);
        cy.then(() => {
            expect(after.value).to.eq(before.value);
        });
    });

    it('reports a queue that cannot clear and keeps the import button disabled', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('TT');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();

        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'impossible')
            .and('contain.text', 'PC impossible');
        cy.get('[datatest^="pc-finder-solution-"]').should('not.exist');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
    });

    it('cannot run under Classic and leads to the settings', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.menu.setRotationSystem('classic');

        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('OO');
        cy.get(datatest('pc-finder-blocked')).should('contain.text', 'needs SRS or SRS+');
        cy.get(datatest('btn-pc-finder-run')).should('have.attr', 'aria-disabled', 'true');

        cy.get(datatest('btn-pc-finder-open-settings')).click();
        cy.get(datatest('mdl-pc-finder')).should('not.exist');
        cy.get(datatest('mdl-user-settings')).should('be.visible');
    });

    it('asks before a large search, keeps it running while closed, and keeps a partial result on stop', () => {
        visit({ mode: 'edit' });
        operations.mode.utils.openPcFinder();
        // Empty board, 4 lines: 10 pieces with Hold, 5,040 x 6 queues. Heavy enough to still be
        // running after the modal is closed and opened again
        operations.pcFinder.setQueue('*p7,[IOT]p3');
        cy.get(datatest('pc-finder-hint')).should('contain.text', '30,240');

        operations.pcFinder.run();
        cy.get(datatest('pc-finder-warning')).should('contain.text', '30,240');
        cy.get(datatest('btn-pc-finder-warning-cancel')).click();
        cy.get(datatest('pc-finder-warning')).should('not.exist');
        cy.get(datatest('pc-finder-status')).should('not.exist');

        operations.pcFinder.run();
        cy.get(datatest('btn-pc-finder-warning-continue')).click();
        cy.get(datatest('pc-finder-status')).should('have.attr', 'data-status', 'running');

        operations.pcFinder.close();
        operations.mode.utils.openPcFinder();
        cy.get(datatest('pc-finder-progress')).should('contain.text', '/ 30,240 queues');

        operations.pcFinder.stop();
        cy.get(datatest('pc-finder-status')).should('have.attr', 'data-status', 'cancelled')
            .and('contain.text', 'partial result');
        cy.get(datatest('btn-pc-finder-run')).should('have.attr', 'aria-disabled', 'false');
    });

    it('finds a T-spin perfect clear, and INPUT counts the imported T as a TSD', () => {
        visit({ mode: 'edit', fumen: TSD_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setLines(3);
        operations.pcFinder.setCondition('tspin');
        // A conditional search has its own time limit and says it is slower
        cy.get(datatest('select-pc-finder-time-limit')).should('have.value', '180');
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-error', '');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-result-condition')).should('contain.text', 'T-Spin');
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');

        operations.pcFinder.selectSolution(0);
        cy.get(datatest('pc-finder-solution-detail')).should('contain.text', 'T(TSD)');
        operations.pcFinder.importSelected();
        expectPages('2 / 3');
        // The rotation that made the spin is written in front of the queue, so the page is not a quiz
        cy.get(datatest('text-comment')).should('have.value', 'inputRotation=cw:0 | #Q=[](T)I');

        operations.mode.tools.nextPage();
        expectPages('3 / 3');
        operations.mode.piece.open();
        operations.mode.piece.layout('play');
        cy.get(datatest('input-stats-action')).should('have.attr', 'data-spin', 'full')
            .and('have.attr', 'data-lines', '2');
        cy.get(datatest('input-stats-b2b')).should('have.attr', 'data-active', 'true');
    });

    it('offers only the conditions the settings allow and tells the plain verdict apart', () => {
        visit({ mode: 'edit', fumen: TSD_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setLines(3);
        // All-Spin needs SRS+, and spins need soft drop. The reasons show before any condition is picked
        cy.get(`${datatest('select-pc-finder-condition')} option[value="allspin"]`).should('be.disabled');
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-unavailable', 'conditionNeedsSrsPlus')
            .and('contain.text', 'All-Spin is only available with SRS+.');
        cy.get(datatest('segment-pc-finder-drop-hard')).click();
        cy.get(`${datatest('select-pc-finder-condition')} option[value="tspin"]`).should('be.disabled');
        cy.get(datatest('pc-finder-condition-note'))
            .should('have.attr', 'data-unavailable', 'conditionNeedsSoftDrop conditionNeedsSrsPlus');
        cy.get(`${datatest('select-pc-finder-condition')} option[value="quad"]`).should('not.be.disabled');
        cy.get(datatest('segment-pc-finder-drop-soft')).click();
        operations.pcFinder.setCondition('tspin');
        cy.get(datatest('segment-pc-finder-drop-hard')).click();
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-error', 'conditionNeedsSoftDrop');
        cy.get(datatest('btn-pc-finder-run')).should('have.attr', 'aria-disabled', 'true');

        // Three lines leave no room for a quad: the queue clears, but not with the condition
        cy.get(datatest('segment-pc-finder-drop-soft')).click();
        operations.pcFinder.setCondition('quad');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'conditionUnmet');
        cy.get(datatest('pc-finder-pc-rate')).should('contain.text', 'PC possible');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
    });
});
