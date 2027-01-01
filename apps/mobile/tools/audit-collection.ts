import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { reviewSheet } from "./review-sheet";
import { reconcile } from "./reconcile";
import { previewCsv } from "./review-export";
import { mkdtempSync } from "node:fs";
import sharp from "sharp";
import { museumFaces, works, scriptStyles, scrolls } from "../src/liang";
import { works as index } from "../src/collection";
import { fonts } from "../src/study";
import { sealGrid } from "./seal-grid";
import { yangReading } from "./yang-readings";
import { tiebaoCells } from "./tiebao";
import {
  sources,
  matchAuthors,
  namedArtist,
  requiredGrade,
  pendingStyles,
} from "./review-sources";
import { metColumns } from "./met-columns";
import { shiCells } from "./shi-chen";
import { zhengCells } from "./zheng-fu";

async function audit() {
  const positions = new Set<string>();
  const letters = new Map<string, Set<string>>();
  for (const face of museumFaces)
    for (const [char, box] of Object.entries(works[face])) {
      const key = scrolls[box.axis].id + ":" + box.order;
      if (positions.has(key)) throw Error("Repeated position " + key);
      positions.add(key);
      const authors = letters.get(char) ?? new Set<string>();
      authors.add(fonts[face].split("《")[0]!);
      letters.set(char, authors);
    }
  const comparisons = [...letters]
    .filter(([, authors]) => authors.size >= 2)
    .map(([char]) => char);
  console.log(
    JSON.stringify({
      previewOnly: {
        works: museumFaces.length,
        authors: new Set(museumFaces.map((f) => fonts[f].split("《")[0])).size,
        scripts: museumFaces.map((f) => scriptStyles[f]),
        positions: positions.size,
        distinct: letters.size,
        comparisons,
      },
      transcriptionOnly: index.length,
      pending: {
        works: new Set(sources.map((s) => s.workId)).size,
        files: sources.length,
        namedArtists: new Set(sources.map((s) => s.artist).filter(namedArtist))
          .size,
      },
    }),
  );
  const compare = process.argv.indexOf("--compare");
  const prepare = process.argv.indexOf("--preview-csv");
  if (
    prepare !== -1 &&
    (compare === -1 ||
      prepare !== compare + 3 ||
      process.argv.length !== prepare + 2)
  )
    throw Error(
      "Expected --compare first.json second.json --preview-csv selection.json",
    );
  const sheet = process.argv.includes("--sheet") || compare !== -1;
  if (!process.argv.includes("--files") && !sheet) return;
  const cells = [];
  for (const source of sources) {
    const path = "../../build/phase3-cma/" + source.id + ".jpg";
    const bytes = readFileSync(path);
    if (
      bytes.length !== source.bytes ||
      createHash("sha256").update(bytes).digest("hex") !== source.sha256
    )
      throw Error("File mismatch: " + path);
    const scan = sharp(bytes);
    const info = await scan.metadata();
    if (
      info.format !== "jpeg" ||
      info.width !== source.width ||
      info.height !== source.height
    )
      throw Error("Scan mismatch: " + path);
    for (const box of metColumns(source.id, source.width, source.height))
      cells.push({
        ...box,
        accession: source.accession,
        review: "pending",
        ...(source.id === 45684 || source.id === 49174
          ? { note: "扇面中段 · 列号为局部序号，复核斜列裁边、邻字和金笺斑纹" }
          : source.id === "DP-24438-002"
            ? { note: "长卷分段图 · 核对右上印、原字和句读" }
            : source.id === 45780
              ? {
                  note: "小楷 · 原字像素较少，核查点画、格线与清晰度，不清晰则退回",
                }
              : source.id === "163506-full"
                ? { note: "长卷右段 · 馆方书体描述不一致，核查连笔分界" }
                : source.id === 64029
                  ? { note: "现代拓片 · 核查磨损、格线及邻字" }
                  : source.id === 39899
                    ? {
                        note: "十三世纪拓本 · 核查白字连笔、缺损及朱色旁释，勿将旁释计作范字",
                      }
                    : source.id === 829393
                      ? {
                          note: "草书 · 核对牵丝、上下字分界与右上印；不可分割时退回",
                        }
                      : {}),
      });
    if (source.workId === "1992.166.2a–ff") {
      for (const box of shiCells(String(source.id), source.width))
        cells.push({ ...box, accession: source.accession, review: "pending" });
    }
    if (source.id === 65630) {
      for (const box of zhengCells(source.width, source.height))
        cells.push({ ...box, accession: source.accession, review: "pending" });
    }
    if (source.accession === "2001.42") {
      const gray = await scan.greyscale().raw().toBuffer();
      for (const box of tiebaoCells(gray, source.width, source.height))
        cells.push({ ...box, accession: source.accession, review: "pending" });
    }
    if (source.workId === "1999.174") {
      const panel = Number(source.accession.split(".").at(-1));
      const rgb = await scan
        .removeAlpha()
        .toColourspace("srgb")
        .raw()
        .toBuffer();
      for (const box of sealGrid(rgb, source.width, source.height, panel)) {
        cells.push({
          ...box,
          ...yangReading(box),
          accession: source.accession,
          review: "pending",
          inspectStamp: panel >= 2 && box.column === 1 && box.row === 12,
        });
      }
    }
  }
  const readings = new Set(
    cells.flatMap((c) => ("reading" in c && c.reading ? [c.reading] : [])),
  );
  const positioned = new Set(cells.map((c) => c.accession));
  const scans = sources.filter((s) => positioned.has(s.accession));
  const worksWithPositions = new Set(scans.map((s) => s.workId));
  console.log(
    JSON.stringify({
      checked: sources.length,
      pendingWithPositions: {
        works: worksWithPositions.size,
        namedArtists: new Set(scans.map((s) => s.artist).filter(namedArtist))
          .size,
        scans: scans.length,
        styles: pendingStyles(positioned),
        unpositionedWorks: [
          ...new Set(
            sources
              .map((s) => s.workId)
              .filter((id) => !worksWithPositions.has(id)),
          ),
        ],
      },
      proposedDistinct: readings.size,
      possibleMatches: [
        ...new Set(
          cells.flatMap((c) => {
            const source = sources.find((s) => s.accession === c.accession)!;
            return "reading" in c &&
              c.reading &&
              matchAuthors(letters, source.artist, c.reading).length
              ? [c.reading]
              : [];
          }),
        ),
      ],
      unlabelled: cells.filter((c) => !("reading" in c) || !c.reading).length,
      inspectEdge: cells.filter((c) => "inspectEdge" in c && c.inspectEdge)
        .length,
      unreviewedCells: cells.length,
      inspectStamp: cells.filter((c) => "inspectStamp" in c && c.inspectStamp)
        .length,
    }),
  );
  if (process.argv.includes("--positions")) console.log(JSON.stringify(cells));
  if (sheet) {
    const { html, records, pairedReadings, priority } = reviewSheet(
      cells,
      letters,
    );
    if (compare !== -1) {
      const files = process.argv.slice(
        compare + 1,
        prepare === -1 ? undefined : prepare,
      );
      if (files.length !== 2)
        throw Error("Expected --compare first.json second.json");
      const [first, second] = files.map((file) =>
        JSON.parse(readFileSync(file, "utf8")),
      );
      if (prepare !== -1) {
        const selection = JSON.parse(
          readFileSync(process.argv[prepare + 1]!, "utf8"),
        );
        const parts = previewCsv(records, first, second, selection);
        const dir = mkdtempSync("../../build/phase3-cma/preflight-");
        const report = parts.map(({ csv, ids }, i) => {
          const file = "preflight-" + (i + 1) + ".csv";
          writeFileSync(dir + "/" + file, csv, { flag: "wx" });
          return {
            file,
            sha256: createHash("sha256").update(csv).digest("hex"),
            ids,
          };
        });
        writeFileSync(dir + "/manifest.json", JSON.stringify(report, null, 2), {
          flag: "wx",
        });
        console.log(
          JSON.stringify({
            preflightOnly: dir,
            files: parts.length,
            positions: selection.length,
          }),
        );
      } else console.log(JSON.stringify(reconcile(records, first, second)));
      return;
    }
    console.log(
      JSON.stringify({ pendingGroups: pairedReadings.length, pairedReadings }),
    );
    const dir = "../../build/phase3-cma/";
    const batch = createHash("sha256")
      .update(JSON.stringify(records))
      .digest("hex")
      .slice(0, 12);
    const path = dir + "review-" + batch;
    const editor = readFileSync("tools/review-editor.html", "utf8").replaceAll(
      "\r\n",
      "\n",
    );
    const script = editor.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (!script) throw Error("Missing offline editor");
    const payload = JSON.stringify({
      batch,
      records,
      priority,
      scans: sources.map((scan) => ({
        id: scan.id,
        accession: scan.accession,
        artist: scan.artist,
        credit: scan.credit,
        license: scan.license,
        width: scan.width,
        height: scan.height,
        style: scan.style,
        title: "title" in scan ? scan.title : null,
        date: scan.date,
        requiredGrade: requiredGrade(scan.accession),
      })),
    }).replaceAll("<", "\\u003c");
    writeFileSync(
      path + ".edit.html",
      editor
        .replace(
          "SCRIPT_DIGEST",
          createHash("sha256").update(script).digest("base64"),
        )
        .replace("BATCH_JSON", () => payload),
    );
    writeFileSync(path + ".html", html);
    const template = path + ".template.json";
    const data = JSON.stringify(records, null, 2);
    if (!existsSync(template)) writeFileSync(template, data, { flag: "wx" });
    else if (readFileSync(template, "utf8") !== data)
      throw Error(
        "Review template changed; preserve it separately before regenerating.",
      );
    console.log(path + ".html");
  }
}
void audit().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
