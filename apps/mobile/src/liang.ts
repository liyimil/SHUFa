import { positionIndex } from "./position-index.ts";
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
// Observation prompts for the visible museum windows, not assessments of a user's work.
const prompts: Record<MuseumFace, Record<string, string>> = {
  2: {
    永: "先看顶点与中竖是否对齐。写完对照两边的末端：左边向下，右边收得更高。",
    夜: "先找上方短点和长横之间的空隙。再看右下长笔伸到哪里，试着留出同样的空间。",
    桂: "看木字旁和右边各占多少宽。再对照左右两根竖笔，哪一根收得更低？",
    影: "把右边三撇的起点连成一条想象的线。再写一遍，留意最下方一撇伸得有多远。",
    清: "先看左边三点与右边横画的距离。再写右半边，比较最长的横画向右伸出了多少。",
    晨: "看上部的「日」收得多窄。写下部时先定左右两端，再比较撇和捺的落点高低。",
    卷: "先看中间一横怎样跨过字心。再写下方左右展开的两笔，给中间的小笔画留出空间。",
    霜: "先看雨字头与下面两部分之间的空白。再对照下方「木」和「目」的底部是否齐平。",
  },
  3: {
    金: "先看上方短斜笔与中间长笔的连接。留意左边小点的位置，再比一比底横伸向右侧的长度。",
    水: "先看中竖下端如何向左上回挑。再写右侧的弧线，观察它与中竖围出的空白。",
    文: "先找两条斜线的交叉点。再看右下长笔比左下落点低多少，按这个高差写一遍。",
    自: "先看左侧长笔高出右侧多少。下方写得窄一些，留意框内上下两处空白。",
    天: "比较上下两横的长短和倾斜方向。再看下方两笔分开的位置，试着保留中间的空白。",
  },
  4: {
    行: "先看左侧两笔之间的小空隙。再看右侧长竖的末端向哪边弯，写完对照两边的高度。",
    到: "先看右边长竖的位置和高度。再写左侧紧凑的笔画，留意左下横画与竖笔的距离。",
    水: "看中间长笔的起点比左右两边高多少。再对照右侧短小的回环，注意它与中笔之间的空隙。",
    坐: "先看左右两组笔画怎样分列在中竖两侧。写完检查下方短横与上部之间的留白。",
    看: "先找贯穿上半部、伸向左下的斜笔。再看右下部分收得多窄，试着保持这种疏密差别。",
    起: "先看上部左右两组笔画之间的距离。最后对照下方长笔向右托出的长度与末端的转折。",
  },
};
export function practicePrompt(char: string, face: number) {
  if ((face === 2 || face === 3 || face === 4) && museumBox(char, face))
    return prompts[face][char];
  return undefined;
}
export type MuseumFace = (typeof museumFaces)[number];
// Describes these specific works, not the author's entire body of work.
export const scriptStyles: Record<MuseumFace, string> = {
  2: "楷书",
  3: "行楷",
  4: "草书",
};
export const works: Record<MuseumFace, Record<string, WindowBox>> = {
  2: boxes,
  3: {
    金: { axis: 3, order: 8, x: 756, y: 1340, size: 178 },
    水: { axis: 3, order: 9, x: 766, y: 1514, size: 180 },
    文: { axis: 3, order: 15, x: 765, y: 2586, size: 190 },
    自: { axis: 3, order: 17, x: 765, y: 2965, size: 154 },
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
// Keep the 119 defaults first. Later occurrences append without replacing them.
export const originalPositions = positionIndex(
  museumFaces.flatMap((work) =>
    Object.entries(works[work]).map(([char, box]) => ({
      id: `cma:${scrolls[box.axis].id}:v1:${box.order}`,
      char,
      work,
      box,
    })),
  ),
);
export function museumBox(char: string, face: number, id?: string) {
  if (face !== 2 && face !== 3 && face !== 4) return undefined;
  return originalPositions.resolve(char, face, id)?.box;
}

// Count local calendar days, not elapsed 24-hour intervals across DST changes.
export const dailyRotation = museumFaces.flatMap((face) =>
  Object.keys(works[face]).map((char) => ({ face, char })),
);
export function dailyInk(date: Date) {
  const day =
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  const rotation = dailyRotation;
  return rotation[
    ((day % rotation.length) + rotation.length) % rotation.length
  ]!;
}
// Percentages of the banner, so the original remains proportional on rotation.
export const bannerAspect = 1.8;
export function bannerFrame(box: WindowBox) {
  const scan = scrolls[box.axis];
  const width = Math.min(scan.width, box.size * 4);
  const height = width / bannerAspect;
  const x = Math.max(
    0,
    Math.min(scan.width - width, box.x + (box.size - width) / 2),
  );
  const y = Math.max(
    0,
    Math.min(scan.height - height, box.y + (box.size - height) / 2),
  );
  return { x, y, width, height };
}

export function mastersFor(char: string, preferred?: MuseumFace) {
  const matches = museumFaces.filter((face) => museumBox(char, face));
  if (preferred !== undefined && matches.includes(preferred)) {
    return [preferred, ...matches.filter((face) => face !== preferred)];
  }
  return matches;
}

// The two couplet panels have equal displayed widths but different source sizes.
export function focusOffset(
  face: MuseumFace,
  char: string,
  top: number,
  rowWidth: number,
  viewport: number,
  id?: string,
) {
  const box = museumBox(char, face, id);
  if (!box || viewport <= 0 || rowWidth <= 6) return 0;
  const panelWidth = face === 2 ? (rowWidth - 6) / 2 : rowWidth;
  const axis = scrolls[box.axis];
  if (top + (axis.height * panelWidth) / axis.width <= viewport) return 0;
  const center =
    top + ((box.y + box.size / 2) * panelWidth) / scrolls[box.axis].width;
  return Math.max(0, center - viewport / 2);
}
