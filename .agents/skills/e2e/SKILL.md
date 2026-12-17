---
name: e2e
description: Run, debug, or stabilize Cypress E2E tests in this repo. Use when running specs locally, investigating dev-workflow CI failures, or diagnosing a flaky or failing E2E test. Encodes hard-won pitfalls from docs/notes/2026_07_22_e2e-ci-failure-investigation.md.
---

# Cypress E2E — run and debug

For local runs, use the [build, server, spec selection and CI steps](references/cypress.md#standard-local-run).
Rebuild `dest/` with `SOLD_SLEAR_ENABLED=true` and `yarn webpack-prod` first. Follow `AGENTS.local.md` on Windows.
Before changing shared helpers, inspect the existing stabilization infrastructure in that guide.
For intermittent failures, use its [diagnosis playbook](references/cypress.md#flake-diagnosis-playbook-proven-techniques).

## Hard rules

- **Never enable `waitForAnimations: false`** in cypress config. It was tried: fast, but
  Cypress clicks mid-animation elements and 5 new failures appear. Rejected permanently.
- **Never blanket-replace `cy.wait(...)`.** Replace a fixed wait only with a specific
  `should(...)` on what it was actually waiting for. Tiny waits (<200ms) are noise —
  removing them doesn't move full-run time (±2min run-to-run variance swamps it).
- **Never rewrite fumen expected values to make a test pass.** Classify first:
  intentional app change (`git log -L`/`-S` the behavior), test bug, or real regression.
  Decode and compare fumen strings with `src/lib/__tests__/fumen_semantic_diff.test.ts`
  (skipped unless `FUMEN_A` is set, so it never affects a normal `yarn test`):
  ```
  # PowerShell
  $env:FUMEN_A='v115@...'; $env:FUMEN_B='v115@...'; yarn test-ci fumen_semantic_diff
  # bash
  FUMEN_A='v115@...' FUMEN_B='v115@...' yarn test-ci fumen_semantic_diff
  ```
  `FUMEN_A` alone dumps every page (comment/flags/piece/board); with `FUMEN_B` it prints only
  the differing items per page (`page N: piece rotation expected=Reverse actual=Spawn`), with
  `(physically equivalent)` noted when the two pieces occupy the same 4 cells (e.g. I/S/Z
  Left/Right). Base64 substring comparison lies. A throwaway Jest (`decode()`,
  `getBlockPositions()`) remains a fallback for cases this tool doesn't cover.
- **`it.skip` is only for tests of unimplemented features** (e.g. the skipped live-URL-sync
  tests in `url_behavior_spec.js` — reactivate only when URL sync is implemented).
  Never skip a flaky test of a real feature; fix the app or the test.
- Revert every temporary aid before committing: `it.only`, `window.__state` exposure,
  throwaway diagnostic specs, added `cy.screenshot`.
