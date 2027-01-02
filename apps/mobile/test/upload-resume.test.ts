import assert from "node:assert/strict";
import { it } from "node:test";
import { resumeSubmission, type UploadCheckpoint } from "../src/upload-resume";

function setup() {
  let checkpoint: UploadCheckpoint | null = null;
  const calls: string[] = [];
  const run = (fetcher: typeof fetch, requestId = "draft") =>
    resumeSubmission({
      baseUrl: "https://api.example.test/api/v1",
      token: "token",
      signal: new AbortController().signal,
      requestId,
      checkpoint,
      attempts: 1,
      transfer: async () => {
        calls.push("PUT");
        return "upload";
      },
      save: (next) => {
        checkpoint = next;
      },
      onConfirmed: async () => {
        calls.push("confirmed");
      },
      fetcher: async (url, init) => {
        calls.push(String(init?.method));
        assert.ok(
          String(url).endsWith(
            init?.method === "GET"
              ? "/artworks/art"
              : "/uploads/upload/complete",
          ),
        );
        return fetcher(url, init);
      },
    });
  return { run, calls };
}
const success: typeof fetch = async () =>
  Response.json({ artworkId: "art", analysis: { status: "PASSED" } });
const offline: typeof fetch = async () => {
  throw new Error("offline");
};

it("replays only completion after a lost response and only reads after polling disconnects", async () => {
  const { run, calls } = setup();
  await assert.rejects(run(offline), /offline/);
  await assert.rejects(
    run((url, init) =>
      init?.method === "GET" ? offline(url, init) : success(url, init),
    ),
    /offline/,
  );
  assert.equal((await run(success)).analysis?.status, "PASSED");
  assert.deepEqual(calls, ["PUT", "POST", "POST", "confirmed", "GET", "GET"]);
});

it("rechecks slow analysis without another transfer, but starts fresh for a different image", async () => {
  const { run, calls } = setup();
  const slow = await run(async () =>
    Response.json({ artworkId: "art", analysis: { status: "PROCESSING" } }),
  );
  assert.equal(slow.analysis?.status, "PROCESSING");
  await run(success);
  await run(success, "new-draft");
  assert.deepEqual(calls, [
    "PUT",
    "POST",
    "confirmed",
    "GET",
    "GET",
    "PUT",
    "POST",
    "confirmed",
    "GET",
  ]);
});

it("never accepts analysis from another artwork", async () => {
  const { run } = setup();
  await assert.rejects(
    run(async (url, init) =>
      init?.method === "GET"
        ? Response.json({ artworkId: "wrong", analysis: { status: "PASSED" } })
        : success(url, init),
    ),
    /编号不一致/,
  );
});

it("only permits another PUT after a confirmed missing object", async () => {
  const { run, calls } = setup();
  await assert.rejects(
    run(async () =>
      Response.json({ code: "UPLOAD_OBJECT_NOT_FOUND" }, { status: 400 }),
    ),
  );
  await run(success);
  assert.deepEqual(calls, ["PUT", "POST", "PUT", "POST", "confirmed", "GET"]);
});
