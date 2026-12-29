import index from "../../admin/lib/seed-index.json";

// Source notes & indexing conventions: docs/seed-transcription-index.md.
const authors: Record<string, string> = {
  故書00006000000: "颜真卿",
  故書00006900000: "黄庭坚",
  贈拓00030500000: "颜真卿",
  購書00100100000: "苏轼",
  故書00038100000: "怀素",
  故帖00001900000: "颜真卿",
  故書00010300001: "文徵明",
  中帖00001800006: "赵孟頫",
};
export const works = index.map((row) => ({
  ...row,
  author: authors[row.accession]!,
  positions: row.positions as Partial<Record<string, string>>,
}));
export function matchingWorks(char: string, author: string) {
  return works.filter(
    (work) =>
      (!author || work.author === author) &&
      (!char || Object.prototype.hasOwnProperty.call(work.positions, char)),
  );
}
