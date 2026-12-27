import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const sharp = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
)("sharp");
const app = "com.calligraphy.learning";
const photo = "/sdcard/Pictures/crop-probe.png";

function adb(...args) {
  return execFileSync("adb", ["-s", "emulator-5554", ...args], {
    timeout: 20000,
    maxBuffer: 16 * 1024 * 1024,
  });
}

function screen() {
  adb("shell", "uiautomator", "dump", "/sdcard/draft.xml");
  const xml = adb("exec-out", "cat", "/sdcard/draft.xml").toString();
  return Array.from(xml.matchAll(/<node\s+([^>]+)/g), ([, attributes]) =>
    Object.fromEntries(
      Array.from(
        attributes.matchAll(/([\w-]+)="([^"]*)"/g),
        ([, key, value]) => [key, value],
      ),
    ),
  );
}

async function find(label, match, scroll = false) {
  let rows;
  for (let i = 0; i < 8; i++) {
    rows = screen();
    const found = rows.find(match);
    if (found) return found;
    if (scroll && i >= 1)
      adb("shell", "input", "swipe", "800", "1900", "800", "900", "400");
    await delay(500);
  }
  console.error(
    rows.map((row) => [row["resource-id"], row.text, row["content-desc"]]),
  );
  throw new Error("Missing control: " + label);
}

const control = (label, scroll = false) =>
  find(
    label,
    (row) =>
      row.package === app &&
      (row.text === label || row["content-desc"] === label),
    scroll,
  );

function tap(row) {
  const [left, top, right, bottom] = row.bounds.match(/\d+/g).map(Number);
  assert.ok(right > left && bottom > top);
  adb(
    "shell",
    "input",
    "tap",
    String(Math.floor((left + right) / 2)),
    String(Math.floor((top + bottom) / 2)),
  );
}

function capture(name) {
  const png = adb("exec-out", "screencap", "-p");
  writeFileSync("draft-" + name + ".png", png);
  return png;
}

async function checkDraft(name) {
  await control("已选择 680 × 680 图片");
  await delay(800);
  const { data, info } = await sharp(capture(name))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Clockwise rotation turns the left red half into the top half.
  let red = 0,
    blue = 0,
    lastRed = -1,
    firstBlue = Infinity;
  for (let i = 0; i < data.length; i += 3) {
    if (data[i] > 215 && data[i + 1] < 55 && data[i + 2] < 55) {
      red++;
      lastRed = i;
    }
    if (data[i + 2] > 215 && data[i] < 55 && data[i + 1] < 55) {
      blue++;
      firstBlue = Math.min(firstBlue, i);
    }
  }
  assert.ok(
    Math.min(red, blue) > info.width * info.height * 0.06 &&
      lastRed < firstBlue,
    "Missing or incorrectly rotated draft",
  );
}

function restart() {
  adb("shell", "am", "start", "-W", "-S", "-n", app + "/.MainActivity");
}

async function exerciseDraft() {
  const fixture = process.env.RUNNER_TEMP + "/crop-probe.png";
  await sharp({
    create: { width: 1000, height: 800, channels: 3, background: "#ff0000" },
  })
    .composite([
      {
        input: {
          create: {
            width: 500,
            height: 800,
            channels: 3,
            background: "#0000ff",
          },
        },
        left: 500,
        top: 0,
      },
    ])
    .png()
    .toFile(fixture);
  adb("push", fixture, photo);
  adb(
    "shell",
    "am",
    "broadcast",
    "-a",
    "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
    "-d",
    "file://" + photo,
  );
  await delay(1500);
  tap(await control("从相册选择"));
  const thumbnail = await find(
    "system photo picker thumbnail",
    (row) =>
      row.package.includes("providers.media") &&
      /:id\/(icon_thumbnail|photo_thumbnail|thumbnail)$/.test(
        row["resource-id"],
      ),
  );
  tap(thumbnail);
  tap(await control("收紧选框", true));
  tap(await control("向右转 90°", true));
  tap(await control("确认裁切", true));
  await checkDraft("cropped");
  tap(await control("显示米字格辅助线"));
  await find(
    "grid enabled",
    (row) =>
      row["content-desc"] === "显示米字格辅助线" && row.checked === "true",
  );
  capture("grid");
  restart();
  await checkDraft("restored");
  await control("已恢复上次保存在本机的草稿。", true);
  tap(await control("放弃本地草稿", true));
  tap(await control("放弃草稿"));
  await control("拍摄单字");
  restart();
  await control("拍摄单字");
  await delay(1500);
  await control("拍摄单字");
  assert.ok(adb("exec-out", "cat", photo).equals(readFileSync(fixture)));
  console.log(
    "PASS: rotated crop, grid, cold restart, discard and original preservation",
  );
}

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.PREVIEW_RUNNER, "github-hosted");
try {
  await exerciseDraft();
} catch (error) {
  capture("failure");
  throw error;
}
