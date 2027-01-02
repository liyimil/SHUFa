import { it } from "node:test";
import assert from "node:assert/strict";
import { positionIndex } from "../src/position-index";
import { sampleRef, sourceId, validSample } from "../src/study";
import { originalPositions } from "../src/liang";
import { addToList, practiceAt } from "../src/practice-list";
import { commitNotebook, restore, same } from "../src/study";

it("keeps a second occurrence in the same work through save, restore and resume", (t) => {
  const first = originalPositions.find("水", 3)[0]!;
  const second = {
    ...first,
    id: "fixture:second",
    box: { ...first.box, order: 99 },
  };
  const fixture = positionIndex([...originalPositions.all(), second]);
  t.mock.method(originalPositions, "resolve", fixture.resolve);
  const a = { face: 3 as const, char: "水" },
    b = { ...a, sourceId: second.id };
  const book = practiceAt(
    addToList(addToList({ saved: [a, b], history: [] }, a), b),
    1,
  );
  let raw = "";
  commitNotebook(book, {
    write: (value) => {
      raw = value;
    },
    read: () => raw,
    replace: () => {},
  });
  const restored = restore(raw);
  assert.equal(restored.list?.length, 2);
  assert.equal(same(restored.saved[0]!, restored.saved[1]!), false);
  assert.equal(practiceAt(restored).current?.sourceId, second.id);
  assert.equal(sourceId(restored.list![0]!), first.id);
});
it("returns every occurrence in source order and refuses a stale or cross-work key", () => {
  const rows = [
    { char: "之", work: "A", id: "A:1" },
    { char: "之", work: "B", id: "B:1" },
    { char: "之", work: "A", id: "A:3" },
  ];
  const index = positionIndex(rows);
  assert.deepEqual(
    index.find("之", "A").map((r) => r.id),
    ["A:1", "A:3"],
  );
  assert.equal(index.resolve("之", "A")?.id, "A:1");
  assert.equal(index.resolve("之", "A", "A:3")?.id, "A:3");
  assert.equal(index.resolve("之", "A", "B:1"), undefined);
  assert.equal(index.resolve("水", "A", "A:3"), undefined);
  assert.equal(index.resolve("之", "A", "missing"), undefined);
  assert.throws(() => positionIndex([...rows, rows[0]!]));
});
it("resolves both water scans from pinned IDs without copying history metadata", () => {
  const rows = originalPositions.find("水");
  assert.equal(rows.length, 2);
  for (const { id, char, work: face } of rows) {
    const item = { char, face, sourceId: id, photo: "old.png", at: 123 };
    assert.equal(sourceId(sampleRef(item)), id);
    assert.deepEqual(sampleRef(item), { char, face });
    assert.equal(validSample({ ...item, sourceId: id + "0" }), false);
  }
});
