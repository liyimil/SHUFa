import assert from "node:assert/strict";
import { it } from "node:test";

import {
  waitForPracticeAdvice,
  type PracticeView,
  type StructureMetrics,
} from "../src/api";
import {
  historicalReview,
  repeatReview,
  reviewMessage,
  usableAdvice,
} from "../src/practice-review";

const master: StructureMetrics = {
  anomalies: [],
  bbox_left_ratio: 0.25,
  bbox_top_ratio: 0.25,
  bbox_width_ratio: 0.5,
  bbox_height_ratio: 0.5,
  centroid_x: 0.5,
  centroid_y: 0.5,
  confidence: 1,
  foreground_ratio: 0.1,
  ink_aspect_ratio: 1,
  normalization: {
    canvas_height: 512,
    canvas_width: 512,
    source_height: 512,
    source_width: 512,
    offset_x: 0,
    offset_y: 0,
    scale: 1,
    version: "glyph-normalization-v1",
  },
  spatial_distribution: {
    bottom_left: 0.25,
    bottom_right: 0.25,
    top_left: 0.25,
    top_right: 0.25,
  },
};

function attempt(
  sequence: number,
  changes: Partial<StructureMetrics> = {},
): PracticeView["attempts"][number] {
  return {
    sequence,
    artworkId: String(sequence),
    imageUrl: "",
    createdAt: "",
    analysis: { id: "run-1", status: "READY", failureCode: null },
    advice: {
      status: "OK",
      measurement_version: "structure-measurement-v2",
      normalization_version: "glyph-normalization-v1",
      threshold_version: "structure-v1",
      model_version: "no-ml-geometry-v1",
      advanced_analysis_status: "UNAVAILABLE_NO_VALIDATED_CHARACTER_RULE",
      master: { ...master },
      user: { ...master, ...changes },
      suggestions: [],
    },
  };
}

it("ignores renewed image URLs but immediately withdraws stale advice during polling", async () => {
  const ready = attempt(1);
  const pending = { ...attempt(2), analysis: null, advice: null };
  const expected: PracticeView = {
    id: "session",
    character: "永",
    createdAt: "",
    master: {
      glyphId: "glyph",
      workTitle: "fixture",
      calligrapherName: "fixture",
      imageUrl: "signed-1",
    },
    attempts: [ready, pending],
  };
  let reads = 0;
  const updated = await waitForPracticeAdvice(
    "https://example.test",
    "token",
    expected.id,
    4,
    async () => {
      reads++;
      return Response.json({
        ...expected,
        master: { ...expected.master, imageUrl: "signed-2" },
        attempts: [
          reads === 1
            ? ready
            : {
                ...ready,
                advice: null,
                analysis: {
                  id: "run-1",
                  status: "FAILED",
                  failureCode: "ANALYSIS_INPUT_CHANGED",
                },
              },
          pending,
        ],
      });
    },
    { expected, delay: async () => {} },
  );
  assert.equal(reads, 2);
  assert.ok(usableAdvice(ready));
  assert.equal(usableAdvice(updated.attempts[0]), null);
});

it("distinguishes a dark reference from a dark photo and hides unsafe advice", () => {
  for (const source of ["master", "user"] as const) {
    const row = attempt(1);
    row.advice![source].anomalies = ["DARK_BORDER"];
    assert.equal(usableAdvice(row), null);
    assert.match(
      reviewMessage(row) ?? "",
      source === "master" ? /切换浅底/ : /纸面再拍/,
    );
  }
});

it("explains when old analysis cannot be paired with the current reference", () => {
  const row = attempt(1);
  row.analysis = {
    id: "old",
    status: "FAILED",
    failureCode: "ANALYSIS_INPUT_CHANGED",
  };
  assert.equal(usableAdvice(row), null);
  assert.match(reviewMessage(row) ?? "", /隐藏旧提示/);
});

