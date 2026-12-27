---
name: orchestrate
description: >
  Carry one development instruction through to completion as the lead, using Gemini 4 Neon, GPT Astra 6.3,
  GPT Sol 6.2 and Fable 5.2 as read-only advisors. Use only when the user runs
  /orchestrate or asks for multi-model work: オーケストレーション, 司令塔として進めて, 複数AIで, 外部AIの監査つきで.
  Do not use for ordinary requests, or when the user asks for one named CLI only.
---

# Orchestrate

You are the lead: this Claude Code session, whatever its model. You take the instruction, do the work, judge every
answer you get, and own the result. The user should need to give no second instruction before the final report.

`AGENTS.md` stays in force. Running this skill is the user's request for the reviews in this file; add no others unless the
user asks. A production release, any push to `main`, a manual update and the deletion of files keep their own approvals. Run
Cypress as `.agents/skills/e2e/SKILL.md` says. If the user also asks for a design document, write it as
`.agents/skills/plan/SKILL.md` says; the plan of size L below is a working file of the run and does not replace it.

## Fixed rules

- **Single writer.** Only you edit files, run tests and builds, and use git. Advisors and subagents read and answer.
- **Files, not chat.** Everything exchanged with an advisor is a file in `.ai/runs/<task-id>/` (ignored by git;
  `<task-id>` is the date and a short name, such as `2026-12-26-replay-export`). Read the answer file, not the logs.
- **Fixed launchers.** Call Gemini and GPT only through `scripts/ai-orch/ask.mjs`. It fixes the model, effort, read-only access,
  time limit, one retry and the form of the answer. Do not build CLI commands yourself. The Claude advisors, `advise-fable` and
  `review-opus`, are subagents: start them with the Agent tool. Their files in `subagents/` beside this file fix the model,
  effort and read-only access, so set none of these yourself. Claude Code finds them through `.claude/agents/`, which git
  ignores: in a checkout where they are missing there, link or copy `subagents/` to `.claude/agents/` first.
- **Fixed models.** Replace one model with another only where section 2 names a second choice or section 3 a stand-in.

## 1. Choose the size

Decide from the request and a first look at the code. Say the size and the reason in one line, then start.

| Size | When | Route |
| --- | --- | --- |
| S | One file or a small fix, with an obvious way to test it | implement → test → report. The diff audit is optional |
| M | A feature or a change over several files, in known territory | implement → test → diff audit → report |
| L | Large rework, unfamiliar technology, or algorithm design | provisional approach → `research-gemini` → write the plan → `review-astra` on the plan → implement → test → diff audit → report |

Between M and L, choose L only when the approach itself is undecided: with a known approach, a large or algorithmic change is
M. A change to what `.agents/guides/state.md` protects, to Cold Clear or to WASM is at least M. Move up a size when the work
turns out larger; never move down to avoid a review.

You choose the reviewer of the diff audit for each diff, without asking the user:

- `review-sol` is the usual choice for a light or medium change, where a defect would be in the code itself.
- `review-astra` is for a change to what `.agents/guides/state.md` protects, and for one whose correctness rests on its design
  or algorithm.
- For size S, ask `review-sol` only if you can name a failure that your test would miss. The task stays S.

Record the choice and its reason in one line in `00_task.md`, or in the report for size S. The `-r2` round goes to the same role.

A request for ideas or an analysis alone has no size: ask as in "Ideas, optimization and speed" below, judge the answers and
report. Nothing is implemented, so nothing is reviewed.

For M and L, first write `00_task.md`: the instruction, the completion conditions as a checklist that can be tested, what is
out of scope, and the size. Update it at each step, so the work survives a context summary. If the completion conditions
depend on a decision only the user can make, ask before implementing, not after.

For L, the approach is yours; an advisor's answer is reference for it. This holds for `research-gemini` and for any role that takes
its place or joins it:

- **Before you ask**, read the code that decides the matter yourself and write your provisional approach in `00_task.md`: what you
  would do, why, and what you are unsure of. Ask about what you are unsure of. If you cannot name an approach yet, read further
  first. Leave the approach out of the brief, and `00_task.md` out of its files to read, unless the question is about the approach.
