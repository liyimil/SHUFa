import { createHash } from "node:crypto";
import { positionIndex } from "../src/position-index";
import { sources, matchAuthors, namedArtist } from "./review-sources";

type Cell = {
  accession: string;
  column: number;
  row: number;
  left: number;
  top: number;
  width: number;
  height: number;
  reading?: string;
  note?: string;
  inspectStamp?: boolean;
  inspectRubbing?: boolean;
  inspectEdge?: boolean;
};
function escape(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function reviewSheet(
  cells: readonly Cell[],
  existing: ReadonlyMap<string, Set<string>>,
) {
  const seen = new Set<string>();
  const records = cells.map((cell) => {
    const { accession, column, row, left, top, width, height, reading } = cell;
    const scan = sources.find((s) => s.accession === accession);
    const id = accession + ":" + column + ":" + row;
    if (
      !scan ||
      seen.has(id) ||
      ![column, row, left, top, width, height].every(Number.isSafeInteger) ||
      column < 1 ||
      row < 1 ||
      left < 0 ||
      top < 0 ||
      width < 1 ||
      height < 1 ||
      left + width > scan.width ||
      top + height > scan.height
    )
      throw Error("Invalid review position " + id);
    seen.add(id);
    const box = [left, top, width, height];
    const revision = createHash("sha256")
      .update(JSON.stringify([id, scan.sha256, box, reading ?? null]))
      .digest("hex");
    const authors = matchAuthors(existing, scan.artist, reading);
    const flags = [
      cell.note ?? "",
      cell.inspectRubbing ? "清拓 · 核查残损与邻字" : "",
      cell.inspectStamp ? "疑似印章" : "",
      cell.inspectEdge ? "检查裁边" : "",
      authors.length ? "同字候选：" + authors.join("、") : "",
    ].filter(Boolean);
    return {
      id,
      revision,
      accession,
      sha256: scan.sha256,
      box,
      proposed: reading ?? null,
      flags,
      observed_character: null,
      canonical_character: null,
      variant_type: null,
      transcription: null,
      image_quality: null,
      beginner_weight: null,
      authenticity_grade: null,
      reviewer: null,
      reviewedAt: null,
      decision: "pending",
      note: "",
    };
  });
  const proposed = positionIndex(
    records.flatMap((r) => {
      const scan = sources.find((s) => s.accession === r.accession)!;
      return r.proposed
        ? [
            {
              id: r.id,
              work: scan.workId,
              artist: scan.artist,
              char: r.proposed,
            },
          ]
        : [];
    }),
  );
  const groups = new Map<string, Map<string, string[]>>();
  for (const char of proposed.characters()) {
    for (const { artist, id } of proposed.find(char)) {
      if (!namedArtist(artist)) continue;
      const group = groups.get(char) ?? new Map<string, string[]>();
      const ids = group.get(artist) ?? [];
      ids.push(id);
      group.set(artist, ids);
      groups.set(char, group);
    }
  }
  const pairs = [...groups].filter(([, authors]) => authors.size > 1);
  const links = pairs
    .map(
      ([char, authors]) =>
        `<li>${escape(char)} · ${[...authors].map(([name, ids]) => escape(name) + " " + ids.map((id) => `<a href="#p${id.replaceAll(" ", "_")}">${id}</a>`).join(" ")).join(" / ")}</li>`,
    )
    .join("");
  const sections = sources
    .map((scan) => {
      const rows = records.filter((r) => r.accession === scan.accession);
      if (!rows.length) return "";
      const cards = rows
        .map((r) => {
          const [x, y, w, h] = r.box as [number, number, number, number];
          const pad = Math.round(Math.max(w, h) * 0.22);
          return `<article id="p${r.id.replaceAll(" ", "_")}"><b>${escape(r.proposed ?? "待释")}</b> · ${r.id}
   <svg viewBox="${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}">
   <image href="${scan.id}.jpg" width="${scan.width}" height="${scan.height}"/>
   <rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="#ad311e" stroke-width="1" fill="none"/></svg>
   <small>${r.box.join(", ")} · ${r.revision.slice(0, 10)}</small>
   <div>${escape(r.flags.join(" · "))}</div></article>`;
        })
        .join("");
      return `<h2>${escape(scan.artist)} · <a href="${scan.id}.jpg">${scan.accession} 原图</a> · ${rows.length} 处</h2>
  <p>${"title" in scan && typeof scan.title === "string" ? "大都会艺术博物馆 · " + escape(scan.title) : "克利夫兰艺术博物馆"} · ${escape(scan.credit)} · ${escape(scan.license)} · ${scan.width} × ${scan.height}</p><section>${cards}</section>`;
    })
    .join("");
  const html = `<!doctype html><html lang="zh"><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
 <title>墨习 · 待核原帖字位</title><style>body{margin:3%;background:#faf7ef;color:#24332e}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}article{padding:10px;background:white;break-inside:avoid}svg{display:block;width:100%;height:240px}b{font-size:22px}div{color:#a23624}article:target{outline:3px solid #a23624}</style>
 <h1>墨习 · ${records.length} 个待核字位</h1><p>编号为馆藏号 : 右起列 : 上起行。红框外保留相邻笔画。拟读不是定名。坐标为原图左、上、宽、高。</p>
 <h2>本批同字线索 · ${pairs.length} 组（待核）</h2><ul>${links}</ul>
 ${sections}</html>`;
  // Keep the original sheet order and IDs. Only schedule work, never answers.
  const priority = new Set<string>();
  const queues = new Map<string, string[]>();
  for (const row of records) {
    const queue = queues.get(row.accession) ?? [];
    queue.push(row.id);
    queues.set(row.accession, queue);
    if (row.flags.some((flag) => flag.startsWith("同字候选")))
      priority.add(row.id);
  }
  for (const queue of queues.values()) priority.add(queue[0]!);
  for (const [, authors] of pairs) {
    for (const ids of [...authors.values()].slice(0, 2)) priority.add(ids[0]!);
  }
  // Leave room for rejects. Rotate across sheets rather than filling from page one.
  const target = Math.min(600, records.length);
  for (let i = 0; priority.size < target; i++) {
    for (const queue of queues.values()) {
      if (queue[i]) priority.add(queue[i]!);
      if (priority.size >= target) break;
    }
  }
  return {
    html,
    records,
    priority: [...priority],
    pairedReadings: pairs.map(([char]) => char),
  };
}
