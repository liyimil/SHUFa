import {
  beginComparisonGesture,
  defaultComparisonTransform,
  type ComparisonTransform,
  type GestureSnapshot,
  type TouchPoint,
} from "./comparison-transform";
import { scrolls, originalPositions, type Axis, type WindowBox } from "./liang";

export type Canvas = { width: number; height: number; axis: Axis };
export type PrintCanvas = {
  width: number;
  height: number;
  scan: { width: number; height: number };
};
type Surface = Canvas | PrintCanvas;
export const fullView = defaultComparisonTransform;
export const maxZoom = 6;

// Coordinates are relative to the centre of the visible area, in dp.
export function imageFrame(canvas: Surface, pose: ComparisonTransform) {
  const scan = "scan" in canvas ? canvas.scan : scrolls[canvas.axis];
  const k =
    Math.min(canvas.width / scan.width, canvas.height / scan.height) *
    pose.scale;
  const width = scan.width * k,
    height = scan.height * k;
  return {
    width,
    height,
    k,
    left: (canvas.width - width) / 2 + pose.translateX,
    top: (canvas.height - height) / 2 + pose.translateY,
  };
}

function bounded(canvas: Surface, scale: number, x: number, y: number) {
  const frame = imageFrame(canvas, { ...fullView, scale });
  const clamp = (value: number, extra: number) =>
    Math.sign(value) * Math.min(Math.abs(value), Math.max(0, extra / 2)) || 0;
  return {
    scale,
    rotation: 0,
    translateX: clamp(x, frame.width - canvas.width),
    translateY: clamp(y, frame.height - canvas.height),
  };
}

export function focusLetter(canvas: Canvas, box: WindowBox) {
  if (box.axis !== canvas.axis || canvas.width <= 0 || canvas.height <= 0)
    return fullView;
  const scan = scrolls[box.axis];
  const k = imageFrame(canvas, fullView).k;
  const scale = Math.min(
    maxZoom,
    Math.max(
      1,
      (Math.min(canvas.width, canvas.height) * 0.55) / (box.size * k),
    ),
  );
  return bounded(
    canvas,
    scale,
    (scan.width / 2 - box.x - box.size / 2) * k * scale,
    (scan.height / 2 - box.y - box.size / 2) * k * scale,
  );
}

// When controls change height, preserve a manual pan/zoom around the visible
// centre. A letter still at its automatic framing should fit the new canvas.
export function resizeReading(
  before: Canvas,
  after: Canvas,
  pose: ComparisonTransform,
  selected?: WindowBox,
) {
  if (!before.width || !before.height || before.axis !== after.axis)
    return selected ? focusLetter(after, selected) : fullView;
  if (!after.width || !after.height) return fullView;
  if (selected) {
    const auto = focusLetter(before, selected);
    if (
      pose.scale === auto.scale &&
      pose.translateX === auto.translateX &&
      pose.translateY === auto.translateY
    )
      return focusLetter(after, selected);
  }
  const factor = imageFrame(after, pose).k / imageFrame(before, pose).k;
  return bounded(
    after,
    pose.scale,
    pose.translateX * factor,
    pose.translateY * factor,
  );
}

export function scrollGesture(
  canvas: Surface,
  start: GestureSnapshot,
  points: TouchPoint[],
) {
  const current = beginComparisonGesture(start.transform, points);
  if (!current || current.touchCount !== start.touchCount) return null;
  const prev = start.transform;
  const factor = start.distance > 0 ? current.distance / start.distance : 1;
  const scale = Math.min(maxZoom, Math.max(1, prev.scale * factor));
  const ratio = scale / prev.scale;
  return bounded(
    canvas,
    scale,
    current.center.x + (prev.translateX - start.center.x) * ratio,
    current.center.y + (prev.translateY - start.center.y) * ratio,
  );
}

export function scrollLetters(axis: Axis) {
  return originalPositions
    .all()
    .map(({ char, box, id }) => [char, box, id] as const)
    .filter(([, b]) => b.axis === axis)
    .sort((a, b) => a[1].order - b[1].order);
}

export function positionAt(
  canvas: Canvas,
  pose: ComparisonTransform,
  x: number,
  y: number,
) {
  const frame = imageFrame(canvas, pose);
  const px = (x - frame.left) / frame.k,
    py = (y - frame.top) / frame.k;
  return scrollLetters(canvas.axis).find(
    ([, b]) => px >= b.x && px < b.x + b.size && py >= b.y && py < b.y + b.size,
  );
}
export function letterAt(...args: Parameters<typeof positionAt>) {
  return positionAt(...args)?.[0];
}
