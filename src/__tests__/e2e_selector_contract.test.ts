import * as fs from 'fs';
import * as path from 'path';

// tsconfig targets es5/es2015 lib (no String.matchAll, no for-of over Map/Set), so this
// file sticks to exec()-loops and Array.from() throughout instead.
const matchAllCompat = (regex: RegExp, text: string): RegExpExecArray[] => {
    const global = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
    const matches: RegExpExecArray[] = [];
    let match = global.exec(text);
    while (match !== null) {
        matches.push(match);
        match = global.exec(text);
    }
    return matches;
};

// Detects `datatest` selector names/prefixes/suffixes referenced by Cypress specs/helpers
// that no longer appear anywhere in `src`. This turns a class of E2E breakage (renamed or
// removed datatest attributes) into a few-second Jest failure instead of a ~10min CI round trip.
// Read-only: this file never touches app source or Cypress specs.

const readFilesRecursively = (dir: string, extensions: ReadonlyArray<string>): string[] => {
    const result: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__tests__') continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            result.push(...readFilesRecursively(fullPath, extensions));
        } else if (extensions.some(ext => entry.name.endsWith(ext))) {
            result.push(fullPath);
        }
    }
    return result;
};

const cypressRoot = path.resolve(__dirname, '../../cypress');
const cypressFiles = [
    ...readFilesRecursively(path.join(cypressRoot, 'integration'), ['.js']),
    ...readFilesRecursively(path.join(cypressRoot, 'support'), ['.js']),
];

const srcRoot = path.resolve(__dirname, '..');
const srcFiles = [
    ...readFilesRecursively(srcRoot, ['.ts', '.tsx']),
    // Draws the update screen before the app has loaded
    path.resolve(srcRoot, '../resources/index.html'),
];
const srcCorpus = srcFiles.map(file => fs.readFileSync(file, 'utf8')).join('\n');

type NameKind = 'static' | 'prefix' | 'suffix';

interface Reference {
    kind: NameKind;
    referencedBy: Set<string>;
}

const references = new Map<string, Reference>();

const addReference = (name: string, kind: NameKind, file: string) => {
    if (!name) return; // e.g. datatest(`${alreadyBuiltSelector}`) — nothing literal to check
    const key = `${kind}:${name}`;
    const existing = references.get(key);
    if (existing) {
        existing.referencedBy.add(file);
    } else {
        references.set(key, { kind, referencedBy: new Set([file]) });
    }
};

for (const file of cypressFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const fileName = path.basename(file);

    // Static helper call: datatest('name')
    matchAllCompat(/datatest\('([^']+)'\)/g, content).forEach((m) => {
        addReference(m[1], 'static', fileName);
    });

    // Dynamic helper call: datatest(`prefix${...`) — captures the fixed prefix only.
    matchAllCompat(/datatest\(`([^`$]*)\$\{/g, content).forEach((m) => {
        addReference(m[1], 'prefix', fileName);
    });

    // Raw attribute selector: [datatest="name"]. When this literal itself sits inside a
    // backtick template with an interpolation (e.g. `[datatest="btn-tree-insert-${id}"]`),
    // the capture includes the trailing `${...}` — treat the text before it as a prefix.
    matchAllCompat(/\[datatest="([^"]+)"\]/g, content).forEach((m) => {
        const value = m[1];
        const dollarIndex = value.indexOf('${');
        if (dollarIndex >= 0) {
            addReference(value.slice(0, dollarIndex), 'prefix', fileName);
        } else {
            addReference(value, 'static', fileName);
        }
    });

    // Prefix attribute selector: [datatest^="prefix"]
    matchAllCompat(/\[datatest\^="([^"]+)"\]/g, content).forEach((m) => {
        addReference(m[1], 'prefix', fileName);
    });

    // Suffix attribute selector: [datatest$="suffix"]
    matchAllCompat(/\[datatest\$="([^"]+)"\]/g, content).forEach((m) => {
        addReference(m[1], 'suffix', fileName);
    });
}

