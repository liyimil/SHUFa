import { it } from "node:test";
import { metColumns } from "../tools/met-columns";
import { sources } from "../tools/review-sources";
it("keeps attributed works out of named pairs and anchors spaced accessions", () => {
  const cells = sources
    .filter((s) => [36122, 40061, 45777].includes(Number(s.id)))
    .flatMap((s) =>
      metColumns(s.id, s.width, s.height).map((c) => ({
        ...c,
        accession: s.accession,
      })),
    );
  assert.equal(cells.length, 82);
  assert.throws(() => metColumns(36122, 4000, 1783));
  const sheet = reviewSheet(cells, new Map());
  assert.ok(!sheet.pairedReadings.includes("高"));
  assert.match(sheet.html, /id="p1976.384.2a,_b:1:1"/);
});
import assert from "node:assert/strict";
import { reviewSheet } from "../tools/review-sheet";
it("groups only distinct named authors and keeps repeat occurrences linked", () => {
  const base = {
    accession: "1999.174.1",
    column: 2,
    row: 1,
    left: 20,
    top: 20,
    width: 100,
    height: 130,
    reading: "天",
  };
  const cells = [base, { ...base, row: 2, top: 150 }];
  assert.deepEqual(reviewSheet(cells, new Map()).pairedReadings, []);
  const sheet = reviewSheet(
    [...cells, { ...base, accession: "2001.42" }],
    new Map(),
  );
  assert.deepEqual(sheet.pairedReadings, ["天"]);
  assert.match(sheet.html, /href="#p1999.174.1:2:2"/);
});
import { zhengCells } from "../tools/zheng-fu";
it("keeps Met credit distinct and the uncertain opening unlabelled", () => {
  const { records, html } = reviewSheet(
    zhengCells(2295, 4000).map((c) => ({ ...c, accession: "2015.784.9" })),
    new Map(),
  );
  assert.equal(records.length, 16);
  assert.equal(records.filter((r) => r.proposed === null).length, 2);
  assert.match(html, /大都会艺术博物馆 · 隶书箴言/);
  assert.match(html, /Public Domain/);
  assert.doesNotMatch(html, /CC0/);
  assert.throws(() => zhengCells(4000, 2295));
});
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
