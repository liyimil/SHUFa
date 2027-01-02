import assert from "node:assert/strict";
import { test } from "node:test";
import { pixelBox, readBox } from "../lib/source-box";

test("manual coordinates must be complete and within the selected original", () => {
  const fields = { bboxX: "0", bboxY: "1", bboxWidth: "20", bboxHeight: "9" };
  const size = { width: 20, height: 10 };
  assert.deepEqual(readBox(fields, size), {
    bboxX: 0,
    bboxY: 1,
    bboxWidth: 20,
    bboxHeight: 9,
  });
  for (const invalid of [
    { bboxX: "" },
    { bboxY: "1.1" },
    { bboxWidth: "21" },
    { bboxHeight: "0" },
    { bboxX: "-1" },
  ]) {
    assert.equal(readBox({ ...fields, ...invalid }, size), null);
  }
  assert.equal(readBox(fields, { width: 19, height: 10 }), null);
});

test("maps zoom-independent reverse drags through the last pixel", () => {
  const size = { width: 1200, height: 400 };
  const end = { x: 1.1, y: 1 };
  const start = { x: 0.75, y: -0.1 };
  const box = { bboxX: 900, bboxY: 0, bboxWidth: 300, bboxHeight: 400 };
  assert.deepEqual(pixelBox(start, end, size), box);
  assert.deepEqual(pixelBox(end, start, size), box);
  assert.deepEqual(pixelBox(end, end, size), {
    bboxX: 1199,
    bboxY: 399,
    bboxWidth: 1,
    bboxHeight: 1,
  });
});
