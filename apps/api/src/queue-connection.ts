import { sanitizeDiagnosticMessage } from "@calligraphy/observability";
import { ServiceUnavailableException } from "@nestjs/common";
import type { Queue } from "bullmq";

export function producerRedisConnection() {
  const url = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  return {
    connectTimeout: 1_000,
    db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : 0,
    host: url.hostname,
    maxRetriesPerRequest: 1,
    password: url.password || undefined,
    port: url.port ? Number(url.port) : 6379,
    username: url.username || undefined,
  };
}

export function observeProducerQueue<T extends Queue>(
  queue: T,
  queueName: string,
): T {
  queue.on("error", (error: Error) => {
    console.error(
      JSON.stringify({
        error: sanitizeDiagnosticMessage(error),
        event: "queue_producer_error",
        queue: queueName,
      }),
    );
  });
  return queue;
}

export async function enqueueWithDeadline(
  enqueue: () => Promise<unknown>,
  timeoutMs = 2_000,
): Promise<void> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      enqueue(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Queue enqueue timed out.")),
          timeoutMs,
        );
      }),
    ]);
  } catch {
    throw new ServiceUnavailableException({
      code: "QUEUE_UNAVAILABLE",
      message: "任务服务暂不可用，请稍后重试。",
    });
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
