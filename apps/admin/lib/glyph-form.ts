import type { AdminGlyph } from "./api";

type Annotation = Pick<
  AdminGlyph,
  "character" | "observedCharacter" | "labelCandidates" | "transcription"
>;

export function annotationDefaults(glyph: Annotation) {
  const observed = glyph.observedCharacter ?? glyph.character.value;
  const candidates = Array.isArray(glyph.labelCandidates)
    ? glyph.labelCandidates.filter(
        (value): value is string =>
          typeof value === "string" && value !== observed,
      )
    : [];
  return {
    observed,
    canonical: glyph.character.value,
    candidates,
    transcription: glyph.transcription ?? "",
  };
}

export function glyphPayload(
  values: Record<string, unknown>,
  glyph?: Annotation,
): Record<string, unknown> {
  const {
    observedCharacter,
    canonicalCharacter,
    characterCandidates,
    variantType,
    transcription,
    ...rest
  } = values;
  delete rest.character;
  delete rest.rejectionNote;
  for (const field of [
    "bboxX",
    "bboxY",
    "bboxWidth",
    "bboxHeight",
    "imageQuality",
    "beginnerWeight",
  ]) {
    if (field in rest) rest[field] = Number(rest[field]);
  }
  const observed = String(observedCharacter ?? "")
    .trim()
    .normalize("NFC");
  const canonical = String(canonicalCharacter ?? "")
    .trim()
    .normalize("NFC");
  const candidates = [
    ...new Set(
      String(characterCandidates ?? "")
        .normalize("NFC")
        .split(/[、,，\s]+/u)
        .filter((value) => value && value !== observed),
    ),
  ];
  const previous = glyph && annotationDefaults(glyph);
  const text = String(transcription ?? "").trim();
  if (!previous || text !== previous.transcription.trim())
    rest.transcription = text || null;
  if (
    previous &&
    previous.observed === observed &&
    previous.canonical === canonical &&
    JSON.stringify(candidates) === JSON.stringify(previous.candidates) &&
    !variantType
  )
    return rest;
  if (
    ![observed, canonical, ...candidates].every((value) =>
      /^\p{Script=Han}$/u.test(value),
    ) ||
    candidates.length > 10
  )
    throw new Error(
      "原帖字、规范字与候选项必须各为一个汉字，另列候选最多十个。",
    );
  if (observed !== canonical && !variantType)
    throw new Error("原帖字与规范字不同时，修改字符标注须选择异体关系。");
  if (observed === canonical && variantType)
    throw new Error("原帖字与规范字相同，请选择无需映射。");
  return {
    ...rest,
    observedCharacter: observed,
    canonicalCharacter: canonical,
    characterCandidates: candidates,
    variantType: variantType || null,
  };
}
