import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PrismaService } from "../src/database/prisma.service.js";
import {
  PrismaCatalogRepository,
  masterImageKey,
} from "../src/catalog/prisma-catalog.repository.js";
import { PrismaPracticeRepository } from "../src/practice/prisma-practice.repository.js";
import { GlyphImageController } from "../src/catalog/glyph-image.controller.js";
import { createHash } from "node:crypto";
import { NotFoundException } from "@nestjs/common";

const glyphRecord = {
  assets: [
    {
      height: 500,
      id: "asset-id",
      kind: "GLYPH_CROP",
      objectKey: "public/glyph.webp",
      width: 500,
    },
  ],
  authenticityGrade: "B_RUBBING_OR_AUTHORIZED_EDITION",
  bboxHeight: 500,
  bboxWidth: 500,
  bboxX: 120,
  bboxY: 240,
  beginnerWeight: 80,
  character: { value: "永" },
  id: "3fe537fd-6601-43f0-a31d-781bd5bde945",
  imageQuality: 90,
  publishedAt: new Date("2026-07-18T00:00:00.000Z"),
  scriptStyle: "REGULAR",
  sourceAsset: {
    height: 3000,
    objectKey: "private/source-original.jpg",
    pageLabel: "第 3 页",
    width: 2000,
    edition: {
      holdingInstitution: "示例收藏机构",
      id: "edition-id",
      name: "核验版本",
      sourceUrl: "https://source.example/edition",
      work: {
        calligrapher: { dynasty: "唐", id: "calligrapher-id", name: "书家" },
        id: "work-id",
        title: "碑帖",
      },
    },
    rightsRecord: {
      attributionText: "来源署名",
      licenseName: "授权展示",
      maxPublicWidth: 300,
      sourceName: "权利来源",
      sourceUrl: "https://source.example/rights",
    },
  },
};

