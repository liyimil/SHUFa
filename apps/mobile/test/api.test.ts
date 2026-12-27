import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ApiRequestError,
  cancelArtworkUpload,
  candidateCharactersFor,
  confirmArtworkCharacter,
  confirmRepeatCharacter,
  createFavoriteGroup,
  createAnonymousSession,
  createArtworkUpload,
  createPracticeShare,
  fetchCatalog,
  fetchGlyphDetail,
  getPrivacyPreferences,
  listFavoriteLibrary,
  listFeedback,
  listPractices,
  normalizeApiBaseUrl,
  trackProductEvent,
  refreshAnonymousSession,
  placeFavoriteGlyph,
  reorderFavoriteGlyph,
  reorderFavoriteGroup,
  submitAdviceFeedback,
  submitFeedback,
  upgradeAnonymousSession,
  updatePrivacyPreferences,
  unfavoriteGlyph,
  waitForArtworkAnalysis,
  waitForArtworkDeletion,
  waitForPracticeAdvice,
  PracticeChangedError,
  switchPracticeGlyph,
  refreshPracticeAnalysis,
  type PracticeView,
} from "../src/api";

describe("repeat character confirmation", () => {
  const base = "https://api.example.test/api/v1";
  it("resolves a variant before confirming the original spelling", async () => {
    const calls: string[] = [];
    const confirmed = await confirmRepeatCharacter(
      base,
      "private",
      "art",
      " 風 ",
      "风",
      async (url, init) => {
        calls.push(String(url));
        if (init?.method === "GET") {
          assert.equal(new Headers(init.headers).has("Authorization"), false);
          return Response.json({
            query: "風",
            canonicalCharacter: "风",
            glyphs: [{ id: "reference" }],
          });
        }
        assert.deepEqual(JSON.parse(String(init?.body)), { character: "風" });
        return Response.json({ character: "風" });
      },
    );
    assert.equal(confirmed, "風");
    assert.deepEqual(calls, [
      base + "/characters/" + encodeURIComponent("風") + "/glyphs",
      base + "/artworks/art/character",
    ]);
  });
  it("does not change the artwork on missing, unrelated or mismatched catalog results", async () => {
    for (const alternative of [
      { query: "水" },
      { canonicalCharacter: null },
      { canonicalCharacter: "水" },
      { glyphs: [] },
    ]) {
      const methods: string[] = [];
      await assert.rejects(
        confirmRepeatCharacter(
          base,
          "private",
          "art",
          "風",
          "风",
          async (_url, init) => {
            methods.push(String(init?.method));
            return Response.json({
              query: "風",
              canonicalCharacter: "风",
              glyphs: [{ id: "reference" }],
              ...alternative,
            });
          },
        ),
        /本次尚未保存/,
      );
      assert.deepEqual(methods, ["GET"]);
    }
  });
  it("keeps exact repeats independent of catalog availability and rejects a changed confirmation", async () => {
    const methods: string[] = [];
    await assert.rejects(
      confirmRepeatCharacter(
        base,
        "private",
        "art",
        "𠮷",
        "𠮷",
        async (_url, init) => {
          methods.push(String(init?.method));
          return Response.json({ character: "吉" });
        },
      ),
      /不一致/,
    );
    assert.deepEqual(methods, ["POST"]);
  });
});

const pendingPractice: PracticeView = {
  id: "session",
  character: "永",
  createdAt: "",
  master: {
    glyphId: "glyph",
    calligrapherName: "fixture",
    workTitle: "fixture",
    imageUrl: null,
  },
  attempts: [
    {
      artworkId: "art",
      sequence: 1,
      imageUrl: "",
      createdAt: "",
      analysis: { id: "run-1", status: "PENDING", failureCode: null },
      advice: null,
    },
  ],
};

