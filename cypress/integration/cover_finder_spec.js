import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

// Two colored O pieces in a 4x2 hole left of gray cells; the comment carries the queue `#Q=[](O)O`
const COLORED_FUMEN = 'v115@RhTpF8TpF8JeAg0VAFLDmClcJSAVDEHBEooRBPoAVB?vAAAA';
// The same gray cells on two pages, one colored O at the left on page 1 and at the right on page 2
const MULTI_FUMEN = 'v115@RhRpBeF8RpBeF8JeAglRhxSRpFexSRpPeAg0AA';
// A colored 4x4 square of I cells at columns 0-3: it splits into I pieces in two ways, and is the Congruent shape
const AMBIGUOUS_FUMEN = 'v115@9gzhFezhFezhFezhPeAgl';
// Two pages with a 4x4 square of I cells each, at columns 0-3 and at columns 3-6
const SHAPES_FUMEN = 'v115@9gzhFezhFezhFezhPeAgl9gSaAeyhCeSaAeyhCeSaA?eyhCeSaAeyhMeAgl';
// Three colored cells: not a whole number of pieces
const THREE_CELLS_FUMEN = 'v115@bhywQeAgH';
// Two upright I pieces and two O pieces in a 4x4 hole
const HEAVY_FUMEN = 'v115@9gxhRpF8xhRpF8xhRpF8xhRpF8JeAgl';
// A colored L on the floor of an empty board, so Mirror can be included
const MIRROR_FUMEN = 'v115@ThglGeilQeAgl';
// Tree: the origin page has two branches, each placing one O in the 4x2 hole
const TREE_FUMEN = 'v115@VhF8DeF8JeAg02AFLLwCSIMSAT2J8DJzF7BTPvtCXP?vtCX1bxEBNv3B3GF7BNzttCX1bxEJN/mClcJSAT2AAAvhAT?JYAARhxSHexSReTKYAA';

const expectPages = (text) => {
    cy.get(datatest('tools')).find(datatest('text-pages')).should('have.text', text);
};

const countTreeNodes = (store) => {
    operations.editView.select('list');
    operations.tree.showTree();
    cy.get('[datatest^="tree-node-"]').then(($nodes) => {
        store.value = $nodes.length;
    });
    operations.editView.select('field');
};

