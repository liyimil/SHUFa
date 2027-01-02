import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import books from "../lib/seed-index.json";

test("the admin seed finder matches each museum reference and every documented position", () => {
  const doc = readFileSync(
    new URL("../../../docs/seed-transcription-index.md", import.meta.url),
    "utf8",
  );
  const rows = doc
    .split(/\r?\n/)
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((row) =>
      row
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  assert.equal(rows.length, 60);
  assert.equal(new Set(rows.map((row) => row[0])).size, 60);
  assert.equal(new Set(books.map((book) => book.accession)).size, 8);
  for (const row of rows) {
    assert.equal(row.length, books.length + 1);
    assert.ok(row.slice(1).some((cell) => cell !== "—"));
  }
  for (const [index, book] of books.entries()) {
    assert.equal(new URL(book.url).origin, "https://digitalarchive.npm.gov.tw");
    assert.ok(
      doc.includes(
        "[" + book.title + "](" + book.url + ")：" + book.segments + " 段",
      ),
    );
    assert.deepEqual(
      book.positions,
      Object.fromEntries(
        rows
          .filter((row) => row[index + 1] !== "—")
          .map((row) => [row[0], row[index + 1]]),
      ),
    );
    for (const value of Object.values(book.positions)) {
      assert.match(value, /^[1-9]\d*:[1-9]\d*$/);
      assert.ok(Number(value.split(":")[0]) <= book.segments);
    }
  }
});
