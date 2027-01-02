import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { it } from "node:test";
import sharp from "sharp";
import { auditCrop, type Reader } from "../scripts/glyph-storage-checks.js";

const bytes = await sharp({
  create: { channels: 3, width: 64, height: 128, background: "white" },
})
  .webp()
  .toBuffer();
const glyphId = "410f3054-7478-4432-8111-9068eea35089";
const row = {
  id: "asset",
  glyphId,
  kind: "GLYPH_CROP",
  objectKey: `content/glyphs/${glyphId}/glyph.webp`,
  mimeType: "image/webp",
  width: 64,
  height: 128,
  checksum: createHash("sha256").update(bytes).digest("hex"),
};
function reader(location: "private" | "legacy", status = 403): Reader {
  return {
    read: async (store) => (store === location ? bytes : null),
    anonymousStatus: async () => status,
  };
}
it("checks actual bytes and dimensions, not just storage metadata", async () => {
  assert.deepEqual(await auditCrop(row, reader("private")), []);
  for (const change of [{ height: 129 }, { checksum: "a".repeat(64) }])
    assert.deepEqual(
      await auditCrop({ ...row, ...change }, reader("private")),
      ["PRIVATE_INVALID"],
    );
});
it("never fetches noncanonical keys or treats redirects as anonymous denial", async () => {
  assert.deepEqual(
    await auditCrop(
      { ...row, objectKey: "users/private.jpg" },
      { ...reader("private"), read: async () => assert.fail() },
    ),
    ["NONSTANDARD_ASSET"],
  );
  assert.deepEqual(await auditCrop(row, reader("private", 302)), [
    "PRIVATE_ACCESS_UNVERIFIED",
  ]);
  assert.deepEqual(await auditCrop(row, reader("private", 206)), [
    "PRIVATE_ANONYMOUS_READ",
  ]);
});
it("only marks verified, anonymous-denied legacy copies as migration candidates", async () => {
  assert.deepEqual(await auditCrop(row, reader("legacy")), [
    "PRIVATE_MISSING",
    "LEGACY_COPY",
    "MIGRATION_CANDIDATE",
  ]);
  assert.deepEqual(await auditCrop(row, reader("legacy", 200)), [
    "PRIVATE_MISSING",
    "LEGACY_ANONYMOUS_READ",
    "LEGACY_COPY",
  ]);
  assert.deepEqual(await auditCrop({ ...row, width: 65 }, reader("legacy")), [
    "PRIVATE_MISSING",
    "LEGACY_INVALID",
    "LEGACY_COPY",
  ]);
});
