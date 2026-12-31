import { it } from "node:test";
import assert from "node:assert/strict";
import {
  localDay,
  monthSummary,
  recommendPractice,
} from "../src/practice-calendar";
import type { Entry } from "../src/study";

const wen = { char: "水", face: 3 } as const;
const song = { char: "水", face: 4 } as const;
const a = { ...wen, at: new Date(2024, 1, 29, 23, 59).getTime() };
const b = { ...song, at: new Date(2024, 1, 29, 8).getTime() };
const c = { ...wen, at: new Date(2024, 2, 1).getTime() };
const history: Entry[] = [a, b, c];

it("counts local dates, distinct characters and attempts separately across leap day", () => {
  const feb = monthSummary(history, new Date(a.at));
  assert.equal(feb.count, 29);
  assert.equal(feb.offset, 3);
  assert.equal(feb.attempts, 2);
  assert.equal(feb.characters, 1);
  assert.equal(feb.days.size, 1);
  assert.equal(feb.days.get(29), 2);
  assert.equal(monthSummary([c], new Date(a.at)).days.size, 0);
  assert.equal(monthSummary(history, new Date(c.at)).attempts, 1);
  assert.equal(localDay(new Date(c.at)) - localDay(new Date(a.at)), 1);
  assert.equal(
    localDay(new Date(2026, 0, 1)) - localDay(new Date(2025, 11, 31, 23, 59)),
    1,
  );
});
it("reviews the exact source, honoring favorites but not recommending today's practice", () => {
  const today = new Date(c.at);
  assert.equal(recommendPractice({ history, saved: [wen] }, today)?.item, b);
  assert.equal(
    recommendPractice({ history: [], saved: [song] }, today),
    undefined,
  );
  assert.equal(
    recommendPractice({ history: [a, c], saved: [] }, today),
    undefined,
  );
  const later = new Date(2024, 2, 4);
  assert.deepEqual(recommendPractice({ history, saved: [wen] }, later), {
    item: c,
    days: 3,
    favorite: true,
  });
  assert.deepEqual(recommendPractice({ history, saved: [] }, later), {
    item: b,
    days: 4,
    favorite: false,
  });
  assert.equal(
    recommendPractice({ history: [c], saved: [] }, new Date(a.at)),
    undefined,
  );
});
