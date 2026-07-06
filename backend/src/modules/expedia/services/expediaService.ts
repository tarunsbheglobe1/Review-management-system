import { logger } from "../../../utils/logger";
import { resolveAuth } from "../auth/expediaAuth";
import * as apiClient from "./expediaApiClient";
import { ExpediaApiError } from "./expediaApiClient";
import * as reviewRepo from "../repositories/expediaReviewRepository";
import * as configRepo from "../repositories/expediaConfigRepository";
import * as syncLogRepo from "../repositories/expediaSyncLogRepository";
import { SyncResult } from "../entities/expedia.entities";
import { AiService } from "../../../services/AiService";

export async function syncProperty(
  businessId: string,
  hotelId: string,
  triggeredBy: "cron" | "manual" | "retry" = "manual",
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
      duration: 0,
      error: "A sync is already in progress for this property — wait for it to finish before starting another.",
    };
  }

  const syncLog = await syncLogRepo.startSyncLog(businessId, hotelId, triggeredBy);

  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;

  try {
    const auth = await resolveAuth(businessId, hotelId);
    const reviews = await apiClient.fetchAllGuestReviews(auth);
    fetched = reviews.length;

    for (const raw of reviews) {
      try {
        const { review, outcome } = await reviewRepo.upsertReview(businessId, hotelId, auth.propertyId, raw);
        if (outcome === "new") {
          created += 1;

          // Auto-generate AI reply suggestion in background (fire-and-forget) —
          // same mechanism Google/Booking.com reviews use. Skipped when the
          // review already has a response (imported with one, or not eligible)
          // since there'd be nothing to approve.
          if (review.isEligibleForResponse && !review.isReplied) {
            AiService.autoGenerateForReview(
              businessId,
              review.id,
              review.reviewText,
              review.rating,
              review.guestName,
              { channel: "expedia", alreadyReplied: review.isReplied },
            ).catch(() => { /* non-critical */ });
          }
        } else if (outcome === "updated") {
          updated += 1;
        }
      } catch (reviewErr) {
        failed += 1;
        logger.error(`[expedia] Failed to upsert review for property ${hotelId}:`, reviewErr);
      }
    }

    const duration = (Date.now() - start) / 1000;
    const status = failed === 0 ? "SUCCESS" : fetched > 0 && failed < fetched ? "PARTIAL" : "FAILED";

    await syncLogRepo.completeSyncLog(syncLog.id, {
      status,
      reviewsFetched: fetched,
      newReviews: created,
      updatedReviews: updated,
      failedReviews: failed,
    });

    const config = await configRepo.findByHotel(businessId, hotelId);
    if (config) {
      await configRepo.recordSyncOutcome(config.id, {
        success: status !== "FAILED",
        healthStatus: status === "SUCCESS" ? "healthy" : status === "PARTIAL" ? "degraded" : "error",
      });
    }

    return { status, hotelId, reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, duration };
  } catch (err) {
    const duration = (Date.now() - start) / 1000;
    const message = err instanceof Error ? err.message : String(err);

    await syncLogRepo.completeSyncLog(syncLog.id, {
      status: "FAILED",
      reviewsFetched: fetched,
      newReviews: created,
      updatedReviews: updated,
      failedReviews: failed,
      errorMessage: message,
    });

    const config = await configRepo.findByHotel(businessId, hotelId);
    if (config) {
      await configRepo.recordSyncOutcome(config.id, { success: false, error: message, healthStatus: "error" });
    }

    logger.error(`[expedia] Sync failed for business ${businessId} property ${hotelId}: ${message}`);

    return { status: "FAILED", hotelId, reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, duration, error: message };
  }
}

// The real Lodging Supply GraphQL API (unlike the fabricated REST spec this
// integration was first built against) does support submitting a reply, via
// the setReviewResponse mutation. Responses go through Expedia's own
// moderation before appearing publicly — this call succeeding only means
// Expedia accepted the submission, not that it's live yet (mirrors how
// Booking.com replies aren't instant either).
export async function postReply(businessId: string, reviewId: string, replyText: string): Promise<{ posted: boolean; message: string }> {
  const review = await reviewRepo.findById(businessId, reviewId);
  if (!review) throw new Error("Review not found.");
  if (review.isReplied) throw new Error("A reply has already been recorded for this review.");
  if (!review.isEligibleForResponse) {
    throw new Error("Expedia has marked this review as not eligible for a response (a response may already exist, be in moderation, or the review was imported).");
  }

  try {
    const auth = await resolveAuth(businessId, review.hotelId);
    const result = await apiClient.submitReply(auth, review.reviewId, replyText);

    await reviewRepo.saveReplySuccess(businessId, reviewId, result.body?.value ?? replyText);
    return { posted: true, message: `Reply submitted to Expedia (status: ${result.status}). It will appear publicly once approved.` };
  } catch (err) {
    const message = err instanceof ExpediaApiError ? err.message : err instanceof Error ? err.message : String(err);
    return { posted: false, message };
  }
}
