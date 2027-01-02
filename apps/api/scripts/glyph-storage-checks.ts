import { createHash } from "node:crypto";
import sharp from "sharp";

export interface Crop {
  id: string;
  glyphId: string;
  kind: string;
  objectKey: string;
  checksum: string;
  width: number;
  height: number;
  mimeType: string;
}

export const maxBytes = 10 * 1024 * 1024;

export function canonicalCrop(row: Crop) {
  const file =
    row.kind === "GLYPH_CROP"
      ? "glyph.webp"
      : row.kind === "THUMBNAIL"
        ? "thumbnail.webp"
        : null;
  return (
    !!file &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.glyphId) &&
    row.objectKey === `content/glyphs/${row.glyphId}/${file}` &&
    row.mimeType === "image/webp" &&
    /^[a-f0-9]{64}$/.test(row.checksum)
  );
}

export async function verifyCrop(row: Crop, bytes: Uint8Array) {
  if (
    !bytes.length ||
    bytes.length > maxBytes ||
    createHash("sha256").update(bytes).digest("hex") !== row.checksum
  )
    return false;
  try {
    const image = sharp(bytes, {
      limitInputPixels: 40_000_000,
      failOn: "warning",
    });
    const meta = await image.metadata();
    if (
      meta.format !== "webp" ||
      (meta.pages ?? 1) !== 1 ||
      meta.width !== row.width ||
      meta.height !== row.height
    )
      return false;
    await image.stats();
    return true;
  } catch {
    return false;
  }
}

type Store = "private" | "legacy";
export interface Reader {
  read(store: Store, key: string): Promise<Uint8Array | null>;
  anonymousStatus(store: Store, key: string): Promise<number>;
}

export async function auditCrop(row: Crop, reader: Reader) {
  if (!canonicalCrop(row)) return ["NONSTANDARD_ASSET"];
  const issues: string[] = [];
  let privateMissing = false;
  for (const store of ["private", "legacy"] as const) {
    const bytes = await reader.read(store, row.objectKey);
    if (!bytes) {
      if (store === "private") {
        privateMissing = true;
        issues.push("PRIVATE_MISSING");
      }
      continue;
    }
    const status = await reader.anonymousStatus(store, row.objectKey);
    const denied = [401, 403, 404].includes(status);
    if (!denied)
      issues.push(
        status >= 200 && status < 300
          ? `${store.toUpperCase()}_ANONYMOUS_READ`
          : `${store.toUpperCase()}_ACCESS_UNVERIFIED`,
      );
    const valid = await verifyCrop(row, bytes);
    if (!valid) issues.push(`${store.toUpperCase()}_INVALID`);
    if (store === "legacy") {
      issues.push("LEGACY_COPY");
      if (denied && valid && privateMissing) issues.push("MIGRATION_CANDIDATE");
    }
  }
  return issues;
}
