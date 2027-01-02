import assert from "node:assert/strict";
import { checkComparison } from "./android-comparison-check.mjs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { works, scrolls } from "../apps/mobile/src/liang.ts";

const sharp = createRequire(
  new URL("../apps/api/package.json", import.meta.url),
)("sharp");
const app = "com.calligraphy.learning";
const images = "content://media/external_primary/images/media";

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
    const found = rows.find((row) => {
      if (!match(row)) return false;
      const [left, top, right, bottom] = row.bounds.match(/-?\d+/g).map(Number);
      return right > left && bottom > top;
    });
    if (found) return found;
    if (scroll && i >= 1)
      adb("shell", "input", "swipe", "48", "1900", "48", "900", "400");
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
  const [left, top, right, bottom] = row.bounds.match(/-?\d+/g).map(Number);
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

async function openCapture() {
  tap(await control("习字"));
  tap(await control("拍字对比", true));
}

// Exclude the red selection outline. A tappable box alone doesn't mean
// the underlying scan is scaled correctly: it may show only blank paper.
async function checkInk(name, row) {
  const [x, y, right, bottom] = row.bounds.match(/\d+/g).map(Number);
  const inset = Math.ceil((right - x) * 0.1);
  await delay(900);
  const pixels = await sharp(capture(name))
    .extract({
      left: x + inset,
      top: y + inset,
      width: right - x - 2 * inset,
      height: bottom - y - 2 * inset,
    })
    .removeAlpha()
    .greyscale()
    .raw()
    .toBuffer();
  const ink = pixels.filter((value) => value < 105).length / pixels.length;
  assert.ok(
    ink > 0.025 && ink < 0.8,
    name + " missing visible strokes: " + ink,
  );
}

async function checkReview(name, rotated) {
  const row = await control("作品放大画布");
  const [x, y, right, bottom] = row.bounds.match(/\d+/g).map(Number);
  await delay(650);
  const png = capture(name);
  // Top-right is red in the rotated photo, blue in the unrotated one.
  const { channels } = await sharp(png)
    .extract({
      left: Math.round(x + (right - x) * 0.75),
      top: Math.round(y + (bottom - y) * 0.25),
      width: 12,
      height: 12,
    })
    .png()
    .toBuffer()
    .then((buffer) => sharp(buffer).stats());
  assert.ok(
    channels[rotated ? 0 : 2].mean > 200 && channels[rotated ? 2 : 0].mean < 55,
    "Wrong archived photo: " + name,
  );
}

async function registerFixture(name, original) {
  // Register the synthetic image through MediaStore. A successful adb push
  // and scan broadcast alone do not imply that the picker can query it.

  const insert = adb(
    "shell",
    "content",
    "insert",
    "--uri",
    images,
    "--bind",
    "_display_name:s:" + name,
    "--bind",
    "mime_type:s:image/png",
    "--bind",
    "relative_path:s:Pictures/",
    "--bind",
    "is_pending:i:1",
  ).toString();
  assert.doesNotMatch(insert, /Error|Exception/);
  const pending = adb(
    "shell",
    "content",
    "query",
    "--uri",
    images + "?includePending=1",
    "--projection",
    "_id:_display_name",
  ).toString();
  const id = pending
    .split("\n")
    .find((line) => line.includes("_display_name=" + name))
    ?.match(/_id=(\d+)/)?.[1];
  assert.ok(id, "MediaStore did not register the pending fixture: " + pending);
  const uri = images + "/" + id;

  execFileSync(
    "adb",
    ["-s", "emulator-5554", "shell", "-T", "content", "write", "--uri", uri],
    { input: original, timeout: 20000 },
  );
  adb("shell", "content", "update", "--uri", uri, "--bind", "is_pending:i:0");
  const readOriginal = () => adb("exec-out", "content", "read", "--uri", uri);
  assert.ok(
    readOriginal().equals(original),
    "MediaStore fixture bytes changed",
  );
  let details;
  for (let i = 0; i < 20; i++) {
    details = adb(
      "shell",
      "content",
      "query",
      "--uri",
      uri,
      "--projection",
      "is_pending:width:height",
    ).toString();
    if (
      details.includes("is_pending=0") &&
      details.includes("width=1000") &&
      details.includes("height=800")
    )
      break;
    await delay(500);
  }
  assert.match(details, /is_pending=0.*width=1000.*height=800/);

  return readOriginal;
}

async function printedWater() {
  const glyph = await sharp({
    text: {
      text: "水",
      font: "Ma Shan Zheng 320",
      fontfile:
        "apps/mobile/node_modules/@expo-google-fonts/ma-shan-zheng/400Regular/MaShanZheng_400Regular.ttf",
      rgba: true,
    },
  })
    .resize(460, 460, { fit: "contain", background: "#ffffff" })
    .png()
    .toBuffer();
  return sharp({
    create: { width: 1000, height: 800, channels: 3, background: "#ffffff" },
  })
    .composite([{ input: glyph }])
    .png()
    .toBuffer();
}

