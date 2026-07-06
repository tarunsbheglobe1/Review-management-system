// Hotelbeds guest reviews integration — MOCK ADAPTER (see services/hotelbedsApiClient.ts).
// Hotelbeds does not have a publicly-confirmed partner Reviews API wired up yet;
// this module is structurally complete and follows the exact same pattern as
// Booking.com/Expedia so real API calls can be swapped in once real
// docs/credentials are available, without touching schema/repo/service shape.
//
// Note: Hotelbeds is a B2B bedbank (wholesale inventory), not a consumer
// OTA — a guest-review-and-owner-reply model may not map cleanly onto their
// real business/API surface. Kept structurally consistent with the other
// modules regardless, pending real API clarification.

export interface HotelbedsRawReview {
  id: string;
  guestName: string;
  title?: string | null;
  reviewText: string;
  rating: number; // 1-5 — mock data is generated already on this scale; a real integration may need mapper.ts to convert from the platform's native scale, as Expedia's does
  stayDate?: string | null;
  isEligibleForResponse: boolean;
  submittedAt: string; // ISO date string
  replyText?: string | null;
  replyTimestamp?: string | null;
}

export type SyncStatus = "IN_PROGRESS" | "SUCCESS" | "FAILED" | "PARTIAL";

export interface SyncResult {
  status: SyncStatus;
  hotelId: string;
  reviewsFetched: number;
  newReviews: number;
  updatedReviews: number;
  failedReviews: number;
  duration: number;
  error?: string;
}
