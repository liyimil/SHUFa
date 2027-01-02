import { it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {
  catalogPage,
  readPublicCatalog,
  readPublicImage,
  readOnlineGlyph,
  readPublicPair,
  type PublicFetch,
} from "../src/public-catalog";

const base = "https://catalog.example.test/api/v1";
const id = "00000000-0000-4000-8000-000000000001";
const url = base + "/content/glyphs/" + id + "/glyph.webp";
const item = {
  id,
  authenticityGrade: "B_RUBBING_OR_AUTHORIZED_EDITION",
  scriptStyle: "REGULAR",
  calligrapher: { name: "测试书家" },
  work: { title: "测试碑" },
  edition: { name: "测试拓本" },
  image: { url },
  rights: {
    sourceName: "测试馆",
    licenseName: "测试许可",
    attributionText: "测试署名",
  },
};
const catalog = { query: "水", canonicalCharacter: "水", glyphs: [item] };
const signal = new AbortController().signal;
it("stops a chunked image at the limit without waiting for the complete body", async () => {
  const { items } = await readPublicCatalog(base, "水", signal, async () =>
    Response.json(catalog),
  );
  let cancelled = false;
  const chunk = new Uint8Array(1024 * 1024);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < 12; i++) controller.enqueue(chunk);
      controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    readPublicImage(
      base,
      items[0]!,
      signal,
      async () =>
        new Response(stream, { headers: { "content-type": "image/webp" } }),
    ),
    /too large/,
  );
  assert.ok(cancelled);
});
it("requires two current image references and stops before the second load on cancellation", async () => {
  const second = id.slice(0, -1) + "2";
  const { items } = await readPublicCatalog(base, "水", signal, async () =>
    Response.json({
      ...catalog,
      glyphs: [
        item,
        { ...item, id: second, image: { url: url.replace(id, second) } },
      ],
    }),
  );
  const controller = new AbortController();
  const calls: string[] = [];
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .webp()
    .toBuffer();
  const send: PublicFetch = async (target) => {
    calls.push(target);
    controller.abort();
    return new Response(new Uint8Array(image), {
      headers: { "content-type": "image/webp" },
    });
  };
  await assert.rejects(readPublicPair(base, items, [id, id], signal, send));
  await assert.rejects(
    readPublicPair(base, items, [id, "missing"], signal, send),
  );
  await assert.rejects(
    readPublicPair(
      base,
      [items[0]!, { ...items[1]!, image: null }],
      [id, second],
      signal,
      send,
    ),
  );
  assert.equal(calls.length, 0);
  await assert.rejects(
    readPublicPair(base, items, [id, second], controller.signal, send),
    /Cancelled/,
  );
  assert.deepEqual(calls, [url]);
});

it("filters all five scripts before paging, without issuing extra requests", async () => {
  const styles = [
    "REGULAR",
    "RUNNING",
    "CURSIVE",
    "CLERICAL",
    "SEAL",
    "RUNNING",
  ];
  const glyphs = styles.map((scriptStyle, index) => ({
    ...item,
    scriptStyle,
    id: id.slice(0, -1) + index,
    image: null,
  }));
  let sent = 0;
  const result = await readPublicCatalog(base, "水", signal, async () => {
    sent++;
    return Response.json({ ...catalog, glyphs });
  });
  const page = catalogPage(result.items, 0, "行书");
  assert.deepEqual(page.choices, ["楷书", "行书", "草书", "隶书", "篆书"]);
  assert.deepEqual(
    page.rows.map((row) => row.id),
    [glyphs[1]!.id, glyphs[5]!.id],
  );
  assert.equal(page.hasNext, false);
  assert.equal(catalogPage(result.items, 1).rows[0]?.style, "行书");
  assert.equal(sent, 1);
  for (const scriptStyle of ["UNKNOWN", "constructor", ["SEAL"]]) {
    await assert.rejects(
      readPublicCatalog(base, "水", signal, async () =>
        Response.json({ ...catalog, glyphs: [{ ...item, scriptStyle }] }),
      ),
      /Unsupported edition/,
    );
  }
});

it("sends only an explicit anonymous single-character GET, and loads image separately", async () => {
  const calls: string[] = [];
  const image = await sharp({
    create: { width: 2, height: 2, channels: 3, background: "white" },
  })
    .webp()
    .toBuffer();
  const send: PublicFetch = async (target, init) => {
    calls.push(target);
    assert.deepEqual(init, {
      method: "GET",
      redirect: "error",
      credentials: "omit",
      signal,
      headers: { "Cache-Control": "no-store" },
    });
    return target === url
      ? new Response(new Uint8Array(image), {
          headers: { "Content-Type": "image/webp" },
        })
      : Response.json(catalog);
  };
  const result = await readPublicCatalog(base, "水", signal, send);
  assert.deepEqual(calls, [base + "/characters/%E6%B0%B4/glyphs"]);
  const row = result.items[0]!;
  assert.equal(row.grade, "拓本或授权版本");
  assert.equal(row.credit, "测试署名");
  assert.deepEqual(await readOnlineGlyph(base, row, signal, send), {
    uri: "data:image/webp;base64," + image.toString("base64"),
    label: "测试书家 · 测试碑 · 楷书 · 拓本或授权版本",
    attribution: "测试拓本 · 测试馆 · 测试许可 · 测试署名",
  });
  assert.deepEqual(calls, [base + "/characters/%E6%B0%B4/glyphs", url]);
  await assert.rejects(
    readPublicImage(
      base,
      row,
      signal,
      async () => new Response(null, { status: 404 }),
    ),
  );
  await assert.rejects(
    readPublicImage(
      base,
      row,
      signal,
      async () =>
        new Response("corrupt", { headers: { "Content-Type": "image/webp" } }),
    ),
  );
});
it("rejects mixed origins, incorrect glyph ids and mismatched query responses", async () => {
  let requests = 0;
  const send: PublicFetch = async () => {
    requests++;
    return Response.json(catalog);
  };
  for (const bad of [
    "http://example.test/api/v1",
    base + "?other",
    base + "#key",
    "https://user@example.test/api/v1",
  ])
    await assert.rejects(readPublicCatalog(bad, "水", signal, send));
  await assert.rejects(readPublicCatalog(base, "山水", signal, send));
  assert.equal(requests, 0);
  await assert.rejects(readPublicCatalog(base, "山", signal, send));
  for (const bad of [
    url.replace("catalog.", "other."),
    url.replace(id, "unrelated"),
    url + "?token=x",
  ]) {
    await assert.rejects(
      readPublicCatalog(base, "水", signal, async () =>
        Response.json({
          ...catalog,
          glyphs: [{ ...item, image: { url: bad } }],
        }),
      ),
    );
  }
  const empty = await readPublicCatalog(base, "水", signal, async () =>
    Response.json({ ...catalog, glyphs: [], canonicalCharacter: null }),
  );
  assert.deepEqual(empty.items, []);
});
