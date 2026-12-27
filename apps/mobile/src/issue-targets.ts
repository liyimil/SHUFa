export function issueTargets(
  state: string,
  artworkId: string | null,
  glyphId?: string,
) {
  const targets: Array<{
    kind: "QUALITY_RESULT" | "RECOGNITION_ERROR" | "CONTENT_ERROR";
    referenceId: string;
    referenceType: "Artwork" | "Glyph";
  }> = [];
  if (artworkId && (state === "passed" || state === "retake")) {
    targets.push({
      kind: "QUALITY_RESULT",
      referenceId: artworkId,
      referenceType: "Artwork",
    });
    if (state === "passed")
      targets.push({
        kind: "RECOGNITION_ERROR",
        referenceId: artworkId,
        referenceType: "Artwork",
      });
  }
  if (glyphId)
    targets.push({
      kind: "CONTENT_ERROR",
      referenceId: glyphId,
      referenceType: "Glyph",
    });
  return targets;
}
