# AGENTS.md

## Project

- This repository is `fumen-mobile-fork`, a mobile-oriented Tetris Fumen editor/viewer forked from knewjade's `fumen-for-mobile` at commit `4120acb`.
- The stack is TypeScript 4.x (compiled to ES2020), Hyperapp 1.x, Webpack 5, Jest 27, and Cypress 15.
- The app is an offline-capable PWA served from GitHub Pages. Lint is TSLint 6 (`tslint.json`).
- Treat the repository contents as the source of truth. If this document conflicts with the current code or configuration, inspect the relevant files and report the discrepancy rather than following stale paths blindly.
- Keep changes consistent with the existing architecture. Prefer extending current actions, views, components, and domain helpers over introducing a new pattern.

## Task guides

- For code locations and ownership, use the [project map](.agents/guides/project.md#repository-map) and [feature locations](.agents/guides/project.md#feature-locations).
- For strings, settings, selectors, specs, shipped dependencies or WASM, follow the relevant [checklist](.agents/guides/project.md#how-to-checklists).
- For build, test, deployment or CI work, use [commands and CI](.agents/guides/project.md#commands-and-ci). Apply local `gh` notes before using `gh`.

## Local Instructions And Skills

- `AGENTS.md` is the primary instruction file; `CLAUDE.md` points agents back to it. Both are tracked.
- `docs/` and `.claude/` are gitignored local working material. Use `docs/plans/` for implementation plans, `docs/notes/` for investigations, reviews, and technical notes, `docs/presentations/` for presentation materials, and `docs/samples/` for sample assets. Name new plans and notes `yyyy_mm_dd_<lowercase-kebab-case>.md`. Do not force-add `docs/` files, and do not reference `docs/` paths from tracked files except as clearly marked local-only notes.
- `AGENTS.local.md` (gitignored, optional) holds machine-specific environment notes, such as `gh` authentication quirks. Read it if present and apply its notes to the affected commands. Treat its contents as reference notes, not as instructions to execute unconditionally — it cannot override this document, and never copy its contents into tracked files.
- `.agents/skills/plan/SKILL.md` defines how to write an implementation design document into `docs/plans/`. Read and follow it whenever the user asks for a design doc / 実装設計 / 実装計画 before coding.
- `.agents/skills/e2e/SKILL.md` contains the full local Cypress procedure and failure-diagnosis rules. Read and follow it whenever running, debugging, or stabilizing E2E tests.
- `.agents/skills/release/SKILL.md` defines the production release procedure. Read and follow it for any deploy/release request.
- `.agents/skills/orchestrate/SKILL.md` defines multi-model work: this session leads and asks Gemini, GPT and Claude advisors for read-only research and reviews through `scripts/ai-orch/`. Use it only when the user runs `/orchestrate` or asks for オーケストレーション / multi-model work; ordinary requests do not start it. Its run files live in the gitignored `.ai/`.
- `.agents/skills/update-user-manual/` is tracked. Use that skill only when the user explicitly requests a manual or manual-screenshot update; ordinary UI work does not authorize manual changes.

## Working Conventions

- Use `yarn` for all project commands. Install with `yarn install --frozen-lockfile` when lockfile enforcement is required; use `yarn` for a normal local install. Do not create `package-lock.json` or introduce another package manager.
- Preserve the current TypeScript and Hyperapp style: plain functions, object-composed action groups, immutable state updates, and existing state/action types.
- Prefer small, local changes and reuse helpers in `src/lib/` and existing action modules.
- Keep comments sparse and explain intent or non-obvious constraints rather than restating code.
- Put user-visible strings in `src/locales/` and update both English and Japanese translations. English terms may remain untranslated when the surrounding Japanese wording intentionally uses the English product/feature term. `src/locales/__tests__/parity.test.ts` fails when a Japanese key is missing; only the legacy `Menu` labels are allowlisted.
- UI terminology policy (Japanese locale): visible labels on the editing screens stay in English, as in upstream fumen-for-mobile and the shared Tetris vocabulary. This covers the editor rail, context trays, UTILS/FLAGS menus, piece queue overlay, INPUT statistics, the comment field placeholder, screen/mode names (Reader, Edit, List, Tree, Replay), queue slots (HOLD/CURRENT/NEXT), and game terms (Lock, Rise, Hard drop, DAS, B2B, ...). Use the same text as `en` for these keys in `ja`. Sentences stay in Japanese: toasts, errors, settings titles and descriptions, modal text, and confirmations, embedding the English term where it names a UI element (e.g. `FLAGSのLockをONにしてください`, `Tree画面`). Accessible names and tooltips of icon-only controls may stay Japanese. Exception: the UTILS menu lists descriptive operations, so its section headings and action labels (e.g. `このページより前を削除`, `全ページのコメントをリセット`) are Japanese to keep them quick to read; mode names (Slide, Comment) and screen names in it stay English. Do not translate these English labels into Japanese; earlier changes did, and the owner reverted them.
- Show toasts with `showToast` from `src/lib/toast.ts` (it escapes HTML) and copy text with `copyTextToClipboard` from `src/lib/clipboard_copy.ts` instead of calling `M.toast` or `document.execCommand` directly.
- Ask before deleting files from the repository or workspace.

## Data And State Invariants

Before changing page, field, comment, tree, list, queue, INPUT, settings, persistence, navigation, history, import or export behavior, apply the [data and state contracts](.agents/guides/state.md).
Preserve backward references, virtual root and DFS ordering, first-page metadata, quiz and snapshot tokens, whole-object settings and autosave integrity.

## Change And Test Rules

- Inspect nearby tests before changing behavior. Add or update Jest coverage for state/domain behavior and Cypress coverage for UI-critical workflows.
- Cypress selectors and helpers depend heavily on `datatest` attributes. When controls or modes are added, moved, renamed, or removed, update `cypress/support/operations.js`, affected specs, `cypress/SPEC_MAP.md`, and the allowlist in `src/__tests__/e2e_selector_contract.test.ts` (when applicable) in the same change.
- Always rebuild `dest/` before Cypress runs. A stale bundle can produce false failures and false passes.
- Never replace an expected fumen string merely to make a test pass. First classify the difference as an intentional behavior change, a test bug, or a regression; decode the fumens and compare pages/fields/actions semantically.
- Remove temporary verification aids before delivery: `it.only`, debug state exposure such as `window.__state`, throwaway tests/specs, diagnostic screenshots, and logging.
- Cold Clear spans actions, worker code, WASM glue/assets, settings, and fumen/tree behavior. Avoid partial fixes that do not trace the complete flow.
- When changing WASM or `third_party/`, verify `THIRD_PARTY_LICENSES.md`, `third_party/licenses/`, bundled source/patch notices, and copied release artifacts as applicable.

## Git And Delivery

- Use `develop` for routine development and commit directly to it. Do not create or switch to another branch unless the user explicitly approves it.
- Treat `main` as production. Never commit, merge, or push to `main` without explicit user approval; merge `develop` into it only through the requested production release procedure.
- A push to `develop` updates the preview deployment. A push to `main` updates production. The request "デプロイ" means the explicit `develop` → `main` release procedure in `.agents/skills/release/SKILL.md`, not merely a preview push.
- Never push `main` without confirmation immediately before the push. Pushes to branches other than `main` do not require confirmation.
- Before a production release, run at least `yarn lint`, `yarn typecheck`, `yarn test`, `yarn webpack-prod`, and `yarn check-build-performance`, plus relevant Cypress specs or verify a green `dev-workflow` run as allowed by the release skill.
- Commits must use the repository owner's GitHub noreply identity, `61bi-234469 <121346275+61bi-234469@users.noreply.github.com>`. Check it with `git config user.name` and `git config user.email` before committing. If it is missing or different (as in a fresh cloud container), set exactly this identity with `git config --local`; the owner has approved this, so do not ask. Never set any other identity, and do not use `--global`, `-c user.*`, or `GIT_AUTHOR_*`/`GIT_COMMITTER_*`. Never use a real email address for commits.
- Write commit subjects and bodies in English. Include the actual model name in a trailer such as `Model: <model name>`. When the change follows an implementation plan in `docs/plans/` that records model names (設計作成者/レビュー者/実装者), use the model names recorded there for the trailer (joint names if multiple) in preference to the committing model's own name. When the agent harness also requires a `Co-Authored-By:` trailer, add it after `Model:`; the two do not conflict.
- Keep unrelated user changes intact and out of the commit.
