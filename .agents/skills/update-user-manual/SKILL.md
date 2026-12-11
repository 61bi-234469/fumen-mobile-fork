---
name: update-user-manual
description: Maintain and audit the Fumen Mobile Fork HTML user manual and real-app screenshots when the user explicitly requests a manual update. Do not use for ordinary implementation or UI changes unless the user separately asks to update the manual.
---

# Update the user manual

Use this skill only when the user explicitly requests creating, updating, auditing, or otherwise changing the user manual or its screenshots. Changes to application behavior, controls, localized labels, screen layout, List/Tree workflows, the PC side panel, Cold Clear, Import/Export, Help routing, or other user-facing behavior do not by themselves authorize a manual update.

The user manual is a static multi-page documentation site generated into `resources/manual/` (Japanese) and `resources/manual/en/` (English) from structured sources under `scripts/manual/` using `yarn build-manual` (`node scripts/build-manual.js`).

## Establish the current behavior

1. Read `AGENTS.md`.
2. Inspect recent UI commits with `git log` and `git log -p` for affected files.
3. Inspect the implementation, Japanese/English locale strings (`src/locales/ja/translation.ts`, `src/locales/en/translation.ts`), and relevant unit/Cypress tests.
4. Run the current build and operate the feature in the live local app.
5. Treat sources in this order: current implementation and tests, live app, then locale strings.
6. Audit the whole manual for related stale content instead of editing only the reported sentence.

## Write for current users

- Describe only features and constraints that exist now.
- Do not mention removed behavior, past UI, migration history, or phrases equivalent to "previously", "now", "deprecated", or "no longer exists".
- Keep a current limitation when it changes what the user can do, such as List reordering being disabled in tree mode or the last page being protected from deletion.
- Use the visible Japanese UI label from `src/locales/ja/translation.ts` in `scripts/manual/pages-ja.js` and the visible English UI label from `src/locales/en/translation.ts` in `scripts/manual/pages-en.js`.
- Put behavior under the screen or setting that currently owns it. For example, document kick-table selection under Settings, not FLAGS.
- Lead with what the user can accomplish. Prefer short steps, verbs, tables, interactive callout pins, and visible button labels.
- Preserve the warning that tree data is stored as `#TREE=...` in the first-page comment.
- Update both `scripts/manual/pages-ja.js` and `scripts/manual/pages-en.js` together, then run `yarn build-manual` to regenerate all HTML files and offline search indexes (`search-ja.js`, `search-en.js`).
- Keep a short footer disclosure that the manual is created and maintained with generative AI using the implementation and live app as its basis.

## Information architecture

Maintain the multi-page structure with matching Japanese (`resources/manual/`) and English (`resources/manual/en/`) pages:

1. `index.html` — Home, use-case hub, 5-step quick start, five screens overview, and live sample links
2. `edit.html` — Field editing (PAINT, PIECE, SELECT, rail, UTILS/FLAGS, pages and comments)
3. `input.html` — INPUT mode (HOLD/NEXT, queue, B2B/COMBO, garbage gauge, ∞ 7bag, 7bag gray, save pin, INPUT window & share URL)
4. `tree.html` — List, Tree (branching, lane reordering, Move/Delete scopes, `#TREE=`), and PC side panel
5. `ai.html` — AI analysis & AI Guide (Cold Clear vs Sold Slear, search modes, queue input, settings, INPUT AI Guide)
6. `io.html` — Import, export, and sharing (Import modal, Confirm image import crop modal, Export modal, PNG/GIF preview, supported formats)
7. `replay.html` — TETR.IO Replay (.ttrm loading, playback, timeline, garbage display, AI analysis, AI ghost, sending to Edit)
8. `reference.html` — User Settings, filterable operation cheat sheet, and Troubleshooting FAQ

Shared presentation and interactive logic live in `resources/manual/style.css`, `resources/manual/manual.js`, and `scripts/manual/template.js`.

## Required UI audit

Before declaring the manual current, compare the live app and Cypress coverage for:

- the editor's split Import/Export buttons and right-side rail;
- the Import modal (Replace/Append toggle, clipboard, Confirm & adjust image with file picker, direct text import) and Confirm image import crop modal;
- the Export modal (scope, share, PNG/GIF preview options, external sites, TinyURL);
- List/Tree card activation, second-click navigation, comments, and reordering constraints;
- the tree node's header strip, permanent delete icon, subtree scope, lane reordering, last-page protection, and Undo toast;
- tree-mode disable confirmation and the first-page `#TREE=` data;
- the PC List/Tree side panel, tabs, resizing, saved width, and responsive auto-hide;
- Settings ownership of all kick-table choices and four tabs, using current localized labels;
- Cold Clear and Sold Slear engine switching, queue editing, search types, and every visible setting;
- the TETR.IO replay screen: .ttrm import, round and side selection, playback and timeline, garbage display, AI analysis, AI ghost, and inserting a point into the editor;
- INPUT mode: line clear & B2B/COMBO display, garbage gauge, 7bag gray, save pin, INPUT window tabs, share URL, AI Guide, and the Replay shortcut above NEXT;
- the SPAWN mino / paint toggle, unified right-click behavior, and menu entries (Image, Thumbnails, Reload).

## Maintain screenshots

- Store Japanese screenshots under `resources/manual/images/` and English screenshots under `resources/manual/images/en/`, using matching filenames for corresponding screens.
- Capture the running current app. Never generate or reconstruct the application UI.
- Use a stable sample fumen that clearly shows the documented feature.
- Capture PC-only features at a desktop viewport and mobile workflows at a representative mobile viewport.
- Capture corresponding Japanese and English screenshots from the same sample fumen, state, and viewport whenever both versions document the screen.
- Avoid personal data, browser chrome, debug overlays, and transient toasts unless the toast itself is documented.
- Replace a screenshot when visible controls, labels, layout, or workflow change.
- Write concise `alt` text and captions in the language of the manual page: Japanese for Japanese and English for English.
- Prefer HTML/CSS numbered overlay pins (`renderShot` `pins`) over baking annotations into PNG files so raw screenshots stay clean and reusable across languages.

## Preserve navigation

- Preserve the informational, credit, and license content in `resources/help.html` (including `SOLD_SLEAR:BEGIN/END` markers) unless the user explicitly requests a removal.
- Keep manual links in `resources/help.html` pointing to both `./manual/index.html` and `./manual/en/index.html`.
- Keep language switch links, sidebar links, pager links, search index links, and app/Help links valid from both `manual/` and `manual/en/`.
- Keep all manual assets local so the manual works offline.

## Validate delivery

1. Run `yarn build-manual` and verify `yarn test seo_resources` passes (checks canonical/OGP/hreflang, sitemap, all local links/assets/images, JP/EN page & anchor parity, and fragment targets).
2. Search `scripts/manual/` for obsolete and historical wording before finishing.
3. Run `yarn webpack` (or `yarn webpack-prod` + `yarn check-build-performance`); do not edit generated files in `dest/`.
4. Open the built manual and verify all pages, search, dark mode, lightbox, and images load at desktop and mobile widths without page-level horizontal overflow.
5. Confirm `help.html` displays its original content and links properly to both manuals.
6. Run relevant lint, typecheck, and unit tests when code or tests change.