it("shares only the displayed reference and ordered artwork IDs", async () => {
  await createPracticeShare(
    "https://example.test",
    "token",
    pendingPractice,
    async (url, init) => {
      assert.equal(
        String(url),
        "https://example.test/practices/session/shares",
      );
      assert.deepEqual(JSON.parse(String(init?.body)), {
        expectedGlyphId: "glyph",
        expectedArtworkIds: ["art"],
      });
      return Response.json({ id: "share" }, { status: 201 });
    },
  );
});

it("refreshes only stale generations and verifies a lost response by reading once", async () => {
  const current = structuredClone(pendingPractice);
  current.master.imageUrl = "https://example.test/master";
  current.attempts[0]!.analysis = {
    id: "old",
    status: "FAILED",
    failureCode: "ANALYSIS_INPUT_CHANGED",
  };
  const calls: string[] = [];
  const result = await refreshPracticeAnalysis(
    "https://example.test",
    "token",
    current,
    async (_url, init) => {
      calls.push(String(init?.method));
      if (init?.method === "PATCH") {
        assert.deepEqual(JSON.parse(String(init.body)), {
          glyphId: "glyph",
          expectedGlyphId: "glyph",
          expectedArtworkIds: ["art"],
          refreshStaleRunIds: ["old"],
        });
        throw new Error("lost response");
      }
      return Response.json({ ...pendingPractice, master: current.master });
    },
  );
  assert.deepEqual(calls, ["PATCH", "GET"]);
  assert.equal(result.attempts[0]?.analysis?.id, "run-1");
  await assert.rejects(
    refreshPracticeAnalysis(
      "https://example.test",
      "token",
      current,
      async () => Response.json(current),
    ),
    PracticeChangedError,
  );
  await assert.rejects(
    refreshPracticeAnalysis("https://example.test", "token", result),
    /没有可重新分析/,
  );
  current.master.imageUrl = null;
  await assert.rejects(
    refreshPracticeAnalysis("https://example.test", "token", current),
    /没有可重新分析/,
  );
});

it("reconciles a lost switch response without repeating the mutation", async () => {
  const calls: string[] = [];
  let sent: unknown;
  const result = await switchPracticeGlyph(
    "https://example.test",
    "token",
    pendingPractice,
    "new",
    async (url, init) => {
      calls.push(String(init?.method));
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer token",
      );
      if (init?.method === "PATCH") {
        assert.equal(
          String(url),
          "https://example.test/practices/session/glyph",
        );
        sent = JSON.parse(String(init.body));
        throw new Error("lost response");
      }
      return Response.json({
        ...pendingPractice,
        master: { ...pendingPractice.master, glyphId: "new" },
      });
    },
  );
  assert.deepEqual(sent, {
    glyphId: "new",
    expectedGlyphId: "glyph",
    expectedArtworkIds: ["art"],
  });
  assert.equal(result.master.glyphId, "new");
  assert.deepEqual(calls, ["PATCH", "GET"]);
});

it("rejects a switch when the glyph or attempt list does not match", async () => {
  const updated = {
    ...pendingPractice,
    master: { ...pendingPractice.master, glyphId: "new" },
  };
  for (const invalid of [
    pendingPractice,
    { ...updated, attempts: [] },
    { ...updated, id: "another" },
  ]) {
    await assert.rejects(
      switchPracticeGlyph(
        "https://example.test",
        "token",
        pendingPractice,
        "new",
        async () => Response.json(invalid),
      ),
      PracticeChangedError,
    );
  }
});

it("waits for earlier comparisons when the newest result arrives first", async () => {
  let calls = 0;
  const row = pendingPractice.attempts[0]!;
  const result = await waitForPracticeAdvice(
    "https://example.test",
    "token",
    "session",
    3,
    async () => {
      calls++;
      return Response.json({
        ...pendingPractice,
        attempts: [
          calls === 1 ? row : { ...row, analysis: { status: "FAILED" } },
          {
            ...row,
            sequence: 2,
            artworkId: "second",
            analysis: { status: "READY" },
            advice: { status: "LOW_CONFIDENCE" },
          },
        ],
      });
    },
    { delay: async () => {} },
  );
  assert.equal(calls, 2);
  assert.equal(result.attempts[0]?.analysis?.status, "FAILED");
});

