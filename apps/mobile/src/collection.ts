import index from "../../admin/lib/seed-index.json";
import { lookup } from "./study";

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

// Do not silently substitute a simplified/traditional variant. Only offer
// local matches unless a catalog is configured for explicit single-glyph queries.
export function resolveSearch(input: string, catalog = false) {
  const value = input.trim().normalize("NFC");
  const char = lookup(value);
  if (char) return { kind: "sample", value: char } as const;
  if (value && matchingWorks(value, "").length)
    return { kind: "transcription", value } as const;
  const choices = new Set<string>();
  for (const letter of value) {
    if (
      (catalog && letter !== value && /^\p{Script=Han}$/u.test(letter)) ||
      lookup(letter) ||
      matchingWorks(letter, "").length
    )
      choices.add(letter);
    if (choices.size === 12) break;
  }
  const hint = choices.size
    ? "点选要查的字"
    : /^[\u3400-\u9fff\uf900-\ufaff\u{20000}-\u{2ffff}\u{30000}-\u{323af}]$/u.test(
          value,
        )
      ? catalog
        ? "离线字库暂未收录，可按需联网查字。"
        : "离线字库暂未收录，试试下方的字。"
      : "请输入一个汉字，例如「永」。";
  return { kind: "choose", value, hint, choices: [...choices] } as const;
}
