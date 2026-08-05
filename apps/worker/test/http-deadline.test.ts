import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  fetchWithDeadline,
  workerHttpTimeoutMilliseconds,
} from "../src/http-deadline.js";

describe("worker HTTP deadline", () => {
  it("uses a bounded default and accepts an explicit timeout", () => {
    assert.equal(workerHttpTimeoutMilliseconds(undefined), 15_000);
    assert.equal(workerHttpTimeoutMilliseconds("1000"), 1_000);
  });

  it("rejects invalid timeout configuration", () => {
    assert.throws(() => workerHttpTimeoutMilliseconds("249"));
    assert.throws(() => workerHttpTimeoutMilliseconds("120001"));
    assert.throws(() => workerHttpTimeoutMilliseconds("not-a-number"));
  });

  it("aborts a fetcher that does not respond before the deadline", async () => {
    const stalledFetcher = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(init.signal?.reason),
          { once: true },
        );
      })) as typeof fetch;

    await assert.rejects(
      fetchWithDeadline(250, stalledFetcher)("http://worker.test/hang"),
      (error: unknown) =>
        error instanceof DOMException && error.name === "TimeoutError",
    );
  });

  it("preserves a caller-provided abort signal", async () => {
    const controller = new AbortController();
    const capturingFetcher = ((_input: unknown, init?: RequestInit) => {
      assert.equal(init?.signal, controller.signal);
      return Promise.resolve(new Response(null, { status: 204 }));
    }) as typeof fetch;

    await fetchWithDeadline(250, capturingFetcher)("http://worker.test", {
      signal: controller.signal,
    });
  });
});
