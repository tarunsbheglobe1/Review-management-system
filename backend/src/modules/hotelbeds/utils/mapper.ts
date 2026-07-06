import { Prisma } from "@prisma/client";
import { HotelbedsRawReview } from "../entities/hotelbeds.entities";

// Mock data already arrives on the 1-5 scale used everywhere else in this
// product (Google/Booking.com/UnifiedReviewAnalytics). A real integration
// may need to convert from Hotelbeds's native rating scale here first —
// see expedia/utils/mapper.ts's normalizeRating() for the pattern to follow
// (5pt vs 10pt heuristic) if Hotelbeds turns out to need one.
function normalizeRating(rawValue: number): number {
  return Math.min(5, Math.max(1, Math.round(rawValue)));
}

export function mapRawReviewToCreateData(
  raw: HotelbedsRawReview,
  businessId: string,
  hotelId: string,
  propertyId: string,
): Prisma.HotelbedsReviewUncheckedCreateInput {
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

export function mapRawReviewToUpdateData(raw: HotelbedsRawReview): Prisma.HotelbedsReviewUncheckedUpdateInput {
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
  raw: HotelbedsRawReview,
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
