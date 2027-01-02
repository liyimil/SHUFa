import {
  Inject,
  Injectable,
  type OnModuleInit,
  type OnModuleDestroy,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service.js";
import { OBJECT_STORAGE, type S3ObjectStorage } from "./object-storage.js";

const interval = 5 * 60_000;
const batchSize = 100;

@Injectable()
export class CancelledUploadSweep implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private cursor?: string;
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(OBJECT_STORAGE)
    private readonly storage: Pick<
      S3ObjectStorage,
      "reconcileCancelledOriginal"
    >,
  ) {}

  onModuleInit() {
    if (process.env.CANCELLED_UPLOAD_SWEEP !== "enabled") return;
    this.timer = setInterval(() => this.tick(), interval);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }

  private tick() {
    if (this.running) return;
    this.running = this.runBatch()
      .then((result) => {
        console.log(
          JSON.stringify({ event: "cancelled_upload_sweep", ...result }),
        );
      })
      .catch(() => {
        console.error(
          JSON.stringify({
            event: "cancelled_upload_sweep",
            checked: 0,
            removed: 0,
            failed: 1,
          }),
        );
      })
      .finally(() => {
        this.running = undefined;
      });
  }

  async runBatch(now = new Date()) {
    const rows = await this.db.uploadSession.findMany({
      where: {
        id: { gt: this.cursor },
        completedAt: null,
        expiresAt: { lte: new Date(now.getTime() - interval) },
        artwork: { status: "DELETED", deletionTask: null },
      },
      select: {
        id: true,
        objectKey: true,
        artwork: { select: { userId: true, originalObjectKey: true } },
      },
      orderBy: { id: "asc" },
      take: batchSize,
    });
    let failed = 0,
      removed = 0;
    for (const row of rows) {
      try {
        if (row.objectKey !== row.artwork.originalObjectKey)
          throw new Error("Mismatched cancellation");
        if (
          await this.storage.reconcileCancelledOriginal(
            row.objectKey,
            row.artwork.userId,
          )
        )
          removed++;
      } catch {
        // Revisit on the next pass without blocking unrelated cancellations.
        failed++;
      }
      this.cursor = row.id;
    }
    if (rows.length < batchSize) this.cursor = undefined;
    return { checked: rows.length, removed, failed };
  }
}
