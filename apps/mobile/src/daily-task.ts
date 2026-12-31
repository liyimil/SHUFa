import { dailyInk, dailyRotation } from "./liang";
import { localDay } from "./practice-calendar";
import { sourceId, same, type Notebook } from "./study";

export function dailyTask(book: Notebook, date: Date) {
  const day = localDay(date);
  const pref = book.daily?.day === day ? book.daily : undefined;
  const selected =
    pref && dailyRotation.find((item) => sourceId(item) === pref.source);
  const sample = selected || dailyInk(date);
  const done = book.history.some(
    (entry) => same(entry, sample) && localDay(new Date(entry.at)) === day,
  );
  return { sample, done, skipped: !!selected && !!pref?.skipped && !done };
}

export function editDaily(
  book: Notebook,
  date: Date,
  action: "next" | "skip" | "restore",
): Notebook {
  const { sample } = dailyTask(book, date);
  const target =
    action === "next"
      ? dailyRotation[
          (dailyRotation.indexOf(sample) + 1) % dailyRotation.length
        ]!
      : sample;
  return {
    ...book,
    daily: {
      day: localDay(date),
      source: sourceId(target),
      skipped: action === "skip",
    },
  };
}
