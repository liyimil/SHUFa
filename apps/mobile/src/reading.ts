import { scrollLetters } from "./scroll-viewer";
import type { Axis, MuseumFace } from "./liang";

// Editorial notes and transcriptions: apps/mobile/assets/SOURCES.md.
export const readingNotes: Record<MuseumFace, string> = {
  2: "梁启超取法碑刻，转折方劲。先看右轴「永」的长笔，再看左轴「清」的横画，两轴的字距有何不同？",
  3: "文徵明作诗谢赐锦。沿右起首行读到「金」「水」，对照相邻两字的宽窄，再看上下留白。",
  4: "宋理宗写王维诗句，曾与马麟的画合装成扇。对照右列「水」与左列「起」，看看长笔怎样伸进留白。",
};

// Blank positions mean the transcription is intentionally incomplete.
export function readingLine(axis: Axis) {
  const letters = scrollLetters(axis);
  const line =
    axis === 4
      ? [..."行到水窮處坐看雲起時"]
      : Array<string>(axis === 3 ? 18 : 7).fill("·");
  for (const [char, box] of letters) line[box.order - 1] = char;
  return line;
}
