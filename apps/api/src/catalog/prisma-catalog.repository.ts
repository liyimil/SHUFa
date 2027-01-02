import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { CatalogRepository } from "./catalog.repository.js";
import { hasCopyCredit } from "./copy-credit.js";
import type {
  CatalogFacets,
  CatalogStyle,
  CatalogFilters,
  CharacterGlyphResult,
  GlyphImage,
  PublishedGlyph,
  PublishedGlyphDetail,
} from "./catalog.types.js";

const publicAssets = {
  where: { kind: { in: ["GLYPH_CROP", "THUMBNAIL"] } },
  orderBy: [{ kind: "asc" }, { width: "desc" }, { id: "asc" }],
  select: {
    height: true,
    id: true,
    kind: true,
    objectKey: true,
    width: true,
  },
} satisfies Prisma.GlyphSelect["assets"];

export const masterSelect = {
  assets: {
    ...publicAssets,
    select: { ...publicAssets.select, checksum: true },
  },
  id: true,
  contentStatus: true,
  authenticityGrade: true,
  sourceAsset: {
    select: {
      rightsRecord: {
        select: {
          attributionText: true,
          licenseName: true,
          status: true,
          validFrom: true,
          validUntil: true,
          maxPublicWidth: true,
        },
      },
      edition: {
        select: {
          isActive: true,
          work: {
            select: {
              isActive: true,
              calligrapher: { select: { name: true, isActive: true } },
              title: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.GlyphSelect;

type MasterRow = Prisma.GlyphGetPayload<{ select: typeof masterSelect }>;

export function hasRequiredCredit(glyph: {
  authenticityGrade: MasterRow["authenticityGrade"];
  sourceAsset: { rightsRecord: Parameters<typeof hasCopyCredit>[0] };
}) {
  return (
    glyph.authenticityGrade !== "C_MODERN_COPY" ||
    hasCopyCredit(glyph.sourceAsset.rightsRecord)
  );
}

function publicAsset<T extends Omit<MasterRow["assets"][number], "checksum">>(
  assets: T[],
  maximumWidth: number | null,
) {
  return assets.find(
    (asset) =>
      (asset.kind === "GLYPH_CROP" || asset.kind === "THUMBNAIL") &&
      asset.width > 0 &&
      asset.height > 0 &&
      (maximumWidth === null || asset.width <= maximumWidth),
  );
}

// Historical records survive withdrawal, but their image must not be reissued.
export function masterImageKey(
  glyph: MasterRow,
  now = new Date(),
): string | null {
  const { edition, rightsRecord: rights } = glyph.sourceAsset;
  if (
    glyph.contentStatus !== "PUBLISHED" ||
    glyph.authenticityGrade === "D_AI_GENERATED" ||
    !hasRequiredCredit(glyph) ||
    !edition.isActive ||
    !edition.work.isActive ||
    !edition.work.calligrapher.isActive ||
    rights.status !== "CLEARED_PUBLIC" ||
    (rights.validFrom !== null && rights.validFrom > now) ||
    (rights.validUntil !== null && rights.validUntil <= now)
  )
    return null;
  return publicAsset(glyph.assets, rights.maxPublicWidth)?.objectKey ?? null;
}

export function matchesAnalysisInputs(
  glyph: MasterRow,
  imageKey: string | null,
  artworkKey: string,
  run: {
    masterObjectKey: string;
    masterChecksumSha256: string | null;
    userObjectKey: string;
  },
) {
  return (
    !!imageKey &&
    run.masterObjectKey === imageKey &&
    run.userObjectKey === artworkKey &&
    !!run.masterChecksumSha256 &&
    glyph.assets.some(
      (asset) =>
        asset.objectKey === imageKey &&
        asset.checksum === run.masterChecksumSha256,
    )
  );
}

export const catalogGlyphSelect = {
  assets: publicAssets,
  authenticityGrade: true,
  bboxHeight: true,
  bboxWidth: true,
  bboxX: true,
  bboxY: true,
  beginnerWeight: true,
  character: { select: { value: true } },
  id: true,
  imageQuality: true,
  publishedAt: true,
  scriptStyle: true,
  sourceAsset: {
    select: {
      height: true,
      pageLabel: true,
      width: true,
      edition: {
        select: {
          holdingInstitution: true,
          id: true,
          name: true,
          sourceUrl: true,
          work: {
            select: {
              calligrapher: {
                select: { dynasty: true, id: true, name: true },
              },
              id: true,
              title: true,
            },
          },
        },
      },
      rightsRecord: {
        select: {
          attributionText: true,
          licenseName: true,
          maxPublicWidth: true,
          sourceName: true,
          sourceUrl: true,
        },
      },
    },
  },
} satisfies Prisma.GlyphSelect;

export type CatalogGlyphRecord = Prisma.GlyphGetPayload<{
  select: typeof catalogGlyphSelect;
}>;

export function toPublicAssetUrl(objectKey: string): string {
  const baseUrl =
    (process.env.API_BASE_URL ?? "http://localhost:3001").replace(/\/$/, "") +
    "/api/v1";
  const encodedPath = objectKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${baseUrl}/${encodedPath}`;
}

export function publishedGlyphWhere(
  now: Date,
  characterId?: string,
  filters: CatalogFilters = {},
): Prisma.GlyphWhereInput {
  const edition: Prisma.WorkEditionWhereInput = {};
  if (filters.workId) edition.workId = filters.workId;
  if (filters.calligrapherId) {
    edition.work = { calligrapherId: filters.calligrapherId };
  }
  return {
    authenticityGrade: { not: "D_AI_GENERATED" },
    OR: [
      { authenticityGrade: { not: "C_MODERN_COPY" } },
      {
        sourceAsset: {
          rightsRecord: {
            attributionText: { startsWith: "临摹者：", not: "临摹者：" },
            licenseName: { not: "" },
          },
        },
      },
    ],
    ...(characterId ? { characterId } : {}),
    contentStatus: "PUBLISHED",
    ...(filters.scriptStyle ? { scriptStyle: filters.scriptStyle } : {}),
    sourceAsset: {
      edition: {
        AND: [
          edition,
          {
            isActive: true,
            work: {
              isActive: true,
              calligrapher: { isActive: true },
            },
          },
        ],
      },
      rightsRecord: {
        AND: [
          { OR: [{ validFrom: null }, { validFrom: { lte: now } }] },
          { OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
        ],
        status: "CLEARED_PUBLIC",
      },
    },
  };
}

// User confirmation also creates Character rows. A bare row is not evidence
// of a published exact match, nor is an unreviewed variant annotation.
export async function resolvePublishedCharacter(
  prisma: Pick<PrismaService, "character">,
  character: string,
  now: Date,
) {
  const select = { id: true, value: true } as const;
  const visible = publishedGlyphWhere(now);
  const exact = await prisma.character.findFirst({
    select,
    where: { value: character, glyphs: { some: visible } },
  });
  if (exact) return exact;
  const variants = await prisma.character.findMany({
    select,
    take: 2,
    where: {
      variants: { some: { value: character } },
      glyphs: { some: { ...visible, observedCharacter: character } },
    },
  });
  return variants.length === 1 ? variants[0] : null;
}

@Injectable()
export class PrismaCatalogRepository implements CatalogRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async findPublishedGlyphsByCharacter(
    character: string,
    filters: CatalogFilters,
  ): Promise<CharacterGlyphResult> {
    const now = new Date();
    const foundCharacter = await resolvePublishedCharacter(
      this.prisma,
      character,
      now,
    );
    if (!foundCharacter) {
      return {
        canonicalCharacter: null,
        facets: { calligraphers: [], scriptStyles: [], works: [] },
        filters,
        glyphs: [],
        query: character,
      };
    }

    const [glyphs, facetRows] = await this.prisma.$transaction([
      this.prisma.glyph.findMany({
        orderBy: [
          // PostgreSQL AuthenticityGrade is declared in A/B/C order.
          { authenticityGrade: "asc" },
          { beginnerWeight: "desc" },
          { imageQuality: "desc" },
          { id: "asc" },
        ],
        select: catalogGlyphSelect,
        where: publishedGlyphWhere(now, foundCharacter.id, filters),
      }),
      this.prisma.glyph.findMany({
        select: {
          authenticityGrade: true,
          scriptStyle: true,
          sourceAsset: {
            select: {
              rightsRecord: {
                select: { attributionText: true, licenseName: true },
              },
              edition: {
                select: {
                  work: {
                    select: {
                      calligrapher: {
                        select: { dynasty: true, id: true, name: true },
                      },
                      id: true,
                      title: true,
                    },
                  },
                },
              },
            },
          },
        },
        where: publishedGlyphWhere(now, foundCharacter.id),
      }),
    ]);

    return {
      canonicalCharacter: foundCharacter.value,
      facets: this.buildFacets(facetRows.filter(hasRequiredCredit)),
      filters,
      glyphs: glyphs.filter(hasRequiredCredit).map(mapPublishedGlyph),
      query: character,
    };
  }

  async findPublishedGlyphById(
    glyphId: string,
  ): Promise<PublishedGlyphDetail | null> {
    const visible = publishedGlyphWhere(new Date());
    const glyph = await this.prisma.glyph.findFirst({
      select: {
        ...catalogGlyphSelect,
        sourceAsset: {
          select: {
            ...catalogGlyphSelect.sourceAsset.select,
            glyphs: {
              where: {
                ...visible,
                id: { not: glyphId },
                publishedAt: { not: null },
              },
              select: {
                id: true,
                authenticityGrade: true,
                scriptStyle: true,
                character: { select: { value: true } },
                bboxX: true,
                bboxY: true,
                bboxWidth: true,
                bboxHeight: true,
                assets: publicAssets,
              },
            },
          },
        },
      },
      where: { ...visible, id: glyphId },
    });
    if (!glyph?.publishedAt || !hasRequiredCredit(glyph)) return null;
    // Same source file, credit category and script only. Distance is not reading order.
    const source = glyph.sourceAsset;
    const nearby = (source.glyphs ?? [])
      .flatMap((row) => {
        if (
          row.id === glyph.id ||
          row.authenticityGrade !== glyph.authenticityGrade ||
          row.scriptStyle !== glyph.scriptStyle ||
          row.bboxX < 0 ||
          row.bboxY < 0 ||
          row.bboxWidth <= 0 ||
          row.bboxHeight <= 0 ||
          row.bboxX + row.bboxWidth > source.width ||
          row.bboxY + row.bboxHeight > source.height
        )
          return [];
        const asset = publicAsset(
          row.assets,
          source.rightsRecord.maxPublicWidth,
        );
        if (!asset) return [];
        const filename =
          asset.kind === "GLYPH_CROP" ? "glyph.webp" : "thumbnail.webp";
        if (asset.objectKey !== `content/glyphs/${row.id}/${filename}`)
          return [];
        const distance = Math.hypot(
          row.bboxX - glyph.bboxX + (row.bboxWidth - glyph.bboxWidth) / 2,
          row.bboxY - glyph.bboxY + (row.bboxHeight - glyph.bboxHeight) / 2,
        );
        return [
          {
            distance,
            item: {
              id: row.id,
              character: row.character.value,
              boundingBox: {
                x: row.bboxX,
                y: row.bboxY,
                width: row.bboxWidth,
                height: row.bboxHeight,
              },
              image: {
                id: asset.id,
                kind: asset.kind as GlyphImage["kind"],
                width: asset.width,
                height: asset.height,
                url: toPublicAssetUrl(asset.objectKey),
              },
            },
          },
        ];
      })
      .sort(
        (a, b) => a.distance - b.distance || a.item.id.localeCompare(b.item.id),
      )
      .slice(0, 6)
      .map((row) => row.item);
    return {
      ...mapPublishedGlyph(glyph),
      character: glyph.character.value,
      publishedAt: glyph.publishedAt.toISOString(),
      sourceContext: {
        nearby,
        boundingBox: {
          height: glyph.bboxHeight,
          width: glyph.bboxWidth,
          x: glyph.bboxX,
          y: glyph.bboxY,
        },
        pageLabel: glyph.sourceAsset.pageLabel,
        sourceImage: {
          height: glyph.sourceAsset.height,
          width: glyph.sourceAsset.width,
        },
      },
    };
  }

  private buildFacets(
    rows: Array<{
      scriptStyle: CatalogStyle;
      sourceAsset: {
        edition: {
          work: {
            calligrapher: { dynasty: string; id: string; name: string };
            id: string;
            title: string;
          };
        };
      };
    }>,
  ): CatalogFacets {
    const calligraphers = new Map<
      string,
      { dynasty: string; id: string; name: string }
    >();
    const works = new Map<
      string,
      { calligrapherId: string; id: string; title: string }
    >();
    const scriptStyles = new Set<CatalogStyle>();
    for (const row of rows) {
      const work = row.sourceAsset.edition.work;
      calligraphers.set(work.calligrapher.id, work.calligrapher);
      works.set(work.id, {
        calligrapherId: work.calligrapher.id,
        id: work.id,
        title: work.title,
      });
      scriptStyles.add(row.scriptStyle);
    }
    return {
      calligraphers: [...calligraphers.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "zh-CN"),
      ),
      scriptStyles: [...scriptStyles],
      works: [...works.values()].sort((a, b) =>
        a.title.localeCompare(b.title, "zh-CN"),
      ),
    };
  }
}

export function mapPublishedGlyph(glyph: CatalogGlyphRecord): PublishedGlyph {
  if (!hasRequiredCredit(glyph))
    throw new Error("Missing modern copy credit or license");
  const asset = publicAsset(
    glyph.assets,
    glyph.sourceAsset.rightsRecord.maxPublicWidth,
  );
  const assetKind = asset?.kind;
  if (glyph.authenticityGrade === "D_AI_GENERATED") {
    throw new Error(
      "AI-generated glyphs must never be mapped as published master works.",
    );
  }
  if (assetKind && assetKind !== "GLYPH_CROP" && assetKind !== "THUMBNAIL") {
    throw new Error(
      "Only public glyph crops or thumbnails can be returned by the catalog.",
    );
  }
  const image: GlyphImage | null = asset
    ? {
        height: asset.height,
        id: asset.id,
        kind: assetKind ?? "THUMBNAIL",
        url: toPublicAssetUrl(asset.objectKey),
        width: asset.width,
      }
    : null;
  return {
    authenticityGrade: glyph.authenticityGrade,
    beginnerWeight: glyph.beginnerWeight,
    calligrapher: glyph.sourceAsset.edition.work.calligrapher,
    edition: {
      holdingInstitution: glyph.sourceAsset.edition.holdingInstitution,
      id: glyph.sourceAsset.edition.id,
      name: glyph.sourceAsset.edition.name,
      sourceUrl: glyph.sourceAsset.edition.sourceUrl,
    },
    id: glyph.id,
    image,
    imageQuality: glyph.imageQuality,
    rights: {
      attributionText: glyph.sourceAsset.rightsRecord.attributionText,
      licenseName: glyph.sourceAsset.rightsRecord.licenseName,
      sourceName: glyph.sourceAsset.rightsRecord.sourceName,
      sourceUrl: glyph.sourceAsset.rightsRecord.sourceUrl,
    },
    scriptStyle: glyph.scriptStyle,
    work: {
      id: glyph.sourceAsset.edition.work.id,
      title: glyph.sourceAsset.edition.work.title,
    },
  };
}