it("rejects a changed earlier artwork even if the latest photo is unchanged", async () => {
  const first = pendingPractice.attempts[0]!;
  const last = { ...first, sequence: 2, artworkId: "second" };
  const expected = { ...pendingPractice, attempts: [first, last] };
  for (const attempts of [
    [last],
    [{ ...first, artworkId: "other" }, last],
    [{ ...first, sequence: 3 }, last],
  ]) {
    await assert.rejects(
      waitForPracticeAdvice(
        "https://example.test",
        "token",
        expected.id,
        1,
        async () => Response.json({ ...expected, attempts }),
        { expected },
      ),
      PracticeChangedError,
    );
  }
});

it("reports failures immediately while a second attempt is pending", async () => {
  const first = pendingPractice.attempts[0]!;
  const last = { ...first, sequence: 2, artworkId: "second", analysis: null };
  const expected = { ...pendingPractice, attempts: [first, last] };
  for (const change of [
    {
      analysis: {
        id: "run-1",
        status: "FAILED",
        failureCode: "ANALYSIS_INPUT_CHANGED",
      },
    },
    {
      analysis: {
        id: "run-1",
        status: "FAILED",
        failureCode: "STRUCTURE_ANALYSIS_FAILED",
      },
    },
  ]) {
    let calls = 0;
    const result = await waitForPracticeAdvice(
      "https://example.test",
      "token",
      expected.id,
      3,
      async () => {
        calls++;
        return Response.json({
          ...expected,
          attempts: [{ ...first, ...change }, last],
        });
      },
      { expected, delay: async () => {} },
    );
    assert.equal(calls, 1);
    assert.equal(
      result.attempts[0]?.analysis?.failureCode,
      change.analysis.failureCode,
    );
  }
});

it("stops polling when the record, glyph or latest photo changes", async () => {
  const expected = pendingPractice;
  for (const change of [
    { id: "other" },
    { character: "水" },
    { master: { ...expected.master, glyphId: "new" } },
    { attempts: [] },
    { attempts: [{ ...expected.attempts[0], artworkId: "new" }] },
  ]) {
    let calls = 0;
    await assert.rejects(
      waitForPracticeAdvice(
        "https://example.test",
        "token",
        expected.id,
        3,
        async () => {
          calls++;
          return Response.json({ ...expected, ...change });
        },
        { expected },
      ),
      PracticeChangedError,
    );
    assert.equal(calls, 1);
  }
});

it("bounds pending polls and permits a fresh read without a new upload", async () => {
  const expected = pendingPractice;
  let reads = 0;
  const query = () =>
    waitForPracticeAdvice(
      "https://example.test",
      "token",
      expected.id,
      2,
      async (url, init) => {
        assert.equal(String(url), "https://example.test/practices/session");
        assert.equal(init?.method, "GET");
        reads++;
        return Response.json(
          reads < 3
            ? expected
            : {
                ...expected,
                attempts: [
                  {
                    ...expected.attempts[0],
                    analysis: { status: "READY" },
                    advice: { status: "LOW_CONFIDENCE" },
                  },
                ],
              },
        );
      },
      { expected, delay: async () => {} },
    );
  assert.equal((await query()).attempts[0]?.analysis?.status, "PENDING");
  assert.equal((await query()).attempts[0]?.advice?.status, "LOW_CONFIDENCE");
  assert.equal(reads, 3);
});

