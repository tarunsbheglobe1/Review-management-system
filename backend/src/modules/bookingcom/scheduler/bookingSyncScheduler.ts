import cron from "node-cron";
import { prisma } from "../../../lib/prisma";
import { logger } from "../../../utils/logger";
import { bookingSyncQueue } from "../../../lib/queue";

const CRON_EXPRESSION = process.env.BOOKING_SYNC_CRON || "*/30 * * * *";

export const startBookingSyncScheduler = (): void => {
  cron.schedule(CRON_EXPRESSION, async () => {
    logger.info("⏰ Running scheduled Booking.com review sync...");

    const configs = await prisma.bookingComHotelConfig.findMany({
      where: { apiEnabled: true, autoSyncEnabled: true, reviewSyncEnabled: true },
      select: { businessId: true, hotelId: true },
    });

    if (configs.length === 0) {
      logger.info("[bookingcom] No hotels have auto-sync enabled — nothing to do");
      return;
    }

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
