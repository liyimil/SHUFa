import { same, sourceId, type Notebook, type Sample } from "./study";

export function addToList(book: Notebook, { char, face }: Sample): Notebook {
  const list = book.list ?? [];
  if (list.some((s) => same(s, { char, face }))) return book;
  return { ...book, list: [...list, { char, face }] };
}

export function editList(
  book: Notebook,
  index: number,
  command: "remove" | "up" | "down",
): Notebook {
  const list = book.list?.slice();
  if (!list || !list[index]) return book;
  const target = index + (command === "up" ? -1 : 1);
  if (command !== "remove" && !list[target]) return book;
  const [item] = list.splice(index, 1);
  if (command !== "remove") list.splice(target, 0, item!);
  const next = { ...book, list };
  if (command === "remove" && book.resumeId === sourceId(item!)) {
    const replacement = list[index] ?? list[0];
    if (replacement) next.resumeId = sourceId(replacement);
    else delete next.resumeId;
  }
  return next;
}

export function listPosition(book: Notebook) {
  const list = book.list ?? [];
  return Math.max(
    0,
    list.findIndex((item) => sourceId(item) === book.resumeId),
  );
}

export function practiceAt(
  book: Notebook,
  index = listPosition(book),
): Notebook {
  const item = book.list?.[index];
  if (!item) return book;
  return {
    ...book,
    current: { char: item.char, face: item.face },
    resumeId: sourceId(item),
  };
}
