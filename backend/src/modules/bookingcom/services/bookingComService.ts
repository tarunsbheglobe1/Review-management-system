import { prisma } from "../../../lib/prisma";
import { logger } from "../../../utils/logger";
import { resolveAuth, BookingAuthError } from "../auth/bookingAuth";
import * as apiClient from "./bookingApiClient";
import { BookingApiError } from "./bookingApiClient";
import * as reviewRepo from "../repositories/bookingReviewRepository";
import * as configRepo from "../repositories/bookingConfigRepository";
import * as syncLogRepo from "../repositories/bookingSyncLogRepository";
import * as scoreRepo from "../repositories/bookingPropertyScoreRepository";
import { SyncResult } from "../entities/booking.entities";
import { scoreToStarBucket } from "../utils/mapper";
import { AiService } from "../../../services/AiService";
import { isScoreOnlyReview } from "../validators/booking.validators";

const NEGATIVE_STAR_THRESHOLD = 2; // 1-5 star bucket
const MAX_PAGES_PER_RUN = 200; // hard cap so a runaway cursor chain can't loop forever (200 * 50 = 10,000 reviews/run)
const FIRST_SYNC_LOOKBACK_DAYS = 365;
const FULL_SYNC_LOOKBACK_DAYS = 3650; // "Sync All Reviews" — re-fetch complete history, ~10 years back

export async function syncHotel(
  businessId: string,
  hotelId: string,
  triggeredBy: "cron" | "manual" | "retry" = "manual",
  options: { fullResync?: boolean } = {},
): Promise<SyncResult> {
  const start = Date.now();

  const alreadyRunning = await syncLogRepo.findActiveForHotel(businessId, hotelId);
  if (alreadyRunning) {
    return {
      status: "FAILED",
      hotelId,
      reviewsFetched: 0,
      newReviews: 0,
      updatedReviews: 0,
      failedReviews: 0,
      pagesFetched: 0,
      duration: 0,
      error: "A sync is already in progress for this hotel — wait for it to finish before starting another.",
    };
  }

  const syncLog = await syncLogRepo.startSyncLog(businessId, hotelId, triggeredBy);

  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;
  let pages = 0;
  let lastCursor: string | null = null;

  try {
    const auth = await resolveAuth(businessId, hotelId);
    const config = await configRepo.findByHotel(businessId, hotelId);

    const lookbackDays = options.fullResync ? FULL_SYNC_LOOKBACK_DAYS : FIRST_SYNC_LOOKBACK_DAYS;
    const fromDate = !options.fullResync && config?.lastSuccessfulSyncAt
      ? config.lastSuccessfulSyncAt.toISOString().slice(0, 10)
      : new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    let response = await apiClient.fetchReviews(auth, { from_date: fromDate, limit: 50 });
    pages += 1;

    // Follow next_page until the full result set for this run is consumed.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      fetched += response.data.reviews.length;

      for (const raw of response.data.reviews) {
        try {
          const { review, outcome } = await reviewRepo.upsertReview(businessId, hotelId, auth.bookingHotelId, raw);

          if (outcome === "new") {
            created += 1;
            await syncLogRepo.logReviewEvent({
              reviewId: review.id,
              businessId,
              hotelId,
              event: "IMPORTED",
              message: `Imported from Booking.com (review ${raw.review_id})`,
              responsePayload: raw,
            });
            await notifyNewReview(businessId, review.id, review.guestName, review.overallScore);

            // Auto-generate AI reply suggestion in background (fire-and-forget) —
            // same mechanism Google reviews use, see AiService.autoGenerateForReview.
            // Skipped for score-only reviews since Booking.com's Reply API rejects
            // replies to those anyway (see isScoreOnlyReview) — no point drafting one.
            if (!isScoreOnlyReview(review.positiveReview, review.negativeReview)) {
              const reviewText = [review.positiveReview, review.negativeReview].filter(Boolean).join("\n\n");
              AiService.autoGenerateForReview(
                businessId,
                review.id,
                reviewText,
                scoreToStarBucket(review.overallScore),
                review.guestName,
                { channel: "booking", alreadyReplied: review.isReplied },
              ).catch(() => { /* non-critical */ });
            }
          } else if (outcome === "updated") {
            updated += 1;
            await syncLogRepo.logReviewEvent({
              reviewId: review.id,
              businessId,
              hotelId,
              event: "UPDATED",
              message: "Review content updated on re-sync",
              responsePayload: raw,
            });
          }
        } catch (reviewErr) {
          failed += 1;
          logger.error(`[bookingcom] Failed to upsert review ${raw.review_id} for hotel ${hotelId}:`, reviewErr);
        }
      }

      await syncLogRepo.updateProgress(syncLog.id, { reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, pagesFetched: pages });

      lastCursor = response.meta?.next_page ?? null;
      if (!lastCursor || pages >= MAX_PAGES_PER_RUN) break;

      response = await apiClient.fetchNextPage(auth, lastCursor);
      pages += 1;
    }

    // Refresh the cached property-level score after importing reviews.
    try {
      const scoreResponse = await apiClient.fetchPropertyScore(auth);
      await scoreRepo.upsertScore(businessId, hotelId, auth.bookingHotelId, scoreResponse.data.scores);
    } catch (scoreErr) {
      logger.warn(`[bookingcom] Failed to refresh property score for hotel ${hotelId}: ${String(scoreErr)}`);
    }

    const duration = (Date.now() - start) / 1000;
    const status = failed === 0 ? "SUCCESS" : fetched > 0 && failed < fetched ? "PARTIAL" : "FAILED";

    await syncLogRepo.completeSyncLog(syncLog.id, {
      status,
      reviewsFetched: fetched,
      newReviews: created,
      updatedReviews: updated,
      failedReviews: failed,
      duration,
    });

    if (config) {
      await configRepo.recordSyncOutcome(config.id, {
        success: status !== "FAILED",
        healthStatus: status === "SUCCESS" ? "healthy" : status === "PARTIAL" ? "degraded" : "error",
        syncCursor: lastCursor,
      });
    }

    return { status, hotelId, reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, pagesFetched: pages, duration };
  } catch (err) {
    const duration = (Date.now() - start) / 1000;
    const message = err instanceof Error ? err.message : String(err);
    const isAuthFailure = err instanceof BookingAuthError || (err instanceof BookingApiError && err.code === "AUTH_FAILED");

    await syncLogRepo.completeSyncLog(syncLog.id, {
      status: "FAILED",
      reviewsFetched: fetched,
      newReviews: created,
      updatedReviews: updated,
      failedReviews: failed,
      duration,
      errorMessage: message,
    });

    const config = await configRepo.findByHotel(businessId, hotelId);
    if (config) {
      await configRepo.recordSyncOutcome(config.id, { success: false, error: message, healthStatus: "error" });
    }

    await notifySyncFailure(businessId, hotelId, message, isAuthFailure);

    logger.error(`[bookingcom] Sync failed for business ${businessId} hotel ${hotelId}: ${message}`);

    return { status: "FAILED", hotelId, reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, pagesFetched: pages, duration, error: message };
  }
}

