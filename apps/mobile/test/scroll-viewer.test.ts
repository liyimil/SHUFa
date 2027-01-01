import { it } from "node:test";
import assert from "node:assert/strict";
import { readingLine } from "../src/reading";

it("keeps partial readings on their own axis and does not invent missing glyphs", () => {
  assert.equal(readingLine(1).join(""), "清晨··卷·霜");
  assert.equal(readingLine(2).join(""), "永夜···桂影");
  assert.equal(readingLine(3).join(""), "·······金水·····文·自天");
  assert.equal(readingLine(4).join(""), "行到水窮處坐看雲起時");
});
import { beginComparisonGesture } from "../src/comparison-transform";
it("fits cached prints from their own pixel dimensions without using a built-in axis", () => {
  for (const scan of [
    { width: 4000, height: 500 },
    { width: 700, height: 3600 },
  ]) {
    const area = { width: 320, height: 480, scan };
    const fit = imageFrame(area, fullView);
    assert.equal(fit.width / fit.height, scan.width / scan.height);
    assert.ok(fit.left >= 0 && fit.top >= 0);
    const start = beginComparisonGesture(fullView, [
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ])!;
    const zoom = scrollGesture(area, start, [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ])!;
    assert.equal(zoom.scale, 6);
    const drag = beginComparisonGesture(zoom, [{ x: 0, y: 0 }])!;
    const pose = scrollGesture(area, drag, [{ x: 9999, y: 9999 }])!;
    const frame = imageFrame(area, pose);
    assert.equal(frame.left, Math.max(0, (area.width - frame.width) / 2));
    assert.equal(frame.top, Math.max(0, (area.height - frame.height) / 2));
  }
});
import {
  fullView,
  scrollLetters,
  focusLetter,
  imageFrame,
  letterAt,
  scrollGesture,
} from "../src/scroll-viewer";

it("maps each selectable glyph back to the correct panel in full and focused views", () => {
  for (const [width, height] of [
    [320, 560],
    [760, 230],
  ] as const) {
    let count = 0;
    for (const axis of [1, 2, 3, 4] as const) {
      const canvas = { width, height, axis };
      for (const [char, b] of scrollLetters(axis)) {
        count++;
        for (const pose of [fullView, focusLetter(canvas, b)]) {
          const f = imageFrame(canvas, pose);
          const x = f.left + (b.x + b.size / 2) * f.k,
            y = f.top + (b.y + b.size / 2) * f.k;
          assert.ok(x > 0 && x < width && y > 0 && y < height);
          assert.equal(letterAt(canvas, pose, x, y), char);
        }
      }
    }
    assert.equal(count, 19);
  }
});

it("keeps the pinch point anchored and clamps each dimension independently", () => {
  const canvas = { width: 320, height: 520, axis: 3 as const };
  const origin = beginComparisonGesture(fullView, [
    { x: -10, y: 40 },
    { x: 10, y: 40 },
  ])!;
  const zoom = scrollGesture(canvas, origin, [
    { x: -20, y: 40 },
    { x: 20, y: 40 },
  ])!;
  assert.equal(zoom.scale, 2);
  assert.equal(zoom.translateY, -40);
  assert.equal(scrollGesture(canvas, origin, [{ x: 0, y: 0 }]), null);
  const drag = beginComparisonGesture(zoom, [{ x: 0, y: 0 }])!;
  const edge = scrollGesture(canvas, drag, [{ x: 9999, y: -9999 }])!;
  assert.equal(edge.translateX, 0);
  assert.equal(edge.translateY, -260);
  assert.equal(letterAt(canvas, edge, 1, 1), undefined);
  const pinch = beginComparisonGesture(edge, [
    { x: -20, y: 0 },
    { x: 20, y: 0 },
  ])!;
  assert.deepEqual(
    scrollGesture(canvas, pinch, [
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ]),
    fullView,
  );
});