function draftOption(label) {
  return find(
    label,
    (row) => row.package === app && row["content-desc"]?.startsWith(label),
    true,
  );
}

// Exercise the production picker and reader on licensed scans. These are
// observations, not a representative accuracy estimate or a phone test.
async function checkMuseumReading(findThumbnail) {
  for (const [face, file, char, white] of [
    [2, "liang2", "永"],
    [3, "wen", "水"],
    [4, "song", "水"],
    [4, "song-white", "水", true],
  ]) {
    const box = works[face][char];
    const scan = await sharp(
      "apps/mobile/assets/" + file.replace("-white", "") + ".jpg",
    )
      .extract({ left: box.x, top: box.y, width: box.size, height: box.size })
      .resize(640, 640)
      .extend({
        top: 80,
        bottom: 80,
        left: 180,
        right: 180,
        ...(white ? { background: "white" } : { extendWith: "copy" }),
      })
      .png()
      .toBuffer();
    const readScan = await registerFixture("scan-" + file + ".png", scan);
    restart();
    await openCapture();
    tap(await control("从相册选择", true));
    tap(await findThumbnail());
    tap(await control("确认裁切", true));
    tap(await control("本机识字或更换范字", true));
    tap(await control("本机识字 · 仅供参考"));
    const label = (row) => row.text || row["content-desc"] || "";
    const response = await find(
      "museum recognition result",
      (row) =>
        row.package === app &&
        /^(可能是「|原帖近似「|没有可用的单字候选|本机识字暂不可用)/.test(
          label(row),
        ),
    );
    const candidate =
      label(response).match(/^(?:可能是|原帖近似)「(.)」/)?.[1] ?? null;
    const shot = capture("ocr-" + file);
    const thumb = await control("待核对的草稿");
    const [x, y, r, b] = thumb.bounds.match(/\d+/g).map(Number);
    const actual = await sharp(shot)
      .extract({ left: x, top: y, width: r - x, height: b - y })
      .resize(32, 32)
      .greyscale()
      .raw()
      .toBuffer();
    const expected = await sharp(scan)
      .extract({ left: 100, top: 0, width: 800, height: 800 })
      .resize(32, 32)
      .greyscale()
      .raw()
      .toBuffer();
    const difference =
      actual.reduce((sum, p, i) => sum + Math.abs(p - expected[i]), 0) /
      actual.length;
    assert.ok(
      difference < 15,
      "Unexpected gallery image for " + file + ": " + difference,
    );
    assert.ok(readScan().equals(scan));
    assert.doesNotMatch(label(response), /^本机识字暂不可用/);
    const names = [
      "",
      "",
      "梁启超《对联书法》",
      "文徵明《赐锦诗》",
      "宋理宗《王維詩》",
    ];
    const matchedWork =
      label(response).match(/^原帖近似「.」 · (.+?)。/)?.[1] ?? null;
    const result = {
      source: scrolls[box.axis].id,
      matchedWork,
      expected: char,
      method: label(response).startsWith("原帖近似")
        ? "shape"
        : candidate
          ? "ocr"
          : "none",
      candidate,
      outcome: !candidate
        ? "abstained"
        : candidate === char
          ? "correct"
          : "incorrect",
      difference,
    };
    writeFileSync(
      "draft-ocr-" + file + ".json",
      JSON.stringify(result, null, 2),
    );
    console.log("Museum OCR", JSON.stringify(result));
    assert.equal(
      candidate,
      char,
      "Expected a candidate for the same museum scan",
    );
    tap(response);
    const expectedOption = "草稿选用" + names[face] + char;
    if (result.method === "shape") {
      assert.equal(matchedWork, names[face]);
      await control(
        "根据你点选的「" +
          char +
          "」推荐。以下提示来自原帖，不是对照片的评价。",
        true,
      );
      const first = await draftOption("草稿选用");
      assert.ok(
        first["content-desc"].startsWith(expectedOption),
        "Matched work should appear first",
      );
      capture("matched-" + file);
      if (white) {
        tap(await control("草稿查永"));
        await draftOption("草稿选用梁启超《对联书法》永");
        assert.ok(
          !screen().some((row) => label(row).includes("原帖近似「水」")),
        );
      }
    } else await draftOption(expectedOption);
  }
}

async function pasteFixture(rare = false, history = false) {
  adb(
    "shell",
    "am",
    "start",
    "-W",
    "-n",
    "local.moxi.testinput/.CopyPhrase",
    "--ez",
    "rare",
    String(rare),
  );
  const field = await find(
    "lookup field",
    (row) => row.package === app && row.class === "android.widget.EditText",
  );
  tap(field);
  await delay(650);
  adb("shell", "input", "keyevent", "KEYCODE_PASTE");
  // Some UIAutomator versions replace surrogate pairs in the XML dump.
  if (!rare) await control("山，水 山 書");
  if (!history) tap(await control("查字"));
}

