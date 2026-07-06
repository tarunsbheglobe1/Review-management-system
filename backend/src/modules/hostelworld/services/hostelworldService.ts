import { logger } from "../../../utils/logger";
import { resolveAuth } from "../auth/hostelworldAuth";
import * as apiClient from "./hostelworldApiClient";
import { HostelworldApiError } from "./hostelworldApiClient";
import * as reviewRepo from "../repositories/hostelworldReviewRepository";
import * as configRepo from "../repositories/hostelworldConfigRepository";
import * as syncLogRepo from "../repositories/hostelworldSyncLogRepository";
import { SyncResult } from "../entities/hostelworld.entities";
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
          // same mechanism Google/Booking.com/Expedia reviews use.
          if (review.isEligibleForResponse && !review.isReplied) {
            AiService.autoGenerateForReview(
              businessId,
              review.id,
              review.reviewText,
              review.rating,
              review.guestName,
              { channel: "hostelworld", alreadyReplied: review.isReplied },
            ).catch(() => { /* non-critical */ });
          }
        } else if (outcome === "updated") {
          updated += 1;
        }
      } catch (reviewErr) {
        failed += 1;
        logger.error(`[hostelworld] Failed to upsert review for property ${hotelId}:`, reviewErr);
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

    logger.error(`[hostelworld] Sync failed for business ${businessId} property ${hotelId}: ${message}`);

    return { status: "FAILED", hotelId, reviewsFetched: fetched, newReviews: created, updatedReviews: updated, failedReviews: failed, duration, error: message };
  }
}

// MOCK ADAPTER: real reply submission isn't wired up yet — see
// hostelworldApiClient.ts's submitReply(). The gating logic below (already
// replied / not eligible) is real and will apply unchanged once a real API
// call replaces the mock.
export async function postReply(businessId: string, reviewId: string, replyText: string): Promise<{ posted: boolean; message: string }> {
  const review = await reviewRepo.findById(businessId, reviewId);
  if (!review) throw new Error("Review not found.");
  if (review.isReplied) throw new Error("A reply has already been recorded for this review.");
  if (!review.isEligibleForResponse) {
    throw new Error("This review is not eligible for a response.");
  }

  try {
    const auth = await resolveAuth(businessId, review.hotelId);
    const result = await apiClient.submitReply(auth, review.reviewId, replyText);

    await reviewRepo.saveReplySuccess(businessId, reviewId, replyText);
    return { posted: true, message: `Reply recorded (mock status: ${result.status}). Real Hostelworld submission will replace this once the API is wired up.` };
  } catch (err) {
    const message = err instanceof HostelworldApiError ? err.message : err instanceof Error ? err.message : String(err);
    return { posted: false, message };
  }
}
