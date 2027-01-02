import { it } from "node:test";
import assert from "node:assert/strict";
import { sealGrid } from "../tools/seal-grid";
import { yangReading } from "../tools/yang-readings";
import sources from "../tools/cma-review.json";

it("counts the six panels once and excludes the heading and signature", () => {
  const panels = sources.filter((s) => s.workId === "1999.174");
  assert.equal(new Set(panels.map((p) => p.accession)).size, 6);
  assert.ok(panels.every((p) => p.review === "pending" && p.license === "CC0"));
  const width = 850,
    height = 3400;
  const rgb = new Uint8Array(width * height * 3);
  const draw = (x: number, y: number) => {
    rgb[(y * width + x) * 3] = 180;
  };
  for (let x = 100; x <= 730; x += 210)
    for (let y = 100; y <= 3220; y++) draw(x, y);
  for (let y = 100; y <= 3220; y += 240)
    for (let x = 100; x <= 730; x++) draw(x, y);
  const cells = panels.flatMap((_, i) => sealGrid(rgb, width, height, i + 1));
  assert.equal(cells.length, 205);
  const readings = cells.map(yangReading);
  assert.equal(readings[0]?.reading, "使");
  assert.equal(readings[5]?.reading, "美");
  assert.equal(readings[6]?.reading, undefined);
  assert.equal(readings[7]?.reading, "背");
  assert.equal(readings[142]?.reading, "錯");
  assert.equal(readings[143]?.reading, "綜");
  assert.equal(readings.at(-1)?.reading, "哉");
  assert.throws(() => yangReading({ panel: 1, column: 1, row: 1 }));
  assert.throws(() => yangReading({ panel: 6, column: 2, row: 11 }));
  assert.deepEqual(cells[0], {
    panel: 1,
    column: 2,
    row: 1,
    left: 315,
    top: 105,
    width: 200,
    height: 230,
  });
  assert.equal(cells.at(-1)?.row, 10);
  assert.equal(cells.at(-1)?.column, 2);
  rgb.fill(0);
  assert.throws(() => sealGrid(rgb, width, height, 1), /Unexpected red grid/);
});
