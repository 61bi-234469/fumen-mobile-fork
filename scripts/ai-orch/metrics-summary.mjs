// Shows what ask.mjs recorded in .ai/metrics.jsonl, for .agents/skills/orchestrate/SKILL.md.
//   node scripts/ai-orch/metrics-summary.mjs                  one line per role
//   node scripts/ai-orch/metrics-summary.mjs --run <task-id>  the calls of one run, oldest first
// Subagents (advise-fable, review-opus) are not started by ask.mjs, so they are not in the file.

import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { METRICS_PATH } from "./ask.mjs";

/** Reads the records of a metrics file. A line that is not a JSON object is skipped, such as one cut off by a crash. */
export function readMetrics(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").flatMap((line) => {
    try {
      const record = JSON.parse(line);
      return record && typeof record === "object" ? [record] : [];
    } catch {
      return [];
    }
  });
}

const seconds = (ms) => (ms / 1000).toFixed(0);
const percent = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "-");

function table(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => String(row[column]).length)));
  return rows.map((row) => row.map((cell, column) => String(cell).padEnd(widths[column])).join("  ").trimEnd()).join("\n");
}

/** One line per role: how often it was called, answered and retried, how long it took, and how its reviews ended. */
export function summarize(records) {
  const roles = Map.groupBy(records, ({ role }) => role);
  const rows = [...roles].sort(([a], [b]) => a.localeCompare(b)).map(([role, calls]) => {
    const answered = calls.filter(({ status }) => status === "ok");
    const reviews = answered.filter(({ verdict }) => verdict);
    const durations = calls.map(({ duration_ms: duration }) => duration);
    const reasons = Map.groupBy(calls.filter(({ failure_reason: reason }) => reason), ({ failure_reason: reason }) => reason);
    return [role, calls.length, percent(answered.length, calls.length), calls.filter(({ attempts }) => attempts > 1).length,
      seconds(durations.reduce((sum, duration) => sum + duration, 0) / calls.length), seconds(Math.max(...durations)),
      percent(reviews.filter(({ verdict }) => verdict === "REQUEST_CHANGES").length, reviews.length),
      [...reasons].map(([reason, failed]) => `${reason} ${failed.length}`).join(", ") || "-"];
  });
  if (!rows.length) return "no calls recorded";
  return table([["role", "calls", "ok", "retried", "mean s", "max s", "REQUEST_CHANGES", "failed by"], ...rows]);
}

/** The calls of one run in the order they ended. */
export function listRun(records, runId) {
  const calls = records.filter(({ run_id: run }) => run === runId);
  if (!calls.length) return `no calls recorded for ${runId}`;
  return table([["ended", "step", "role", "status", "attempts", "s", "verdict", "blockers"],
    ...calls.map((call) => [call.timestamp, call.step, call.role, call.failure_reason ?? call.status, call.attempts,
      seconds(call.duration_ms), call.verdict ?? "-", call.blockers ?? "-"])]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [option, runId, ...rest] = process.argv.slice(2);
  if (option !== undefined && (option !== "--run" || !runId || rest.length)) {
    console.error("the only option is --run <task-id>");
    process.exitCode = 2;
  } else {
    const records = readMetrics(METRICS_PATH);
    console.log(option ? listRun(records, runId) : summarize(records));
  }
}
