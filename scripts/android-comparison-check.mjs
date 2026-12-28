import assert from "node:assert/strict";
import { createRequire } from "node:module";

const sharp = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
)("sharp");

// The test fixture is red on the left and blue on the right. Only the saved
// draft is rotated clockwise. Find the canvas from its saturated corners.
export async function checkComparison(png, mode) {
  const {
    data,
    info: { width, height },
  } = await sharp(png)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  function color(x, y) {
    const i = 3 * (Math.floor(y) * width + Math.floor(x));
    const [r, g, b] = data.subarray(i, i + 3);
    if (g > 50) return "";
    if (r > 215 && b < 50) return "R";
    if (b > 215 && r < 50) return "B";
    if (Math.abs(r - 128) < 28 && Math.abs(b - 128) < 28) return "P";
    return "";
  }
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  for (let y = Math.floor(height * 0.1); y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      if (!color(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  assert.ok(
    right - left > width * 0.65 && bottom - top > width * 0.3,
    "Comparison images missing or clipped",
  );
  const side = mode === "side";
  const expected = side ? ["RRRB", "BBRB"] : ["RP", "PB"];
  for (const [index, row] of expected.entries()) {
    const y = top + (bottom - top) * (index ? 0.75 : 0.25);
    const actual = Array.from(row, (_, i) =>
      color(left + ((right - left) * (i + 0.5)) / row.length, y),
    ).join("");
    assert.equal(actual, row, mode + " comparison row " + index);
  }
}