// src builds a number of datatest values dynamically, e.g.
// `datatest: \`btn-piece-${pieceName.toLowerCase()}\`` or
// `datatest={\`list-view-item-${pageIndex}\`}`. A literal Cypress name such as
// 'btn-piece-t' or 'list-view-item-0' will never appear verbatim in src, so it is checked
// against these templates instead: each template's fixed (non-`${...}`) segments must
// appear in the candidate name, in order.
//
// Templates whose combined fixed-segment length is under MIN_TEMPLATE_LITERAL are skipped:
// a template shaped like `datatest: \`${base}-${enable ? 'on' : 'off'}\`` (as the pre-rework
// switchButton had, before the dead-view removal) has only a single literal "-" between two
// interpolations, which would otherwise match almost any hyphenated name and defeat the
// guard. `-on`/`-off` suffixed names are additionally handled below (rule 2), against the
// *base* datatest value.
const MIN_TEMPLATE_LITERAL = 4;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const srcDynamicPatterns: RegExp[] = [];
const collectDynamicPattern = (m: RegExpExecArray) => {
    const parts = m[1].split(/\$\{[^}]*\}/);
    if (parts.join('').length >= MIN_TEMPLATE_LITERAL) {
        srcDynamicPatterns.push(new RegExp(`^${parts.map(escapeRegExp).join('.*')}$`));
    }
};
matchAllCompat(/datatest:\s*`([^`]+)`/g, srcCorpus).forEach(collectDynamicPattern);
matchAllCompat(/datatest=\{`([^`]+)`\}/g, srcCorpus).forEach(collectDynamicPattern);

// Names/prefixes/suffixes that cannot be resolved by the rules above, each with a comment
// pinning down *why* it is exempt. Two different justifications appear here:
//  - "generated at <file>": src assembles the value in a way the rules above cannot see
//    (e.g. through a helper function rather than a plain template literal).
//  - "intentionally absent": the Cypress spec asserts `.should('not.exist')` on a control
//    that was deliberately removed, as a permanent regression guard. There is no src
//    location to point to — the whole point of the assertion is that none exists.
const ALLOWLIST: ReadonlyArray<string> = [
    // intentionally absent: legacy bottom-bar "drawing tool" button removed by the
    // rail/tray rework; editor_ui_spec.js asserts .should('not.exist') permanently.
    'btn-drawing-tool',
    // intentionally absent: legacy standalone "export to external site" button removed
    // when list_view_menu.tsx unified import/export into one modal (its replacement is
    // 'btn-export-external-site'); list_view_menu_spec.js asserts .should('not.exist').
    'btn-external-site',
    // intentionally absent: hypothetical "part pin" control inside the SELECT-mode copy
    // tray; editor_ui_spec.js asserts .should('not.exist') to confirm pin controls stay
    // confined to the PIECE tray parts palette (src/views/editor/editor_rail.ts).
    'tray-select-part-pin',
    // intentionally absent: legacy per-part buttons of the SELECT copy tray, removed along with
    // their dead helpers in src/views/editor/context_tray.ts (parts now live in the paint slots);
    // editor_ui_spec.js asserts .should('not.exist') on the `tray-part-` prefix.
    'tray-part-',
    // generated at src/components/field.tsx: `const key = \`block-${xIndex}-${yIndex}\`;`
    // is a plain local variable, later passed through as `dataTest={key}` and then
    // `datatest={dataTest}` on the rendered <param> — never a `datatest: \`...\`` /
    // `datatest={\`...\`}` template literal, so the src-side dynamic-pattern rule above
    // can't see it. cypress/support/common.js's visit() asserts on 'block-0-0' directly
    // (rather than through the block(x, y) helper) to wait for the initial field render.
    'block-0-0',
    // intentionally absent: pre-rail/tray-rework "Fill mode" and "Fill row mode" buttons,
    // removed along with their dead views (src/views/editor/fill_mode.ts,
    // src/views/editor/fill_row_mode.ts); utils_spec.js asserts .should('not.exist').
    'btn-fill-mode',
    'btn-fill-row-mode',
    // intentionally absent: pre-rail/tray-rework desktop context inspector, removed along
    // with its dead view (src/views/editor/desktop_context_inspector.ts);
    // editor_ui_spec.js asserts .should('not.exist').
    'editor-context-inspector',
    // generated at src/components/modals/user_settings.tsx: renderShortcutGrid's
    // `inputDatatest` callback builds `input-piece-shortcut-${shortcut}` and is applied via
    // `datatest={inputDatatest ? inputDatatest(key) : undefined}` — never a
    // `datatest: \`...\`` / `datatest={\`...\`}` template literal, so the src-side
    // dynamic-pattern rule above can't see it. user_settings_spec.js references these
    // four directly via datatest(...) calls.
    'input-piece-shortcut-HardDrop',
    'input-piece-shortcut-Hold',
    'input-piece-shortcut-Reset',
    'input-piece-shortcut-SoftDrop',
    // generated at src/components/modals/user_settings.tsx: the palette and edit shortcut grids
    // build `input-palette-shortcut-${palette}` / `input-edit-shortcut-${shortcut}` through the
    // same `inputDatatest` callback. user_settings_spec.js references one of each directly.
    'input-palette-shortcut-I',
    'input-edit-shortcut-Undo',
    // generated at src/components/replay/replay_side.tsx: replaySide builds the
    // HOLD/NEXT datatest values through queueColumn/queueRow and pieceSlot helpers;
    // the selector contract cannot infer the interpolated queue indexes.
    'replay-hold-0',
    'replay-next-0',
    'replay-next-4',
    'replay-opponent-hold-0',
    'replay-opponent-next-2',
    'replay-opponent-next-3',
    'replay-opponent-next-4',
    // intentionally absent: Replay の手番送りを自陣固定へ統一したため、基準切替の
    // 2 ボタンを撤去した。replay_spec.js は復活しないことを恒久的に検証する。
    'btn-replay-basis-self',
    'btn-replay-basis-opponent',
    // intentionally absent: MENU のフォーク前機能（Clipboard/Open/Append/旧PageSlider/ReadText系）を
    // 廃止・入れ替えしたため撤去した。list_view_menu_spec.js は復活しないことを検証する。
    'btn-copy-fumen',
    'btn-open-fumen',
    'btn-append-fumen',
    'btn-page-slider',
    'btn-show-comment',
    'btn-comment-writable',
    'btn-comment-readonly',
    // intentionally absent: INPUT 統計パネルの ATTACK / CANCEL / SENT 行を非表示化したため撤去。
    // piece_queue_spec.js と replay_spec.js は復活しないことを検証する。
    'input-garbage-damage',
];

