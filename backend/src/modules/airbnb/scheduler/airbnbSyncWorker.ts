import { Worker, Job } from "bullmq";
import { redis } from "../../../lib/redis";
import { logger } from "../../../utils/logger";
import * as airbnbService from "../services/airbnbService";

interface SyncJobData {
  type: "sync-property";
  businessId: string;
  hotelId: string;
  triggeredBy: "cron" | "manual" | "retry";
}

async function processJob(job: Job<SyncJobData>): Promise<void> {
  const { businessId, hotelId, triggeredBy } = job.data;
  logger.info(`[airbnb-sync] Job ${job.id} starting — property ${hotelId} (attempt ${job.attemptsMade + 1})`);

  const result = await airbnbService.syncProperty(businessId, hotelId, triggeredBy === "cron" ? "cron" : triggeredBy === "manual" ? "manual" : "retry");

  if (result.status === "FAILED" && result.error?.includes("already in progress")) {
    logger.info(`[airbnb-sync] Job ${job.id} skipped — sync already running for property ${hotelId}`);
    return;
  }

  if (result.status === "FAILED") {
    throw new Error(result.error || "Airbnb sync failed");
  }
}

export function startAirbnbSyncWorker(): Worker {
  const worker = new Worker<SyncJobData>("airbnb-sync", processJob, { connection: redis as any, concurrency: 3 });

  worker.on("completed", (job) => {
    logger.info(`[airbnb-sync] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    logger.error(`[airbnb-sync] Job ${job?.id} failed (attempt ${job?.attemptsMade ?? 0}):`, err.message);
  });

  logger.info("[airbnb-sync] Worker started");
  return worker;
}
