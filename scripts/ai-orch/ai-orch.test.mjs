// Tests of ask.mjs and metrics-summary.mjs. Jest does not collect this file; run it with
//   node --test scripts/ai-orch/ai-orch.test.mjs

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import { checkForm, main, parseReview, runProgram } from "./ask.mjs";
import { listRun, readMetrics, summarize } from "./metrics-summary.mjs";

const block = (verdict, blockers, rest = "NON_BLOCKERS:\n- none") => `Notes first.\n\nVERDICT: ${verdict}\nBLOCKERS:\n${blockers}\n${rest}\n`;

test("a review is read from its last verdict block", () => {
  assert.deepEqual(parseReview(block("APPROVE", "- none")), { verdict: "APPROVE", blockers: [], nonBlockers: [] });
  const text = `The form is\nVERDICT: APPROVE | REQUEST_CHANGES\n${block("**REQUEST_CHANGES**",
    "- [a.mjs:3] first\n  its fix\n- [b.mjs:9] second", "NON_BLOCKERS:\n- rename x")}`;
  assert.deepEqual(parseReview(text), {
    verdict: "REQUEST_CHANGES", blockers: ["[a.mjs:3] first its fix", "[b.mjs:9] second"], nonBlockers: ["rename x"],
  });
  assert.equal(parseReview("VERDICT: APPROVE\r\nBLOCKERS: なし\r\nNON_BLOCKERS:\r\n- なし\r\n").verdict, "APPROVE");
});

test("an answer that cannot be decided mechanically is not a review", () => {
  for (const text of [
    "Looks good to me.",
    "VERDICT: APPROVE | REQUEST_CHANGES\nBLOCKERS:\n- none",
    "VERDICT: APPROVE",
    "VERDICT: APPROVE\nBLOCKERS:",
    block("APPROVE", "- none", ""),
    block("APPROVE", "- none", "NON_BLOCKERS:"),
    block("APPROVE", "- [a.mjs:3] broken\nBLOCKERS:\n- none"),
    block("APPROVE", "Everything is fine"),
    block("APPROVE", "- none\nBut see a.mjs:3"),
    block("APPROVE", "- [a.mjs:3] broken"),
    block("REQUEST_CHANGES", "- none"),
    block("REQUEST_CHANGES: APPROVE", "- none"),
  ]) assert.throws(() => parseReview(text), undefined, text);
});

test("a draft needs a diff, and the other forms their headings", () => {
  checkForm("draft", "```diff\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n```\nNo assumptions.");
  checkForm("diagnosis", "**CAUSE**: a\n## RULED_OUT\nb\nFIX: c\nCHECK: d");
  for (const text of ["Change line 3.", "```diff\n@@ -1 +1 @@\n-a", "```diff\n@@ -1 +1 @@\n\n```", "@@ -1 +1 @@\n```js\nx\n```"]) {
    assert.throws(() => checkForm("draft", text), /unified diff/, text);
  }
  assert.throws(() => checkForm("diagnosis", "CAUSE: a\nFIX: c"), /RULED_OUT, CHECK/);
  assert.throws(() => checkForm("diagnosis", "CAUSE:\nRULED_OUT:\nFIX:\nCHECK: d"), /CAUSE, RULED_OUT, FIX$/);
  checkForm("ideas", "IDEAS:\n1. a\nKNOWN\nis a word here\n\n**KNOWN:** none\n\n### **PICKS**\n1. a first");
  checkForm("ideas", "IDEAS: a\r\nKNOWN\r\nKNOWN: none\r\nPICKS\r\na\r\n");
  assert.throws(() => checkForm("ideas", "IDEAS:\n1. a\nKNOWN issues remain.\nPICKS: a"), /KNOWN$/);
  assert.throws(() => checkForm("ideas", "IDEAS:\n1. a\nKNOWN: none\nPICKS:\n1."), /PICKS$/);
  assert.throws(() => checkForm("ideas", "IDEAS:\n1. a\nKNOWN: none"), /PICKS$/);
  assert.throws(() => checkForm("alternatives", "PREMISES: a\nALTERNATIVES: b"), /FIRST_TEST$/);
  assert.throws(() => checkForm("optimization", "BOTTLENECKS: a\nCHANGES: b\nMEASURE: d"), /TRAPS$/);
});

// The parent prints the PID of the child it starts, so the log holds it before the parent can end.
const parent = (options) => `const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"],
  { stdio: "inherit"${options} }); console.log(child.pid);`;

