import assert from "node:assert/strict";
import { it } from "node:test";
import { matchingWorks, works } from "../src/collection";

it("filters museum transcriptions by exact character and author", () => {
  assert.equal(works.length, 8);
  for (const work of works) {
    assert.ok(work.author);
    assert.equal(new URL(work.url).origin, "https://digitalarchive.npm.gov.tw");
  }
  assert.equal(matchingWorks("山", "颜真卿").length, 3);
  assert.equal(matchingWorks("山", "黄庭坚")[0]?.positions["山"], "2:2");
  assert.equal(matchingWorks("书", "").length, 0);
  assert.ok(matchingWorks("書", "").length);
});
