import cma from "./cma-review.json";
import met from "./met-review.json";
import leaves from "./shi-chen.json";

const primary = met.find((s) => s.id === 36445)!;
export function matchAuthors(
  existing: ReadonlyMap<string, Set<string>>,
  artist: string,
  reading?: string,
) {
  return reading && artist !== "佚名"
    ? [...(existing.get(reading) ?? [])].filter(
        (name) => name !== artist && name !== "佚名",
      )
    : [];
}
export const sources = [
  ...cma,
  ...met,
  ...leaves.map((leaf) => ({
    ...primary,
    ...leaf,
    url: primary.url.replace("DP363587", leaf.id),
    accession: primary.accession + "@" + leaf.id,
  })),
];
if (
  new Set(sources.map((s) => s.sha256)).size !== sources.length ||
  new Set(sources.map((s) => s.accession)).size !== sources.length
)
  throw Error("Repeated scan or source identifier");
