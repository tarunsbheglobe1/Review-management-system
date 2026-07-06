import cron from "node-cron";
import { prisma } from "../../../lib/prisma";
import { logger } from "../../../utils/logger";
import { hostelworldSyncQueue } from "../../../lib/queue";

// Ticks every 5 minutes so the shortest per-property "Auto Sync Interval"
// choice (15 minutes) is honored reasonably closely — same pattern as
// bookingSyncScheduler.ts/expediaSyncScheduler.ts.
const CRON_EXPRESSION = process.env.HOSTELWORLD_SYNC_CRON || "*/5 * * * *";

export const startHostelworldSyncScheduler = (): void => {
  cron.schedule(CRON_EXPRESSION, async () => {
    const allEnabled = await prisma.hostelworldPropertyConfig.findMany({
      where: { apiEnabled: true, autoSyncEnabled: true, reviewSyncEnabled: true, deletedAt: null },
      select: { businessId: true, hotelId: true, lastSyncAt: true, syncIntervalMinutes: true },
    });

    const now = Date.now();
    const configs = allEnabled.filter((c) => {
      if (!c.lastSyncAt) return true;
      const dueAt = c.lastSyncAt.getTime() + c.syncIntervalMinutes * 60_000;
      return now >= dueAt;
    });

    if (configs.length === 0) {
      return;
    }

    logger.info(`⏰ Running scheduled Hostelworld review sync for ${configs.length} due propert${configs.length === 1 ? "y" : "ies"}...`);

    for (const config of configs) {
      await hostelworldSyncQueue
        .add(
          "sync-property",
          { type: "sync-property", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "cron" },
          { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
        )
        .catch((err) => logger.warn(`[hostelworld] Failed to enqueue sync for property ${config.hotelId}:`, String(err)));
    }

    logger.info(`⏰ Hostelworld sync enqueued for ${configs.length} propert${configs.length === 1 ? "y" : "ies"}`);
  });

  logger.info(`⏰ Hostelworld sync scheduler started (${CRON_EXPRESSION})`);
};
