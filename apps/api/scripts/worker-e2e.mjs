import assert from "node:assert/strict";
import { inspectDeletedOriginal } from "@calligraphy/artwork-storage";
import { execFileSync } from "node:child_process";
import dotenv from "dotenv";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
const __dirname = import.meta.dirname;
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

import {
  DeleteObjectCommand,
  HeadObjectCommand,
  S3Client,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { resolvePublishedCharacter } from "../src/catalog/prisma-catalog.repository.js";
import { PrismaPracticeRepository } from "../src/practice/prisma-practice.repository.js";
import { S3ObjectStorage } from "../src/upload/object-storage.js";
import { CancelledUploadSweep } from "../src/upload/cancelled-upload-sweep.js";
import { PrismaPrivacyRepository } from "../src/privacy/prisma-privacy.repository.js";
import { PrismaInsightsRepository } from "../src/insights/prisma-insights.repository.js";
import { PrismaFeedbackRepository } from "../src/feedback/prisma-feedback.repository.js";
import { BullPracticeAnalysisQueue } from "../src/practice/practice-analysis.queue.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { Queue } from "bullmq";
import sharp from "sharp";
import {
  createAnonymousSession,
  deleteArtwork,
  waitForArtworkDeletion,
} from "../../mobile/src/api.ts";
import { measureLookup, summarizeLookup } from "./mobile-lookup-probe.mjs";

const API_BASE = "http://localhost:3001/api/v1";
const S3 = new S3Client({
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  region: process.env.S3_REGION ?? "local",
});
const PRIVATE_BUCKET = process.env.S3_BUCKET_PRIVATE ?? "calligraphy-private";
const PUBLIC_BUCKET = process.env.S3_BUCKET_PUBLIC ?? "calligraphy-public";

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  }),
});

