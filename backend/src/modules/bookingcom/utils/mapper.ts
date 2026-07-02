import { Prisma } from "@prisma/client";
import { BookingComRawReview, BookingComPropertyScoreResponse } from "../entities/booking.entities";

// Booking.com timestamps are "YYYY-MM-DD HH:mm:ss" (UTC, no offset) — parse explicitly
// rather than trusting the Date constructor's locale-dependent string parsing.
function parseBookingTimestamp(value: string): Date {
  const iso = value.includes("T") ? value : value.replace(" ", "T") + "Z";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function mapRawReviewToCreateData(
  raw: BookingComRawReview,
  businessId: string,
  hotelId: string,
  bookingHotelId: string,
): Prisma.BookingComReviewUncheckedCreateInput {
  return {
    businessId,
    hotelId,
    bookingHotelId,
    reviewId: raw.review_id,
    reservationId: raw.reservation_id != null ? String(raw.reservation_id) : null,
    guestName: raw.reviewer?.name?.trim() || "Anonymous Guest",
    countryCode: raw.reviewer?.country_code ?? null,
    languageCode: raw.content?.language_code ?? null,
    isGenius: !!raw.reviewer?.is_genius,
    headline: raw.content?.headline ?? null,
    positiveReview: raw.content?.positive ?? null,
    negativeReview: raw.content?.negative ?? null,
    overallScore: normalizeScore(raw.scoring?.review_score),
    cleanScore: raw.scoring?.clean ?? null,
    facilitiesScore: raw.scoring?.facilities ?? null,
    locationScore: raw.scoring?.location ?? null,
    servicesScore: raw.scoring?.services ?? null,
    staffScore: raw.scoring?.staff ?? null,
    valueScore: raw.scoring?.value ?? null,
    createdTimestamp: parseBookingTimestamp(raw.created_timestamp),
    lastChangedTimestamp: parseBookingTimestamp(raw.last_change_timestamp),
    replyText: raw.reply?.text ?? null,
    replyTimestamp: raw.reply?.last_change_timestamp ? parseBookingTimestamp(raw.reply.last_change_timestamp) : null,
    isReplied: !!raw.reply?.text,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function mapRawReviewToUpdateData(raw: BookingComRawReview): Prisma.BookingComReviewUncheckedUpdateInput {
  return {
    guestName: raw.reviewer?.name?.trim() || "Anonymous Guest",
    countryCode: raw.reviewer?.country_code ?? null,
    languageCode: raw.content?.language_code ?? null,
    isGenius: !!raw.reviewer?.is_genius,
    headline: raw.content?.headline ?? null,
    positiveReview: raw.content?.positive ?? null,
    negativeReview: raw.content?.negative ?? null,
    overallScore: normalizeScore(raw.scoring?.review_score),
    cleanScore: raw.scoring?.clean ?? null,
    facilitiesScore: raw.scoring?.facilities ?? null,
    locationScore: raw.scoring?.location ?? null,
    servicesScore: raw.scoring?.services ?? null,
    staffScore: raw.scoring?.staff ?? null,
    valueScore: raw.scoring?.value ?? null,
    lastChangedTimestamp: parseBookingTimestamp(raw.last_change_timestamp),
    replyText: raw.reply?.text ?? null,
    replyTimestamp: raw.reply?.last_change_timestamp ? parseBookingTimestamp(raw.reply.last_change_timestamp) : null,
    isReplied: !!raw.reply?.text,
    rawApiResponse: JSON.stringify(raw),
    lastSyncedAt: new Date(),
  };
}

export function mapPropertyScoreToUpsertData(
  score: BookingComPropertyScoreResponse["data"]["scores"],
  businessId: string,
  hotelId: string,
  bookingHotelId: string,
) {
  return {
    businessId,
    hotelId,
    bookingHotelId,
    overallScore: score.review_score?.score ?? 0,
    reviewCount: score.review_score?.review_count ?? 0,
    cleanScore: score.clean?.score ?? null,
    facilitiesScore: score.facilities?.score ?? null,
    comfortScore: score.comfort?.score ?? null,
    locationScore: score.location?.score ?? null,
    servicesScore: score.services?.score ?? null,
    staffScore: score.staff?.score ?? null,
    valueScore: score.value?.score ?? null,
    lastUpdated: new Date(),
  };
}

export function normalizeScore(score: number | null | undefined): number {
  if (score == null || Number.isNaN(score)) return 0;
  return Math.min(10, Math.max(0, Math.round(score * 100) / 100));
}

// Booking.com scores are 0-10; bucket into a 1-5 "star" tile for the
// dashboard, matching the spec's "5 Star / 4 Star / ... 1 Star" tiles.
export function scoreToStarBucket(score: number): 1 | 2 | 3 | 4 | 5 {
  const bucket = Math.ceil(score / 2);
  return Math.min(5, Math.max(1, bucket)) as 1 | 2 | 3 | 4 | 5;
}

export function hasReviewChanged(
  existing: {
    guestName: string;
    overallScore: number;
    positiveReview: string | null;
    negativeReview: string | null;
    lastChangedTimestamp: Date;
    isReplied: boolean;
    replyText: string | null;
  },
  raw: BookingComRawReview,
): boolean {
  const rawLastChanged = parseBookingTimestamp(raw.last_change_timestamp);
  return (
    existing.lastChangedTimestamp.getTime() !== rawLastChanged.getTime() ||
    existing.guestName !== (raw.reviewer?.name?.trim() || "Anonymous Guest") ||
    existing.overallScore !== normalizeScore(raw.scoring?.review_score) ||
    existing.positiveReview !== (raw.content?.positive ?? null) ||
    existing.negativeReview !== (raw.content?.negative ?? null) ||
    existing.isReplied !== !!raw.reply?.text ||
    existing.replyText !== (raw.reply?.text ?? null)
  );
}
