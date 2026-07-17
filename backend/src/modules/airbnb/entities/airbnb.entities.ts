// Airbnb guest reviews integration — real adapter, wired to Airbnb's Partner
// Reviews API (https://api.airbnb.com/v2/listing_reviews). See
// services/airbnbApiClient.ts for the HTTP calls and its mapping of
// AirbnbRawApiReview -> AirbnbRawReview (the internal shape the rest of this
// module — mapper.ts, airbnbReviewRepository.ts, airbnbService.ts — consumes).

// The docs' "Key Response Body Params" table only documents the fields a
// review write/response touches (category_ratings, private_feedback,
// public_review, is_reviewee_recommended, reviewee_response) — it does not
// show a full example JSON object for a review resource returned by
// GET listing_reviews, so identity/reviewer/date fields below are a
// best-effort guess at Airbnb's real REST conventions and MUST be confirmed
// against a live GET call before this is trusted blindly. `rawApiResponse`
// is always persisted in full (see mapper.ts) specifically so the exact
// shape can be inspected/corrected without losing any already-synced data.
export interface AirbnbRawApiReview {
  id: string;
  listing_id?: string;
  reservation_confirmation_code?: string;
  role?: "guest" | "host";
  // Reviewer identity — field name unconfirmed; tried defensively in
  // airbnbApiClient.ts's mapper (reviewer.first_name / reviewer_name / etc.)
  reviewer?: { id?: string; first_name?: string; name?: string } | null;
  reviewer_name?: string | null;
  public_review?: string | null;
  private_feedback?: string | null;
  is_reviewee_recommended?: boolean | null;
  reviewee_response?: string | null;
  category_ratings?: Array<{ category: string; rating: number; comment?: string; review_category_tags?: string[] }>;
  created_at?: string | null;
  submitted_at?: string | null;
  expired?: boolean | null;
}

export interface AirbnbListingReviewsResponse {
  listing_reviews?: AirbnbRawApiReview[];
  metadata?: { cursors?: { next?: string | null } };
}

// GET rating_stats — used for the "Get rating stats" certification test case
// (Reviews API cert, test case 2) and not otherwise consumed by this module
// yet. Shape per Airbnb's documented example response.
export interface AirbnbRatingStatsResponse {
  rating_stats?: Array<{
    entity_id?: string;
    entity_type?: string;
    rating?: number;
    count?: number;
    rating_last_year?: number;
    category_stats?: Array<{ category: string; rating: number; count: number; category_tag_count_map?: Record<string, number> }>;
  }>;
}

// Internal normalized shape — what mapper.ts/airbnbReviewRepository.ts/
// airbnbService.ts consume. airbnbApiClient.ts translates the real
// AirbnbRawApiReview shape above into this.
export interface AirbnbRawReview {
  id: string;
  guestName: string;
  reviewText: string;
  privateFeedback?: string | null;
  rating: number; // 1-5 — averaged from category_ratings, Airbnb's own native scale
  isRecommended?: boolean | null;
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
