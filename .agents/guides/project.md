# Fumen project guide

Paths are relative to the project root. [Repository rules](../../AGENTS.md) apply throughout.

- Major fork features now include List/Tree modes (with Tree lane drag reordering), the responsive editor rail/tray/side panel, a page thumbnail strip, rectangle selection and parts stamps, piece/HOLD/NEXT queues and shortcuts, INPUT mode with statistics, 7bag gray, B2B/COMBO counters, a garbage gauge/editor, and a tabbed INPUT window (State, garbage, piece queue, share URL), Classic/SRS/SRS+ rotation systems, Tetgram import/export, GIF/image export, Cold Clear AI integration, and a TETR.IO replay (.ttrm) viewer with garbage reproduction and Cold Clear move evaluation.

## Repository Map

- `src/actions.ts` is the application entry point. It composes Hyperapp actions and owns startup, URL parameter handling, local-storage restoration, i18n initialization, and browser event wiring.
- `src/states.ts` defines the main state shape and defaults. `src/view.ts` selects the active screen (Reader, Editor, List, Tree, Replay) and mounts shared modals and overlays.
- `src/actions/` contains feature state transitions. New behavior normally belongs in the closest existing action module.
- `src/views/` contains screen composition. The current editor UI is split across `src/views/editor/`; list, reader, navigator, replay, and tree interaction views remain alongside it.
- `src/components/` contains reusable controls (`atomics/`, `tools/`, `event/`), modals, list/tree components, replay components (`replay/`), and editor overlays.
- `src/lib/` contains domain logic: fumen encoding/decoding, clipboard parsing, Tetgram, tree utilities, selection/parts, queues and shortcuts, rotation systems, INPUT statistics, GIF/image export, thumbnails, SEO, TETR.IO replay parsing and simulation (`ttrm/`), Cold Clear support, and shared helpers such as `toast.ts` and `clipboard_copy.ts`.
- `src/locales/` contains typed translation keys and English/Japanese translations.
- `resources/` contains static files copied to `dest/`. The tracked HTML user manual is under `resources/manual/`.
- `third_party/cold-clear/`, `third_party/licenses/`, and `src/lib/cold_clear_wasm/` contain bundled third-party, patch, license, JavaScript glue, and WASM assets.
- Unit tests live near source under `src/**/__tests__/`. `src/__tests__/` also holds repository contracts: `e2e_selector_contract.test.ts` (Cypress `datatest` selectors must exist in `src`) and `spec_timings_contract.test.ts` (`cypress/spec-timings.json` must match the spec files).
- Cypress specs and shared UI operations live under `cypress/integration/` and `cypress/support/`. `cypress/SPEC_MAP.md` maps each spec to the `src` areas it covers; `cypress/spec-timings.json` weights CI sharding (`scripts/plan_cypress_shards.js`).
- `dest/`, `coverage/`, Cypress screenshots/videos, and logs are generated output. Never hand-edit or commit them.

## Feature Locations

