import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRecognition } from "../src/analysis/recognition.js";

test("keeps a model downgrade distinct from an outage", () => {
  assert.deepEqual(
    parseRecognition({
      status: "DEGRADED",
      model_version: "degraded-v1",
      candidates: [],
      degraded_reason: "private",
    }),
    { status: "DEGRADED", modelVersion: "degraded-v1", candidates: [] },
  );
  assert.equal(parseRecognition(null).status, "UNAVAILABLE");
});

test("invalid model outputs never suggest a character", () => {
  const first = { character: "永", confidence: 0.7 };
  for (const candidates of [
    [],
    [first, first],
    [first, { character: "水", confidence: 0.8 }],
    [{ character: "A", confidence: 0.5 }],
    [{ character: "山河", confidence: 0.8 }],
    ...[NaN, 1.1, -0.1, "0.4"].map((confidence) => [{ ...first, confidence }]),
  ]) {
    assert.deepEqual(
      parseRecognition({
        status: "AVAILABLE",
        model_version: "fixture-v1",
        candidates,
      }),
      { status: "UNAVAILABLE", modelVersion: null, candidates: [] },
    );
  }
  assert.equal(
    parseRecognition({
      status: "DEGRADED",
      model_version: "degraded-v1",
      candidates: [first],
    }).status,
    "UNAVAILABLE",
  );
});