async function createFixtureImage(width, height, offset = 0) {
  const stroke = Math.max(18, Math.round(width / 14));
  const svg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="white"/>
      <g fill="none" stroke="black" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">
        <path d="M ${width * 0.24 + offset} ${height * 0.22} L ${width * 0.72 + offset} ${height * 0.22}"/>
        <path d="M ${width * 0.5 + offset} ${height * 0.14} L ${width * 0.5 + offset} ${height * 0.82}"/>
        <path d="M ${width * 0.22 + offset} ${height * 0.48} L ${width * 0.48 + offset} ${height * 0.7}"/>
        <path d="M ${width * 0.78 + offset} ${height * 0.42} L ${width * 0.52 + offset} ${height * 0.66}"/>
      </g>
    </svg>
  `);
  return sharp({
    create: {
      background: "white",
      channels: 3,
      height,
      width,
    },
  })
    .composite([{ input: svg }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

const userArtworkFixture = await createFixtureImage(300, 300, -4);
const sourceImageFixture = await createFixtureImage(400, 400);

function redisConn() {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 6379,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    password: url.password || undefined,
    maxRetriesPerRequest: null,
  };
}

const results = [];
function publicServiceUrl(rawUrl) {
  if (!rawUrl) return "(not configured)";
  try {
    const url = new URL(rawUrl);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "(invalid URL)";
  }
}

function log(name, status, detail = "") {
  results.push({ name, status, detail });
  const icon =
    status === "PASS" ? "\u2713" : status === "FAIL" ? "\u2717" : "\u25CB";
  console.log(
    `  ${icon} ${name}: ${status}${detail ? " \u2014 " + detail : ""}`,
  );
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function poll(
  fn,
  { timeoutMs = 30_000, intervalMs = 1_000, label = "" },
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await fn();
    if (result) return result;
    await sleep(intervalMs);
  }
  throw new Error(
    `Polling timed out after ${timeoutMs}ms${label ? " (" + label + ")" : ""}`,
  );
}

// ─── Task 1: artwork-analysis ──────────────────────────────────────────────
function rankedFixture() {
  return execFileSync(
    path.resolve(
      __dirname,
      "../../ai-service/.venv",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    ),
    [path.resolve(__dirname, "../../ai-service/tests/worker_fixture.py")],
    { windowsHide: true },
  );
}

async function testArtworkAnalysis(
  ranked = false,
  cancelBeforeCompletion = false,
) {
  console.log(
    "\n[1/5] artwork-analysis (user upload \u2192 AI quality \u2192 callback)",
  );
  let accessToken, userId;

  try {
    // 1a. Create anonymous session
    const anonRes = await fetch(`${API_BASE}/identity/anonymous`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    if (!anonRes.ok)
      throw new Error(`Anonymous session failed: ${anonRes.status}`);
    const session = await anonRes.json();
    accessToken = session.accessToken;
    userId = session.user.id;
    log("Create anonymous session", "PASS", `userId=${userId}`);

    // 1b. Use a generated geometric fixture, not unlicensed calligraphy content.
    const imageBytes = ranked ? rankedFixture() : userArtworkFixture;

    // 1c. Create upload session
    const uploadRes = await fetch(`${API_BASE}/uploads`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        clientRequestId: crypto.randomUUID(),
        mimeType: "image/jpeg",
        sizeBytes: imageBytes.length,
        width: 300,
        height: 300,
      }),
    });
    if (!uploadRes.ok)
      throw new Error(
        `Upload create failed: ${uploadRes.status} ${await uploadRes.text()}`,
      );
    const upload = await uploadRes.json();
    const uploadId = upload.uploadId;
    const artworkId = upload.artworkId;
    const { originalObjectKey: objectKey } =
      await prisma.userArtwork.findUniqueOrThrow({
        where: { id: artworkId, userId },
        select: { originalObjectKey: true },
      });
    const uploadUrl = upload.uploadUrl;
    log(
      "Create upload session",
      "PASS",
      `uploadId=${uploadId}, artworkId=${artworkId}`,
    );

    // 1d. Upload test image via presigned URL
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      body: imageBytes,
      headers: { "Content-Type": "image/jpeg" },
    });
    if (!putRes.ok) throw new Error(`S3 upload failed: ${putRes.status}`);
    const uploaded = await S3.send(
      new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: objectKey }),
    );
    assert.equal(uploaded.ContentLength, imageBytes.length);
    const download = await new S3ObjectStorage().createDownloadUrl({
      expiresInSeconds: 300,
      objectKey,
    });
    const privateResponse = await fetch(download);
    assert.equal(privateResponse.status, 200);
    assert.equal(
      privateResponse.headers.get("cache-control"),
      "private, no-store",
    );
    assert.ok(
      Buffer.from(await privateResponse.arrayBuffer()).equals(imageBytes),
    );
    log("Private download has no-store and preserves fixture bytes", "PASS");
    log("Upload test image to MinIO", "PASS", `${imageBytes.length} bytes`);

    if (cancelBeforeCompletion) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt === 1) {
          assert.equal(
            (
              await inspectDeletedOriginal(
                S3,
                PRIVATE_BUCKET,
                objectKey,
                userId,
              )
            ).dataVersions,
            0,
          );
          // Simulate a delayed write to this generated fixture only.
          await S3.send(
            new PutObjectCommand({
              Bucket: PRIVATE_BUCKET,
              Key: objectKey,
              Body: imageBytes,
              ContentType: "image/jpeg",
            }),
          );
          assert.equal(
            (
              await inspectDeletedOriginal(
                S3,
                PRIVATE_BUCKET,
                objectKey,
                userId,
              )
            ).live,
            true,
          );
        }
        const response = await fetch(`${API_BASE}/uploads/${uploadId}/cancel`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        assert.equal(response.status, 201);
        assert.deepEqual(await response.json(), {
          artworkId,
          uploadId,
          status: "DELETED",
        });
      }
      await assert.rejects(
        S3.send(
          new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: objectKey }),
        ),
        (error) => error?.$metadata?.httpStatusCode === 404,
      );
      const removed = await prisma.userArtwork.findUniqueOrThrow({
        where: { id: artworkId },
        select: { status: true, analysis: true, deletionTask: true },
      });
      assert.deepEqual(removed, {
        status: "DELETED",
        analysis: null,
        deletionTask: null,
      });
      log(
        "Cancelled upload retry removed private original without creating a scheduled deletion",
        "PASS",
      );
      // Scope the sweep to this generated fixture even when run against a shared dev database.
      const sweep = new CancelledUploadSweep(
        {
          uploadSession: {
            findMany: ({ where, ...options }) =>
              prisma.uploadSession.findMany({
                ...options,
                where: { AND: [where, { id: uploadId, artworkId, objectKey }] },
              }),
          },
        },
        new S3ObjectStorage(),
      );
      await S3.send(
        new PutObjectCommand({
          Bucket: PRIVATE_BUCKET,
          Key: objectKey,
          Body: imageBytes,
          ContentType: "image/jpeg",
        }),
      );
      const expiry = Date.parse(upload.expiresAt);
      assert.deepEqual(await sweep.runBatch(new Date(expiry)), {
        checked: 0,
        removed: 0,
        failed: 0,
      });
      assert.deepEqual(await sweep.runBatch(new Date(expiry + 301000)), {
        checked: 1,
        removed: 1,
        failed: 0,
      });
      assert.deepEqual(await sweep.runBatch(new Date(expiry + 302000)), {
        checked: 1,
        removed: 0,
        failed: 0,
      });
      assert.equal(
        (await inspectDeletedOriginal(S3, PRIVATE_BUCKET, objectKey, userId))
          .dataVersions,
        0,
      );
      log(
        "Cancelled upload sweep removed late fixture after grace period",
        "PASS",
      );
      return;
    }

    // 1e. Complete upload (triggers artwork-analysis job)
    const completeRes = await fetch(
      `${API_BASE}/uploads/${uploadId}/complete`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sizeBytes: imageBytes.length }),
      },
    );
    if (!completeRes.ok)
      throw new Error(
        `Upload complete failed: ${completeRes.status} ${await completeRes.text()}`,
      );
    log("Complete upload (enqueues analysis)", "PASS");

    // 1e. Poll for analysis result
    const analysis = await poll(
      async () => {
        const res = await fetch(`${API_BASE}/artworks/${artworkId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (
          ["PASSED", "NEEDS_RETAKE", "FAILED"].includes(data.analysis?.status)
        )
          return data;
        return null;
      },
      { timeoutMs: 30_000, intervalMs: 2_000, label: "analysis result" },
    );
    assert.equal(analysis.analysis.status, "PASSED");
    assert.equal(analysis.confirmedCharacter, null);
    if (ranked) {
      const recognition = analysis.analysis.recognition;
      assert.equal(recognition.status, "AVAILABLE");
      assert.match(recognition.modelVersion, /^shape-v1-[a-f0-9]{64}$/);
      assert.deepEqual(
        recognition.candidates.map((c) => c.character),
        ["一", "十"],
      );
      assert.ok(
        recognition.candidates[0].confidence >
          recognition.candidates[1].confidence,
      );
    } else
      assert.deepEqual(analysis.analysis.recognition, {
        status: "DEGRADED",
        modelVersion: "degraded-v1",
        candidates: [],
      });
    for (const character of ranked ? ["一", "水"] : ["永", "水"]) {
      const response = await fetch(
        `${API_BASE}/artworks/${artworkId}/character`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ character }),
        },
      );
      assert.equal(response.status, 201);
      const stored = await prisma.userArtwork.findUniqueOrThrow({
        where: { id: artworkId },
        select: {
          confirmedCharacter: { select: { value: true } },
          analysis: { select: { recognition: true } },
        },
      });
      assert.equal(stored.confirmedCharacter?.value, character);
      assert.deepEqual(
        stored.analysis?.recognition,
        analysis.analysis.recognition,
      );
    }
    log(
      "Worker processed analysis and preserved recognition through manual correction",
      "PASS",
      `recognition=${analysis.analysis.recognition.status}`,
    );

    // Store for deletion test
    return { accessToken, userId, artworkId, objectKey };
  } catch (error) {
    log("artwork-analysis", "FAIL", String(error.message ?? error));
    return null;
  }
}

