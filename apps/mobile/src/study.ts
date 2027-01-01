import { coverage } from "./study-fonts";
import { museumBox, originalPositions } from "./liang";

export const fonts = [
  "马善政体",
  "龙藏体",
  "梁启超《对联书法》",
  "文徵明《赐锦诗》",
  "宋理宗《王維詩》",
] as const;
export const families = [
  "Ma",
  "Long",
  undefined,
  undefined,
  undefined,
] as const;
export type Sample = {
  char: string;
  face: 0 | 1 | 2 | 3 | 4;
  sourceId?: string;
};

// Versioned 119 assets. Never recycle a face or position for another source.
// A new crop of the same letter is not a different position in the work.
export function sourceId({ char, face, sourceId: id }: Sample): string {
  if (face === 0 || face === 1)
    return `font:${face === 0 ? "ma-shan-zheng" : "long-cang"}:v1:${char}`;
  const row = originalPositions.resolve(char, face, id);
  if (!row) throw new Error("Unknown museum position");
  return row.id;
}

// Strip history/photo metadata. Legacy defaults stay compact, but never drop
// an explicit selection of a non-default occurrence.
export function sampleRef(sample: Sample): Sample {
  const { char, face } = sample;
  const ref = { char, face };
  if (!validSample(sample)) throw Error("Invalid sample source");
  return sourceId(sample) === sourceId(ref)
    ? ref
    : { ...ref, sourceId: sample.sourceId };
}

export function pinSample<T extends Sample>(sample: T) {
  if (!validSample(sample)) throw new Error("Invalid sample source");
  return { ...sample, sourceId: sourceId(sample) };
}
export type Entry = Sample & { at: number; photo?: string };
export function photoName(id: string) {
  if (
    typeof id !== "string" ||
    !/^[a-zA-Z0-9_-]{1,200}\.(jpg|png|webp)$/.test(id)
  )
    throw new Error("Invalid photo id");
  return "study-" + id;
}

export function previousPhoto(history: Entry[], index: number) {
  const target = history[index];
  if (!target?.photo) return;
  return history
    .slice(index + 1)
    .find((row) => row.photo && row.char === target.char);
}

// Only files staged by a confirmed deletion can be recovered or purged.
export function stagedPhotoAction(name: string, history: Entry[]) {
  const id = /^deleting-study-([a-zA-Z0-9_-]{1,200}\.(?:jpg|png|webp))$/.exec(
    name,
  )?.[1];
  if (!id) return;
  return { id, restore: history.some((entry) => entry.photo === id) };
}

export function removeStudyPhoto(
  stage: () => void,
  commit: () => boolean,
  undo: () => void,
  purge: () => void,
) {
  stage();
  let saved = false;
  try {
    saved = commit();
  } finally {
    if (!saved) undo();
  }
  if (saved) purge();
}
export const grids = ["米字格", "田字格", "无格"] as const;
export type Notebook = {
  introduction?: true;
  daily?: { day: number; source: string; skipped: boolean };
  list?: Sample[];
  resumeId?: string;
  reviewIds?: string[];
  current?: Sample;
  grid?: (typeof grids)[number];
  saved: Sample[];
  history: Entry[];
};
export function newNotebook(): Notebook {
  return { saved: [], history: [], introduction: true };
}
export function finishIntroduction(book: Notebook): Notebook {
  const next = { ...book };
  delete next.introduction;
  return next;
}
export const lessons = [
  { name: "山水之间", text: "山水云月风松", tip: "观察横竖的长短与字内留白。" },
  {
    name: "笔下四时",
    text: "春夏秋冬花雪",
    tip: "观察上、下两部分如何相互承托。",
  },
  {
    name: "静心习字",
    text: "永正心安宁静",
    tip: "先找重心，再观察主笔伸展的方向。",
  },
];
export const same = (a: Sample, b: Sample) =>
  a.char === b.char && a.face === b.face && sourceId(a) === sourceId(b);
export function lookup(input: string) {
  const value = input.trim().normalize("NFC");
  return value.length === 1 && coverage.includes(value) ? value : null;
}
export function validSample(value: unknown): value is Sample {
  const s = value as Sample;
  return (
    !!s &&
    typeof s.char === "string" &&
    lookup(s.char) === s.char &&
    (s.face === 0 || s.face === 1 || !!museumBox(s.char, s.face, s.sourceId)) &&
    (s.sourceId === undefined || s.sourceId === sourceId(s))
  );
}
export function restore(raw: string): Notebook {
  const book = JSON.parse(raw) as Notebook;
  if (
    !book ||
    !Array.isArray(book.saved) ||
    !Array.isArray(book.history) ||
    !book.saved.every(validSample) ||
    (book.current !== undefined && !validSample(book.current)) ||
    !book.history.every((s) => validSample(s) && Number.isSafeInteger(s.at))
  )
    throw new Error("Invalid notebook");
  const photos = new Set<string>();
  if (book.list !== undefined) {
    if (!Array.isArray(book.list) || !book.list.every(validSample))
      throw Error("Invalid practice list");
    const keys = new Set(book.list.map(sourceId));
    if (keys.size !== book.list.length)
      throw Error("Duplicate practice sample");
    if (book.resumeId !== undefined && !keys.has(book.resumeId))
      throw Error("Unknown practice position");
  } else if (book.resumeId !== undefined) throw Error("Missing practice list");
  // A damaged optional preference must not lock users out of their work.
  if (Array.isArray(book.reviewIds)) {
    const practiced = new Set(book.history.map(sourceId));
    book.reviewIds = [
      ...new Set(book.reviewIds.filter((id) => practiced.has(id))),
    ];
  } else delete book.reviewIds;
  if (book.introduction !== true) delete book.introduction;
  if (
    book.daily !== undefined &&
    (!book.daily ||
      !Number.isSafeInteger(book.daily.day) ||
      typeof book.daily.source !== "string" ||
      typeof book.daily.skipped !== "boolean")
  )
    delete book.daily;
  if (book.grid !== undefined && !grids.includes(book.grid)) delete book.grid;
  for (const row of book.history) {
    if (row.photo === undefined) continue;
    const name = photoName(row.photo);
    if (photos.has(name)) throw new Error("Duplicate photo");
    photos.add(name);
  }
  return book;
}

// Pin the source on normal writes only. Do not migrate or repair files on open.
export function commitNotebook(
  book: Notebook,
  pending: {
    write: (data: string) => void;
    read: () => string;
    replace: () => void;
  },
) {
  const data = JSON.stringify({
    ...book,
    ...(book.current && { current: pinSample(book.current) }),
    saved: book.saved.map(pinSample),
    ...(book.list && { list: book.list.map(pinSample) }),
    history: book.history.map(pinSample),
  });
  restore(data);
  pending.write(data);
  if (pending.read() !== data) throw new Error("Notebook write incomplete");
  pending.replace();
}
