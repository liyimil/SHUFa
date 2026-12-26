import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";

import {
  enqueueWithDeadline,
  observeProducerQueue,
  producerRedisConnection,
} from "../queue-connection.js";

export const PRACTICE_ANALYSIS_QUEUE = Symbol("PRACTICE_ANALYSIS_QUEUE");
export const practiceAnalysisQueueName = "practice-structure-v1";

export interface PracticeAnalysisJob {
  runId: string;
  attemptId: string;
  masterObjectKey: string;
  userMimeType: string;
  userObjectKey: string;
}

export interface PracticeAnalysisQueue {
  enqueue(job: PracticeAnalysisJob): Promise<void>;
}

@Injectable()
export class BullPracticeAnalysisQueue implements PracticeAnalysisQueue {
  private queue: Queue<PracticeAnalysisJob> | null = null;

  async onModuleDestroy() {
    await this.queue?.close();
  }

  async enqueue(job: PracticeAnalysisJob): Promise<void> {
    this.queue ??= observeProducerQueue(
      new Queue<PracticeAnalysisJob>(practiceAnalysisQueueName, {
        connection: producerRedisConnection(),
        defaultJobOptions: {
          attempts: 4,
          backoff: { delay: 2_000, type: "exponential" },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
      practiceAnalysisQueueName,
    );
    await enqueueWithDeadline(() =>
      this.queue!.add("structure-comparison", job, { jobId: job.runId }),
    );
  }
}
