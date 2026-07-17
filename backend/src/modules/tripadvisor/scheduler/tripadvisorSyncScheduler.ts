import cron from "node-cron";
import { prisma } from "../../../lib/prisma";
import { logger } from "../../../utils/logger";
import { tripadvisorSyncQueue } from "../../../lib/queue";

// Ticks every 15 minutes; per-property intervals default to 60 minutes —
// Terra's `published_after_ts` filter makes each sync a cheap incremental
// pull, so this doesn't need to be conservative the way the old (sunsetting)
// Content API v1's uncapped-but-fixed 5-review window did.
const CRON_EXPRESSION = process.env.TRIPADVISOR_SYNC_CRON || "*/15 * * * *";

export const startTripAdvisorSyncScheduler = (): void => {
  cron.schedule(CRON_EXPRESSION, async () => {
    const allEnabled = await prisma.tripAdvisorPropertyConfig.findMany({
      where: { apiEnabled: true, autoSyncEnabled: true, deletedAt: null },
      select: { businessId: true, hotelId: true, lastSyncAt: true, syncIntervalMinutes: true },
    });

    const now = Date.now();
    const configs = allEnabled.filter((c) => {
      if (!c.lastSyncAt) return true;
      const dueAt = c.lastSyncAt.getTime() + c.syncIntervalMinutes * 60_000;
      return now >= dueAt;
    });

    if (configs.length === 0) return;

    logger.info(`⏰ Running scheduled TripAdvisor review sync for ${configs.length} due propert${configs.length === 1 ? "y" : "ies"}...`);

    for (const config of configs) {
      await tripadvisorSyncQueue
        .add(
          "sync-property",
          { type: "sync-property", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "cron" },
          { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
        )
        .catch((err) => logger.warn(`[tripadvisor] Failed to enqueue sync for property ${config.hotelId}:`, String(err)));
    }

    logger.info(`⏰ TripAdvisor sync enqueued for ${configs.length} propert${configs.length === 1 ? "y" : "ies"}`);
  });

  logger.info(`⏰ TripAdvisor sync scheduler started (${CRON_EXPRESSION})`);
};
