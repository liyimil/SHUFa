import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  candidateCharactersFor,
  completeArtworkUpload,
  confirmArtworkCharacter,
  createArtworkUpload,
  fetchCatalog,
  waitForArtworkAnalysis,
} from "../../mobile/src/api.ts";

// Only used by the disposable worker fixture. The caller owns cleanup.
export async function measureLookup({
  base,
  token,
  bytes,
  glyphId,
  checksum,
  onCreated,
  fetcher = fetch,
}) {
  const start = performance.now();
  const upload = await createArtworkUpload(
    base,
    token,
    {
      clientRequestId: crypto.randomUUID(),
      mimeType: "image/jpeg",
      sizeBytes: bytes.length,
      width: 300,
      height: 300,
    },
    fetcher,
  );
  onCreated(upload.artworkId);
  const put = await fetcher(upload.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: bytes,
  });
  assert.equal(put.ok, true);
  await completeArtworkUpload(base, token, upload.uploadId, fetcher);
  const uploaded = performance.now();
  const result = await waitForArtworkAnalysis(base, token, upload.artworkId, {
    fetcher,
  });
  assert.equal(result.analysis?.status, "PASSED");
  const [first] = candidateCharactersFor(result.analysis);
  assert.equal(first, "一");
  const recognized = performance.now();
  const confirmed = await confirmArtworkCharacter(
    base,
    token,
    upload.artworkId,
    first,
    fetcher,
  );
  const catalog = await fetchCatalog(base, confirmed, {}, fetcher);
  assert.equal(catalog.canonicalCharacter, confirmed);
  const glyph = catalog.glyphs.find((row) => row.id === glyphId);
  assert.ok(glyph?.image);
  const url = new URL(glyph.image.url);
  assert.equal(url.protocol, "http:");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.port, "3001");
  assert.equal(url.pathname, `/api/v1/content/glyphs/${glyphId}/glyph.webp`);
  const response = await fetcher(url.toString(), { redirect: "error" });
  assert.equal(response.status, 200);
  const image = await response.arrayBuffer();
  const end = performance.now();
  assert.equal(
    createHash("sha256").update(new Uint8Array(image)).digest("hex"),
    checksum,
  );
  return {
    upload: uploaded - start,
    analysisPoll: recognized - uploaded,
    confirmToImage: end - recognized,
    total: end - start,
  };
}

export function summarizeLookup(rows) {
  assert.ok(rows.length >= 20);
  const report = {
    samples: rows.length,
    over5000ms: rows.filter((row) => row.total > 5000).length,
  };
  for (const key of ["upload", "analysisPoll", "confirmToImage", "total"]) {
    const values = rows.map((row) => row[key]).sort((a, b) => a - b);
    assert.ok(values.every((value) => Number.isFinite(value) && value >= 0));
    report[key] = {
      p50Ms: Math.ceil(values[Math.ceil(values.length * 0.5) - 1]),
      p95Ms: Math.ceil(values[Math.ceil(values.length * 0.95) - 1]),
    };
  }
  return report;
}
