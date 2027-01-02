import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { PrismaPg } from "@prisma/adapter-pg";
import dotenv from "dotenv";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import net from "node:net";
import path from "node:path";

import { PrismaClient } from "../src/generated/prisma/client.js";

const root = path.resolve(import.meta.dirname, "../../..");
dotenv.config({ path: path.join(root, ".env") });

const apiOrigin = "http://127.0.0.1:3001";
const apiBase = `${apiOrigin}/api/v1`;
const webOrigin = "http://127.0.0.1:3100";
const invalidationProxyOrigin = "http://127.0.0.1:3102";
const nullEnvFile = process.platform === "win32" ? "NUL" : "/dev/null";
const pnpmExecutable = process.env.npm_execpath ? process.execPath : "pnpm";
const pnpmPrefix = process.env.npm_execpath ? [process.env.npm_execpath] : [];
const cacheToken = randomBytes(32).toString("hex");
const adminEmail = "unpublish-e2e@example.invalid";
const adminPassword = randomBytes(24).toString("base64url");
const privateBucket = process.env.S3_BUCKET_PRIVATE ?? "calligraphy-private";
const children = [];
const fixture = {};
let invalidationProxy;
// Allow initial publication through. Inject the failure on first withdrawal.
let invalidationRequests = -1;

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
  }),
});

const s3 = new S3Client({
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  },
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
  region: process.env.S3_REGION ?? "local",
});

function start(command, args, environment = process.env, quiet = false) {
  const child = spawn(command, args, {
    cwd: root,
    env: environment,
    stdio: quiet ? ["ignore", "ignore", "inherit"] : "inherit",
    windowsHide: true,
  });
  children.push(child);
  return child;
}

