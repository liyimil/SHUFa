import assert from "node:assert/strict";
import { it } from "node:test";
import { cleanArtwork, withoutArtwork } from "../src/artwork-deletion";
import type { PracticeView } from "../src/api";

function setup(statuses: string[], mismatchedAt = -1) {
  const calls: string[] = [];
  let index = 0;
  return {
    calls,
    run: () =>
      cleanArtwork({
        baseUrl: "https://example.test/api/v1",
        token: "private",
        artworkId: "art",
        attempts: 1,
        onRevoked: () => calls.push("hide"),
        fetcher: async (url, init) => {
          const method = init?.method ?? "GET";
          calls.push(method);
          assert.ok(
            String(url).endsWith(
              method === "DELETE" ? "/artworks/art" : "/artwork-deletions/job",
            ),
          );
          const status = statuses[index];
          if (!status) throw new Error("offline");
          return Response.json({
            artworkId: index++ === mismatchedAt ? "other" : "art",
            deletionId: "job",
            status,
          });
        },
      }),
  };
}

it("never treats a second failed cleanup as physical deletion", async () => {
  const test = setup(["DELETION_PENDING", "FAILED", "FAILED"]);
  assert.equal(await test.run(), "FAILED");
  assert.deepEqual(test.calls, ["DELETE", "hide", "GET", "DELETE"]);
});

it("polls a requeued job and reports pending when the polling window ends", async () => {
  for (const status of ["DELETED", "DELETION_PENDING"]) {
    const test = setup(["FAILED", "DELETION_PENDING", status]);
    assert.equal(await test.run(), status);
    assert.deepEqual(test.calls, ["DELETE", "hide", "DELETE", "GET"]);
  }
});

it("rejects a mismatched response and keeps the image hidden after polling disconnects", async () => {
  const mismatch = setup(["DELETED"], 0);
  await assert.rejects(mismatch.run(), /核对/);
  assert.deepEqual(mismatch.calls, ["DELETE"]);
  const wrongPoll = setup(["DELETION_PENDING", "DELETED"], 1);
  await assert.rejects(wrongPoll.run(), /核对/);
  const offline = setup(["DELETION_PENDING"]);
  await assert.rejects(offline.run());
  assert.deepEqual(offline.calls, ["DELETE", "hide", "GET"]);
});

it("removes only the revoked attempt without renumbering the rest", () => {
  const practice: PracticeView = {
    id: "session",
    character: "永",
    createdAt: "",
    master: {
      calligrapherName: "",
      glyphId: "glyph",
      imageUrl: null,
      workTitle: "",
    },
    attempts: [1, 2, 3].map((sequence) => ({
      sequence,
      artworkId: String(sequence),
      advice: null,
      analysis: null,
      createdAt: "",
      imageUrl: "private-" + sequence,
    })),
  };
  const visible = withoutArtwork(practice, "2");
  assert.deepEqual(
    visible.attempts.map((row) => row.sequence),
    [1, 3],
  );
  assert.equal(withoutArtwork(visible, "2"), visible);
  assert.equal(practice.attempts.length, 3);
});
