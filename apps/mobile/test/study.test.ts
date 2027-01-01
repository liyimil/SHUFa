import assert from "node:assert/strict";
import { it } from "node:test";
import {
  lookup,
  restore,
  same,
  lessons,
  photoName,
  stagedPhotoAction,
  removeStudyPhoto,
} from "../src/study";
import { coverage } from "../src/study-fonts";
import { historyView } from "../src/practice-calendar";
import {
  works,
  museumFaces,
  dailyInk,
  bannerFrame,
  mastersFor,
  scrolls,
  focusOffset,
  practicePrompt,
} from "../src/liang";

it("only purges a staged photo after the notebook commit succeeds", () => {
  for (const outcome of [
    "ok",
    "failed",
    "throw",
    "stage failed",
    "purge failed",
  ]) {
    const log: string[] = [];
    const step = (name: string) => {
      log.push(name);
      if (outcome === name + " failed") throw new Error(outcome);
    };
    const run = () =>
      removeStudyPhoto(
        () => step("stage"),
        () => {
          step("save");
          if (outcome === "throw") throw new Error(outcome);
          return outcome === "ok" || outcome === "purge failed";
        },
        () => step("undo"),
        () => step("purge"),
      );
    if (outcome === "ok" || outcome === "failed") run();
    else assert.throws(run, { message: outcome });
    assert.deepEqual(
      log,
      outcome === "stage failed"
        ? ["stage"]
        : [
            "stage",
            "save",
            outcome === "ok" || outcome === "purge failed" ? "purge" : "undo",
          ],
    );
  }
});

it("recovers an interrupted deletion from committed history and ignores unrelated files", () => {
  const id = "water_3.png";
  const staged = "deleting-" + photoName(id);
  assert.deepEqual(
    stagedPhotoAction(staged, [{ char: "水", face: 3, at: 1, photo: id }]),
    { id, restore: true },
  );
  assert.deepEqual(stagedPhotoAction(staged, []), { id, restore: false });
  for (const name of [
    photoName(id),
    "draft-water_3.png",
    "deleting-study-../abc.png",
    staged + ".bak",
  ])
    assert.equal(stagedPhotoAction(name, []), undefined);
});
it("centers a selected glyph in a single scroll or either couplet column", () => {
  assert.equal(focusOffset(3, "天", 135, 1009, 600), 135 + 3120 + 96 - 300);
  assert.equal(
    focusOffset(2, "影", 80, 859 * 2 + 6, 600),
    80 + 2891 + 195 - 300,
  );
  assert.equal(
    focusOffset(2, "霜", 80, 878 * 2 + 6, 600),
    80 + 2876 + 195 - 300,
  );
  assert.equal(focusOffset(2, "永", 30, 360, 650), 0);
  assert.equal(focusOffset(4, "天", 80, 360, 600), 0);
  assert.equal(focusOffset(4, "水", 180, 330, 540), 0);
  assert.ok(focusOffset(4, "水", 180, 330, 280) > 0);
});
it("keeps every museum viewport inside its source and restores the correct reference", () => {
  assert.deepEqual(mastersFor("水"), [3, 4]);
  assert.deepEqual(mastersFor("水", 4), [4, 3]);
  assert.deepEqual(mastersFor("水", 2), [3, 4]);
  assert.deepEqual(mastersFor("永", 4), [2]);
  assert.deepEqual(mastersFor("水"), [3, 4]);
  for (const face of museumFaces)
    for (const [char, box] of Object.entries(works[face])) {
      assert.equal(lookup(char), char);
      assert.ok(practicePrompt(char, face));
      assert.ok(box.x >= 0 && box.y >= 0 && box.size > 0);
      assert.ok(box.x + box.size <= scrolls[box.axis].width);
      assert.ok(box.y + box.size <= scrolls[box.axis].height);
      const current = { char, face };
      assert.deepEqual(
        restore(JSON.stringify({ saved: [], history: [], current })).current,
        current,
      );
    }
});

