import { matchingWorks } from "./collection";
import {
  mastersFor,
  museumFaces,
  scriptStyles,
  type MuseumFace,
} from "./liang";
import { fonts } from "./study";

// Period refers to the original calligraphy, not to a later rubbing or edition.
const periods: Record<MuseumFace, string> = { 2: "民国", 3: "明", 4: "宋" };
const notes: Record<string, [string, string]> = {
  故書00006000000: ["唐", "行书"],
  故書00006900000: ["宋", "行书"],
  贈拓00030500000: ["唐", "楷书"],
  購書00100100000: ["宋", "行书"],
  故書00038100000: ["唐", "草书"],
  故帖00001900000: ["唐", "楷书"],
  故書00010300001: ["明", "楷书"],
  中帖00001800006: ["元", "行草"],
};
export type GalleryFilter = {
  author: string;
  period: string;
  style: string;
  originalsOnly: boolean;
};
export const allWorks: GalleryFilter = {
  author: "",
  period: "",
  style: "",
  originalsOnly: false,
};

export function galleryResults(
  char: string,
  filter: GalleryFilter,
  preferred?: MuseumFace,
) {
  const originals = (char ? mastersFor(char, preferred) : museumFaces).map(
    (face) => ({
      face,
      author: fonts[face].split("《")[0]!,
      period: periods[face],
      style: scriptStyles[face],
    }),
  );
  const texts = matchingWorks(char, "").map((work) => {
    const [period, style] = notes[work.accession] ?? ["待核", "待核"];
    return { ...work, period, style };
  });
  const candidates = filter.originalsOnly
    ? originals
    : [...originals, ...texts];
  function matches(row: (typeof candidates)[number]) {
    return (
      (!filter.author || row.author === filter.author) &&
      (!filter.period || row.period === filter.period) &&
      (!filter.style || row.style === filter.style)
    );
  }
  const periodsInOrder = ["唐", "宋", "元", "明", "清", "民国", "待核"];
  return {
    authors: [...new Set(candidates.map((row) => row.author))],
    periods: periodsInOrder.filter((period) =>
      candidates.some((row) => row.period === period),
    ),
    styles: [...new Set(candidates.map((row) => row.style))],
    originals: originals.filter(matches),
    texts: filter.originalsOnly ? [] : texts.filter(matches),
  };
}
