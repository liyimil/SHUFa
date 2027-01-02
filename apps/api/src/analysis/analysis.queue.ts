import { Queue } from "bullmq";
import { Injectable } from "@nestjs/common";

import type { ArtworkMimeType } from "../upload/upload.types.js";
import {
  enqueueWithDeadline,
  observeProducerQueue,
  producerRedisConnection,
} from "../queue-connection.js";

export const ANALYSIS_QUEUE = Symbol("ANALYSIS_QUEUE");
export const artworkAnalysisQueueName = "artwork-analysis-v1";

export interface ArtworkAnalysisJob {
  analysisId: string;
  artworkId: string;
  mimeType: ArtworkMimeType;
  objectKey: string;
}

export interface ArtworkAnalysisQueue {
  enqueue(job: ArtworkAnalysisJob): Promise<void>;
}

@Injectable()
export class BullArtworkAnalysisQueue implements ArtworkAnalysisQueue {
  private queue: Queue<ArtworkAnalysisJob> | null = null;

  async enqueue(job: ArtworkAnalysisJob): Promise<void> {
    this.queue ??= observeProducerQueue(
      new Queue<ArtworkAnalysisJob>(artworkAnalysisQueueName, {
        connection: producerRedisConnection(),
        defaultJobOptions: {
          attempts: 4,
          backoff: { delay: 2_000, type: "exponential" },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
      artworkAnalysisQueueName,
    );
    await enqueueWithDeadline(() =>
      this.queue!.add("image-quality", job, { jobId: job.analysisId }),
    );
  }
}
