# Cypress operations

Use [the E2E skill](../SKILL.md) for the rules that apply to every run. Paths start at the project root.

## Standard local run

```bash
# 1. ALWAYS rebuild first — running against a stale dest/ bundle produces
#    false failures (and false passes). CI always builds fresh, with the Sold Slear
#    dev bot included (production builds leave it out unless this is set).
SOLD_SLEAR_ENABLED=true yarn webpack-prod

# 2. Static server on :8080 (serves /fumen-mobile-fork and /fumen-for-mobile).
#    If one is already running it keeps serving the new dest/ — EADDRINUSE is ignorable.
mkdir -p logs
yarn serve > logs/serve.log 2>&1 &

# 3. Run specs via the wrapper (required on Windows). Prefer single specs over full runs.
yarn cy-run --spec cypress/integration/<name>_spec.js
yarn cy-run --spec "cypress/integration/a_spec.js,cypress/integration/b_spec.js"
```

- The block above is bash. In Windows PowerShell 5.1 follow `AGENTS.local.md` (if present):
  use `yarn.cmd`, and start the server with `Start-Process` or a separate terminal instead of `&`.
- For repeated local rebuilds, `SKIP_TYPE_CHECK=true SOLD_SLEAR_ENABLED=true yarn webpack-prod`
  emits the same files in less than half the time (the CI e2e shards build this way). It no longer
  stops on type errors, so run `yarn typecheck` before delivery.
- CI runs `yarn check-build-performance` right after `yarn webpack-prod` in every e2e shard, so a
  precache-budget overrun shows up as a failed e2e job before any spec runs. Run it locally
  after the build when a change adds assets or grows a bundle.

- **Scope to the affected spec(s), not the full suite.** For a minor UI-only change
  (styling, copy, layout, non-selector markup) that touches no `datatest` attribute and
  adds/moves/removes no control, run only the spec(s) that already cover the touched
  component/view. Do not run the full suite "just in case." Run the full suite only when
  the release skill calls for it, or when the change plausibly has cross-spec impact
  (shared component/action, `cypress/support/operations.js` edit, selector rename).
  Use [`cypress/SPEC_MAP.md`](../../../../cypress/SPEC_MAP.md) to look up which spec(s) cover a
  given src area instead of relying on grep/memory each time.
- If Cypress exits **before collecting any test** with `GPU process exited unexpectedly` /
  `FATAL: GPU process isn't usable` (often alongside a `DevToolsActivePort` access-denied
  line), that is a launcher-permission problem, not a test or app failure: it occurs only
  when Cypress is started from a restricted agent process. Re-run with normal Windows
  permissions (see `AGENTS.local.md`; start `serve` and Cypress on the same permission
  side). Fall back to GitHub Actions only if that re-run also fails. Never record
  "local Cypress cannot run" without date, permission level, and error type — and
  re-verify any such note by actually running once before citing it.
- Failure screenshots: `cypress/screenshots/<spec>/`.
- `editor_ui_spec.js`, `put_piece_spec.js`, `piece_queue_spec.js` and the three
  `history_*_spec.js` files are the heaviest specs (~1.2-1.5 min each; see
  `cypress/spec-timings.json`); full suite ~20 min in one process. The history specs share `play()` from
  `cypress/support/history_play.js`, so a change there hits all three.
- Adding or removing a spec: add its measured seconds to `cypress/spec-timings.json` and a row to
  `cypress/SPEC_MAP.md` in the same change. `src/__tests__/spec_timings_contract.test.ts` fails
  until the timing table matches the spec files.
- Checking CI: `gh run list --workflow dev-workflow.yaml --branch develop`
  (apply any `gh` environment notes from `AGENTS.local.md` if present).

## Existing stabilization infrastructure (do not duplicate, do not remove)

`cypress/support/common.js`:
- `visit()` stubs `document.execCommand('copy'|'cut')` to return true
  (`stubClipboardCopy`, applied on `window:before:load` so it survives reloads).
  Opt out with `visit({ stubClipboard: false })`. Headless copy otherwise fails and
  leaves a "Failed to copy" toast that covers click targets → flakes.
- `disableModalAnimations` sets `M.Modal.defaults.inDuration/outDuration = 0` after
  every load/reload. This is the sanctioned way to speed up modal-heavy specs.
`cypress/support/history_play.js`:
- `play()` (shared by the three `history_*_spec.js`) verifies forward steps fully but
  round-trips undo/redo by default; pass `{ fullUndoRedo: true }` only where per-step undo
  grouping is the point.

## Flake diagnosis playbook (proven techniques)

- Single failure isolation: mark `it.only`, run the one spec. If it passes alone but
  fails in a full run → cross-test contamination (toast residue, state leak).
- State tracing: temporarily expose `currentState` as `window.__state` in `src/actions.ts`,
  rebuild, and dump state at each step from a throwaway spec. Bisect the helper
  (e.g. this is how `rightTap()` at (300,300) was caught clicking the "L" palette button).
- Controlled-input flake: Hyperapp controlled `value={x}` inputs revert typed text if a
  re-render lands between `.type()` and the `change` commit. Fix in the app by adding
  `oninput` state commits (see `cold_clear_menu.tsx` top-branch-count fix), not by
  loosening the assertion.
- Coordinate-based clicks (`cy.get('body').click(x,y)`) are fragile against UI reworks —
  prefer `datatest` selectors; check what actually sits at those coordinates in the
  current UI before trusting an old helper.
- Webpack-generated workers do NOT go through a `window.Worker` stub — mocking Worker in
  a spec does not control Cold Clear; assert on observable UI instead.
- Mobile bottom-sheet elements below the fold need `scrollIntoView()` before visibility
  assertions.

## Background

Full investigation history, per-spec timings, and the reasoning behind every rule above:
`docs/notes/2026_07_22_e2e-ci-failure-investigation.md` (local-only, gitignored). Update it when you learn
something new about the E2E suite.