describe("PrismaCatalogRepository", () => {
  it("ranks only permitted same-source neighbors and never returns private paths", async () => {
    const neighbor = (i: number) => ({
      ...glyphRecord,
      id: String(i),
      bboxX: 120 + i * 30,
      bboxWidth: 100,
      bboxHeight: 100,
      assets: [
        {
          ...glyphRecord.assets[0],
          width: 100,
          objectKey: `content/glyphs/${i}/glyph.webp`,
        },
      ],
    });
    const rows = [
      { ...neighbor(0), assets: [{ ...neighbor(0).assets[0], width: 301 }] },
      {
        ...neighbor(0),
        assets: [
          { ...neighbor(0).assets[0], objectKey: "private/hidden.webp" },
        ],
      },
      { ...neighbor(0), authenticityGrade: "C_MODERN_COPY" },
      { ...neighbor(0), scriptStyle: "CURSIVE" },
      { ...neighbor(0), bboxY: -1 },
      ...[7, 5, 4, 1, 2, 3, 6].map(neighbor),
    ];
    const repo = new PrismaCatalogRepository({
      glyph: {
        findFirst: async ({ select }: { select: unknown }) => {
          const nested = JSON.stringify(select);
          assert.match(nested, /"contentStatus":"PUBLISHED"/);
          assert.match(nested, /CLEARED_PUBLIC/);
          return {
            ...glyphRecord,
            bboxWidth: 100,
            bboxHeight: 100,
            sourceAsset: { ...glyphRecord.sourceAsset, glyphs: rows },
          };
        },
      },
    } as never);
    const detail = await repo.findPublishedGlyphById(glyphRecord.id);
    assert.deepEqual(
      detail?.sourceContext.nearby?.map((g) => g.id),
      ["1", "2", "3", "4", "5", "6"],
    );
    assert.ok(!JSON.stringify(detail).includes("private/"));
  });
  it("removes malformed legacy copy credits from results, filters and detail", async () => {
    const copy = {
      ...glyphRecord,
      authenticityGrade: "C_MODERN_COPY",
      sourceAsset: {
        ...glyphRecord.sourceAsset,
        rightsRecord: {
          ...glyphRecord.sourceAsset.rightsRecord,
          attributionText: "临摹者：测试署名",
          licenseName: "   ",
        },
      },
    };
    const repo = new PrismaCatalogRepository({
      character: { findFirst: async () => ({ id: "char", value: "永" }) },
      glyph: { findMany: async () => [copy], findFirst: async () => copy },
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
    } as never);
    const result = await repo.findPublishedGlyphsByCharacter("永", {});
    assert.deepEqual(result.glyphs, []);
    assert.deepEqual(result.facets, {
      calligraphers: [],
      works: [],
      scriptStyles: [],
    });
    assert.equal(await repo.findPublishedGlyphById(copy.id), null);
    copy.sourceAsset.rightsRecord.licenseName = "测试许可";
    assert.equal(
      (await repo.findPublishedGlyphsByCharacter("永", {})).glyphs.length,
      1,
    );
  });

  it("requires a public observed form and refuses ambiguous character mappings", async () => {
    const matches = [
      { id: "one", value: "發" },
      { id: "two", value: "髮" },
    ];
    const repository = new PrismaCatalogRepository({
      character: {
        findFirst: async ({
          where,
        }: {
          where: { value: string; glyphs: { some: { contentStatus: string } } };
        }) => {
          assert.equal(where.value, "发");
          assert.equal(where.glyphs.some.contentStatus, "PUBLISHED");
          return null;
        },
        findMany: async ({
          where,
          take,
        }: {
          where: {
            variants: unknown;
            glyphs: {
              some: { observedCharacter: string; sourceAsset: unknown };
            };
          };
          take: number;
        }) => {
          assert.equal(take, 2);
          assert.deepEqual(where.variants, { some: { value: "发" } });
          assert.equal(where.glyphs.some.observedCharacter, "发");
          assert.match(
            JSON.stringify(where.glyphs.some.sourceAsset),
            /CLEARED_PUBLIC/,
          );
          return matches;
        },
      },
    } as never);
    for (const count of [2, 0]) {
      matches.length = count;
      const result = await repository.findPublishedGlyphsByCharacter("发", {});
      assert.equal(result.canonicalCharacter, null);
      assert.deepEqual(result.glyphs, []);
    }
  });

  it("uses one published canonical character for lookup, practice and a repeat without rewriting the input", async () => {
    const canonical = { id: "canonical", value: "書" };
    const confirmedCharacter = { id: "input", value: "书" };
    const row = {
      attempts: [],
      character: canonical,
      createdAt: new Date(),
      id: "session",
      selectedGlyph: master(),
    };
    const prisma = {
      character: {
        findFirst: async () => null,
        findMany: async () => [canonical],
      },
      userArtwork: { findFirst: async () => ({ confirmedCharacter }) },
      glyph: {
        findMany: async ({ where }: { where: { characterId: string } }) => {
          assert.equal(where.characterId, canonical.id);
          return [];
        },
        findFirst: async ({ where }: { where: { characterId: string } }) => {
          assert.equal(where.characterId, canonical.id);
          return { id: "glyph" };
        },
      },
      $queryRaw: async () => [],
      $transaction(
        this: object,
        tasks: Promise<unknown>[] | ((tx: object) => unknown),
      ) {
        return typeof tasks === "function" ? tasks(this) : Promise.all(tasks);
      },
      shareLink: { updateMany: async () => ({ count: 0 }) },
      practiceSession: {
        create: async ({ data }: { data: { characterId: string } }) => {
          assert.equal(data.characterId, canonical.id);
          return row;
        },
        findFirst: async () => ({
          characterId: canonical.id,
          selectedGlyphId: "glyph",
          _count: { attempts: 1 },
        }),
        update: async () => row,
      },
    };
    const catalog = await new PrismaCatalogRepository(
      prisma as never,
    ).findPublishedGlyphsByCharacter("书", {});
    assert.equal(catalog.query, "书");
    assert.equal(catalog.canonicalCharacter, "書");
    const repo = new PrismaPracticeRepository(prisma as never);
    assert.equal(
      (await repo.createPractice("user", "artwork", "glyph"))?.character,
      "書",
    );
    assert.equal(
      (await repo.addAttempt("user", "session", "second", "glyph"))?.character,
      "書",
    );
    prisma.character.findMany = async () => [{ id: "other", value: "別" }];
    assert.equal(
      await repo.addAttempt("user", "session", "third", "glyph"),
      null,
    );
  });

  it("orders by provenance before teaching weight, clarity and stable identifier", async () => {
    const queries: Array<{ orderBy?: unknown }> = [];
    const repo = new PrismaCatalogRepository({
      character: { findFirst: async () => ({ id: "char", value: "永" }) },
      glyph: {
        findMany: async (query: { orderBy?: unknown }) => {
          queries.push(query);
          return [];
        },
      },
      $transaction: (tasks: Promise<unknown>[]) => Promise.all(tasks),
    } as never);
    await repo.findPublishedGlyphsByCharacter("永", { scriptStyle: "REGULAR" });
    assert.deepEqual(queries[0]?.orderBy, [
      { authenticityGrade: "asc" },
      { beginnerWeight: "desc" },
      { imageQuality: "desc" },
      { id: "asc" },
    ]);
  });

  const now = new Date("2026-07-19T00:00:00Z");
  function master(): Parameters<typeof masterImageKey>[0] {
    const crop = {
      checksum: "a".repeat(64),
      height: 500,
      width: 500,
      kind: "GLYPH_CROP" as const,
      objectKey: "oversized",
      id: "crop",
    };
    return {
      id: glyphRecord.id,
      contentStatus: "PUBLISHED",
      authenticityGrade: "A_ORIGINAL",
      assets: [
        crop,
        {
          ...crop,
          kind: "THUMBNAIL",
          id: "small",
          width: 300,
          height: 300,
          objectKey: "small.webp",
        },
      ],
      sourceAsset: {
        rightsRecord: {
          status: "CLEARED_PUBLIC",
          attributionText: null,
          licenseName: null,
          validFrom: now,
          validUntil: null,
          maxPublicWidth: 300,
        },
        edition: {
          isActive: true,
          work: {
            title: "test",
            isActive: true,
            calligrapher: { name: "test", isActive: true },
          },
        },
      },
    };
  }

  it("checks rights before and after private reads, including checksum drift", async () => {
    const glyph = master();
    const crop = glyph.assets[0]!;
    const bytes = Buffer.from("fixture");
    crop.objectKey = `content/glyphs/${glyph.id}/glyph.webp`;
    crop.checksum = createHash("sha256").update(bytes).digest("hex");
    const rights = glyph.sourceAsset.rightsRecord;
    rights.validFrom = null;
    let reads = 0;
    let revoke = false;
    const controller = new GlyphImageController(
      { glyph: { findUnique: async () => glyph } } as never,
      {
        readPrivateObject: async (key: string) => {
          reads++;
          assert.equal(key, crop.objectKey);
          if (revoke) glyph.contentStatus = "ARCHIVED";
          return bytes;
        },
      } as never,
    );
    const read = () => controller.image(glyph.id, "glyph.webp");
    await assert.rejects(
      controller.image(glyph.id, "source.webp"),
      NotFoundException,
    );
    await assert.rejects(read, NotFoundException);
    rights.maxPublicWidth = 500;
    glyph.contentStatus = "NEEDS_REVIEW";
    await assert.rejects(read, NotFoundException);
    assert.equal(reads, 0);
    glyph.contentStatus = "PUBLISHED";
    assert.equal((await read()).getHeaders().type, "image/webp");
    revoke = true;
    await assert.rejects(read, NotFoundException);
    revoke = false;
    glyph.contentStatus = "PUBLISHED";
    crop.checksum = "b".repeat(64);
    await assert.rejects(read, NotFoundException);
  });

  it("selects a permitted thumbnail at the exact width limit for catalog and practice", async () => {
    const glyph = master();
    assert.equal(masterImageKey(glyph, now), "small.webp");
    const repo = new PrismaCatalogRepository({
      glyph: {
        findFirst: async () => ({ ...glyphRecord, assets: glyph.assets }),
      },
    } as never);
    const detail = await repo.findPublishedGlyphById(glyph.id);
    assert.equal(detail?.image?.kind, "THUMBNAIL");
    assert.equal(detail?.image?.width, 300);
    glyph.sourceAsset.rightsRecord.maxPublicWidth = 299;
    assert.equal(masterImageKey(glyph, now), null);
    glyph.sourceAsset.rightsRecord.maxPublicWidth = null;
    assert.equal(masterImageKey(glyph, now), "oversized");
  });

  it("rechecks publication, lineage and both boundaries of the rights window", () => {
    const glyph = master();
    const { rightsRecord: rights, edition } = glyph.sourceAsset;
    assert.equal(masterImageKey(glyph, new Date(now.getTime() - 1)), null);
    rights.validUntil = now;
    assert.equal(masterImageKey(glyph, now), null);
    rights.validUntil = null;
    for (const target of [edition, edition.work, edition.work.calligrapher]) {
      target.isActive = false;
      assert.equal(masterImageKey(glyph, now), null);
      target.isActive = true;
    }
    glyph.authenticityGrade = "D_AI_GENERATED";
    assert.equal(masterImageKey(glyph, now), null);
    glyph.authenticityGrade = "A_ORIGINAL";
    glyph.contentStatus = "DRAFT";
    assert.equal(masterImageKey(glyph, now), null);
  });

  it("withholds historical copy images without named credit and a license", () => {
    const glyph = master();
    glyph.authenticityGrade = "C_MODERN_COPY";
    const rights = glyph.sourceAsset.rightsRecord;
    rights.licenseName = "授权展示";
    for (const credit of [
      null,
      "馆藏",
      "临摹者：",
      "临摹者：  ",
      "临摹者：；来源说明",
    ]) {
      rights.attributionText = credit;
      assert.equal(masterImageKey(glyph, now), null);
    }
    rights.attributionText = "临摹者：测试署名";
    assert.equal(masterImageKey(glyph, now), "small.webp");
    rights.licenseName = null;
    assert.equal(masterImageKey(glyph, now), null);
  });

  it("keeps withdrawn practice history without reissuing any master image key", async () => {
    const selectedGlyph = master();
    selectedGlyph.sourceAsset.rightsRecord.validFrom = null;
    selectedGlyph.sourceAsset.rightsRecord.validUntil = new Date(0);
    const repository = new PrismaPracticeRepository({
      practiceSession: {
        findMany: async () => [
          {
            attempts: [],
            id: "session",
            character: { value: "永" },
            createdAt: now,
            selectedGlyph,
          },
        ],
      },
    } as never);
    const rows = await repository.listPractices("owner");
    assert.equal(rows[0]?.id, "session");
    assert.equal(rows[0]?.master.imageObjectKey, null);
  });

  it("never exposes a crop wider than the rights limit or the private source key", async () => {
    let capturedWhere: unknown = null;
    const prisma = {
      glyph: {
        findFirst: (input: { where: unknown }) => {
          capturedWhere = input.where;
          return Promise.resolve(glyphRecord);
        },
      },
    } as unknown as PrismaService;
    const repository = new PrismaCatalogRepository(prisma);

    const detail = await repository.findPublishedGlyphById(
      "3fe537fd-6601-43f0-a31d-781bd5bde945",
    );

    assert.equal(detail?.image, null);
    assert.equal(detail?.sourceContext.pageLabel, "第 3 页");
    assert.equal(
      JSON.stringify(detail).includes("private/source-original"),
      false,
    );
    assert.match(JSON.stringify(capturedWhere), /validFrom/);
    assert.match(JSON.stringify(capturedWhere), /validUntil/);
    assert.match(JSON.stringify(capturedWhere), /isActive/);
    assert.match(JSON.stringify(capturedWhere), /calligrapher/);
  });
});
