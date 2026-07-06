import cron from "node-cron";
import { prisma } from "../../../lib/prisma";
import { logger } from "../../../utils/logger";
import { bookingSyncQueue } from "../../../lib/queue";

// Ticks every 5 minutes so the shortest per-property "Auto Sync Interval"
// choice (15 minutes) is honored reasonably closely — each tick only enqueues
// configs whose own syncIntervalMinutes has actually elapsed since lastSyncAt.
const CRON_EXPRESSION = process.env.BOOKING_SYNC_CRON || "*/5 * * * *";

export const startBookingSyncScheduler = (): void => {
  cron.schedule(CRON_EXPRESSION, async () => {
    const allEnabled = await prisma.bookingComHotelConfig.findMany({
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

    logger.info(`⏰ Running scheduled Booking.com review sync for ${configs.length} due hotel(s)...`);

    for (const config of configs) {
      await bookingSyncQueue
        .add(
          "sync-hotel",
          { type: "sync-hotel", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "cron" },
          { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
        )
        .catch((err) => logger.warn(`[bookingcom] Failed to enqueue sync for hotel ${config.hotelId}:`, String(err)));
    }

    logger.info(`⏰ Booking.com sync enqueued for ${configs.length} hotel(s)`);
  });

  logger.info(`⏰ Booking.com sync scheduler started (${CRON_EXPRESSION})`);
};