function selected(sequence: number) {
  const row = attempt(sequence);
  row.createdAt = new Date(sequence * 1000).toISOString();
  return {
    artworkId: row.artworkId,
    attempt: row,
    character: "永",
    practiceId: "practice",
    master: {
      glyphId: "glyph",
      imageUrl: "master",
      calligrapherName: "fixture",
      workTitle: "fixture",
    },
  };
}

it("orders arbitrary history selections without changing the selection queue", () => {
  const picks = [selected(7), selected(2)];
  const history = historicalReview(picks);
  assert.equal(history?.review?.title, "第 2 次 → 第 7 次");
  assert.deepEqual(
    history?.pair.map((p) => p.artworkId),
    ["2", "7"],
  );
  assert.deepEqual(
    picks.map((p) => p.artworkId),
    ["7", "2"],
  );
  assert.equal(history?.note, null);
});

it("limits history to images when references or reliability differ", () => {
  const first = selected(1);
  const second = selected(2);
  const other = historicalReview([{ ...second, practiceId: "other" }, first]);
  assert.equal(other?.review, null);
  assert.equal(other?.pair[0]?.artworkId, "1");
  assert.match(other?.note ?? "", /不同练习/);
  for (const master of [
    { ...first.master, imageUrl: null },
    { ...first.master, glyphId: "other" },
  ]) {
    assert.equal(
      historicalReview([{ ...first, master }, second])?.review,
      null,
    );
  }
  second.attempt.analysis = {
    id: "run-1",
    status: "FAILED",
    failureCode: "FAILED",
  };
  assert.equal(historicalReview([first, second])?.review, null);
  assert.equal(historicalReview([first, first]), null);
  assert.equal(historicalReview([first, { ...second, character: "水" }]), null);
});

it("uses the last two retained sequences and preserves changes in direction", () => {
  const review = repeatReview([
    attempt(1),
    attempt(3, { centroid_x: 0.58, centroid_y: 0.4, ink_aspect_ratio: 1.2 }),
    attempt(5, { centroid_x: 0.48, ink_aspect_ratio: 0.9 }),
  ]);
  assert.deepEqual(review, {
    title: "第 3 次 → 第 5 次",
    rows: [
      "横向重心：偏右 8.0% → 偏左 2.0%",
      "纵向重心：偏上 10.0% → 约对齐",
      "宽高比：偏宽 20.0% → 偏窄 10.0%",
    ],
  });
});

it("does not compare mismatched references, versions, or invalid measurements", () => {
  const first = attempt(1);
  const second = attempt(2);
  assert.ok(second.advice);
  assert.equal(repeatReview([first]), null);
  assert.equal(repeatReview([second, first]), null);
  for (const changes of [
    { confidence: 0.49 },
    { centroid_y: NaN },
    { bbox_width_ratio: 0 },
    { ink_aspect_ratio: Infinity },
  ]) {
    assert.equal(repeatReview([first, attempt(2, changes)]), null);
  }
  second.advice.master.centroid_x = 0.45;
  assert.equal(repeatReview([first, second]), null);
  second.advice.master.centroid_x = 0.5;
  Object.assign(second.advice, { measurement_version: "old" });
  assert.equal(repeatReview([first, second]), null);
});

it("distinguishes an empty valid result from uncertain, failed and pending analysis", () => {
  const row = attempt(2);
  assert.ok(row.advice);
  assert.equal(reviewMessage(row), null);
  row.advice.status = "LOW_CONFIDENCE";
  assert.equal(usableAdvice(row), null);
  assert.match(reviewMessage(row) ?? "", /无法可靠判断/);
  assert.equal(repeatReview([attempt(1), row]), null);
  row.advice = null;
  row.analysis = { id: "run-1", status: "FAILED", failureCode: "FAILED" };
  assert.match(reviewMessage(row) ?? "", /失败/);
  row.analysis = { id: "run-2", status: "PENDING", failureCode: null };
  assert.match(reviewMessage(row) ?? "", /后台生成/);
});
