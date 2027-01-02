// Run in its own process: TLS trust is scoped to this local test certificate.
import "reflect-metadata";
import { CatalogRequest } from "../../mobile/src/catalog-request.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { setDefaultCACertificates } from "node:tls";
import { Test } from "@nestjs/testing";
import sharp from "sharp";
import { CatalogController } from "../src/catalog/catalog.controller.js";
import { CatalogService } from "../src/catalog/catalog.service.js";
import { CATALOG_REPOSITORY } from "../src/catalog/catalog.repository.js";
import { PrismaCatalogRepository } from "../src/catalog/prisma-catalog.repository.js";
import { GlyphImageController } from "../src/catalog/glyph-image.controller.js";
import { PrismaService } from "../src/database/prisma.service.js";
import { PrismaContentAdminRepository } from "../src/admin/prisma-content-admin.repository.js";
import { OBJECT_STORAGE } from "../src/upload/object-storage.js";
import {
  catalogPage,
  readPublicCatalog,
  readPublicImage,
  readPublicPair,
} from "../../mobile/src/public-catalog.ts";

const win = "C:/Program Files/Git/usr/bin/openssl.exe";
const pem = execFileSync(
  existsSync(win) ? win : "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "1",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=IP:127.0.0.1",
    "-keyout",
    "-",
    "-out",
    "-",
  ],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
const cert = pem.slice(pem.indexOf("-----BEGIN CERTIFICATE"));
setDefaultCACertificates([cert]);
const data = await sharp({
  create: { width: 32, height: 32, channels: 3, background: "white" },
})
  .webp()
  .toBuffer();
