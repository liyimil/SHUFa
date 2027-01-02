export type AnnotationBox = {
  bboxHeight: number;
  bboxWidth: number;
  bboxX: number;
  bboxY: number;
};
type Point = { x: number; y: number };
type Size = { width: number; height: number };

export function readBox(
  fields: Partial<Record<keyof AnnotationBox, string>>,
  size: Size,
): AnnotationBox | null {
  const number = (key: keyof AnnotationBox) =>
    fields[key]?.trim() ? Number(fields[key]) : NaN;
  const bboxX = number("bboxX"),
    bboxY = number("bboxY"),
    bboxWidth = number("bboxWidth"),
    bboxHeight = number("bboxHeight");
  if (
    ![bboxX, bboxY, bboxWidth, bboxHeight].every(Number.isSafeInteger) ||
    bboxX < 0 ||
    bboxY < 0 ||
    bboxWidth < 1 ||
    bboxHeight < 1 ||
    bboxX + bboxWidth > size.width ||
    bboxY + bboxHeight > size.height
  )
    return null;
  return { bboxX, bboxY, bboxWidth, bboxHeight };
}

export function pixelBox(start: Point, end: Point, size: Size): AnnotationBox {
  function range(a: number, b: number, limit: number) {
    const edge = (value: number) =>
      Math.round(Math.min(1, Math.max(0, value)) * limit);
    const low = Math.min(limit - 1, edge(Math.min(a, b)));
    return [low, Math.max(1, edge(Math.max(a, b)) - low)] as const;
  }
  const [bboxX, bboxWidth] = range(start.x, end.x, size.width);
  const [bboxY, bboxHeight] = range(start.y, end.y, size.height);
  return { bboxX, bboxY, bboxWidth, bboxHeight };
}
