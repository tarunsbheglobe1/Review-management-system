import { Queue, ConnectionOptions } from "bullmq";
import { redis } from "./redis";
import { logger } from "../utils/logger";

// bullmq bundles its own ioredis type copy, which structurally diverges from
// the standalone `ioredis` package's `Redis` class at the TS level even
// though it's the same client at runtime — cast to bridge the two.
const connection = redis as unknown as ConnectionOptions;

function createQueue(name: string): Queue {
  const q = new Queue(name, { connection });
  q.on("error", (err) => {
    logger.warn(`Queue [${name}] error (non-fatal):`, err.message);
  });
  return q;
}

export const emailQueue = createQueue("email");
export const notificationQueue = createQueue("notification");
export const aiReplyQueue = createQueue("ai-reply");
export const bookingSyncQueue = createQueue("booking-sync");
export const expediaSyncQueue = createQueue("expedia-sync");
export const agodaSyncQueue = createQueue("agoda-sync");
export const airbnbSyncQueue = createQueue("airbnb-sync");
export const tripcomSyncQueue = createQueue("tripcom-sync");
export const hostelworldSyncQueue = createQueue("hostelworld-sync");
export const hotelbedsSyncQueue = createQueue("hotelbeds-sync");
export const travelokaSyncQueue = createQueue("traveloka-sync");