// ─── Task 2: artwork-deletion ───────────────────────────────────────────────
async function testArtworkDeletion(artwork) {
  console.log(
    "\n[2/5] artwork-deletion (user delete \u2192 S3 delete \u2192 callback)",
  );
  if (!artwork) {
    log("artwork-deletion", "SKIP", "no artwork from step 1");
    return;
  }

  try {
    // 2a. Request artwork deletion
    const delRes = await fetch(`${API_BASE}/artworks/${artwork.artworkId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${artwork.accessToken}` },
    });
    if (!delRes.ok)
      throw new Error(
        `Delete request failed: ${delRes.status} ${await delRes.text()}`,
      );
    const delData = await delRes.json();
    const deletionId = delData.deletionId;
    log("Request artwork deletion", "PASS", `deletionId=${deletionId}`);

    // 2b. Poll for deletion completion
    await poll(
      async () => {
        const res = await fetch(`${API_BASE}/artwork-deletions/${deletionId}`, {
          headers: { Authorization: `Bearer ${artwork.accessToken}` },
        });
        if (!res.ok) return null;
        const data = await res.json();
        return data.status === "DELETED" ? data : null;
      },
      { timeoutMs: 30_000, intervalMs: 2_000, label: "deletion completion" },
    );
    await assert.rejects(
      S3.send(
        new HeadObjectCommand({
          Bucket: PRIVATE_BUCKET,
          Key: artwork.objectKey,
        }),
      ),
      (error) => error?.$metadata?.httpStatusCode === 404,
    );
    log("Worker deleted S3 object", "PASS", "HEAD returned 404");

    // 2c. Verify artwork is DELETED
    const artworkRes = await fetch(
      `${API_BASE}/artworks/${artwork.artworkId}`,
      {
        headers: { Authorization: `Bearer ${artwork.accessToken}` },
      },
    );
    assert.equal(artworkRes.status, 404);
    const removed = await prisma.userArtwork.findUniqueOrThrow({
      where: { id: artwork.artworkId },
      select: {
        status: true,
        confirmedCharacterId: true,
        analysis: { select: { id: true } },
      },
    });
    assert.deepEqual(removed, {
      status: "DELETED",
      confirmedCharacterId: null,
      analysis: null,
    });
    log(
      "Artwork hidden and recognition and confirmation removed",
      "PASS",
      "404",
    );
  } catch (error) {
    log("artwork-deletion", "FAIL", String(error.message ?? error));
  }
}

// ─── Task 3: glyph-crop ─────────────────────────────────────────────────────
async function testMobileLookup(glyphId, checksum) {
  const bytes = rankedFixture();
  const { accessToken: token } = await createAnonymousSession(API_BASE);
  const rows = [];
  for (let i = 0; i < 20; i++) {
    let artworkId;
    try {
      rows.push(
        await measureLookup({
          base: API_BASE,
          token,
          bytes,
          glyphId,
          checksum,
          onCreated: (id) => {
            artworkId = id;
          },
        }),
      );
    } finally {
      if (artworkId) {
        const { deletionId } = await deleteArtwork(API_BASE, token, artworkId);
        const deleted = await waitForArtworkDeletion(
          API_BASE,
          token,
          deletionId,
          { intervalMilliseconds: 250 },
        );
        assert.equal(deleted.status, "DELETED");
      }
    }
  }
  log(
    "Synthetic mobile upload through first glyph bytes",
    "PASS",
    JSON.stringify(summarizeLookup(rows)),
  );
}

async function testGlyphCrop() {
  console.log(
    "\n[3/5] glyph-crop (admin crop -> AI crop -> private storage -> callback)",
  );
  const queue = new Queue("content-glyph-crop-v1", { connection: redisConn() });

  try {
    // 3a. Create minimal content chain in DB
    const calligrapher = await prisma.calligrapher.create({
      data: {
        name: `E2E Test Calligrapher ${crypto.randomUUID().slice(0, 8)}`,
        dynasty: "唐",
        isActive: true,
      },
    });
    const work = await prisma.work.create({
      data: {
        title: "E2E Test Work",
        dynasty: "唐",
        scriptStyle: "REGULAR",
        calligrapherId: calligrapher.id,
        isActive: true,
      },
    });
    const edition = await prisma.workEdition.create({
      data: { workId: work.id, name: "E2E Edition", isActive: true },
    });
    const rights = await prisma.rightsRecord.create({
      data: { status: "CLEARED_PUBLIC", sourceName: "E2E Test Source" },
    });

    // 3b. Upload source image to MinIO private bucket
    const sourceKey = `content/sources/${crypto.randomUUID()}/source.jpg`;
    const ranked = process.argv[2] === "--ranked-fixture";
    const sourceBytes = ranked
      ? await sharp(rankedFixture())
          .extend({
            top: 50,
            bottom: 50,
            left: 50,
            right: 50,
            background: "white",
          })
          .jpeg()
          .toBuffer()
      : sourceImageFixture;
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: sourceKey,
        Body: sourceBytes,
        ContentType: "image/jpeg",
      }),
    );
    log("Upload source image to MinIO", "PASS");

    // 3c. Create source_asset
    const sourceAsset = await prisma.sourceAsset.create({
      data: {
        editionId: edition.id,
        rightsRecordId: rights.id,
        objectKey: sourceKey,
        mimeType: "image/jpeg",
        width: 400,
        height: 400,
        checksumSha256: createHash("sha256").update(sourceBytes).digest("hex"),
      },
    });

    // 3d. Create character (upsert — may already exist from seed)
    const character = await prisma.character.upsert({
      where: { value: ranked ? "一" : "永" },
      update: {},
      create: {
        value: ranked ? "一" : "永",
        unicodeCodePoint: ranked ? "U+4E00" : "U+6C38",
        radical: ranked ? "一" : "水",
        structureType: "独体",
        frequencyRank: 1,
      },
    });

    // 3e. Create glyph with bbox
    const glyphId = crypto.randomUUID();
    const outputKey = `content/glyphs/${glyphId}/glyph.webp`;
    const glyph = await prisma.glyph.create({
      data: {
        id: glyphId,
        characterId: character.id,
        sourceAssetId: sourceAsset.id,
        scriptStyle: "REGULAR",
        authenticityGrade: "A_ORIGINAL",
        bboxX: 50,
        bboxY: 50,
        bboxWidth: 300,
        bboxHeight: 300,
        contentStatus: "PROCESSING",
      },
    });

    // 3f. Enqueue glyph-crop job
    const job = await queue.add(
      "glyph-crop",
      {
        bboxX: 50,
        bboxY: 50,
        bboxWidth: 300,
        bboxHeight: 300,
        glyphId: glyph.id,
        mimeType: "image/jpeg",
        outputObjectKey: outputKey,
        sourceObjectKey: sourceKey,
      },
      { jobId: glyph.id },
    );
    log("Enqueue glyph-crop job", "PASS", `jobId=${job.id}`);

    // 3g. Poll for glyph_assets row (callback result)
    const asset = await poll(
      async () => {
        const row = await prisma.glyphAsset.findFirst({
          where: { glyphId: glyph.id, kind: "GLYPH_CROP" },
        });
        return row;
      },
      { timeoutMs: 30_000, intervalMs: 2_000, label: "glyph crop result" },
    );
    log(
      "Worker cropped & uploaded",
      "PASS",
      `width=${asset.width}, height=${asset.height}, checksum=${asset.checksum?.slice(0, 12)}...`,
    );

    // 3h. Verify glyph status changed
    const updatedGlyph = await prisma.glyph.findUnique({
      where: { id: glyph.id },
    });
    log(
      "Glyph status updated",
      "PASS",
      `contentStatus=${updatedGlyph.contentStatus}`,
    );
    assert.equal(updatedGlyph.contentStatus, "NEEDS_REVIEW");
    const imageUrl = `${API_BASE}/${outputKey}`;
    assert.equal((await fetch(imageUrl)).status, 404);
    await assert.rejects(
      S3.send(new HeadObjectCommand({ Bucket: PUBLIC_BUCKET, Key: outputKey })),
      (error) => error.$metadata?.httpStatusCode === 404,
    );
    const stored = await S3.send(
      new HeadObjectCommand({ Bucket: PRIVATE_BUCKET, Key: outputKey }),
    );
    assert.equal(stored.Metadata?.sha256, asset.checksum);
    await prisma.glyph.update({
      where: { id: glyphId },
      data: { contentStatus: "PUBLISHED", publishedAt: new Date() },
    });
    const published = await fetch(imageUrl);
    assert.equal(published.status, 200);
    assert.match(published.headers.get("cache-control"), /no-store/);
    assert.equal(
      createHash("sha256")
        .update(new Uint8Array(await published.arrayBuffer()))
        .digest("hex"),
      asset.checksum,
    );
    try {
      if (ranked) await testMobileLookup(glyphId, asset.checksum);
    } catch (error) {
      const frame = error?.stack?.match(
        /(?:mobile-lookup-probe|worker-e2e)\.mjs:\d+:\d+/,
      )?.[0];
      log(
        "Synthetic mobile upload through first glyph bytes",
        "FAIL",
        frame ?? "lookup failed",
      );
    } finally {
      await prisma.rightsRecord.update({
        where: { id: rights.id },
        data: { validUntil: new Date(Date.now() - 60000) },
      });
    }
    assert.equal((await fetch(imageUrl)).status, 404);
    // This generated crop is not a user upload. Keep the user deletion guard intact.
    assert.equal(outputKey, `content/glyphs/${glyph.id}/glyph.webp`);
    await S3.send(
      new DeleteObjectCommand({ Bucket: PRIVATE_BUCKET, Key: outputKey }),
    );
    log(
      "Private crop gated by publication, checksum and current rights",
      "PASS",
    );

    // Cleanup
    await prisma.glyphAsset.deleteMany({ where: { glyphId: glyph.id } });
    await prisma.glyph.delete({ where: { id: glyph.id } });
    await prisma.sourceAsset.delete({ where: { id: sourceAsset.id } });
    await S3.send(
      new DeleteObjectCommand({ Bucket: PRIVATE_BUCKET, Key: sourceKey }),
    );
    await prisma.rightsRecord.delete({ where: { id: rights.id } });
    await prisma.workEdition.delete({ where: { id: edition.id } });
    await prisma.work.delete({ where: { id: work.id } });
    await prisma.calligrapher.delete({ where: { id: calligrapher.id } });
    // Note: character not deleted — shared seeded data (upserted)
    log("Cleanup DB rows", "PASS");
  } catch (error) {
    log("glyph-crop", "FAIL", String(error.message ?? error));
  } finally {
    await queue.close();
  }
}

