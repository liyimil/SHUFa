import assert from "node:assert/strict";
import { it } from "node:test";
import {
  beginComparisonGesture,
  defaultComparisonTransform,
} from "../src/comparison-transform";
import { inspectTransform } from "../src/inspect-transform";

it("keeps the pinch focus stationary, limits drag, and resets offsets at 1x", () => {
  const start = beginComparisonGesture(defaultComparisonTransform, [
    { x: 40, y: 0 },
    { x: 60, y: 0 },
  ])!;
  const zoomed = inspectTransform(
    start,
    [
      { x: 30, y: 0 },
      { x: 70, y: 0 },
    ],
    300,
  )!;
  assert.equal(zoomed.scale, 2);
  assert.equal(zoomed.translateX, -50);
  const drag = beginComparisonGesture(zoomed, [{ x: 0, y: 0 }])!;
  assert.equal(
    inspectTransform(drag, [{ x: 500, y: 300 }], 300)?.translateX,
    150,
  );
  assert.equal(inspectTransform(drag, [], 300), null);
  const pinch = beginComparisonGesture(zoomed, [
    { x: -80, y: 0 },
    { x: 80, y: 0 },
  ])!;
  const reset = inspectTransform(
    pinch,
    [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
    ],
    300,
  )!;
  assert.equal(reset.scale, 1);
  assert.ok(!reset.translateX && !reset.translateY);
});
