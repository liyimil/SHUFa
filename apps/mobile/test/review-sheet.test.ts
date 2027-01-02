import { it } from "node:test";
it("counts Zhao Zhiqian's two strips as one work, without the dedications", () => {
  const pair = metColumns(55495, 2978, 3722);
  const scan = sources.find((s) => s.id === 55495)!;
  assert.equal(scan.workId, "2000.345.1, .2");
  assert.equal(scan.style, "篆书");
  assert.equal(scan.review, "pending");
  assert.equal(pair.length, 10);
  assert.equal(pair.filter((p) => p.column === 1).length, 5);
  assert.ok(pair[0]!.left > pair[5]!.left);
  assert.equal(pair.filter((p) => !p.reading).length, 8);
});
it("tracks both slopes on a fan and binds Zhao positions to the detail image", () => {
  const stone = metColumns(49174, 3896, 1827);
  const shen = metColumns(45684, 2000, 1040);
  const zhao = metColumns("DP-24438-002", 4000, 1424);
  assert.deepEqual([stone.length, shen.length, zhao.length], [40, 39, 31]);
  for (const fan of [stone, shen]) {
    const right = fan.filter((c) => c.column === 1);
    const left = fan.filter((c) => c.column === 5);
    assert.ok(right[0]!.left > right.at(-1)!.left);
    assert.ok(left[0]!.left < left.at(-1)!.left);
  }
  assert.equal(zhao[0]?.reading, "羲");
  assert.throws(() => metColumns("DP-24438-002", 4000, 494));
});
it("binds Chen to the full resolution roll and keeps the Wen title separate", () => {
  const roll = metColumns("163506-full", 16218, 2454);
  assert.equal(roll.length, 40);
  assert.ok(roll.every((cell) => cell.left > 12000 && cell.width >= 200));
  assert.throws(() => metColumns("163506-full", 3400, 514));
  const wen = metColumns(45780, 4000, 3000);
  assert.equal(wen.length, 48);
  assert.deepEqual(
    wen.filter((c) => c.column === 1).map((c) => c.reading),
    ["文", "賦"],
  );
});
it("keeps the Feiyin cursive boundaries provisional and excludes the signature", () => {
  const cells = metColumns(829393, 4000, 3001);
  assert.equal(cells.length, 28);
  assert.equal(cells.filter((c) => c.reading).length, 18);
  assert.equal(cells.filter((c) => c.column === 6).length, 1);
  assert.equal(cells.at(-1)?.reading, "渓");
  assert.throws(() => metColumns(829393, 4000, 3000));
});
it("keeps the rubbing separate from the letter and skips the first mixed column", () => {
  const rubbing = metColumns(39899, 3552, 3000);
  const letter = metColumns(45775, 3764, 2807);
  assert.equal(rubbing.length, 57);
  assert.equal(rubbing[0]?.column, 2);
  assert.equal(rubbing.filter((c) => c.reading).length, 53);
  assert.equal(letter.length, 109);
  assert.equal(letter.filter((c) => c.reading).length, 91);
  assert.throws(() => metColumns(39899, 3764, 2807));
});
it("preserves the blank opening of the second rubbing column", () => {
  const positions = metColumns(64029, 3280, 5176);
  assert.equal(positions.length, 97);
  assert.equal(positions.find((p) => p.column === 2)?.row, 9);
  assert.equal(positions.find((p) => p.column === 2)?.reading, "弟");
  assert.equal(
    positions.find((p) => p.column === 5 && p.row === 9)?.reading,
    "封",
  );
});
it("keeps letter positions tied to their own scan and retains unknown readings", () => {
  const wang = metColumns(45812, 3757, 2848);
  const shen = metColumns(45660, 3869, 2840);
  assert.equal(wang.length, 55);
  assert.equal(shen.length, 79);
  assert.equal(wang.filter((c) => c.reading).length, 42);
  assert.equal(shen.filter((c) => c.reading).length, 60);
  assert.throws(() => metColumns(45660, 3757, 2848));
});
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