// ─── Task 4: source-segmentation ────────────────────────────────────────────
async function testSourceSegmentation() {
  console.log(
    "\n[4/5] source-segmentation (admin job \u2192 AI segment \u2192 callback)",
  );
  const queue = new Queue("content-source-segmentation-v1", {
    connection: redisConn(),
  });

  try {
    // 4a. Create content chain
    const calligrapher = await prisma.calligrapher.create({
      data: {
        name: `E2E Seg Calligrapher ${crypto.randomUUID().slice(0, 8)}`,
        dynasty: "唐",
        isActive: true,
      },
    });
    const work = await prisma.work.create({
      data: {
        title: "E2E Seg Work",
        dynasty: "唐",
        scriptStyle: "REGULAR",
        calligrapherId: calligrapher.id,
        isActive: true,
      },
    });
    const edition = await prisma.workEdition.create({
      data: { workId: work.id, name: "E2E Seg Edition", isActive: true },
    });
    const rights = await prisma.rightsRecord.create({
      data: { status: "CLEARED_PUBLIC", sourceName: "E2E Seg Source" },
    });

    // 4b. Upload source image
    const sourceKey = `content/sources/${crypto.randomUUID()}/source.jpg`;
    const sourceBytes = sourceImageFixture;
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: sourceKey,
        Body: sourceBytes,
        ContentType: "image/jpeg",
      }),
    );

    const sourceAsset = await prisma.sourceAsset.create({
      data: {
        editionId: edition.id,
        rightsRecordId: rights.id,
        objectKey: sourceKey,
        mimeType: "image/jpeg",
        width: 400,
        height: 400,
        checksumSha256: randomBytes(32).toString("hex"),
      },
    });

    // 4c. Create segmentation job in DB
    const segJob = await prisma.contentSegmentationJob.create({
      data: {
        sourceAssetId: sourceAsset.id,
        status: "PENDING",
        requestedBy: "e2e-test",
        activeKey: crypto.randomUUID(),
      },
    });

    // 4d. Enqueue
    const job = await queue.add(
      "source-segmentation",
      {
        jobId: segJob.id,
        mimeType: "image/jpeg",
        sourceObjectKey: sourceKey,
      },
      { jobId: segJob.id },
    );
    log("Enqueue segmentation job", "PASS", `jobId=${job.id}`);

    // 4e. Poll for completion
    const updated = await poll(
      async () => {
        const row = await prisma.contentSegmentationJob.findUnique({
          where: { id: segJob.id },
          include: { _count: { select: { candidates: true } } },
        });
        if (row?.status === "COMPLETED" || row?.status === "FAILED") return row;
        return null;
      },
      { timeoutMs: 30_000, intervalMs: 2_000, label: "segmentation result" },
    );
    const candidateCount = updated._count?.candidates ?? 0;
    log(
      "Worker segmented source",
      "PASS",
      `status=${updated.status}, algorithm=${updated.algorithmVersion ?? "N/A"}, candidates=${candidateCount}`,
    );

    // Cleanup
    await prisma.contentSegmentationCandidate.deleteMany({
      where: { jobId: segJob.id },
    });
    await prisma.contentSegmentationJob.delete({ where: { id: segJob.id } });
    await prisma.sourceAsset.delete({ where: { id: sourceAsset.id } });
    await prisma.rightsRecord.delete({ where: { id: rights.id } });
    await prisma.workEdition.delete({ where: { id: edition.id } });
    await prisma.work.delete({ where: { id: work.id } });
    await prisma.calligrapher.delete({ where: { id: calligrapher.id } });
    log("Cleanup DB rows", "PASS");
  } catch (error) {
    log("source-segmentation", "FAIL", String(error.message ?? error));
  } finally {
    await queue.close();
  }
}

