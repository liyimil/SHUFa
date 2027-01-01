import { it } from "node:test";
import assert from "node:assert/strict";
import {
  historyView,
  localDay,
  monthSummary,
  recommendPractice,
  toggleReview,
  withoutEntry,
} from "../src/practice-calendar";
import { restore, sourceId, type Entry } from "../src/study";

const wen = { char: "水", face: 3 } as const;
const song = { char: "水", face: 4 } as const;
const a = { ...wen, at: new Date(2024, 1, 29, 23, 59).getTime() };
const b = { ...song, at: new Date(2024, 1, 29, 8).getTime() };
const c = { ...wen, at: new Date(2024, 2, 1).getTime() };
const history: Entry[] = [a, b, c];

it("finds older photos across months, calligraphers and batches, then relinks on deletion", () => {
  const newest = { ...c, photo: "new.jpg" };
  const old = { ...b, photo: "old.jpg" };
  const oldest = { ...a, photo: "oldest.jpg" };
  const entries: Entry[] = [
    newest,
    ...Array.from({ length: 20 }, () => ({ ...a })),
    { ...a, char: "山", face: 0, photo: "mountain.jpg" },
    old,
    oldest,
  ];
  const today = new Date(c.at);
  const result = historyView(entries, "calendar", today, "水");
  assert.equal(result.total, 1);
  assert.equal(result.rows[0]?.item, newest);
  assert.equal(result.rows[0]?.previous, old);
  const album = historyView(entries, "photos", today, "水");
  assert.equal(album.total, 4);
  assert.deepEqual(
    album.rows.map((r) => r.index),
    [0, 22, 23],
  );
  const next = withoutEntry(
    { saved: [], history: entries },
    album.rows[1]!.item,
  );
  assert.equal(
    historyView(next.history, "photos", today, "").rows[0]?.previous,
    oldest,
  );
  assert.equal(entries.length, 24);
});

it("matches any typed Han character once, preserving notebook order and counts", () => {
  const date = new Date(c.at);
  const entries: Entry[] = [c, { ...a, char: "山", face: 0 }, b];
  const read = (query: string) => historyView(entries, "all", date, query);
  assert.deepEqual(
    read(" 山，水山 ").rows.map((r) => r.item),
    entries,
  );
  assert.equal(read(" 水 ").rows.length, 2);
  assert.equal(read("字").rows.length, 0);
  assert.equal(read("字").total, 3);
  assert.equal(read("123").invalid, true);
  assert.equal(read("123").rows.length, 0);
  assert.equal(read("  ").rows.length, 3);
  assert.equal(read("水").rows[0]?.previous, undefined);
});

it("counts local dates, distinct characters and attempts separately across leap day", () => {
  const feb = monthSummary(history, new Date(a.at));
  assert.equal(feb.count, 29);
  assert.equal(feb.offset, 3);
  assert.equal(feb.attempts, 2);
  assert.equal(feb.characters, 1);
  assert.equal(feb.days.size, 1);
  assert.equal(feb.days.get(29), 2);
  assert.equal(monthSummary([c], new Date(a.at)).days.size, 0);
  assert.equal(monthSummary(history, new Date(c.at)).attempts, 1);
  assert.equal(localDay(new Date(c.at)) - localDay(new Date(a.at)), 1);
  assert.equal(
    localDay(new Date(2026, 0, 1)) - localDay(new Date(2025, 11, 31, 23, 59)),
    1,
  );
});
it("reviews the exact source, honoring favorites but not recommending today's practice", () => {
  const today = new Date(c.at);
  assert.equal(recommendPractice({ history, saved: [wen] }, today)?.item, b);
  assert.equal(
    recommendPractice({ history: [], saved: [song] }, today),
    undefined,
  );
  assert.equal(
    recommendPractice({ history: [a, c], saved: [] }, today),
    undefined,
  );
  const later = new Date(2024, 2, 4);
  assert.deepEqual(recommendPractice({ history, saved: [wen] }, later), {
    item: c,
    days: 3,
    favorite: true,
    marked: false,
  });
  assert.deepEqual(recommendPractice({ history, saved: [] }, later), {
    item: b,
    days: 4,
    favorite: false,
    marked: false,
  });
  assert.equal(
    recommendPractice({ history: [c], saved: [] }, new Date(a.at)),
    undefined,
  );
});
it("keeps focus independent of favorites, across restarts and until last record is removed", () => {
  const book = { history, saved: [song] };
  const later = new Date(2024, 2, 4);
  const marked = restore(JSON.stringify(toggleReview(book, a)));
  assert.deepEqual(marked.reviewIds, [sourceId(c)]);
  assert.deepEqual(recommendPractice(marked, later), {
    item: c,
    days: 3,
    favorite: false,
    marked: true,
  });
  assert.deepEqual(recommendPractice(marked, new Date(c.at))?.item, b);
  assert.deepEqual(recommendPractice(toggleReview(marked, c), later)?.item, b);
  const older = withoutEntry(toggleReview(book, c), c);
  assert.equal(recommendPractice(older, later)?.item, a);
  assert.deepEqual(withoutEntry(older, a).reviewIds, []);
  assert.deepEqual(
    restore(JSON.stringify({ ...book, reviewIds: ["unknown", null] })).history,
    history,
  );
});
