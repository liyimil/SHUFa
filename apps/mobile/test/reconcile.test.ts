import { it } from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "../tools/reconcile";
import { previewCsv } from "../tools/review-export";
import { parseContentImportCsv } from "../../api/src/admin/content-import.csv";
import { reviewSheet } from "../tools/review-sheet";
import { metColumns } from "../tools/met-columns";
import { requiredGrade, sources, pendingStyles } from "../tools/review-sources";
it("does not double-count leaves or infer cursive from mixed hands", () => {
  const report = pendingStyles(
    new Set(["1999.174.1", "1999.174.2", "1989.363.85"]),
  );
  assert.deepEqual(report.bySourceLabel, { 篆书: 1, 行草: 1 });
  assert.deepEqual(report.missingExactLabels, ["楷书", "行书", "草书", "隶书"]);
});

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
const pick = {
  id: a.id,
  revision: a.revision,
  sha256: a.sha256,
  source_asset_id: "00000000-0000-4000-8000-000000000001",
};
it("exports only an explicit matching manual selection in admin template order", () => {
  const transcription = '山,"水"\n日';
  const [part] = previewCsv(
    batch,
    [{ ...a, transcription }],
    [{ ...b, transcription }],
    [pick],
  );
  const row = parseContentImportCsv(part!.csv)[0]!.rawData;
  assert.equal(row.transcription, transcription);
  assert.equal(row.observed_character, "山");
  assert.equal(row.source_asset_id, pick.source_asset_id);
  assert.equal(row.source_sha256, a.sha256);
  assert.deepEqual(
    [row.bbox_x, row.bbox_y, row.bbox_width, row.bbox_height].map(Number),
    a.box,
  );
  for (const selection of [
    [],
    [pick, pick],
    [{ ...pick, sha256: "wrong" }],
    [{ ...pick, revision: "wrong" }],
    [{ ...pick, source_asset_id: "wrong" }],
  ])
    assert.throws(() => previewCsv(batch, [a], [b], selection));
  for (const other of [
    a,
    batch[0],
    { ...b, image_quality: 44 },
    { ...b, decision: "reject", note: "裁边" },
  ])
    assert.throws(() => previewCsv(batch, [a], [other], [pick]));
});
it("splits at both import limits and refuses conflicting assets or spreadsheet formulas", () => {
  const many = Array.from({ length: 201 }, (_, i) => ({
    ...batch[0]!,
    id: "test-" + i,
    box: [i, 0, 100, 100],
  }));
  const selection = many.map(({ id }) => ({ ...pick, id }));
  const run = (transcription: string) => {
    const assessments = (reviewer: string) =>
      many.map(({ id, box }) => ({ ...a, id, box, reviewer, transcription }));
    return previewCsv(many, assessments("A"), assessments("B"), selection);
  };
  assert.deepEqual(
    run("").map((p) => p.ids.length),
    [200, 1],
  );
  const long = run("山".repeat(1000));
  assert.ok(long.length >= 3 && long.every((p) => p.csv.length <= 80000));
  assert.throws(() => run("  =1+1"), /transcription/);
  selection[1]!.source_asset_id = "00000000-0000-4000-8000-000000000002";
  assert.throws(() => run(""), /mapping/);
});
it("rejects unanimous misclassification across all known rubbing leaves", () => {
  const rubbings = sources.filter((s) => "title" in s && /拓/.test(s.title));
  assert.equal(rubbings.length, 9);
  for (const scan of rubbings) {
    const grade = requiredGrade(scan.accession);
    assert.equal(grade, "B_RUBBING_OR_AUTHORIZED_EDITION");
    const [row] = reviewSheet(
      [
        {
          accession: scan.accession,
          column: 1,
          row: 1,
          left: 10,
          top: 10,
          width: 100,
          height: 100,
        },
      ],
      new Map(),
    ).records;
    const accept = (reviewer: string, authenticity_grade: string) => ({
      ...row,
      reviewer,
      authenticity_grade,
      decision: "accept",
      reviewedAt: a.reviewedAt,
      observed_character: "山",
      canonical_character: "山",
      image_quality: 80,
      beginner_weight: 75,
    });
    for (const invalid of ["A_ORIGINAL", "C_MODERN_COPY"])
      assert.throws(
        () => reconcile([row!], [accept("a", invalid)], [accept("b", invalid)]),
        /rubbing grade/,
      );
    assert.equal(
      reconcile([row!], [accept("a", grade)], [accept("b", grade)])
        .alignedForManualCheck.length,
      1,
    );
  }
});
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
it("counts only agreed physical samples, grouping exact observed characters by named artist", () => {
  const cells = [
    "1999.174.1",
    "1999.174.2",
    "2001.42",
    "2004.65",
    "2019.420.16",
    "1999.174.1",
    "1992.166.2a–ff",
  ].map((accession, i) => ({
    accession,
    column: 1,
    row: i + 1,
    left: 5,
    top: 5,
    width: 80,
    height: 80,
    reading: "永",
  }));
  const rows = reviewSheet(cells, new Map()).records;
  const votes = (reviewer: string) =>
    rows.map((row, i) => ({
      ...a,
      ...row,
      reviewer,
      reviewedAt: a.reviewedAt,
      decision: "accept",
      observed_character: i === 3 ? "書" : "书",
      canonical_character: "书",
      variant_type: i === 3 ? "TRADITIONAL" : null,
      authenticity_grade:
        requiredGrade(row.accession) ??
        (i === 4 ? "C_MODERN_COPY" : "A_ORIGINAL"),
      image_quality: 80,
      beginner_weight: 60,
    }));
  const left = votes("A"),
    right = votes("B");
  const report = reconcile(rows, left, right.reverse()).alignedOnlyNotPublished;
  assert.equal(report.positions, 5);
  assert.equal(report.works, 4);
  assert.equal(report.namedArtists, 3);
  assert.equal(report.observedDistinct, 2);
  assert.equal(report.canonicalDistinct, 1);
  assert.equal(report.comparisonGroups, 1);
  assert.deepEqual(report.comparisons, {
    书: { 杨沂孙: [rows[0]!.id, rows[1]!.id], 铁保: [rows[2]!.id] },
  });
  assert.deepEqual(report.duplicates, [rows[5]!.id]);
  assert.deepEqual(report.modernCopies, [rows[4]!.id]);
  assert.equal(report.variants[0]?.relation, "TRADITIONAL");
  assert.equal(report.byGrade.B_RUBBING_OR_AUTHORIZED_EDITION, 1);
  assert.equal(report.styles.bySourceLabel["待核"], 1);
  assert.deepEqual(report.shortfall, {
    positions: 495,
    works: 16,
    namedArtists: 7,
    comparisonGroups: 49,
  });
  left[2]!.image_quality = 79;
  assert.equal(
    reconcile(rows, left, right).alignedOnlyNotPublished.comparisonGroups,
    0,
  );
  assert.equal(
    reconcile(rows, rows, rows).alignedOnlyNotPublished.positions,
    0,
  );
});
it("rejects stale, forged, incomplete or malformed entries", () => {
  for (const patch of [
    { box: [0, 0, 1, 1] },
    { reviewer: " ａ " },
    { revision: "x" },
    { reviewedAt: "" },
    { canonical_character: "水" },
    { variant_type: "TRADITIONAL" },
    { observed_character: "?" },
    { image_quality: 101 },
    { decision: "reject" },
    { authenticity_grade: "AI" },
  ])
    assert.throws(() => reconcile(batch, [a], [{ ...b, ...patch }]));
  assert.throws(() => reconcile(batch, [a], []));
  assert.throws(() => reconcile(records.slice(0, 2), [a, a], [b, b]));
});
