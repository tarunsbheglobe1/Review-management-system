import { Worker, Job } from "bullmq";
import { redis } from "../../../lib/redis";
import { logger } from "../../../utils/logger";
import * as expediaService from "../services/expediaService";

interface SyncJobData {
  type: "sync-property";
  businessId: string;
  hotelId: string;
  triggeredBy: "cron" | "manual" | "retry";
}

async function processJob(job: Job<SyncJobData>): Promise<void> {
  const { businessId, hotelId, triggeredBy } = job.data;
  logger.info(`[expedia-sync] Job ${job.id} starting — property ${hotelId} (attempt ${job.attemptsMade + 1})`);

  const result = await expediaService.syncProperty(businessId, hotelId, triggeredBy === "cron" ? "cron" : triggeredBy === "manual" ? "manual" : "retry");

  if (result.status === "FAILED" && result.error?.includes("already in progress")) {
    logger.info(`[expedia-sync] Job ${job.id} skipped — sync already running for property ${hotelId}`);
    return;
  }

  if (result.status === "FAILED") {
    throw new Error(result.error || "Expedia sync failed");
  }
}

export function startExpediaSyncWorker(): Worker {
  const worker = new Worker<SyncJobData>("expedia-sync", processJob, { connection: redis as any, concurrency: 3 });

  worker.on("completed", (job) => {
    logger.info(`[expedia-sync] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    logger.error(`[expedia-sync] Job ${job?.id} failed (attempt ${job?.attemptsMade ?? 0}):`, err.message);
  });

  logger.info("[expedia-sync] Worker started");
  return worker;
}
