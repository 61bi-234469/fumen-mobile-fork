'use strict';

const { renderShot, renderField } = require('./template');
const samples = require('./samples');

const shot = (opts) => renderShot('en', opts);

const ui = {
  siteTitle: 'Fumen Mobile Fork User Manual',
  manualBadge: 'Manual',
  homeLabel: 'Home',
  skipToContent: 'Skip to content',
  openMenu: 'Open navigation menu',
  searchLabel: 'Search manual',
  searchPlaceholderShort: 'Search...',
  searchPlaceholder: 'Search features, terms, or issues (e.g. crop, 7bag, branch, garbage)',
  searchNoResults: 'No matching sections found. Try another keyword.',
  searchPrompt: 'Type keywords to search across all manual pages.',
  searchHint: '↑↓ Select · Enter Open',
  toggleTheme: 'Toggle light/dark theme',
  otherLangLabel: '日本語',
  otherLangFull: '日本語マニュアル',
  openApp: 'Open app',
  backToApp: 'Back to app',
  backToHelp: 'Help & licenses',
  sidebarAria: 'Manual navigation',
  navAria: 'Manual pages',
  onThisPage: 'On this page',
  pagerAria: 'Page navigation',
  prevLabel: 'Previous',
  nextLabel: 'Next',
  closeLabel: 'Close',
  zoomDialog: 'Enlarged screenshot',
  aiDisclosure: 'This manual is created and maintained with generative AI using the implementation and the live app as its basis.',
  navGroups: [
    { label: 'Overview', slugs: ['index'] },
    { label: 'Editing & Organization', slugs: ['edit', 'input', 'tree'] },
    { label: 'AI, Import/Export & Replay', slugs: ['ai', 'io', 'replay'] },
    { label: 'Reference', slugs: ['reference'] },
  ],
};

