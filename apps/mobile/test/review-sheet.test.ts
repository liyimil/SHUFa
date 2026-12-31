import { it } from "node:test";
import assert from "node:assert/strict";
import { reviewSheet } from "../tools/review-sheet";
const cell = {
  accession: "2001.42",
  column: 5,
  row: 1,
  left: 2464,
  top: 28,
  width: 172,
  height: 140,
  reading: "天",
};
it("marks possible matches without asserting canonical letters or review", () => {
  const { records, html } = reviewSheet(
    [cell],
    new Map([["天", new Set(["文徵明", "铁保"])]]),
  );
  assert.deepEqual(records[0]?.flags, ["同字候选：文徵明"]);
  assert.equal(records[0]?.canonical_character, null);
  assert.equal(records[0]?.decision, "pending");
  assert.match(html, /162091\.jpg/);
  assert.doesNotMatch(html, /https?:|<script/);
});
it("rejects duplicate and invalid boxes and binds review to the exact crop and reading", () => {
  const revision = (c: typeof cell) =>
    reviewSheet([c], new Map()).records[0]?.revision;
  assert.throws(() => reviewSheet([cell, cell], new Map()));
  assert.throws(() => revision({ ...cell, left: 3399 }));
  assert.notEqual(revision(cell), revision({ ...cell, top: 29 }));
  assert.notEqual(revision(cell), revision({ ...cell, reading: "文" }));
});