async function run(command, args, environment = process.env) {
  const child = start(command, args, environment);
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  children.splice(children.indexOf(child), 1);
  if (code !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with code ${code}.`);
  }
}

function runCompose(args) {
  return run("docker", ["compose", "--env-file", nullEnvFile, ...args], {
    ...process.env,
    COMPOSE_DISABLE_ENV_FILE: "true",
  });
}

async function assertPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () =>
      reject(new Error(`Port ${port} is already in use.`)),
    );
    server.listen(port, "127.0.0.1", () => server.close(resolve));
  });
}

async function waitFor(check, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch {
      // Services and cache invalidation may need another short polling cycle.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

async function startInvalidationProxy() {
  invalidationProxy = createServer(async (request, response) => {
    if (
      request.method !== "POST" ||
      request.url !== "/api/internal/catalog-cache"
    ) {
      response.writeHead(404).end();
      return;
    }

    invalidationRequests += 1;
    if (invalidationRequests === 1) {
      response.writeHead(503, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "INJECTED_CACHE_FAILURE" }));
      return;
    }

    try {
      const upstream = await fetch(`${webOrigin}/api/internal/catalog-cache`, {
        headers: {
          authorization: request.headers.authorization ?? "",
        },
        method: "POST",
      });
      response.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
      });
      response.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      response.writeHead(502, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "CACHE_PROXY_UPSTREAM_FAILURE" }));
    }
  });

  await new Promise((resolve, reject) => {
    invalidationProxy.once("error", reject);
    invalidationProxy.listen(3102, "127.0.0.1", resolve);
  });
}

async function expectJson(pathname, options, expectedStatus) {
  const response = await fetch(`${apiBase}${pathname}`, options);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (response.status !== expectedStatus) {
    throw new Error(
      `${pathname} returned ${response.status}: ${String(text).slice(0, 300)}`,
    );
  }
  return body;
}

function encodedAdminAccounts() {
  const salt = randomBytes(16).toString("base64url");
  const digest = scryptSync(adminPassword, salt, 64).toString("base64url");
  return JSON.stringify([
    {
      email: adminEmail,
      passwordHash: `scrypt$${salt}$${digest}`,
      roles: ["ADMIN"],
    },
  ]);
}

async function unusedHanCharacter() {
  const start = 0x3400 + (randomBytes(2).readUInt16BE(0) % 0x19bf);
  for (let offset = 0; offset < 0x19bf; offset += 1) {
    const codePoint = 0x3400 + ((start - 0x3400 + offset) % 0x19bf);
    const value = String.fromCodePoint(codePoint);
    const existing = await prisma.character.findUnique({ where: { value } });
    if (!existing) return { codePoint, value };
  }
  throw new Error("No unused Han character was available for the fixture.");
}

async function createFixture() {
  const suffix = randomBytes(8).toString("hex");
  const character = await unusedHanCharacter();
  const calligrapher = await prisma.calligrapher.create({
    data: {
      dynasty: "Local E2E",
      name: `Unpublish Fixture ${suffix}`,
    },
  });
  fixture.calligrapherId = calligrapher.id;
  const work = await prisma.work.create({
    data: {
      calligrapherId: calligrapher.id,
      dynasty: "Local E2E",
      scriptStyle: "REGULAR",
      title: `Unpublish Work ${suffix}`,
    },
  });
  fixture.workId = work.id;
  const edition = await prisma.workEdition.create({
    data: { name: `Local Edition ${suffix}`, workId: work.id },
  });
  fixture.editionId = edition.id;
  const rights = await prisma.rightsRecord.create({
    data: {
      allowCommercial: false,
      licenseName: "Local verification only",
      maxPublicWidth: 512,
      sourceName: "Generated local fixture",
      status: "CLEARED_PUBLIC",
    },
  });
  fixture.rightsId = rights.id;
  const source = await prisma.sourceAsset.create({
    data: {
      checksumSha256: randomBytes(32).toString("hex"),
      editionId: edition.id,
      height: 512,
      mimeType: "image/png",
      objectKey: `content-unpublish-e2e/source-${suffix}.png`,
      rightsRecordId: rights.id,
      width: 512,
    },
  });
  fixture.sourceId = source.id;
  const characterRow = await prisma.character.create({
    data: {
      unicodeCodePoint: `U+${character.codePoint.toString(16).toUpperCase()}`,
      value: character.value,
    },
  });
  fixture.characterId = characterRow.id;
  fixture.character = character.value;
  const glyph = await prisma.glyph.create({
    data: {
      authenticityGrade: "A_ORIGINAL",
      bboxHeight: 256,
      bboxWidth: 256,
      bboxX: 32,
      bboxY: 32,
      characterId: characterRow.id,
      contentStatus: "NEEDS_REVIEW",
      imageQuality: 100,
      scriptStyle: "REGULAR",
      sourceAssetId: source.id,
    },
  });
  fixture.glyphId = glyph.id;
  fixture.objectKey = `content/glyphs/${glyph.id}/glyph.webp`;
  const image = await sharp({
    create: { width: 256, height: 256, channels: 3, background: "white" },
  })
    .webp()
    .toBuffer();
  await s3.send(
    new PutObjectCommand({
      Body: image,
      Bucket: privateBucket,
      CacheControl: "private, no-store",
      ContentType: "image/webp",
      Key: fixture.objectKey,
    }),
  );
  await prisma.glyphAsset.create({
    data: {
      checksum: createHash("sha256").update(image).digest("hex"),
      glyphId: glyph.id,
      height: 256,
      kind: "GLYPH_CROP",
      mimeType: "image/webp",
      objectKey: fixture.objectKey,
      width: 256,
    },
  });
}

async function reviewPrivateCrop() {
  const base = `/admin/content/glyphs/${fixture.glyphId}`;
  const url = `${apiBase}${base}/preview`;
  const headers = {
    authorization: `Bearer ${fixture.adminAccessToken}`,
    "content-type": "application/json",
  };
  if ((await fetch(url)).status !== 401)
    throw new Error("Private preview requires login");
  const response = await fetch(url, { headers });
  if (
    !response.ok ||
    !response.headers.get("cache-control")?.includes("no-store")
  )
    throw new Error("Private preview failed");
  const preview = await response.json();
  const checksum = createHash("sha256")
    .update(Buffer.from(preview.imageBase64, "base64"))
    .digest("hex");
  if (checksum !== preview.checksum || preview.glyphId !== fixture.glyphId)
    throw new Error("Unexpected crop preview");
  const approve = (version, status) =>
    expectJson(
      `${base}/reviews`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          decision: "APPROVED",
          cropChecksum: checksum,
          reviewedVersion: version,
        }),
      },
      status,
    );
  await approve(new Date(0).toISOString(), 400);
  await approve(preview.updatedAt, 201);
  const audit = await prisma.contentAudit.findFirst({
    where: { entityId: fixture.glyphId, action: "REVIEW_GLYPH" },
  });
  if (audit?.snapshot?.cropChecksum !== checksum)
    throw new Error("Missing crop audit");
  const publish = (status) =>
    expectJson(
      `${base}/publish`,
      { method: "POST", headers, body: "{}" },
      status,
    );
  const store = (Body) =>
    s3.send(
      new PutObjectCommand({
        Bucket: privateBucket,
        Key: fixture.objectKey,
        Body,
        ContentType: "image/webp",
        CacheControl: "private, no-store",
      }),
    );
  const replacement = await sharp({
    create: { width: 256, height: 256, channels: 3, background: "black" },
  })
    .webp()
    .toBuffer();
  await store(replacement);
  await publish(404);
  const setDigest = (checksum) =>
    prisma.glyphAsset.update({
      where: { objectKey: fixture.objectKey },
      data: { checksum },
    });
  await setDigest(createHash("sha256").update(replacement).digest("hex"));
  await publish(400);
  if ((await fetch(`${apiBase}/${fixture.objectKey}`)).status !== 404)
    throw new Error("Unreviewed replacement became visible");
  await store(Buffer.from(preview.imageBase64, "base64"));
  await setDigest(checksum);
  await publish(201);
  const publication = await prisma.contentAudit.findFirst({
    where: { entityId: fixture.glyphId, action: "PUBLISH_GLYPH" },
  });
  if (
    publication?.snapshot?.reviewAuditId !== audit.id ||
    publication.snapshot.cropChecksum !== checksum
  )
    throw new Error("Publication does not reference reviewed bytes");
  console.log(
    "PASS: replaced bytes and unreviewed checksum blocked before publication",
  );
  console.log(
    "PASS: authenticated preview, stale approval rejection and reviewed publication",
  );
}

async function verifyPublishedSurfaces() {
  const characterPath = `/characters/${encodeURIComponent(fixture.character)}/glyphs`;
  const catalog = await expectJson(characterPath, undefined, 200);
  if (!catalog.glyphs.some((glyph) => glyph.id === fixture.glyphId)) {
    throw new Error("Published fixture was absent from the API catalog.");
  }
  const detail = await expectJson(`/glyphs/${fixture.glyphId}`, undefined, 200);
  if (!detail.image?.url) {
    throw new Error("Published fixture did not expose its public image URL.");
  }
  fixture.publicImageUrl = detail.image.url;
  if (fixture.publicImageUrl !== `${apiBase}/${fixture.objectKey}`) {
    throw new Error("Glyph URL bypassed the API image gateway.");
  }
  const anonymous = await fetch(
    `${process.env.S3_ENDPOINT}/${privateBucket}/${fixture.objectKey}`,
  );
  if (![401, 403, 404].includes(anonymous.status)) {
    throw new Error("Private glyph must not be anonymously readable.");
  }
  const image = await fetch(fixture.publicImageUrl);
  if (!image.headers.get("cache-control")?.includes("no-store")) {
    throw new Error("Glyph image must not be cached.");
  }
  if (!image.ok) {
    throw new Error(`Published image URL returned ${image.status}.`);
  }
  console.log("[1/5] PASS: API catalog, detail, and public image are visible");

  const pagePath = `/characters/${encodeURIComponent(fixture.character)}`;
  const detailPath = `/glyphs/${fixture.glyphId}`;
  const [catalogPage, detailPage] = await Promise.all([
    fetch(`${webOrigin}${pagePath}`),
    fetch(`${webOrigin}${detailPath}`),
  ]);
  const [catalogHtml, detailHtml] = await Promise.all([
    catalogPage.text(),
    detailPage.text(),
  ]);
  if (
    !catalogPage.ok ||
    !detailPage.ok ||
    !catalogHtml.includes(fixture.glyphId) ||
    !detailHtml.includes(fixture.glyphId)
  ) {
    throw new Error("Web pages did not render the published fixture.");
  }
  console.log("[2/5] PASS: Web catalog tag was primed with published content");
}

async function authenticateAdmin() {
  const session = await expectJson(
    "/admin/session",
    {
      body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      headers: { "content-type": "application/json" },
      method: "POST",
    },
    201,
  );
  fixture.adminAccessToken = session.accessToken;
}

async function injectFailedUnpublish() {
  const startedAt = performance.now();
  const response = await fetch(
    `${apiBase}/admin/content/glyphs/${fixture.glyphId}/unpublish`,
    {
      body: JSON.stringify({ reason: "Local unpublish boundary verification" }),
      headers: {
        authorization: `Bearer ${fixture.adminAccessToken}`,
        "content-type": "application/json",
      },
      method: "POST",
    },
  );
  const errorBody = await response.text();
  if (response.status !== 500) {
    throw new Error(
      `Injected unpublish returned ${response.status}: ${errorBody.slice(0, 300)}`,
    );
  }
  if (errorBody.includes("Public catalog cache invalidation failed")) {
    throw new Error(
      "Admin response exposed the internal invalidation failure.",
    );
  }
  fixture.unpublishedAt = performance.now();
  fixture.unpublishRequestMs = Math.round(fixture.unpublishedAt - startedAt);

  const [glyph, auditCount] = await Promise.all([
    prisma.glyph.findUnique({
      where: { id: fixture.glyphId },
      select: { contentStatus: true },
    }),
    prisma.contentAudit.count({
      where: {
        action: "UNPUBLISH_GLYPH",
        entityId: fixture.glyphId,
        entityType: "Glyph",
      },
    }),
  ]);
  if (glyph?.contentStatus !== "ARCHIVED" || auditCount !== 1) {
    throw new Error(
      `Failed invalidation left status=${glyph?.contentStatus ?? "missing"}, audits=${auditCount}.`,
    );
  }

  const characterPath = `/characters/${encodeURIComponent(fixture.character)}/glyphs`;
  const catalog = await expectJson(characterPath, undefined, 200);
  if (catalog.glyphs.some((glyphItem) => glyphItem.id === fixture.glyphId)) {
    throw new Error("Archived fixture remained visible in the API catalog.");
  }
  await expectJson(`/glyphs/${fixture.glyphId}`, undefined, 404);
  await waitFor(
    async () => (await fetch(fixture.publicImageUrl)).status === 404,
    "the public image deletion after injected invalidation failure",
    10_000,
  );
  console.log(
    `[3/5] PASS: injected 503 returned a sanitized 500 after archive, audit, and object deletion in ${fixture.unpublishRequestMs}ms`,
  );
}

async function verifyStaleWebAndRetry() {
  const pagePath = `/characters/${encodeURIComponent(fixture.character)}`;
  const detailPath = `/glyphs/${fixture.glyphId}`;
  const [catalogPage, detailPage] = await Promise.all([
    fetch(`${webOrigin}${pagePath}`),
    fetch(`${webOrigin}${detailPath}`),
  ]);
  const [catalogHtml, detailHtml] = await Promise.all([
    catalogPage.text(),
    detailPage.text(),
  ]);
  if (
    !catalogPage.ok ||
    !detailPage.ok ||
    !catalogHtml.includes(fixture.glyphId) ||
    !detailHtml.includes(fixture.glyphId)
  ) {
    throw new Error(
      "Injected invalidation failure did not preserve stale Web data.",
    );
  }

  const result = await expectJson(
    `/admin/content/glyphs/${fixture.glyphId}/unpublish`,
    {
      body: JSON.stringify({ reason: "Local idempotent retry verification" }),
      headers: {
        authorization: `Bearer ${fixture.adminAccessToken}`,
        "content-type": "application/json",
      },
      method: "POST",
    },
    201,
  );
  if (result.status !== "ARCHIVED") {
    throw new Error("Idempotent retry did not return ARCHIVED.");
  }
  const auditCount = await prisma.contentAudit.count({
    where: {
      action: "UNPUBLISH_GLYPH",
      entityId: fixture.glyphId,
      entityType: "Glyph",
    },
  });
  if (auditCount !== 1 || invalidationRequests !== 2) {
    throw new Error(
      `Retry produced audits=${auditCount}, invalidations=${invalidationRequests}.`,
    );
  }
  console.log(
    "[4/5] PASS: stale Web cache was reproduced; repeated unpublish retried invalidation with one audit",
  );
}

async function verifyUnpublishedSurfaces() {
  const characterPath = `/characters/${encodeURIComponent(fixture.character)}/glyphs`;
  const catalog = await expectJson(characterPath, undefined, 200);
  if (catalog.glyphs.some((glyph) => glyph.id === fixture.glyphId)) {
    throw new Error("Archived fixture remained visible in the API catalog.");
  }
  await expectJson(`/glyphs/${fixture.glyphId}`, undefined, 404);

  const pagePath = `/characters/${encodeURIComponent(fixture.character)}`;
  await waitFor(
    async () => {
      const response = await fetch(`${webOrigin}${pagePath}`);
      return response.ok && !(await response.text()).includes(fixture.glyphId);
    },
    "the invalidated Web catalog response",
    10_000,
  );
  await waitFor(
    async () => {
      const response = await fetch(`${webOrigin}/glyphs/${fixture.glyphId}`);
      return response.status === 404;
    },
    "the invalidated Web detail response",
    10_000,
  );
  await waitFor(
    async () => {
      const response = await fetch(fixture.publicImageUrl);
      return response.status === 404;
    },
    "the deleted public image URL",
    10_000,
  );

  const totalMs = Math.round(performance.now() - fixture.unpublishedAt);
  console.log(
    `[5/5] PASS: API, Web tag cache, and old public image URL were invalid in ${totalMs}ms`,
  );
  console.log("=== Summary: 5/5 PASS (local origin; CDN not in scope) ===");
}

async function stopChildren() {
  const running = children.filter((child) => child.exitCode === null);
  for (const child of running) child.kill("SIGTERM");
  await Promise.all(
    running.map(
      (child) =>
        new Promise((resolve) => {
          child.once("exit", resolve);
          setTimeout(resolve, 5_000).unref();
        }),
    ),
  );
  for (const child of running) {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
}

async function cleanup() {
  if (invalidationProxy) {
    await new Promise((resolve) => invalidationProxy.close(resolve));
    invalidationProxy = undefined;
  }
  await stopChildren();
  if (fixture.objectKey) {
    await s3.send(
      new DeleteObjectCommand({
        Bucket: privateBucket,
        Key: fixture.objectKey,
      }),
    );
  }
  if (fixture.glyphId) {
    await prisma.contentAudit.deleteMany({
      where: { entityId: fixture.glyphId, entityType: "Glyph" },
    });
    await prisma.glyph.deleteMany({ where: { id: fixture.glyphId } });
  }
  if (fixture.sourceId) {
    await prisma.sourceAsset.deleteMany({ where: { id: fixture.sourceId } });
  }
  if (fixture.rightsId) {
    await prisma.rightsRecord.deleteMany({ where: { id: fixture.rightsId } });
  }
  if (fixture.editionId) {
    await prisma.workEdition.deleteMany({ where: { id: fixture.editionId } });
  }
  if (fixture.workId) {
    await prisma.work.deleteMany({ where: { id: fixture.workId } });
  }
  if (fixture.calligrapherId) {
    await prisma.calligrapher.deleteMany({
      where: { id: fixture.calligrapherId },
    });
  }
  if (fixture.characterId) {
    await prisma.character.deleteMany({ where: { id: fixture.characterId } });
  }
  await prisma.$disconnect();
  s3.destroy();
}

async function main() {
  await Promise.all(
    [3001, 3100, 3102].map((port) => assertPortAvailable(port)),
  );
  await runCompose(["up", "-d", "--wait"]);
  await run(pnpmExecutable, [
    ...pnpmPrefix,
    "--filter",
    "@calligraphy/api",
    "exec",
    "prisma",
    "migrate",
    "deploy",
    "--config",
    "prisma.config.ts",
  ]);

  const apiEnvironment = {
    ...process.env,
    ADMIN_ACCOUNTS_JSON: encodedAdminAccounts(),
    API_BASE_URL: apiOrigin,
    API_PORT: "3001",
    NODE_ENV: "development",
    WEB_CACHE_INVALIDATION_TOKEN: cacheToken,
    WEB_CACHE_INVALIDATION_URL: `${invalidationProxyOrigin}/api/internal/catalog-cache`,
  };
  const webEnvironment = {
    ...process.env,
    API_BASE_URL: apiOrigin,
    HOSTNAME: "127.0.0.1",
    NODE_ENV: "production",
    PORT: "3100",
    PUBLIC_WEB_URL: webOrigin,
    WEB_CACHE_INVALIDATION_TOKEN: cacheToken,
  };
  start(process.execPath, ["apps/api/dist/main.js"], apiEnvironment, true);
  await waitFor(
    async () => (await fetch(`${apiBase}/health`)).ok,
    "API health",
  );
  start(
    process.execPath,
    ["apps/web/e2e/start-production-web.mjs"],
    webEnvironment,
    true,
  );
  await waitFor(async () => (await fetch(webOrigin)).ok, "Web health", 60_000);
  await startInvalidationProxy();

  await createFixture();
  if (process.env.CI_GLYPH_STORAGE_AUDIT === "1") {
    await run(process.execPath, [
      ...pnpmPrefix,
      "--filter",
      "@calligraphy/api",
      "exec",
      "tsx",
      "scripts/audit-glyph-storage.mjs",
    ]);
  }
  await authenticateAdmin();
  await reviewPrivateCrop();
  await verifyPublishedSurfaces();
  await injectFailedUnpublish();
  await verifyStaleWebAndRetry();
  await verifyUnpublishedSurfaces();
}

let failure;
try {
  await main();
} catch (error) {
  failure = error;
}
try {
  await cleanup();
} catch (cleanupError) {
  if (failure) console.error("Content unpublish fixture cleanup also failed.");
  else failure = cleanupError;
}
if (failure) throw failure;
