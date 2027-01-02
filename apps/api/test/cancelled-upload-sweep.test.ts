import assert from "node:assert/strict";
import { it } from "node:test";
import { CancelledUploadSweep } from "../src/upload/cancelled-upload-sweep.js";

it("only sweeps cancelled originals past expiry and continues through failures", async () => {
  const now = new Date("2026-08-01T12:05:00Z");
  const calls: string[] = [];
  const rows = Array.from({ length: 101 }, (_, i) => ({
    id: String(i).padStart(3, "0"),
    objectKey: String(i),
    artwork: {
      userId: "owner",
      originalObjectKey: i === 1 ? "different" : String(i),
    },
  }));
  const uploadSession = {
    async findMany({
      where,
      take,
      orderBy,
    }: {
      where: { id: { gt?: string } };
      take: number;
      orderBy: unknown;
    }) {
      assert.deepEqual(where, {
        id: { gt: where.id.gt },
        completedAt: null,
        expiresAt: { lte: new Date("2026-08-01T12:00:00Z") },
        artwork: { status: "DELETED", deletionTask: null },
      });
      assert.deepEqual(orderBy, { id: "asc" });
      assert.equal(take, 100);
      return rows
        .filter((r) => !where.id.gt || r.id > where.id.gt)
        .slice(0, take);
    },
  };
  const sweep = new CancelledUploadSweep({ uploadSession } as never, {
    async reconcileCancelledOriginal(key, user) {
      assert.equal(user, "owner");
      calls.push(key);
      if (key === "2") throw new Error("unavailable");
      return key === "100";
    },
  });
  assert.deepEqual(await sweep.runBatch(now), {
    checked: 100,
    removed: 0,
    failed: 2,
  });
  assert.deepEqual(await sweep.runBatch(now), {
    checked: 1,
    removed: 1,
    failed: 0,
  });
  assert.equal(calls.includes("1"), false);
  assert.equal(calls.length, 100);
  await sweep.runBatch(now);
  assert.equal(calls[100], "0");
  assert.equal(calls[101], "2");
});
