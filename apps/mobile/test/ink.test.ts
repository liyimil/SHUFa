import { it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { decode } from "jpeg-js";
import { works, museumFaces } from "../src/liang";
import { baselines, compareInk, inkRatio } from "../src/ink";

it("checks each reference against the bundled museum scan", async () => {
  for (const face of museumFaces)
    for (const [c, b] of Object.entries(works[face])) {
      const name = ["", "liang1", "liang2", "wen", "song"][b.axis];
      const pixels = await sharp("assets/" + name + ".jpg")
        .extract({ left: b.x, top: b.y, width: b.size, height: b.size })
        .resize(128, 128)
        .raw()
        .toBuffer();
      assert.equal(inkRatio(pixels, 128, false), baselines[face]?.[c], c);
    }
});
it("measures a compressed cross and rejects blank, colored, framed or clipped photos", async () => {
  const rgb = Buffer.alloc(128 * 128 * 3, 235);
  assert.equal(inkRatio(rgb, 128), null);
  function fill(x: number, y: number, w: number, h: number) {
    for (let j = y; j < y + h; j++)
      rgb.fill(22, (128 * j + x) * 3, (128 * j + x + w) * 3);
  }
  fill(24, 58, 80, 12);
  fill(58, 14, 12, 100);
  const jpg = await sharp(rgb, {
    raw: { width: 128, height: 128, channels: 3 },
  })
    .jpeg()
    .toBuffer();
  const decoded = decode(jpg, {
    useTArray: true,
    formatAsRGBA: false,
    maxResolutionInMP: 1,
    maxMemoryUsageInMB: 8,
  });
  assert.equal(inkRatio(decoded.data, 128), 0.8);
  assert.match(compareInk(0.8, 1), /较窄/);
  assert.match(compareInk(1, 0.8), /较宽/);
  assert.match(compareInk(null, 0.8), /暂不比较/);
  const original = Buffer.from(rgb);
  fill(7, 7, 114, 2);
  fill(7, 119, 114, 2);
  fill(7, 7, 2, 114);
  fill(119, 7, 2, 114);
  assert.equal(inkRatio(rgb, 128), null);
  original.copy(rgb);
  assert.equal(
    inkRatio(
      rgb.map((v, i) => (i % 3 ? 0 : v)),
      128,
    ),
    null,
  );
  fill(58, 0, 12, 14);
  assert.equal(inkRatio(rgb, 128), null);
  fill(0, 0, 128, 6);
  assert.equal(inkRatio(rgb, 128), null);
});
it("abstains if a tiny isolated mark changes the observed width or height", () => {
  for (const transpose of [false, true]) {
    const rgb = Buffer.alloc(128 * 128 * 3, 235);
    function fill(x: number, y: number, w: number, h: number) {
      for (let i = x; i < x + w; i++)
        for (let j = y; j < y + h; j++) {
          const start = (transpose ? 128 * i + j : 128 * j + i) * 3;
          rgb.fill(22, start, start + 3);
        }
    }
    fill(30, 58, 68, 12);
    fill(58, 14, 12, 100);
    assert.equal(inkRatio(rgb, 128), transpose ? 1.47 : 0.68);
    fill(3, 71, 3, 3);
    assert.equal(inkRatio(rgb, 128), null);
    fill(122, 71, 3, 3);
    assert.equal(inkRatio(rgb, 128), null);
  }
});