// ─── Task 5: practice-structure ─────────────────────────────────────────────
async function testPracticeStructure() {
  console.log(
    "\n[5/5] practice-structure (user+master \u2192 AI compare \u2192 advice callback)",
  );
  const queue = new BullPracticeAnalysisQueue();

  try {
    // 5a. Create user
    const user = await prisma.user.create({
      data: { status: "ACTIVE" },
    });
    const userId = user.id;

    // 5b. Upload user artwork to private bucket
    const userObjectKey = `users/${userId}/artworks/${crypto.randomUUID()}/original.jpg`;
    const userImage = userArtworkFixture;
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: userObjectKey,
        Body: userImage,
        ContentType: "image/jpeg",
      }),
    );

    const artwork = await prisma.userArtwork.create({
      data: {
        userId,
        originalObjectKey: userObjectKey,
        mimeType: "image/jpeg",
        sizeBytes: userImage.length,
        width: 200,
        height: 200,
        status: "UPLOADED",
      },
    });

    // 5c. Create content chain for Glyph (required by PracticeSession.selectedGlyphId)
    const calligrapher = await prisma.calligrapher.create({
      data: {
        name: `E2E Practice Calligrapher ${crypto.randomUUID().slice(0, 8)}`,
        dynasty: "唐",
        isActive: true,
      },
    });
    const work = await prisma.work.create({
      data: {
        title: "E2E Practice Work",
        dynasty: "唐",
        scriptStyle: "REGULAR",
        calligrapherId: calligrapher.id,
        isActive: true,
      },
    });
    const edition = await prisma.workEdition.create({
      data: { workId: work.id, name: "E2E Practice Edition", isActive: true },
    });
    const rights = await prisma.rightsRecord.create({
      data: { status: "CLEARED_PUBLIC", sourceName: "E2E Practice Source" },
    });

    const sourceKey = `content/sources/${crypto.randomUUID()}/source.jpg`;
    const sourceBytes = sourceImageFixture;
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: sourceKey,
        Body: sourceBytes,
        ContentType: "image/jpeg",
      }),
    );
    const sourceAsset = await prisma.sourceAsset.create({
      data: {
        editionId: edition.id,
        rightsRecordId: rights.id,
        objectKey: sourceKey,
        mimeType: "image/jpeg",
        width: 400,
        height: 400,
        checksumSha256: randomBytes(32).toString("hex"),
      },
    });

    const character = await prisma.character.upsert({
      where: { value: "\u6C38" },
      update: {},
      create: {
        value: "\u6C38",
        unicodeCodePoint: "U+6C38",
        radical: "\u6C34",
        structureType: "\u72EC\u4F53",
        frequencyRank: 1,
      },
    });
    const glyph = await prisma.glyph.create({
      data: {
        characterId: character.id,
        sourceAssetId: sourceAsset.id,
        scriptStyle: "REGULAR",
        authenticityGrade: "A_ORIGINAL",
        bboxX: 50,
        bboxY: 50,
        bboxWidth: 300,
        bboxHeight: 300,
        contentStatus: "PUBLISHED",
        publishedAt: new Date(),
      },
    });

    // 5d. Upload master glyph to private bucket + create glyph_asset
    const masterObjectKey = `content/glyphs/${glyph.id}/glyph.webp`;
    const masterImage = sourceImageFixture;
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: masterObjectKey,
        Body: masterImage,
        ContentType: "image/jpeg",
      }),
    );
    const masterAsset = await prisma.glyphAsset.create({
      data: {
        glyphId: glyph.id,
        kind: "GLYPH_CROP",
        objectKey: masterObjectKey,
        mimeType: "image/jpeg",
        checksum: createHash("sha256").update(masterImage).digest("hex"),
        width: 300,
        height: 300,
      },
    });

    // Synthetic transport check only. Keep the independent benchmark outside CI.
    const fixture = {
      version: "synthetic-http-v1",
      reviewed: true,
      evaluation_authorized: true,
      cases: [
        {
          query: "永",
          canonical: "永",
          cohort: "exact",
          filters: { workId: work.id },
          expected: [
            {
              id: glyph.id,
              calligrapher: calligrapher.name,
              work: work.title,
              edition: edition.name,
              source: rights.sourceName,
              grade: "A_ORIGINAL",
              image: masterAsset.id,
            },
          ],
        },
        {
          query: "永",
          canonical: "永",
          cohort: "excluded",
          filters: { workId: crypto.randomUUID() },
          expected: [],
        },
      ],
    };
    const aiDir = path.resolve(__dirname, "../../ai-service");
    const python = path.join(
      aiDir,
      ".venv",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    );
    const report = JSON.parse(
      execFileSync(
        python,
        [
          "-m",
          "calligraphy_ai.evaluate_catalog",
          "-",
          "http://127.0.0.1:3001/api/v1",
        ],
        {
          cwd: aiDir,
          encoding: "utf8",
          input: JSON.stringify(fixture),
          timeout: 45000,
          windowsHide: true,
        },
      ),
    );
    assert.equal(report.status, "MATCH");
    assert.equal(report.overall.exact, 2);
    log("Synthetic HTTP catalog, source detail and excluded work", "PASS");

    // Exercise the real PostgreSQL relation filters without publishing test mappings.
    const rollback = "rollback isolated variant fixture";
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const input = await tx.character.upsert({
          where: { value: "书" },
          update: {},
          create: { value: "书", unicodeCodePoint: "U+4E66" },
        });
        const canonical = await tx.character.upsert({
          where: { value: "書" },
          update: {},
          create: { value: "書", unicodeCodePoint: "U+66F8" },
        });
        await tx.characterVariant.createMany({
          data: [
            {
              canonicalCharacterId: canonical.id,
              value: input.value,
              type: "SIMPLIFIED",
            },
          ],
          skipDuplicates: true,
        });
        await tx.glyph.update({
          where: { id: glyph.id },
          data: {
            characterId: canonical.id,
            observedCharacter: input.value,
          },
        });
        await tx.userArtwork.update({
          where: { id: artwork.id },
          data: {
            confirmedCharacterId: input.id,
            status: "READY",
            analysis: { create: { status: "PASSED" } },
          },
        });
        const now = new Date();
        const matched = await resolvePublishedCharacter(tx, input.value, now);
        assert.equal(matched?.id, canonical.id);
        // Reuse the rollback-only transaction for repository calls.
        const practiceRepo = new PrismaPracticeRepository({
          $transaction: (run) => run(tx),
        });
        const saved = await practiceRepo.createPractice(
          userId,
          artwork.id,
          glyph.id,
        );
        assert.equal(saved?.character, canonical.value);
        assert.equal(saved?.master.imageObjectKey, masterObjectKey);
        const replay = await practiceRepo.createPractice(
          userId,
          artwork.id,
          glyph.id,
        );
        assert.deepEqual(replay, saved);
        assert.equal(
          await practiceRepo.addAttempt(userId, saved.id, artwork.id, glyph.id),
          null,
        );
        const repeat = await tx.userArtwork.create({
          data: {
            userId,
            originalObjectKey: `users/${userId}/artworks/${crypto.randomUUID()}/original.jpg`,
            mimeType: "image/jpeg",
            sizeBytes: userImage.length,
            width: 300,
            height: 300,
            confirmedCharacterId: input.id,
            status: "READY",
            analysis: { create: { status: "PASSED" } },
          },
        });
        assert.equal(
          await practiceRepo.addAttempt(
            userId,
            saved.id,
            repeat.id,
            crypto.randomUUID(),
          ),
          null,
        );
        assert.equal(
          await tx.practiceAttempt.count({ where: { sessionId: saved.id } }),
          1,
        );
        const appended = await practiceRepo.addAttempt(
          userId,
          saved.id,
          repeat.id,
          glyph.id,
        );
        assert.equal(appended?.attempts.length, 2);
        assert.deepEqual(
          await practiceRepo.addAttempt(userId, saved.id, repeat.id, glyph.id),
          appended,
        );
        assert.equal(
          await practiceRepo.createPractice(userId, repeat.id, glyph.id),
          null,
        );
        assert.equal(
          await practiceRepo.createPractice(
            crypto.randomUUID(),
            artwork.id,
            glyph.id,
          ),
          null,
        );
        assert.equal(
          await tx.practiceAttempt.count({ where: { sessionId: saved.id } }),
          2,
        );
        await tx.glyph.update({
          where: { id: glyph.id },
          data: { authenticityGrade: "C_MODERN_COPY" },
        });
        assert.equal(
          await resolvePublishedCharacter(tx, input.value, now),
          null,
        );
        await tx.rightsRecord.update({
          where: { id: rights.id },
          data: {
            attributionText: "临摹者：E2E 测试署名",
            licenseName: "E2E fixture only",
          },
        });
        assert.equal(
          (await resolvePublishedCharacter(tx, input.value, now))?.id,
          canonical.id,
        );
        await tx.rightsRecord.update({
          where: { id: rights.id },
          data: { validUntil: now },
        });
        assert.equal(
          await resolvePublishedCharacter(tx, input.value, now),
          null,
        );
        throw new Error(rollback);
      }),
      { message: rollback },
    );
    log(
      "Variant lookup, idempotent first and repeat saves, copy credit and rights withdrawal",
      "PASS",
    );

    // 5e. Create practice session + attempt + analysis run
    await prisma.userArtwork.update({
      where: { id: artwork.id },
      data: {
        status: "READY",
        confirmedCharacterId: character.id,
        analysis: { create: { status: "PASSED" } },
      },
    });
    const repo = new PrismaPracticeRepository(prisma);
    const [practiceSession, duplicate] = await Promise.all(
      [0, 1].map(() => repo.createPractice(userId, artwork.id, glyph.id)),
    );
    assert.equal(practiceSession?.attempts.length, 1);
    assert.deepEqual(duplicate, practiceSession);
    const attempt = await prisma.practiceAttempt.findUniqueOrThrow({
      where: { artworkId: artwork.id },
    });
    assert.equal(attempt.sessionId, practiceSession.id);
    const privacy = new PrismaPrivacyRepository(prisma);
    const consent = (allowPublicSharing) =>
      privacy.updatePreferences(
        userId,
        { allowPublicSharing },
        "privacy-v1",
        new Date(),
      );
    const share = (hash, ids) =>
      repo.createShare(
        userId,
        practiceSession.id,
        hash,
        new Date(Date.now() + 600000),
        { glyphId: glyph.id, artworkIds: ids },
      );
    const firstToken = randomBytes(32).toString("base64url");
    const firstHash = createHash("sha256").update(firstToken).digest("hex");
    assert.equal(await share(firstHash, [artwork.id]), null);
    await consent(true);
    assert.ok(await share(firstHash, [artwork.id]));
    assert.equal(
      (await repo.findPublicShare(firstHash, new Date()))?.attempts.length,
      1,
    );
    const previewUrl = `${API_BASE}/shares/${firstToken}/images/1`;
    const preview = await fetch(previewUrl, { redirect: "error" });
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("content-type"), "image/jpeg");
    assert.match(preview.headers.get("cache-control") ?? "", /no-store/);
    const metadata = await sharp(
      Buffer.from(await preview.arrayBuffer()),
    ).metadata();
    assert.equal(metadata.format, "jpeg");
    assert.equal(metadata.exif, undefined);
    const repeatArtwork = await prisma.userArtwork.create({
      data: {
        userId,
        originalObjectKey: `users/${userId}/artworks/${crypto.randomUUID()}/original.jpg`,
        mimeType: "image/jpeg",
        sizeBytes: userImage.length,
        width: 300,
        height: 300,
        status: "READY",
        confirmedCharacterId: character.id,
        analysis: { create: { status: "PASSED" } },
      },
    });
    const [repeat, repeated] = await Promise.all(
      [0, 1].map(() =>
        repo.addAttempt(userId, practiceSession.id, repeatArtwork.id, glyph.id),
      ),
    );
    assert.deepEqual(
      repeat?.attempts.map((a) => a.sequence),
      [1, 2],
    );
    assert.deepEqual(repeated, repeat);
    assert.equal(await repo.findPublicShare(firstHash, new Date()), null);
    const blocked = await fetch(previewUrl, { redirect: "error" });
    assert.equal(blocked.status, 404);
    assert.match(blocked.headers.get("cache-control") ?? "", /no-store/);
    log("Share image from private storage rejected after repeat", "PASS");
    const repeatHash = randomBytes(32).toString("hex");
    assert.equal(await share(repeatHash, [artwork.id]), null);
    const sharedIds = [artwork.id, repeatArtwork.id];
    assert.ok(await share(repeatHash, sharedIds));
    await consent(false);
    assert.equal(await repo.findPublicShare(repeatHash, new Date()), null);
    await consent(true);
    assert.equal(await repo.findPublicShare(repeatHash, new Date()), null);
    const switchHash = randomBytes(32).toString("hex");
    assert.ok(await share(switchHash, sharedIds));
    assert.equal(
      await prisma.practiceAttempt.count({
        where: { sessionId: practiceSession.id },
      }),
      2,
    );
    log(
      "Concurrent first and repeat saves return one attempt per artwork",
      "PASS",
    );

    // 5f. Create analysis run
    const runId = await repo.prepareAnalysisRun({
      sessionId: practiceSession.id,
      glyphId: glyph.id,
      attemptId: attempt.id,
      userObjectKey,
      masterObjectKey,
    });
    assert.ok(runId);

    // 5g. Enqueue
    const enqueue = (runId) =>
      queue.enqueue({
        attemptId: attempt.id,
        runId,
        masterObjectKey,
        userMimeType: "image/jpeg",
        userObjectKey,
      });
    await enqueue(runId);
    log("Enqueue practice-structure job", "PASS");

    // 5h. Poll for result
    const waitForRun = (id) =>
      poll(
        async () => {
          const row = await prisma.practiceAnalysisRun.findUnique({
            where: { id },
          });
          if (row?.status === "READY" || row?.status === "FAILED") return row;
          return null;
        },
        {
          timeoutMs: 30_000,
          intervalMs: 2_000,
          label: "practice analysis result",
        },
      );
    const result = await waitForRun(runId);
    assert.equal(result.status, "READY");
    // Never persist a synthetic teacher verdict or audit in a developer database.
    const reviewRollback = "rollback isolated review generation";
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const reviews = new PrismaInsightsRepository({
          $transaction: (run) => run(tx),
        });
        const input = {
          attemptId: attempt.id,
          runId,
          actorKey: "e2e-fixture",
          now: new Date(),
          verdict: "NOT_APPLICABLE",
          comment: "Synthetic integration fixture only",
        };
        const feedback = new PrismaFeedbackRepository(tx);
        const acceptsRating = (owner, id) =>
          feedback.isValidReference(owner, "STRUCTURE_ADVICE", id);
        assert.equal(await acceptsRating(userId, runId), true);
        assert.equal(await acceptsRating(crypto.randomUUID(), runId), false);
        const first = await reviews.saveAdviceReview(input);
        assert.equal(first?.review?.verdict, input.verdict);
        await tx.practiceAnalysisRun.delete({ where: { id: runId } });
        const replacement = await tx.practiceAnalysisRun.create({
          data: {
            attemptId: attempt.id,
            masterObjectKey,
            masterChecksumSha256: result.masterChecksumSha256,
            userObjectKey,
            status: "READY",
            updatedAt: new Date(),
          },
        });
        assert.equal(await acceptsRating(userId, runId), false);
        assert.equal(await acceptsRating(userId, replacement.id), true);
        assert.equal(await reviews.saveAdviceReview(input), null);
        const previous = await tx.adviceReview.findFirstOrThrow({
          where: { attemptId: attempt.id },
        });
        assert.equal(previous.runId, null);
        const unreviewed = await tx.practiceAnalysisRun.findUniqueOrThrow({
          where: { id: replacement.id },
          select: { review: true },
        });
        assert.equal(unreviewed.review, null);
        const second = await reviews.saveAdviceReview({
          ...input,
          runId: replacement.id,
        });
        assert.equal(second?.runId, replacement.id);
        assert.equal(
          await tx.adviceReview.count({ where: { attemptId: attempt.id } }),
          2,
        );
        assert.equal(
          await tx.contentAudit.count({
            where: { entityId: attempt.id, action: "REVIEW_ADVICE" },
          }),
          2,
        );
        throw new Error(reviewRollback);
      }),
      { message: reviewRollback },
    );
    assert.equal(
      await prisma.adviceReview.count({ where: { attemptId: attempt.id } }),
      0,
    );
    log(
      "Review isolation across analysis generations and stale form rejection",
      "PASS",
    );
    log(
      "Worker compared & advised",
      "PASS",
      `status=${result.status}, model=${result.modelVersion ?? "N/A"}`,
    );

    // Switch away and back: the URLs match again but the analysis generation must not.
    const alternate = await prisma.glyph.create({
      data: {
        characterId: character.id,
        sourceAssetId: sourceAsset.id,
        scriptStyle: "REGULAR",
        authenticityGrade: "A_ORIGINAL",
        bboxX: 51,
        bboxY: 50,
        bboxWidth: 300,
        bboxHeight: 300,
        contentStatus: "PUBLISHED",
        publishedAt: new Date(),
        assets: {
          create: {
            kind: "GLYPH_CROP",
            objectKey: `content/glyphs/${crypto.randomUUID()}/alternate.webp`,
            mimeType: "image/jpeg",
            checksum: randomBytes(32).toString("hex"),
            width: 300,
            height: 300,
          },
        },
      },
    });
    const prepare = () =>
      repo.prepareAnalysisRun({
        sessionId: practiceSession.id,
        glyphId: glyph.id,
        attemptId: attempt.id,
        userObjectKey,
        masterObjectKey,
      });
    const artworkIds = [artwork.id, repeatArtwork.id];
    const expected = { glyphId: glyph.id, artworkIds };
    for (const stale of [
      { ...expected, glyphId: crypto.randomUUID() },
      { ...expected, artworkIds: [artwork.id] },
      { ...expected, artworkIds: [...artworkIds].reverse() },
    ]) {
      assert.equal(
        await repo.switchPracticeGlyph(
          userId,
          practiceSession.id,
          alternate.id,
          stale,
        ),
        null,
      );
      assert.equal(
        (
          await prisma.practiceAnalysisRun.findUniqueOrThrow({
            where: { id: runId },
          })
        ).status,
        "READY",
      );
    }
    const switched = await repo.switchPracticeGlyph(
      userId,
      practiceSession.id,
      alternate.id,
      expected,
    );
    assert.equal(switched?.attempts[0]?.advice, null);
    assert.equal(await repo.findPublicShare(switchHash, new Date()), null);
    log(
      "Share revocation on repeat, consent withdrawal and reference change",
      "PASS",
    );
    assert.equal(await prepare(), null);
    const previous = { glyphId: alternate.id, artworkIds };
    await repo.switchPracticeGlyph(
      userId,
      practiceSession.id,
      glyph.id,
      previous,
    );
    const fresh = await prepare();
    assert.ok(fresh && fresh !== runId);
    assert.equal(
      await repo.recordAnalysisFailure({
        runId,
        attemptId: attempt.id,
        masterObjectKey,
        userObjectKey,
        failureCode: "STRUCTURE_ANALYSIS_FAILED",
        failureMessage: "late fixture",
      }),
      false,
    );
    assert.equal(
      await repo.recordAdvice(
        attempt.id,
        result.resultSnapshot,
        { ...result, runId },
        new Date(),
      ),
      false,
    );
    await enqueue(fresh);
    assert.equal((await waitForRun(fresh)).status, "READY");
    const replay = await repo.switchPracticeGlyph(
      userId,
      practiceSession.id,
      glyph.id,
      previous,
    );
    assert.ok(replay?.attempts[0]?.advice);
    const ratings = new PrismaFeedbackRepository(prisma);
    const rating = {
      accurate: true,
      kind: "STRUCTURE_ADVICE",
      message: null,
      userId,
      referenceId: fresh,
      referenceType: "PracticeAnalysisRun",
    };
    assert.equal(
      await ratings.isValidReference(userId, rating.kind, fresh),
      true,
    );
    // Update the same storage key and its catalog checksum before reanalysis.
    const revisedImage = await createFixtureImage(300, 300, 4);
    await S3.send(
      new PutObjectCommand({
        Bucket: PRIVATE_BUCKET,
        Key: masterObjectKey,
        Body: revisedImage,
        ContentType: "image/jpeg",
      }),
    );
    await prisma.glyphAsset.update({
      where: { id: masterAsset.id },
      data: {
        checksum: createHash("sha256").update(revisedImage).digest("hex"),
      },
    });
    const stale = await repo.findOwnedPractice(userId, practiceSession.id);
    assert.equal(stale?.attempts[0]?.advice, null);
    assert.equal(
      stale?.attempts[0]?.analysis?.failureCode,
      "ANALYSIS_INPUT_CHANGED",
    );
    assert.deepEqual(Object.keys(stale.attempts[0].analysis).sort(), [
      "failureCode",
      "id",
      "status",
    ]);
    log("Same-key reference replacement hides earlier advice", "PASS");
    assert.equal(await ratings.create(rating), null);
    assert.equal(
      await prisma.userFeedback.count({
        where: { userId, referenceId: fresh },
      }),
      0,
    );
    log("Stale analysis rating creates no ticket", "PASS");
    const refresh = (id) =>
      repo.switchPracticeGlyph(userId, practiceSession.id, glyph.id, expected, [
        id,
      ]);
    assert.equal(await refresh(runId), null);
    const reset = await refresh(fresh);
    assert.equal(reset?.attempts[0]?.analysis, null);
    assert.deepEqual(
      reset.attempts.map((a) => a.artworkId),
      artworkIds,
    );
    const refreshed = await prepare();
    assert.ok(refreshed && refreshed !== fresh);
    await enqueue(refreshed);
    assert.equal((await waitForRun(refreshed)).status, "READY");
    assert.equal(await refresh(fresh), null);
    const restored = await repo.findOwnedPractice(userId, practiceSession.id);
    assert.equal(restored?.attempts[0]?.analysis?.id, refreshed);
    assert.ok(restored?.attempts[0]?.advice);
    log(
      "Same-reference refresh recomputes advice and rejects stale retries",
      "PASS",
    );
    await prisma.glyph.delete({ where: { id: alternate.id } });
    log(
      "Reference switch rejects stale callbacks and reanalyses the same artwork",
      "PASS",
    );

    // Cleanup
    await prisma.practiceAnalysisRun.delete({
      where: { attemptId: attempt.id },
    });
    await prisma.practiceAttempt.delete({ where: { id: attempt.id } });
    await prisma.practiceSession.delete({ where: { id: practiceSession.id } });
    await prisma.userArtwork.delete({ where: { id: repeatArtwork.id } });
    await prisma.glyphAsset.deleteMany({ where: { glyphId: glyph.id } });
    await prisma.userArtwork.delete({ where: { id: artwork.id } });
    await prisma.glyph.delete({ where: { id: glyph.id } });
    await prisma.sourceAsset.delete({ where: { id: sourceAsset.id } });
    await prisma.rightsRecord.delete({ where: { id: rights.id } });
    await prisma.workEdition.delete({ where: { id: edition.id } });
    await prisma.work.delete({ where: { id: work.id } });
    await prisma.calligrapher.delete({ where: { id: calligrapher.id } });
    // Note: character not deleted — shared seeded data (upserted)
    await prisma.user.delete({ where: { id: user.id } });
    log("Cleanup DB rows", "PASS");
  } catch (error) {
    log("practice-structure", "FAIL", String(error.message ?? error));
  } finally {
    await queue.onModuleDestroy();
  }
}