it("ignores a late response on a cancelled practice query", async () => {
  const controller = new AbortController();
  await assert.rejects(
    waitForPracticeAdvice(
      "https://example.test",
      "token",
      "session",
      1,
      async (_url, init) => {
        assert.equal(init?.signal, controller.signal);
        controller.abort();
        return Response.json(pendingPractice);
      },
      { signal: controller.signal, expected: pendingPractice },
    ),
    { name: "AbortError" },
  );
});

it("keeps ranked choices separate from the corrected character used by public search", async () => {
  const base = "https://api.example.test/api/v1";
  const candidates = [
    { character: "永", confidence: 0.84 },
    { character: "水", confidence: 0.71 },
  ];
  const analysis = {
    status: "PASSED" as const,
    metrics: null,
    findings: [],
    thresholdVersion: null,
    recognition: {
      status: "AVAILABLE" as const,
      modelVersion: "fixture-v1",
      candidates,
    },
  };
  assert.deepEqual(candidateCharactersFor(analysis), ["永", "水"]);
  assert.deepEqual(
    candidateCharactersFor({ ...analysis, status: "NEEDS_RETAKE" }),
    [],
  );
  for (const malformed of [
    [...candidates].reverse(),
    [...candidates, ...candidates],
    [{ character: "木", confidence: NaN }],
  ]) {
    assert.deepEqual(
      candidateCharactersFor({
        ...analysis,
        recognition: { ...analysis.recognition, candidates: malformed },
      }),
      [],
    );
  }
  const confirmed = await confirmArtworkCharacter(
    base,
    "private",
    "art",
    " 水 ",
    async (url, init) => {
      assert.equal(String(url), base + "/artworks/art/character");
      assert.deepEqual(JSON.parse(String(init?.body)), { character: "水" });
      return Response.json({ character: "水" });
    },
  );
  await fetchCatalog(base, confirmed, {}, async (url, init) => {
    assert.equal(
      String(url),
      base + "/characters/" + encodeURIComponent("水") + "/glyphs",
    );
    assert.equal(new Headers(init?.headers).has("Authorization"), false);
    return Response.json({ glyphs: [] });
  });
  await assert.rejects(
    confirmArtworkCharacter(base, "private", "art", "水", async () =>
      Response.json({ character: "永" }),
    ),
    /不一致/,
  );
});

const identitySession = {
  accessToken: "signed-token",
  expiresInSeconds: 900,
  refreshExpiresInSeconds: 2_592_000,
  refreshToken: "a".repeat(43),
  tokenType: "Bearer" as const,
  user: { id: "user-id", kind: "anonymous" as const },
};