describe('Cover finder', () => {
    it('finds a colored setup buildable, steps through it, imports its steps and undoes in one step', () => {
        visit({ mode: 'edit', fumen: COLORED_FUMEN });
        expectPages('1 / 1');

        operations.mode.utils.openCoverFinder();
        cy.get(datatest('select-cover-finder-time-limit')).should('not.be.visible');
        cy.get(datatest('btn-cover-finder-advanced-toggle')).click();
        cy.get(datatest('select-cover-finder-time-limit')).scrollIntoView().should('be.visible');
        // The comment queue is loaded into the slots on opening
        cy.get(datatest('select-cover-finder-queue-format')).should('have.value', 'slots');
        cy.get(datatest('input-cover-finder-queue-current')).should('have.value', 'O');
        cy.get(datatest('input-cover-finder-queue-next')).should('have.value', 'O');
        // The source starts at the current page; the others read a range of pages, the shape alone, or both
        cy.get(datatest('select-cover-finder-source')).should('have.value', 'colored')
            .find('option:selected').should('contain.text', 'Current page');
        cy.get(datatest('select-cover-finder-source')).find('option').then(($options) => {
            expect($options.toArray().map(option => option.value)).to.deep.eq([
                'colored', 'multiPage', 'congruent', 'congruentMultiPage',
            ]);
        });
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-count', '1')
            .and('have.attr', 'data-error', '');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'possible');

        operations.coverFinder.previewSetup(0);
        cy.get(datatest('cover-finder-detail-queue')).should('contain.text', 'OO');
        cy.get(datatest('btn-cover-finder-step-next')).click();
        cy.get(datatest('btn-cover-finder-step-overview')).should('contain.text', '1 / 2');
        // Tapping the previewed setup again closes the detail
        cy.get(datatest('cover-finder-setup-0')).click();
        cy.get(datatest('cover-finder-setup-0')).should('have.attr', 'data-previewed', 'false');
        cy.get(datatest('cover-finder-setup-detail')).should('not.exist');

        operations.coverFinder.selectSetup(0);
        // The import options sit under the list and start with the steps left out
        cy.get(datatest('cover-finder-import-group')).find(datatest('btn-cover-finder-toggle-import-options'))
            .should('have.attr', 'aria-expanded', 'false').and('not.contain.text', 'Include intermediate steps');
        operations.coverFinder.openImportOptions();
        cy.get(datatest('checkbox-cover-finder-include-steps')).should('not.be.checked');
        operations.coverFinder.setIncludeSteps(true);
        operations.coverFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 1 setup(s).');
        expectPages('2 / 3');

        operations.mode.tools.undo();
        expectPages('1 / 1');
    });

    it('rates two pages together and copies the queues no setup builds', () => {
        visit({ mode: 'edit', fumen: MULTI_FUMEN });

        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setSource('multiPage');
        cy.get(datatest('switch-cover-finder-range-all')).should('be.checked');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-count', '2');
        // *! deals the same queues as *p7 but differs from the default, so it counts as manual input
        operations.coverFinder.setQueue('*!');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'final')
            .and('contain.text', 'Union');
        cy.get(datatest('cover-finder-setup-0')).should('not.have.attr', 'data-success', '0');
        cy.get(datatest('cover-finder-setup-1')).should('not.have.attr', 'data-success', '0');
        cy.get(datatest('btn-cover-finder-copy-fails')).click();
        cy.get('.toast').should('contain.text', 'queue(s)');

        // Tree OFF imports every listed setup too
        cy.get(datatest('btn-cover-finder-import')).should('contain.text', 'Import (2)');

        // The pattern typed on page 1 is kept on page 2, with a way back to the page's own queue
        operations.coverFinder.close();
        cy.get(datatest('btn-next-page')).click();
        operations.mode.utils.openCoverFinder();
        cy.get(datatest('btn-cover-finder-toggle-setup')).then(($toggle) => {
            if ($toggle.text().includes('Edit')) {
                cy.wrap($toggle).click();
            }
        });
        cy.get(datatest('cover-finder-stale-input')).should('contain.text', 'page 1');
        cy.get(datatest('btn-cover-finder-reset-input')).click();
        cy.get(datatest('cover-finder-stale-input')).should('not.exist');
        cy.get(datatest('input-cover-finder-queue')).should('have.value', '*p7');
    });

    it('counts a setup only when it meets the condition, and tells a condition no setup can meet', () => {
        visit({ mode: 'edit', fumen: COLORED_FUMEN });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setQueue('OO');
        // Two O pieces: no T, so no setup can make a T-Spin
        operations.coverFinder.setCondition('tspin');
        cy.get(datatest('select-cover-finder-tspin-lines')).should('be.visible');
        cy.get(datatest('cover-finder-condition-note')).should('have.attr', 'data-error', 'conditionUnreachable');
        cy.get(datatest('btn-cover-finder-run')).should('have.attr', 'aria-disabled', 'true');

        // The last O clears two lines without a spin: under SRS that breaks B2B
        operations.coverFinder.setCondition('b2b');
        cy.get(datatest('cover-finder-condition-note')).should('have.attr', 'data-error', '')
            .and('contain.text', 'B2B');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'conditionUnmet');
        cy.get(datatest('cover-finder-result-condition')).should('contain.text', 'B2B');
        // The queue builds it, but not with the condition; the rate without it is shown apart
        cy.get(datatest('cover-finder-plain-rate')).invoke('text').should('match', /Can be built|Success rate 100/)
            .and('not.contain', '&#');
        cy.get(datatest('cover-finder-setup-0')).should('have.attr', 'data-success', '0')
            .and('not.have.attr', 'data-plain-success', '0');

        // Without the condition the same setup is built again; the settings fold away after a run
        cy.get(datatest('cover-finder-setup-0')).should('exist');
        cy.get(datatest('btn-cover-finder-toggle-setup')).click();
        operations.coverFinder.setCondition('none');
        cy.get(datatest('cover-finder-condition-note')).should('not.exist');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).invoke('attr', 'data-rate').should('match', /^(possible|final)$/);
        cy.get(datatest('cover-finder-setup-0')).should('not.have.attr', 'data-success', '0');
        cy.get(datatest('cover-finder-result-condition')).should('not.exist');
    });

    it('rates the setups as given and their mirrors apart when Mirror is on', () => {
        visit({ mode: 'edit', fumen: MIRROR_FUMEN });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setMirror(true);
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-count', '2');
        operations.coverFinder.setQueue('*p7');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'final');
        cy.get(datatest('cover-finder-group-rates')).invoke('text')
            .should('match', /^Normal \d+\.\d{2}% · Mirror \d+\.\d{2}%$/);
    });

    it('saves conditions as presets of its own, applies them after a reload and deletes them', () => {
        visit({ mode: 'edit', fumen: MIRROR_FUMEN });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setQueue('[LJ]p1');
        operations.coverFinder.setMirror(true);
        operations.coverFinder.savePreset();
        operations.coverFinder.setQueue('*p7');
        operations.coverFinder.setMirror(false);
        operations.coverFinder.setCondition('tspin');
        operations.coverFinder.savePreset();
        cy.get(datatest('btn-cover-finder-saved-preset-1')).should('have.attr', 'aria-pressed', 'true')
            .and('contain.text', '*p7').and('contain.text', 'T-Spin');
        cy.get(datatest('btn-cover-finder-saved-preset-0')).should('have.attr', 'aria-pressed', 'false')
            .and('contain.text', 'Mirror');

        visit({ mode: 'edit', fumen: MIRROR_FUMEN, reload: true });
        // PC Finder has a list of its own
        operations.mode.utils.openPcFinder();
        cy.get(datatest('pc-finder-presets')).should('have.attr', 'data-count', '0');
        cy.get(datatest('tab-solver-cover')).click();
        cy.get(datatest('cover-finder-presets')).should('have.attr', 'data-count', '2').and(([row]) => {
            expect(row.scrollWidth).to.be.at.most(row.clientWidth);
        });
        operations.coverFinder.applyPreset(0);
        cy.get(datatest('input-cover-finder-queue')).should('have.value', '[LJ]p1');
        cy.get(datatest('switch-cover-finder-mirror')).should('be.checked');
        cy.get(datatest('select-cover-finder-condition')).should('have.value', 'none');
        // L builds the setup and J its mirror
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('contain.text', '100.00%');

        cy.get(datatest('btn-cover-finder-toggle-setup')).click();
        operations.coverFinder.togglePresetEdit();
        cy.get(datatest('btn-cover-finder-saved-preset-0')).should('contain.text', '[LJ]p1').click();
        cy.get(datatest('cover-finder-presets')).should('have.attr', 'data-count', '1');
        cy.get(datatest('btn-cover-finder-saved-preset-0')).should('contain.text', 'T-Spin').click();
        cy.get(datatest('cover-finder-presets')).should('have.attr', 'data-count', '0');
        cy.get(datatest('btn-cover-finder-preset-edit')).should('not.exist');
        // Deleting applied nothing
        cy.get(datatest('input-cover-finder-queue')).should('have.value', '[LJ]p1');
    });

    it('explains setups and options that cannot be used', () => {
        visit({ mode: 'edit', fumen: COLORED_FUMEN });
        operations.mode.utils.openCoverFinder();
        // The gray cells sit on one side, so Mirror cannot be chosen
        cy.get(datatest('switch-cover-finder-mirror')).should('be.disabled').and('not.be.checked');
        cy.get(datatest('cover-finder-mirror-note')).should('contain.text', 'symmetric');
        operations.coverFinder.close();

        visit({ mode: 'edit', fumen: AMBIGUOUS_FUMEN });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setQueue('*p7');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', 'ambiguous');
        cy.get(datatest('btn-cover-finder-run')).should('have.attr', 'aria-disabled', 'true');
    });

    it('rates every setup of a shape with Congruent, filters the list and imports the Minimal set', () => {
        visit({ mode: 'edit', fumen: AMBIGUOUS_FUMEN });
        expectPages('1 / 1');
        operations.mode.utils.openCoverFinder();
        // The colours split in more than one way; the error points to Congruent
        operations.coverFinder.setQueue('*p4');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', 'ambiguous');
        cy.get(datatest('cover-finder-try-congruent')).should('contain.text', 'Congruent');
        operations.coverFinder.setSource('congruent');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', '')
            .and('contain.text', '16 cells (4 pieces)');
        operations.coverFinder.setHold(false);
        cy.get(datatest('cover-finder-hint')).should('contain.text', '840');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'final')
            .and('contain.text', 'Congruent').and('contain.text', '(56 / 840)');
        cy.get(datatest('cover-finder-congruent-outcome')).should('have.attr', 'data-outcome', 'ok')
            .and('have.attr', 'data-count', 'exact')
            .and('have.attr', 'data-setups', '24').and('contain.text', '24');

        // Only the 24 setups some queue builds are listed (none at 0%), numbered #1 to #24 in the order found
        const cards = 'a[datatest^="cover-finder-setup-"]';
        cy.get(cards).should('have.length', 24);
        cy.get(datatest('btn-cover-finder-show-more')).should('not.exist');
        cy.get(cards).each(($card) => {
            expect(Number($card.attr('data-success'))).to.be.greaterThan(0);
        });
        operations.coverFinder.setSort('input');
        cy.get(cards).should(($cards) => {
            const labels = $cards.toArray().map(card => card.getAttribute('aria-label'));
            expect(labels).to.deep.equal(Array.from({ length: 24 }, (_, index) => `Preview setup ${index + 1}`));
        });

        operations.coverFinder.toggleMinimal();
        cy.get(datatest('btn-cover-finder-filter-minimal')).should('have.attr', 'aria-pressed', 'true')
            .and('contain.text', 'Minimal (15)').and('contain.text', '(optimal)');
        cy.get(cards).should('have.length', 15);
        operations.coverFinder.selectMinimal();
        cy.get(`${cards}[data-selected="true"]`).should('have.length', 15);
        operations.coverFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 15 setup(s).');
        cy.get(datatest('tools')).find(datatest('text-pages')).should('not.have.text', '1 / 1');

        operations.mode.tools.undo();
        expectPages('1 / 1');

        // A shape that is not whole pieces cannot be searched
        visit({ mode: 'edit', fumen: THREE_CELLS_FUMEN });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setSource('congruent');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', 'shapeNotMultipleOfFour');
        cy.get(datatest('btn-cover-finder-run')).should('have.attr', 'aria-disabled', 'true');
    });

    it('rates the shapes of several pages with Congruent, together and apart, and lists one page alone', () => {
        visit({ mode: 'edit', fumen: SHAPES_FUMEN });
        expectPages('1 / 2');
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setQueue('*p4');
        // The colours cannot be read on Multi-page either; the error points to its Congruent source
        operations.coverFinder.setSource('multiPage');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', 'ambiguous');
        cy.get(datatest('cover-finder-try-congruent')).should('contain.text', 'Congruent · Multi-page');
        operations.coverFinder.setSource('congruentMultiPage');
        cy.get(datatest('switch-cover-finder-range-all')).should('be.checked');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-error', '')
            .and('have.attr', 'data-count', '2').and('contain.text', 'up to 4 pieces');
        operations.coverFinder.setHold(false);
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        cy.get(datatest('cover-finder-rate')).should('have.attr', 'data-rate', 'final')
            .and('contain.text', 'Congruent').and('contain.text', '(62 / 840)');

        // Each page has the rate it has alone
        cy.get(datatest('cover-finder-shape-0')).should('have.attr', 'data-success', '56')
            .and('contain.text', 'Page 1').and('contain.text', '(56/840)');
        cy.get(datatest('cover-finder-shape-1')).should('have.attr', 'data-success', '62')
            .and('contain.text', 'Page 2').and('contain.text', '(62/840)');

        // Picking a page lists only its setups, which keep their numbers; the import follows the list
        const cards = 'a[datatest^="cover-finder-setup-"]';
        cy.get(datatest('cover-finder-congruent-outcome')).should('have.attr', 'data-setups', '48');
        cy.get(cards).should('have.length', 48);
        operations.coverFinder.pickShape(1);
        cy.get(cards).should('have.length', 24).each(($card) => {
            expect($card.text()).to.contain('· P2');
        });
        cy.get(datatest('btn-cover-finder-import')).should('contain.text', 'Import (24)');
        operations.coverFinder.toggleMinimal();
        cy.get(datatest('btn-cover-finder-filter-minimal')).should('contain.text', 'Minimal (12)');
        operations.coverFinder.pickShape(0);
        operations.coverFinder.showAllShapes();
        cy.get(cards).should('have.length', 12);
        operations.coverFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 12 setup(s).');
        expectPages('2 / 14');
        operations.mode.tools.undo();
        expectPages('1 / 2');
    });

    it('keeps searching after the dialog is closed and reports the end', () => {
        visit({ mode: 'edit', fumen: HEAVY_FUMEN });
        // A small search ends within a frame, so hold the worker's replies until the dialog is closed
        const held = [];
        let released = false;
        cy.window().then((win) => {
            const NativeWorker = win.Worker;
            win.Worker = class extends NativeWorker {
                set onmessage(handler) {
                    super.onmessage = (event) => {
                        if (released) {
                            handler(event);
                        } else {
                            held.push(() => handler(event));
                        }
                    };
                }
            };
        });
        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setQueue('*p7');
        operations.coverFinder.run();
        operations.coverFinder.close();
        cy.get(`${datatest('btn-cold-clear')} .material-icons`).should('have.text', 'hourglass_top');
        cy.window().then((win) => {
            released = true;
            held.splice(0).forEach(deliver => win.setTimeout(deliver, 0));
        });
        cy.get('.toast', { timeout: 30000 }).should('contain.text', 'The setup rate search finished.');
        cy.get(`${datatest('btn-cold-clear')} .material-icons`).should('not.have.text', 'hourglass_top');

        // Reopening shows the result of the search that ran while closed
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cover-finder')).should('be.visible');
        cy.get(datatest('cover-finder-status')).should('have.attr', 'data-status', 'done');
    });

    it('shares the setups in a new tab or as a link, and imports every setup into the Tree', () => {
        const before = {};
        const after = {};
        const tab = { location: { href: '' }, close: () => undefined };

        visit({ mode: 'edit', fumen: TREE_FUMEN, userSettings: { openTreeScreenOnTreeData: false } });
        countTreeNodes(before);
        cy.window().then((win) => {
            cy.stub(win, 'open').as('open').returns(tab);
        });

        operations.mode.utils.openCoverFinder();
        operations.coverFinder.setSource('multiPage');
        cy.get(datatest('cover-finder-targets')).should('have.attr', 'data-count', '2');
        operations.coverFinder.setQueue('*p7');
        operations.coverFinder.run();
        operations.coverFinder.waitDone();
        operations.coverFinder.setIncludeSteps(false);
        // Every setup is imported by default
        cy.get(datatest('btn-cover-finder-select-mode-all')).should('have.attr', 'aria-pressed', 'true')
            .and('contain.text', 'All (2)');
        cy.get(datatest('cover-finder-setup-0')).should('have.attr', 'data-selected', 'true');
        cy.get(datatest('cover-finder-setup-1')).should('have.attr', 'data-selected', 'true');

        // The tab opens during the click and is sent to the share URL of the starting board and the setups
        operations.coverFinder.openInNewTab();
        cy.get('@open').should('have.been.calledOnceWith', '', '_blank');
        cy.wrap(tab).its('location.href').should('match', /#\?d=v115%40/);
        operations.coverFinder.copyShareLink();
        cy.get('.toast').should('contain.text', 'Copied share URL');
        // Neither changes this document
        cy.get(datatest('mdl-cover-finder')).should('be.visible');

        operations.coverFinder.importSelected();
        cy.get('.toast').should('contain.text', 'Imported 2 setup(s).');

        countTreeNodes(after);
        cy.then(() => {
            expect(after.value).to.eq(before.value + 2);
        });
    });
});
