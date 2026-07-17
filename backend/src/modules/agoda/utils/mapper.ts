import { Prisma } from "@prisma/client";
import { AgodaRawReview } from "../entities/agoda.entities";

// agodaApiClient.ts already normalizes Agoda's native 1-10 scale down to the
// 1-5 scale used everywhere else in this product (Google/Booking.com/
// UnifiedReviewAnalytics) before handing reviews to this mapper. This is a
// defensive clamp in case a caller ever passes an un-normalized value.
function normalizeRating(rawValue: number): number {
  return Math.min(5, Math.max(1, Math.round(rawValue)));
}

export function mapRawReviewToCreateData(
  raw: AgodaRawReview,
  businessId: string,
  hotelId: string,
  propertyId: string,
): Prisma.AgodaReviewUncheckedCreateInput {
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

export function mapRawReviewToUpdateData(raw: AgodaRawReview): Prisma.AgodaReviewUncheckedUpdateInput {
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
  raw: AgodaRawReview,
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
