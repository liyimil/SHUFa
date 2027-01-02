import type { Recognition } from "./analysis.types.js";

// A malformed prediction must never prevent manual confirmation of a good photo.
export function parseRecognition(raw: unknown): Recognition {
  const unavailable: Recognition = {
    status: "UNAVAILABLE",
    candidates: [],
    modelVersion: null,
  };
  if (!raw || typeof raw !== "object") return unavailable;
  const {
    status,
    candidates,
    model_version: modelVersion,
  } = raw as Record<string, unknown>;
  if (
    typeof modelVersion !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(modelVersion) ||
    !Array.isArray(candidates) ||
    candidates.length > 5
  )
    return unavailable;
  if (status === "DEGRADED" && candidates.length === 0) {
    return { status, candidates: [], modelVersion };
  }
  if (
    status !== "AVAILABLE" ||
    !candidates.length ||
    modelVersion === "degraded-v1"
  ) {
    return unavailable;
  }
  const clean: Recognition["candidates"] = [];
  let previous = 1;
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") return unavailable;
    const { character, confidence } = candidate as Record<string, unknown>;
    if (
      typeof character !== "string" ||
      !/^\p{Script=Han}$/u.test(character) ||
      character !== character.normalize("NFC") ||
      clean.some((item) => item.character === character) ||
      typeof confidence !== "number" ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > previous
    )
      return unavailable;
    previous = confidence;
    clean.push({ character, confidence });
  }
  return { status, candidates: clean, modelVersion };
}
