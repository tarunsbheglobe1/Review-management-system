import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { logger } from "../../../utils/logger";
import { prisma } from "../../../lib/prisma";
import * as reviewRepo from "../repositories/bookingReviewRepository";
import * as syncLogRepo from "../repositories/bookingSyncLogRepository";
import * as scoreRepo from "../repositories/bookingPropertyScoreRepository";
import * as bookingComService from "../services/bookingComService";
import * as dashboardService from "../services/bookingDashboardService";
import { bookingSyncQueue } from "../../../lib/queue";
import { resolveHotelScope, assertHotelAccessible, HotelAccessError } from "../services/bookingAccessControl";
import { exportCsv, exportExcel, exportPdf } from "../utils/exportUtil";
import { replySchema, reviewFilterSchema, syncTriggerSchema, isDuplicateReply, isScoreOnlyReview } from "../validators/booking.validators";
import { param } from "../utils/requestHelpers";
import { BookingApiError } from "../services/bookingApiClient";
import { BookingAuthError } from "../auth/bookingAuth";

export async function getDashboard(req: AuthRequest, res: Response) {
  const hotelId = typeof req.query.hotelId === "string" ? req.query.hotelId : undefined;
  const scope = await resolveHotelScope(req);

  if (hotelId && !scope.unrestricted && !scope.hotelIds.includes(hotelId)) {
    return res.status(403).json({ success: false, error: "You do not have access to this property." });
  }

  const data = await dashboardService.getDashboard(req.businessId!, hotelId, scope.unrestricted ? undefined : scope.hotelIds);
  return res.json({ success: true, data });
}

export async function listReviews(req: AuthRequest, res: Response) {
  const parsed = reviewFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid filters", details: parsed.error.errors });
  }

  const scope = await resolveHotelScope(req);
  if (parsed.data.hotelId && !scope.unrestricted && !scope.hotelIds.includes(parsed.data.hotelId)) {
    return res.status(403).json({ success: false, error: "You do not have access to this property." });
  }
  const restrict = scope.unrestricted ? undefined : scope.hotelIds;

  const result = await reviewRepo.list(req.businessId!, parsed.data, restrict);
  const filterValues = await reviewRepo.distinctFilterValues(req.businessId!, restrict);

  return res.json({ success: true, data: { ...result, filterValues } });
}

export async function exportReviews(req: AuthRequest, res: Response) {
  const parsed = reviewFilterSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid filters", details: parsed.error.errors });
  }

  const scope = await resolveHotelScope(req);
  if (parsed.data.hotelId && !scope.unrestricted && !scope.hotelIds.includes(parsed.data.hotelId)) {
    return res.status(403).json({ success: false, error: "You do not have access to this property." });
  }
  const restrict = scope.unrestricted ? undefined : scope.hotelIds;

  const format = typeof req.query.format === "string" ? req.query.format : "csv";
  const reviews = await reviewRepo.findAllForExport(req.businessId!, parsed.data, restrict);
  const filename = `booking-reviews-${Date.now()}`;

  await AuditService.log({
    userId: req.user?.id,
    businessId: req.businessId,
    action: "EXPORT_BOOKING_REVIEWS",
    entityType: "BookingComReview",
    newValues: { format, count: reviews.length },
    ...AuditService.fromRequest(req),
  });

  if (format === "xlsx" || format === "excel") return exportExcel(reviews, res, filename);
  if (format === "pdf") return exportPdf(reviews, res, filename);
  if (format === "csv") return exportCsv(reviews, res, filename);
  return res.status(400).json({ success: false, error: "Unsupported format. Use csv, xlsx, or pdf." });
}

export async function getReview(req: AuthRequest, res: Response) {
  const review = await reviewRepo.findById(req.businessId!, param(req.params.id));
  if (!review) return res.status(404).json({ success: false, error: "Review not found" });

  try {
    await assertHotelAccessible(req, review.hotelId);
  } catch (err) {
    if (err instanceof HotelAccessError) return res.status(403).json({ success: false, error: err.message });
    throw err;
  }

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

  try {
    await assertHotelAccessible(req, review.hotelId);
  } catch (err) {
    if (err instanceof HotelAccessError) return res.status(403).json({ success: false, error: err.message });
    throw err;
  }

  // Booking.com's Reply API rejects replies to reviews that have a score but no written comments.
  if (isScoreOnlyReview(review.positiveReview, review.negativeReview)) {
    return res.status(422).json({ success: false, error: "This review has a score but no written comments — Booking.com does not allow replies to score-only reviews." });
  }
  if (isDuplicateReply(review.replyText, parsed.data.text)) {
    return res.status(409).json({ success: false, error: "This reply has already been submitted for this review." });
  }
  if (review.isReplied) {
    return res.status(409).json({ success: false, error: "A reply has already been posted to Booking.com for this review." });
  }

  const result = await bookingComService.postReply(req.businessId!, reviewId, parsed.data.text, req.user?.id);

  await AuditService.log({
    userId: req.user?.id,
    businessId: req.businessId,
    action: "POST_BOOKING_REPLY",
    entityType: "BookingComReview",
    entityId: reviewId,
    newValues: { posted: result.posted },
    ...AuditService.fromRequest(req),
  });

  logger.info("Booking.com reply saved", { reviewId, posted: result.posted, userId: req.user?.id });

  return res.status(result.posted ? 201 : 502).json({
    success: result.posted,
    message: result.posted ? result.message : `Booking.com reply failed${result.message ? `: ${result.message}` : "."}`,
  });
}

