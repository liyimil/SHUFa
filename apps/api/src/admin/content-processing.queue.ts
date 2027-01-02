import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";

import {
  enqueueWithDeadline,
  observeProducerQueue,
  producerRedisConnection,
} from "../queue-connection.js";

export const CONTENT_PROCESSING_QUEUE = Symbol("CONTENT_PROCESSING_QUEUE");
export const glyphCropQueueName = "content-glyph-crop-v1";
export const sourceSegmentationQueueName = "content-source-segmentation-v1";

export interface GlyphCropJob {
  bboxHeight: number;
  bboxWidth: number;
  bboxX: number;
  bboxY: number;
  glyphId: string;
  mimeType: string;
  outputObjectKey: string;
  sourceObjectKey: string;
}

export interface SourceSegmentationJob {
  jobId: string;
  mimeType: string;
  sourceObjectKey: string;
}

export interface ContentProcessingQueue {
  enqueueGlyphCrop(job: GlyphCropJob): Promise<void>;
  enqueueSourceSegmentation(job: SourceSegmentationJob): Promise<void>;
}

@Injectable()
export class BullContentProcessingQueue implements ContentProcessingQueue {
  private queue: Queue<GlyphCropJob> | null = null;
  private segmentationQueue: Queue<SourceSegmentationJob> | null = null;

  async enqueueGlyphCrop(job: GlyphCropJob): Promise<void> {
    this.queue ??= observeProducerQueue(
      new Queue<GlyphCropJob>(glyphCropQueueName, {
        connection: producerRedisConnection(),
        defaultJobOptions: {
          attempts: 4,
          backoff: { delay: 2_000, type: "exponential" },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
      glyphCropQueueName,
    );
    await enqueueWithDeadline(() =>
      this.queue!.add("glyph-crop", job, { jobId: job.glyphId }),
    );
  }

  async enqueueSourceSegmentation(job: SourceSegmentationJob): Promise<void> {
    this.segmentationQueue ??= observeProducerQueue(
      new Queue<SourceSegmentationJob>(sourceSegmentationQueueName, {
        connection: producerRedisConnection(),
        defaultJobOptions: {
          attempts: 4,
          backoff: { delay: 2_000, type: "exponential" },
          removeOnComplete: 1_000,
          removeOnFail: 5_000,
        },
      }),
      sourceSegmentationQueueName,
    );
    await enqueueWithDeadline(() =>
      this.segmentationQueue!.add("source-segmentation", job, {
        jobId: job.jobId,
      }),
    );
  }
}
