import {
  GetObjectCommand,
  S3Client,
  paginateListObjectsV2,
} from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { auditCrop, maxBytes } from "./glyph-storage-checks.ts";
import { auditVersions } from "./glyph-version-checks.ts";

dotenv.config({
  path: path.resolve(import.meta.dirname, "../../../.env"),
  quiet: true,
});
const env = process.env;
const buckets = {
  private: env.S3_BUCKET_PRIVATE,
  legacy: env.S3_BUCKET_PUBLIC,
};
const endpoint = env.S3_ENDPOINT;
let db, s3;
try {
  if (
    !endpoint ||
    !env.DATABASE_URL ||
    !buckets.private ||
    !buckets.legacy ||
    buckets.private === buckets.legacy ||
    !Object.values(buckets).every((b) => /^[a-z0-9.-]+$/.test(b))
  )
    throw new Error();
  const origin = new URL(endpoint);
  if (
    origin.origin !== endpoint.replace(/\/$/, "") ||
    (origin.protocol !== "https:" &&
      !(
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(origin.hostname)
      ))
  )
    throw new Error();
  db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    }),
  });
  s3 = new S3Client({
    endpoint,
    forcePathStyle: true,
    region: env.S3_REGION ?? "local",
    credentials:
      env.S3_ACCESS_KEY && env.S3_SECRET_KEY
        ? { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY }
        : undefined,
  });
  const reader = {
    async read(store, Key) {
      try {
        const res = await s3.send(
          new GetObjectCommand({
            Bucket: buckets[store],
            Key,
            Range: `bytes=0-${maxBytes}`,
          }),
        );
        return await res.Body.transformToByteArray();
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
    },
    async anonymousStatus(store, key) {
      const response = await fetch(
        `${origin.origin}/${buckets[store]}/${key}`,
        {
          headers: { Range: "bytes=0-0" },
          redirect: "manual",
          signal: AbortSignal.timeout(10000),
        },
      );
      await response.body?.cancel();
      return response.status;
    },
  };
  const legacy = new Set();
  for await (const page of paginateListObjectsV2(
    { client: s3 },
    { Bucket: buckets.legacy, Prefix: "content/glyphs/" },
  ))
    for (const item of page.Contents ?? []) legacy.add(item.Key);
  let after,
    checked = 0,
    flagged = 0;
  for (;;) {
    const rows = await db.glyphAsset.findMany({
      where: { kind: { in: ["GLYPH_CROP", "THUMBNAIL"] }, id: { gt: after } },
      orderBy: { id: "asc" },
      take: 100,
    });
    if (!rows.length) break;
    for (const row of rows) {
      const issues = await auditCrop(row, reader);
      legacy.delete(row.objectKey);
      if (issues.length) {
        console.log(JSON.stringify({ assetId: row.id, issues }));
        flagged++;
      }
      checked++;
      after = row.id;
    }
  }
  const privateHistory = await auditVersions(s3, origin, buckets.private);
  const legacyHistory = await auditVersions(s3, origin, buckets.legacy);
  console.log(
    JSON.stringify({
      checked,
      flagged,
      privateHistory,
      legacyHistory,
      unregisteredLegacyObjects: legacy.size,
    }),
  );
  if (
    !checked ||
    flagged ||
    legacy.size ||
    legacyHistory.versions ||
    privateHistory.anonymousReads ||
    privateHistory.unverified ||
    privateHistory.versions < checked
  )
    process.exitCode = 1;
} catch {
  console.error(
    "Glyph storage audit incomplete. Check configuration, database and read/list permissions.",
  );
  process.exitCode = 2;
} finally {
  await db?.$disconnect();
  s3?.destroy();
}
