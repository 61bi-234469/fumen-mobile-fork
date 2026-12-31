---
name: release
description: Production release for this repo — merge develop into main and push, which deploys to GitHub Pages. Use when the user asks to デプロイ / deploy / release / merge develop into main.
---

# Production release (develop → main → GitHub Pages)

A push to `main` triggers `.github/workflows/deploy.yml` and publishes the site.
"デプロイ" always means this procedure. Never commit directly to `main`.

## Preconditions

1. Confirm the user explicitly approved releasing to production **in this conversation**.
   Approval to push `develop` is NOT approval to merge into `main`.
2. Working tree: `git status` — unrelated user changes stay untouched; do not release
   with uncommitted changes that belong to the release.
3. You are on `develop` and it contains everything intended for release. Run
   `git fetch origin` first, then `git log origin/main..develop --oneline` and show this list
   to the user.
4. If that list contains user-visible UI or workflow changes, ask the user whether the user
   manual should be updated before the release (`.agents/skills/update-user-manual/`). Do not
   update the manual without that explicit request.
5. Update the in-app release notes in `src/locales/release_notes.ts` before validating:
   - Draft the user-visible changes of the list from step 3 in Japanese and English. Leave out
     refactoring, tests, CI and changes to things that were never released.
   - One entry per release date (Japan time). If the date already has an entry, add to it and raise
     its `revision` by one, which shows the unread dot again. Otherwise put a new entry with
     `revision: 1` at the top and drop entries beyond `MAX_RELEASE_NOTES` from the end.
   - Add the same release to the full history page, `resources/release-notes/index.html` and
     `resources/release-notes/en/index.html`, as a new dated section at the top. That page is prose,
     not a copy of the in-app items: lead with the one change that matters most (a heading and one or
     two sentences), keep the rest as a short list, and leave out what few users would notice.
   - Show the draft to the user and commit it to `develop` only after they approve the wording.
   - If nothing is visible to users, add nothing and say so.
   - If the push to `main` slips to another day, correct the date first.

## Validation (required before merging)

```bash
yarn lint
yarn typecheck
yarn test
yarn webpack-prod
yarn check-build-performance   # deploy.yml fails on the same precache budget
yarn check-sold-slear-exclusion --present  # verify the Sold Slear assets and credits
```

All must pass. Sold Slear is included in production and preview builds by default; do not set
`SOLD_SLEAR_ENABLED=false` unless the user requests an opt-out build. Additionally run the relevant Cypress specs (`.agents/skills/e2e/SKILL.md`)
when the released changes touch a flow with E2E coverage. If local E2E is not runnable
(GPU issue / timeout), a green `dev-workflow` run may stand in only for the exact commit
being released:

1. Push `develop` first (see Procedure) so CI runs on the release commit.
2. Wait for the `dev-workflow` run whose `headSha` equals `git rev-parse develop` to finish
   with `conclusion: success`. A green run on an older `develop` commit does not count.

```bash
git rev-parse develop
gh run list --workflow dev-workflow.yaml --branch develop --limit 5 --json headSha,status,conclusion,url
```

Apply any `gh` environment notes from `AGENTS.local.md` (gitignored, optional) to
every `gh` command in this skill.

## Procedure

```bash
# Per AGENTS.md, the merge commit must use the owner's GitHub noreply identity. Verify it;
# if it is missing or different, set exactly that identity in the local git config as
# AGENTS.md describes, without asking. Never use another identity.
git config user.name
git config user.email

# push develop first if it has unpushed commits (per AGENTS.md, no confirmation needed)
git push origin develop
# if local E2E was not runnable, wait here for the green dev-workflow run on this exact SHA

git checkout main
git pull origin main
git merge --no-ff develop      # merge commit message in English
git push origin main           # ← this deploys; confirm with the user immediately before
git checkout develop
```

- Pushing `develop` needs no extra confirmation (AGENTS.md). Ask for explicit confirmation
  immediately before the `main` push.
- A push to `develop` starts `dev-workflow` and also `deploy.yml`, which republishes the
  preview and production from the current `main` (built once per commit, then reused).
- After pushing main, verify the deploy:

```bash
gh run list --workflow deploy.yml --branch main --limit 1
```

Report the run result and the deployed commit to the user. If the deploy workflow fails,
investigate before doing anything else; do not re-push blindly.
