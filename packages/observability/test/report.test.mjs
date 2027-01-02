import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";

function report(rows, exit) {
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../report.mjs", import.meta.url))],
    {
      input: rows
        .map((row) => (typeof row === "string" ? row : JSON.stringify(row)))
        .join("\n"),
      encoding: "utf8",
    },
  );
  assert.equal(run.status, exit, run.stderr);
  assert.doesNotMatch(run.stdout + run.stderr, /private-secret/);
  return JSON.parse(run.stdout);
}
test("counts late upload cleanup and alerts on failures without logging identifiers", () => {
  const event = "cancelled_upload_sweep";
  const data = report(
    [
      { event, checked: 2, removed: 1, failed: 0 },
      { event, checked: 1, removed: 0, failed: 1, error: "private-secret" },
    ],
    1,
  );
  assert.deepEqual(data.cancellationSweep, {
    checked: 3,
    removed: 1,
    failed: 1,
  });
  assert.deepEqual(data.alerts, ["cancelled_upload_sweep_failed"]);
  assert.equal(
    report([{ event, checked: 0, removed: 1, failed: 0 }], 2).invalid,
    1,
  );
});
const request = {
  event: "http_request_completed",
  method: "POST",
  path: "/api/v1/uploads/private-secret/complete",
  requestId: "private-secret",
  durationMs: 30,
  statusCode: 201,
};
const ai = {
  ...request,
  event: "ai_http_request_completed",
  path: "/v1/glyph-recognition",
  recognitionStatus: "AVAILABLE",
};
test("aggregates bounded anonymous metrics and nearest-rank latency", () => {
  const data = report(
    [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...request,
        durationMs: 20 - i,
      })),
      ai,
      {
        event: "glyph_crop_completed",
        startDelayMs: 500,
        runMs: 90,
        jobId: "private-secret",
      },
    ],
    0,
  );
  assert.equal(data.services.api.p95Ms, 19);
  assert.equal(data.uploads.completedRequests, 20);
  assert.equal(data.recognition.available, 1);
  assert.equal(data.jobs.glyph_crop.runP95Ms, 90);
  assert.equal(data.jobs.artwork_deletion.startDelayP95Ms, null);
});
test("alerts on failed uploads, deletion, callbacks, queue delay and recognition degradation", () => {
  const data = report(
    [
      { ...request, statusCode: 500 },
      { event: "artwork_deletion_failed", error: "private-secret" },
      { event: "artwork_deletion_failure_callback_failed" },
      { event: "practice_analysis_completed", startDelayMs: 30001, runMs: 10 },
      ...Array(10).fill({ ...ai, recognitionStatus: "DEGRADED" }),
      { ...ai, statusCode: 422 },
    ],
    1,
  );
  assert.deepEqual(data.alerts.sort(), [
    "api_5xx",
    "artwork_deletion_callback_failed",
    "artwork_deletion_failed",
    "practice_analysis_slow_start",
    "recognition_degraded",
    "recognition_failed",
    "upload_completion_failed",
  ]);
  assert.equal(data.recognition.degraded, 10);
  assert.equal(data.recognition.failed, 1);
});
test("empty, unrecognized or malformed inputs cannot pass as a healthy window", () => {
  assert.deepEqual(report([], 2).alerts, ["no_events"]);
  assert.equal(report([{ event: "private-secret" }], 2).ignored, 1);
  assert.equal(
    report([request, "private-secret", { ...request, durationMs: -1 }], 2)
      .invalid,
    2,
  );
});
