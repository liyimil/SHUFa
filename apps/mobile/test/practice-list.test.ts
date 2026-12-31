import { it } from "node:test";
import assert from "node:assert/strict";
import { commitNotebook, restore, type Notebook } from "../src/study";
import {
  addToList,
  editList,
  practiceAt,
  listPosition,
} from "../src/practice-list";

const wen = { char: "水", face: 3 } as const;
const song = { char: "水", face: 4 } as const;
const initial: Notebook = {
  saved: [wen],
  history: [{ ...song, at: 5, photo: "one.jpg" }],
  grid: "田字格",
};

it("keeps the chosen version across a restart, a reorder, and removal without logging practice", () => {
  const pair = addToList(addToList(initial, wen), song);
  assert.equal(addToList(pair, wen), pair);
  const moved = editList(practiceAt(pair, 1), 1, "up");
  assert.equal(listPosition(moved), 0);
  assert.deepEqual(moved.list, [song, wen]);
  let temp = "",
    stored = "";
  commitNotebook(moved, {
    write: (data) => {
      temp = data;
    },
    read: () => temp,
    replace: () => {
      stored = temp;
    },
  });
  const restored = restore(stored);
  const other = editList(restored, 0, "down");
  assert.equal(listPosition(other), 1);
  assert.deepEqual(practiceAt({ ...other, current: wen }).current, song);
  const remaining = editList(other, 1, "remove");
  assert.deepEqual(practiceAt(remaining).current, wen);
  const empty = editList(remaining, 0, "remove");
  assert.equal(empty.resumeId, undefined);
  assert.deepEqual(empty.history, restored.history);
  assert.deepEqual(empty.saved, restored.saved);
  assert.equal(empty.grid, "田字格");
  assert.equal(practiceAt(empty), empty);
  assert.equal(editList(pair, 0, "up"), pair);
  assert.equal(editList(pair, 1, "down"), pair);
});
it("rejects unknown or duplicate list identities and stale resume pointers", () => {
  for (const fields of [
    { list: [wen, wen] },
    { list: [{ ...wen, face: 8 }] },
    { resumeId: "x" },
    { list: [song], resumeId: "x" },
  ]) {
    assert.throws(() => restore(JSON.stringify({ ...initial, ...fields })));
  }
});
