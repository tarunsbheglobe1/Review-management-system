import { Router } from "express";
import { authenticate, requireTenant, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { requireChannelEnabled } from "../middleware/channelEnabled";
import * as reviewController from "../modules/tripadvisor/controllers/tripadvisorReviewController";

const router = Router();
router.use(authenticate);
router.use(requireTenant);
router.use(requireChannelEnabled("tripadvisor"));

export const VIEW_ROLES = ["OWNER", "MANAGER", "RECEPTION", "ADMIN"];
export const REPLY_ROLES = ["OWNER", "MANAGER", "ADMIN"];

router.get("/reviews", requireRole(...VIEW_ROLES), asyncHandler(reviewController.listReviews));
router.get("/reviews/:id", requireRole(...VIEW_ROLES), asyncHandler(reviewController.getReview));
router.post("/reviews/:id/reply", requireRole(...REPLY_ROLES), asyncHandler(reviewController.replyToReview));
router.post("/sync", requireRole(...REPLY_ROLES), asyncHandler(reviewController.triggerSync));
router.get("/sync-logs", requireRole(...VIEW_ROLES), asyncHandler(reviewController.getSyncLogs));

export default router;