describe("mobile API client", () => {
  it("keeps advice tickets scoped to the attempt and dimension without copying images", async () => {
    const bodies: unknown[] = [];
    const fetcher: typeof fetch = async (_, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "ticket" }), { status: 201 });
    };
    for (const input of [
      {
        sequence: 2,
        code: "CENTER_X",
        accurate: false,
        reason: "  实际偏左  ",
      },
      { sequence: 2, code: "PROPORTION", accurate: true, reason: "   " },
      { sequence: 3, code: "NONE", accurate: false, reason: "没有提示" },
    ] as const) {
      await submitAdviceFeedback(
        "https://api.example.com",
        "token",
        "run-2",
        input,
        fetcher,
      );
    }
    const base = {
      kind: "STRUCTURE_ADVICE",
      referenceType: "PracticeAnalysisRun",
      referenceId: "run-2",
    };
    assert.deepEqual(bodies, [
      {
        ...base,
        accurate: false,
        message: "第 2 次 · 横向重心 · 不准确\n说明：实际偏左",
      },
      { ...base, accurate: true, message: "第 2 次 · 宽高比 · 有帮助" },
      {
        ...base,
        accurate: false,
        message: "第 3 次 · 未给出调整建议 · 不准确\n说明：没有提示",
      },
    ]);
    for (const [sequence, reason] of [
      [0, ""],
      [1, "长".repeat(501)],
    ] as const) {
      await assert.rejects(
        submitAdviceFeedback(
          "https://api.example.com",
          "token",
          "session",
          { sequence, code: "CENTER_Y", accurate: false, reason },
          fetcher,
        ),
      );
    }
    assert.equal(bodies.length, 3);
  });

  it("normalizes the configured API base URL", () => {
    assert.equal(
      normalizeApiBaseUrl(" https://api.example.com/api/v1/ "),
      "https://api.example.com/api/v1",
    );
    assert.throws(() => normalizeApiBaseUrl("api.example.com"));
  });

  it("reads an anonymous access token", async () => {
    const fetcher: typeof fetch = async () =>
      new Response(JSON.stringify(identitySession), {
        headers: { "content-type": "application/json" },
        status: 201,
      });

    const session = await createAnonymousSession(
      "https://api.example.com/api/v1",
      fetcher,
    );

    assert.deepEqual(session, identitySession);
  });

  it("surfaces a validated API request id with structured errors", async () => {
    const requestId = "mobile-request-123";
    await assert.rejects(
      createAnonymousSession("https://api.example.com/api/v1", async () =>
        Response.json(
          { code: "SERVICE_BUSY", message: "服务暂时繁忙。" },
          { headers: { "X-Request-Id": requestId }, status: 503 },
        ),
      ),
      (error: unknown) => {
        assert.ok(error instanceof ApiRequestError);
        assert.equal(error.status, 503);
        assert.equal(error.code, "SERVICE_BUSY");
        assert.equal(error.requestId, requestId);
        assert.match(error.message, /错误代码：SERVICE_BUSY/);
        assert.match(error.message, new RegExp(requestId));
        return true;
      },
    );
  });

  it("calls the favorite copybook grouping and ordering endpoints", async () => {
    const calls: Array<{ body: string; method: string; url: string }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({
        body: String(init?.body ?? ""),
        method: String(init?.method),
        url,
      });
      if (url.endsWith("/favorites")) {
        return Response.json({ groups: [], ungrouped: [] });
      }
      if (url.endsWith("/favorite-groups")) {
        return Response.json({ id: "group-id", name: "颜体", sortOrder: 0 });
      }
      return Response.json({ ok: true });
    };

    await listFavoriteLibrary(
      "https://api.example.com/api/v1",
      "token",
      fetcher,
    );
    await createFavoriteGroup(
      "https://api.example.com/api/v1",
      "token",
      "颜体",
      fetcher,
    );
    await placeFavoriteGlyph(
      "https://api.example.com/api/v1",
      "token",
      "glyph-id",
      "group-id",
      fetcher,
    );
    await reorderFavoriteGlyph(
      "https://api.example.com/api/v1",
      "token",
      "glyph-id",
      "UP",
      fetcher,
    );
    await reorderFavoriteGroup(
      "https://api.example.com/api/v1",
      "token",
      "group-id",
      "DOWN",
      fetcher,
    );
    await unfavoriteGlyph(
      "https://api.example.com/api/v1",
      "token",
      "glyph-id",
      fetcher,
    );

    assert.deepEqual(
      calls.map(({ method, url }) => ({ method, url })),
      [
        { method: "GET", url: "https://api.example.com/api/v1/favorites" },
        {
          method: "POST",
          url: "https://api.example.com/api/v1/favorite-groups",
        },
        {
          method: "PUT",
          url: "https://api.example.com/api/v1/favorites/glyphs/glyph-id",
        },
        {
          method: "POST",
          url: "https://api.example.com/api/v1/favorites/glyphs/glyph-id/reorder",
        },
        {
          method: "POST",
          url: "https://api.example.com/api/v1/favorite-groups/group-id/reorder",
        },
        {
          method: "DELETE",
          url: "https://api.example.com/api/v1/favorites/glyphs/glyph-id",
        },
      ],
    );
    assert.deepEqual(JSON.parse(calls[2]!.body), { groupId: "group-id" });
    assert.deepEqual(JSON.parse(calls[3]!.body), { direction: "UP" });
  });

  it("upgrades legacy access and rotates refresh credentials", async () => {
    let authorization = "";
    let refreshBody = "";
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/identity/session")) {
        authorization = new Headers(init?.headers).get("Authorization") ?? "";
      } else {
        refreshBody = String(init?.body);
      }
      return new Response(JSON.stringify(identitySession), {
        headers: { "Content-Type": "application/json" },
        status: 201,
      });
    };

    await upgradeAnonymousSession(
      "https://api.example.com/api/v1",
      "legacy-token",
      fetcher,
    );
    await refreshAnonymousSession(
      "https://api.example.com/api/v1",
      "old-refresh-token",
      fetcher,
    );

    assert.equal(authorization, "Bearer legacy-token");
    assert.deepEqual(JSON.parse(refreshBody), {
      refreshToken: "old-refresh-token",
    });
  });

  it("cancels a pending upload through the authenticated cleanup boundary", async () => {
    let authorization = "";
    let requestedUrl = "";
    const result = await cancelArtworkUpload(
      "https://api.example.com/api/v1",
      "signed-token",
      "upload-id",
      async (input, init) => {
        requestedUrl = String(input);
        authorization = new Headers(init?.headers).get("Authorization") ?? "";
        return Response.json({
          artworkId: "artwork-id",
          status: "DELETED",
          uploadId: "upload-id",
        });
      },
    );

    assert.equal(
      requestedUrl,
      "https://api.example.com/api/v1/uploads/upload-id/cancel",
    );
    assert.equal(authorization, "Bearer signed-token");
    assert.equal(result.status, "DELETED");
  });

  it("sends a stable client request id when reserving an upload", async () => {
    let requestBody = "";
    const controller = new AbortController();
    await createArtworkUpload(
      "https://api.example.com/api/v1",
      "signed-token",
      {
        clientRequestId: "mobile-request-0001",
        height: 1024,
        mimeType: "image/jpeg",
        sizeBytes: 2048,
        width: 1024,
      },
      async (_input, init) => {
        requestBody = String(init?.body);
        assert.equal(init?.signal, controller.signal);
        return Response.json({
          artworkId: "artwork-id",
          expiresAt: "2026-07-18T00:10:00.000Z",
          maxBytes: 2048,
          requiredHeaders: { "Content-Type": "image/jpeg" },
          uploadId: "upload-id",
          uploadUrl: "https://storage.example/upload",
        });
      },
      controller.signal,
    );

    assert.deepEqual(JSON.parse(requestBody), {
      clientRequestId: "mobile-request-0001",
      height: 1024,
      mimeType: "image/jpeg",
      sizeBytes: 2048,
      width: 1024,
    });
  });

  it("records a typed product event without arbitrary metadata", async () => {
    let requestBody = "";
    await trackProductEvent(
      "https://api.example.com/api/v1",
      "signed-token",
      {
        eventId: "4b02e7dd-24de-47e3-ab13-1d4a7f952935",
        name: "PRACTICE_COMPLETED",
        occurredAt: "2026-07-18T12:00:00.000Z",
        practiceSessionId: "53a3e68c-c38c-4b79-90b4-ab1212491184",
      },
      async (input, init) => {
        assert.equal(String(input), "https://api.example.com/api/v1/events");
        requestBody = String(init?.body);
        return Response.json({
          eventId: "4b02e7dd-24de-47e3-ab13-1d4a7f952935",
          status: "RECORDED",
        });
      },
    );

    assert.deepEqual(Object.keys(JSON.parse(requestBody)).sort(), [
      "eventId",
      "name",
      "occurredAt",
      "practiceSessionId",
    ]);
  });

  it("loads the current user's practice history", async () => {
    let authorization = "";
    const history = await listPractices(
      "https://api.example.com/api/v1",
      "signed-token",
      async (_input, init) => {
        authorization = new Headers(init?.headers).get("Authorization") ?? "";
        return new Response("[]", {
          headers: { "Content-Type": "application/json" },
          status: 200,
        });
      },
    );

    assert.deepEqual(history, []);
    assert.equal(authorization, "Bearer signed-token");
  });

  it("sends catalog filters and uses the public glyph detail boundary", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      return new Response(
        JSON.stringify(
          url.includes("/glyphs/glyph-id")
            ? {}
            : {
                canonicalCharacter: "永",
                facets: { calligraphers: [], scriptStyles: [], works: [] },
                filters: { scriptStyle: "REGULAR" },
                glyphs: [],
                query: "永",
              },
        ),
        { headers: { "Content-Type": "application/json" }, status: 200 },
      );
    };

    await fetchCatalog(
      "https://api.example.com/api/v1",
      "永",
      { scriptStyle: "REGULAR", workId: "work-id" },
      fetcher,
    );
    await fetchGlyphDetail(
      "https://api.example.com/api/v1",
      "glyph-id",
      fetcher,
    );

    assert.equal(
      urls[0],
      "https://api.example.com/api/v1/characters/%E6%B0%B8/glyphs?scriptStyle=REGULAR&workId=work-id",
    );
    assert.equal(urls[1], "https://api.example.com/api/v1/glyphs/glyph-id");
  });

  it("reads and updates independent privacy permissions", async () => {
    const preferences = {
      allowArtworkStorage: true,
      allowModelTraining: false,
      allowPublicSharing: false,
      policyVersion: "privacy-v1",
      sharingUpdatedAt: "2026-07-18T00:00:00.000Z",
      storageUpdatedAt: "2026-07-18T00:00:00.000Z",
      trainingUpdatedAt: "2026-07-18T00:00:00.000Z",
      updatedAt: "2026-07-18T00:00:00.000Z",
    };
    const methods: string[] = [];
    const bodies: string[] = [];
    const fetcher: typeof fetch = async (_input, init) => {
      methods.push(init?.method ?? "GET");
      if (init?.body) bodies.push(String(init.body));
      return new Response(JSON.stringify(preferences), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      });
    };

    await getPrivacyPreferences(
      "https://api.example.com/api/v1",
      "signed-token",
      fetcher,
    );
    await updatePrivacyPreferences(
      "https://api.example.com/api/v1",
      "signed-token",
      { allowModelTraining: true },
      fetcher,
    );

    assert.deepEqual(methods, ["GET", "PUT"]);
    assert.deepEqual(JSON.parse(bodies[0] ?? "{}"), {
      allowModelTraining: true,
    });
  });

  it("submits typed issue feedback and reads its processing status", async () => {
    const requests: Array<{ body: string; method: string; url: string }> = [];
    const ticket = {
      accurate: null,
      createdAt: "2026-07-18T00:00:00.000Z",
      id: "feedback-id",
      kind: "CONTENT_ERROR",
      message: "出处页码有误",
      referenceId: "glyph-id",
      referenceType: "Glyph",
      resolutionNote: null,
      resolvedAt: null,
      status: "OPEN",
      updatedAt: "2026-07-18T00:00:00.000Z",
    };
    const fetcher: typeof fetch = async (input, init) => {
      requests.push({
        body: String(init?.body ?? ""),
        method: init?.method ?? "GET",
        url: String(input),
      });
      return Response.json(init?.method === "POST" ? ticket : [ticket]);
    };
    await submitFeedback(
      "https://api.example.com/api/v1",
      "signed-token",
      {
        kind: "CONTENT_ERROR",
        message: "出处页码有误",
        referenceId: "glyph-id",
        referenceType: "Glyph",
      },
      fetcher,
    );
    const tickets = await listFeedback(
      "https://api.example.com/api/v1",
      "signed-token",
      fetcher,
    );
    assert.equal(requests[0]?.method, "POST");
    assert.equal(requests[1]?.method, "GET");
    assert.equal(requests[0]?.url, "https://api.example.com/api/v1/feedback");
    assert.equal(tickets[0]?.status, "OPEN");
  });

  it("polls until image quality analysis is complete", async () => {
    let requests = 0;
    const result = await waitForArtworkAnalysis(
      "https://api.example.com/api/v1",
      "token",
      "artwork-id",
      {
        attempts: 3,
        delay: () => Promise.resolve(),
        fetcher: async () => {
          requests += 1;
          return new Response(
            JSON.stringify({
              analysis: {
                findings: [],
                metrics: null,
                status: requests === 1 ? "PROCESSING" : "PASSED",
                thresholdVersion: "quality-v1",
              },
              artworkId: "artwork-id",
              artworkStatus: requests === 1 ? "PROCESSING" : "READY",
              createdAt: "2026-07-18T00:00:00.000Z",
            }),
            { headers: { "Content-Type": "application/json" }, status: 200 },
          );
        },
        intervalMilliseconds: 0,
      },
    );

    assert.equal(requests, 2);
    assert.equal(result.analysis?.status, "PASSED");
  });

  it("stops image polling when quality analysis has terminally failed", async () => {
    let requests = 0;
    const result = await waitForArtworkAnalysis(
      "https://api.example.com/api/v1",
      "token",
      "artwork-id",
      {
        attempts: 3,
        delay: () => Promise.resolve(),
        fetcher: async () => {
          requests += 1;
          return Response.json({
            analysis: {
              findings: [],
              metrics: null,
              status: "FAILED",
              thresholdVersion: null,
            },
            artworkId: "artwork-id",
            artworkStatus: "READY",
            confirmedCharacter: null,
            createdAt: "2026-07-18T00:00:00.000Z",
          });
        },
        intervalMilliseconds: 0,
      },
    );

    assert.equal(requests, 1);
    assert.equal(result.analysis?.status, "FAILED");
    assert.equal(result.artworkStatus, "READY");
  });

  it("stops advice polling when structure analysis has terminally failed", async () => {
    let requests = 0;
    const result = await waitForPracticeAdvice(
      "https://api.example.com/api/v1",
      "token",
      "practice-id",
      3,
      async () => {
        requests += 1;
        return Response.json({
          attempts: [
            {
              advice: null,
              analysis: {
                failureCode: "STRUCTURE_ANALYSIS_FAILED",
                status: "FAILED",
              },
              artworkId: "artwork-id",
              createdAt: "2026-07-18T00:00:00.000Z",
              imageUrl: "https://private.example/artwork",
              sequence: 1,
            },
          ],
          character: "永",
          createdAt: "2026-07-18T00:00:00.000Z",
          id: "practice-id",
          master: {
            calligrapherName: "欧阳询",
            glyphId: "glyph-id",
            imageUrl: "https://public.example/glyph",
            workTitle: "九成宫醴泉铭",
          },
        });
      },
    );

    assert.equal(requests, 1);
    assert.equal(result.attempts[0]?.analysis?.status, "FAILED");
  });

  it("polls an asynchronous artwork deletion until physical cleanup completes", async () => {
    let requests = 0;
    const result = await waitForArtworkDeletion(
      "https://api.example.com/api/v1",
      "token",
      "deletion-id",
      {
        attempts: 3,
        delay: () => Promise.resolve(),
        fetcher: async () => {
          requests += 1;
          return Response.json({
            artworkId: "artwork-id",
            deletionId: "deletion-id",
            status: requests === 1 ? "DELETION_PENDING" : "DELETED",
            updatedAt: "2026-07-18T00:00:00.000Z",
          });
        },
        intervalMilliseconds: 0,
      },
    );

    assert.equal(requests, 2);
    assert.equal(result.status, "DELETED");
  });
});
