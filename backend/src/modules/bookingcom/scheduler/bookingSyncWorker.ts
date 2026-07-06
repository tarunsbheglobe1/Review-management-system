import { Worker, Job } from "bullmq";
import { redis } from "../../../lib/redis";
import { logger } from "../../../utils/logger";
import * as bookingComService from "../services/bookingComService";

interface SyncJobData {
  type: "sync-hotel";
  businessId: string;
  hotelId: string;
  triggeredBy: "cron" | "manual" | "retry";
  fullResync?: boolean;
}

async function processJob(job: Job<SyncJobData>): Promise<void> {
  const { businessId, hotelId, triggeredBy, fullResync } = job.data;
  logger.info(`[bookingcom-sync] Job ${job.id} starting — hotel ${hotelId} (attempt ${job.attemptsMade + 1}, ${fullResync ? "full resync" : "incremental"})`);

  const result = await bookingComService.syncHotel(businessId, hotelId, triggeredBy === "cron" ? "cron" : triggeredBy === "manual" ? "manual" : "retry", { fullResync });

  // A sync skipped because one was already running for this hotel isn't a
  // real failure — don't let BullMQ burn retries/backoff on it.
  if (result.status === "FAILED" && result.error?.includes("already in progress")) {
    logger.info(`[bookingcom-sync] Job ${job.id} skipped — sync already running for hotel ${hotelId}`);
    return;
  }

  if (result.status === "FAILED") {
    // Throwing lets BullMQ apply the configured retry/backoff policy.
    throw new Error(result.error || "Booking.com sync failed");
  }
}

export function startBookingSyncWorker(): Worker {
  const worker = new Worker<SyncJobData>("booking-sync", processJob, { connection: redis as any, concurrency: 3 });

  worker.on("completed", (job) => {
    logger.info(`[bookingcom-sync] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    logger.error(`[bookingcom-sync] Job ${job?.id} failed (attempt ${(job?.attemptsMade ?? 0)}):`, err.message);
  });

  logger.info("[bookingcom-sync] Worker started");
  return worker;
}
