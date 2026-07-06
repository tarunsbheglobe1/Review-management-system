import dotenv from "dotenv";
dotenv.config();

import http from "http";
import app from "./app";
import { logger } from "./utils/logger";
import { startSyncJob } from "./jobs/syncJob";
import { runDbInit } from "./scripts/db-init";
import { seedSuperAdmin } from "./scripts/seedSuperAdmin";
import { initReviewsGateway } from "./gateways/reviews.gateway";
import { startBookingSyncWorker } from "./modules/bookingcom/scheduler/bookingSyncWorker";
import { startBookingSyncScheduler } from "./modules/bookingcom/scheduler/bookingSyncScheduler";
import { startExpediaSyncWorker } from "./modules/expedia/scheduler/expediaSyncWorker";
import { startExpediaSyncScheduler } from "./modules/expedia/scheduler/expediaSyncScheduler";
import { startAgodaSyncWorker } from "./modules/agoda/scheduler/agodaSyncWorker";
import { startAgodaSyncScheduler } from "./modules/agoda/scheduler/agodaSyncScheduler";
import { startAirbnbSyncWorker } from "./modules/airbnb/scheduler/airbnbSyncWorker";
import { startAirbnbSyncScheduler } from "./modules/airbnb/scheduler/airbnbSyncScheduler";
import { startTripComSyncWorker } from "./modules/tripcom/scheduler/tripcomSyncWorker";
import { startTripComSyncScheduler } from "./modules/tripcom/scheduler/tripcomSyncScheduler";
import { startHostelworldSyncWorker } from "./modules/hostelworld/scheduler/hostelworldSyncWorker";
import { startHostelworldSyncScheduler } from "./modules/hostelworld/scheduler/hostelworldSyncScheduler";
import { startHotelbedsSyncWorker } from "./modules/hotelbeds/scheduler/hotelbedsSyncWorker";
import { startHotelbedsSyncScheduler } from "./modules/hotelbeds/scheduler/hotelbedsSyncScheduler";
import { startTravelokaSyncWorker } from "./modules/traveloka/scheduler/travelokaSyncWorker";
import { startTravelokaSyncScheduler } from "./modules/traveloka/scheduler/travelokaSyncScheduler";
import { isRedisAvailable } from "./lib/redis";

const PORT = process.env.PORT || 4000;

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled Promise Rejection", { reason });
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception", error);
  process.exit(1);
});

// ── Bootstrap ──────────────────────────────────────────────
runDbInit()
  .then(() => seedSuperAdmin())
  .then(async () => {
    // Wrap Express in an HTTP server so Socket.io can attach
    const httpServer = http.createServer(app);

    // Initialise Socket.io gateway
    try {
      await initReviewsGateway(httpServer);
      logger.info("🔌 Socket.io gateway initialised");
    } catch (err) {
      logger.warn("⚠️  Socket.io gateway failed (non-fatal):", String(err));
    }

    // Start BullMQ workers (gracefully skip if Redis is unavailable)
    try {
      if (await isRedisAvailable()) {
        startBookingSyncWorker();
        startExpediaSyncWorker();
        startAgodaSyncWorker();
        startAirbnbSyncWorker();
        startTripComSyncWorker();
        startHostelworldSyncWorker();
        startHotelbedsSyncWorker();
        startTravelokaSyncWorker();
        logger.info("🗂️  BullMQ workers started");
      } else {
        logger.warn("⚠️  BullMQ workers skipped — Redis is unavailable");
      }
    } catch (err) {
      logger.warn("⚠️  BullMQ workers failed (non-fatal — Redis may be offline):", String(err));
    }

    httpServer.listen(PORT, () => {
      logger.info(`🚀 eGlobe Review Management API running on port ${PORT}`);
      logger.info(`📍 Environment: ${process.env.NODE_ENV || "development"}`);
      logger.info(`🔗 API URL: http://localhost:${PORT}/api`);
      logger.info(`📖 API Docs: http://localhost:${PORT}/api/docs`);

      // Start cron-based sync scheduler
      try {
        startSyncJob();
        logger.info("⏰ Background sync job started");
      } catch (err) {
        logger.warn("⚠️  Sync job failed to start:", String(err));
      }

      try {
        startBookingSyncScheduler();
      } catch (err) {
        logger.warn("⚠️  Booking.com sync scheduler failed to start:", String(err));
      }

      try {
        startExpediaSyncScheduler();
      } catch (err) {
        logger.warn("⚠️  Expedia sync scheduler failed to start:", String(err));
      }

      try {
        startAgodaSyncScheduler();
        startAirbnbSyncScheduler();
        startTripComSyncScheduler();
        startHostelworldSyncScheduler();
        startHotelbedsSyncScheduler();
        startTravelokaSyncScheduler();
      } catch (err) {
        logger.warn("⚠️  New OTA sync schedulers failed to start:", String(err));
      }
    });

    process.on("SIGTERM", () => {
      logger.info("SIGTERM received — shutting down gracefully");
      httpServer.close(() => {
        logger.info("HTTP server closed");
        process.exit(0);
      });
    });

    process.on("SIGINT", () => {
      logger.info("SIGINT received — shutting down gracefully");
      httpServer.close(() => {
        logger.info("HTTP server closed");
        process.exit(0);
      });
    });

  })
  .catch((err) => {
    logger.error("Fatal: DB init failed", err);
    process.exit(1);
  });
