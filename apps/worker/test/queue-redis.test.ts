import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Queue, QueueEvents, Worker } from "bullmq";

const endpoint = process.env.QUEUE_TEST_REDIS_URL;

test(
  "deduplicates concurrent submissions and retries a transient failure",
  {
    skip: !endpoint,
    timeout: 15000,
  },
  async () => {
    const url = new URL(endpoint!);
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.protocol, "redis:");
    const connection = { host: url.hostname, port: Number(url.port) };
    const name = "queue-test-" + randomUUID();
    const queue = new Queue(name, { connection });
    const events = new QueueEvents(name, { connection });
    const attempts: number[] = [];
    const worker = new Worker(
      name,
      async (job) => {
        attempts.push(job.attemptsMade);
        if (!job.attemptsMade) throw new Error("transient");
        return job.data.analysisId;
      },
      { connection, concurrency: 2 },
    );
    try {
      await events.waitUntilReady();
      const id = randomUUID();
      const submit = () =>
        queue.add(
          "image-quality",
          { analysisId: id },
          {
            attempts: 2,
            backoff: { type: "exponential", delay: 50 },
            jobId: id,
          },
        );
      const [job] = await Promise.all([submit(), submit()]);
      assert.equal(await job.waitUntilFinished(events, 8000), id);
      assert.deepEqual(attempts, [0, 1]);
      assert.equal(await queue.getCompletedCount(), 1);
    } finally {
      await Promise.all([worker.close(), events.close()]);
      try {
        await queue.obliterate();
      } finally {
        await queue.close();
      }
    }
  },
);