export async function refreshReview(req: AuthRequest, res: Response) {
  const reviewId = param(req.params.id);
  const existing = await reviewRepo.findById(req.businessId!, reviewId);
  if (!existing) return res.status(404).json({ success: false, error: "Review not found" });

  try {
    await assertHotelAccessible(req, existing.hotelId);
  } catch (err) {
    if (err instanceof HotelAccessError) return res.status(403).json({ success: false, error: err.message });
    throw err;
  }

  try {
    const updated = await bookingComService.refreshReviewFromBooking(req.businessId!, reviewId, req.user?.id);
    return res.json({ success: true, data: updated, message: "Refreshed from Booking.com" });
  } catch (err) {
    const message = err instanceof BookingAuthError || err instanceof BookingApiError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function getPropertyScore(req: AuthRequest, res: Response) {
  const hotelId = param(req.params.hotelId);
  const score = await scoreRepo.findByHotel(req.businessId!, hotelId);
  if (!score) return res.json({ success: true, data: null });
  return res.json({ success: true, data: score });
}

export async function getReviewIframe(req: AuthRequest, res: Response) {
  const hotelId = param(req.params.hotelId);
  try {
    const iframeUrl = await bookingComService.fetchIframeUrl(req.businessId!, hotelId);
    return res.json({ success: true, data: { iframeUrl } });
  } catch (err) {
    const message = err instanceof BookingAuthError || err instanceof BookingApiError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function triggerSync(req: AuthRequest, res: Response) {
  const parsed = syncTriggerSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid request" });
  }

  const businessId = req.businessId!;
  const scope = await resolveHotelScope(req);

  if (parsed.data.hotelId && !scope.unrestricted && !scope.hotelIds.includes(parsed.data.hotelId)) {
    return res.status(403).json({ success: false, error: "You do not have access to this property." });
  }

  let hotelIds = parsed.data.hotelId ? [parsed.data.hotelId] : await allHotelIdsFor(businessId);
  if (!scope.unrestricted) {
    const allowed = new Set(scope.hotelIds);
    hotelIds = hotelIds.filter((id) => allowed.has(id));
  }

  if (hotelIds.length === 0) {
    return res.status(400).json({ success: false, error: "No Booking.com-configured hotels found for this tenant (or none assigned to you)." });
  }

  // A full sync can involve hundreds of sequential Booking.com API calls and
  // easily exceed the frontend's request timeout — run it on the background
  // queue (the same one the 30-minute cron sync already uses) and let the
  // client poll GET /booking/sync-logs for live progress instead of blocking
  // the HTTP request until every page has been fetched.
  await Promise.all(
    hotelIds.map((hotelId) =>
      bookingSyncQueue.add(
        "sync-hotel",
        { type: "sync-hotel", businessId, hotelId, triggeredBy: "manual", fullResync: !!parsed.data.full },
        { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
      ),
    ),
  );

  await AuditService.log({
    userId: req.user?.id,
    businessId,
    action: "SYNC_BOOKING_REVIEWS",
    entityType: "BookingComReview",
    newValues: { hotelIds, full: !!parsed.data.full, queued: true },
    ...AuditService.fromRequest(req),
  });

  return res.status(202).json({ success: true, data: { queued: true, hotelIds, full: !!parsed.data.full }, message: `${parsed.data.full ? "Full" : "Latest"} sync queued for ${hotelIds.length} hotel${hotelIds.length !== 1 ? "s" : ""} — track progress in Sync Logs.` });
}

export async function getSyncLogs(req: AuthRequest, res: Response) {
  const hotelId = typeof req.query.hotelId === "string" ? req.query.hotelId : undefined;
  const scope = await resolveHotelScope(req);

  if (hotelId && !scope.unrestricted && !scope.hotelIds.includes(hotelId)) {
    return res.status(403).json({ success: false, error: "You do not have access to this property." });
  }

  const logs = await syncLogRepo.list(req.businessId!, hotelId);
  const visible = scope.unrestricted ? logs : logs.filter((l) => scope.hotelIds.includes(l.hotelId));
  return res.json({ success: true, data: visible });
}

async function allHotelIdsFor(businessId: string): Promise<string[]> {
  const configs = await prisma.bookingComHotelConfig.findMany({
    where: { businessId, apiEnabled: true },
    select: { hotelId: true },
  });
  return configs.map((c) => c.hotelId);
}
