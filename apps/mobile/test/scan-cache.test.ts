import assert from "node:assert/strict";
import { it } from "node:test";
import { readFileSync } from "node:fs";
import { ScanCache, type Scan, type ScanFiles } from "../src/scan-cache";
import type { PublicFetch } from "../src/public-catalog";

// Simulate approval only inside this isolated test store.
const scan: Scan = {
  accession: "2023.162.1",
  bytes: 428289,
  sha256: "95977ea74038b483d624f11b64af621b6e00cfc540b8183a66cb7fcd1b844909",
  review: "approved",
  license: "CC0",
};
const signal = new AbortController().signal;
const data = readFileSync("assets/liang1.jpg");
function fixture() {
  const entries = new Map<string, Uint8Array>();
  const files: ScanFiles = {
    list: () => [...entries].map(([name, d]) => ({ name, size: d.length })),
    publish: (name, d) => entries.set(name, d),
    read: async (name) => entries.get(name)!,
    remove: (name) => entries.delete(name),
  };
  return { entries, files, cache: new ScanCache(files, [scan]) };
}
function send(payload = data, policy = "public"): PublicFetch {
  return async (url, init) => {
    assert.equal(
      url,
      "https://openaccess-cdn.clevelandart.org/2023.162.1/2023.162.1_print.jpg",
    );
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.deepEqual(init.headers, { Accept: "image/jpeg" });
    const r = new Response(payload, {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(scan.bytes),
        "Cache-Control": policy,
      },
    });
    return Object.defineProperty(r, "url", { value: url });
  };
}
it("uses a verified offline hit, retries corrupt data and clears only scan files", async () => {
  const { cache, entries } = fixture();
  entries.set("study-v1.json", data);
  const id = scan.accession;
  assert.equal(await cache.load(id, signal), null);
  const key = (await cache.load(id, signal, send()))!;
  assert.equal(cache.usage(), scan.bytes);
  assert.equal(
    await cache.load(id, signal, async () => {
      throw Error("offline");
    }),
    key,
  );
  entries.set(key, Buffer.alloc(scan.bytes));
  assert.equal(await cache.load(id, signal), null);
  assert.equal(await cache.load(id, signal, send()), key);
  cache.clean(true);
  assert.deepEqual([...entries.keys()], ["study-v1.json"]);
});
it("rejects changed bytes, no-store responses, overflow and stale completions", async () => {
  const { cache } = fixture();
  for (const request of [
    send(Buffer.concat([data, data])),
    send(data.subarray(0, -1)),
    send(data, "private, no-store"),
    send(Buffer.from(data).fill(0, 100, 120)),
  ]) {
    await assert.rejects(cache.load(scan.accession, signal, request));
  }
  const pending = cache.load(scan.accession, signal, send());
  cache.clean(true);
  await assert.rejects(pending, /Cancelled/);
  assert.equal(cache.usage(), 0);
});
it("evicts withdrawn, pending and superseded versions", async () => {
  const { files, cache } = fixture();
  for (const change of [
    { review: "pending" as const },
    { review: "withdrawn" as const },
    { sha256: "a".repeat(64) },
  ]) {
    await cache.load(scan.accession, signal, send());
    const next = new ScanCache(files, [{ ...scan, ...change }]);
    next.clean();
    assert.equal(next.usage(), 0);
    if (change.review)
      await assert.rejects(
        next.load(scan.accession, signal, send()),
        /Unavailable/,
      );
    else assert.equal(await next.load(scan.accession, signal), null);
  }
});
it(
  "CMA live HTTPS JPEG then offline reuse",
  { skip: process.env.CMA_SCAN_CHECK !== "1" },
  async () => {
    const { cache } = fixture();
    const key = await cache.load(
      scan.accession,
      AbortSignal.timeout(20000),
      fetch,
    );
    assert.ok(key);
    assert.equal(await cache.load(scan.accession, signal), key);
  },
);
