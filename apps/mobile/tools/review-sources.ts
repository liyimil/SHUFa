import cma from "./cma-review.json";
import met from "./met-review.json";
import additions from "./met-calligraphy.json";
import leaves from "./shi-chen.json";

const primary = met.find((s) => s.id === 36445)!;
export function namedArtist(name: string) {
  return !!name && name !== "佚名" && !name.startsWith("传");
}
export function matchAuthors(
  existing: ReadonlyMap<string, Set<string>>,
  artist: string,
  reading?: string,
) {
  return reading && namedArtist(artist)
    ? [...(existing.get(reading) ?? [])].filter(
        (name) => name !== artist && namedArtist(name),
      )
    : [];
}
export const sources = [
  ...cma,
  ...met,
  ...additions,
  ...leaves.map((leaf) => ({
    ...primary,
    ...leaf,
    url: primary.url.replace("DP363587", leaf.id),
    accession: primary.accession + "@" + leaf.id,
  })),
];
// Apply to every leaf, including later scans of the same work.
const rubbingWorks = new Set(["1992.166.2a–ff", "1991.380", "1977.375.14a–d"]);
export function pendingStyles(positioned: ReadonlySet<string>) {
  const styles = ["楷书", "行书", "草书", "隶书", "篆书"];
  const counts = new Map<string, Set<string>>();
  for (const source of sources) {
    if (!positioned.has(source.accession)) continue;
    const key = source.style || "待核";
    const group = counts.get(key) ?? new Set<string>();
    group.add(source.workId);
    counts.set(key, group);
  }
  return {
    bySourceLabel: Object.fromEntries(
      [...counts].map(([key, group]) => [key, group.size]),
    ),
    missingExactLabels: styles.filter((style) => !counts.has(style)),
  };
}
export function requiredGrade(accession: string) {
  const scan = sources.find((s) => s.accession === accession);
  if (!scan) throw Error("Unknown review source: " + accession);
  return rubbingWorks.has(scan.workId)
    ? "B_RUBBING_OR_AUTHORIZED_EDITION"
    : null;
}
if (
  new Set(sources.map((s) => s.sha256)).size !== sources.length ||
  new Set(sources.map((s) => s.accession)).size !== sources.length
)
  throw Error("Repeated scan or source identifier");
