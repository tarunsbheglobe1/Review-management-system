// Agoda guest reviews integration — real adapter, wired to Agoda's Datafeeds
// "getfeed" endpoint (feed_id=12, guest hotel reviews). See
// services/agodaApiClient.ts for the HTTP call and services/agodaApiClient.ts's
// mapping of AgodaFeedReview -> AgodaRawReview (the internal shape the rest of
// this module — mapper.ts, agodaReviewRepository.ts, agodaService.ts — was
// already built against, so nothing downstream of the API client had to change).

// Exact shape of one entry in reviewFeed.reviews.review from Agoda's feed.
// Note: this feed does not expose a guest display name or a free-text review
// body — only structured category ratings + a short title. See
// agodaApiClient.ts's mapping function for how that gap is handled (a
// rating-breakdown summary stands in for review body text; the guest name is
// an explicit, clearly-labeled placeholder — never fabricated as if real).
export interface AgodaFeedReview {
  hotelId: number | string;
  hotelReviewId: number | string;
  countryNationality?: string | null;
  reviewAgeName?: string | null;
  revHotelsGroupName?: string | null; // traveler type, e.g. "Couple", "Solo", "Family"
  checkoutDate?: string | null; // yyyy-MM-dd
  reviewDate: string; // yyyy-MM-dd
  ratingValueForMoney?: number | null;
  ratingLocation?: number | null;
  ratingStaffPerformance?: number | null;
  ratingHotelConditionsCleanliness?: number | null;
  ratingRoomComfort?: number | null;
  ratingFoodDining?: number | null;
  ratingOverall?: number | null;
  ratingAverage?: number | null;
  reviewTitle?: string | null;
}

// Internal normalized shape — what mapper.ts/agodaReviewRepository.ts/
// agodaService.ts consume. agodaApiClient.ts is responsible for translating
// the real AgodaFeedReview shape above into this.
export interface AgodaRawReview {
  id: string;
  guestName: string;
  title?: string | null;
  reviewText: string;
  rating: number; // 1-5 — apiClient.ts normalizes Agoda's 1-10 scale down to this before returning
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
