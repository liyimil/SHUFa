import assert from "node:assert/strict";
import { it } from "node:test";
import { dailyTask, editDaily } from "../src/daily-task";
import { dailyInk, dailyRotation } from "../src/liang";
import { restore, sourceId, type Notebook } from "../src/study";

const date = new Date(2026, 11, 31, 23, 59);
const tomorrow = new Date(2027, 0, 1);
const base: Notebook = {
  current: { char: "永", face: 0 },
  saved: [],
  history: [],
};
it("changes only the daily suggestion, restores a skipped task after restart and expires at local midnight", () => {
  const next = editDaily(base, date, "next");
  const sample = dailyTask(next, date).sample;
  assert.notDeepEqual(sample, dailyInk(date));
  const skipped = restore(JSON.stringify(editDaily(next, date, "skip")));
  assert.deepEqual(dailyTask(skipped, date), {
    sample,
    done: false,
    skipped: true,
  });
  assert.deepEqual(editDaily(skipped, date, "restore"), next);
  assert.deepEqual(dailyTask(skipped, tomorrow), dailyTask(base, tomorrow));
  assert.deepEqual(skipped.current, base.current);
  assert.deepEqual(skipped.history, []);
  assert.deepEqual(
    dailyTask(restore(JSON.stringify({ ...base, daily: null })), date),
    dailyTask(base, date),
  );
});
it("counts only today's exact original, not favorites, other sources or deleted entries", () => {
  const water = dailyRotation.find((x) => x.char === "水" && x.face === 3)!;
  const book: Notebook = {
    ...base,
    saved: [water],
    daily: {
      day: editDaily(base, date, "next").daily!.day,
      source: sourceId(water),
      skipped: true,
    },
    history: [
      { char: "水", face: 4, at: date.getTime() },
      { ...water, at: new Date(2026, 11, 30).getTime() },
    ],
  };
  assert.equal(dailyTask(book, date).done, false);
  book.history.push({ ...water, at: date.getTime() });
  assert.deepEqual(dailyTask(book, date), {
    sample: water,
    done: true,
    skipped: false,
  });
  book.history.pop();
  assert.equal(dailyTask(book, date).done, false);
});
