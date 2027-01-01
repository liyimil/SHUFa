import assert from "node:assert/strict";
import { it } from "node:test";
import { matchingWorks, works, resolveSearch } from "../src/collection";

it("routes typed characters and offers ordered, distinct choices for pasted text", () => {
  assert.deepEqual(resolveSearch(" 水 "), { kind: "sample", value: "水" });
  assert.deepEqual(resolveSearch("書"), { kind: "transcription", value: "書" });
  const phrase = resolveSearch("山，水 山 書𠮷");
  assert.equal(phrase.kind, "choose");
  assert.deepEqual(phrase.choices, ["山", "水", "書"]);
  const many = resolveSearch("山水云月风松春夏秋冬花雪永正心安宁静");
  assert.equal(many.kind, "choose");
  assert.equal(many.choices.length, 12);
  const rare = resolveSearch("𠮷");
  assert.equal(rare.kind, "choose");
  assert.match(rare.hint, /未收录/);
  for (const input of ["", "A", "🌸"]) {
    const invalid = resolveSearch(input);
    assert.equal(invalid.kind, "choose");
    assert.match(invalid.hint, /请输入/);
  }
});

it("offers uncatalogued characters from phrases only when online lookup is configured", () => {
  const phrase = resolveSearch("書，𠮷A𠮷水", true);
  assert.equal(phrase.kind, "choose");
  assert.deepEqual(phrase.choices, ["書", "𠮷", "水"]);
  const rare = resolveSearch("𠮷", true);
  assert.equal(rare.kind, "choose");
  assert.deepEqual(rare.choices, []);
  assert.match(rare.hint, /联网/);
  assert.equal(resolveSearch("書", true).kind, "transcription");
});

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
