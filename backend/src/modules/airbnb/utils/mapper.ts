import { Prisma } from "@prisma/client";
import { AirbnbRawReview } from "../entities/airbnb.entities";

function normalizeRating(rawValue: number): number {
  return Math.min(5, Math.max(1, Math.round(rawValue)));
}

export function mapRawReviewToCreateData(
  raw: AirbnbRawReview,
  businessId: string,
  hotelId: string,
  propertyId: string,
): Prisma.AirbnbReviewUncheckedCreateInput {
  return {
    businessId,
    hotelId,
    propertyId,
    reviewId: raw.id,
    guestName: raw.guestName,
    reviewText: raw.reviewText,
    privateFeedback: raw.privateFeedback ?? null,
    rating: normalizeRating(raw.rating),
    isRecommended: raw.isRecommended ?? null,
    isEligibleForResponse: raw.isEligibleForResponse,
    submittedAt: new Date(raw.submittedAt),
    replyText: raw.replyText ?? null,
    replyTimestamp: raw.replyTimestamp ? new Date(raw.replyTimestamp) : null,
    isReplied: !!raw.replyText,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function mapRawReviewToUpdateData(raw: AirbnbRawReview): Prisma.AirbnbReviewUncheckedUpdateInput {
  return {
    guestName: raw.guestName,
    reviewText: raw.reviewText,
    privateFeedback: raw.privateFeedback ?? null,
    rating: normalizeRating(raw.rating),
    isRecommended: raw.isRecommended ?? null,
    isEligibleForResponse: raw.isEligibleForResponse,
    replyText: raw.replyText ?? null,
    replyTimestamp: raw.replyTimestamp ? new Date(raw.replyTimestamp) : null,
    isReplied: !!raw.replyText,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function hasReviewChanged(
  existing: { reviewText: string; rating: number; isReplied: boolean; replyText: string | null; isEligibleForResponse: boolean },
  raw: AirbnbRawReview,
): boolean {
  return (
    existing.reviewText !== raw.reviewText ||
    existing.rating !== normalizeRating(raw.rating) ||
    existing.isEligibleForResponse !== raw.isEligibleForResponse ||
    existing.isReplied !== !!raw.replyText ||
    existing.replyText !== (raw.replyText ?? null)
  );
}
