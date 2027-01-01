import { isDeepStrictEqual } from "node:util";
import type { reviewSheet } from "./review-sheet";
import { requiredGrade } from "./review-sources";

type Batch = ReturnType<typeof reviewSheet>["records"];
const fields = [
  "observed_character",
  "canonical_character",
  "variant_type",
  "transcription",
  "image_quality",
  "beginner_weight",
  "authenticity_grade",
];
const grades = [
  "A_ORIGINAL",
  "B_RUBBING_OR_AUTHORIZED_EDITION",
  "C_MODERN_COPY",
];
const variants = ["SIMPLIFIED", "TRADITIONAL", "HISTORICAL", "COMPATIBILITY"];
function score(v: unknown) {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;
}
function han(v: unknown) {
  return typeof v === "string" && /^\p{Script=Han}$/u.test(v);
}

// Compare against regenerated, hash-checked originals, never a submitted template.
function read(batch: Batch, input: unknown) {
  if (!Array.isArray(input) || input.length !== batch.length)
    throw Error("Incomplete batch");
  const byId = new Map(batch.map((row) => [row.id, row]));
  const result = new Map<string, { decision: string; values: unknown[] }>();
  let reviewer = "";
  for (const row of input) {
    const original = byId.get(row?.id);
    if (!original || result.has(original.id))
      throw Error("Unknown or duplicate position");
    const { id } = original;
    for (const key of Object.keys(original) as (keyof typeof original)[]) {
      if (
        !Object.hasOwn(row, key) ||
        (!fields.includes(key) &&
          !["reviewer", "reviewedAt", "decision", "note"].includes(key) &&
          !isDeepStrictEqual(row[key], original[key]))
      )
        throw Error("Changed source: " + id);
    }
    const {
      decision,
      reviewedAt,
      observed_character,
      canonical_character,
      variant_type,
    } = row;
    if (decision !== "pending") {
      const name =
        typeof row.reviewer === "string"
          ? row.reviewer.normalize("NFKC").trim().toLowerCase()
          : "";
      if (
        !name ||
        (reviewer && reviewer !== name) ||
        typeof reviewedAt !== "string" ||
        !Number.isFinite(Date.parse(reviewedAt)) ||
        new Date(reviewedAt).toISOString() !== reviewedAt
      )
        throw Error("Invalid reviewer or UTC date: " + id);
      reviewer = name;
      if (decision === "accept") {
        const required = requiredGrade(original.accession);
        if (required && row.authenticity_grade !== required)
          throw Error("Incorrect rubbing grade: " + id);
        if (
          !han(observed_character) ||
          !han(canonical_character) ||
          (variant_type === null
            ? observed_character !== canonical_character
            : observed_character === canonical_character ||
              !variants.includes(variant_type)) ||
          !grades.includes(row.authenticity_grade) ||
          !score(row.image_quality) ||
          !score(row.beginner_weight) ||
          (row.transcription !== null && typeof row.transcription !== "string")
        )
          throw Error("Invalid assessment: " + id);
      } else if (
        decision !== "reject" ||
        typeof row.note !== "string" ||
        !row.note.trim()
      )
        throw Error("Invalid decision or missing rejection note: " + id);
    }
    result.set(id, { decision, values: fields.map((key) => row[key]) });
  }
  return { reviewer, result };
}
export function reconcile(batch: Batch, first: unknown, second: unknown) {
  const a = read(batch, first),
    b = read(batch, second);
  if (a.reviewer && a.reviewer === b.reviewer)
    throw Error("Two distinct reviewers required");
  const report = {
    pending: 0,
    disputed: [] as string[],
    bothRejected: [] as string[],
    alignedForManualCheck: [] as string[],
  };
  for (const { id } of batch) {
    const x = a.result.get(id)!,
      y = b.result.get(id)!;
    if (x.decision === "pending" || y.decision === "pending") report.pending++;
    else if (x.decision === y.decision && x.decision === "reject")
      report.bothRejected.push(id);
    else if (isDeepStrictEqual(x, y)) report.alignedForManualCheck.push(id);
    else report.disputed.push(id);
  }
  return report;
}
