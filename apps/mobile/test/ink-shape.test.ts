import { it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { museumFaces, works } from "../src/liang";
import { inkShape, matchMuseum } from "../src/ink-shape";
import { museumShapes } from "../src/museum-shapes";

it("rebuilds each offline template and matches padded, compressed copies without using the draft label", async () => {
  let count = 0;
  for (const face of museumFaces)
    for (const [char, b] of Object.entries(works[face])) {
      const file = ["", "liang1", "liang2", "wen", "song"][b.axis];
      const scan = sharp("assets/" + file + ".jpg").extract({
        left: b.x,
        top: b.y,
        width: b.size,
        height: b.size,
      });
      const pixels = await scan.clone().resize(128).raw().toBuffer();
      assert.deepEqual(
        { char, face, ...inkShape(pixels) },
        museumShapes[count++],
      );
      const padded = await scan
        .clone()
        .resize(640)
        .extend({
          top: 80,
          bottom: 80,
          left: 80,
          right: 80,
          extendWith: "copy",
        })
        .jpeg({ quality: 86 })
        .toBuffer();
      const small = await sharp(padded)
        .resize(128)
        .jpeg({ quality: 94 })
        .toBuffer();
      const query = await sharp(small).raw().toBuffer();
      assert.deepEqual(matchMuseum(query), { char, face }, file + char);
      assert.equal(
        matchMuseum(await sharp(small).rotate(180).raw().toBuffer()),
        null,
      );
    }
  assert.equal(count, museumShapes.length);
});

it("does not force blank paper, a cross, an edge crop or a color block into the catalog", () => {
  const rgb = Buffer.alloc(128 * 128 * 3, 235);
  assert.equal(matchMuseum(rgb), null);
  for (let y = 12; y < 116; y++)
    for (let x = 12; x < 116; x++) {
      if (Math.abs(x - 64) < 7 || Math.abs(y - 64) < 7)
        rgb.fill(20, 3 * (128 * y + x), 3 * (128 * y + x + 1));
    }
  assert.equal(matchMuseum(rgb), null);
  rgb.fill(0, 0, 384);
  assert.equal(matchMuseum(rgb), null);
  rgb.fill(Buffer.from([255, 0, 0]));
  assert.equal(matchMuseum(rgb), null);
});