// Booking.com's reply endpoint is synchronous — success or failure is known
// immediately, so there's no persisted "pending" reply state.
export async function postReply(businessId: string, reviewId: string, replyText: string, userId?: string) {
  const review = await reviewRepo.findById(businessId, reviewId);
  if (!review) throw new Error("Review not found.");

  const config = await configRepo.findByHotel(businessId, review.hotelId);
  if (!config?.replyEnabled) {
    throw new Error("Replies are disabled for this hotel's Booking.com configuration.");
  }

  try {
    const auth = await resolveAuth(businessId, review.hotelId);
    const result = await apiClient.submitReply(auth, review.reviewId, replyText);

    await reviewRepo.saveReplySuccess(businessId, reviewId, replyText);
    await syncLogRepo.logReviewEvent({
      reviewId,
      businessId,
      hotelId: review.hotelId,
      event: "REPLY_SUBMITTED",
      message: "Reply accepted by Booking.com",
      requestPayload: { reply: replyText },
      responsePayload: result,
      success: true,
      userId,
    });

    return { posted: true, message: "Reply posted to Booking.com successfully" };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await syncLogRepo.logReviewEvent({
      reviewId,
      businessId,
      hotelId: review.hotelId,
      event: "REPLY_FAILED",
      message,
      requestPayload: { reply: replyText },
      success: false,
      userId,
    });
    await notifyReplyFailed(businessId, review.guestName, message);
    return { posted: false, message };
  }
}

export async function fetchIframeUrl(businessId: string, hotelId: string): Promise<string> {
  const auth = await resolveAuth(businessId, hotelId);
  const result = await apiClient.fetchReviewIframe(auth);
  return result.data.iframe_url;
}

// Live re-fetch of a single review straight from Booking.com (GET /review-api/properties/{Hotel_ID}/reviews/{Review_ID}),
// bypassing the sync scheduler — used by the "Refresh from Booking.com" action on the review detail page.
export async function refreshReviewFromBooking(businessId: string, reviewId: string, userId?: string) {
  const review = await reviewRepo.findById(businessId, reviewId);
  if (!review) throw new Error("Review not found.");

  const auth = await resolveAuth(businessId, review.hotelId);
  const response = await apiClient.fetchReview(auth, review.reviewId);

  const { review: updated, outcome } = await reviewRepo.upsertReview(businessId, review.hotelId, auth.bookingHotelId, response.data);

  await syncLogRepo.logReviewEvent({
    reviewId: updated.id,
    businessId,
    hotelId: review.hotelId,
    event: "SYNCED",
    message: `Manually refreshed from Booking.com (${outcome})`,
    responsePayload: response.data,
    userId,
  });

  return updated;
}

async function notifyNewReview(businessId: string, reviewId: string, guestName: string, score: number) {
  const bucket = scoreToStarBucket(score);
  const isNegative = bucket <= NEGATIVE_STAR_THRESHOLD;

  await prisma.notification.create({
    data: {
      businessId,
      type: isNegative ? "BOOKING_NEGATIVE_REVIEW" : "BOOKING_NEW_REVIEW",
      title: isNegative ? `⚠️ New ${bucket}-star Booking.com review` : "New Booking.com review",
      message: `${guestName} left a ${score}/10 review on Booking.com${isNegative ? " and needs attention." : "."}`,
      reviewId,
    },
  });
}

async function notifySyncFailure(businessId: string, hotelId: string, error: string, isAuthFailure: boolean) {
  await prisma.notification.create({
    data: {
      businessId,
      type: isAuthFailure ? "BOOKING_AUTH_EXPIRED" : "BOOKING_SYNC_FAILED",
      title: isAuthFailure ? "Booking.com authentication expired" : "Booking.com sync failed",
      message: `Hotel ${hotelId}: ${error}`,
      metadata: JSON.stringify({ hotelId }),
    },
  });
}

async function notifyReplyFailed(businessId: string, guestName: string, message?: string) {
  await prisma.notification.create({
    data: {
      businessId,
      type: "BOOKING_REPLY_FAILED",
      title: "Booking.com reply failed",
      message: `Reply to ${guestName} could not be posted to Booking.com${message ? `: ${message}` : "."}`,
    },
  });
}
