import { createInterface } from "node:readline";
import process from "node:process";
import console from "node:console";

// One bounded window supplied by the log collector. Never copy identifiers,
// paths, messages or arbitrary event names into metric labels or diagnostics.
const queues = [
  "artwork_analysis",
  "glyph_crop",
  "source_segmentation",
  "practice_analysis",
  "artwork_deletion",
];
const http = () => ({
  requests: 0,
  errors5xx: 0,
  authDenied: 0,
  durations: [],
});
const services = { api: http(), ai: http() };
const jobs = Object.fromEntries(
  queues.map((name) => [
    name,
    {
      completed: 0,
      failedAttempts: 0,
      callbackFailures: 0,
      delays: [],
      runs: [],
    },
  ]),
);
const recognition = { available: 0, degraded: 0, failed: 0 };
const uploads = { completedRequests: 0, failed: 0 };
const cancellationSweep = { checked: 0, removed: 0, failed: 0 };
let ignored = 0,
  invalid = 0,
  events = 0,
  queueErrors = 0,
  enqueueFailures = 0;
const validMs = (value) => Number.isSafeInteger(value) && value >= 0;
const p95 = (values) =>
  values.length
    ? values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]
    : null;
function record(row) {
  if (!row || typeof row.event !== "string") {
    invalid++;
    return;
  }
  const { event, statusCode, path, durationMs } = row;
  if (
    event === "http_request_completed" ||
    event === "ai_http_request_completed"
  ) {
    if (
      !validMs(durationMs) ||
      !Number.isInteger(statusCode) ||
      statusCode < 100 ||
      statusCode > 599 ||
      typeof path !== "string"
    ) {
      invalid++;
      return;
    }
    const api = event === "http_request_completed";
    const service = api ? services.api : services.ai;
    service.requests++;
    service.durations.push(durationMs);
    if (statusCode >= 500) service.errors5xx++;
    if (statusCode === 401 || statusCode === 403) service.authDenied++;
    if (
      api &&
      row.method === "POST" &&
      /^\/api\/v1\/uploads\/[^/]+\/complete\/?$/.test(path)
    ) {
      uploads.completedRequests++;
      if (statusCode >= 400) uploads.failed++;
    }
    if (!api && path === "/v1/glyph-recognition" && row.method === "POST") {
      if (statusCode >= 400) recognition.failed++;
      else if (row.recognitionStatus === "AVAILABLE") recognition.available++;
      else if (row.recognitionStatus === "DEGRADED") recognition.degraded++;
      else invalid++;
    }
  } else if (event === "cancelled_upload_sweep") {
    if (
      ![row.checked, row.removed, row.failed].every(
        (value) => validMs(value) && value <= 100,
      ) ||
      row.removed > row.checked
    ) {
      invalid++;
      return;
    }
    cancellationSweep.checked += row.checked;
    cancellationSweep.removed += row.removed;
    cancellationSweep.failed += row.failed;
  } else if (event === "queue_producer_error") queueErrors++;
  else if (event === "practice_analysis_enqueue_failed") enqueueFailures++;
  else {
    const name = queues.find((q) => event.startsWith(q + "_"));
    if (!name) {
      ignored++;
      return;
    }
    const queue = jobs[name];
    if (event === name + "_completed") {
      queue.completed++;
      if (validMs(row.startDelayMs) && validMs(row.runMs)) {
        queue.delays.push(row.startDelayMs);
        queue.runs.push(row.runMs);
      }
    } else if (event === name + "_failed") queue.failedAttempts++;
    else if (event === name + "_failure_callback_failed")
      queue.callbackFailures++;
    else {
      ignored++;
      return;
    }
  }
  events++;
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  if (events + invalid + ignored >= 100000) {
    console.error("Report window exceeds 100000 lines; split the input.");
    process.exit(2);
  }
  try {
    record(JSON.parse(line));
  } catch {
    invalid++;
  }
}
const alerts = [];
if (!events) alerts.push("no_events");
if (invalid) alerts.push("invalid_input");
for (const [name, service] of Object.entries(services)) {
  service.p95Ms = p95(service.durations);
  delete service.durations;
  if (service.errors5xx) alerts.push(name + "_5xx");
  if (service.authDenied >= 10 && service.authDenied / service.requests >= 0.2)
    alerts.push(name + "_auth_denied");
}
for (const [name, queue] of Object.entries(jobs)) {
  queue.timed = queue.delays.length;
  queue.startDelayP95Ms = p95(queue.delays);
  queue.runP95Ms = p95(queue.runs);
  delete queue.delays;
  delete queue.runs;
  if (queue.failedAttempts) alerts.push(name + "_failed");
  if (queue.callbackFailures) alerts.push(name + "_callback_failed");
  if (queue.startDelayP95Ms > 30000) alerts.push(name + "_slow_start");
}
if (queueErrors) alerts.push("queue_producer_error");
if (enqueueFailures) alerts.push("practice_analysis_enqueue_failed");
if (uploads.failed) alerts.push("upload_completion_failed");
if (cancellationSweep.failed) alerts.push("cancelled_upload_sweep_failed");
if (recognition.failed) alerts.push("recognition_failed");
const trials = recognition.available + recognition.degraded;
if (trials >= 10 && recognition.degraded / trials >= 0.5)
  alerts.push("recognition_degraded");
console.log(
  JSON.stringify({
    events,
    ignored,
    invalid,
    services,
    uploads,
    cancellationSweep,
    recognition,
    queueErrors,
    enqueueFailures,
    jobs,
    alerts,
  }),
);
process.exitCode = !events || invalid ? 2 : alerts.length ? 1 : 0;