async function withLog(run) {
  const directory = mkdtempSync(join(tmpdir(), "ai-orch-"));
  try {
    return await run(join(directory, "cli.log"));
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function endsSoon(pid) {
  for (let tries = 0; tries < 50; tries += 1) {
    try { process.kill(pid, 0); } catch { return true; }
    await sleep(100);
  }
  return false;
}

test("a program past its time limit is stopped together with its children", () => withLog(async (logPath) => {
  await assert.rejects(runProgram(process.execPath, ["-e", `${parent("")} setInterval(() => {}, 1000)`], { logPath, timeoutMs: 5000 }), /timed out after 5 s/);
  const pid = Number(readFileSync(logPath, "utf8"));
  assert.ok(pid > 0);
  assert.ok(await endsSoon(pid));
}));

test("a descendant that outlives the program does not hold the call open", () => withLog(async (logPath) => {
  const pid = Number(await runProgram(process.execPath, ["-e", `${parent(", detached: true")} child.unref()`], { logPath, timeoutMs: 60_000 }));
  assert.ok(pid > 0);
  process.kill(pid); // Throws unless the descendant is still alive.
  assert.ok(await endsSoon(pid));
}));

test("a program does not share the console, so another one cannot change its code page", { skip: process.platform !== "win32" }, async () => {
  const codePage = () => withLog((logPath) => runProgram("cmd.exe", ["/d", "/c", "chcp"], { logPath, timeoutMs: 30_000 }));
  const before = await codePage();
  assert.match(before, /\d+/);
  await withLog((logPath) => runProgram("cmd.exe", ["/d", "/c", "chcp 65001"], { logPath, timeoutMs: 30_000 }));
  assert.equal(await codePage(), before);
});

test("a log that cannot be opened fails the call before the program starts", () => withLog(async (logPath) => {
  await assert.rejects(runProgram(process.execPath, ["-e", ""], { logPath: join(logPath, "missing", "cli.log"), timeoutMs: 5000 }), { code: "ENOENT" });
}));

// The brief has to be under .ai/runs of this repository, which git ignores. The metrics go to a temporary file.
async function withRun(run) {
  const runId = `test-${process.pid}-${Date.now()}`;
  const directory = join(import.meta.dirname, "../../.ai/runs", runId);
  const temporary = mkdtempSync(join(tmpdir(), "ai-orch-"));
  const printed = [];
  const { log, error } = console;
  Object.assign(console, { log: (line) => printed.push(line), error: () => {} });
  try {
    mkdirSync(directory, { recursive: true });
    const metricsPath = join(temporary, "metrics.jsonl");
    const call = async (step, ask, contract = "review", ...options) => {
      writeFileSync(join(directory, `${step}-prompt.md`), "Review this.");
      const code = await main(["fake", join(directory, `${step}-prompt.md`), ...options],
        { roles: { fake: { ask, model: "model-a", effort: "low", contract } }, metricsPath });
      return { code, summary: JSON.parse(printed.at(-1) ?? "null"), get metrics() { return readMetrics(metricsPath); } };
    };
    return await run({ runId, call, metricsPath });
  } finally {
    Object.assign(console, { log, error });
    for (const path of [directory, temporary]) rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

test("each call adds one metrics line, whether it was answered or not", () => withRun(async ({ runId, call }) => {
  const approved = await call("03_review", async () => block("APPROVE", "- none"));
  assert.equal(approved.code, 0);
  assert.deepEqual({ ...approved.summary, seconds: 0, log: "" }, {
    role: "fake", model: "model-a", status: "ok", attempts: 1, log: "", output: `.ai/runs/${runId}/03_review.md`,
    verdict: "APPROVE", blockers: 0, seconds: 0,
  });
  const { timestamp, duration_ms: duration, ...first } = approved.metrics[0];
  assert.ok(!Number.isNaN(Date.parse(timestamp)) && duration >= 0);
  assert.deepEqual(first, {
    run_id: runId, step: "03_review", role: "fake", expected_model: "model-a", actual_model: "model-a", status: "ok",
    attempts: 1, failure_reason: null, attempt_failures: [], verdict: "APPROVE", blockers: 0,
  });

  let tries = 0;
  const retried = await call("03_review-r2", async () => ((tries += 1) === 1 ? "" : block("REQUEST_CHANGES", "- [a.mjs:3] broken")));
  assert.deepEqual(retried.metrics.at(-1).attempt_failures, ["empty_response"]);
  assert.deepEqual([retried.metrics.at(-1).attempts, retried.metrics.at(-1).verdict, retried.metrics.at(-1).blockers], [2, "REQUEST_CHANGES", 1]);

  const mismatch = () => { throw Object.assign(new Error("answered by model-b instead of model-a"), { kind: "model_mismatch", model: "model-b" }); };
  const failed = [
    ["04_form", async () => "Looks good to me.", "format_error", null],
    ["05_model", mismatch, "model_mismatch", "model-b"],
    ["06_other", async () => { throw new Error("no launcher"); }, "error", null],
  ];
  for (const [step, ask, reason, model] of failed) {
    const { code, summary, metrics } = await call(step, ask);
    assert.equal(code, 1, step);
    assert.equal(summary.status, "failed");
    assert.deepEqual({ ...metrics.at(-1), timestamp: "", duration_ms: 0 }, {
      timestamp: "", run_id: runId, step, role: "fake", expected_model: "model-a", actual_model: model, status: "failed",
      attempts: 2, duration_ms: 0, failure_reason: reason, attempt_failures: [reason, reason], verdict: null, blockers: null,
    });
  }
  const ideas = await call("07_ideas", async () => "IDEAS: a\nKNOWN: none\nPICKS: a", "ideas");
  assert.deepEqual([ideas.metrics.at(-1).status, ideas.metrics.at(-1).verdict, ideas.metrics.length], ["ok", null, 6]);
}));

test("a time limit and an exit code are named in the metrics, and wrong usage leaves no line", () => withRun(async ({ call }) => {
  const program = (code) => (role, attempt) => runProgram(process.execPath, ["-e", code], attempt);
  const slow = await call("01_slow", program("setInterval(() => {}, 1000)"), "answer", "--timeout", "1");
  assert.deepEqual([slow.code, slow.metrics.at(-1).failure_reason, slow.summary.reason], [1, "timeout", "timed out after 1 s"]);
  const exited = await call("02_exit", program("process.exit(3)"), "answer");
  assert.deepEqual([exited.metrics.at(-1).failure_reason, exited.summary.reason], ["exit_error", "exit code 3"]);
  const usage = await call("03_usage", async () => "x", "answer", "--timeout", "0");
  assert.deepEqual([usage.code, usage.metrics.length], [2, 2]);
}));

test("a metrics file that cannot be written does not change the result of the call", () => withRun(async ({ call, metricsPath }) => {
  mkdirSync(metricsPath);
  const { code, summary } = await call("03_review", async () => block("APPROVE", "- none"));
  assert.deepEqual([code, summary.status, summary.verdict], [0, "ok", "APPROVE"]);
}));

test("the metrics are summed per role and listed per run", () => withLog(async (logPath) => {
  const record = (role, status, duration, more) => ({
    timestamp: "2026-12-27T01:00:00.000Z", run_id: "run-a", step: "03_review", role, status, attempts: 1, duration_ms: duration,
    failure_reason: null, verdict: null, blockers: null, ...more,
  });
  writeFileSync(logPath, `${[
    record("review-sol", "ok", 40_000, { verdict: "APPROVE", blockers: 0 }),
    record("review-sol", "ok", 100_000, { verdict: "REQUEST_CHANGES", blockers: 2, attempts: 2, step: "03_review-r2", run_id: "run-b" }),
    record("review-sol", "failed", 1_200_000, { failure_reason: "timeout", attempts: 2 }),
    record("ideas-sol", "ok", 93_400),
  ].map((line) => JSON.stringify(line)).join("\n")}\nnot json\n{"role": "cut o`);
  const records = readMetrics(logPath);
  assert.equal(records.length, 4);
  assert.deepEqual(summarize(records).split("\n").map((line) => line.split(/\s{2,}/)), [
    ["role", "calls", "ok", "retried", "mean s", "max s", "REQUEST_CHANGES", "failed by"],
    ["ideas-sol", "1", "100%", "0", "93", "93", "-", "-"],
    ["review-sol", "3", "67%", "2", "447", "1200", "50%", "timeout 1"],
  ]);
  assert.deepEqual(listRun(records, "run-b").split("\n")[1].split(/\s{2,}/),
    ["2026-12-27T01:00:00.000Z", "03_review-r2", "review-sol", "ok", "2", "100", "REQUEST_CHANGES", "2"]);
  assert.match(listRun(records, "run-a"), /review-sol\s+timeout\s+2\s+1200\s+-\s+-/);
  assert.equal(listRun(records, "run-c"), "no calls recorded for run-c");
  assert.equal(summarize([]), "no calls recorded");
  assert.deepEqual(readMetrics(join(logPath, "missing")), []);
}));
