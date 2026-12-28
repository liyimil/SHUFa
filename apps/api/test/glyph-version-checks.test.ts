import assert from "node:assert/strict";
import { it } from "node:test";
import { auditVersions } from "../scripts/glyph-version-checks.js";

const origin = new URL("https://storage.invalid");
const Key = "content/glyphs/卷 ?#1/glyph.webp";
const VersionId = "a+/&x=1";

it("follows both markers and checks hidden and current versions without leaking keys", async () => {
  let calls = 0;
  const result = await auditVersions(
    {
      async send({ input }) {
        assert.equal(input.Prefix, "content/glyphs/");
        if (!calls++)
          return {
            IsTruncated: true,
            NextKeyMarker: Key,
            NextVersionIdMarker: "marker",
            DeleteMarkers: [{ Key }],
          };
        assert.equal(input.KeyMarker, Key);
        assert.equal(input.VersionIdMarker, "marker");
        return {
          IsTruncated: false,
          Versions: [
            { Key, VersionId, IsLatest: false },
            { Key: "content/glyphs/other", VersionId: "null", IsLatest: true },
          ],
        };
      },
    },
    origin,
    "legacy",
    async (url, init) => {
      assert.equal(init?.redirect, "manual");
      assert.equal(new Headers(init?.headers).get("Range"), "bytes=0-0");
      const target = new URL(String(url));
      assert.equal(target.origin, origin.origin);
      assert.equal(target.searchParams.size, 1);
      if (target.searchParams.get("versionId") === "null")
        return new Response(null, { status: 403 });
      assert.equal(decodeURIComponent(target.pathname), "/legacy/" + Key);
      assert.equal(target.searchParams.get("versionId"), VersionId);
      return new Response(null, { status: 206 });
    },
  );
  assert.deepEqual(result, {
    versions: 2,
    noncurrent: 1,
    deleteMarkers: 1,
    anonymousReads: 1,
    unverified: 0,
  });
});

it("never follows redirects or treats missing evidence as denial", async () => {
  for (const status of [302, 404, 500]) {
    let probes = 0;
    const result = await auditVersions(
      {
        async send() {
          return {
            IsTruncated: false,
            Versions: [
              { Key, VersionId, IsLatest: false },
              { Key: "content/glyphs/../outside", VersionId, IsLatest: false },
            ],
          };
        },
      },
      origin,
      "private",
      async () => {
        probes++;
        return new Response(null, { status });
      },
    );
    assert.equal(probes, 1);
    assert.equal(result.unverified, 2);
  }
});

it("fails closed on missing or repeated version cursors", async () => {
  for (const NextVersionIdMarker of [undefined, "same"]) {
    await assert.rejects(
      auditVersions(
        {
          async send() {
            return {
              IsTruncated: true,
              NextKeyMarker: Key,
              NextVersionIdMarker,
            };
          },
        },
        origin,
        "private",
      ),
      /Incomplete/,
    );
  }
});