const existsAsStatic = (name: string): boolean => {
    if (srcCorpus.includes(name)) return true;

    // Some controls render state-suffixed names, e.g. `btn-lock-flag-${lock ? 'on' : 'off'}`
    // (src/views/editor/editor_overlay.ts). Those templates are usually caught by the
    // dynamic-pattern rule below; stripping the suffix additionally resolves an "-on"/"-off"
    // name against its base value when only the base appears in src.
    const withoutOnOff = name.replace(/-(on|off)$/, '');
    if (withoutOnOff !== name && srcCorpus.includes(withoutOnOff)) return true;

    if (srcDynamicPatterns.some(pattern => pattern.test(name))) return true;

    return ALLOWLIST.includes(name);
};

const existsAsSubstring = (value: string): boolean => srcCorpus.includes(value) || ALLOWLIST.includes(value);

const problems: string[] = [];
Array.from(references.entries()).forEach(([key, { kind, referencedBy }]) => {
    const name = key.slice(kind.length + 1);
    const referencedByList = Array.from(referencedBy).sort().join(', ');

    if (kind === 'static' && !existsAsStatic(name)) {
        problems.push(`${name} (referenced by: ${referencedByList})`);
    } else if (kind === 'prefix' && !existsAsSubstring(name)) {
        problems.push(`${name}* (referenced by: ${referencedByList})`);
    } else if (kind === 'suffix' && !existsAsSubstring(name)) {
        problems.push(`*${name} (referenced by: ${referencedByList})`);
    }
});
problems.sort();

describe('e2e selector contract', () => {
    test('every datatest name/prefix/suffix referenced by Cypress still appears in src', () => {
        expect(problems).toEqual([]);
    });

    test('sanity: extraction actually found a substantial number of references', () => {
        // Guards against a path/regex mistake silently turning this into a no-op that
        // always passes because it never extracted anything.
        expect(references.size).toBeGreaterThan(150);
    });
});
