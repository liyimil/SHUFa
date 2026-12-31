import { it } from "node:test";
import assert from "node:assert/strict";
import { allWorks, galleryResults } from "../src/gallery";

it("keeps the originating master first without bypassing lookup filters", () => {
  const filter = { ...allWorks, originalsOnly: true };
  assert.deepEqual(
    galleryResults("水", filter, 4).originals.map((x) => x.face),
    [4, 3],
  );
  assert.deepEqual(
    galleryResults("水", { ...filter, style: "行楷" }, 4).originals.map(
      (x) => x.face,
    ),
    [3],
  );
  assert.deepEqual(
    galleryResults("水", { ...filter, author: "宋理宗", style: "行楷" }, 4)
      .originals,
    [],
  );
});

it("keeps edition identity and separates transcription hits from usable originals", () => {
  const all = galleryResults("", allWorks);
  assert.equal(all.originals.length, 3);
  assert.equal(all.texts.length, 8);
  assert.deepEqual(all.periods, ["唐", "宋", "元", "明", "民国"]);
  assert.ok(!all.styles.includes("待核"));
  const yan = { ...allWorks, author: "颜真卿", period: "唐", style: "楷书" };
  const view = galleryResults("山", yan);
  assert.equal(view.texts.length, 2);
  assert.equal(view.originals.length, 0);
  assert.ok(view.texts.some((w) => w.title.includes("宋拓")));
  assert.equal(
    galleryResults("山", { ...yan, originalsOnly: true }).texts.length,
    0,
  );
});
it("applies combined filters to the original character rather than a whole author's output", () => {
  const filters = {
    ...allWorks,
    period: "明",
    author: "文徵明",
    style: "行楷",
    originalsOnly: true,
  };
  assert.deepEqual(
    galleryResults("水", filters).originals.map((x) => x.face),
    [3],
  );
  assert.deepEqual(galleryResults("山", filters).originals, []);
  assert.deepEqual(
    galleryResults("水", { ...filters, style: "楷书" }).originals,
    [],
  );
  assert.deepEqual(
    galleryResults("水", allWorks).originals.map((x) => x.face),
    [3, 4],
  );
});
