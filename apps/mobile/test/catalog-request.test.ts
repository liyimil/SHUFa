import assert from "node:assert/strict";
import { it } from "node:test";
import { CatalogRequest } from "../src/catalog-request";

it("switching glyphs discards late results and prevents stale loading changes", async () => {
  const request = new CatalogRequest();
  const events: string[] = [];
  let resolve!: (value: string) => void;
  const old = request.run(
    (signal) =>
      new Promise<string>((done) => {
        resolve = done;
        signal.addEventListener("abort", () => events.push("cancel"));
      }),
    (value) => events.push(value),
    () => events.push("error"),
    () => events.push("old finished"),
  );
  await request.run(
    async () => "new",
    (value) => events.push(value),
    () => events.push("error"),
    () => events.push("finished"),
  );
  resolve("old");
  await old;
  assert.deepEqual(events, ["cancel", "new", "finished"]);
});

it("timeout unlocks retry and ignores a late response even if fetch ignores abort", async () => {
  const request = new CatalogRequest();
  const events: string[] = [];
  let resolve!: (value: string) => void;
  let unlock!: () => void;
  const unlocked = new Promise<void>((done) => {
    unlock = done;
  });
  const old = request.run(
    () =>
      new Promise<string>((done) => {
        resolve = done;
      }),
    (value) => events.push(value),
    (error) => events.push(String(error)),
    () => {
      events.push("finished");
      unlock();
    },
    5,
  );
  await unlocked;
  resolve("late");
  await old;
  assert.match(events[0] ?? "", /超时/);
  assert.deepEqual(events.slice(1), ["finished"]);
});
