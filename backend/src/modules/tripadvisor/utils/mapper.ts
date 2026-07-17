import { Prisma } from "@prisma/client";
import { TripAdvisorRawReview } from "../entities/tripadvisor.entities";

// TripAdvisor's rating is already 1-5 (Excellent..Terrible) — this is a
// defensive clamp in case a caller ever passes an out-of-range value.
function normalizeRating(rawValue: number): number {
  return Math.min(5, Math.max(1, Math.round(rawValue)));
}

export function mapRawReviewToCreateData(
  raw: TripAdvisorRawReview,
  businessId: string,
  hotelId: string,
  propertyId: string,
): Prisma.TripAdvisorReviewUncheckedCreateInput {
  return {
    businessId,
    hotelId,
    propertyId,
    reviewId: raw.id,
    guestName: raw.guestName,
    title: raw.title ?? null,
    reviewText: raw.reviewText,
    rating: normalizeRating(raw.rating),
    stayDate: raw.stayDate ?? null,
    isEligibleForResponse: raw.isEligibleForResponse,
    submittedAt: new Date(raw.submittedAt),
    replyText: raw.replyText ?? null,
    replyTimestamp: raw.replyTimestamp ? new Date(raw.replyTimestamp) : null,
    isReplied: !!raw.replyText,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function mapRawReviewToUpdateData(raw: TripAdvisorRawReview): Prisma.TripAdvisorReviewUncheckedUpdateInput {
  return {
    guestName: raw.guestName,
    title: raw.title ?? null,
    reviewText: raw.reviewText,
    rating: normalizeRating(raw.rating),
    isEligibleForResponse: raw.isEligibleForResponse,
    replyText: raw.replyText ?? null,
    replyTimestamp: raw.replyTimestamp ? new Date(raw.replyTimestamp) : null,
    isReplied: !!raw.replyText,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function hasReviewChanged(
  existing: { title: string | null; reviewText: string; rating: number; isReplied: boolean; replyText: string | null; isEligibleForResponse: boolean },
  raw: TripAdvisorRawReview,
): boolean {
  return (
    existing.title !== (raw.title ?? null) ||
    existing.reviewText !== raw.reviewText ||
    existing.rating !== normalizeRating(raw.rating) ||
    existing.isEligibleForResponse !== raw.isEligibleForResponse ||
    existing.isReplied !== !!raw.replyText ||
    existing.replyText !== (raw.replyText ?? null)
  );
}
