import {
  reviewedImportTemplate,
  parseContentImportCsv,
} from "../../api/src/admin/content-import.csv";
import { reconcile } from "./reconcile";

type Batch = Parameters<typeof reconcile>[0];
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Each selection explicitly ties a checked crop to an already uploaded asset.
// Never derive accepted readings from the provisional label or export reviewers.
export function previewCsv(
  records: Batch,
  first: unknown,
  second: unknown,
  selection: unknown,
) {
  const aligned = new Set(
    reconcile(records, first, second).alignedForManualCheck,
  );
  if (!Array.isArray(selection) || !selection.length)
    throw Error("Select reviewed positions");
  const originals = new Map(records.map((r) => [r.id, r]));
  const assessed = new Map(
    (first as Record<string, string | number | null>[]).map((r) => [r.id, r]),
  );
  const assets = new Map<string, string>();
  const scans = new Map<string, string>();
  const boxes = new Set<string>();
  const parts: { csv: string; ids: string[] }[] = [];
  for (const pick of selection) {
    const original = originals.get(pick?.id);
    if (!original || !aligned.delete(original.id))
      throw Error("Unknown, unconfirmed or duplicate position");
    const { id, revision, sha256, box } = original;
    if (pick.revision !== revision || pick.sha256 !== sha256)
      throw Error("Source or revision mismatch: " + id);
    if (
      typeof pick.source_asset_id !== "string" ||
      !uuid.test(pick.source_asset_id)
    )
      throw Error("Invalid asset UUID: " + id);
    const asset = pick.source_asset_id.toLowerCase();
    if (
      (assets.has(asset) && assets.get(asset) !== sha256) ||
      (scans.has(sha256) && scans.get(sha256) !== asset)
    )
      throw Error("Conflicting asset mapping: " + id);
    assets.set(asset, sha256);
    scans.set(sha256, asset);
    const key = asset + ":" + box.join(",");
    if (boxes.has(key)) throw Error("Duplicate crop: " + id);
    boxes.add(key);
    const r = assessed.get(id)!;
    const text = String(r.transcription ?? "");
    if (text.length > 10000 || /^[\s\p{Cc}]*[=+@-]/u.test(text))
      throw Error("Check transcription: " + id);
    const row =
      [
        asset,
        r.observed_character,
        r.canonical_character,
        "",
        r.variant_type,
        text,
        r.authenticity_grade,
        ...box,
        r.image_quality,
        r.beginner_weight,
        sha256,
      ]
        .map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"')
        .join(",") + "\r\n";
    let part = parts.at(-1);
    if (
      !part ||
      part.ids.length === 200 ||
      part.csv.length + row.length > 80000
    ) {
      part = { csv: reviewedImportTemplate, ids: [] };
      parts.push(part);
    }
    part.csv += row;
    part.ids.push(id);
  }
  for (const part of parts) {
    const rows = parseContentImportCsv(part.csv);
    if (rows.length !== part.ids.length)
      throw Error("Unexpected CSV row count");
  }
  return parts;
}
