import { it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { decode } from "jpeg-js";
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

it("recovers mildly tilted, off-center copies without inventing another work", async () => {
  for (const angle of [-10, -5, 5, 10, 90]) {
    let hits = 0;
    for (const face of museumFaces)
      for (const [char, b] of Object.entries(works[face])) {
        const file = ["", "liang1", "liang2", "wen", "song"][b.axis];
        const padded = await sharp("assets/" + file + ".jpg")
          .extract({ left: b.x, top: b.y, width: b.size, height: b.size })
          .resize(640)
          .extend({
            top: 272,
            bottom: 288,
            left: 294,
            right: 266,
            extendWith: "copy",
          })
          .png()
          .toBuffer();
        const rotated = await sharp(padded)
          .rotate(angle)
          .linear(0.89, 7)
          .jpeg({ quality: 88 })
          .toBuffer({ resolveWithObject: true });
        const jpeg = await sharp(rotated.data)
          .extract({
            left: Math.floor(rotated.info.width / 2) - 400,
            top: Math.floor(rotated.info.height / 2) - 400,
            width: 800,
            height: 800,
          })
          .resize(128, 128)
          .jpeg({ quality: 94 })
          .toBuffer();
        const q = decode(jpeg, { useTArray: true, formatAsRGBA: false }).data;
        const result = matchMuseum(q);
        if (result) {
          assert.deepEqual(result, { char, face });
          hits++;
        }
      }
    if (angle === 90) assert.equal(hits, 0);
    else assert.ok(hits >= 15, "too few recovered at " + angle + ": " + hits);
  }
});

it("handles aliased silk texture after Android-style bilinear reduction without accepting a clipped glyph", async () => {
  const box = works[4]["水"]!;
  const scan = await sharp("assets/song.jpg")
    .extract({ left: box.x, top: box.y, width: box.size, height: box.size })
    .resize(640)
    .extend({ left: 80, right: 80, top: 80, bottom: 80, extendWith: "copy" })
    .raw()
    .toBuffer();
  for (const offset of [-0.5, 0, 0.5]) {
    const out = Buffer.alloc(128 * 128 * 3);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const u = ((x + 0.5) * 800) / 128 - 0.5 + offset;
        const v = ((y + 0.5) * 800) / 128 - 0.5 + offset;
        for (let k = 0; k < 3; k++) {
          let sum = 0;
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++) {
              const at =
                ((Math.floor(v) + i) * 800 + Math.floor(u) + j) * 3 + k;
              sum +=
                scan[at]! *
                (i ? v % 1 : 1 - (v % 1)) *
                (j ? u % 1 : 1 - (u % 1));
            }
          out[(y * 128 + x) * 3 + k] = Math.round(sum);
        }
      }
    const jpeg = await sharp(out, {
      raw: { width: 128, height: 128, channels: 3 },
    })
      .jpeg({ quality: 94 })
      .toBuffer();
    const q = decode(jpeg, { useTArray: true, formatAsRGBA: false }).data;
    assert.deepEqual(matchMuseum(q), { char: "水", face: 4 });
    q.copyWithin(0, 40 * 128 * 3);
    q.fill(128, 88 * 128 * 3);
    assert.equal(matchMuseum(q), null);
  }
});

it("matches Song water on white margins as well as with a close crop", async () => {
  const b = works[4]["水"]!;
  const scan = await sharp("assets/song.jpg")
    .extract({ left: b.x, top: b.y, width: b.size, height: b.size })
    .resize(640)
    .png()
    .toBuffer();
  for (const gap of [0, 80]) {
    const framed = await sharp(scan)
      .extend({
        top: gap,
        bottom: gap,
        left: gap,
        right: gap,
        background: "white",
      })
      .png()
      .toBuffer();
    const small = await sharp(framed)
      .resize(128)
      .jpeg({ quality: 94 })
      .toBuffer();
    const pixels = decode(small, { useTArray: true, formatAsRGBA: false }).data;
    assert.deepEqual(matchMuseum(pixels), { char: "水", face: 4 });
  }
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
