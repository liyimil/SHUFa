import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { measureLookup, summarizeLookup } from "./mobile-lookup-probe.mjs";

const base = "http://localhost:3001/api/v1";
const image = base + "/content/glyphs/g/glyph.webp";
const checksum = createHash("sha256").update("crop").digest("hex");

async function run({
  first = "一",
  glyphId = "g",
  content = "crop",
  url = image,
} = {}) {
  const replies = [
    [
      "/uploads",
      { uploadUrl: base + "/signed", artworkId: "a", uploadId: "u" },
    ],
    ["/signed", null],
    ["/uploads/u/complete", {}],
    [
      "/artworks/a",
      {
        analysis: {
          status: "PASSED",
          recognition: {
            status: "AVAILABLE",
            modelVersion: "shape-v1",
            candidates: [{ character: first, confidence: 0.9 }],
          },
        },
      },
    ],
    ["/artworks/a/character", { character: "一" }],
    [
      "/characters/一/glyphs",
      { canonicalCharacter: "一", glyphs: [{ id: glyphId, image: { url } }] },
    ],
    ["/content/glyphs/g/glyph.webp", content],
  ];
  const row = await measureLookup({
    base,
    token: "secret",
    bytes: Buffer.from("query"),
    glyphId: "g",
    checksum,
    onCreated: (id) => assert.equal(id, "a"),
    fetcher: async (target, init) => {
      const [path, data] = replies.shift();
      assert.equal(decodeURI(target), base + path);
      if (path === "/signed" || path.startsWith("/content/")) {
        assert.equal(init.headers?.Authorization, undefined);
        return new Response(data);
      }
      return Response.json(data);
    },
  });
  assert.equal(replies.length, 0);
  return row;
}

test("only count validated same-character image bytes", async () => {
  const row = await run();
  assert.ok(row.total >= row.analysisPoll);
  for (const invalid of [
    { first: "十" },
    { glyphId: "other" },
    { content: "wrong" },
    { url: "https://example.com/" },
  ]) {
    await assert.rejects(run(invalid));
  }
});

test("nearest rank p95 and strict 5s overruns", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({
    upload: 1,
    analysisPoll: 2,
    confirmToImage: 3,
    total: 5001 - i,
  }));
  assert.throws(() => summarizeLookup(rows.slice(1)));
  const report = summarizeLookup(rows);
  assert.equal(report.over5000ms, 1);
  assert.equal(report.total.p95Ms, 5000);
});
