import { sourceId, type Entry, type Notebook } from "./study";

export type HistoryView = "all" | "photos" | "calendar";

// Link older photos before filtering: the previous work can be on another day
// or outside the visible batch. Keep original objects for deletion by identity.
export function historyView(
  history: readonly Entry[],
  view: HistoryView,
  date: Date,
  query: string,
) {
  const day = localDay(date);
  const letters = new Set(
    Array.from(query.normalize("NFC")).filter((c) =>
      /^\p{Script=Han}$/u.test(c),
    ),
  );
  const older = new Map<string, Entry>();
  const rows: { item: Entry; previous: Entry | undefined; index: number }[] =
    [];
  let total = 0;
  for (let index = history.length - 1; index >= 0; index--) {
    const item = history[index]!;
    const previous = item.photo ? older.get(item.char) : undefined;
    if (item.photo) older.set(item.char, item);
    if (view === "photos" && !item.photo) continue;
    if (view === "calendar" && localDay(new Date(item.at)) !== day) continue;
    total++;
    if (!query.trim() || letters.has(item.char))
      rows.push({ item, previous, index });
  }
  return {
    total,
    rows: rows.reverse(),
    invalid: !!query.trim() && !letters.size,
  };
}

// Use the device's civil day. UTC here is only an ordinal for day differences.
export function localDay(date: Date) {
  return (
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );
}

export function monthSummary(history: Entry[], date: Date) {
  const year = date.getFullYear(),
    month = date.getMonth();
  const first = new Date(year, month, 1);
  const count = new Date(year, month + 1, 0).getDate();
  const days = new Map<number, number>();
  const chars = new Set<string>();
  let attempts = 0;
  for (const item of history) {
    const day = new Date(item.at);
    if (day.getFullYear() !== year || day.getMonth() !== month) continue;
    const n = day.getDate();
    days.set(n, (days.get(n) ?? 0) + 1);
    chars.add(item.char);
    attempts++;
  }
  return {
    year,
    month,
    days,
    characters: chars.size,
    attempts,
    count,
    offset: (first.getDay() + 6) % 7,
  };
}

export function toggleReview(book: Notebook, item: Entry): Notebook {
  const ids = new Set(book.reviewIds);
  const id = sourceId(item);
  if (ids.has(id)) ids.delete(id);
  else if (book.history.some((row) => sourceId(row) === id)) ids.add(id);
  return { ...book, reviewIds: [...ids] };
}
export function withoutEntry(book: Notebook, item: Entry): Notebook {
  const history = book.history.filter((row) => row !== item);
  const id = sourceId(item);
  if (
    book.reviewIds?.includes(id) &&
    !history.some((row) => sourceId(row) === id)
  )
    return {
      ...book,
      history,
      reviewIds: book.reviewIds.filter((key) => key !== id),
    };
  return { ...book, history };
}
export function recommendPractice(book: Notebook, today: Date) {
  const marked = new Set(book.reviewIds);
  const saved = new Set(book.saved.map(sourceId));
  const latest = new Map<string, Entry>();
  for (const item of book.history) {
    const key = sourceId(item);
    if ((latest.get(key)?.at ?? -Infinity) < item.at) latest.set(key, item);
  }
  let best;
  let priority = -1;
  for (const [key, item] of latest) {
    const days = localDay(today) - localDay(new Date(item.at));
    if (!(days >= 1)) continue;
    const favorite = saved.has(key);
    const rank = marked.has(key) ? 2 : favorite ? 1 : 0;
    if (!best || rank > priority || (rank === priority && days > best.days)) {
      best = { item, days, favorite, marked: marked.has(key) };
      priority = rank;
    }
  }
  return best;
}
