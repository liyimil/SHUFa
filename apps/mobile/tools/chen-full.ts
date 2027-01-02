import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import cma from "./cma-review.json";

// Browser review needs JPEG. Preserve scan geometry; never overwrite an old batch.
const base = "../../build/phase3-cma/163506-full";
const bytes = readFileSync(base + ".tif");
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const source = cma.find((s) => s.id === "163506-full")!;
if (hash(bytes) !== source.originalSha256)
  throw Error("Unexpected CMA 2004.65 TIFF");
async function convert() {
  const { data, info } = await sharp(bytes)
    .jpeg({ quality: 96, chromaSubsampling: "4:4:4" })
    .toBuffer({ resolveWithObject: true });
  if (info.width !== 16218 || info.height !== 2454)
    throw Error("Unexpected geometry");
  const path = base + ".jpg";
  if (hash(data) !== source.sha256) throw Error("Unexpected JPEG digest");
  if (!existsSync(path)) writeFileSync(path, data, { flag: "wx" });
  if (!data.equals(readFileSync(path)))
    throw Error("Different JPEG already present");
  console.log(info.width, info.height, data.length, hash(data));
}
void convert();
