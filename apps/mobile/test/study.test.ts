import assert from "node:assert/strict";
import { it } from "node:test";
import { lookup, restore, same, lessons } from "../src/study";
import { coverage } from "../src/study-fonts";

it("offers only single characters covered by both offline fonts", () => {
  assert.equal(new Set(coverage).size, 6763);
  for (const lesson of lessons)
    for (const c of lesson.text) assert.equal(lookup(" " + c), c);
  for (const input of ["", "永远", "A", "𠮷"])
    assert.equal(lookup(input), null);
});
it("restores independent styles, history and current selection", () => {
  const sample = { char: "永", face: 0 } as const;
  const book = {
    saved: [sample],
    history: [{ ...sample, at: 1 }],
    current: { ...sample, face: 1 },
  };
  const restored = restore(JSON.stringify(book));
  assert.deepEqual(restored, book);
  assert.ok(!same(restored.current!, sample));
  for (const current of [null, { char: "", face: 0 }, { ...sample, face: 2 }]) {
    assert.throws(() => restore(JSON.stringify({ ...book, current })));
  }
});