const pages = [
  // =========================================================================
  // 1. HOME (en/index.html)
  // =========================================================================
  {
    slug: 'index',
    title: 'Get started',
    navTitle: 'Home & Quick Start',
    color: '#2563eb',
    description: 'Learn how to create fumen data, organize pages, manage branches, analyze fields with AI, and play back TETR.IO replays in Fumen Mobile Fork.',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile Fork editor',
    keywords: 'start quickstart overview screens samples',
    heroHtml: `      <section class="hero">
        <div class="hero-copy">
          <div class="edition">FUMEN MOBILE FORK &nbsp; / &nbsp; USER GUIDE</div>
          <h1>Make a fumen</h1>
          <p>Record a position on each page and share the sequence. Start with a two-page diagram.</p>
          <div class="hero-actions">
            <a class="hero-btn solid" href="#quick-start">Start in 5 steps →</a>
            <a class="hero-btn ghost" href="#try-samples">Try examples</a>
          </div>
        </div>
        ${renderField()}
      </section>
      <button type="button" class="home-search-box" data-open-search>
        <span aria-hidden="true" class="magnifier"></span>
        <span>Search all guides for a tool or task</span>
        <span class="spacer"></span>
        <kbd>Ctrl K</kbd>
      </button>`,
    sections: [
      {
        id: 'use-cases',
        title: 'Choose what you want to do',
        keywords: 'use cases guide tasks hub',
        html: `        <div class="hub-grid">
          <a class="hub-card" href="./edit.html#paint"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-i)"></span><span><strong>Draw a field</strong><small>Paint cells and convert pieces</small></span></a>
          <a class="hub-card" href="./input.html#input-overview"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-t)"></span><span><strong>Practice a sequence</strong><small>Set HOLD and NEXT in INPUT</small></span></a>
          <a class="hub-card" href="./tree.html#tree-view"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-s)"></span><span><strong>Keep alternative lines</strong><small>Branch from the same position</small></span></a>
          <a class="hub-card" href="./ai.html#ai-searches"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>Compare AI moves</strong><small>Preview branches and score a move</small></span></a>
          <a class="hub-card" href="./ai.html#pc-finder"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>Find a perfect clear</strong><small>Search for a path to an empty field</small></span></a>
          <a class="hub-card" href="./ai.html#cover"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-j)"></span><span><strong>Check setup coverage</strong><small>Compare builds across queues</small></span></a>
          <a class="hub-card" href="./io.html#image-import"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-l)"></span><span><strong>Start from an image</strong><small>Crop a board from a screenshot</small></span></a>
          <a class="hub-card" href="./io.html#export"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-l)"></span><span><strong>Share a fumen</strong><small>Copy a URL or export a PNG or GIF</small></span></a>
          <a class="hub-card" href="./replay.html#replay-load"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-z)"></span><span><strong>Review a match</strong><small>Extract a position from a .ttrm file</small></span></a>
          <a class="hub-card" href="./reference.html#trouble"><span class="hub-icon" aria-hidden="true" style="--piece:var(--mino-o)"></span><span><strong>Troubleshoot</strong><small>Find answers and settings</small></span></a>
        </div>`,
      },
      {
        id: 'quick-start',
        title: 'Quick start (5 steps)',
        keywords: 'beginner basics first page',
        html: `        <ol class="steps">
          <li><a href="../../index.html" target="_blank" rel="noopener">Open the app in another tab ↗</a>. If it opens in Reader, tap the pencil at the bottom right to enter <strong>Edit</strong>. If you have work in progress, <a href="./io.html#export">copy its URL</a> first.</li>
          <li>In <strong>PAINT</strong>, choose cyan I. Paint the four leftmost cells on the bottom row. Use <strong>Undo</strong> if needed.</li>
          <li>Tap <strong>+</strong> at the bottom. Look for <strong>2 / 2</strong> and the same four cyan cells.</li>
          <li>Choose yellow O. Paint a 2×2 square immediately to the right of the cyan cells. Use the page arrows to check that only page 2 has the square.</li>
          <li>Tap the up arrow at the top right and choose <strong>Copy URL</strong>. Open the URL in a new tab to check both pages as your reader will see them.</li>
        </ol>
        <div class="callout info">
          <span class="callout-title">Mobile and desktop tips</span>
          <strong>Mobile:</strong> long-pressing buttons unlocks many extra actions. <strong>PC:</strong> right-clicking acts as an eraser across modes, and you can bind keyboard shortcuts in User Settings (<a href="./reference.html#cheatsheet">Operation cheat sheet</a>).
        </div>`,
      },
      {
        id: 'screens',
        title: 'The five screens',
        keywords: 'Reader Edit List Tree Replay screens side panel',
        html: `        <div class="cards">
          <div class="card"><h3>Reader</h3><p>View finished fumen sequences, play animations, and read comments. The bottom bar also shows all pages at a glance, and the pencil at the bottom right edits what is shown.</p></div>
          <div class="card"><h3>Edit</h3><p>Edit the field, pieces, queues, comments, and pages across PAINT, PIECE, INPUT, and SELECT modes.</p></div>
          <div class="card"><h3>List</h3><p>Inspect every page as a card. Reorder pages, edit comments inline, and export images or URLs.</p></div>
          <div class="card"><h3>Tree</h3><p>Branch from any position into multiple continuations. Ideal for comparing candidate moves and openers.</p></div>
          <div class="card"><h3>TETR.IO Replay</h3><p>Play back TETR.IO multiplayer replays (.ttrm), inspect incoming garbage, evaluate moves with AI, and open any point in Edit.</p></div>
        </div>
        <p class="note">Switch views with <strong>Field</strong>, <strong>List</strong>, and <strong>Tree</strong> at the left of the bottom bar (Field while editing is the Edit screen). In a narrow Edit or Reader, this is a single <strong>List</strong> button; long-press it to open Tree. Tree in Reader is available for fumens with tree data. Page order follows the tree structure while tree management is on. On PC (1024px wide or more), <strong>Show side panel</strong> at the top of Edit keeps List or Tree open on the left.</p>`,
      },
      {
        id: 'try-samples',
        title: 'Try live samples in the app',
        keywords: 'samples demo examples try live',
        html: `        <p>Open real sample data in a new tab to test the controls right away.</p>
        <div class="sample-grid">
          <div class="sample-card">
            <h3>Basic 4-page sequence</h3>
            <p>Stacks I, J, S, and Z one piece per page. Try navigating pages, opening Thumbnails, and editing blocks.</p>
            <a class="sample-cta" href="../../index.html#?d=${samples.basic}" target="_blank" rel="noopener">Open in app ↗</a>
          </div>
          <div class="sample-card">
            <h3>Branching Tree sample</h3>
            <p>A <code>#TREE=</code> fumen that branches into three routes from page 1. Try Tree view and drag operations.</p>
            <a class="sample-cta" href="../../index.html#?d=${samples.tree}" target="_blank" rel="noopener">Open in Tree ↗</a>
          </div>
          <div class="sample-card">
            <h3>INPUT &amp; AI practice board</h3>
            <p>Includes a <code>#Q=[T](T)IZJSLO</code> queue: T in HOLD and CURRENT, IZJSLO in NEXT. Tap <strong>INPUT</strong> or <strong>SOLVE → AI</strong> on the rail to start immediately.</p>
            <a class="sample-cta" href="../../index.html#?d=${samples.input}&amp;screen=edit" target="_blank" rel="noopener">Open board ↗</a>
          </div>
        </div>`,
      },
    ],
  },

  // =========================================================================
  // 2. EDIT (en/edit.html)
  // =========================================================================
  {
    slug: 'edit',
    title: 'Edit the field',
    navTitle: 'Edit the field',
    kicker: 'Core Editing',
    color: '#06b6d4',
    lead: 'Learn how to draw with PAINT, place pieces with PIECE, reuse regions with SELECT, and manage pages with the right rail, UTILS, and FLAGS.',
    description: 'How to edit fields in Fumen Mobile Fork using PAINT, PIECE, SELECT, the right-side rail, UTILS, FLAGS, and page management.',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile Fork editor',
    keywords: 'PAINT PIECE SELECT Pen Erase Fill COMP TO PAINT TO MINO UTILS FLAGS Thumbnails Undo Redo',
    sections: [
      {
        id: 'edit-overview',
        title: 'Edit screen layout',
        keywords: 'layout rail tray palette bottom bar',
        html: `${shot({
          file: 'editor.png',
          alt: 'Edit screen at phone width. To the right of the field are Import and Export, ADD, INSERT, COPY, CUT, UTILS, INPUT, SOLVE, PIECE, SELECT, PAINT, and the palette; the PAINT context tools are below the field.',
          caption: 'Edit screen. Click or hover a numbered pin to highlight its role. Click the screenshot to zoom.',
          pins: [
            { id: 1, x: 78.5, y: 5, label: 'Import & Export', desc: 'Down arrow opens Import; up arrow opens Export' },
            { id: 2, x: 78.5, y: 42, label: 'Right rail & palette', desc: 'Page actions, UTILS, INPUT/SOLVE, editing modes, and color palette' },
            { id: 3, x: 42, y: 88, label: 'Context tool tray', desc: 'Mode-specific tools below the field (tap active PAINT or SELECT again to hide)' },
            { id: 4, x: 49, y: 97, label: 'Bottom page bar', desc: 'List (long-press for Tree), Undo/Redo, page indicator & Thumbnails, +, Settings, Menu' },
          ],
        })}
        <h3>Four editing modes</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Mode</th><th>Primary actions</th></tr></thead>
            <tbody>
              <tr><td><strong>PAINT</strong></td><td>Draw freely with Pen, Erase, Fill, Fill row, COMP, and TO PAINT / TO MINO.</td></tr>
              <tr><td><strong>PIECE</strong></td><td>Spawn pieces from the palette and move, rotate (including 180° in SRS+), Hold, Soft drop, or Hard drop. Use <strong>Delete</strong> to remove or <strong>RESPAWN</strong> to reset the piece. Pressing <strong>+</strong> in PIECE grays out the field on the next page.</td></tr>
              <tr><td><strong>INPUT</strong></td><td>Operate the queue's CURRENT piece directly with live stats, garbage, and AI Guide. See <a href="./input.html">INPUT mode</a>.</td></tr>
              <tr><td><strong>SELECT</strong></td><td>Drag a rectangle on the field to copy, cut, rotate, mirror, and stamp reusable parts.</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">Tap the active <strong>PAINT</strong> or <strong>SELECT</strong> button again to toggle the context tray below the field. While hidden, the rise row below the field appears and can be edited with PAINT. If the tray does not fit, buttons collapse to icons and scroll horizontally.</p>`,
      },
      {
        id: 'paint',
        title: 'Draw with PAINT & convert SPAWN minos',
        keywords: 'Pen Erase Fill Fill row COMP TO PAINT TO MINO CANCEL keep gray eraser',
        html: `        <div class="cards">
          <div class="card"><h3>Pen</h3><p>Pick from seven piece colors, black, or gray, then tap or drag to place blocks. A drag that starts on a cell of the selected color erases instead.</p></div>
          <div class="card"><h3>Erase</h3><p>Remove blocks. When <strong>Delete spawn mino when an eraser drag passes over it</strong> is on, dragging over a SPAWN piece removes it too.</p></div>
          <div class="card"><h3>Fill &amp; Fill row</h3><p>Fill paints the connected same-color area; Fill row paints the row but leaves the tapped column as a hole (drag vertically for several rows). Pick black (empty) to clear instead.</p></div>
          <div class="card"><h3>COMP</h3><p>Completed rows light up even before you confirm the shape. Mark four cells, then touch another cell to infer the tetromino and confirm it in its color. Long-press to clear colored blocks and SPAWN pieces while keeping gray blocks.</p></div>
        </div>
        <div class="callout info">
          <span class="callout-title">Protect gray blocks while painting or erasing</span>
          When <strong>Keep gray blocks that a drag passes over</strong> is enabled in Settings, drags started on a non-gray cell will not recolor or erase gray blocks. Start on a gray cell to edit it normally.
        </div>
        <p class="note">Palette long-press: a color spawns that piece and switches to PIECE, black clears the field and SPAWN mino, and gray turns every block gray.</p>
        <h3 id="spawn-convert">Spawn mino ⇄ blocks</h3>
        <ul>
          <li><strong>TO PAINT:</strong> Converts the current SPAWN mino into four painted blocks at the same cells. On pages with Lock off, the blocks also remain on later pages, and on <code>#Q=</code> pages NEXT consumption changes (a toast tells you).</li>
          <li><strong>TO MINO:</strong> Available when no SPAWN mino is active; highlights eligible four-cell shapes on the board so you can tap one to convert it back into a SPAWN mino (the button changes to <strong>CANCEL</strong> while picking; press it again to stop).</li>
          <li>In PAINT you can drag a SPAWN mino to move it, or tap it with Erase to remove it.</li>
          <li>Also available via <strong>Spawn mino / blocks</strong> in UTILS or the assigned keyboard shortcut (default <kbd>B</kbd>).</li>
        </ul>`,
      },
      {
        id: 'rail',
        title: 'The right-side rail',
        keywords: 'ADD INSERT COPY CUT UTILS FLAGS INPUT SOLVE PIECE SELECT PAINT long press',
        html: `        <div class="table-wrap">
          <table>
            <thead><tr><th>Button</th><th>Tap / Click</th><th>Long press</th></tr></thead>
            <tbody>
              <tr><td><strong>Import</strong> (↓)</td><td>Open the <strong>Import</strong> modal (clipboard, image crop, text)</td><td>—</td></tr>
              <tr><td><strong>Export</strong> (↑)</td><td>Open the <strong>Export</strong> modal (share URL, fumen, image, other sites)</td><td>—</td></tr>
              <tr><td><strong>ADD</strong></td><td>Insert a blank page after the current page (use the bottom <strong>+</strong> to carry the field over)</td><td>—</td></tr>
              <tr><td><strong>INSERT</strong></td><td>Insert a clipboard fumen, URL, text field, or field image as the next page</td><td>Replace all pages with the loaded data</td></tr>
              <tr><td><strong>COPY</strong></td><td>Copy the current page in fumen v115 format</td><td>Copy all pages</td></tr>
              <tr><td><strong>CUT</strong></td><td>Copy and delete the current page</td><td>Cut all pages</td></tr>
              <tr><td><strong>UTILS</strong></td><td>Open the panel for Mirror, Convert to gray, page deletions, Slide, Comment, and TETR.IO Replay</td><td>—</td></tr>
              <tr><td><strong>FLAGS</strong></td><td>Toggle Key page / Reference page, Lock, Rise, and Mirror flag (hidden by default; turn on <strong>Show FLAGS</strong> in Settings)</td><td>—</td></tr>
              <tr><td><strong>INPUT</strong></td><td>Switch to INPUT mode</td><td>—</td></tr>
              <tr><td><strong>SOLVE</strong></td><td><a href="./ai.html">AI / PC Finder / Cover</a></td><td>—</td></tr>
              <tr><td><strong>PIECE, SELECT, PAINT</strong></td><td>Switch editing mode</td><td><strong>PIECE</strong>: delete SPAWN mino (in INPUT, reset field and piece)</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">When rail text does not fit on screen, buttons automatically switch to icons only. Long-pressing left/right movement in PIECE repeats according to your DAS/ARR settings.</p>`,
      },
      {
        id: 'select',
        title: 'Rectangle selection & reusable parts (SELECT)',
        keywords: 'SELECT rectangle stamp parts pin transparent rotate mirror Esc',
        html: `${shot({
          file: 'select.png',
          alt: 'SELECT mode selecting a 5x4 area at the bottom left of the field, showing dimensions and copy, cut, rotate, and mirror controls.',
          caption: 'SELECT. Inspect the selection size and block count, then copy, cut, rotate, or mirror.',
        })}
        <ol class="steps">
          <li>Switch to <strong>SELECT</strong> and drag across the field from start to end.</li>
          <li>Choose Copy, Cut, Rotate left, Rotate right, or Mirror in the context tray.</li>
          <li>Copied or cut regions are saved into the palette's 9 part slots. When they are full, the oldest unpinned part is replaced. Select a part slot and tap the board to stamp it.</li>
          <li>Long-press a part slot, or tap its pin, to pin it. Use the bottom palette switch to toggle whether empty cells in a part stay transparent when stamped.</li>
          <li>Active selection/part/Slide previews commit automatically when you switch modes, pages, or screens. Press <kbd>Esc</kbd> to cancel instead.</li>
          <li>Delete a selection with <kbd>Delete</kbd> / <kbd>Backspace</kbd>, the eraser, or a right-click.</li>
        </ol>`,
      },
      {
        id: 'utils-flags',
        title: 'UTILS and FLAGS',
        keywords: 'UTILS FLAGS mirror gray delete comments Slide Comment Lock Rise Mirror Key page Reference page pin',
        html: `${shot({
          file: 'utils.png',
          alt: 'PC Edit screen with the UTILS panel open, showing Apply to this page, Apply to all pages, Delete, Editing modes, TETR.IO Replay, and the header pin button.',
          caption: 'UTILS panel. Drag the header to reposition it, or pin it to keep applying tools while editing.',
        })}
        <ul>
          <li><strong>Apply to this page:</strong> Mirror, Convert to gray, Delete non-gray (also removes SPAWN minos), Spawn mino / blocks, Clear.</li>
          <li><strong>Apply to all pages:</strong> Mirror, Replace comments, Reset comments (preserves tree data and supports Undo).</li>
          <li><strong>Delete:</strong> <strong>This page</strong> (choose <strong>Undo</strong> in the notice right after to restore it), <strong>Pages before this</strong>, <strong>Pages after this</strong>, <strong>All other pages</strong>, <strong>Reset all</strong>.</li>
          <li><strong>Editing modes:</strong> <strong>Slide</strong> opens the board shift tray (Up + gray, Up, Left, Right, Down, Done); <strong>Comment</strong> opens Blank / Inherit controls.</li>
          <li>Under <strong>Tools</strong>, open <a href="./ai.html#pc-finder">PC Finder</a> or <a href="./replay.html">TETR.IO Replay</a>.</li>
          <li><strong>FLAGS:</strong> Toggle <strong>Key page</strong> / <strong>Reference page</strong>, <strong>Lock</strong>, <strong>Rise</strong>, and <strong>Mirror flag</strong>. With Lock on, line clears apply when moving to the next page. The first page, and while tree management is on a page that starts a branch (its parent is not the previous page), cannot be a Reference page.</li>
        </ul>`,
      },
      {
        id: 'board-rate',
        title: 'Show board info and success rates',
        keywords: 'board info success rate PC rate cover rate perfect clear probability HEIGHT BLOCKS EMPTY MIN NEED Conditions to show T-SPIN TSD QUAD B2B',
        html: `        <p>While you edit, you can keep an eye on how often the board can be cleared (PC) and how often the shape of the colored minos can be built (COVER). Nothing is shown by default. In <a href="./reference.html#settings">User Settings</a>, turn on what you want to see in the <strong>Edit</strong> tab.</p>
        ${shot({
          file: 'board-rate.png',
          alt: 'Edit screen with board info, two lines of PC success rates, and the COVER success rate at the top of the field. PC is 22.22% in four lines and COVER is 66.67%.',
          caption: 'Worked out over every order of a bag (*p7). A four-line perfect clear succeeds in 22.22% of them, and this shape can be built in 66.67%.',
        })}
        <div class="table-wrap">
          <table>
            <thead><tr><th>Setting</th><th>Shown at the top of the field</th></tr></thead>
            <tbody>
              <tr><td><strong>Show board info</strong></td><td>Height (HEIGHT), blocks (BLOCKS), and empty cells (EMPTY). <code>4n</code> means the empty cells are a multiple of 4. <code>MIN 4L</code> means the cell count allows a perfect clear in 4 lines at the fewest.</td></tr>
              <tr><td><strong>Show PC success rate</strong></td><td>How often this board can end in a perfect clear, using the queue and settings of <a href="./ai.html#pc-finder">PC Finder</a>.</td></tr>
              <tr><td><strong>Show COVER success rate</strong></td><td>How often the colored minos of the current page can be built, using the queue and settings of <a href="./ai.html#cover">Cover</a>.</td></tr>
            </tbody>
          </table>
        </div>
        <ul>
          <li><strong>Tap to search:</strong> Tap a rate to set its lines and condition in SOLVE and start the search. You can go straight to the solutions or to the orders that fail.</li>
          <li><strong>Compare conditions:</strong> Under each switch, <strong>Conditions to show</strong> offers <strong>As in SOLVE</strong>, <strong>None</strong>, <strong>T-SPIN</strong>, <strong>TSS</strong>, <strong>TSD</strong>, <strong>TST</strong>, <strong>QUAD</strong>, and <strong>B2B</strong>. Each one you pick gets a line of its own and adds to the calculation time.</li>
          <li><strong>Lines for a perfect clear:</strong> Uses the largest line count the empty cells allow, up to <strong>Lines</strong> in SOLVE. When the minimum line count differs, its rate is shown next to it. When the queue is too short for the largest count, only the minimum is shown.</li>
          <li><strong>Thin letters on the right:</strong> The queue used and any settings changed from their defaults.</li>
          <li><strong>Values other than a rate:</strong> A single order shows <code>OK</code> or <code>NG</code>. <code>NEED 10</code> means the queue must have 10 pieces. <code>—</code> means the rate cannot be worked out here, such as COVER without colored minos.</li>
        </ul>`,
      },
      {
        id: 'pages-comments',
        title: 'Pages and comments',
        keywords: 'navigation Thumbnails insert Undo Redo comments max pages first page',
        html: `        <div class="cards">
          <div class="card"><h3>Move between pages</h3><p>Use the bottom left/right arrows. Long-press to jump to the first or last page.</p></div>
          <div class="card"><h3>Page thumbnails</h3><p>In Reader and Edit, tap the page counter (e.g. <strong>4 / 16</strong>) or <strong>Thumbnails</strong> in the menu to open a visual grid of all pages. While tree management is on, branches align on separate rows. Unavailable on single-page fumens.</p></div>
          <div class="card"><h3>Insert in the middle</h3><p><strong>+</strong> and <strong>INSERT</strong> insert between the current and next page even when later pages already exist.</p></div>
          <div class="card"><h3>Undo / Redo</h3><p>Use the bottom Undo/Redo buttons. In INPUT mode, piece placements undo/redo as whole moves, and history persists across screen switches.</p></div>
          <div class="card"><h3>Comments</h3><p>Write notes or <code>#Q=</code> queues in the comment field below the board. Edit inline across pages in List or batch-replace from UTILS.</p></div>
          <div class="card"><h3>Max pages</h3><p>Set a cap in User Settings; when adding pages exceeds it, the oldest leading pages are removed (the current page and later stay; 0 means unlimited).</p></div>
        </div>
        <div class="callout warn">
          <span class="callout-title">First-page metadata</span>
          Fumen-wide settings such as color scheme live on the first page. Reordering or deleting pages automatically carries those settings to the new first page.
        </div>`,
      },
    ],
  },

  // =========================================================================
  // 3. INPUT (en/input.html)
  // =========================================================================
  {
    slug: 'input',
    title: 'INPUT mode',
    navTitle: 'INPUT mode',
    kicker: 'Live Play & Practice',
    color: '#a855f7',
    lead: 'Play directly from a HOLD/NEXT queue with B2B/COMBO tracking, incoming garbage, ∞ 7bag, 7bag gray, state save pins, and shareable INPUT URLs.',
    description: 'How to use INPUT mode in Fumen Mobile Fork: HOLD/NEXT queue, B2B/COMBO, incoming garbage, ∞ 7bag, 7bag gray, state save pin, INPUT window, and share URLs.',
    ogImage: 'input.png',
    ogImageAlt: 'Fumen Mobile Fork INPUT screen',
    keywords: 'INPUT HOLD NEXT queue #Q= B2B COMBO Surge garbage 7bag gray save pin RESET Share URL',
    sections: [
      {
        id: 'input-overview',
        title: 'INPUT screen layout and basics',
        keywords: 'AI Guide HOLD NEXT B2B COMBO garbage gauge TETR.IO 7bag RESET pin',
        html: `${shot({
          file: 'input.png',
          alt: 'PC INPUT screen showing AI Guide, HOLD, B2B and COMBO on the left, the garbage gauge along the left edge of the field, NEXT, ∞ 7bag, 7bag gray, SOLVE, RESET with the save pin, and Back to Edit on the right, and a dashed AI Guide outline on the field.',
          caption: 'INPUT screen. Click or hover a numbered pin to see each control area.',
          pins: [
            { id: 1, x: 28.5, y: 8.5, label: 'AI Guide & engine switch', desc: 'Shows the AI best move on the board (tap to place)' },
            { id: 2, x: 28.5, y: 24, label: 'HOLD & B2B / COMBO', desc: 'Click to open the corresponding tab in the INPUT window' },
            { id: 3, x: 40, y: 55, label: 'Garbage gauge', desc: 'Shows queued incoming garbage lines (click to edit)' },
            { id: 4, x: 71.8, y: 20, label: 'NEXT', desc: 'Click to open the Piece queue tab in the INPUT window' },
            { id: 5, x: 71.8, y: 71, label: '∞ 7bag & 7bag gray', desc: 'Auto-refill random bags and gray out every 7 pieces' },
            { id: 6, x: 71.8, y: 82.5, label: 'Save pin & RESET', desc: 'Remember a state, or reset the board' },
          ],
        })}
        <ul>
          <li><strong>Start INPUT:</strong> Select <strong>INPUT</strong> on the Edit rail. Control the queue's CURRENT piece; hard-dropping advances to the next page and spawns the next piece.</li>
          <li><strong>Hold:</strong> Swaps CURRENT and HOLD. Once NEXT and CURRENT are exhausted, you can still pull out and place the held piece.</li>
          <li><strong>HOLD / NEXT shortcuts:</strong> Tap or click to open the <strong>Piece queue</strong> tab of the <a href="#input-window">INPUT window</a>. Long-press to apply a <code>#Q=</code> queue directly from the clipboard without opening the modal (existing non-queue comments are protected).</li>
          <li><strong>Replay button:</strong> While a replay is loaded in <a href="./replay.html">TETR.IO Replay</a>, a <strong>Replay / TETR.IO</strong> button appears above NEXT and takes you back to it.</li>
          <li><strong>AI Guide:</strong> Toggle from the button above HOLD. See <a href="./ai.html#ai-guide">INPUT AI Guide</a> for details.</li>
        </ul>`,
      },
      {
        id: 'input-stats-garbage',
        title: 'B2B, COMBO, and the garbage gauge',
        keywords: 'B2B COMBO Surge TSS TSD TST MINI SPIN ALL CLEAR garbage gauge cancel',
        html: `        <ul>
          <li><strong>Line clears, B2B &amp; COMBO:</strong> Below HOLD, INPUT displays the last clear or spin (<code>SINGLE</code>–<code>QUAD</code>, <code>TSS</code> / <code>TSD</code> / <code>TST</code>, <code>MINI</code>, <code>SPIN</code>, <code>ALL CLEAR</code>) along with B2B and COMBO counts. Active streaks highlight in green.</li>
          <li><strong>Rules by kick table:</strong>
            <ul>
              <li><strong>SRS+:</strong> Counts B2B as a chain (displayed as chain − 1), shows ⚡ when Surge is charged, and supports All-Mini+.</li>
              <li><strong>SRS:</strong> Detects T-Spins and tracks B2B as 0 or 1 (on/off).</li>
              <li><strong>Classic:</strong> No spin detection or B2B.</li>
            </ul>
          </li>
          <li><strong>Garbage gauge:</strong> Shown on the left edge of the board to indicate queued incoming garbage lines. Click it to open the <strong>Garbage</strong> tab of the INPUT window. Attack, cancelling, and rising always follow TETR.IO's model, whatever the kick table.</li>
        </ul>`,
      },
      {
        id: 'bag-and-pin',
        title: '∞ 7bag, 7bag gray, and state save pin',
        keywords: '∞ 7bag 7bag gray RESET save state pin practice',
        html: `        <div class="cards">
          <div class="card"><h3>∞ 7bag</h3><p>Automatically refills the queue with randomized 7-piece bags so you can keep practicing uninterrupted. Turning it on over an ordinary comment replaces the comment with a random queue.</p></div>
          <div class="card"><h3>7bag gray</h3><p>Available while ∞ 7bag is on. Groups pages every 7 pieces and grays out completed bags automatically. Playing from an earlier page continues on a working copy (a branch while tree management is on) and leaves later pages intact. Pages with garbage set are not grouped.</p></div>
          <div class="card"><h3>RESET</h3><p>Clears the current page's field and CURRENT piece. With ∞ 7bag off, the queue (<code>#Q=</code> comment) is cleared too; with it on, a fresh random queue is dealt. If the save pin holds a state, RESET restores it instead.</p></div>
          <div class="card"><h3>State save pin</h3><p>Tap the pin beside RESET to remember the current board, queue, stats, and incoming garbage (with ∞ 7bag on, RESET re-deals only the queue). Tap again to overwrite; long-press to clear. The state is lost on reload or when another fumen is loaded.</p></div>
        </div>`,
      },
      {
        id: 'input-window',
        title: 'INPUT window & state share URL',
        keywords: 'INPUT window Piece queue B2B COMBO Garbage segment Share URL autosave',
        html: `        <p>Selecting HOLD/NEXT, B2B/COMBO, or the garbage gauge opens the tabbed INPUT window directly on the matching tab.</p>
        ${shot({
          file: 'input-window.png',
          alt: 'INPUT window on the Garbage tab with Share at the top right, Piece queue, B2B / COMBO, and Garbage tabs, line count and hole column segments, Add segment, Clear all, and total lines.',
          caption: 'INPUT window (Garbage tab). Switch among the three tabs at the top, or use Share to copy a single-page INPUT URL.',
        })}
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tab</th><th>What you can do</th></tr></thead>
            <tbody>
              <tr><td><strong>Piece queue</strong></td><td>Edit HOLD, CURRENT, and NEXT slots, or toggle <strong>#Q=</strong> to edit the raw text directly with cursor-aware piece buttons. Use <strong>Paste</strong> and <strong>Copy</strong> for clipboard transfer. Changes write to the page comment when leaving the tab or closing; if CURRENT is empty on close, the first NEXT piece moves into CURRENT.</td></tr>
              <tr><td><strong>B2B / COMBO</strong></td><td>Set B2B and COMBO chain counts. SRS+ accepts any count, SRS accepts 0 or 1, and Classic disables B2B. Changes revert in one Undo.</td></tr>
              <tr><td><strong>Garbage</strong></td><td>Each segment is one incoming attack (up to 10 segments, 1–20 lines each). Configure lines and hole column (fixed or Random), then use <strong>Add segment</strong> or <strong>Clear all</strong>. Locking a piece without clearing lines raises segments from the bottom (up to 8 lines at once by default); a piece that clears lines raises nothing and cancels garbage by its attack.</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout ok">
          <span class="callout-title">Share: copy the complete INPUT state as a URL</span>
          Press <strong>Share</strong> at the top right to copy a single-page URL containing the board, queue, incoming garbage, B2B/COMBO, and rules. Opening it jumps straight into Edit's INPUT mode with the same state. On supported browsers, use the adjacent icon for native sharing, or bind <strong>Copy INPUT share URL</strong> in Keys settings. Pages with very long comments cannot be shared.
        </div>
        <ul>
          <li><strong>Autosave:</strong> INPUT state is stored automatically in browser autosave so reloading resumes where you left off.</li>
          <li>If a shared URL uses a different kick table than yours, a notice is shown without changing your own setting.</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 4. LIST / TREE / SIDE PANEL (en/tree.html)
  // =========================================================================
  {
    slug: 'tree',
    title: 'List, Tree & PC side panel',
    navTitle: 'List, Tree & Side panel',
    kicker: 'Pages & Branching',
    color: '#22c55e',
    lead: 'Review every page in List, build and reorder branches in Tree, and keep List or Tree docked beside Edit in the PC side panel.',
    description: 'How to use List view, Tree view (branching, lane reordering, move/delete scopes), and the PC side panel in Fumen Mobile Fork.',
    ogImage: 'tree-view.png',
    ogImageAlt: 'Fumen Mobile Fork Tree view',
    keywords: 'List Tree branch tree management lane reorder node move delete descendants #TREE= side panel zoom',
    sections: [
      {
        id: 'list-view',
        title: 'Organize all pages in List',
        keywords: 'List cards reorder comments replace view settings trim top blank zoom',
        html: `        <p>Open it with <strong>List</strong> at the left of the bottom bar.</p>
        ${shot({
          file: 'list-view.png',
          alt: 'PC List view showing seven page cards horizontally with comments, and the bottom bar with the Field, List, and Tree tabs, UTILS, Import, Export, Settings, and Menu.',
          caption: 'List view. Review boards and comments side by side, reorder pages, or run UTILS actions.',
        })}
        <ol class="steps">
          <li>Select a card once to make it active; select the active card again (or click <strong>#page</strong>) to open that page in Edit.</li>
          <li>Drag cards (long-press first on touch) to reorder pages (disabled while tree management is on).</li>
          <li>Edit comments directly on each card. Consecutive edits on the same card group into one Undo step.</li>
          <li>Use <strong>UTILS</strong> in the bottom bar to mirror, gray out, clear, batch-replace or reset comments, delete pages, or open TETR.IO Replay without leaving List.</li>
          <li>Open <strong>View settings</strong> (bottom right) to toggle <strong>Trim top blank</strong> and adjust <strong>Zoom</strong> (snaps near 100%; tap the percentage to reset). <kbd>Ctrl</kbd>+wheel or pinching also zooms.</li>
        </ol>`,
      },
      {
        id: 'tree-view',
        title: 'Manage branches in Tree',
        keywords: 'Tree branch green orange blue delete lane reorder root gray out + button',
        html: `        <ol class="steps">
          <li>Choose <strong>Tree</strong> in the bottom bar (in a narrow Edit, long-press the <strong>List</strong> button).</li>
          <li>If it says "Tree management is off", press <strong>Turn on tree management</strong>.</li>
          <li>Use the colored buttons attached to a node to extend or branch from it.</li>
        </ol>
        ${shot({
          file: 'tree-view.png',
          alt: 'Six pages in Tree with a branch from page 3 and scope controls at bottom left.',
          caption: 'Tree view. Click or hover a numbered pin to see each control.',
          pins: [
            { id: 1, x: 11, y: 4, label: 'Node header strip', desc: 'Drag handle, #page jump link, and Delete page icon' },
            { id: 2, x: 11.5, y: 29.5, label: 'Continue (green) & Branch (orange)', desc: 'Click to add; drop a dragged node to move' },
            { id: 3, x: 9, y: 38, label: 'Duplicate (blue)', desc: 'Click to duplicate the page; during drag, turns into a sibling branch target' },
            { id: 4, x: 15.8, y: 86, label: 'Move/Delete scope & Undo/Redo', desc: 'Switch Node only, Node & descendants, or Descendants only' },
            { id: 5, x: 92, y: 82, label: 'solver button & View settings', desc: 'Run AI from the active node, or adjust zoom and Gray out with + button' },
          ],
        })}
        <h3>Add, move, and delete controls</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Control</th><th>Click</th><th>Drop a dragged node onto it</th></tr></thead>
            <tbody>
              <tr><td><span class="dot green"></span>Green +</td><td>Add a page right after the node (between it and its first child, if any)</td><td>Move as the next node</td></tr>
              <tr><td><span class="dot orange"></span>Orange branch button</td><td>Shown on nodes with children; add a new branch from the node</td><td>Move into a new branch</td></tr>
              <tr><td><span class="dot blue"></span>Blue duplicate (below node)</td><td>Duplicate just that page as the sibling branch below it</td><td>Becomes a blue + to move as a sibling branch under the same parent</td></tr>
              <tr><td><span class="dot red"></span>Delete page (top right of header)</td><td>Delete the selected Move/Delete scope (can <strong>Undo</strong> from the toast)</td><td>—</td></tr>
            </tbody>
          </table>
        </div>
        <h3>Dragging nodes and reordering branches</h3>
        <ul>
          <li><strong>Start dragging:</strong> Drag the node's top header strip (on touch devices, you can also long-press the card). Clicking the strip selects the node without leaving Tree; clicking <strong>#page</strong>, or clicking the selected node's card again, opens that page in Edit.</li>
          <li><strong>Reorder branch lanes:</strong> Drag a node up or down until a guide line appears between sibling branches from the same fork, then release. Only branch order changes; parent-child links stay intact. With <strong>Node only</strong> or <strong>Node &amp; descendants</strong>, the grabbed node's branch at the nearest fork to its left moves; with <strong>Descendants only</strong>, the top branch of the first fork at or after the grabbed node moves.</li>
          <li><strong>Move/Delete scope:</strong> Use the <strong>Move/Delete</strong> chip at the bottom left to choose <strong>Node only</strong>, <strong>Node &amp; descendants</strong>, or <strong>Descendants only</strong>. <strong>Descendants only</strong> keeps the selected node in place and moves/deletes only its children (green + works with one direct child, or multiple child subtrees onto a leaf target preserving order).</li>
          <li><strong>Add root tree:</strong> Use the dashed + card to start an independent root for separate setups or bags in the same fumen. Drop a node on this card to make it an independent root.</li>
          <li><strong>Protection &amp; disabling:</strong> A delete that would remove every page is refused (in <strong>Descendants only</strong>, nodes without children cannot be deleted or moved). Turning off <strong>Tree management</strong> in <strong>View settings</strong> deletes the tree structure after a confirmation. Undo restores it.</li>
          <li><strong>View settings:</strong> Bottom-right settings control <strong>Tree management</strong>, <strong>Trim top blank</strong>, <strong>Gray out with + button</strong> (grays remaining blocks after line clears on pages created with + or INSERT in Tree and Edit), and <strong>Zoom</strong>.</li>
        </ul>
        <div class="callout danger">
          <span class="callout-title">Important: how tree data is stored (#TREE=)</span>
          In exported fumens, the tree is saved at the end of the first page's comment as <code>#TREE=...</code> (it is not shown in the app's comment field). Do not delete or alter this token when editing in other tools. A warning appears when the tree is too large to save completely.
        </div>`,
      },
      {
        id: 'side-panel',
        title: 'Use the PC side panel',
        keywords: 'side panel desktop 1024px resize divider double click List tab Tree tab',
        html: `        <p>On desktop screens, keep List or Tree open on the left while editing the board on the right.</p>
        ${shot({
          file: 'editor-side-panel.png',
          alt: 'Page 1 selected in the Tree panel on the left and open in Edit on the right.',
          caption: 'PC side panel (Tree tab). Pick any node on the left and edit it immediately on the right.',
        })}
        <ol class="steps">
          <li>Click <strong>Show side panel</strong> at the top of Edit.</li>
          <li>Choose the <strong>List</strong> or <strong>Tree</strong> tab (if tree management is off, press <strong>Turn on tree management</strong> in the Tree tab).</li>
          <li>Select any card or node to sync the right-hand editor and comments in real time.</li>
        </ol>
        <ul>
          <li><strong>Resize:</strong> Drag the divider on the right edge of the panel. Double-click the divider to reset to automatic width.</li>
          <li><strong>Panel controls:</strong> Bottom left has Undo/Redo (plus Move/Delete scope chips in Tree); bottom right has View settings (plus the solver button on the Tree tab while tree management is on).</li>
          <li><strong>Responsive behavior:</strong> Automatically hides below 1024px width and reappears when the window widens again.</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 5. AI (en/ai.html)
  // =========================================================================
  {
    slug: 'ai',
    title: 'SOLVE — AI, PC Finder & Cover',
    navTitle: 'SOLVE / AI',
    kicker: 'Search tools',
    color: '#3b82f6',
    lead: 'Use AI to choose a move, PC Finder to empty the field, or Cover to test a specific build.',
    description: 'Learn to compare AI moves, find perfect clears, measure setup coverage and practice with AI Guide.',
    ogImage: 'cold-clear.png',
    ogImageAlt: 'Fumen Mobile Fork AI menu',
    keywords: 'Cold Clear Sold Slear Sequence Search Branch Search Get Score AI Guide Evaluation strategy Search budget Think time Speculate +1bag',
    sections: [
      {
        id: 'solve',
        title: 'Which SOLVE tab should I use?',
        keywords: 'light bulb perfect clear probability build queue notation',
        html: `        <p>Open the starting page in Edit and tap <strong>SOLVE</strong> on the right. Look for the light bulb on narrow screens.</p>
        <div class="cards">
          <div class="card"><h3><a href="#ai-searches">AI →</a></h3><p>What should I play next? Preview a line or score your own placement.</p></div>
          <div class="card"><h3><a href="#pc-finder">PC Finder →</a></h3><p>Can I empty the board? Find placements that fill the gaps.</p></div>
          <div class="card"><h3><a href="#cover">Cover →</a></h3><p>Which queues can build this setup? Compare alternatives under identical rules.</p></div>
        </div>
        <h3>Read a queue</h3>
        <p>In <code>#Q=[T](I)LO</code>, HOLD is T, CURRENT is I and NEXT is L then O. Choose <strong>Slots</strong> to edit individual entries or <strong>Quiz (#Q=)</strong> to type the whole string.</p>
        <p>In <strong>Pattern (*p7)</strong>, <code>[IOT]p2</code> gives six ordered pairs of distinct pieces and <code>*p7</code> gives all 5,040 orders of a bag. In AI, <strong>Draw</strong> samples one sequence for CURRENT and NEXT, keeping HOLD. Use PC Finder or Cover for success rates across orders.</p>
        <p class="note">If you see a notice about input from another page, check the starting page. Choose <strong>Use this page</strong> to use its queue.</p>`,
      },
      {
        id: 'pc-finder',
        title: 'Find a perfect clear with PC Finder',
        keywords: 'PC rate Minimal Find minimal set Lines all clear Presets Pick',
        html: `        <ol class="steps">
          <li><a href="../../index.html#/edit?d=${samples.pc}" target="_blank" rel="noopener">Open a field with two empty columns ↗</a>. Select <strong>SOLVE → PC Finder</strong> or <strong>UTILS → PC Finder</strong>.</li>
          <li>Set <strong>Lines</strong> to 4 and replace the pattern with <code>OO</code>. Eight empty cells need two pieces.</li>
          <li>Press <strong>Search</strong>. Look for one success and a possible PC. Tap the diagram to preview the steps.</li>
          <li>Every solution in the list will be imported. To keep only some of them, switch to <strong>Pick</strong> and select them. Import the completed diagram directly or turn on <strong>Import options → Include intermediate steps</strong> before choosing <strong>Import</strong>.</li>
        </ol>
        ${shot({
          file: 'pc-finder.png',
          alt: 'One OO solution fills the two left columns. All of them are set to be imported.',
          caption: 'Tap the diagram to preview. Switch to Pick to import only some of the solutions.',
        })}
        <p><strong>Search unavailable?</strong> Check for blocks above Lines and uncleared rows. The number of empty cells in the region must be divisible by four. Choose SRS or SRS+ in <a href="./reference.html#settings">Settings</a>.</p>
        <p>For multiple queues, keep undecided orders separate from failures. To get the <strong>Minimal</strong> filter, turn on <strong>Find minimal set</strong> before searching a pattern. The filter shows a small set of solutions that covers every successful order. If time ran out before proving minimality, a smaller set may exist.</p>
        <p id="presets"><strong>Presets:</strong> Keep up to 12 sets of conditions you use often with <strong>+ Save current</strong>. When the queue is entered as a pattern, the pattern and Initial HOLD are saved too. Tap a preset to apply it, and use <strong>Edit</strong> to delete one. Cover has presets of its own.</p>
        <p>To see the rate while you edit, <a href="./edit.html#board-rate">show success rates at the top of the field</a>.</p>`,
      },
      {
        id: 'cover',
        title: 'Compare setups with Cover',
        keywords: 'coverage build probability Mirror Condition Current page Multi-page Congruent split Minimal split pieces cleared row floating Presets',
        html: `        <ol class="steps">
          <li><a href="../../index.html#/edit?d=${samples.cover}" target="_blank" rel="noopener">Open two O pieces side by side ↗</a>. Select <strong>SOLVE → Cover</strong>.</li>
          <li>Check that Source is <strong>Current page</strong>. Gray cells are the starting terrain. The colored cells are the pieces to place.</li>
          <li>Enter <code>OO</code> as the pattern and press <strong>Search</strong>. Tap the successful setup to inspect its two moves.</li>
        </ol>
        ${shot({
          file: 'cover-finder.png',
          alt: 'Cover shows a successful two-move build of the setup on page one with OO.',
          caption: 'One success in one order. Edit the conditions to try another pattern.',
        })}
        <h3>Compare alternatives</h3>
        <p>To compare completed diagrams drawn in color on identical gray terrain across pages, set Source to <strong>Multi-page</strong>. Turn off <strong>All pages</strong> to limit the range with <strong>From</strong> and <strong>To</strong>.</p>
        <p>On symmetric terrain, turn on <strong>Mirror</strong> to test the mirrored builds too and show separate <strong>Normal</strong> and <strong>Mirror</strong> rates. A T-Spin or Quad <strong>Condition</strong> requires that clear during the build itself.</p>
        <h3 id="split-pieces">Pieces split by a cleared row</h3>
        <p>A piece placed after a line clear can end up in separate parts, above and below the row that was cleared. Draw it that way, with every part in the color of that one piece. When the rows between the parts are full on the finished diagram, Cover reads the parts as one piece. It judges placement and spins on the board after the clear.</p>
        <p><a href="../../index.html#/edit?d=${samples.split}" target="_blank" rel="noopener">Open a diagram with a split T ↗</a>. Enter <code>LT</code> as the pattern, press <strong>Search</strong>, and tap the setup. L clears one line first, then T clears two (TSD).</p>
        <h3>Search by shape alone (Congruent)</h3>
        <p>If the colored cells cannot be split into pieces, or can be split in more than one way, set Source to <strong>Congruent</strong>. It looks only at the shape of the colored cells and tries every way to split it into pieces, including pieces split by a cleared row.</p>
        <ol class="steps">
          <li><a href="../../index.html#/edit?d=${samples.congruent}" target="_blank" rel="noopener">Open a 4×4 shape ↗</a>. In <strong>SOLVE → Cover</strong>, set Source to <strong>Congruent</strong>.</li>
          <li>Enter <code>*p4</code> as the pattern and press <strong>Search</strong>.</li>
          <li>The results list only the splits your queues can build, numbered from <strong>#1</strong>. Tap a card to inspect how it is built.</li>
        </ol>
        ${shot({
          file: 'cover-congruent.png',
          alt: 'Congruent searching a 4×4 shape with *p4, listing the 24 buildable splits from #1.',
          caption: 'The queues can build 24 splits. Minimal narrows them to the fewest that cover every successful order.',
        })}
        <p>Press <strong>Minimal</strong> to show only the smallest set of splits that covers every successful order. <strong>Select Minimal</strong> marks that set for import.</p>
        <p>Overall coverage counts each order once if any setup works, even when several succeed. Copy the orders no setup builds to investigate other options.</p>
        <div class="callout info"><strong>Import from PC Finder and Cover</strong><br>With Tree off, the results are inserted after the starting page (with <strong>Pick</strong>, in the order you selected them). Each result starts from the starting board. With <a href="./tree.html#tree-view">Tree</a> on, result-only imports line up on one lane, or branch from the starting page with <strong>Import as branches</strong>. With <strong>Include intermediate steps</strong>, each result branches from the starting page. If the starting point changes, return to that page or run the search again.</div>`,
      },
      {
        id: 'ai-engines',
        title: 'Choosing between Cold Clear and Sold Slear',
        keywords: 'Cold Clear Sold Slear comparison SRS SRS+ all-spin 180 rotation',
        html: `        <p>Open <strong>SOLVE → AI</strong> in Edit, or use the light bulb in Tree or the side panel. The <strong>AI engine</strong> you select under <strong>Advanced settings</strong> also powers AI Guide in INPUT and analysis in Replay.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Attribute</th><th>Cold Clear</th><th>Sold Slear 1.4</th></tr></thead>
            <tbody>
              <tr><td><strong>Assumed rules</strong></td><td>SRS (T-Spin focused)</td><td>SRS+, 180° rotation, All-Spin (TETR.IO S2)</td></tr>
              <tr><td><strong>Recommended kick table</strong></td><td>SRS / SRS+ (warns in Classic)</td><td>SRS+ (elsewhere, warns that suggested moves may be unreachable)</td></tr>
              <tr><td><strong>Minimum NEXT pieces</strong></td><td>0+</td><td>At least 1 NEXT piece required</td></tr>
              <tr><td><strong>Compute setting</strong></td><td><strong>Think time</strong> (100ms–2s)</td><td><strong>Search budget</strong> (<strong>Standard</strong> = deterministic fixed budget, or 100–2000ms)</td></tr>
              <tr><td><strong>Engine options</strong></td><td>Hold usage, <strong>Evaluation strategy</strong> (Default / Fast), Speculate</td><td>— (always uses Hold)</td></tr>
              <tr><td><strong>Top candidates</strong></td><td>1–20</td><td>1–20</td></tr>
            </tbody>
          </table>
        </div>
        <p class="note">If the kick table does not match, use <strong>Change kick table</strong> in the warning to open Settings.</p>
        ${shot({
          file: 'cold-clear.png',
          alt: 'AI tab of SOLVE at phone width, showing Sequence Search, Branch Search, Get Score, Queue, Think time, and the folded Advanced settings.',
          caption: 'AI tab of SOLVE. Choose a search mode, then check the queue and think time. Open Advanced settings to change the engine and finer options.',
        })}`,
      },
      {
        id: 'ai-searches',
        title: 'Three search modes & Queue',
        keywords: 'Sequence Search Branch Search Get Score Queue HOLD CURRENT NEXT +1bag Clear',
        html: `        <div class="cards">
          <div class="card"><h3>Sequence Search</h3><p>Preview one continuation through the queue.</p></div>
          <div class="card"><h3>Branch Search</h3><p>Set the number of candidates and select the lines to keep.</p></div>
          <div class="card"><h3>Get Score</h3><p>Place the CURRENT piece on a supporting surface. Choose <strong>Apply score</strong> to record its evaluation in the comment.</p></div>
        </div>
        <p class="note">Searches need a page with Lock on (Mirror and Rise off) and no uncleared complete lines. If something is missing, <strong>Set queue</strong> and <strong>Turn Lock on</strong> buttons appear in the menu. Choose a mode and press <strong>Search</strong>. Use <strong>Import</strong> to add a sequence or selected branches to Tree. Close the preview to leave them out.</p>

        <h3 id="ai-queue">Editing Queue</h3>
        <ul>
          <li>Select HOLD, CURRENT, or NEXT and tap the <strong>I O T L J S Z</strong> buttons, or switch to <strong>Quiz (#Q=)</strong> mode to edit the text directly with cursor-aware piece buttons. Changing CURRENT respawns the board piece.</li>
          <li>Use <strong>Paste</strong> and <strong>Copy</strong> to exchange <code>#Q=</code> strings or piece sequences via the clipboard.</li>
          <li><strong>Clear</strong> clears the active slot (or the whole queue in <strong>#Q=</strong> mode), and <strong>+1bag</strong> appends a random 7-piece bag to NEXT (in slot mode, while the NEXT slot is selected).</li>
          <li>Set <strong>B2B</strong> and <strong>Combo</strong> under <strong>Advanced settings</strong> to match your position. Changes save to the page comment on <strong>Close</strong> or search start and support Undo.</li>
          <li>On pages with a non-queue comment, choose <strong>Clear comment and edit queue</strong> or <strong>Paste #Q= to replace comment</strong> first.</li>
        </ul>`,
      },
      {
        id: 'ai-settings',
        title: 'Search settings guide',
        keywords: 'Hold usage NEXT pieces Think time Evaluation strategy Default Fast Speculate Search budget Top candidates',
        html: `        <p>Hold usage, the number of NEXT pieces, Evaluation strategy, and Speculate are under <strong>Advanced settings</strong>.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Setting</th><th>What it does</th><th>Recommended starting point</th></tr></thead>
            <tbody>
              <tr><td><strong>Hold usage</strong></td><td>Allow Hold during search (Cold Clear)</td><td>On to match live play</td></tr>
              <tr><td><strong>Up to N NEXT pieces</strong></td><td>Cap how many known NEXT pieces the AI sees (Cold Clear: 0–30, Sold Slear: 1–30)</td><td>Match your visible preview count</td></tr>
              <tr><td><strong>Think time</strong></td><td>Time per move from 100ms to 2s (Cold Clear)</td><td>Start at 1s; shorten for speed or lengthen for depth</td></tr>
              <tr><td><strong>Evaluation strategy</strong></td><td><strong>Default</strong> or <strong>Fast</strong> (Cold Clear). Fast favors downstacking and combos over T-Spins</td><td>Default for general use</td></tr>
              <tr><td><strong>Speculate</strong></td><td>Speculate beyond known pieces (Cold Clear)</td><td>Helpful when NEXT is short</td></tr>
              <tr><td><strong>Search budget</strong></td><td><strong>Standard</strong> (2,048 fixed, same move every time) or 100–2000ms (Sold Slear)</td><td>Start with Standard</td></tr>
              <tr><td><strong>Top candidates</strong></td><td>Number of branches kept in Branch Search (1–20, default 5)</td><td>Higher values increase runtime and tree size</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout warn">
          <span class="callout-title">If searches take too long</span>
          Reduce Think time / Search budget, Top candidates, or queue length—especially for Branch Search. First-time AI use requires an internet connection to fetch the WebAssembly engine.
        </div>`,
      },
      {
        id: 'ai-guide',
        title: 'INPUT AI Guide',
        keywords: 'AI Guide dashed outline best move tap place Waiting Thinking Showing No queue Clear lines',
        html: `        <p>Turn on <strong>AI Guide</strong> above HOLD in INPUT mode to display the AI's recommended move as translucent blocks with a dashed outline right on the board.</p>
        <ul>
          <li><strong>Tap to place:</strong> Tap or click the displayed guide on the board to place CURRENT there directly. If the move uses Hold, Hold executes automatically before placement, with spin detection intact.</li>
          <li><strong>Recalculation:</strong> Recomputes after every locked piece. Pressing Hold manually keeps the current guide visible until you lock.</li>
          <li><strong>Status indicators:</strong> The switch on the button shows on/off; while on, it reads <strong>Waiting</strong>, <strong>Thinking…</strong>, or <strong>Showing</strong>. When unavailable, a red reason appears (<strong>No queue</strong>, <strong>Wrong piece</strong>, <strong>Page flags</strong>, <strong>Need NEXT</strong>, <strong>Clear lines</strong>, <strong>No move</strong>, <strong>Previewing</strong>, or <strong>AI error</strong>).</li>
          <li><strong>Engine switch:</strong> Tap the engine name below the button to switch engines (not during a search or replay analysis).</li>
          <li><strong>Shared settings:</strong> Uses the AI tab’s selected engine, Hold usage, NEXT count, and think time / budget along with the page's B2B and Combo state.</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 6. IMPORT / EXPORT (en/io.html)
  // =========================================================================
  {
    slug: 'io',
    title: 'Import, export & share',
    navTitle: 'Import & export',
    kicker: 'Data & Images',
    color: '#f97316',
    lead: 'Import from clipboard, direct text, or cropped field screenshots; export share URLs, live PNG/GIF previews, tetgram raw data, and external links.',
    description: 'How to import (clipboard, image crop confirmation, direct text) and export (share URL, PNG/GIF preview, tetgram, external sites) in Fumen Mobile Fork.',
    ogImage: 'import-export.png',
    ogImageAlt: 'Fumen Mobile Fork export modal',
    keywords: 'Import Export clipboard text image crop file picker PNG GIF preview TinyURL tetgram Hard Drop Ctrl+V',
    sections: [
      {
        id: 'import',
        title: 'Import data (clipboard, image & text)',
        keywords: 'Import Replace Append From clipboard Confirm & adjust image From text paste Ctrl+V',
        html: `        <p>Open the <strong>Import</strong> modal from the down-arrow button on the Edit rail, the List/Tree bottom bar, or the menu.</p>
        ${shot({
          file: 'import-modal.png',
          alt: 'Import modal showing the Replace/Append mode toggle at the top, followed by From clipboard, Confirm & adjust image (Clipboard and Select file), and From text sections.',
          caption: 'Import modal. Choose Replace or Append at the top, then import from clipboard, an image, or pasted text.',
        })}
        <ul>
          <li><strong>Import mode:</strong> Toggle between <strong>Replace</strong> (replace all pages) and <strong>Append</strong> (append to the end) in the header.</li>
          <li><strong>From clipboard:</strong> Automatically detects fumen strings, URLs, tetgram raw JSON, text fields, or field images in the clipboard.</li>
          <li><strong>Confirm &amp; adjust image:</strong> Pick <strong>Clipboard</strong> or <strong>Select file</strong> to open the <a href="#image-import">Confirm image import</a> modal and verify the crop and preview before applying.</li>
          <li><strong>From text:</strong> Paste a fumen, URL, tetgram raw JSON, or 20×10 text board directly—no clipboard read permission required.</li>
          <li><strong>Global paste (PC):</strong> Press <kbd>Ctrl</kbd>+<kbd>V</kbd> (<kbd>⌘</kbd>+<kbd>V</kbd> on Mac) on Edit, Reader, List, or Tree: a short press appends to the end, while holding 500ms+ replaces all pages. On Edit, pasting a <code>#Q=</code> queue applies it to the current page. Pasting while the Import modal is open populates the text box (for text) or opens Confirm image import (for images).</li>
        </ul>`,
      },
      {
        id: 'image-import',
        title: 'Confirm & crop field images',
        keywords: 'Confirm image import Auto Manual crop grid preview Rows Fine tune 1:1 Include small guide markers Select file',
        html: `        <p>Even when a screenshot includes margins or HUD elements, the <strong>Confirm image import</strong> modal lets you align the 10-column grid while watching a live recognition preview.</p>
        ${shot({
          file: 'image-import.png',
          alt: 'Confirm image import modal showing an Auto (5 rows) 10-column grid overlay on a board image, live Preview on the right, Rows controls, Auto, 1:1, and Select file buttons, collapsible Fine tune section, and Replace/Append actions.',
          caption: 'Confirm image import. Adjust the 10-column grid while checking the live Preview.',
        })}
        <ol class="steps">
          <li>Open <strong>Clipboard</strong> or <strong>Select file</strong> under <strong>Confirm &amp; adjust image</strong> (you can also switch files inside the modal with <strong>Select file</strong>).</li>
          <li>The app auto-detects the 10-column grid and shows the live <strong>Preview</strong> (if detection fails, it starts from a manual crop frame).</li>
          <li>If the frame needs adjustment, drag the box, edges, or corners—or use <strong>Rows</strong> and the collapsible <strong>Fine tune</strong> section (Move, Width, Height).</li>
          <li>Use <strong>Auto</strong> to reset to auto-detection, <strong>1:1</strong> to snap cells to squares, and turn off <strong>Include small guide markers</strong> (on by default) inside <strong>Fine tune</strong> if small colored dots are picked up as blocks.</li>
          <li>Confirm with <strong>Replace</strong> or <strong>Append</strong>.</li>
        </ol>
        <div class="callout info">
          <span class="callout-title">Tips for accurate recognition</span>
          Screenshots with all four board corners clearly visible work best. Partial-height boards are fitted automatically, as well as full 20×10 boards.
        </div>`,
      },
      {
        id: 'export',
        title: 'Export, share & open in other sites',
        keywords: 'Export All To selected Copy URL Copy fumen Open in other sites tetgram Copy raw TinyURL',
        html: `${shot({
          file: 'import-export.png',
          alt: 'Export for four pages with Copy URL, Copy fumen, PNG, GIF, Options and Open in other sites.',
          caption: 'Export modal. Available from the Edit rail, List/Tree bottom bar, and Menu.',
        })}
        <ul>
          <li><strong>Pages to export:</strong> While tree management is on, switch between <strong>All</strong> and <strong>To selected</strong> (root to active node) in the header; every action in the modal respects this scope.</li>
          <li><strong>Share:</strong> <strong>Copy URL</strong> copies the shareable link; <strong>Copy fumen</strong> copies the v115 data string.</li>
          <li><strong>Image:</strong> Choose <strong>PNG</strong> or <strong>GIF</strong> to open <a href="#image-preview">Image preview</a>. Expand <strong>Options</strong> to configure <strong>Show page numbers</strong>, <strong>Show comments</strong>, and <strong>GIF delay</strong> (100–10000ms).</li>
          <li><strong>Open in other sites:</strong> Launch in <strong>Share URL</strong>, <strong>Fumen Editor</strong>, <strong>Fumen Editor (LIST)</strong>, <strong>Fumen for mobile</strong>, <strong>Hard Drop</strong>, or <strong>tetgram</strong>. Use <strong>Copy raw</strong> on the tetgram row to copy raw JSON including tree layout (the tetgram URL itself omits tree layout).</li>
          <li><strong>Shorten with TinyURL:</strong> When enabled, the links under Open in other sites go through TinyURL's shortening page (<strong>Copy URL</strong> is not shortened).</li>
        </ul>`,
      },
      {
        id: 'image-preview',
        title: 'Image preview (PNG / GIF)',
        keywords: 'Image preview PNG GIF 100% Fit Tree List Current page Copy Download',
        html: `${shot({
          file: 'image-preview.png',
          alt: 'Image preview modal showing the 100% zoom toggle, rendered board image, collapsible options (PNG/GIF, Tree/List, All/To selected/Current page, Show page numbers, Show comments), Copy, Download, Back to export, and Close.',
          caption: 'Image preview. Open from Export (PNG/GIF) or Image in the menu from any screen.',
        })}
        <ul>
          <li><strong>Zoom:</strong> Toggle <strong>100%</strong> / <strong>Fit</strong> at the top right or tap the preview image.</li>
          <li><strong>Live options:</strong> In the collapsible options, adjust <strong>PNG</strong> / <strong>GIF</strong>, layout (<strong>Tree</strong> / <strong>List</strong> for full-tree PNGs), scope (<strong>All</strong> / <strong>To selected</strong> while tree management is on / <strong>Current page</strong>), <strong>Show page numbers</strong>, <strong>Show comments</strong>, and <strong>GIF delay</strong> (GIF only) with instant preview updates.</li>
          <li><strong>Copy &amp; download:</strong> <strong>Copy</strong> copies PNG images to the clipboard; <strong>Download</strong> saves PNG or GIF files (clipboard copy is not supported for GIF). The modal stays open after saving, and <strong>Back to export</strong> returns with your options preserved.</li>
        </ul>`,
      },
      {
        id: 'supported-formats',
        title: 'Supported input formats',
        keywords: 'formats v115 v110 URL tetgram RawData JSON #Q= image text board',
        html: `        <ul>
          <li>URLs from Fumen Mobile Fork, fumen-for-mobile, Fumen Editor, and Hard Drop</li>
          <li>fumen v115 and v110 strings</li>
          <li>tetgram RawData JSON</li>
          <li><code>#Q=</code> piece queue strings (in Edit)</li>
          <li>Field screenshots (clipboard or image file) and 20×10 text boards</li>
        </ul>`,
      },
    ],
  },

  // =========================================================================
  // 7. REPLAY (en/replay.html)
  // =========================================================================
  {
    slug: 'replay',
    title: 'TETR.IO Replay',
    navTitle: 'TETR.IO Replay',
    kicker: 'Match Review',
    color: '#ef4444',
    lead: 'Load TETR.IO multiplayer replays (.ttrm), step through placements with accurate garbage reproduction, run AI move evaluation, and open any frame in Edit.',
    description: 'How to use TETR.IO Replay (.ttrm) in Fumen Mobile Fork: playback, timeline, garbage display, AI analysis, AI ghost, and opening a frame in Edit.',
    ogImage: 'replay.png',
    ogImageAlt: 'Fumen Mobile Fork TETR.IO Replay screen',
    keywords: 'TETR.IO .ttrm replay playback timeline garbage cause of loss AI analysis AI ghost loss match rate Open this point in Editor',
    sections: [
      {
        id: 'replay-load',
        title: 'Load a .ttrm file',
        keywords: 'Select file drag drop rounds Your side Swap Hide opponent Clear 8MB',
        html: `        <ol class="steps">
          <li>Choose <strong>UTILS → TETR.IO Replay</strong>, or <strong>TETR.IO Replay</strong> in the menu.</li>
          <li>Choose a <code>.ttrm</code> file with <strong>Select file</strong> (or drop a <code>.ttrm</code> file onto the app from any screen).</li>
          <li>Once parsed, the first playable round opens at its start. Press ▶ to play.</li>
        </ol>
        ${shot({
          file: 'replay-select.png',
          alt: 'Round and player selectors above both boards, with playback controls at the bottom.',
          caption: 'Just after loading. Switch rounds and your side from the top menus.',
        })}
        <ul>
          <li><strong>Rounds &amp; side:</strong> Switch rounds and <strong>Your side</strong> in the top bar. Win/loss labels reflect your chosen side. Switching rounds pauses at the round start; switching sides keeps the same moment. Your chosen player is remembered for later replays.</li>
          <li><strong>Layout &amp; close:</strong> Open ⋮ for <strong>Hide opponent</strong> / <strong>Show opponent</strong> or <strong>Clear</strong>. The ⇄ button swaps sides. Leaving with × keeps it loaded; return via <strong>UTILS → TETR.IO Replay</strong> or the <strong>Replay</strong> button in INPUT.</li>
          <li><strong>Supported files:</strong> 2-player <code>.ttrm</code> replays (Tetra League and custom rooms) up to 8MB, played one round at a time. Rounds that cannot be reproduced are marked <strong>Not reproducible</strong> and cannot be selected.</li>
        </ul>`,
      },
      {
        id: 'replay-play',
        title: 'Playback, timeline & garbage display',
        keywords: 'Piece Speed Timeline lock endpoints garbage tanked cancelled Cause of loss Go to that moment Space arrow keys',
        html: `${shot({
          file: 'replay.png',
          alt: 'Both fields above the AI evaluation graph and playback timeline.',
          caption: 'Replay playback. Inspect the garbage gauge, upcoming garbage rows, timeline markers, and AI evaluation graph together.',
        })}
        <ul>
          <li><strong>Playback controls:</strong> Step forward/back piece by piece (stopping right before each lock), play/pause, jump to start/end, change speed (x0.25–x4), or scrub the timeline. Use the ⋮ menu to lock the endpoints to disable accidental start/end jumps.</li>
          <li><strong>Keyboard (PC):</strong> <kbd>←</kbd> / <kbd>→</kbd> step through pieces (hold to repeat). <kbd>Space</kbd> toggles play/pause. At the end, choose <strong>Next round</strong> if another round is available.</li>
          <li><strong>Stats:</strong> Displays HOLD/NEXT, B2B/Combo, last clear, and pps/apm/app/vs/area for both players.</li>
          <li><strong>Garbage &amp; cause of loss:</strong> The left gauge shows incoming attacks and the rows beneath the board preview upcoming holes. Timeline markers show tanked garbage in red and cancellations in green. At the end of a lost round, the <strong>Cause of loss</strong> appears, with <strong>Go to that moment</strong> when the killing attack can be identified.</li>
        </ul>`,
      },
      {
        id: 'replay-analysis',
        title: 'AI analysis, AI ghost & sending to Edit',
        keywords: 'AI analysis Analyze this round Move evaluation graph Match Mean loss Max loss Biggest losses AI ghost Open this point in Editor',
        html: `        <ul>
          <li><strong>Analyze the round:</strong> Pick Think time per move (or Search budget for Sold Slear) and press <strong>Analyze this round</strong>. Switch between Cold Clear and Sold Slear from the header engine name.</li>
          <li><strong>Graph &amp; summary:</strong> Taller bars indicate larger loss relative to the AI's best move; tap a bar or drag across the graph to seek. Match rate, mean/max loss, and <strong>Biggest losses</strong> are summarized below.</li>
          <li><strong>AI ghost:</strong> Turn on <strong>AI ghost</strong> to overlay the AI's recommended placement on your board (shared with the INPUT AI Guide setting).</li>
          <li><strong>Open in Edit:</strong> Tap the pencil at the top right (<strong>Open this point in Editor</strong>) to insert the current position after the active fumen page and launch INPUT mode. HOLD, CURRENT, NEXT, B2B, Combo, and pending garbage all transfer so you can test alternative lines immediately. Set the kick table to SRS+ to keep TETR.IO's rotation and B2B rules.</li>
        </ul>
        <p class="note">AI analysis results are not saved and are not included in share URLs. Changing the round, side, or analysis settings discards them.</p>`,
      },
    ],
  },

  // =========================================================================
  // 8. REFERENCE (en/reference.html)
  // =========================================================================
  {
    slug: 'reference',
    title: 'Settings, cheat sheet & FAQ',
    navTitle: 'Settings, Cheat sheet & FAQ',
    kicker: 'Reference',
    color: '#64748b',
    lead: 'Complete overview of User Settings, a filterable cheat sheet of long-presses, right-clicks, and shortcuts, plus answers to common issues.',
    description: 'Fumen Mobile Fork User Settings (kick table, handling, shortcuts), filterable operation cheat sheet, and troubleshooting FAQ.',
    ogImage: 'editor.png',
    ogImageAlt: 'Fumen Mobile Fork reference',
    keywords: 'Settings Kick table Classic SRS SRS+ Handling DAS ARR DCD SDF shortcuts long press right click troubleshooting FAQ',
    sections: [
      {
        id: 'settings',
        title: 'User Settings',
        keywords: 'Edit Input Keys General board info success rate Kick table Ghost Handling Spawn rotation Initial screen Max pages',
        html: `        <p>Open User Settings from the bottom-right gear on Reader, Edit, List, or Tree, or from <strong>Settings</strong> in the menu, and press <strong>Save</strong> to apply. With unsaved changes, clicking outside the modal does not close it. <strong>Kick table</strong> stays pinned at the top above four tabs.</p>
        <div class="callout info">
          <span class="callout-title">Kick table (Classic / SRS / SRS+)</span>
          Controls piece colors, spin detection, B2B rules, and 180° rotation. <strong>SRS+</strong> enables TETR.IO S2 rules (180° rotation, All-Mini+, B2B chains, and Sold Slear support).
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Tab</th><th>Settings</th></tr></thead>
            <tbody>
              <tr><td><strong>Edit</strong></td><td><strong>Delete spawn mino when an eraser drag passes over it</strong>, <strong>Keep gray blocks that a drag passes over</strong>, <strong>Show PAINT palette as mino images</strong>, <strong>Show FLAGS</strong>, <a href="./edit.html#board-rate"><strong>Show board info</strong>, <strong>Show PC success rate</strong>, <strong>Show COVER success rate</strong></a>, <strong>Block surface marker</strong>, <strong>Gray out with + button</strong></td></tr>
              <tr><td><strong>Input</strong></td><td><strong>Show the ghost</strong>, <strong>Handling</strong> (DAS, ARR, DCD, SDF), <strong>Priority on simultaneous press</strong> (Left/Right or Soft drop), <strong>Spawn rotation</strong> (OFF / HOLD)</td></tr>
              <tr><td><strong>Keys</strong></td><td><strong>Show shortcut labels</strong>, <strong>Piece controls</strong> (180° rotation only in SRS+), <strong>Palette shortcuts</strong>, <strong>Edit shortcuts</strong></td></tr>
              <tr><td><strong>General</strong></td><td><strong>Loop on page navigation</strong>, <strong>Initial screen</strong> (Reader / Edit / List / Tree, plus <strong>Open fumen with tree data (#TREE) in Tree screen</strong>), <strong>Max pages</strong></td></tr>
            </tbody>
          </table>
        </div>
        <details class="fold">
          <summary>More details on settings &amp; storage</summary>
          <div class="fold-body">
            <ul>
              <li><strong>Handling (DAS, ARR, DCD, SDF):</strong> Tunes movement and soft-drop feel in PIECE and INPUT. Setting ARR to 0 snaps instantly to the wall.</li>
              <li><strong>Spawn rotation:</strong> When set to HOLD, a piece that spawns while a rotate key or button is held spawns already rotated.</li>
              <li><strong>Initial screen:</strong> With no fumen to show, the app opens in Edit even when Reader is selected.</li>
              <li><strong>Rebinding keys:</strong> Select a field and press the desired key; click × to clear. Enable <strong>Show shortcut labels</strong> to show bound keys in the corner of buttons.</li>
              <li><strong>AI settings &amp; persistence:</strong> AI engine and search options are configured in the AI tab in SOLVE. All settings are stored locally in your browser and reset if site data is cleared.</li>
            </ul>
          </div>
        </details>`,
      },
      {
        id: 'cheatsheet',
        title: 'Operation cheat sheet',
        keywords: 'cheat sheet shortcuts long press right click keyboard menu Image Thumbnails Reload',
        html: `        <p>Filter by category to quickly look up gestures, right-click actions, and keyboard shortcuts.</p>
        <div class="filter-bar" data-filter-group="cheat-table" role="group" aria-label="Filter operations by category">
          <button type="button" class="filter-chip active" data-filter="all" aria-pressed="true">All</button>
          <button type="button" class="filter-chip" data-filter="touch" aria-pressed="false">Long press</button>
          <button type="button" class="filter-chip" data-filter="mouse" aria-pressed="false">Right-click</button>
          <button type="button" class="filter-chip" data-filter="key" aria-pressed="false">Keyboard</button>
          <button type="button" class="filter-chip" data-filter="menu" aria-pressed="false">Menu &amp; tray</button>
        </div>
        <div class="table-wrap">
          <table id="cheat-table">
            <thead><tr><th>Type</th><th>Action</th><th>Result</th></tr></thead>
            <tbody>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press prev / next page</td><td>Jump to the first or last page</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press the List button (narrow Edit)</td><td>Open Tree</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press PIECE</td><td>Delete the SPAWN mino (in INPUT, same as RESET)</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press HOLD or NEXT (Edit)</td><td>Apply a clipboard <code>#Q=</code> queue directly (protects normal comments)</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press a color (PAINT)</td><td>Spawn the matching piece and switch to PIECE</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press black (PAINT)</td><td>Clear the entire field and any SPAWN mino</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press gray (PAINT)</td><td>Convert all colored blocks to gray (empty cells stay empty)</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press COMP (PAINT)</td><td>Clear colored blocks and SPAWN minos while keeping gray blocks</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press INSERT, COPY, or CUT</td><td>INSERT replaces all pages; COPY / CUT target all pages</td></tr>
              <tr data-cat="touch"><td><span class="tag touch">Long press</span></td><td>Long-press the INPUT save pin</td><td>Clear the saved reset checkpoint</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">Right-click</span></td><td>Right-click / drag on the board</td><td>Acts as an eraser across PAINT, PIECE, and SELECT (or clears the Fill / Fill row area)</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">Right-click</span></td><td>Right-click a SPAWN mino</td><td>Remove it and return it to the front of the queue</td></tr>
              <tr data-cat="mouse"><td><span class="tag mouse">Right-click</span></td><td>Right-click a selection or part preview</td><td>Delete the selected region and clear the selection (a part preview is only cancelled)</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>Ctrl</kbd>+<kbd>V</kbd> (<kbd>⌘</kbd>+<kbd>V</kbd> on Mac)</td><td>Short press appends to the end; hold 500ms+ replaces all pages</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>B</kbd> (default)</td><td>Toggle Spawn mino / blocks</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>Esc</kbd></td><td>Close Thumbnails, UTILS, or FLAGS; cancel SELECT / part / Slide previews. Otherwise RESET in PIECE and INPUT by default</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>Delete</kbd> / <kbd>Backspace</kbd> (SELECT)</td><td>Delete the selection</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td>Hold a shortcut key for 500ms</td><td>Same as long-pressing its button (holding <kbd>M</kbd> starts a new fumen)</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>←</kbd> / <kbd>→</kbd> &amp; <kbd>Space</kbd> (Replay)</td><td>Step pieces and toggle play/pause</td></tr>
              <tr data-cat="key"><td><span class="tag key">Keyboard</span></td><td><kbd>Ctrl</kbd>+wheel (List / Tree)</td><td>Zoom in or out</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">Tray</span></td><td>Tap active PAINT or SELECT again</td><td>Show or hide the context tray (reveals the rise row when hidden)</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">Menu</span></td><td><strong>Image</strong> &amp; <strong>Thumbnails</strong> in Menu</td><td>Open Image preview from any screen / open Thumbnails in Reader or Edit (2+ pages)</td></tr>
              <tr data-cat="menu"><td><span class="tag menu">Menu</span></td><td><strong>Reload</strong> in Menu</td><td>Reload the app. If there is an update, only the changed files are downloaded</td></tr>
            </tbody>
          </table>
        </div>`,
      },
      {
        id: 'trouble',
        title: 'Troubleshooting (FAQ)',
        keywords: 'troubleshooting error cannot reorder AI guide replay image tree disappeared settings view mismatch',
        html: `        <details id="faq-list" class="fold" open>
          <summary>Cannot reorder pages in List</summary>
          <div class="fold-body">Drag reordering in List is disabled while tree management is on. Move nodes in Tree to keep the tree structure, or turn off <strong>Tree management</strong> in <strong>View settings</strong> at the bottom right.</div>
        </details>
        <details id="faq-ai" class="fold">
          <summary>Cannot run AI or AI Guide does not appear</summary>
          <div class="fold-body">Verify that a <code>#Q=</code> queue is set, the page has Lock on (Mirror and Rise off), and no uncleared complete lines remain on the field. Get Score requires a grounded piece matching CURRENT. For AI Guide, check the red status message on the button (No queue, Wrong piece, Need NEXT, Clear lines, etc.). Only one search or replay analysis can run at a time.</div>
        </details>
        <details id="faq-image" class="fold">
          <summary>Field screenshot does not import cleanly</summary>
          <div class="fold-body">Open <strong>Clipboard</strong> or <strong>Select file</strong> under <strong>Confirm &amp; adjust image</strong> in the Import modal, then adjust the 10-column frame, <strong>Rows</strong>, and <strong>Fine tune</strong> controls while watching the live Preview. If small colored dots are picked up as blocks, turn off <strong>Include small guide markers</strong>.</div>
        </details>
        <details id="faq-replay" class="fold">
          <summary>Cannot load a TETR.IO replay (.ttrm)</summary>
          <div class="fold-body">Confirm the file is a 2-player <code>.ttrm</code> replay within 8MB. If only some rounds cannot be reproduced, they are marked Not reproducible in the round menu and cannot be selected. If nothing loads, the error area shows the cause.</div>
        </details>
        <details id="faq-tree" class="fold">
          <summary>Tree structure disappeared</summary>
          <div class="fold-body">Check whether <code>#TREE=...</code> is still present in the first page's comment. If it was removed and saved or shared, the tree may not be recoverable; immediately after deletion, Undo restores it.</div>
        </details>
        <details id="faq-settings" class="fold">
          <summary>Settings reset or shared view looks different</summary>
          <div class="fold-body">Settings are stored locally in your browser and do not sync across devices or survive clearing site data. If a shared link looks different, check Kick table, Trim top blank, and Tree management settings.</div>
        </details>`,
      },
    ],
  },
];

module.exports = { ui, pages };
