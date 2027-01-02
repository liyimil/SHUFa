import { S3Client } from "@aws-sdk/client-s3";
import { inspectDeletedOriginal } from "@calligraphy/artwork-storage";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma/client.js";

dotenv.config({
  path: path.resolve(import.meta.dirname, "../../../.env"),
  quiet: true,
});
const env = process.env;
let db, s3;
try {
  const bucket = env.S3_BUCKET_PRIVATE;
  if (
    !env.DATABASE_URL ||
    !bucket ||
    !env.S3_BUCKET_PUBLIC ||
    bucket === env.S3_BUCKET_PUBLIC ||
    !env.S3_ENDPOINT
  )
    throw new Error();
  const endpoint = new URL(env.S3_ENDPOINT);
  if (
    endpoint.origin !== env.S3_ENDPOINT.replace(/\/$/, "") ||
    (endpoint.protocol !== "https:" &&
      !(
        endpoint.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(endpoint.hostname)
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
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: true,
    region: env.S3_REGION ?? "local",
    credentials:
      env.S3_ACCESS_KEY && env.S3_SECRET_KEY
        ? { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY }
        : undefined,
  });
  const startedAt = new Date();
  const summary = {
    checked: 0,
    live: 0,
    hiddenOnly: 0,
    dataVersions: 0,
    unexpired: 0,
  };
  let after;
  for (;;) {
    const rows = await db.userArtwork.findMany({
      where: { status: "DELETED", id: { gt: after } },
      select: {
        id: true,
        userId: true,
        originalObjectKey: true,
        uploadSession: { select: { expiresAt: true } },
      },
      orderBy: { id: "asc" },
      take: 100,
    });
    if (!rows.length) break;
    for (const row of rows) {
      const result = await inspectDeletedOriginal(
        s3,
        bucket,
        row.originalObjectKey,
        row.userId,
      );
      summary.checked++;
      if (row.uploadSession?.expiresAt > startedAt) summary.unexpired++;
      if (result.dataVersions) {
        summary.dataVersions += result.dataVersions;
        if (result.live) summary.live++;
        else summary.hiddenOnly++;
        console.log(JSON.stringify({ artworkId: row.id, ...result }));
      }
      after = row.id;
    }
  }
  console.log(JSON.stringify(summary));
  if (!summary.checked || summary.dataVersions || summary.unexpired)
    process.exitCode = 1;
} catch {
  console.error(
    "Deleted artwork audit incomplete. Check scope, owner, database and version listing permissions.",
  );
  process.exitCode = 2;
} finally {
  await db?.$disconnect();
  s3?.destroy();
}
