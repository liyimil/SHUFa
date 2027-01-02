import {
  type GestureSnapshot,
  type TouchPoint,
  type ComparisonTransform,
  updateComparisonGesture,
} from "./comparison-transform";

// Keep the same point under the fingers while zooming. Coordinates are
// relative to the centre of the square, not the phone or status bar.
export function inspectTransform(
  start: GestureSnapshot,
  points: TouchPoint[],
  size: number,
): ComparisonTransform | null {
  const next = updateComparisonGesture(start, points, size * 2);
  if (!next) return null;
  const scale = Math.max(1, next.scale);
  const limit = ((scale - 1) * size) / 2;
  const ratio = scale / start.transform.scale;
  const axis = (value: number, origin: number, focus: number) =>
    Math.max(-limit, Math.min(limit, value + (origin - focus) * (ratio - 1)));
  return {
    scale,
    rotation: 0,
    translateX: axis(
      next.translateX,
      start.transform.translateX,
      start.center.x,
    ),
    translateY: axis(
      next.translateY,
      start.transform.translateY,
      start.center.y,
    ),
  };
}
