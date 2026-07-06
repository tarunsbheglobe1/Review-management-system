import { Prisma } from "@prisma/client";
import { ExpediaRawReview } from "../entities/expedia.entities";

// Expedia's docs: "Ratings on all Expedia sites are displayed using a
// 10-point scale, though travelers must submit ratings using a 5-point scale
// with this integration... for properties on Hotels.com, ratings are
// collected through the API using a 10-point scale (no calculation
// necessary)." The API doesn't tell us which brand a given property is
// listed under, so this heuristic infers it from the value itself — a
// native 5-point score can never exceed 5, so anything above 5 must be a
// 10-point (Hotels.com) score and gets halved back to the 1-5 scale used
// everywhere else in this product (Google/Booking.com/UnifiedReviewAnalytics).
function normalizeRating(rawValue: number): number {
  const rating = rawValue > 5 ? rawValue / 2 : rawValue;
  return Math.min(5, Math.max(1, Math.round(rating)));
}

// starRatings is an array of { category, value } pairs (value is a numeric
// string) — prefer the "overall" category; fall back to the first entry if
// the category naming doesn't match what's expected (confirmed against real
// review data as traffic starts flowing).
function overallScore(raw: ExpediaRawReview): number {
  const overall = raw.starRatings.find((r) => r.category.toLowerCase() === "overall") ?? raw.starRatings[0];
  const parsed = overall ? parseFloat(overall.value) : NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

function guestName(raw: ExpediaRawReview): string {
  const guest = raw.reservation?.primaryGuest;
  if (!guest) return "Anonymous Guest";
  const name = [guest.firstName, guest.lastName].filter(Boolean).join(" ").trim();
  return name || "Anonymous Guest";
}

function reservationIdOf(raw: ExpediaRawReview): string | null {
  return raw.reservation?.reservationIds?.[0]?.id ?? null;
}

export function mapRawReviewToCreateData(
  raw: ExpediaRawReview,
  businessId: string,
  hotelId: string,
  propertyId: string,
): Prisma.ExpediaReviewUncheckedCreateInput {
  return {
    businessId,
    hotelId,
    propertyId,
    reviewId: raw.id,
    reservationId: reservationIdOf(raw),
    guestName: guestName(raw),
    title: raw.title?.value ?? null,
    reviewText: raw.body?.value ?? "",
    rating: normalizeRating(overallScore(raw)),
    stayDate: raw.reservation?.checkInDate ?? null,
    isEligibleForResponse: raw.isEligibleForResponse,
    submittedAt: new Date(raw.createdDateTime),
    replyText: raw.response?.body?.value ?? null,
    replyTimestamp: raw.response?.createdDateTime ? new Date(raw.response.createdDateTime) : null,
    isReplied: !!raw.response,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function mapRawReviewToUpdateData(raw: ExpediaRawReview): Prisma.ExpediaReviewUncheckedUpdateInput {
  return {
    guestName: guestName(raw),
    title: raw.title?.value ?? null,
    reviewText: raw.body?.value ?? "",
    rating: normalizeRating(overallScore(raw)),
    isEligibleForResponse: raw.isEligibleForResponse,
    replyText: raw.response?.body?.value ?? null,
    replyTimestamp: raw.response?.createdDateTime ? new Date(raw.response.createdDateTime) : null,
    isReplied: !!raw.response,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function hasReviewChanged(
  existing: { title: string | null; reviewText: string; rating: number; isReplied: boolean; replyText: string | null; isEligibleForResponse: boolean },
  raw: ExpediaRawReview,
): boolean {
  return (
    existing.title !== (raw.title?.value ?? null) ||
    existing.reviewText !== (raw.body?.value ?? "") ||
    existing.rating !== normalizeRating(overallScore(raw)) ||
    existing.isEligibleForResponse !== raw.isEligibleForResponse ||
    existing.isReplied !== !!raw.response ||
    existing.replyText !== (raw.response?.body?.value ?? null)
  );
}
