// A position, not its reading or crop revision, identifies an occurrence.
export function positionIndex<
  T extends { id: string; char: string; work: string | number },
>(rows: readonly T[]) {
  const byId = new Map<string, T>();
  const byChar = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.id || byId.has(row.id) || !/^\p{Script=Han}$/u.test(row.char))
      throw Error("Invalid or repeated glyph position: " + row.id);
    byId.set(row.id, row);
    const list = byChar.get(row.char) ?? [];
    list.push(row);
    byChar.set(row.char, list);
  }
  function find(char: string, work?: T["work"]) {
    const matches = byChar.get(char) ?? [];
    return work === undefined
      ? matches.slice()
      : matches.filter((row) => row.work === work);
  }
  function resolve(char: string, work: T["work"], id?: string) {
    if (id === undefined) return find(char, work)[0];
    const row = byId.get(id);
    return row?.char === char && row.work === work ? row : undefined;
  }
  return {
    find,
    resolve,
    characters: () => [...byChar.keys()],
    all: () => [...byId.values()],
  };
}
