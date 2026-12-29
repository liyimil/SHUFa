// Square viewports measured on the museum print files; no resynthesis.
export const scrolls = {
  1: { width: 878, height: 3400, side: "左轴", id: "2023.162.1" },
  2: { width: 859, height: 3400, side: "右轴", id: "2023.162.2" },
  3: { width: 1009, height: 3400, side: "右起首行", id: "1998.169" },
  4: { width: 3400, height: 2807, side: "册页", id: "1961.421.2" },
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
export const museumFaces = [2, 3, 4] as const;
export type MuseumFace = (typeof museumFaces)[number];
export const works: Record<MuseumFace, Record<string, WindowBox>> = {
  2: boxes,
  3: {
    水: { axis: 3, order: 9, x: 766, y: 1514, size: 180 },
    文: { axis: 3, order: 15, x: 765, y: 2586, size: 190 },
    天: { axis: 3, order: 18, x: 754, y: 3120, size: 192 },
  },
  4: {
    行: { axis: 4, order: 1, x: 1920, y: 750, size: 266 },
    到: { axis: 4, order: 2, x: 1920, y: 1050, size: 266 },
    水: { axis: 4, order: 3, x: 1930, y: 1335, size: 264 },
    坐: { axis: 4, order: 6, x: 1196, y: 740, size: 268 },
    看: { axis: 4, order: 7, x: 1190, y: 1040, size: 268 },
    起: { axis: 4, order: 9, x: 1190, y: 1610, size: 277 },
  },
};
export function museumBox(char: string, face: number) {
  if (face !== 2 && face !== 3 && face !== 4) return undefined;
  return Object.prototype.hasOwnProperty.call(works[face], char)
    ? works[face][char]
    : undefined;
}
export function mastersFor(char: string) {
  return museumFaces.filter((face) => museumBox(char, face));
}

// The two couplet panels have equal displayed widths but different source sizes.
export function focusOffset(
  face: MuseumFace,
  char: string,
  top: number,
  rowWidth: number,
  viewport: number,
) {
  const box = museumBox(char, face);
  if (!box || viewport <= 0 || rowWidth <= 6) return 0;
  const panelWidth = face === 2 ? (rowWidth - 6) / 2 : rowWidth;
  const center =
    top + ((box.y + box.size / 2) * panelWidth) / scrolls[box.axis].width;
  return Math.max(0, center - viewport / 2);
}
