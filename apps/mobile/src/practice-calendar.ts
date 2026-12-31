import { sourceId, type Entry, type Notebook } from "./study";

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

export function recommendPractice(book: Notebook, today: Date) {
  const saved = new Set(book.saved.map(sourceId));
  const latest = new Map<string, Entry>();
  for (const item of book.history) {
    const key = sourceId(item);
    if ((latest.get(key)?.at ?? -Infinity) < item.at) latest.set(key, item);
  }
  let best;
  for (const [key, item] of latest) {
    const days = localDay(today) - localDay(new Date(item.at));
    if (!(days >= 1)) continue;
    const favorite = saved.has(key);
    if (
      !best ||
      (favorite && !best.favorite) ||
      (favorite === best.favorite && days > best.days)
    )
      best = { item, days, favorite };
  }
  return best;
}
