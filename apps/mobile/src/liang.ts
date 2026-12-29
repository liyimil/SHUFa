// Square viewports measured on the museum print files; no resynthesis.
export const scrolls = {
  1: { width: 878, height: 3400, side: "左轴", id: "2023.162.1" },
  2: { width: 859, height: 3400, side: "右轴", id: "2023.162.2" },
} as const;
export type Axis = keyof typeof scrolls;
export type WindowBox = {
  axis: Axis;
  order: number;
  x: number;
  y: number;
  size: number;
};
export const boxes: Record<string, WindowBox> = {
  永: { axis: 2, order: 1, x: 248, y: 145, size: 395 },
  夜: { axis: 2, order: 2, x: 250, y: 590, size: 385 },
  桂: { axis: 2, order: 6, x: 218, y: 2427, size: 380 },
  影: { axis: 2, order: 7, x: 196, y: 2891, size: 390 },
  清: { axis: 1, order: 1, x: 253, y: 132, size: 390 },
  晨: { axis: 1, order: 2, x: 248, y: 592, size: 400 },
  卷: { axis: 1, order: 5, x: 243, y: 2000, size: 385 },
  霜: { axis: 1, order: 7, x: 229, y: 2876, size: 390 },
};
export function liangBox(char: string) {
  return Object.prototype.hasOwnProperty.call(boxes, char)
    ? boxes[char]
    : undefined;
}