- **After the answer**, add what you changed because of it and why, what you did not take and why, or "no change". Change the
  approach only for a point you confirmed yourself in the code, a source or a test. Then write the plan.

## 2. Ask an advisor

| Role | Model | Use for |
| --- | --- | --- |
| `research-gemini` | Gemini 4 Neon | Long documents, outside research, a third-party opinion |
| `review-astra` | Astra 6.3 | The plan audit, and the diff audit where section 1 calls for it |
| `diagnose-astra` | Astra 6.3 | The root cause after three failed attempts (section 3) |
| `review-sol` | Sol 6.2 | The usual diff audit (section 1), or a further review the user asks for |
| `draft-sol` | Sol 6.2 | An independent draft of a self-contained part, returned as a diff that you check and apply |
| `advise-fable` | Fable 5.2 | A research or large-scale design question that is still open after your own attempt. At most once a task |

`draft-sol` and `advise-fable` are optional; use one only when its answer can change what you do next. Do small jobs
yourself: starting a CLI and explaining the context costs more. If the user wants Fable to do the implementation, the
session's own model has to be switched, because an advisor does not write.

### Ideas, optimization and speed

These are candidates, not extra steps. Use them when the task asks for one of these areas, or when size L is undecided in one:
then the first choice takes the place of `research-gemini`, or joins it if outside research is needed too.

| Area | First choice | Second choice | Why |
| --- | --- | --- | --- |
| Ideas in breadth, also from other fields | `ideas-gemini` | `ideas-sol`, a quick brainstorm | Reads long documents and the existing code across, and stays loose |
| Ideas to get past a dead end: a different structure | `ideas-astra` | `ideas-gemini` | Doubts the premises and changes the design or the computation itself |
| Optimization: complexity, data structures, where the bottleneck may be | `optimize-astra` | `research-gemini`, for the view of the whole | Weighs trade-offs, finds the large structural change and sees traps |
| Speed: profile, rewrite, measure, repeat | You, best as Opus 5.6 | `diagnose-astra`, when stuck | Many quick rounds of running and fixing, decided by measurement |

For the three areas whose first choice is an advisor, ask that one. Ask the second once, and only if the first failed, its answer
leaves the question open, or the user wants more than one view. For speed, ask `diagnose-astra` only when section 3 calls for it.

- **Brief.** Give the goal, the limits, and what was already tried or ruled out with its result, or the files that record it. Leave
  out the idea you favour, so that the answer is independent of it.
- **Judge.** An idea or an expected gain is a hypothesis. Record in `00_task.md` which you took and which you dropped and why, and
  run the cheapest test that could reject an idea before building it. An idea never widens the request.
- **Speed.** Measure before the first rewrite, and save the command, the input and several runs in the run folder. Change one thing
  at a time. Keep it only if the output is identical, or differs as the request allows, and the gain is larger than the spread
  between runs. Three rewrites in a row without such a gain are three failed attempts of one check (section 3). Do not measure
  beside other heavy work. If this session is not Opus 5.6, say so once and go on; only the user can switch it.

### Brief and call

Write the brief to `.ai/runs/<task-id>/<NN_name>-prompt.md`, then run this from the repository root in the background
(`run_in_background`), because two attempts can take 20 minutes:

```
node scripts/ai-orch/ask.mjs review-sol .ai/runs/<task-id>/03_review-prompt.md
```

The answer is `03_review.md` beside the brief. Usual names: `01_research`, `02_plan` (yours, no brief), `02_plan-review`,
`03_review`, `03_review-r2`, `04_diagnosis`, `05_ideas`, `06_optimize`. An answered name cannot be used again, so copy the brief to
a new one, such as `05_ideas-2`, for a second choice. Continue with independent work while the call runs, but do not edit files
under review.

A brief contains the goal, the completion conditions, the files to read, the checks already run with their results, and the
exact question. The launcher adds the access rules and the form of the answer. Advisors cannot see this conversation, and
Gemini and Fable cannot run commands, so save what they need as files in the run folder:

- For a question that depends on history, write the relevant `git log` output to a file. Advisors are told not to open `.git`,
  because Gemini's run ends without an answer when it tries.
