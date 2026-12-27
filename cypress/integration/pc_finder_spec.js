import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

// Four bottom rows filled except for the two leftmost columns: two pieces (OO, II or L and J) clear them.
// QUIZ_FUMEN carries the queue `#Q=[](O)O` in its comment, PLAIN_FUMEN has no comment.
const QUIZ_FUMEN = 'v115@/gH8BeH8BeH8BeH8JeAgWVAFLDmClcJSAVDEHBEooRBPoAVBvAAAA';
const PLAIN_FUMEN = 'v115@/gH8BeH8BeH8BeH8JeAgH';
// Ten rows filled except for the two rightmost columns: five O pieces clear them.
const TEN_ROWS_FUMEN = 'v115@BgH8BeH8BeH8BeH8BeH8BeH8BeH8BeH8BeH8BeH8Le?AgH';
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
    operations.editView.select('list');
    operations.tree.enableInList();
    operations.editView.select('field');
};

const countTreeNodes = (store) => {
    operations.editView.select('list');
    operations.tree.showTree();
    cy.get('[datatest^="tree-node-"]').then(($nodes) => {
        store.value = $nodes.length;
    });
    operations.editView.select('field');
};

describe('PC finder', () => {
    it('finds a perfect clear from the page queue, imports it and undoes the import in one step', () => {
        // The default viewport (375x667) is the portrait phone layout the design asks for
        visit({ mode: 'edit', fumen: QUIZ_FUMEN });
        expectPages('1 / 1');

        operations.mode.utils.openPcFinder();
        // The comment queue is loaded into the slots on opening
        cy.get(datatest('select-pc-finder-queue-format')).should('have.value', 'slots');
        cy.get(datatest('input-pc-finder-queue-current')).should('have.value', 'O');
        cy.get(datatest('input-pc-finder-queue-next')).should('have.value', 'O');
        cy.get(datatest('input-pc-finder-queue-hold')).should('have.value', '');
        cy.get(datatest('pc-finder-hint')).should('contain.text', 'Pieces needed: 2');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');
        cy.get(datatest('pc-finder-progress')).should('be.visible').and('contain.text', 'Success 1');
        cy.get(datatest('pc-finder-status')).should('be.visible');
        cy.get(datatest('mdl-pc-finder')).find('details').should('not.have.attr', 'open');
        cy.get(datatest('pc-finder-list-status')).should('have.attr', 'data-list', 'complete');

        // Every result is imported by default, without a checkbox on the cards; picking them one by one
        // starts from none, and clicking a card only previews it
        operations.pcFinder.previewSolution(0);
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('btn-pc-finder-select-mode-all')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('checkbox-pc-finder-solution-0')).should('not.exist');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'false');
        operations.pcFinder.selectIndividually();
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'false');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
        operations.pcFinder.selectSolution(0);
        // Default import is result-only (1 completed-diagram page per solution); the options start folded
        cy.get(datatest('checkbox-pc-finder-include-steps')).should('not.exist');
        operations.pcFinder.openImportOptions();
        cy.get(datatest('checkbox-pc-finder-include-steps')).should('not.be.checked');
        operations.pcFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 1 solution(s).');
        expectPages('2 / 2');

        operations.mode.tools.undo();
        expectPages('1 / 1');
        operations.mode.tools.redo();
        expectPages('2 / 2');
    });

    it('searches ten lines, imports the solution and undoes the import', () => {
        visit({ mode: 'edit', fumen: TEN_ROWS_FUMEN });
        expectPages('1 / 1');

        operations.mode.utils.openPcFinder();
        operations.pcFinder.setLines(10);
        operations.pcFinder.setQueue('OOOOO');
        cy.get(datatest('pc-finder-hint')).should('contain.text', 'Pieces needed: 5');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');
        cy.get(datatest('pc-finder-progress')).should('contain.text', 'Success 1');
        cy.get(datatest('pc-finder-list-status')).should('have.attr', 'data-list', 'complete');

        operations.pcFinder.selectSolution(0);
        operations.pcFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 1 solution(s).');
        expectPages('2 / 2');

        operations.mode.tools.undo();
        expectPages('1 / 1');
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
        expectPages('2 / 2');

        operations.mode.tools.undo();
        expectPages('1 / 1');
        readFumen(afterUndo);
        cy.then(() => {
            expect(afterUndo.value).to.eq(withPiece.value);
        });

        // The search only read the page; the import is what removed the piece
        operations.mode.tools.redo();
        operations.mode.tools.backPage();
        expectPages('1 / 2');
        readFumen(afterUndo);
        cy.then(() => {
            expect(afterUndo.value).not.to.eq(withPiece.value);
        });
    });

    it('imports every solution by default in Tree mode', () => {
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
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('pc-finder-solution-1')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('btn-pc-finder-import')).should('contain.text', 'Import (2)');
        operations.pcFinder.importSelected();
        expectPages('2 / 3');

        countTreeNodes(after);
        cy.then(() => {
            expect(after.value).to.eq(before.value + 2);
        });

        operations.mode.tools.undo();
        expectPages('1 / 1');
        countTreeNodes(after);
        cy.then(() => {
            expect(after.value).to.eq(before.value);
        });
    });

    it('offers the minimal filter only after opting in for a pattern', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('LJ');
        cy.get(datatest('switch-pc-finder-minimal')).should('not.exist');
        operations.pcFinder.setQueue('[OLJ]p2');
        cy.get(datatest('switch-pc-finder-minimal')).should('not.be.checked');
        operations.pcFinder.enableMinimal();
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        // A search for the minimal set opens on it
        cy.get(datatest('btn-pc-finder-filter-minimal')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('pc-finder-minimal-note')).should('have.attr', 'data-optimal', 'true');
        cy.get(datatest('btn-pc-finder-filter-minimal')).click();
        cy.get(datatest('pc-finder-minimal-note')).should('not.exist');
    });

    it('imports result-only solutions to the right on the same lane in Tree mode unless branches are chosen', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        enableTreeMode();

        operations.mode.utils.openPcFinder();
        // [OLJ]p2 has 6 queues (LJ and JL clear -> 2/6 = 33.33% per solution)
        operations.pcFinder.setQueue('[OLJ]p2');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();

        // The branches option is available only for result-only imports and hides when steps are included
        cy.get(datatest('btn-pc-finder-filter-minimal')).should('not.exist');
        operations.pcFinder.openImportOptions();
        cy.get(datatest('checkbox-pc-finder-as-branches')).should('exist').and('not.be.checked');
        // Verify custom checkbox label does not pick up Materialize's 35px pseudo-checkbox padding
        cy.get(datatest('checkbox-pc-finder-include-steps'))
            .closest('label')
            .find('span')
            .last()
            .should('have.css', 'padding-left', '0px');
        operations.pcFinder.setIncludeSteps(true);
        cy.get(datatest('checkbox-pc-finder-as-branches')).should('not.exist');
        operations.pcFinder.setIncludeSteps(false);
        cy.get(datatest('checkbox-pc-finder-as-branches')).should('not.be.checked');

        operations.pcFinder.importSelected();
        expectPages('2 / 3');
        // Result-only page carries concise PC % comment from pattern search
        cy.get(datatest('text-comment')).should('have.value', 'PC 33.33%');
        operations.mode.tools.nextPage();
        expectPages('3 / 3');
        cy.get(datatest('text-comment')).should('have.value', 'PC 33.33%');

        // All 3 nodes (origin + 2 solutions) must share the same Y lane with strictly increasing X
        operations.editView.select('list');
        operations.tree.showTree();
        cy.get('[datatest^="tree-node-"]').should('have.length', 3).then(($nodes) => {
            const coords = Array.from($nodes).map((el) => {
                const match = (el.getAttribute('transform') || '').match(/translate\(([-\d.]+),\s*([-\d.]+)\)/);
                return { x: Number(match[1]), y: Number(match[2]) };
            });
            expect(coords[0].y).to.eq(coords[1].y);
            expect(coords[1].y).to.eq(coords[2].y);
            expect(coords[0].x).to.be.lessThan(coords[1].x);
            expect(coords[1].x).to.be.lessThan(coords[2].x);
        });
        operations.editView.select('field');

        operations.mode.tools.undo();
        expectPages('1 / 1');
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
        operations.pcFinder.setQueue('');
        operations.pcFinder.setLines(3);
        operations.pcFinder.setCondition('tspin');
        // A conditional search has its own time limit shown in the summary and expanded Limits section
        cy.get(datatest('btn-pc-finder-advanced-toggle')).should('contain.text', '180 s');
        operations.pcFinder.toggleAdvanced();
        cy.get(datatest('select-pc-finder-time-limit')).should('have.value', '180');
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-error', '');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-result-condition')).should('contain.text', 'T-Spin');
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');

        operations.pcFinder.previewSolution(0);
        cy.get(datatest('pc-finder-solution-detail')).should('contain.text', 'T(TSD)');
        operations.pcFinder.selectSolution(0);
        // Opt into intermediate steps so INPUT can count the TSD step-by-step
        operations.pcFinder.setIncludeSteps(true);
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
        operations.pcFinder.setQueue('');
        operations.pcFinder.setLines(3);
        // Spins need soft drop. The reason shows before any condition is picked
        cy.get(`${datatest('select-pc-finder-condition')} option[value="allspin"]`).should('not.exist');
        cy.get(`${datatest('select-pc-finder-condition')} option[value="tspin"]`).should('not.be.disabled');
        operations.pcFinder.setHardDropOnly(true);
        cy.get(`${datatest('select-pc-finder-condition')} option[value="tspin"]`).should('be.disabled');
        cy.get(datatest('pc-finder-condition-note'))
            .should('have.attr', 'data-unavailable', 'conditionNeedsSoftDrop')
            .and('contain.text', 'With Hard drop only, no T-Spin can happen');
        cy.get(`${datatest('select-pc-finder-condition')} option[value="quad"]`).should('not.be.disabled');
        operations.pcFinder.setHardDropOnly(false);
        operations.pcFinder.setCondition('tspin');
        operations.pcFinder.setHardDropOnly(true);
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-error', 'conditionNeedsSoftDrop');
        cy.get(datatest('btn-pc-finder-run')).should('have.attr', 'aria-disabled', 'true');

        // Three lines leave no room for a quad: the queue clears, but not with the condition
        operations.pcFinder.setHardDropOnly(false);
        operations.pcFinder.setCondition('quad');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'conditionUnmet');
        cy.get(datatest('pc-finder-pc-rate')).should('contain.text', 'PC possible');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
    });

    it('switches the queue between Slots, Quiz and Pattern, each keeping its own text', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.utils.openPcFinder();
        cy.get(datatest('select-pc-finder-queue-format')).should('have.value', 'pattern');
        cy.get(datatest('input-pc-finder-queue')).should('have.value', '*p7');

        // Slots carry their own hold, so the HOLD option is hidden
        cy.get(datatest('select-pc-finder-queue-format')).select('slots');
        cy.get(datatest('select-pc-finder-hold-piece')).should('not.exist');
        cy.get(datatest('input-pc-finder-queue-hold')).click();
        cy.get(datatest('btn-pc-finder-queue-add-T')).click();
        cy.get(datatest('input-pc-finder-queue-next')).click();
        cy.get(datatest('btn-pc-finder-queue-add-I')).click();
        cy.get(datatest('btn-pc-finder-queue-add-O')).click();
        cy.get(datatest('input-pc-finder-queue-hold')).should('have.value', 'T');
        cy.get(datatest('input-pc-finder-queue-next')).should('have.value', 'IO');

        // Quiz shows the same queue; the pattern is kept apart
        cy.get(datatest('select-pc-finder-queue-format')).select('quiz');
        cy.get(datatest('input-pc-finder-quiz')).should('have.value', '#Q=[T]()IO');
        cy.get(datatest('select-pc-finder-queue-format')).select('pattern');
        cy.get(datatest('input-pc-finder-queue')).should('have.value', '*p7');
        cy.get(datatest('select-pc-finder-hold-piece')).should('exist');
    });

    it('saves conditions as presets, applies them after a reload and deletes them', () => {
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('LJ');
        operations.pcFinder.savePreset();
        operations.pcFinder.setQueue('[OI]p2,*p1');
        operations.pcFinder.setCondition('tspin');
        operations.pcFinder.setHardDropOnly(false);
        operations.pcFinder.savePreset();
        cy.get(datatest('btn-pc-finder-saved-preset-1')).should('have.attr', 'aria-pressed', 'true')
            .and('contain.text', '[OI]p2,*p1').and('contain.text', 'T-Spin');

        // Conditions that can never run cannot be saved
        operations.pcFinder.setQueue('*p9');
        cy.get(datatest('btn-pc-finder-preset-save')).should('be.disabled');

        visit({ mode: 'edit', fumen: PLAIN_FUMEN, reload: true });
        operations.mode.utils.openPcFinder();
        cy.get(datatest('pc-finder-presets')).should('have.attr', 'data-count', '2');
        operations.pcFinder.applyPreset(0);
        cy.get(datatest('input-pc-finder-queue')).should('have.value', 'LJ');
        cy.get(datatest('select-pc-finder-condition')).should('have.value', 'none');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('pc-finder-rate')).should('have.attr', 'data-rate', 'possible');

        operations.pcFinder.toggleSetup();
        operations.pcFinder.togglePresetEdit();
        cy.get(datatest('btn-pc-finder-saved-preset-0')).should('contain.text', 'LJ').click();
        cy.get(datatest('pc-finder-presets')).should('have.attr', 'data-count', '1');
        cy.get(datatest('btn-pc-finder-saved-preset-0')).should('contain.text', '[OI]p2,*p1').click();
        cy.get(datatest('pc-finder-presets')).should('have.attr', 'data-count', '0');
        cy.get(datatest('btn-pc-finder-preset-edit')).should('not.exist');
        // Deleting applied nothing
        cy.get(datatest('input-pc-finder-queue')).should('have.value', 'LJ');
    });

    ['ja', 'en'].forEach(lng => it(`groups the ${lng} footer at the right end, led by the search button`, () => {
        cy.viewport(320, 640);
        visit({ lng, mode: 'edit' });
        operations.mode.utils.openPcFinder();
        const expectFooter = names => cy.get('.solver-modal .modal-footer').should(([footer]) => {
            const buttons = Array.from(footer.querySelectorAll('a, button'));
            expect(buttons.map(button => button.getAttribute('datatest'))).to.deep.equal(names);
            const rects = buttons.map(button => button.getBoundingClientRect());
            expect(footer.getBoundingClientRect().right - rects[rects.length - 1].right).to.be.at.most(8);
            rects.slice(1).forEach((rect, i) => expect(rect.left - rects[i].right).to.be.within(0, 8));
            // Neither cut off nor wrapped onto a hidden second line
            buttons.forEach((button) => {
                expect(button.scrollWidth).to.be.at.most(button.clientWidth);
                expect(button.scrollHeight).to.be.at.most(button.clientHeight);
            });
        });
        expectFooter(['btn-pc-finder-close', 'btn-pc-finder-run']);

        // 100 solutions: the longest import label
        operations.pcFinder.setQueue('IOTLJSZIOTL');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        cy.get(datatest('btn-pc-finder-import')).should('contain.text', '100').and('have.class', 'btn-flat');
        cy.get(datatest('btn-pc-finder-run')).should('have.class', 'btn').and('not.have.class', 'btn-flat');
        expectFooter(['btn-pc-finder-close', 'btn-pc-finder-import', 'btn-pc-finder-run']);
    }));

    it('wraps long presets on a phone and in the wide layout, and locks them while a search runs', () => {
        const fits = () => cy.get(datatest('pc-finder-presets')).should(([row]) => {
            const box = row.getBoundingClientRect();
            expect(row.scrollWidth).to.be.at.most(row.clientWidth);
            row.querySelectorAll('button').forEach((button) => {
                expect(button.getBoundingClientRect().right).to.be.at.most(box.right + 1);
                expect(button.scrollWidth).to.be.at.most(button.clientWidth);
            });
        });
        visit({ mode: 'edit' });
        operations.mode.utils.openPcFinder();
        // One unbroken text, far wider than the panel
        operations.pcFinder.setQueue('IOTLJSZ'.repeat(12));
        operations.pcFinder.savePreset();
        fits();
        operations.pcFinder.setQueue('*p7,*p4');
        operations.pcFinder.setCondition('b2b');
        operations.pcFinder.savePreset();
        operations.pcFinder.setQueue('*p7,TIOL');
        operations.pcFinder.savePreset();

        cy.viewport(1280, 800);
        operations.pcFinder.run();
        cy.get(datatest('btn-pc-finder-stop')).should('be.visible');
        fits();
        cy.get(datatest('pc-finder-presets')).find('button').should('have.length', 4).each(([button]) => {
            expect(button.disabled).to.equal(true);
        });
        operations.pcFinder.stop();
        cy.get(datatest('btn-pc-finder-saved-preset-0')).should('not.be.disabled');
    });

    it('offers quick fixes, input helpers, step preview, return-to-origin, and inline Tree enable', () => {
        visit({ mode: 'edit', fumen: TSD_FUMEN });
        operations.mode.utils.openPcFinder();

        // Default 4 lines does not fit the 3-row TSD board: quick-fix button adjusts Lines in one tap
        cy.get(datatest('pc-finder-blocked')).should('be.visible');
        cy.get(datatest('btn-pc-finder-fix-lines-3')).click();
        cy.get(datatest('select-pc-finder-lines')).should('have.value', '3');
        cy.get(datatest('pc-finder-blocked')).should('not.exist');

        // Hard drop only + T-Spin conflict offers a one-tap fix
        operations.pcFinder.setCondition('tspin');
        operations.pcFinder.setHardDropOnly(true);
        cy.get(datatest('btn-pc-finder-fix-softdrop')).click();
        cy.get(datatest('pc-finder-condition-note')).should('have.attr', 'data-error', '');
        cy.get(datatest('switch-pc-finder-hard-drop-only')).should('not.be.checked');

        // Inline syntax help, page-queue copy, clear button, and Enter-to-run. The comment queue opened
        // in the slots; the pattern keeps its own text
        cy.get(datatest('input-pc-finder-queue-next')).should('have.value', 'I');
        cy.get(datatest('select-pc-finder-queue-format')).select('pattern');
        cy.get(datatest('btn-pc-finder-queue-help')).click();
        cy.get(datatest('pc-finder-queue-help-box')).should('be.visible');
        cy.get(datatest('btn-pc-finder-use-page-queue')).click();
        cy.get(datatest('input-pc-finder-queue')).should('have.value', 'TI');
        cy.get(datatest('btn-pc-finder-queue-clear')).click();
        cy.get(datatest('input-pc-finder-queue')).should('have.value', '');
        cy.get(datatest('input-pc-finder-queue')).type('{enter}');
        operations.pcFinder.waitDone();

        // Setup collapses automatically when running, and step preview walks through placements
        // without changing viewer height
        cy.get(datatest('btn-pc-finder-toggle-setup')).should('be.visible');
        operations.pcFinder.selectIndividually();
        // The clear link keeps its place while nothing is picked, so the first pick does not move the switch
        cy.get(datatest('btn-pc-finder-clear-selection')).should('have.css', 'visibility', 'hidden');
        const switchTop = {};
        cy.get(datatest('btn-pc-finder-select-mode-individual')).then(($el) => {
            switchTop.before = Math.round($el[0].getBoundingClientRect().top);
        });
        operations.pcFinder.previewSolution(0);
        const heights = {};
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            heights.overview = Math.round($el[0].getBoundingClientRect().height);
            // The preview controls fit the narrow panel and keep 30px hit areas
            const panel = $el[0].getBoundingClientRect();
            const close = $el[0].querySelector('[datatest="btn-pc-finder-close-preview"]').getBoundingClientRect();
            const select = $el[0].querySelector('[datatest="btn-pc-finder-detail-select"]').getBoundingClientRect();
            expect(close.right).to.be.at.most(panel.right);
            expect(select.right).to.be.at.most(panel.right);
            expect(close.height).to.be.at.least(30);
        });
        cy.get(datatest('btn-pc-finder-step-next')).click();
        cy.get(datatest('btn-pc-finder-step-overview')).should('contain.text', 'Step 1 / 2');
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            expect(Math.round($el[0].getBoundingClientRect().height)).to.eq(heights.overview);
        });
        cy.get(datatest('btn-pc-finder-detail-select')).click();
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            expect(Math.round($el[0].getBoundingClientRect().height)).to.eq(heights.overview);
        });
        cy.get(datatest('btn-pc-finder-clear-selection')).should('have.css', 'visibility', 'visible');
        cy.get(datatest('btn-pc-finder-select-mode-individual')).then(($el) => {
            expect(Math.round($el[0].getBoundingClientRect().top)).to.eq(switchTop.before);
        });
        cy.get(datatest('btn-pc-finder-clear-selection')).click();
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
        // Clearing selection keeps the viewer open
        cy.get(datatest('pc-finder-solution-detail')).should('be.visible');
        cy.get(datatest('btn-pc-finder-close-preview')).click();
        cy.get(datatest('pc-finder-solution-detail')).should('not.exist');
        // Tapping the previewed solution again closes the detail too
        operations.pcFinder.previewSolution(0);
        cy.get(datatest('pc-finder-solution-0')).click();
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-previewed', 'false');
        cy.get(datatest('pc-finder-solution-detail')).should('not.exist');

        // Import 1 solution (result-only default), then reopen on page 2: origin mismatch returns to page 1
        operations.pcFinder.selectSolution(0);
        operations.pcFinder.importSelected();
        expectPages('2 / 2');

        operations.mode.utils.openPcFinder();
        cy.get(datatest('pc-finder-origin-mismatch')).should('be.visible');
        cy.get(datatest('btn-pc-finder-import')).should('have.attr', 'aria-disabled', 'true');
        cy.get(datatest('btn-pc-finder-return-origin')).click();
        cy.get(datatest('pc-finder-origin-mismatch')).should('not.exist');

        // Search with 2 solutions and import both with steps while Tree is off
        operations.pcFinder.toggleSetup();
        operations.pcFinder.setCondition('none');
        operations.pcFinder.setLines(4);
        operations.pcFinder.close();

        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('LJ');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();
        operations.pcFinder.setIncludeSteps(true);
        cy.get(datatest('btn-pc-finder-import')).should('contain.text', 'Import (2)');
        operations.pcFinder.importSelected();
        expectPages('2 / 5');
    });

    it('keeps the bottom-right viewer aligned across text lengths and decouples preview from selection', () => {
        cy.viewport(1024, 768);
        visit({ mode: 'edit', fumen: PLAIN_FUMEN });
        enableTreeMode();

        operations.mode.utils.openPcFinder();
        operations.pcFinder.setQueue('LJ');
        operations.pcFinder.run();
        operations.pcFinder.waitDone();

        // Preview solution 0; record viewer box and navigation button positions
        operations.pcFinder.selectIndividually();
        operations.pcFinder.previewSolution(0);
        const box = {};
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            const rect = $el[0].getBoundingClientRect();
            box.top = Math.round(rect.top);
            box.height = Math.round(rect.height);
        });
        cy.get(datatest('btn-pc-finder-step-next')).then(($el) => {
            box.stepNextLeft = Math.round($el[0].getBoundingClientRect().left);
        });
        cy.get(datatest('btn-pc-finder-next-solution')).then(($el) => {
            box.solNextLeft = Math.round($el[0].getBoundingClientRect().left);
        });

        // Stepping from All -> Step 1 / 2 and toggling import selection must not shift the viewer or buttons.
        // 1px of slack absorbs subpixel rounding on CI; a real shift is a whole line or button wide
        cy.get(datatest('btn-pc-finder-step-next')).click();
        cy.get(datatest('btn-pc-finder-detail-select')).click();
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            const rect = $el[0].getBoundingClientRect();
            expect(rect.top).to.be.closeTo(box.top, 1);
            expect(rect.height).to.be.closeTo(box.height, 1);
        });
        cy.get(datatest('btn-pc-finder-step-next')).then(($el) => {
            expect($el[0].getBoundingClientRect().left).to.be.closeTo(box.stepNextLeft, 1);
        });
        cy.get(datatest('btn-pc-finder-next-solution')).then(($el) => {
            expect($el[0].getBoundingClientRect().left).to.be.closeTo(box.solNextLeft, 1);
        });

        // Switching to solution 1 (different text length with HOLD ->) keeps the viewer aligned
        // and leaves solution 1 unselected while solution 0 stays selected
        cy.get(datatest('btn-pc-finder-next-solution')).click();
        cy.get(datatest('pc-finder-solution-1')).should('have.attr', 'data-previewed', 'true')
            .and('have.attr', 'data-selected', 'false');
        cy.get(datatest('pc-finder-solution-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('pc-finder-solution-detail')).then(($el) => {
            const rect = $el[0].getBoundingClientRect();
            expect(rect.top).to.be.closeTo(box.top, 1);
            expect(rect.height).to.be.closeTo(box.height, 1);
        });
        cy.get(datatest('btn-pc-finder-next-solution')).then(($el) => {
            expect($el[0].getBoundingClientRect().left).to.be.closeTo(box.solNextLeft, 1);
        });
    });
});
