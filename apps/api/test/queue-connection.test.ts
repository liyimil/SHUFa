import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { afterEach, describe, it } from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import type { Queue } from "bullmq";

import {
  enqueueWithDeadline,
  observeProducerQueue,
  producerRedisConnection,
} from "../src/queue-connection.js";

const originalRedisUrl = process.env.REDIS_URL;

afterEach(() => {
  if (originalRedisUrl === undefined) delete process.env.REDIS_URL;
  else process.env.REDIS_URL = originalRedisUrl;
});

describe("producer Redis connection", () => {
  it("bounds a producer command while preserving URL credentials and DB", () => {
    process.env.REDIS_URL = "redis://queue-user:queue-pass@127.0.0.1:6380/4";

    assert.deepEqual(producerRedisConnection(), {
      connectTimeout: 1_000,
      db: 4,
      host: "127.0.0.1",
      maxRetriesPerRequest: 1,
      password: "queue-pass",
      port: 6380,
      username: "queue-user",
    });
  });

  it("observes connection errors so a Redis outage cannot crash the API", () => {
    const emitter = new EventEmitter();
    const originalConsoleError = console.error;
    let logged = "";
    console.error = (value) => {
      logged = String(value);
    };
    try {
      const observed = observeProducerQueue(
        emitter as unknown as Queue,
        "test-queue",
      );
      assert.equal(observed, emitter);
      emitter.emit("error", new Error("connection failed"));
      assert.match(logged, /"event":"queue_producer_error"/);
      assert.match(logged, /"queue":"test-queue"/);
    } finally {
      console.error = originalConsoleError;
    }
  });

  it("bounds a stalled enqueue without cancelling later connection recovery", async () => {
    let resolveEnqueue = () => {};
    const stalled = new Promise<void>((resolve) => {
      resolveEnqueue = resolve;
    });

    await assert.rejects(
      enqueueWithDeadline(() => stalled, 10),
      (error) => {
        assert.ok(error instanceof ServiceUnavailableException);
        assert.deepEqual(error.getResponse(), {
          code: "QUEUE_UNAVAILABLE",
          message: "任务服务暂不可用，请稍后重试。",
        });
        return true;
      },
    );
    resolveEnqueue();
    await stalled;
  });
});
