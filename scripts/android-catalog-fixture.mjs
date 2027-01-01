import assert from "node:assert/strict";
import { createServer } from "node:https";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { works } from "../apps/mobile/src/liang.ts";

const base = "https://127.0.0.1:18443/api/v1";
const root = "apps/mobile/android/app/src/main/";
const mode = process.argv[2];
if (mode !== "check") {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.PREVIEW_RUNNER, "github-hosted");
  assert.equal(process.env.EXPO_PUBLIC_CATALOG_URL, base);
}
if (mode === "prepare") {
  const file = root + "AndroidManifest.xml";
  const manifest = readFileSync(file, "utf8");
  assert.match(manifest, /<application\s/);
  assert.doesNotMatch(manifest, /networkSecurityConfig/);
  writeFileSync(
    root + "res/xml/catalog_test.xml",
    '<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="@raw/catalog_cert"/></trust-anchors></base-config></network-security-config>',
    { flag: "wx" },
  );
  writeFileSync(
    file,
    manifest.replace(
      /<application\s/,
      '<application android:networkSecurityConfig="@xml/catalog_test" ',
    ),
  );
  process.exit(0);
}
const sharp = createRequire(
  new URL("../apps/mobile/package.json", import.meta.url),
)("sharp");
const images = new Map();
const glyphs = [];
for (const [face, file, author, style] of [
  [3, "wen", "文徵明", "REGULAR"],
  [4, "song", "宋理宗", "CURSIVE"],
]) {
  const id = "00000000-0000-4000-8000-00000000000" + face;
  const path = "/content/glyphs/" + id + "/glyph.webp";
  const { x, y, size } = works[face].水;
  const bytes = await sharp("apps/mobile/assets/" + file + ".jpg")
    .extract({ left: x, top: y, width: size, height: size })
    .webp()
    .toBuffer();
  images.set("/api/v1" + path, bytes);
  glyphs.push({
    id,
    scriptStyle: style,
    authenticityGrade: "A_ORIGINAL",
    calligrapher: { name: author },
    work: { title: "联调样本" },
    edition: { name: "测试版" },
    rights: {
      sourceName: "克利夫兰艺术博物馆",
      licenseName: "CC0",
      attributionText: "仅供模拟器验证",
    },
    image: { url: base + path },
  });
}
const query = "/api/v1/characters/%E6%B0%B4/glyphs";
const payload = JSON.stringify({
  query: "水",
  canonicalCharacter: "水",
  glyphs,
});
if (mode === "check") {
  console.log(payload);
  process.exit(0);
}
assert.equal(mode, "run");
const requests = [];
const server = createServer(
  {
    key: readFileSync(process.env.RUNNER_TEMP + "/catalog.key"),
    cert: readFileSync(root + "res/raw/catalog_cert.pem"),
  },
  async (req, res) => {
    assert.equal(req.method, "GET");
    assert.ok(!req.headers.authorization && !req.headers.cookie);
    for await (const chunk of req) assert.equal(chunk.length, 0);
    requests.push(req.url);
    console.log("Anonymous GET", req.url);
    const data = req.url === query ? Buffer.from(payload) : images.get(req.url);
    assert.ok(data);
    res.writeHead(200, {
      "Content-Type": req.url === query ? "application/json" : "image/webp",
      "Content-Length": data.length,
      "Cache-Control": "private, no-store",
    });
    res.end(data);
  },
);
server.listen(18443, "127.0.0.1");
await once(server, "listening");
try {
  const child = spawn(
    process.execPath,
    ["scripts/android-draft-smoke.mjs", "catalog-fixture"],
    { stdio: "inherit" },
  );
  const [code] = await once(child, "exit");
  assert.equal(code, 0);
  const [first, second] = images.keys();
  assert.deepEqual(requests, [query, first, first, second]);
} finally {
  server.close();
  server.closeAllConnections();
}
