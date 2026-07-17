import { Worker, Job } from "bullmq";
import { redis } from "../../../lib/redis";
import { logger } from "../../../utils/logger";
import * as tripadvisorService from "../services/tripadvisorService";

interface SyncJobData {
  type: "sync-property";
  businessId: string;
  hotelId: string;
  triggeredBy: "cron" | "manual" | "retry";
  fullResync?: boolean;
}

async function processJob(job: Job<SyncJobData>): Promise<void> {
  const { businessId, hotelId, triggeredBy, fullResync } = job.data;
  logger.info(`[tripadvisor-sync] Job ${job.id} starting — property ${hotelId} (attempt ${job.attemptsMade + 1})${fullResync ? " [full resync]" : ""}`);

  const result = await tripadvisorService.syncProperty(businessId, hotelId, triggeredBy === "cron" ? "cron" : triggeredBy === "manual" ? "manual" : "retry", { fullResync });

  if (result.status === "FAILED" && result.error?.includes("already in progress")) {
    logger.info(`[tripadvisor-sync] Job ${job.id} skipped — sync already running for property ${hotelId}`);
    return;
  }

  if (result.status === "FAILED") {
    throw new Error(result.error || "TripAdvisor sync failed");
  }
}

export function startTripAdvisorSyncWorker(): Worker {
  const worker = new Worker<SyncJobData>("tripadvisor-sync", processJob, { connection: redis as any, concurrency: 3 });

  worker.on("completed", (job) => {
    logger.info(`[tripadvisor-sync] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    logger.error(`[tripadvisor-sync] Job ${job?.id} failed (attempt ${job?.attemptsMade ?? 0}):`, err.message);
  });

  logger.info("[tripadvisor-sync] Worker started");
  return worker;
}
