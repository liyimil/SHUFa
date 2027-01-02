import { fetchCatalog, type CatalogGlyph, type CatalogStyle } from "./api";
import { fromByteArray } from "base64-js";

// This endpoint is supplied by the build, never by a search result.
export function catalogEndpoint(value: string) {
  if (!/^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?\/api\/v1\/?$/.test(value))
    throw Error("Invalid catalog endpoint");
  return value.replace(/\/$/, "");
}
export type PublicFetch = (
  url: string,
  init: {
    method: "GET";
    credentials: "omit";
    redirect: "error";
    signal: AbortSignal;
    headers: Record<string, string>;
  },
) => Promise<Response>;
function request(signal: AbortSignal) {
  return {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    signal,
    headers: { "Cache-Control": "no-store" },
  } as const;
}
const styles: Record<CatalogStyle, string> = {
  REGULAR: "楷书",
  RUNNING: "行书",
  CURSIVE: "草书",
  CLERICAL: "隶书",
  SEAL: "篆书",
};
const grades = {
  A_ORIGINAL: "原作",
  B_RUBBING_OR_AUTHORIZED_EDITION: "拓本或授权版本",
  C_MODERN_COPY: "现代临本",
};
function assetUrl(base: string, id: string, url: string) {
  if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))
    throw Error("Invalid glyph id");
  const dir = catalogEndpoint(base) + "/content/glyphs/" + id + "/";
  if (url !== dir + "glyph.webp" && url !== dir + "thumbnail.webp")
    throw Error("Unexpected image location");
  return url;
}
function caption(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.length > 1000)
    throw Error("Invalid catalog metadata");
  return value.trim();
}
function publicItem(base: string, row: CatalogGlyph) {
  if (
    !Object.prototype.hasOwnProperty.call(grades, row.authenticityGrade) ||
    typeof row.scriptStyle !== "string" ||
    !Object.prototype.hasOwnProperty.call(styles, row.scriptStyle)
  )
    throw Error("Unsupported edition");
  return {
    id: row.id,
    grade: grades[row.authenticityGrade],
    style: styles[row.scriptStyle],
    author: caption(row.calligrapher.name),
    work: caption(row.work.title),
    edition: caption(row.edition.name),
    source: caption(row.rights.sourceName),
    credit: row.rights.attributionText
      ? caption(row.rights.attributionText)
      : null,
    license: row.rights.licenseName ? caption(row.rights.licenseName) : null,
    image: row.image ? assetUrl(base, row.id, row.image.url) : null,
  };
}
export type PublicItem = ReturnType<typeof publicItem>;
export type OnlineGlyph = { uri: string; label: string; attribution: string };
export async function readOnlineGlyph(
  base: string,
  item: PublicItem,
  signal: AbortSignal,
  send: PublicFetch,
): Promise<OnlineGlyph> {
  if (signal.aborted) throw Error("Cancelled");
  const uri = await readPublicImage(base, item, signal, send);
  if (signal.aborted) throw Error("Cancelled");
  return {
    uri,
    label: [item.author, item.work, item.style, item.grade].join(" · "),
    attribution: [item.edition, item.source, item.license, item.credit]
      .filter(Boolean)
      .join(" · "),
  };
}
export async function readPublicPair(
  base: string,
  items: readonly PublicItem[],
  ids: readonly [string, string],
  signal: AbortSignal,
  send: PublicFetch,
): Promise<[OnlineGlyph, OnlineGlyph]> {
  const left = items.find((item) => item.id === ids[0]);
  const right = items.find((item) => item.id === ids[1]);
  if (!left?.image || !right?.image || left === right)
    throw Error("Select two available glyphs from one result");
  const load = (item: PublicItem) => readOnlineGlyph(base, item, signal, send);
  return [await load(left), await load(right)];
}
export function catalogPage(items: PublicItem[], page: number, style = "") {
  const choices = [...new Set(items.map((item) => item.style))];
  const filtered = style ? items.filter((item) => item.style === style) : items;
  const start = page * 5;
  return {
    choices,
    count: filtered.length,
    rows: filtered.slice(start, start + 5),
    hasNext: start + 5 < filtered.length,
    total: Math.ceil(filtered.length / 5),
  };
}
export async function readPublicCatalog(
  base: string,
  char: string,
  signal: AbortSignal,
  send: PublicFetch,
) {
  const endpoint = catalogEndpoint(base);
  const result = await fetchCatalog(endpoint, char, {}, async (url) =>
    send(String(url), request(signal)),
  );
  if (
    result.query !== char.trim().normalize("NFC") ||
    !Array.isArray(result.glyphs) ||
    result.glyphs.length > 500
  )
    throw Error("Invalid catalog response");
  const canonical = result.canonicalCharacter;
  if (canonical === null && !result.glyphs.length)
    return { canonical, items: [] };
  if (!canonical || !/^\p{Script=Han}$/u.test(canonical))
    throw Error("Missing canonical form");
  const items = result.glyphs.map((row) => publicItem(endpoint, row));
  if (new Set(items.map((row) => row.id)).size !== items.length)
    throw Error("Duplicate glyph");
  return { canonical, items };
}

export async function readPublicImage(
  base: string,
  item: PublicItem,
  signal: AbortSignal,
  send: PublicFetch,
) {
  const url = assetUrl(base, item.id, item.image ?? "");
  const response = await send(url, request(signal));
  const limit = 10 * 1024 * 1024;
  if (
    response.status !== 200 ||
    response.redirected ||
    !response.body ||
    response.headers.get("content-type")?.split(";")[0] !== "image/webp" ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel().catch(() => {});
    throw Error("Image unavailable");
  }
  // A chunked response may omit Content-Length. Bound memory before decoding.
  const reader = response.body.getReader();
  let buffer = new Uint8Array(0);
  let length = 0;
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      const end = length + value.length;
      if (end > limit) throw Error("Image too large");
      if (end > buffer.length) {
        const next = new Uint8Array(
          Math.min(limit, Math.max(end, buffer.length * 2, 4096)),
        );
        next.set(buffer);
        buffer = next;
      }
      buffer.set(value, length);
      length = end;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (signal.aborted) throw Error("Cancelled");
  const bytes = buffer.subarray(0, length);
  if (
    bytes.length < 16 ||
    String.fromCharCode(...bytes.slice(0, 4)) !== "RIFF" ||
    String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP"
  )
    throw Error("Invalid image");
  return "data:image/webp;base64," + fromByteArray(bytes);
}
