import { it } from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../tools/reconcile";
import { reviewSheet } from "../tools/review-sheet";
import { metColumns } from "../tools/met-columns";

const { records } = reviewSheet(
  metColumns(48926, 3837, 2640).map((c) => ({
    ...c,
    accession: "1989.363.85",
  })),
  new Map(),
);
const batch = records.slice(0, 1);
const a = {
  ...records[0]!,
  reviewer: "A",
  reviewedAt: "2026-07-01T01:00:00.000Z",
  decision: "accept",
  observed_character: "山",
  canonical_character: "山",
  image_quality: 80,
  beginner_weight: 75,
  authenticity_grade: "A_ORIGINAL",
};
const b = { ...a, reviewer: "B" };
it("accounts for every position without publishing matches", () => {
  assert.equal(records.length, 135);
  assert.equal(reconcile(batch, batch, [b]).pending, 1);
  assert.deepEqual(reconcile(batch, [a], [b]).alignedForManualCheck, [a.id]);
  assert.deepEqual(
    reconcile(batch, [a], [{ ...b, image_quality: 50 }]).disputed,
    [a.id],
  );
  const reject = { decision: "reject", note: "裁边" };
  assert.deepEqual(
    reconcile(batch, [{ ...a, ...reject }], [{ ...b, ...reject }]).bothRejected,
    [a.id],
  );
  assert.deepEqual(reconcile(batch, [a], [{ ...b, ...reject }]).disputed, [
    a.id,
  ]);
});
it("rejects stale, forged, incomplete or malformed entries", () => {
  for (const patch of [
    { box: [0, 0, 1, 1] },
    { reviewer: " ａ " },
    { revision: "x" },
    { reviewedAt: "" },
    { canonical_character: "水" },
    { observed_character: "?" },
    { image_quality: 101 },
    { decision: "reject" },
    { authenticity_grade: "AI" },
  ])
    assert.throws(() => reconcile(batch, [a], [{ ...b, ...patch }]));
  assert.throws(() => reconcile(batch, [a], []));
  assert.throws(() => reconcile(records.slice(0, 2), [a, a], [b, b]));
});