const checksum = createHash("sha256").update(data).digest("hex");
const rows = Array.from({ length: 6 }, (_, i) => {
  const id = "00000000-0000-4000-8000-00000000000" + i;
  return {
    id,
    scriptStyle: [
      "REGULAR",
      "RUNNING",
      "CURSIVE",
      "CLERICAL",
      "SEAL",
      "RUNNING",
    ][i],
    contentStatus: "PUBLISHED",
    authenticityGrade: "A_ORIGINAL",
    imageQuality: 90,
    beginnerWeight: 50,
    assets: [
      {
        id,
        checksum,
        width: 32,
        height: 32,
        kind: "GLYPH_CROP",
        objectKey: "content/glyphs/" + id + "/glyph.webp",
      },
    ],
    sourceAsset: {
      edition: {
        isActive: true,
        id,
        name: "测试版本",
        work: {
          isActive: true,
          id,
          title: "测试帖" + i,
          calligrapher: {
            isActive: true,
            id,
            name: "测试书家" + i,
            dynasty: "测试",
          },
        },
      },
      rightsRecord: {
        status: "CLEARED_PUBLIC",
        maxPublicWidth: 32,
        validFrom: null,
        validUntil: null,
        sourceName: "测试馆",
        licenseName: "测试授权",
        attributionText: "仅用于联调",
      },
    },
  };
});
let reads = 0;
const arrival = Promise.withResolvers<void>();
const release = Promise.withResolvers<void>();
const db = {
  character: {
    findFirst: async ({ where }) => {
      return where.value === "水" ? { value: "水", id: "water" } : null;
    },
    findMany: async () => [],
  },
  glyph: {
    findMany: async ({ where }) =>
      rows.filter(
        (row) =>
          row.contentStatus === "PUBLISHED" &&
          (!where.scriptStyle || where.scriptStyle === row.scriptStyle),
      ),
    findUnique: async ({ where }) => rows.find((r) => r.id === where.id),
  },
  $transaction: async (jobs) => Promise.all(jobs),
};
async function seedDisposableCatalog() {
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.DATABASE_URL !==
      "postgresql://calligraphy:calligraphy@127.0.0.1:15432/android_catalog_test"
  )
    throw Error("Only the disposable CI catalog may receive test fixtures");
  const client = new PrismaService();
  try {
    assert.equal(await client.work.count(), 0);
    const repo = new PrismaContentAdminRepository(client);
    const rights = await client.rightsRecord.create({
      data: {
        sourceName: "Test only",
        licenseName: "Fixture",
        status: "CLEARED_PUBLIC",
        allowCommercial: false,
        maxPublicWidth: 32,
      },
    });
    for (const [index, row] of rows.entries()) {
      const author = await client.calligrapher.create({
        data: { dynasty: "Test", name: "Fixture " + index },
      });
      const work = await repo.createWork("fixture", {
        title: "Test " + index,
        dynasty: "Test",
        description: null,
        calligrapherId: author.id,
        scriptStyle: row.scriptStyle,
      });
      assert.ok(work);
      const edition = await client.workEdition.create({
        data: { workId: work.id, name: "Test" },
      });
      const source = await client.sourceAsset.create({
        data: {
          editionId: edition.id,
          rightsRecordId: rights.id,
          height: 32,
          width: 32,
          mimeType: "image/jpeg",
          objectKey: "test/" + index + ".jpg",
          checksumSha256: createHash("sha256").update(row.id).digest("hex"),
        },
      });
      const job = await repo.createGlyph("fixture", {
        sourceAssetId: source.id,
        character: "水",
        observedCharacter: "水",
        unicodeCodePoint: "U+6C34",
        variantType: null,
        labelCandidates: ["水"],
        segmentationCandidateId: null,
        transcription: null,
        authenticityGrade: "A_ORIGINAL",
        bboxX: 0,
        bboxY: 0,
        bboxWidth: 32,
        bboxHeight: 32,
        beginnerWeight: 90 - index,
        imageQuality: 90,
      });
      assert.ok(job);
      const glyph = await client.glyph.findUniqueOrThrow({
        where: { id: job.glyphId },
      });
      assert.equal(glyph.scriptStyle, row.scriptStyle);
      assert.equal(glyph.contentStatus, "PROCESSING");
      row.id = job.glyphId;
      const key = "content/glyphs/" + row.id + "/glyph.webp";
      row.assets[0].objectKey = key;
      await client.glyphAsset.create({
        data: {
          glyphId: row.id,
          checksum,
          height: 32,
          width: 32,
          kind: "GLYPH_CROP",
          mimeType: "image/webp",
          objectKey: key,
        },
      });
      // Synthetic published rows exist only in this disposable database.
      await client.glyph.update({
        where: { id: row.id },
        data: { contentStatus: "PUBLISHED", publishedAt: new Date() },
      });
    }
    return client;
  } catch (error) {
    await client.$disconnect();
    throw error;
  }
}
const postgres = process.argv.includes("--postgres")
  ? await seedDisposableCatalog()
  : null;
