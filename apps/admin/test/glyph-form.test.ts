import assert from "node:assert/strict";
import { test } from "node:test";
import { annotationDefaults, glyphPayload } from "../lib/glyph-form";

const glyph = {
  character: { value: "风" },
  observedCharacter: "風",
  labelCandidates: ["風", "凬"],
  transcription: "松風閣",
};
const fields = {
  observedCharacter: "風",
  canonicalCharacter: "风",
  characterCandidates: "凬",
  transcription: "松風閣",
  variantType: "",
};

test("a coordinate or text correction does not remap the observed glyph", () => {
  assert.deepEqual(annotationDefaults(glyph).candidates, ["凬"]);
  assert.deepEqual(glyphPayload({ ...fields, bboxX: "17" }, glyph), {
    bboxX: 17,
  });
  assert.deepEqual(glyphPayload({ ...fields, transcription: "" }, glyph), {
    transcription: null,
  });
});

test("manual and segmentation entries use distinct observed and canonical labels", () => {
  assert.deepEqual(
    glyphPayload({
      ...fields,
      variantType: "TRADITIONAL",
      characterCandidates: "凬、風,凬",
      rejectionNote: "ignore",
    }),
    {
      ...fields,
      characterCandidates: ["凬"],
      variantType: "TRADITIONAL",
    },
  );
  assert.throws(() => glyphPayload(fields), /异体关系/);
  assert.throws(
    () =>
      glyphPayload({
        ...fields,
        canonicalCharacter: "風",
        variantType: "HISTORICAL",
      }),
    /无需映射/,
  );
  assert.throws(
    () => glyphPayload({ ...fields, observedCharacter: "風風" }, glyph),
    /一个汉字/,
  );
});

test("supplementary characters survive corrections and changed labels require explicit mapping", () => {
  const next = {
    ...fields,
    observedCharacter: "𠮷",
    canonicalCharacter: "吉",
    characterCandidates: "𠮷，吉",
  };
  assert.throws(() => glyphPayload(next, glyph), /异体关系/);
  assert.deepEqual(
    glyphPayload({ ...next, variantType: "HISTORICAL" }, glyph),
    {
      observedCharacter: "𠮷",
      canonicalCharacter: "吉",
      characterCandidates: ["吉"],
      variantType: "HISTORICAL",
    },
  );
});
