import { datatest, visit } from '../support/common';
import { operations } from '../support/operations';

const ensureTreeGraphView = () => {
    operations.editView.select('list');

    operations.tree.showTree();
    cy.get('body').then(($body) => {
        if ($body.find(datatest('tree-management-intro')).length > 0) {
            operations.tree.enableFromIntro();
        }
    });
    cy.get(datatest('btn-tree-ai-menu')).should('be.visible');
};

describe('Cold Clear menu', () => {
    it('shows the latest INPUT best move only after AI guide calculation completes', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        cy.get(datatest('btn-input-ai-guide'))
            .should('have.attr', 'aria-pressed', 'false')
            .and('have.attr', 'data-status', 'idle');
        cy.get(datatest('input-ai-guide-status')).should('have.text', '');
        operations.mode.piece.toggleAiGuide();
        cy.get(datatest('btn-input-ai-guide')).should('have.attr', 'aria-pressed', 'true');
        cy.window().then(win => {
            const settings = JSON.parse(win.localStorage.getItem('view-settings@1'));
            expect(settings.coldClearInputGuideEnabled).to.equal(true);
        });
        cy.get('[datatest^="input-ai-guide-block-"]').should('have.length', 4)
            .each(block => expect(block.attr('visible')).not.to.equal('true'));

        operations.mode.piece.waitAiGuideReady();
        cy.get(datatest('input-ai-guide-status')).should('have.text', 'Showing');
        cy.get('[datatest^="input-ai-guide-block-"]').should('have.length', 4)
            .each(block => expect(block.attr('visible')).to.equal('true'));

        cy.get('[datatest^="input-ai-guide-block-"]').then($blocks => {
            const placement = [...$blocks].map(block => ({
                x: block.getAttribute('x'),
                y: block.getAttribute('y'),
            }));
            cy.get(datatest('tray-piece-hold')).click();
            cy.get(datatest('btn-input-ai-guide'))
                .should('have.attr', 'data-status', 'ready');
            cy.get('[datatest^="input-ai-guide-block-"]').each((block, index) => {
                expect(block.attr('visible')).to.equal('true');
                expect(block[0].getAttribute('x')).to.equal(placement[index].x);
                expect(block[0].getAttribute('y')).to.equal(placement[index].y);
            });
        });

        operations.mode.piece.harddrop();
        cy.get('[datatest^="input-ai-guide-block-"]')
            .each(block => expect(block.attr('visible')).not.to.equal('true'));
        operations.mode.piece.waitAiGuideReady();
        cy.get('[datatest^="input-ai-guide-block-"]')
            .each(block => expect(block.attr('visible')).to.equal('true'));

        operations.mode.piece.toggleAiGuide();
        cy.get(datatest('btn-input-ai-guide'))
            .should('have.attr', 'aria-pressed', 'false')
            .and('have.attr', 'data-status', 'idle');
        cy.window().then(win => {
            const settings = JSON.parse(win.localStorage.getItem('view-settings@1'));
            expect(settings.coldClearInputGuideEnabled).to.equal(false);
        });
        cy.get('[datatest^="input-ai-guide-block-"]')
            .each(block => expect(block.attr('visible')).not.to.equal('true'));
    });

    it('locks the current piece on the INPUT AI guide ghost when it is tapped', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');
        operations.mode.piece.toggleAiGuide();
        operations.mode.piece.waitAiGuideReady();

        cy.get(datatest('input-ai-guide-block-0')).should('not.have.attr', 'data-cell', '').then(($block) => {
            const [x, y] = $block.attr('data-cell').split(',').map(Number);
            operations.mode.block.click(x, y);
        });

        cy.get(datatest('text-pages')).should('contain', '2 / 2');
        operations.mode.piece.waitAiGuideReady();
    });

    it('shows and switches the AI engine from the INPUT AI guide', () => {
        cy.clearLocalStorage();
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.layout('play');

        cy.get(datatest('btn-input-ai-engine'))
            .should('have.attr', 'data-engine', 'coldClear')
            .and('have.attr', 'aria-label', 'Switch AI engine (current: Cold Clear)');
        operations.mode.piece.toggleAiGuide();
        operations.mode.piece.waitAiGuideReady();

        operations.mode.piece.switchAiEngineTo('soldSlear');
        cy.window().then(win => {
            const settings = JSON.parse(win.localStorage.getItem('view-settings@1'));
            expect(settings.aiEngine).to.equal('soldSlear');
        });
        // 切り替えたエンジンで考え直す
        operations.mode.piece.waitAiGuideReady();
        cy.get('[datatest^="input-ai-guide-block-"]').should('have.length', 4)
            .each(block => expect(block.attr('visible')).to.equal('true'));

        operations.mode.piece.switchAiEngineTo('coldClear');
        cy.window().then(win => {
            const settings = JSON.parse(win.localStorage.getItem('view-settings@1'));
            expect(settings.aiEngine).to.equal('coldClear');
        });
    });

    it('shows why the INPUT AI guide cannot run', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.piece.open();
        operations.mode.piece.layout('play');

        operations.mode.piece.toggleAiGuide();
        cy.get(datatest('btn-input-ai-guide'))
            .should('have.attr', 'aria-pressed', 'true')
            .and('have.attr', 'data-status', 'unavailable')
            .and('have.attr', 'data-reason', 'noQueue');
        cy.get(datatest('input-ai-guide-status')).should('have.text', 'No queue');
    });

    it('adds a top-level node from ghost add button in tree view', () => {
        visit({ mode: 'edit', lng: 'en' });
        ensureTreeGraphView();

        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
        cy.get(datatest('btn-tree-root-add-ghost')).should('be.visible').click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get(datatest('btn-tree-ai-menu')).should('be.visible');
    });

    it('shows compact search modes and allows selecting score mode', () => {
        visit({ mode: 'edit', lng: 'en' });
        ensureTreeGraphView();

        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

        cy.get(datatest('btn-cold-clear-sequence-search')).should('be.visible');
        cy.get(datatest('btn-cold-clear-top-branches-search')).should('be.visible');
        cy.get(datatest('btn-cold-clear-append-one-bag')).scrollIntoView().should('be.visible');

        cy.get(datatest('btn-cold-clear-evaluate-placed-spawn-score')).should('not.be.disabled');

        cy.get(datatest('btn-cold-clear-sequence-search')).click();
        cy.get(datatest('txt-cold-clear-mode-description'))
            .should('have.text', 'Search full sequence from current queue');
        cy.get(datatest('btn-cold-clear-evaluate-placed-spawn-score')).click();
        cy.get(datatest('txt-cold-clear-mode-description'))
            .should('have.text', 'Get the score for the currently placed piece');
    });

    it('shows why scoring is unavailable without starting a search', () => {
        visit({ mode: 'edit', lng: 'en' });

        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('TIOLJSZ');
        ensureTreeGraphView();

        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('btn-cold-clear-evaluate-placed-spawn-score')).click();
        cy.get(datatest('btn-ai-run')).should('be.disabled');

        cy.contains('[role=status]', 'AI: Place a piece before running this action').should('be.visible');
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
    });

    it('previews the placed score and writes it only after import', () => {
        visit({ mode: 'edit', lng: 'en' });

        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('TIOLJSZ');
        operations.mode.piece.open();
        operations.mode.piece.spawn.T();
        operations.mode.piece.harddrop();
        // ハードドロップは次ページを自動挿入してそちらへ移動するため、
        // 設置済みピースのあるページへ戻ってから配置スコアを評価する。
        operations.mode.tools.backPage();

        ensureTreeGraphView();
        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

        cy.get(datatest('btn-cold-clear-evaluate-placed-spawn-score')).click();
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();

        operations.aiMenu.waitForResult('placed');
        cy.get(datatest('ai-result-viewer')).should('contain', 'Score');
        operations.aiMenu.importResult();
        operations.editView.select('field');
        operations.mode.comment.open();
        cy.get(datatest('text-comment'), { timeout: 15000 })
            .invoke('val')
            .should('match', /^score=/);
    });

    it('closes a wide-screen result or the menu without changing the fumen', () => {
        cy.viewport(1024, 768);
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        ensureTreeGraphView();
        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('btn-cold-clear-top-branches-search')).click();
        cy.get(datatest('btn-cold-clear-top-branches-search')).should('have.attr', 'aria-pressed', 'true');
        cy.get(datatest('ai-result-viewer')).should('not.exist');
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();
        operations.aiMenu.waitForResult('top3');
        cy.get(datatest('section-cold-clear-queue-state')).should('be.visible').then(($queue) => {
            cy.get(datatest('ai-result-viewer')).should(($viewer) => {
                expect($viewer[0].getBoundingClientRect().left).to.be.greaterThan($queue[0].getBoundingClientRect().right);
            });
        });
        cy.get(datatest('btn-ai-toggle-setup')).should('not.exist');
        // Closing the result belongs to the result, apart from closing the dialog in the footer
        cy.get(`${datatest('ai-result-viewer')} ${datatest('btn-ai-result-close')}`).click();
        cy.get(datatest('ai-result-viewer')).should('not.exist');
        cy.get(datatest('input-cold-clear-queue')).should('have.value', 'SILZJO');
        cy.get(datatest('btn-cold-clear-top-branches-search')).click();
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();
        operations.aiMenu.waitForResult('top3');
        cy.get(datatest('btn-cold-clear-menu-close')).click();
        cy.get('[datatest^="tree-node-"]').should('have.length', 1);
    });

    it('imports a single candidate from the editor and undoes Tree activation with the import', () => {
        cy.viewport(320, 568);
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('btn-cold-clear-top-branches-search')).click();
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();
        operations.aiMenu.waitForResult('top3');
        cy.get(datatest('btn-ai-result-select-all')).click();
        cy.get(datatest('btn-ai-result-select')).click();
        operations.aiMenu.importResult();
        cy.get('[datatest^="tree-node-"]').should('have.length', 2);
        cy.get(datatest('btn-undo')).click();
        operations.tree.expectEnabled(false);
        cy.get('[datatest^="list-view-item-"]').should('have.length', 1);
    });

    it('folds the settings above a narrow-screen result, selects on the cards and keeps the result', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('ai-origin')).should('contain', 'Page 1');

        operations.aiMenu.openAdvanced();
        cy.get(datatest('toggle-cold-clear-hold-allowed')).should('be.checked');
        cy.contains('label', 'Hold usage').click();
        cy.get(datatest('toggle-cold-clear-hold-allowed')).should('not.be.checked');
        cy.contains('label', 'Hold usage').click();
        cy.get(datatest('toggle-cold-clear-hold-allowed')).should('be.checked');

        cy.get(datatest('btn-cold-clear-top-branches-search')).click();
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();
        operations.aiMenu.waitForResult('top3');

        // Settings fold into a bar above the result instead of replacing it
        cy.get(datatest('section-cold-clear-queue-state')).should('not.exist');
        cy.get(datatest('btn-ai-toggle-setup')).click();
        cy.get(datatest('section-cold-clear-queue-state')).should('exist');
        cy.get(datatest('ai-result-viewer')).should('exist');
        cy.get(datatest('btn-ai-toggle-setup')).click();
        cy.get(datatest('section-cold-clear-queue-state')).should('not.exist');
        cy.get(datatest('btn-ai-result-close')).should('not.exist');
        cy.get(datatest('btn-ai-run')).should('be.enabled');
        cy.get(datatest('btn-ai-run')).should('not.have.class', 'btn-flat');
        cy.get(datatest('btn-ai-result-import')).should('have.class', 'btn-flat');

        // The card checkbox changes the selection without changing the preview
        cy.get(datatest('checkbox-ai-result-branch-1')).should('have.attr', 'aria-checked', 'true').click();
        cy.get(datatest('checkbox-ai-result-branch-1')).should('have.attr', 'aria-checked', 'false');
        cy.get(datatest('ai-result-viewer')).should('have.attr', 'data-index', '0');

        // Closing keeps the result; reopening on the same page resumes it
        cy.get(datatest('btn-cold-clear-menu-close')).click();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('ai-result-viewer')).should('have.attr', 'data-kind', 'top3');
        cy.get(datatest('checkbox-ai-result-branch-1')).should('have.attr', 'aria-checked', 'false');
    });

    it('allows editing top branch count and disables it while search runs', () => {
        visit({ mode: 'edit', lng: 'en' });

        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('TIOLJSZ');
        ensureTreeGraphView();

        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('input-cold-clear-top-branch-count')).should('not.exist');
        cy.get(datatest('btn-cold-clear-top-branches-search')).should('not.contain', '×').click();
        cy.get(datatest('input-cold-clear-top-branch-count')).scrollIntoView()
            .should('be.visible').and('not.be.disabled');

        cy.get(datatest('input-cold-clear-top-branch-count')).clear().type('7').blur();
        cy.get(datatest('input-cold-clear-top-branch-count')).should('have.value', '7');
        cy.get(datatest('input-cold-clear-top-branch-count')).should('have.css', 'color', 'rgb(55, 65, 81)');
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();

        cy.get(datatest('input-cold-clear-top-branch-count')).should('be.disabled');
    });

    it('offers immediate queue input and a Lock shortcut when the search cannot start', () => {
        cy.viewport(320, 568);
        visit({ mode: 'edit', lng: 'en', flagsHidden: false });
        operations.mode.flags.open();
        operations.mode.flags.lockToOff();
        operations.mode.flags.close();
        ensureTreeGraphView();

        cy.get(datatest('btn-tree-ai-menu')).click();
        cy.get(datatest('btn-cold-clear-setup-lock')).should('be.visible').click();
        cy.get(datatest('btn-cold-clear-setup-lock')).should('not.exist');

        cy.get(datatest('input-cold-clear-queue')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
        cy.get(datatest('mdl-input-window')).should('not.exist');
        cy.get(datatest('input-cold-clear-queue')).should('be.focused').and('be.visible');
        cy.get('[datatest^="btn-cold-clear-queue-add-"]').should(($buttons) => {
            expect($buttons).to.have.length(7);
            expect(new Set(Array.from($buttons, button => button.getBoundingClientRect().top)).size).to.equal(1);
        });
        cy.get(datatest('solver-tabs')).should(($tabs) => {
            const tabs = $tabs[0].getBoundingClientRect();
            const modal = $tabs.closest('.modal')[0].getBoundingClientRect();
            expect(tabs.top).to.be.closeTo(modal.top, 1);
            expect(tabs.top).to.be.at.least(0);
        });
    });

    describe('Sold Slear engine', () => {
        const openAiMenuWithQueue = (queue) => {
            visit({ mode: 'edit', lng: 'en' });
            operations.mode.comment.open();
            cy.get(datatest('text-comment')).clear().type(queue).blur();
            ensureTreeGraphView();
            cy.get(datatest('btn-tree-ai-menu')).click();
            cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
        };

        it('switches from the engine dropdown, hides Cold Clear-only settings and remembers it', () => {
            cy.clearLocalStorage();
            openAiMenuWithQueue('#Q=[](T)SILZJO');

            cy.get(datatest('select-ai-engine'))
                .should('have.value', 'coldClear')
                .and('contain', 'Cold Clear');
            cy.get(datatest('toggle-cold-clear-hold-allowed')).should('exist');
            cy.get(datatest('select-cold-clear-weights-preset')).should('exist');
            cy.get(datatest('toggle-cold-clear-speculate')).should('exist');
            cy.get(datatest('txt-ai-engine-notice')).should('not.exist');

            operations.aiMenu.switchEngineTo('soldSlear');
            cy.get(datatest('select-ai-engine')).should('contain', 'Sold Slear 1.4');
            cy.get(datatest('toggle-cold-clear-hold-allowed')).should('not.exist');
            cy.get(datatest('select-cold-clear-weights-preset')).should('not.exist');
            cy.get(datatest('toggle-cold-clear-speculate')).should('not.exist');
            cy.get(datatest('select-cold-clear-think-time')).should('not.exist');
            cy.get(datatest('select-sold-slear-budget')).should('have.value', 'standard');
            cy.get(datatest('txt-ai-engine-notice')).should('exist');
            cy.window().then(win => {
                const settings = JSON.parse(win.localStorage.getItem('view-settings@1'));
                expect(settings.aiEngine).to.equal('soldSlear');
            });

            // Turning Tree mode on is autosaved, so the reload reopens the Tree screen by itself
            cy.reload();
            cy.get(datatest('btn-tree-ai-menu')).should('be.visible').click();
            cy.get(datatest('select-ai-engine')).should('have.value', 'soldSlear');

            operations.aiMenu.switchEngineTo('coldClear');
            cy.get(datatest('toggle-cold-clear-hold-allowed')).should('exist');
        });

        it('warns when the kick table does not match the engine and links to the settings', () => {
            cy.clearLocalStorage();
            visit({ mode: 'edit', lng: 'en' });
            operations.menu.setRotationSystem('classic');
            operations.mode.comment.open();
            cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
            ensureTreeGraphView();
            cy.get(datatest('btn-tree-ai-menu')).click();
            cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

            // Cold Clear assumes SRS, so Classic gets the warning too
            cy.get(datatest('txt-ai-rotation-warning')).should('have.attr', 'data-engine', 'coldClear');
            cy.get(datatest('btn-ai-open-rotation-settings')).click();
            cy.get(datatest('mdl-cold-clear-menu')).should('not.exist');
            cy.get(datatest('mdl-user-settings')).should('be.visible');
            cy.get(datatest('group-rotation-system')).should('be.visible');
            cy.get(datatest('segment-rotation-system-srs')).click();
            cy.get(datatest('btn-save')).click();
            cy.get(datatest('mdl-user-settings')).should('not.exist');
            cy.get('.modal-overlay').should('not.exist');

            cy.get(datatest('btn-tree-ai-menu')).click();
            cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
            cy.get(datatest('txt-ai-rotation-warning')).should('not.exist');

            // Sold Slear assumes SRS+; the choice itself is not blocked
            operations.aiMenu.switchEngineTo('soldSlear');
            cy.get(datatest('txt-ai-engine-notice')).should('exist');
            cy.get(datatest('txt-ai-rotation-warning')).should('have.attr', 'data-engine', 'soldSlear');
            cy.get(datatest('btn-ai-open-rotation-settings')).scrollIntoView().should('be.visible');
        });

        it('runs a sequence search and adds the result pages to the tree', () => {
            cy.clearLocalStorage();
            openAiMenuWithQueue('#Q=[](T)SILZ');
            operations.aiMenu.switchEngineTo('soldSlear');

            cy.get(datatest('btn-cold-clear-sequence-search')).click();
            cy.get(datatest('btn-ai-run')).should('be.enabled').click();
            operations.aiMenu.waitForResult('single');
            cy.get('[datatest^="tree-node-"]').should('have.length', 1);
            cy.get(datatest('btn-ai-result-next')).click();
            cy.get(datatest('ai-result-viewer')).should('have.attr', 'data-index', '1');
            cy.get(datatest('btn-ai-result-prev')).click();
            cy.get(datatest('ai-result-viewer')).should('have.attr', 'data-index', '0');
            operations.aiMenu.importResult();

            // current + NEXT 4 個 → 最大 4 手（最後の 1 個は NEXT が無いので置かない。HOLD を使えば減る）
            cy.get('[datatest^="tree-node-"]', { timeout: 30000 })
                .should('have.length.within', 3, 5);
        });

        // 返却 16 候補の外の root 手も探索値を持つので、16 を超えて分岐を追加できる
        it('adds up to 20 top branches, beyond the 16 returned candidates', () => {
            cy.clearLocalStorage();
            openAiMenuWithQueue('#Q=[](T)SILZJO');
            operations.aiMenu.switchEngineTo('soldSlear');

            cy.get(datatest('btn-cold-clear-top-branches-search')).click();
            cy.get(datatest('input-cold-clear-top-branch-count')).scrollIntoView()
                .should('have.attr', 'max', '20');
            cy.get(datatest('input-cold-clear-top-branch-count')).clear().type('18').blur();
            cy.get(datatest('btn-ai-run')).should('be.enabled').click();

            operations.aiMenu.waitForResult('top3');
            cy.get(datatest('btn-ai-result-branch')).should('have.length', 18).eq(1).click();
            cy.get(datatest('ai-result-viewer')).should('have.attr', 'data-index', '1');
            cy.get(datatest('btn-ai-result-select-all')).click();
            cy.get(datatest('btn-ai-result-import')).should('be.disabled');
            cy.get(datatest('btn-ai-result-select')).click();
            cy.get(datatest('btn-ai-result-import')).should('be.enabled');
            cy.get(datatest('btn-ai-result-select-all')).click();
            operations.aiMenu.importResult();
            cy.get('[datatest^="tree-node-"]', { timeout: 30000 }).should('have.length', 19);
        });

        it('reports the placed piece rank and writes its score when it is a candidate', () => {
            cy.clearLocalStorage();
            visit({ mode: 'edit', lng: 'en' });
            operations.mode.comment.open();
            cy.get(datatest('text-comment')).clear().type('#Q=[](T)IOLJSZ').blur();
            operations.mode.piece.open();
            operations.mode.piece.spawn.T();
            operations.mode.piece.harddrop();
            operations.mode.tools.backPage();

            ensureTreeGraphView();
            cy.get(datatest('btn-tree-ai-menu')).click();
            operations.aiMenu.switchEngineTo('soldSlear');
            cy.get(datatest('btn-cold-clear-evaluate-placed-spawn-score')).click();
            cy.get(datatest('btn-ai-run')).should('be.enabled').click();

            cy.contains('[datatest="ai-result-rank"], .toast',
                /Sold Slear: (rank \d+ of \d+ candidates|not among the \d+ candidates)/, { timeout: 30000 })
                .then(($message) => {
                    if ($message.is('.toast')) {
                        cy.get(datatest('btn-cold-clear-menu-close')).click();
                        operations.editView.select('field');
                        cy.get(datatest('text-comment')).invoke('val').should('not.match', /score=|outsideTop=/);
                        return;
                    }
                    operations.aiMenu.waitForResult('placed');
                    operations.aiMenu.importResult();
                    operations.editView.select('field');
                    operations.mode.comment.open();
                    cy.get(datatest('text-comment')).invoke('val')
                        .should('match', /^score=-?\d+\.\d{2} \| #Q=\[\]\(T\)IOLJSZ$/);
                });
        });

        it('recomputes the INPUT guide after switching engines', () => {
            cy.clearLocalStorage();
            visit({ mode: 'edit', lng: 'en' });
            operations.mode.comment.open();
            cy.get(datatest('text-comment')).clear().type('#Q=[](T)SILZJO').blur();
            operations.mode.piece.open();
            operations.mode.piece.spawn.T();
            operations.mode.piece.layout('play');
            operations.mode.piece.toggleAiGuide();
            operations.mode.piece.waitAiGuideReady();

            cy.get(datatest('btn-cold-clear')).click();
            operations.aiMenu.switchEngineTo('soldSlear');
            cy.get(datatest('btn-cold-clear-menu-close')).click();

            operations.mode.piece.waitAiGuideReady();
            cy.get('[datatest^="input-ai-guide-block-"]').should('have.length', 4)
                .each(block => expect(block.attr('visible')).to.equal('true'));
        });
    });

    it('searches with a draft over a regular comment and preserves the source after import and undo', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('original note').blur();
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('input-cold-clear-queue')).should('have.value', '').type('TIOLJSZ');
        cy.get(datatest('tab-solver-pc')).click();
        cy.get(datatest('tab-solver-ai')).click();
        cy.get(datatest('input-cold-clear-queue')).should('have.value', 'TIOLJSZ');
        cy.get(datatest('btn-ai-run')).should('be.enabled').click();
        operations.aiMenu.waitForResult('single');
        operations.aiMenu.importResult();
        cy.get('[datatest^="tree-node-"]').its('length').should('be.greaterThan', 1);
        operations.mode.tools.undo();
        operations.editView.select('field');
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', 'original note');
    });

    it('keeps the spawned piece and original queue after editing CURRENT in the AI menu', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).clear().type('#Q=[Z](S)L').blur();
        operations.mode.piece.open();
        operations.mode.piece.spawn.S();

        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');
        cy.get(datatest('btn-cold-clear-queue-add-O')).should('not.be.visible');
        cy.get(datatest('pane-cold-clear-current')).click();
        cy.get(datatest('btn-cold-clear-queue-add-O')).click();
        cy.get(datatest('btn-cold-clear-menu-close')).click();
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[Z](S)L');
        operations.mode.piece.open();
        operations.mode.piece.harddrop();
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '#Q=[Z](L)');
    });

    it('draws a queue from a pattern in the AI menu, keeping B2B and Combo', () => {
        visit({ mode: 'edit', lng: 'en' });
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

        cy.get(datatest('select-cold-clear-queue-format')).should('have.value', 'slots')
            .scrollIntoView().select('pattern');
        cy.get(datatest('input-cold-clear-pattern')).should('have.value', '*p7');
        cy.get(datatest('toggle-cold-clear-queue-b2b')).should('exist');
        cy.get(datatest('input-cold-clear-queue-combo')).should('exist');
        cy.get(datatest('btn-cold-clear-pattern-draw')).click();
        cy.get(datatest('txt-cold-clear-pattern-queue')).invoke('text').then((text) => {
            const match = /^#Q=\[\]\(([IOTLJSZ])\)([IOTLJSZ]{6})$/.exec(text);
            expect(match, text).to.not.equal(null);
            expect(new Set((match[1] + match[2]).split('')).size).to.equal(7);
        });

        // The same queue is shown in the slots
        cy.get(datatest('select-cold-clear-queue-format')).select('slots');
        cy.get(datatest('input-cold-clear-queue')).invoke('val').should('have.length', 6);
    });

    it('takes a B2B count instead of a checkbox under SRS+', () => {
        visit({ mode: 'edit', lng: 'en' });
        operations.menu.setRotationSystem('srsPlus');
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

        cy.get(datatest('toggle-cold-clear-queue-b2b')).should('not.exist');
        cy.get(datatest('btn-cold-clear-queue-add-T')).click();
        operations.aiMenu.openAdvanced();
        cy.get(datatest('input-cold-clear-queue-b2b')).scrollIntoView().should('have.value', '0')
            .clear().type('3').blur();
        cy.get(datatest('input-cold-clear-queue-b2b')).should('have.value', '3');
        cy.get(datatest('btn-cold-clear-menu-close')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('not.exist');
        cy.get(datatest('text-comment')).should('have.value', '');
    });

    it('inserts piece buttons at the cursor position in AI menu #Q= quiz mode', () => {
        visit({ mode: 'edit', lng: 'en' });
        cy.get(datatest('btn-cold-clear')).click();
        cy.get(datatest('mdl-cold-clear-menu')).should('be.visible');

        cy.get(datatest('select-cold-clear-queue-format')).should('have.value', 'slots')
            .scrollIntoView().select('quiz');
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '');

        // Starting from empty fills CURRENT first, then appends into NEXT.
        cy.get(datatest('btn-cold-clear-queue-add-T')).click();
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '#Q=[](T)');
        cy.get(datatest('btn-cold-clear-queue-add-I')).click();
        cy.get(datatest('btn-cold-clear-queue-add-O')).click();
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '#Q=[](T)IO');

        // Cursor inside [...] sets and overwrites HOLD.
        cy.get(datatest('input-cold-clear-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(4, 4);
        });
        cy.get(datatest('btn-cold-clear-queue-add-S')).click();
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '#Q=[S](T)IO');

        // Cursor inside (...) sets CURRENT.
        cy.get(datatest('input-cold-clear-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(7, 7);
        });
        cy.get(datatest('btn-cold-clear-queue-add-J')).click();
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '#Q=[S](J)IO');

        // Cursor inside NEXT inserts sequentially at that position.
        cy.get(datatest('input-cold-clear-quiz')).then(($input) => {
            $input[0].focus();
            $input[0].setSelectionRange(10, 10);
        });
        cy.get(datatest('btn-cold-clear-queue-add-L')).click();
        cy.get(datatest('btn-cold-clear-queue-add-Z')).click();
        cy.get(datatest('input-cold-clear-quiz')).should('have.value', '#Q=[S](J)ILZO');

        cy.get(datatest('btn-cold-clear-menu-close')).click();
        operations.mode.comment.open();
        cy.get(datatest('text-comment')).should('have.value', '');
    });
});
