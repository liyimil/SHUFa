import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { chromium } = createRequire(
  new URL("../apps/web/package.json", import.meta.url),
)("@playwright/test");
const batch = process.argv[2];
assert.match(batch, /^[a-f0-9]{12}$/);
const base = resolve("build/phase3-cma/review-" + batch);
const original = JSON.parse(await readFile(base + ".template.json", "utf8"));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true, acceptDownloads: true });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("request", (r) => {
    if (!r.url().startsWith("file:")) errors.push(r.url());
  });
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(base + ".edit.html").href);
  await page.waitForSelector("#accept:enabled");
  assert.equal(await page.inputValue("#observed_character"), "");
  await page.fill("#reviewer", "fixture");
  await page.click("#reject");
  assert.match(await page.innerText("#message"), /退回原因/);
  await page.fill("#note", "test");
  await page.click("#next");
  assert.match(await page.innerText("#message"), /尚未记录/);
  await page.click("#reject");
  await page.fill("#observed_character", "水");
  await page.fill("#canonical_character", "水");
  await page.fill("#image_quality", "90");
  await page.fill("#beginner_weight", "50");
  await page.selectOption("#authenticity_grade", "A_ORIGINAL");
  await page.click("#context");
  await page.click("#accept");
  const download = page.waitForEvent("download");
  await page.click("#export");
  const rows = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  assert.equal(rows.length, original.length);
  assert.equal(rows[0].decision, "reject");
  assert.equal(rows[1].decision, "accept");
  assert.deepEqual(rows.slice(2), original.slice(2));
  await page.reload();
  const load = (data) =>
    page.setInputFiles("#load", {
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await load([...rows].reverse());
  await page.locator("#message").filter({ hasText: "无法载入" }).waitFor();
  await load(rows);
  await page.locator("#progress").filter({ hasText: "已记录 2 /" }).waitFor();
  assert.ok((await page.innerText("#identity")).includes(original[2].id));
  assert.equal(await page.inputValue("#reviewer"), "fixture");
  const chen = original.findIndex((row) => row.accession === "2004.65");
  if (chen >= 0) {
    await page.selectOption("#jump", String(chen));
    await page.locator("#accept:enabled").waitFor({ timeout: 8000 });
    assert.match(await page.innerText("#source"), /陈继儒/);
    const sharp = createRequire(
      new URL("../apps/mobile/package.json", import.meta.url),
    )("sharp");
    const canvas = await page.locator("#crop").screenshot();
    const pixels = await sharp(canvas)
      .resize(200, 200)
      .extract({ left: 75, top: 75, width: 50, height: 50 })
      .greyscale()
      .raw()
      .toBuffer();
    assert.ok(Math.max(...pixels) - Math.min(...pixels) > 80);
  }
  const rubbing = original.findIndex((row) => row.accession === "1991.380");
  assert.ok(rubbing > 1);
  await page.selectOption("#jump", String(rubbing));
  assert.match(await page.innerText("#source"), /十七帖/);
  const disabled = (value) =>
    page
      .locator('#authenticity_grade option[value="' + value + '"]')
      .evaluate((option) => option.disabled);
  assert.equal(await disabled("A_ORIGINAL"), true);
  assert.equal(await disabled("C_MODERN_COPY"), true);
  assert.equal(await disabled("B_RUBBING_OR_AUTHORIZED_EDITION"), false);
  await page.selectOption("#jump", "0");
  assert.equal(await disabled("A_ORIGINAL"), false);
  const invalid = structuredClone(rows);
  for (const key of [
    "decision",
    "reviewer",
    "reviewedAt",
    "authenticity_grade",
    "observed_character",
    "canonical_character",
    "image_quality",
    "beginner_weight",
  ])
    invalid[rubbing][key] = rows[1][key];
  await load(invalid);
  await page
    .locator("#message")
    .filter({ hasText: "馆藏拓本不能标为原作" })
    .waitFor({ timeout: 3000 });
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline editor: blank start, navigation guard, reject, accept, export, source mismatch, resume, rubbing restrictions; " +
      rows.length +
      " rows",
  );
} finally {
  await browser.close();
}