it("keeps observation prompts specific to the chosen work", () => {
  assert.notEqual(practicePrompt("水", 3), practicePrompt("水", 4));
  assert.equal(practicePrompt("水", 0), undefined);
  assert.equal(practicePrompt("永", 4), undefined);
});
it("offers only single characters covered by both offline fonts", () => {
  assert.equal(new Set(coverage).size, 6763);
  for (const lesson of lessons)
    for (const c of lesson.text) assert.equal(lookup(" " + c), c);
  for (const input of ["", "永远", "A", "𠮷"])
    assert.equal(lookup(input), null);
});
it("pairs photos across styles only for the same character, skipping paper-only entries", () => {
  const book = restore(
    JSON.stringify({
      saved: [],
      history: [
        { char: "山", face: 0, at: 4, photo: "latest.png" },
        { char: "水", face: 0, at: 3, photo: "water.jpg" },
        { char: "山", face: 0, at: 2 },
        { char: "山", face: 1, at: 1, photo: "old.webp" },
      ],
    }),
  );
  const { rows } = historyView(book.history, "all", new Date(), "");
  assert.equal(rows[0]?.previous?.photo, "old.webp");
  assert.equal(rows[1]?.previous, undefined);
  assert.equal(rows[2]?.previous, undefined);
  book.history.pop();
  assert.equal(
    historyView(book.history, "all", new Date(), "").rows[0]?.previous,
    undefined,
  );
});
it("rejects shared image ownership and untrusted file locations", () => {
  assert.equal(photoName("abc_123-x.jpg"), "study-abc_123-x.jpg");
  for (const photo of [
    "../draft",
    "",
    null,
    "file:///secret",
    "../x.jpg",
    123,
  ]) {
    assert.throws(() =>
      restore(
        JSON.stringify({
          saved: [],
          history: [{ char: "山", face: 0, at: 1, photo }],
        }),
      ),
    );
  }
  const item = { char: "山", face: 0, at: 1, photo: "shared.png" };
  assert.throws(() =>
    restore(JSON.stringify({ saved: [], history: [item, item] })),
  );
});
it("retains the grid on restart without losing earlier notebooks or damaged preferences", () => {
  const current = { char: "水", face: 4 };
  const book = {
    saved: [current],
    current,
    history: [{ ...current, at: 100 }],
  };
  for (const grid of ["米字格", "田字格", "无格"]) {
    assert.deepEqual(restore(JSON.stringify({ ...book, grid })), {
      ...book,
      grid,
    });
  }
  for (const grid of [undefined, null, 42, "invalid"]) {
    assert.deepEqual(restore(JSON.stringify({ ...book, grid })), book);
  }
});
it("keeps preview 112 notebook identities, including both museum versions of 水", () => {
  // Fixed 112 catalog snapshot (27bccbf), not derived from today's works.
  const legacy = [
    ...[..."永夜桂影清晨卷霜"].map((char) => ({ char, face: 2 })),
    ...[..."水文天"].map((char) => ({ char, face: 3 })),
    ...[..."行到水坐看起"].map((char) => ({ char, face: 4 })),
  ];
  const history = legacy.map((sample, i) => ({
    ...sample,
    at: 1700000000000 - i,
    photo: "legacy_" + i + ".png",
  }));
  const saved = [
    ...legacy,
    ...[...coverage].flatMap((char) => [
      { char, face: 0 },
      { char, face: 1 },
    ]),
  ];
  const book = {
    current: { char: "水", face: 4 },
    grid: "田字格",
    saved,
    history,
  };
  const restored = restore(JSON.stringify(book));
  assert.deepEqual(restored, book);
  assert.deepEqual(restored.current, { char: "水", face: 4 });
  const previous = historyView(restored.history, "all", new Date(), "").rows[8]
    ?.previous;
  assert.ok(previous?.photo);
  assert.equal(previous.face, 4);
  assert.equal(photoName(previous.photo), "study-legacy_13.png");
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
  for (const current of [
    null,
    { char: "", face: 0 },
    { char: "山", face: 2 },
    { ...sample, face: 3 },
  ]) {
    assert.throws(() => restore(JSON.stringify({ ...book, current })));
  }
});

it("frames each daily letter in full without drawing past the scan", () => {
  for (const face of museumFaces)
    for (const box of Object.values(works[face])) {
      const f = bannerFrame(box);
      const scan = scrolls[box.axis];
      assert.ok(
        f.x >= 0 &&
          f.y >= 0 &&
          f.x + f.width <= scan.width &&
          f.y + f.height <= scan.height,
      );
      assert.ok(
        f.x <= box.x &&
          f.y <= box.y &&
          f.x + f.width >= box.x + box.size &&
          f.y + f.height >= box.y + box.size,
      );
    }
});

it("rotates through every museum position once and keeps a local day stable", () => {
  const keys = new Set<string>();
  for (let day = 1; day <= 19; day++) {
    const sample = dailyInk(new Date(2026, 11, day));
    assert.deepEqual(dailyInk(new Date(2026, 11, day, 23, 59)), sample);
    assert.deepEqual(dailyInk(new Date(2026, 11, day + 19)), sample);
    keys.add(sample.face + sample.char);
  }
  assert.equal(keys.size, 19);
});
