import assert from "node:assert/strict";
import test from "node:test";
import { tiebaoCells } from "../tools/tiebao";

test("2001.42 preserves repeated positions and excludes the clipped column", () => {
  const plane = new Uint8Array(3400 * 1363);
  const cells = tiebaoCells(plane, 3400, 1363);
  assert.equal(cells.length, 144);
  assert.equal(new Set(cells.map((c) => c.reading)).size, 130);
  assert.equal(cells[0]?.reading, "南");
  assert.equal(cells.at(-1)?.reading, "知");
  for (const [index, c] of cells.entries()) {
    assert.equal((c.column - 1) * 8 + c.row, index + 1);
    assert.ok(
      c.left >= 138 &&
        c.left + c.width <= 3300 &&
        c.top >= 28 &&
        c.top + c.height <= 1340,
    );
    assert.ok(c.inspectEdge);
    if (c.row > 1)
      assert.equal(c.top, cells[index - 1]!.top + cells[index - 1]!.height);
    if (c.column > 1) assert.equal(c.left + c.width, cells[index - 8]!.left);
  }
  assert.throws(() => tiebaoCells(plane, 1363, 3400), /Unexpected/);
  assert.throws(() => tiebaoCells(plane.fill(255), 3400, 1363), /Empty/);
});