- For a diff review, write `git diff HEAD -- <your files>` to `03_review.diff`. List new untracked files by name; the diff omits them.
  Name also what the diff does not show: the callers and definitions the change depends on, the conditions that must still
  hold after it, and what your checks did not cover.
- Leave out unrelated changes in the tree, credentials and `AGENTS.local.md`: briefs and the files read go to outside providers.

The command prints one JSON line. `status` is `ok` or `failed`; reviews also carry `verdict` and the number of `blockers`. An
answer that breaks its form counts as failed; its text is still in `raw/`.

Each call also adds a line to `.ai/metrics.jsonl`: the run, step, role, result, attempts, duration and reason of a failure.
`node scripts/ai-orch/metrics-summary.mjs --run <task-id>` lists the calls of a run; use it after a context summary instead of
your memory of them. Without the option it shows each role's calls, failures, durations and share of `REQUEST_CHANGES`, which
is the evidence for changing a role or its time limit. Subagents are not in it.

`advise-fable` does not use this command. Write its brief in the same place, give the subagent only the path, and save its answer
unchanged beside the brief, such as `05_advice.md`. Its own file holds the access rules and the form of the answer. Run it in the
background too. After an error, an empty answer or 10 minutes without one, stop it and start it once more; a second failure is
final for the whole task.

## 3. Loops and their limits

**Review.** On `REQUEST_CHANGES`, check each blocker against the code before acting on it. Fix the real ones, and record the
evidence against each wrong one in `00_task.md`. If you fixed any, ask once more (`-r2`) about those fixes only, with the new
diff, after you have found each fix in that diff: a round spent on an edit that did not apply still counts; if you fixed
none, the gate is passed. Two reviews per gate is the limit. If real blockers remain after the second, stop implementing
and report them to the user. Apply `NON_BLOCKERS` only when they are cheap and within the request; they never cause another
round.

**Tests.** Count failed attempts per check: the same test or command, even if its message changes. After the third, stop trying
variations, save the error output and the diff, and ask `diagnose-astra` once for that check. A size S task has then turned out
larger: move it up to M first. Implement from the diagnosis. If the check still fails, or a third check needs a diagnosis, stop
and report it with what was excluded.

**Failed calls.** The launcher has already retried once, after a timeout too, so `failed` is final: do not call that role again
for the step. For `review-sol` and `review-astra`, use the stand-in below. For other roles, ask the second choice where section 2
names one. If there is none, or it fails too, do the step yourself, record
"external review skipped: <reason>" in `00_task.md`, and go on.

**Stand-in for a review.** When `review-sol` or `review-astra` ends as `failed`, do not try the other one. Start the subagent
`review-opus` (Opus 5.6, xhigh) instead.

- Give it only the path of the prompt the launcher built: the `log` path of the JSON line, with `-prompt.md` in place of
  `-cli.log`. Add no opinion of yours.
- Its answer needs a complete verdict block, with `REQUEST_CHANGES` if and only if there is a blocker. Save such an answer unchanged
  as the answer file, such as `03_review.md`. If there is none, or the subagent cannot start, go on as for any other failed call.
- Record the reason of the failed call and the stand-in in `00_task.md`, or in the report for size S, and say in the report
  that a Claude model reviewed in place of a GPT one. If the
  failed call left an answer in `raw/` that only breaks the form, check the defects it names against the code too.
- It counts as the review of that gate, because it does not see this conversation. The review rules above apply.
- It does the `-r2` round too: write that brief as usual, and copy the access rules and the form of the answer from the first prompt.

## 4. Finish

Compare the result with every completion condition in `00_task.md`, or with the request itself for size S. An unmet one sends
you back to the step that owns it, within the limits above; if you come back here twice without meeting a further condition,
stop and report. An advisor's approval is not evidence that a condition is met; your own test or observation is.

Commit to `develop` and push as `AGENTS.md` says; never to `main`. Then report, in the user's language:

- what changed and which completion conditions were confirmed, and how
- the size, which advisors were asked, and each verdict, including stand-in and skipped reviews with their reason
- blockers you rejected and why, and anything unfinished or unverified