async function checkStudyNavigation() {
  await pasteFixture();
  await control("点选要查的字");
  const choices = () =>
    screen()
      .filter(
        (row) =>
          row.package === app &&
          ["山", "水", "書"].includes(row["content-desc"]),
      )
      .map((row) => row["content-desc"]);
  assert.deepEqual(choices(), ["山", "水", "書"]);
  tap(await control("山"));
  await control("「山」的两种字体");
  tap(await control("水"));
  await control("临写文徵明《赐锦诗》水 · 行楷");
  await control("临写宋理宗《王維詩》水 · 草书");
  capture("phrase-water");
  tap(await control("書"));
  await control("收录「書」的作品");
  adb("shell", "input", "keyevent", "BACK");
  await control("「水」同字对照");
  assert.deepEqual(choices(), ["山", "水", "書"]);
  capture("phrase-return");
  restart();
  await control("开始临摹");
  await pasteFixture(true);
  await control("离线字库暂未收录，试试下方的字。");
  await control("按主题选字");
  capture("rare-search");
  restart();
  await control("开始临摹");
}

async function exerciseDraft() {
  await control("看两种写法");
  tap(await control("跳过引导"));
  await control("换一字");
  restart();
  await control("开始临摹");
  assert.ok(!screen().some((row) => row["content-desc"] === "跳过引导"));
  capture("home-skip");
  await checkStudyNavigation();
  tap(await control("换一字"));
  tap(await control("今天跳过"));
  await control("恢复今日任务");
  restart();
  await control("今日已跳过 · 明天再练");
  tap(await control("恢复今日任务"));
  await control("开始临摹");
  capture("daily-restored");
  tap(await control("查字"));
  await control("请输入一个汉字，例如「永」。");
  await control("按主题选字");
  capture("empty-search");
  tap(await control("查水"));
  await control("「水」同字对照");
  tap(await control("并排放大"));
  tap(await control("放大对照原帖"));
  await control("150% · 复位");
  capture("water-pair-zoom");
  tap(await control("150% · 复位"));
  await control("100% · 复位");
  tap(await control("关闭大图"));
  tap(await control("书家 · 书体"));
  tap(await control("宋理宗"));
  tap(await control("行楷"));
  tap(await control("无匹配原帖 · 清除筛选"));
  await control("并排放大");
  tap(await control("收起原帖筛选"));
  await control("「水」同字对照");
  adb("shell", "input", "keyevent", "BACK");
  await control("开始临摹");
  tap(await control("看梁启超对联书法", true));
  await checkInk("liang", await control("原帖选字永"));
  tap(await control("全屏看帖"));
  tap(await control("看左轴"));
  await control("清");
  tap(await control("看右轴"));
  tap(await control("放大"));
  await control("150% · 复位");
  capture("scroll-zoom");
  tap(await control("150% · 复位"));
  await control("100% · 复位");
  tap(await control("永"));
  await control("查「永」");
  tap(await control("收藏"));
  await control("取消收藏");
  tap(await control("加入字单"));
  await control("查看字单");
  const focusPixels = async (name) => {
    await delay(900);
    const frame = sharp(capture(name));
    const { width, height } = await frame.metadata();
    return frame
      .extract({
        left: Math.floor(width * 0.2),
        top: Math.floor(height * 0.25),
        width: Math.floor(width * 0.6),
        height: Math.floor(height * 0.3),
      })
      .greyscale()
      .resize(96, 96)
      .raw()
      .toBuffer();
  };
  const beforeBackground = await focusPixels("scroll-focus");
  assert.ok(
    Math.max(...beforeBackground) - Math.min(...beforeBackground) > 75,
    "Blank focused view",
  );
  adb("shell", "input", "keyevent", "HOME");
  await delay(900);
  adb("shell", "am", "start", "-W", "-n", app + "/.MainActivity");
  await control("查「永」");
  await control("查看字单");
  const afterBackground = await focusPixels("scroll-restored");
  const difference = beforeBackground.reduce(
    (sum, v, i) => sum + Math.abs(v - afterBackground[i]),
    0,
  );
  assert.ok(
    difference / beforeBackground.length < 5,
    "Focused print changed after background",
  );
  tap(await control("取消收藏"));
  await control("收藏");
  tap(await control("查看字单"));
  await control("按顺序临写 · 1 字");
  await control("永 · 梁启超《对联书法》");
  tap(await control("移出"));
  await control("按顺序临写 · 0 字");
  adb("shell", "input", "keyevent", "BACK");
  await control("全屏看帖");
  tap(await control("全屏看帖"));
  await control("查「永」");
  await control("加入字单");
  tap(await control("临写「永」"));
  await control("梁启超《对联书法》 · 馆藏局部");
  await control("记一次练习", true);
  adb("shell", "input", "keyevent", "BACK");
  await control("查「永」");
  await control("临写「永」");
  const afterPractice = await focusPixels("scroll-practice-return");
  const practiceDifference = beforeBackground.reduce(
    (sum, v, i) => sum + Math.abs(v - afterPractice[i]),
    0,
  );
  assert.ok(
    practiceDifference / beforeBackground.length < 5,
    "Returned to a different original after direct practice",
  );
  tap(await control("关闭"));
  tap(await control("原帖选字永"));
  await control("临写原帖");
  capture("liang-yong");
  tap(await control("临写原帖"));
  await control("梁启超《对联书法》 · 馆藏局部");
  restart();
  tap(await control("同字对照 · 文徵明与宋理宗的「水」", true));
  await control("临写文徵明《赐锦诗》水 · 行楷");
  await delay(900);
  capture("water");
  tap(await control("临写宋理宗《王維詩》水 · 草书"));
  await control("宋理宗《王維詩》 · 馆藏局部");
  await control("记一次练习");
  capture("song-practice");
  tap(await control("田字格"));
  capture("song-square");
  tap(await control("米字格"));
  restart();
  await control("临写「水」");
  await control("宋理宗《王維詩》");
  capture("resume-home");
  tap(await control("继续练习"));
  await control("宋理宗《王維詩》 · 馆藏局部");
  adb("shell", "input", "keyevent", "BACK");
  await control("继续练习");
  tap(await control("碑帖"));
  await control("按书家看帖");
  capture("gallery");
  await control("可临写 3 件 · 仅释文 8 件");
  tap(await control("朝代 · 书体"));
  tap(await control("宋"));
  tap(await control("草书"));
  tap(await control("只看可临写"));
  await control("可临写 1 件 · 仅释文 0 件", true);
  capture("gallery-filtered");
  adb("shell", "input", "swipe", "48", "580", "48", "1850", "500");
  await delay(500);
  tap(await control("收起筛选"));
  tap(await control("宋理宗"));
  await control("打开宋理宗《王維詩》", true);
  capture("offline-author");
  tap(await control("打开宋理宗《王維詩》"));
  await checkInk("song", await control("原帖选字水", true));
  tap(await control("原帖选字水"));
  await control("放大查看宋理宗《王維詩》水");
  await control("临写文徵明《赐锦诗》水 · 行楷");
  capture("song-water-first");
  adb("shell", "input", "keyevent", "BACK");
  await checkInk("song-return", await control("原帖选字水"));
  await control("宋理宗《王維詩》");
  restart();
  tap(await control("文徵明《赐锦诗》", true));
  await control("查金");
  await control("查自");
  tap(await control("查天"));
  await control("放大查看文徵明《赐锦诗》天");
  adb("shell", "input", "swipe", "48", "1650", "48", "1130", "800");
  await delay(600);
  const position = await control("查看原帖位置");
  capture("lookup-before");
  tap(position);
  // No swipe: a jump to the end of the scroll should expose the whole glyph.
  const endGlyph = await control("原帖选字天");
  const [leftEdge, topEdge, rightEdge, bottomEdge] = endGlyph.bounds
    .match(/\d+/g)
    .map(Number);
  assert.ok(Math.abs(rightEdge - leftEdge - (bottomEdge - topEdge)) <= 2);
  await checkInk("wen-tian", endGlyph);
  adb("shell", "input", "keyevent", "BACK");
  const buttonTop = (row) => Number(row.bounds.match(/\d+/g)[1]);
  const initialPosition = await control("查看原帖位置");
  await delay(400);
  const restoredPosition = await control("查看原帖位置");
  console.log(
    "Lookup button top (before, first frame, settled)",
    buttonTop(position),
    buttonTop(initialPosition),
    buttonTop(restoredPosition),
  );
  assert.ok(
    Math.abs(buttonTop(restoredPosition) - buttonTop(position)) < 8,
    "lost lookup scroll offset",
  );
  capture("lookup-restored");
  adb("shell", "input", "keyevent", "BACK");
  await checkInk("source-restored", await control("原帖选字天"));
  restart();
  tap(await control("查字页"));
  tap(await control("查山"));
  await control("查字结果");
  adb("shell", "input", "keyevent", "BACK");
  await control("按主题选字");
  tap(await control("查山"));
  tap(await control("查「山」的碑帖出处"));
  tap(await control("黄庭坚"));
  await control("「山」 · 释文第 2 段，第 2 字", true);
  capture("collection");
  adb("shell", "input", "keyevent", "BACK");
  await control("选作范字");
  capture("library");
  tap(await control("放大查看马善政体山"));
  tap(await control("放大示范字"));
  await control("150% · 复位");
  capture("inspect");
  tap(await control("150% · 复位"));
  await control("100% · 复位");
  adb("shell", "input", "keyevent", "BACK");
  tap(await control("加入字单"));
  tap(await control("查看字单"));
  await control("按顺序临写 · 1 字");
  capture("practice-list");
  tap(await control("开始字单"));
  await control("字单 · 1 / 1", true);
  restart();
  tap(await control("我的"));
  await control("练习记录 · 0");
  tap(await control("我的字单 · 1"));
  await control("继续字单");
  tap(await control("移出"));
  await control("按顺序临写 · 0 字");
  tap(await control("查字添加"));
  tap(await control("查山"));
  await control("马善政体");
  tap(await control("收藏"));
  tap(await control("选作范字"));
  tap(await control("田字格"));
  const sheet = await find("square practice sheet", (node) =>
    node["resource-id"]?.endsWith("study-sheet"),
  );
  const [left, top, right, bottom] = sheet.bounds.match(/\d+/g).map(Number);
  assert.ok(
    Math.abs(right - left - (bottom - top)) <= 2,
    "Practice sheet is distorted",
  );
  capture("practice");
  tap(await control("记一次练习", true));
  await control("已记下第 1 次临写，可在「我的」复习。", true);
  restart();
  tap(await control("继续练习"));
  await control("临写「山」");
  await find(
    "restored practice grid",
    (row) =>
      row.package === app &&
      row["content-desc"] === "田字格" &&
      row.selected === "true",
  );
  capture("grid-restored");
  tap(await control("我的"));
  await control("练习记录 · 1");
  await control("收藏 · 1");
  await find(
    "Chinese practice date with local time",
    (row) =>
      row.package === app &&
      /^\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/.test(row.text),
  );
  capture("profile");
  tap(await control("练习日历"));
  await control("练习 1 天 · 1 个字 · 1 次");
  capture("calendar");
  tap(await control("上个月"));
  await control("这个月还没有练习记录。", true);
  tap(await control("下个月"));
  await control("练习 1 天 · 1 个字 · 1 次");
  tap(await control("全部记录"));
  assert.match(process.env.GITHUB_RUN_NUMBER, /^[1-9]\d*$/);
  const edition = process.env.EXPO_PUBLIC_CATALOG_URL
    ? "联网目录版"
    : "离线预览版";
  await control(edition + " · " + process.env.GITHUB_RUN_NUMBER, true);
  await control("高清原帖缓存 · 0 B");
  capture("version");
  tap(await control("再练"));
  await control("临写「山」");
  await control("马善政体 · 字体示范");
  capture("practice-again");
  tap(await control("我的"));
  tap(await control("取消收藏"));
  await control("收藏 · 0");
  tap(await control("标为重点复习", true));
  await control("取消重点复习", true);
  restart();
  tap(await control("我的"));
  await control("收藏 · 0");
  await control("练习记录 · 1");
  tap(await control("取消重点复习", true));
  await control("标为重点复习", true);
  capture("unfavorite-restored");
  await openCapture();
  tap(await control("拍摄单字"));
  tap(
    await find(
      "Android camera permission denial",
      (row) =>
        row.package.endsWith(".permissioncontroller") &&
        row["resource-id"]?.endsWith(":id/permission_deny_button"),
    ),
  );
  await control("需要相机权限");
  capture("camera-denied");
  tap(await control("取消"));
  const { original, readOriginal, findThumbnail } = await createRotatedDraft();
  await continueDraft(original, readOriginal, findThumbnail);
}
async function createRotatedDraft() {
  await control("从相册选择");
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
  const original = readFileSync(fixture);
  const readOriginal = await registerFixture("crop-probe.png", original);
  tap(await control("从相册选择"));
  const findThumbnail = () =>
    find(
      "system photo picker thumbnail",
      (row) =>
        row.package.includes("providers.media") &&
        /:id\/(icon_thumbnail|photo_thumbnail|thumbnail)$/.test(
          row["resource-id"],
        ),
    );
  tap(await findThumbnail());
  tap(await control("收紧选框", true));
  tap(await control("向右转 90°", true));
  tap(await control("确认裁切", true));
  await checkDraft("cropped");
  return { original, readOriginal, findThumbnail };
}
async function continueDraft(original, readOriginal, findThumbnail) {
  tap(await control("显示米字格辅助线"));
  await find(
    "grid enabled",
    (row) =>
      row["content-desc"] === "显示米字格辅助线" && row.checked === "true",
  );
  capture("grid");
  tap(await control("保存「山」到我的作品", true));
  await control("已保存到「我的」");
  tap(await control("知道了"));
  tap(await control("对照「山」", true));
  await control("与示范字对比", true);
  await control("马善政体示范：山", true);
  capture("study-side");
  tap(await control("叠加"));
  await control("顺时针旋转示范字", true);
  capture("study-overlay");
  tap(await control("并排"));
  adb("shell", "input", "swipe", "48", "700", "48", "1900", "400");
  await control("拍摄对照图", true);
  tap(await control("从相册添加对照图", true));
  tap(await findThumbnail());
  await control("裁切对照图 · 保留原草稿");
  tap(await control("确认裁切", true));
  await control("本地作品对比", true);
  await control("放大对照图", true);
  await checkComparison(capture("side"), "side");
  tap(await control("叠加"));
  const rotate = await control("顺时针旋转对照图", true);
  await checkComparison(capture("overlay"), "overlay");
  tap(rotate);
  await control("100% · 5° · X 0 / Y 0", true);
  tap(await control("恢复默认对齐", true));
  await control("100% · 0° · X 0 / Y 0", true);
  await checkComparison(capture("reset"), "overlay");
  tap(await control("并排"));
  const replace = async () => {
    tap(await control("从相册更换对照图"));
    tap(await findThumbnail());
    await control("裁切对照图 · 保留原草稿");
    tap(await control("向左转 90°", true));
  };
  await replace();
  tap(await control("取消", true));
  await control("放大对照图", true);
  await checkComparison(capture("cancelled"), "side");
  await replace();
  tap(await control("确认裁切", true));
  await control("放大对照图", true);
  await checkComparison(capture("replaced"), "replaced");
  tap(await control("移除对照图，恢复示范字"));
  await control("马善政体示范：山", true);
  restart();
  await openCapture();
  await checkDraft("restored");
  await control("从相册添加对照图", true);
  await control("已恢复上次保存在本机的草稿。", true);
  tap(await control("放弃本地草稿", true));
  tap(await control("放弃草稿"));
  await control("拍摄单字");
  restart();
  await openCapture();
  tap(await control("从相册选择"));
  tap(await findThumbnail());
  tap(await control("确认裁切", true));
  tap(await control("保存「山」到我的作品", true));
  await control("已保存到「我的」");
  tap(await control("知道了"));
  tap(await control("放弃本地草稿", true));
  tap(await control("放弃草稿"));
  await control("拍摄单字");
  restart();
  tap(await control("我的"));
  tap(await control("我的作品"));
  await pasteFixture(true, true);
  await control("当前范围没有这些字的记录。");
  tap(await control("清除筛选"));
  await pasteFixture(false, true);
  await control("匹配记录 · 2");
  tap(await control("清除筛选"));
  await control("本次作品：山", true);
  await control("上一次：山");
  capture("album");
  tap(await control("放大对比", true));
  tap(await control("放大作品"));
  await control("150% · 复位");
  await checkReview("review-current", false);
  tap(await control("上一次"));
  await control("150% · 复位");
  await checkReview("review-zoom", true);
  tap(await control("关闭大图"));
  tap(await control("删除记录", true));
  tap(await control("删除"));
  await control("放大作品", true);
  tap(await control("删除记录", true));
  tap(await control("删除"));
  await control(
    "选好范字，在「习字 → 拍字对比」裁切后，点保存即可在这里复盘。",
  );
  restart();
  tap(await control("我的"));
  await control("练习记录 · 1");
  await openCapture();
  await control("拍摄单字");
  await delay(1500);
  await control("拍摄单字");
  restart();
  tap(await control("看梁启超对联书法", true));
  tap(await control("原帖选字永"));
  tap(await control("临写原帖", true));
  tap(await control("拍字对比", true));
  tap(await control("从相册选择", true));
  tap(await findThumbnail());
  tap(await control("确认裁切", true));
  tap(await control("对照「永」", true));
  tap(await control("本机测量 · 对照原帖宽高", true));
  await control("照片里是「永」吗？");
  tap(await control("先手动对照"));
  await control("请先确认是同一个字。只测量墨迹外框，不识字、不上传。", true);
  tap(await control("本机测量 · 对照原帖宽高", true));
  tap(await control("是同一个字"));
  await control(
    "墨迹边界不够清晰，暂不比较。请用浅色无格纸，避开阴影，四周留白，或直接并排观察。",
    true,
  );
  capture("measurement-rejected");
  restart();
  await openCapture();
  tap(await control("本机识字或更换范字", true));
  await control("待核对的草稿");
  tap(await control("本机识字 · 仅供参考"));
  await control("没有可用的单字候选，请手动输入，或重新裁切。");
  capture("ocr-abstained");
  tap(await control("草稿查水"));
  await draftOption("草稿选用文徵明《赐锦诗》水");
  await draftOption("草稿选用宋理宗《王維詩》水");
  capture("reference-picker");
  tap(await draftOption("草稿选用宋理宗《王維詩》水"));
  await control("对照「水」", true);
  restart();
  await openCapture();
  await control("对照临写「水」");
  await control("保存「水」到我的作品", true);
  tap(await control("对照「水」", true));
  await control(
    "「水」 · 宋理宗《王維詩》 · 馆藏局部，叠加时可调节原帖透明度。",
    true,
  );
  capture("reference-restored");
  // Font-rendered input verifies the native integration, not handwriting accuracy.
  const water = await printedWater();
  const readWater = await registerFixture("printed-water.png", water);
  restart();
  await openCapture();
  tap(await control("从相册选择", true));
  tap(await findThumbnail());
  tap(await control("确认裁切", true));
  await control("保存「永」到我的作品", true);
  tap(await control("本机识字或更换范字", true));
  tap(await control("本机识字 · 仅供参考"));
  const candidate = await control("可能是「水」。点此查字，或在下方手动改字。");
  capture("ocr-water");
  tap(candidate);
  await control(
    "根据你点选的「水」推荐。以下提示来自原帖，不是对照片的评价。",
    true,
  );
  await draftOption("草稿选用宋理宗《王維詩》水");
  capture("ocr-prompts");
  tap(await draftOption("草稿选用文徵明《赐锦诗》水"));
  tap(await control("对照「水」", true));
  tap(await control("本机测量 · 对照原帖宽高", true));
  await control("照片里是「水」吗？");
  tap(await control("是同一个字"));
  await find(
    "measured printed water against Wen",
    (row) =>
      row.package === app &&
      [row.text, row["content-desc"]].some(
        (v) => v?.includes("墨迹宽 ÷ 高：本次") && v.includes("原帖 0.98"),
      ),
    true,
  );
  capture("measured-water");
  assert.ok(readWater().equals(water));
  assert.ok(readOriginal().equals(original));
  await checkMuseumReading(findThumbnail);
  console.log(
    "PASS: rotated crop, grid, comparison, reset, cancelled and confirmed replacement, cold restart, discard and original preservation",
  );
}

assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.PREVIEW_RUNNER, "github-hosted");
// Final pass on the disposable Android 35 emulator only. No phone settings.
async function compactHome() {
  const scale = adb("shell", "settings", "get", "system", "font_scale")
    .toString()
    .trim();
  assert.match(scale, /^(?:null|\d+(?:\.\d+)?)$/);
  try {
    adb("shell", "wm", "size", "720x1520");
    adb("shell", "settings", "put", "system", "font_scale", "1.35");
    restart();
    await find(
      "compact lookup field",
      (row) => row.package === app && row.class === "android.widget.EditText",
    );
    const bounds = [];
    for (const name of ["首页", "碑帖", "查字页", "习字", "我的"]) {
      const tab = await find(
        name,
        (row) => row.package === app && row["content-desc"] === name,
      );
      const [x, y, right, bottom] = tab.bounds.match(/-?\d+/g).map(Number);
      assert.ok(
        x >= 0 &&
          right <= 720 &&
          y > 0 &&
          bottom <= 1520 &&
          right > x &&
          bottom > y,
      );
      assert.ok(!bounds.length || bounds.at(-1) <= x);
      bounds.push(right);
    }
    capture("compact-home");
    tap(await control("查字页"));
    tap(await control("查水", true));
    await control("并排放大", true);
    capture("compact-water");
    restart();
    tap(await control("碑帖"));
    await control("按书家看帖");
    tap(await control("只看可临写"));
    tap(await control("打开梁启超《对联书法》"));
    tap(await control("全屏看帖"));
    tap(await control("永"));
    await control("临写「永」");
    const visible = screen();
    for (const name of ["查「永」", "临写「永」", "收藏", "加入字单"]) {
      const button = visible.find(
        (row) => row.package === app && row["content-desc"] === name,
      );
      assert.ok(button, "Missing compact action: " + name);
      const [x, y, right, bottom] = button.bounds.match(/-?\d+/g).map(Number);
      assert.ok(
        x >= 0 &&
          right <= 720 &&
          y >= 0 &&
          bottom <= 1520 &&
          right - x >= 100 &&
          bottom - y >= 100,
        "Clipped compact action: " + name,
      );
    }
    await checkInk("compact-scroll", await control("整帖画布"));
    tap(await control("临写「永」"));
    await control("梁启超《对联书法》 · 馆藏局部");
    adb("shell", "input", "keyevent", "BACK");
    await control("查「永」");
    await checkInk("compact-scroll-return", await control("整帖画布"));
  } finally {
    adb("shell", "wm", "size", "reset");
    if (scale === "null")
      adb("shell", "settings", "delete", "system", "font_scale");
    else adb("shell", "settings", "put", "system", "font_scale", scale);
  }
}
const catalogFixture = process.argv[2] === "catalog-fixture";
async function exerciseUpgrade() {
  function installation(version) {
    const info = adb("shell", "dumpsys", "package", app).toString();
    assert.ok(
      info.includes("versionName=0.1." + version + "\n") ||
        info.includes("versionName=0.1." + version + "\r"),
    );
    const stamp = info.match(/firstInstallTime=([^\r\n]+)/)?.[1];
    assert.ok(stamp);
    console.log("Installed", version, stamp);
    return stamp;
  }
  const stamp = installation(119);
  restart();
  tap(await control("字库"));
  tap(await control("查山"));
  tap(await control("收藏", true));
  tap(await control("选作范字", true));
  tap(await control("田字格"));
  tap(await control("记一次练习", true));
  await control("已记下第 1 次临写，可在「我的」复习。", true);
  restart();
  await openCapture();
  const { readOriginal, original } = await createRotatedDraft();
  tap(await control("保存「山」到我的作品", true));
  await control("已保存到「我的」");
  tap(await control("知道了"));
  restart();
  tap(await control("我的"));
  await control("收藏 · 1");
  await control("练习记录 · 2", true);
  capture("upgrade-before");
  adb("shell", "am", "force-stop", app);
  adb("install", "-r", "candidate/calligraphy-preview.apk");
  assert.equal(installation(141), stamp);
  restart();
  tap(await control("继续练习"));
  await control("临写「山」");
  await find(
    "retained grid",
    (row) => row["content-desc"] === "田字格" && row.selected === "true",
  );
  capture("upgrade-grid");
  tap(await control("我的"));
  await control("收藏 · 1");
  await control("练习记录 · 2", true);
  capture("upgrade-after");
  tap(await control("我的作品"));
  await control("本次作品：山", true);
  tap(await control("放大作品", true));
  await checkReview("upgrade-photo", true);
  tap(await control("关闭大图"));
  restart();
  await openCapture();
  await checkDraft("upgrade-restored");
  await control("已恢复上次保存在本机的草稿。", true);
  assert.ok(readOriginal().equals(original));
  console.log(
    "PASS: 119 upgrade preserved install time, grid, favorite, history, artwork, draft and original",
  );
}
async function exerciseCatalog() {
  assert.equal(process.env.PREVIEW_RUNNER, "github-hosted");
  restart();
  tap(await control("看两种写法"));
  tap(await control("联网查「水」"));
  await control("收起在线结果");
  capture("catalog-results");
  tap(await control("加载字图 · 全屏临写", true));
  const single = await control("在线范字放大画布");
  await checkInk("catalog-single", single);
  tap(await control("米字格"));
  tap(await control("放大在线范字"));
  await control("150% · 复位");
  capture("catalog-grid");
  tap(await control("关闭大图"));
  tap(await control("选作对照左图", true));
  tap(await control("联网并排 · 以此为右图", true));
  for (const author of ["文徵明", "宋理宗"]) {
    const panel = await find(
      author,
      (row) =>
        row["content-desc"]?.startsWith(author) &&
        row["content-desc"].endsWith("对照画布"),
    );
    await checkInk(
      "catalog-pair-" + (author === "文徵明" ? "left" : "right"),
      panel,
    );
  }
  tap(await control("放大在线对照"));
  await control("150% · 复位");
  capture("catalog-pair-zoom");
  tap(await control("查看出处"));
  await control("返回对照");
  assert.equal(
    screen().filter((row) => row.text?.includes("仅供模拟器验证")).length,
    2,
  );
  capture("catalog-credits");
  tap(await control("返回对照"));
  await control("150% · 复位");
  tap(await control("关闭大图"));
  adb("shell", "input", "swipe", "48", "750", "48", "2000", "250");
  await control("取消左图选择", true);
  tap(await control("联网并排 · 以此为右图", true));
  await control("未能加载两张字图，可重试或重新查询目录。", true);
  assert.ok(!screen().some((row) => row["content-desc"]?.endsWith("对照画布")));
  capture("catalog-withdrawn");
  adb("shell", "input", "swipe", "48", "650", "48", "2100", "200");
  tap(await control("收起在线结果"));
  tap(await control("联网查「水」"));
  tap(await control("取消加载"));
  tap(await control("联网查「水」"));
  const unavailable = "目录暂不可用，请重试或继续使用离线字库。";
  await control(unavailable);
  await delay(10500);
  await control(unavailable);
  assert.ok(!screen().some((row) => row["content-desc"] === "收起在线结果"));
  capture("catalog-retry");
  tap(await control("并排放大", true));
  await control("放大对照原帖");
  await control("关闭大图");
  capture("catalog-offline-fallback");
  for (const cached of [false, true]) {
    restart();
    tap(await control("碑帖"));
    tap(await control(cached ? "查看本地缓存" : "联网下载 · 517 KB", true));
    await control("高清原帖 · 拖动看帖，双指缩放");
    await checkInk(
      cached ? "catalog-cache-reopen" : "catalog-download",
      await control("整帖画布"),
    );
    tap(await control("关闭"));
  }
  tap(await control("我的"));
  await control("高清原帖缓存 · 517 KB", true);
  capture("catalog-cache-size");
  tap(await control("清理原帖缓存", true));
  tap(await control("清理"));
  await control("高清原帖缓存 · 0 B", true);
  assert.ok(!screen().some((row) => row["content-desc"] === "清理原帖缓存"));
  capture("catalog-cache-clear");
  tap(await control("碑帖"));
  tap(await control("查看本地缓存", true));
  await control("本机没有可用缓存，可联网下载。", true);
  capture("catalog-cache-miss");
}
try {
  if (catalogFixture) await exerciseCatalog();
  else if (process.argv[2] === "upgrade-fixture") await exerciseUpgrade();
  else {
    await exerciseDraft();
    await compactHome();
  }
} catch (error) {
  capture(catalogFixture ? "catalog-failure" : "failure");
  throw error;
}
