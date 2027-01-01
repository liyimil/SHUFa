import assert from "node:assert/strict";
import { it } from "node:test";
import {
  commitNotebook,
  restore,
  sourceId,
  newNotebook,
  finishIntroduction,
} from "../src/study";
import { coverage } from "../src/study-fonts";

it("only new installs opt into the hint and skipping it creates no practice", () => {
  const legacy = { saved: [], history: [] };
  assert.deepEqual(restore(JSON.stringify(legacy)), legacy);
  const first = newNotebook();
  assert.equal(first.introduction, true);
  assert.deepEqual(restore(JSON.stringify(finishIntroduction(first))), legacy);
  assert.deepEqual(
    restore(JSON.stringify({ ...legacy, introduction: "true" })),
    legacy,
  );
});

// Freeze the original positions independently of the current catalog ordering.
const positions = [
  [2, "2023.162.2", "永夜桂影", [1, 2, 6, 7]],
  [2, "2023.162.1", "清晨卷霜", [1, 2, 5, 7]],
  [3, "1998.169", "金水文自天", [8, 9, 15, 17, 18]],
  [4, "1961.421.2", "行到水坐看起", [1, 2, 3, 6, 7, 9]],
] as const;

it("keeps all 119 sample identities, grid and photo links across repeated saves", () => {
  const samples = positions.flatMap(([face, id, text, orders]) =>
    [...text].map((char, i) => {
      assert.equal(sourceId({ char, face }), "cma:" + id + ":v1:" + orders[i]);
      return { char, face };
    }),
  );
  const saved = [
    ...samples,
    ...[...coverage].flatMap((char) => [
      { char, face: 0 as const },
      { char, face: 1 as const },
    ]),
  ];
  assert.equal(new Set(saved.map(sourceId)).size, 13545);
  const history = samples.map((item, i) => ({
    ...item,
    at: i,
    photo: "missing-" + i + ".png",
  }));
  let raw = JSON.stringify({
    current: { char: "水", face: 4 },
    grid: "田字格",
    saved,
    history,
  });
  let temp = "";
  const pending = {
    write: (data: string) => {
      temp = data;
    },
    read: () => temp,
    replace: () => {
      raw = temp;
    },
  };
  commitNotebook(restore(raw), pending);
  const first = raw;
  const result = restore(raw);
  assert.equal(result.current?.sourceId, "cma:1961.421.2:v1:3");
  assert.equal(result.grid, "田字格");
  assert.deepEqual(
    result.history,
    history.map((item) => ({ ...item, sourceId: sourceId(item) })),
  );
  assert.deepEqual(
    result.saved.map((row) => row.sourceId),
    saved.map(sourceId),
  );
  commitNotebook(result, pending);
  assert.equal(raw, first);
});

it("does not replace the notebook after an interrupted or stale write or mismatched reference", () => {
  const book = restore(
    '{"saved":[],"history":[],"current":{"char":"水","face":4}}',
  );
  let replaced = false;
  const pending = {
    write: () => {},
    read: () => '{"saved":[],"history":[]}',
    replace: () => {
      replaced = true;
    },
  };
  assert.throws(() => commitNotebook(book, pending), /incomplete/);
  assert.throws(
    () =>
      commitNotebook(book, {
        ...pending,
        write: () => {
          throw Error("interrupted");
        },
      }),
    /interrupted/,
  );
  const mismatch = {
    ...book,
    current: { ...book.current!, sourceId: "cma:1998.169:v1:9" },
  };
  assert.throws(() => restore(JSON.stringify(mismatch)));
  assert.throws(() => commitNotebook(mismatch, pending));
  assert.equal(replaced, false);
});
