import assert from "node:assert/strict";
import { it } from "node:test";
import { issueTargets } from "../src/issue-targets";

it("offers only relevant feedback targets for the current result", () => {
  const quality = {
    kind: "QUALITY_RESULT",
    referenceId: "photo",
    referenceType: "Artwork",
  };
  const recognition = { ...quality, kind: "RECOGNITION_ERROR" };
  const content = {
    kind: "CONTENT_ERROR",
    referenceId: "glyph",
    referenceType: "Glyph",
  };
  assert.deepEqual(issueTargets("passed", "photo", "glyph"), [
    quality,
    recognition,
    content,
  ]);
  assert.deepEqual(issueTargets("retake", "photo"), [quality]);
  assert.deepEqual(issueTargets("fallback", "photo", "glyph"), [content]);
  assert.deepEqual(issueTargets("idle", null, "glyph"), [content]);
  assert.deepEqual(issueTargets("analyzing", "photo"), []);
  assert.deepEqual(issueTargets("passed", null), []);
});