const mod = await Test.createTestingModule({
  controllers: [CatalogController, GlyphImageController],
  providers: [
    CatalogService,
    { provide: CATALOG_REPOSITORY, useClass: PrismaCatalogRepository },
    { provide: PrismaService, useValue: postgres ?? db },
    {
      provide: OBJECT_STORAGE,
      useValue: {
        readPrivateObject: async () => {
          reads++;
          return data;
        },
      },
    },
  ],
}).compile();
const app = mod.createNestApplication({ httpsOptions: { key: pem, cert } });
const calls = [];
app.use((req, res, next) => {
  calls.push([
    req.method,
    req.url,
    req.headers.authorization,
    req.headers.cookie,
    req.headers["content-length"],
    req.headers["transfer-encoding"],
  ]);
  if (req.url === "/api/v1/characters/%E9%9B%A8/glyphs") {
    arrival.resolve();
    void release.promise.then(() => next());
  } else next();
});
app.setGlobalPrefix("api/v1");
try {
  await app.listen(0, "127.0.0.1");
  const origin = await app.getUrl();
  process.env.API_BASE_URL = origin;
  const base = origin + "/api/v1";
  const signal = AbortSignal.timeout(10000);
  const result = await readPublicCatalog(base, "水", signal, fetch);
  assert.equal(result.items.length, 6);
  assert.deepEqual(
    result.items.map((item) => item.style),
    ["楷书", "行书", "草书", "隶书", "篆书", "行书"],
  );
  const first = catalogPage(result.items, 0),
    last = catalogPage(result.items, 1);
  assert.equal(first.hasNext, true);
  const running = catalogPage(result.items, 0, "行书");
  assert.equal(running.choices.length, 5);
  assert.equal(running.count, 2);
  assert.equal(running.hasNext, false);
  assert.deepEqual(
    running.rows.map((row) => row.id),
    [rows[1].id, rows[5].id],
  );
  assert.equal(last.hasNext, false);
  assert.deepEqual(
    [...first.rows, ...last.rows].map((x) => x.id),
    rows.map((x) => x.id),
  );
  assert.equal(calls.length, 1);
  const item = last.rows[0];
  const uri = await readPublicImage(base, item, signal, fetch);
  assert.equal(uri, "data:image/webp;base64," + data.toString("base64"));
  const ids = [first.rows[0].id, item.id] as const;
  const pair = await readPublicPair(base, result.items, ids, signal, fetch);
  assert.equal(pair[1].uri, uri);
  assert.match(pair[0].label, /楷书/);
  assert.match(pair[1].label, /行书/);
  for (const glyph of pair) assert.match(glyph.attribution, /测试授权|Fixture/);
  if (postgres)
    await postgres.glyph.update({
      where: { id: item.id },
      data: { contentStatus: "ARCHIVED" },
    });
  else rows[5].contentStatus = "ARCHIVED";
  await assert.rejects(
    readPublicImage(base, item, signal, fetch),
    /Image unavailable/,
  );
  await assert.rejects(
    readPublicPair(base, result.items, ids, signal, fetch),
    /Image unavailable/,
  );
  assert.equal(reads, 4);
  const filtered = await fetch(
    base + "/characters/%E6%B0%B4/glyphs?scriptStyle=RUNNING",
    { signal },
  );
  assert.equal(filtered.status, 200);
  const snapshot = await filtered.json();
  assert.deepEqual(
    snapshot.glyphs.map((row) => row.id),
    [rows[1].id],
  );
  assert.equal(snapshot.facets.scriptStyles.length, 5);
  assert.deepEqual(
    (await readPublicCatalog(base, "山", signal, fetch)).items,
    [],
  );
  const path = "/api/v1/" + rows[5].assets[0].objectKey;
  const leftPath = "/api/v1/" + rows[0].assets[0].objectKey;
  const request = new CatalogRequest();
  const events: string[] = [];
  const search = (char: string) =>
    request.run(
      (s) => readPublicCatalog(base, char, s, fetch),
      (r) => events.push(r.canonical ?? "empty"),
      () => events.push("error"),
      () => events.push("done"),
      5000,
    );
  const slow = search("雨");
  await Promise.race([
    arrival.promise,
    slow.then(() => {
      throw Error("Slow request did not reach server");
    }),
  ]);
  const next = search("水");
  await slow;
  release.resolve();
  await next;
  assert.deepEqual(events, ["水", "done"]);
  assert.deepEqual(
    calls,
    [
      "/api/v1/characters/%E6%B0%B4/glyphs",
      path,
      leftPath,
      path,
      path,
      leftPath,
      path,
      "/api/v1/characters/%E6%B0%B4/glyphs?scriptStyle=RUNNING",
      "/api/v1/characters/%E5%B1%B1/glyphs",
      "/api/v1/characters/%E9%9B%A8/glyphs",
      "/api/v1/characters/%E6%B0%B4/glyphs",
    ].map((p) => ["GET", p, undefined, undefined, undefined, undefined]),
  );
  console.log(
    "PASS: local TLS / Nest + mobile; 5 scripts, 6 entries, 2 pages, cross-page pair, WebP, withdrawal, server filter, empty result, slow query cancellation, 11 anonymous GETs",
    postgres ? "PostgreSQL" : "memory",
  );
} finally {
  release.resolve();
  await app.close();
}