- List/Tree: `src/actions/list_view.ts`, `src/actions/tree_operations.ts`, `src/views/list_view.ts`, `src/views/tree_*`, `src/components/list_view/`, `src/components/tree/`, and `src/lib/fumen/tree_*`.
- Editor layout and interaction: `src/actions/editor_interaction.ts`, `src/actions/editor_panel.ts`, `src/actions/rect_select.ts`, `src/views/editor/`, `src/components/selection_overlay.tsx`, and `src/components/view_settings_popover.tsx`.
- Piece queue and rotation: `src/components/modals/piece_queue.tsx`, `src/views/editor/piece_queue_overlay.ts`, `src/lib/piece_queue.ts`, `src/lib/piece_shortcut.ts`, `src/lib/piece_das.ts`, `src/lib/spawn_rotation.ts` (spawn-time rotation setting), `src/lib/rotation_system.ts`, `src/lib/classic_rotation.ts`, `src/lib/srs.ts`, and `src/lib/srs_plus.ts`.
- Editor editing aids: `src/actions/field_editor_right_click.ts` (unified right-click), `src/lib/spawn_mino_convert.ts` and `src/lib/spawn_mino_toggle_toast.ts` (SPAWN mino / paint toggle), `src/lib/seven_bag_gray.ts`, and `src/components/page_thumbnail_strip.ts` (opened from the toolbar page counter).
- INPUT mode: `src/lib/input_stats.ts`, `src/views/editor/input_stats_panel.ts`, `src/lib/input_replay.ts`, `src/lib/input_snapshot.ts`, `src/lib/input_guide_placement.ts`, `src/actions/input_window.ts`, `src/actions/input_garbage.ts`, and the tabbed INPUT window in `src/components/modals/input_window.tsx`, which hosts `input_state.tsx`, `input_garbage.tsx`, and `piece_queue.tsx`.
- Settings and shortcuts: `src/components/modals/user_settings.tsx`, `src/components/modals/user_settings_catalog.ts`, `src/actions/user_settings.ts`, `src/actions/view_settings.ts`, `src/actions/shortcuts.ts`, and `src/lib/shortcuts.ts`.
- Import/export: `src/actions/list_view.ts`, `src/components/modals/list_view_menu.tsx`, `open.tsx`, `append.tsx`, `src/lib/tetgram.ts`, `src/lib/gif_export.ts`, `src/lib/thumbnail.ts`, `src/lib/tree_export.ts`, `src/lib/comment_metadata.ts`, and `src/lib/clipboard_parser/`.
- Cold Clear: `src/actions/cold_clear.ts`, `src/lib/cold_clear/`, `src/lib/cold_clear_wasm/`, `src/components/modals/cold_clear_menu.tsx`, `src/components/input_ai_guide_overlay.tsx`, and the matching third-party notices and patches. `third_party/cold-clear/README.md` documents how to rebuild the WASM from the pinned source and patch.
- TETR.IO replay: `src/actions/replay.ts`, `src/actions/replay_analysis.ts`, `src/views/replay.tsx`, `src/views/replay_layout.ts`, `src/components/replay/`, `src/lib/ttrm/`, `src/lib/input_replay.ts`, and `src/lib/cold_clear/replay_analysis.ts`. It depends on `@haelp/teto`; `chalk` is aliased to `src/lib/ttrm/chalk_stub.js` in both `webpack.config.js` and `jest.config.js`.
- Sold Slear (second AI engine, a TETR.IO S2 Cold Clear 2 derivative from the owner's s2-bot-lab): `src/lib/ai_engine.ts` (engine choice and capabilities), `src/lib/sold_slear/`, `src/lib/sold_slear_wasm/`, and `third_party/sold-slear/README.md` (provenance, rebuild steps, checksum). It reuses the Cold Clear worker message protocol, so actions and UI stay in the Cold Clear modules.
- Web workers: Cold Clear, Sold Slear, and the ttrm replay worker are compiled with `tsconfig.worker.json` (see the worker rules in `webpack.config.js`).
- Release notes: `src/locales/release_notes.ts` (entries in both languages, updated by the release skill), `src/lib/release_notes.ts` (unread check, recorded per production/preview path), `src/components/modals/release_notes.tsx`, and `src/components/atomics/unread_dot.tsx`. The modal links to the full history, a hand-written static page in `resources/release-notes/` (`index.html`, `en/index.html`, `style.css`) that is kept out of the precache like the manual.
- Multi-model orchestration (agent tooling, not shipped): `.agents/skills/orchestrate/` and `scripts/ai-orch/` (`ask.mjs` launcher, `metrics-summary.mjs`; tests run with `node --test scripts/ai-orch/ai-orch.test.mjs`, outside Jest).
- PWA, SEO, and build budget: Workbox `GenerateSW` in `webpack.config.js`, `src/lib/service_worker.ts` (registration and the update-available toast), `src/lib/force_reload.ts`, `src/lib/seo.ts`, `resources/manifest.json`, `resources/robots.txt`, `resources/sitemap.xml`, and `scripts/check-build-performance.js` (precache URL/byte budget enforced in CI and deploy).

## How-To Checklists

- Add a user-visible string: add the accessor in `src/locales/keys.ts`, the English text in `src/locales/en/translation.ts`, and the Japanese text in `src/locales/ja/translation.ts`; run `yarn test locales`.
- Add a persisted view setting: extend `ViewSettings` in `src/memento.ts`, write it through `persistViewSettings`, restore it in `src/actions/restore_view_settings.ts`, and cover it in `src/__tests__/memento_view_settings.test.ts`.
- Add or rename a `datatest` selector: follow the Cypress rule in "Change And Test Rules" and run `yarn test e2e_selector_contract`.
- Add a Cypress spec: add a row to `cypress/SPEC_MAP.md` and its measured seconds to `cypress/spec-timings.json`; `yarn test spec_timings_contract` checks the table.
- Add or upgrade a dependency that ships in the app (bundled code or copied assets): record its license in `THIRD_PARTY_LICENSES.md` and add its license file to `shippedPackageLicenses` in `webpack.config.js`, which copies it to `dest/third_party/npm/`.
- Rebuild the Cold Clear WASM: follow `third_party/cold-clear/README.md`, then update the checksums recorded there.

## Commands And CI

- Development server with watch build: `yarn dev`. Static server only: `yarn serve` (port 8080).
- Development build: `yarn webpack`. Production build: `yarn webpack-prod`. Both clean `dest/` first.
- Precache budget check (run after a production build): `yarn check-build-performance`.
- Sold Slear is included by default in production, preview, and development builds. `SOLD_SLEAR_ENABLED=false` explicitly opts out. `yarn check-sold-slear-exclusion --present` verifies its assets and credits in `dest/`; omit `--present` when verifying an opt-out build.
- `SKIP_TYPE_CHECK=true yarn webpack-prod` builds without ts-loader's type check: the emitted files are the same and the build takes less than half the time. Use it only for builds that feed Cypress (the e2e shards set it); never for a release build or as a substitute for `yarn typecheck`.
- Lint: `yarn lint`. Type check: `yarn typecheck`.
- Unit tests: `yarn test`; target a file/pattern with `yarn test <pattern>`. Coverage is opt-in with `yarn test --coverage`.
- Cypress: `yarn cy-run --spec <specs>` (see the e2e skill); `yarn cy-open` for the interactive runner.
- CI uses Node.js 24. Local Node may be newer; if a failure only reproduces on one version, say which.
- `.github/workflows/dev-workflow.yaml` runs on non-`main` pushes and manual dispatch. The unit job runs lint, type check, and Jest. Eight e2e shards each run a production build (with `SKIP_TYPE_CHECK=true`), `check-build-performance`, `check-sold-slear-exclusion --present`, and their share of Cypress specs.
- `.github/workflows/deploy.yml` runs on pushes to either `main` or `develop`. It checks out both branch heads on every run, runs Jest for `main` and builds it, or reuses the cached build of the same `main` commit that already passed (keyed on the commit and `deploy.yml`), builds `develop`, and publishes `main` at the Pages site root and `develop` at `/preview/` (with `noindex`). A failed `develop` build therefore also blocks republishing production.
- Before running `gh` commands, apply any `gh` environment notes from `AGENTS.local.md` if present.
