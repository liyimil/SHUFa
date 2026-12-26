import type { Metadata } from "next";

import type { CatalogGlyph, CatalogResult, GlyphDetail } from "./catalog";

function artworkCredit(glyph: CatalogGlyph, character: string) {
  if (glyph.authenticityGrade === "C_MODERN_COPY") {
    return {
      name: `“${character}”字现代临摹（非原作）`,
      isBasedOn: {
        "@type": "CreativeWork",
        name: glyph.work.title,
        url: glyph.edition.sourceUrl ?? undefined,
      },
      license: glyph.rights.licenseName ?? undefined,
    };
  }
  return {
    name: `${glyph.calligrapher.name}书“${character}”字`,
    creator: { "@type": "Person", name: glyph.calligrapher.name },
    isPartOf: { "@type": "CreativeWork", name: glyph.work.title },
    isBasedOn: glyph.edition.sourceUrl ?? undefined,
  };
}

function noIndexMetadata(description: string, title: string): Metadata {
  return {
    description,
    robots: { follow: false, index: false },
    title,
  };
}

export function buildCharacterMetadata(
  character: string,
  result: CatalogResult | null,
): Metadata {
  if (!result) {
    return noIndexMetadata(
      "资料服务暂时不可用，请稍后重试。",
      `“${character}”字资料暂时不可用`,
    );
  }
  if (result.glyphs.length === 0) {
    return noIndexMetadata(
      `“${character}”字尚未收录经过来源与版权审核的名家写法。`,
      `“${character}”字尚未收录可靠范字`,
    );
  }
  const resolved = result.canonicalCharacter ?? character;
  const copiesOnly = result.glyphs.every(
    (glyph) => glyph.authenticityGrade === "C_MODERN_COPY",
  );
  const title = copiesOnly
    ? `“${resolved}”字现代临摹（非原作）`
    : resolved === character
      ? `${character}字的历代名家写法`
      : `查“${character}”｜规范字“${resolved}”的写法`;
  const description = copiesOnly
    ? `查看“${resolved}”字现代临摹的署名与许可。`
    : `查看“${resolved}”字经过审核、来源可追溯的历代名家写法。`;
  const glyphWithImage = result.glyphs.find((glyph) => glyph.image);
  const images = glyphWithImage?.image
    ? [
        {
          alt:
            glyphWithImage.authenticityGrade === "C_MODERN_COPY"
              ? `现代临摹 · ${resolved}字（非原作）`
              : `${glyphWithImage.calligrapher.name}书${resolved}字`,
          height: glyphWithImage.image.height,
          url: glyphWithImage.image.url,
          width: glyphWithImage.image.width,
        },
      ]
    : undefined;
  return {
    description,
    openGraph: { description, images, title, type: "website" },
    title,
    twitter: {
      card: images ? "summary_large_image" : "summary",
      description,
      images,
      title,
    },
  };
}

export function buildGlyphMetadata(glyph: GlyphDetail | null): Metadata {
  if (!glyph) {
    return noIndexMetadata(
      "范字可能已下架、权利已到期，或资料服务暂时不可用。",
      "范字详情不可用",
    );
  }
  const copy = glyph.authenticityGrade === "C_MODERN_COPY";
  const title = `${artworkCredit(glyph, glyph.character).name}｜${glyph.work.title}`;
  const description = copy
    ? [
        `现代临摹，参照《${glyph.work.title}》，非原作。`,
        glyph.rights.attributionText,
        glyph.rights.licenseName,
      ]
        .filter(Boolean)
        .join(" · ")
    : `${glyph.calligrapher.dynasty}代${glyph.calligrapher.name}《${glyph.work.title}》中的“${glyph.character}”字，版本、来源与原帖位置可追溯。`;
  const images = glyph.image
    ? [
        {
          alt: copy
            ? title
            : `${glyph.calligrapher.name}书${glyph.character}字`,
          height: glyph.image.height,
          url: glyph.image.url,
          width: glyph.image.width,
        },
      ]
    : undefined;
  return {
    description,
    openGraph: { description, images, title, type: "article" },
    title,
    twitter: {
      card: images ? "summary_large_image" : "summary",
      description,
      images,
      title,
    },
  };
}

export function buildCharacterJsonLd(result: CatalogResult) {
  const character = result.canonicalCharacter ?? result.query;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    mainEntity: {
      "@type": "ItemList",
      itemListElement: result.glyphs.map((glyph, index) => ({
        "@type": "ListItem",
        item: {
          "@type": "VisualArtwork",
          ...artworkCredit(glyph, character),
          creditText: glyph.rights.attributionText ?? glyph.rights.sourceName,
          image: glyph.image?.url,
          provider: {
            "@type": "Organization",
            name: glyph.rights.sourceName,
          },
        },
        position: index + 1,
      })),
      numberOfItems: result.glyphs.length,
    },
    name: `“${character}”字的范字资料`,
  };
}

export function buildGlyphJsonLd(glyph: GlyphDetail) {
  return {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    ...artworkCredit(glyph, glyph.character),
    creditText: glyph.rights.attributionText ?? glyph.rights.sourceName,
    image: glyph.image?.url,
    provider: {
      "@type": "Organization",
      name: glyph.rights.sourceName,
      sameAs: glyph.rights.sourceUrl ?? undefined,
    },
  };
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