// ─── Main ───────────────────────────────────────────────────────────────────
async function main() {
  console.log("=== Worker End-to-End Task Test ===");
  console.log(`Time: ${new Date().toISOString()}`);
  console.log(`API: ${API_BASE}`);
  console.log(`Redis: ${publicServiceUrl(process.env.REDIS_URL)}`);
  console.log(`S3: ${publicServiceUrl(process.env.S3_ENDPOINT)}`);

  // Task 1: artwork-analysis (also creates artwork for deletion test)
  const artwork = await testArtworkAnalysis();

  // Task 2: artwork-deletion (depends on task 1)
  await testArtworkDeletion(artwork);
  if (process.argv[2] === "--ranked-fixture") {
    await testArtworkDeletion(await testArtworkAnalysis(true));
    await testArtworkAnalysis(false, true);
  }

  // Task 3: glyph-crop
  await testGlyphCrop();

  // Task 4: source-segmentation
  await testSourceSegmentation();

  // Task 5: practice-structure
  await testPracticeStructure();

  // Summary
  console.log("\n=== Summary ===");
  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const skip = results.filter((r) => r.status === "SKIP").length;
  console.log(
    `Total: ${results.length}  PASS: ${pass}  FAIL: ${fail}  SKIP: ${skip}`,
  );

  if (fail > 0) {
    console.log("\nFailed tests:");
    results
      .filter((r) => r.status === "FAIL")
      .forEach((r) => {
        console.log(`  \u2717 ${r.name}: ${r.detail}`);
      });
  }

  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
