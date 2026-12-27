import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrismaInsightsRepository } from "../src/insights/prisma-insights.repository.js";

const adviceRow = {
  analysisRun: {
    id: "run-id",
    review: null,
    masterObjectKey: "content/glyphs/master.webp",
    masterChecksumSha256: "a".repeat(64),
    userObjectKey: "users/test/artwork.jpg",
  },
  adviceSnapshot: {
    suggestions: [
      { action: "略向左收", evidence: "重心偏右", phenomenon: "重心" },
    ],
  },
  artwork: { originalObjectKey: "users/test/artwork.jpg" },
  createdAt: new Date("2026-07-18T12:00:00.000Z"),
  id: "attempt-id",
  sequence: 1,
  session: {
    character: { value: "永" },
    id: "session-id",
    selectedGlyph: {
      id: "glyph-id",
      contentStatus: "PUBLISHED",
      authenticityGrade: "A_ORIGINAL",
      assets: [
        {
          objectKey: "content/glyphs/master.webp",
          checksum: "a".repeat(64),
          kind: "GLYPH_CROP",
          width: 500,
          height: 500,
        },
      ],
      sourceAsset: {
        rightsRecord: {
          status: "CLEARED_PUBLIC",
          validFrom: null,
          validUntil: null,
          maxPublicWidth: 500,
        },
        edition: {
          isActive: true,
          work: {
            isActive: true,
            calligrapher: { name: "欧阳询", isActive: true },
            title: "九成宫醴泉铭",
          },
        },
      },
    },
  },
};

describe("PrismaInsightsRepository", () => {
  it("deduplicates the same session stage even with a new event id", async () => {
    const prisma = {
      productEvent: {
        createMany: () => Promise.resolve({ count: 0 }),
        findFirst: () =>
          Promise.resolve({
            name: "PRACTICE_COMPLETED",
            occurredAt: new Date("2026-07-18T11:59:00.000Z"),
            practiceSessionId: "session-id",
            userId: "user-id",
          }),
      },
    };
    const repository = new PrismaInsightsRepository(prisma as never);
    const result = await repository.recordEvent({
      eventId: "event-id",
      name: "PRACTICE_COMPLETED",
      occurredAt: new Date("2026-07-18T12:00:00.000Z"),
      practiceSessionId: "session-id",
      userId: "user-id",
    });
    assert.equal(result, "DUPLICATE");
  });

  it("upserts a teacher opinion and appends an immutable audit", async () => {
    let auditData: Record<string, unknown> | null = null;
    const reviewedRow = {
      ...adviceRow,
      analysisRun: {
        id: "run-id",
        review: {
          comment: "证据与动作一致。",
          reviewerKey: "teacher@example.com",
          updatedAt: new Date("2026-07-18T12:05:00.000Z"),
          verdict: "APPROVED",
        },
      },
    };
    const transaction = {
      $queryRaw: async () => [],
      adviceReview: {
        upsert: ({ where }: { where: unknown }) => {
          assert.deepEqual(where, { runId: "run-id" });
          return Promise.resolve({});
        },
      },
      contentAudit: {
        create: (input: { data: Record<string, unknown> }) => {
          auditData = input.data;
          return Promise.resolve({});
        },
      },
      practiceAttempt: {
        findFirst: () => Promise.resolve(adviceRow),
        findUniqueOrThrow: () => Promise.resolve(reviewedRow),
      },
    };
    const prisma = {
      $transaction: (callback: (client: typeof transaction) => unknown) =>
        callback(transaction),
    };
    const repository = new PrismaInsightsRepository(prisma as never);
    const result = await repository.saveAdviceReview({
      actorKey: "teacher@example.com",
      attemptId: "attempt-id",
      runId: "run-id",
      comment: "证据与动作一致。",
      now: new Date("2026-07-18T12:05:00.000Z"),
      verdict: "APPROVED",
    });

    assert.equal(result?.review?.verdict, "APPROVED");
    assert.equal(result?.runId, "run-id");
    assert.equal(
      (auditData as { snapshot?: { runId: string } } | null)?.snapshot?.runId,
      "run-id",
    );
    assert.equal(result?.master.imageObjectKey, "content/glyphs/master.webp");
    assert.equal(
      (auditData as { action?: string } | null)?.action,
      "REVIEW_ADVICE",
    );
  });

  it("excludes replaced and withdrawn references from sampling and review", async () => {
    for (const row of [
      structuredClone(adviceRow),
      structuredClone(adviceRow),
    ].entries()) {
      const [index, sample] = row;
      if (index === 0) sample.analysisRun.masterChecksumSha256 = "b".repeat(64);
      else
        sample.session.selectedGlyph.sourceAsset.rightsRecord.maxPublicWidth = 300;
      const tx = {
        $queryRaw: async () => [],
        practiceAttempt: {
          findFirst: async () => sample,
          findMany: async () => [sample],
        },
      };
      const repository = new PrismaInsightsRepository({
        ...tx,
        $transaction: (run: (db: typeof tx) => unknown) => run(tx),
      } as never);
      assert.deepEqual(
        await repository.listAdviceSamples({ limit: 1, status: "UNREVIEWED" }),
        [],
      );
      assert.equal(
        await repository.saveAdviceReview({
          actorKey: "teacher",
          attemptId: "attempt-id",
          runId: "run-id",
          comment: "test",
          now: new Date(),
          verdict: "APPROVED",
        }),
        null,
      );
    }
  });

  it("continues past a page of stale references to find eligible samples", async () => {
    const repository = new PrismaInsightsRepository({
      practiceAttempt: {
        findMany: async ({
          cursor,
          take,
          skip,
        }: {
          cursor?: { id: string };
          take: number;
          skip?: number;
        }) => {
          if (cursor) {
            assert.equal(cursor.id, String(take - 1));
            assert.equal(skip, 1);
            return [adviceRow];
          }
          return Array.from({ length: take }, (_, i) => ({
            ...adviceRow,
            id: String(i),
            analysisRun: {
              ...adviceRow.analysisRun,
              masterChecksumSha256: null,
            },
          }));
        },
      },
    } as never);
    const rows = await repository.listAdviceSamples({
      limit: 1,
      status: "ALL",
    });
    assert.equal(rows[0]?.attemptId, "attempt-id");
  });

  it("rejects stale review forms before writing a verdict or audit", async () => {
    const tx = {
      $queryRaw: async () => [],
      practiceAttempt: { findFirst: async () => adviceRow },
    };
    const repository = new PrismaInsightsRepository({
      $transaction: (run: (db: typeof tx) => unknown) => run(tx),
    } as never);
    assert.equal(
      await repository.saveAdviceReview({
        actorKey: "teacher",
        attemptId: "attempt-id",
        runId: "old",
        comment: "旧建议",
        now: new Date(),
        verdict: "APPROVED",
      }),
      null,
    );
  });

  it("only lists ready photos with a ready analysis and the requested review state", async () => {
    const repository = new PrismaInsightsRepository({
      practiceAttempt: {
        findMany: async ({ where }: { where: Record<string, unknown> }) => {
          assert.deepEqual(where.artwork, { status: "READY" });
          assert.deepEqual(where.analysisRun, {
            status: "READY",
            review: null,
          });
          return [adviceRow];
        },
      },
    } as never);
    const samples = await repository.listAdviceSamples({
      limit: 1,
      status: "UNREVIEWED",
    });
    assert.equal(samples[0]?.runId, "run-id");
  });
});
