import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrismaAnalysisRepository } from "../src/analysis/prisma-analysis.repository.js";
import type { PrismaService } from "../src/database/prisma.service.js";

type AnalysisState =
  "PENDING" | "PROCESSING" | "PASSED" | "NEEDS_RETAKE" | "FAILED";

function createHarness(initialStatus: AnalysisState) {
  let status = initialStatus;
  let analysisUpdates = 0;
  let artworkUpdate: Record<string, unknown> | null = null;
  const transaction = {
    artworkAnalysis: {
      findUnique: () => Promise.resolve({ artworkId: "artwork-id", status }),
      updateMany: (input: {
        data: { status: AnalysisState };
        where: { status: { in: AnalysisState[] } };
      }) => {
        if (!input.where.status.in.includes(status)) {
          return Promise.resolve({ count: 0 });
        }
        status = input.data.status;
        analysisUpdates += 1;
        return Promise.resolve({ count: 1 });
      },
    },
    userArtwork: {
      update: (input: { data: Record<string, unknown> }) => {
        artworkUpdate = input.data;
        return Promise.resolve({});
      },
      updateMany: (input: { data: Record<string, unknown> }) => {
        artworkUpdate = input.data;
        return Promise.resolve({ count: 1 });
      },
    },
  };
  const prisma = {
    $transaction: <T>(callback: (client: typeof transaction) => Promise<T>) =>
      callback(transaction),
  } as unknown as PrismaService;
  return {
    get analysisUpdates() {
      return analysisUpdates;
    },
    get artworkUpdate() {
      return artworkUpdate;
    },
    repository: new PrismaAnalysisRepository(prisma),
  };
}

describe("PrismaAnalysisRepository terminal states", () => {
  it("allows the same confirmation but never relabels saved practice artwork", async () => {
    const repository = new PrismaAnalysisRepository({
      $transaction: (run: (tx: unknown) => unknown) =>
        run({
          $queryRaw: async () => [],
          userArtwork: {
            findFirst: async () => ({
              id: "artwork",
              practiceAttempt: { id: "attempt" },
              confirmedCharacter: { value: "水" },
            }),
          },
        }),
    } as never);
    assert.deepEqual(
      await repository.confirmCharacter("artwork", "owner", "水", "U+6C34"),
      { character: "水" },
    );
    assert.equal(
      await repository.confirmCharacter("artwork", "owner", "永", "U+6C38"),
      null,
    );
  });
  it("rejects confirmation if deletion wins after the ownership check", async () => {
    const repository = new PrismaAnalysisRepository({
      $transaction(this: object, run: (tx: object) => unknown) {
        return run(this);
      },
      $queryRaw: async () => [],
      userArtwork: {
        findFirst: async () => ({ id: "artwork-id" }),
        updateMany: async ({ where }: { where: unknown }) => {
          assert.deepEqual(where, {
            id: "artwork-id",
            userId: "owner",
            status: "READY",
          });
          return { count: 0 };
        },
      },
      character: { upsert: async () => ({ id: "char-id", value: "永" }) },
    } as never);
    assert.equal(
      await repository.confirmCharacter("artwork-id", "owner", "永", "U+6C38"),
      null,
    );
  });

  it("hides recognition and confirmation as soon as deletion is requested", async () => {
    const repository = new PrismaAnalysisRepository({
      userArtwork: {
        findFirst: async ({ where }: { where: unknown }) => {
          assert.deepEqual(where, {
            id: "artwork-id",
            userId: "owner",
            status: { notIn: ["DELETION_PENDING", "DELETED"] },
          });
          return null;
        },
      },
    } as never);
    assert.equal(
      await repository.findOwnedArtwork("artwork-id", "owner"),
      null,
    );
  });

  it("marks a pending quality analysis failed while keeping manual confirmation available", async () => {
    const harness = createHarness("PENDING");

    const result = await harness.repository.recordFailure(
      "analysis-id",
      {
        failureCode: "QUALITY_ANALYSIS_FAILED",
        failureMessage: "AI timeout",
      },
      new Date("2026-07-18T00:00:00.000Z"),
    );

    assert.equal(result?.status, "FAILED");
    assert.equal(harness.analysisUpdates, 1);
    assert.deepEqual(harness.artworkUpdate, {
      failureCode: "QUALITY_ANALYSIS_FAILED",
      status: "READY",
    });
  });

  it("does not let a late failure overwrite a completed quality result", async () => {
    const harness = createHarness("PASSED");

    const result = await harness.repository.recordFailure(
      "analysis-id",
      {
        failureCode: "QUALITY_ANALYSIS_FAILED",
        failureMessage: "late timeout",
      },
      new Date("2026-07-18T00:00:00.000Z"),
    );

    assert.equal(result?.status, "PASSED");
    assert.equal(harness.analysisUpdates, 0);
    assert.equal(harness.artworkUpdate, null);
  });

  it("does not let a late result overwrite a terminal failure", async () => {
    const harness = createHarness("FAILED");

    const result = await harness.repository.recordResult(
      "analysis-id",
      {
        findings: [],
        metrics: {
          blur_score: 100,
          brightness: 220,
          contrast: 50,
          edge_ink_ratio: 0,
          height: 512,
          ink_coverage: 0.2,
          width: 512,
        },
        status: "PASS",
        threshold_version: "quality-v1",
      },
      new Date("2026-07-18T00:00:00.000Z"),
    );

    assert.equal(result?.status, "FAILED");
    assert.equal(harness.analysisUpdates, 0);
    assert.equal(harness.artworkUpdate, null);
  });
});
