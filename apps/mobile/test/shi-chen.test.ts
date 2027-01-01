import assert from "node:assert/strict";
import { it } from "node:test";
import { shiCells } from "../tools/shi-chen";
import { sources, matchAuthors } from "../tools/review-sources";
import { reviewSheet } from "../tools/review-sheet";
it("binds Shi Chen positions to one rubbing across seven separate scans", () => {
  const scans = sources.filter((s) => s.workId === "1992.166.2a–ff");
  assert.equal(scans.length, 7);
  const cells = scans.flatMap((s) =>
    shiCells(String(s.id), s.width).map((c) => ({
      ...c,
      accession: s.accession,
    })),
  );
  const authors = new Map([["晨", new Set(["梁启超"])]]);
  const { records, html } = reviewSheet(cells, authors);
  assert.equal(records.length, 208);
  assert.equal(new Set(records.map((r) => r.id)).size, 208);
  assert.equal(new Set(records.map((r) => r.sha256)).size, 7);
  assert.ok(records.every((r) => r.decision === "pending"));
  assert.ok(!records.some((r) => r.id === "1992.166.2a–ff:5:3"));
  assert.match(html, /DP363593.jpg/);
  assert.doesNotMatch(html, /同字候选/);
  assert.deepEqual(matchAuthors(authors, "佚名", "晨"), []);
  assert.deepEqual(matchAuthors(authors, "梁启超", "晨"), []);
  assert.throws(() => shiCells("DP363594", 3899));
});
