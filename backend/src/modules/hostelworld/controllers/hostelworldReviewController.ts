import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { logger } from "../../../utils/logger";
import { prisma } from "../../../lib/prisma";
import * as reviewRepo from "../repositories/hostelworldReviewRepository";
import * as syncLogRepo from "../repositories/hostelworldSyncLogRepository";
import * as hostelworldService from "../services/hostelworldService";
import { hostelworldSyncQueue } from "../../../lib/queue";
import { replySchema, reviewFilterSchema, syncTriggerSchema } from "../validators/hostelworld.validators";
import { param } from "../../bookingcom/utils/requestHelpers";

export async function listReviews(req: AuthRequest, res: Response) {
  const parsed = reviewFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid filters", details: parsed.error.errors });
  }

  const result = await reviewRepo.list(req.businessId!, parsed.data);
  return res.json({ success: true, data: result });
}

export async function getReview(req: AuthRequest, res: Response) {
  const review = await reviewRepo.findById(req.businessId!, param(req.params.id));
  if (!review) return res.status(404).json({ success: false, error: "Review not found" });
  return res.json({ success: true, data: review });
}

export async function replyToReview(req: AuthRequest, res: Response) {
  const parsed = replySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }

  const reviewId = param(req.params.id);
  const review = await reviewRepo.findById(req.businessId!, reviewId);
  if (!review) return res.status(404).json({ success: false, error: "Review not found" });
  if (review.isReplied) {
    return res.status(409).json({ success: false, error: "A reply has already been recorded for this review." });
  }
  if (!review.isEligibleForResponse) {
    return res.status(422).json({ success: false, error: "This review is not eligible for a response." });
  }

  const result = await hostelworldService.postReply(req.businessId!, reviewId, parsed.data.text);

  await AuditService.log({
    userId: req.user?.id,
    businessId: req.businessId,
    action: "POST_HOSTELWORLD_REPLY",
    entityType: "HostelworldReview",
    entityId: reviewId,
    newValues: { posted: result.posted },
    ...AuditService.fromRequest(req),
  });

  logger.info("Hostelworld reply result", { reviewId, posted: result.posted, userId: req.user?.id });

  return res.status(result.posted ? 201 : 502).json({
    success: result.posted,
    message: result.posted ? result.message : `Hostelworld reply failed: ${result.message}`,
  });
}

export async function triggerSync(req: AuthRequest, res: Response) {
  const parsed = syncTriggerSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid request" });
  }

  const businessId = req.businessId!;
  const hotelIds = parsed.data.hotelId ? [parsed.data.hotelId] : await allHotelIdsFor(businessId);

  if (hotelIds.length === 0) {
    return res.status(400).json({ success: false, error: "No Hostelworld-configured properties found for this tenant." });
  }

  await Promise.all(
    hotelIds.map((hotelId) =>
      hostelworldSyncQueue.add(
        "sync-property",
        { type: "sync-property", businessId, hotelId, triggeredBy: "manual" },
        { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
      ),
    ),
  );

  await AuditService.log({
    userId: req.user?.id,
    businessId,
    action: "SYNC_HOSTELWORLD_REVIEWS",
    entityType: "HostelworldReview",
    newValues: { hotelIds, queued: true },
    ...AuditService.fromRequest(req),
  });

  return res.status(202).json({ success: true, data: { queued: true, hotelIds }, message: `Sync queued for ${hotelIds.length} propert${hotelIds.length !== 1 ? "ies" : "y"} — track progress in Sync Logs.` });
}

export async function getSyncLogs(req: AuthRequest, res: Response) {
  const hotelId = typeof req.query.hotelId === "string" ? req.query.hotelId : undefined;
  const logs = await syncLogRepo.list(req.businessId!, hotelId);
  return res.json({ success: true, data: logs });
}

async function allHotelIdsFor(businessId: string): Promise<string[]> {
  const configs = await prisma.hostelworldPropertyConfig.findMany({
    where: { businessId, apiEnabled: true, deletedAt: null },
    select: { hotelId: true },
  });
  return configs.map((c) => c.hotelId);
}
