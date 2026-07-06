// Booking.com Guest Review API — official response/request shapes.
// Base URL: https://supply-xml.booking.com
// Auth: Basic Base64(machine_account_username:machine_account_password)

export interface BookingComCredentials {
  username: string;
  password: string;
}

export interface BookingComApiMeta {
  ruid: string;
  next_page?: string | null;
}

export interface BookingComApiError {
  code?: string;
  message?: string;
  [key: string]: unknown;
}

export interface BookingComReviewContent {
  language_code: string;
  headline?: string | null;
  positive?: string | null;
  negative?: string | null;
}

export interface BookingComReviewScoring {
  review_score: number;
  clean?: number | null;
  facilities?: number | null;
  location?: number | null;
  services?: number | null;
  staff?: number | null;
  value?: number | null;
}

export interface BookingComReviewer {
  country_code?: string | null;
  name: string;
  is_genius: boolean;
}

export interface BookingComReviewReply {
  text: string;
  last_change_timestamp: string;
}

export interface BookingComRawReview {
  review_id: string;
  reservation_id?: number | string | null;
  created_timestamp: string; // "2018-05-13 12:16:33"
  last_change_timestamp: string;
  content: BookingComReviewContent | null;
  scoring: BookingComReviewScoring;
  reviewer: BookingComReviewer | null;
  reply?: BookingComReviewReply | null;
  // Booking.com's single-review endpoint (GET .../reviews/{Review_ID}) names this
  // field `response` instead of `reply` (the list endpoint uses `reply`) — same
  // shape, different key, per their own docs. Normalized onto `reply` in
  // bookingApiClient.fetchReview() so the rest of the app only deals with one name.
  response?: BookingComReviewReply | null;
}

// GET /review-api/properties/{Hotel_ID}/reviews
export interface BookingComReviewsResponse {
  errors: BookingComApiError[];
  warnings: unknown[];
  meta: BookingComApiMeta;
  data: {
    reviews: BookingComRawReview[];
  };
}

// GET /review-api/reviews/{Review_ID}
export interface BookingComSingleReviewResponse {
  errors: BookingComApiError[];
  warnings: unknown[];
  meta: BookingComApiMeta;
  data: BookingComRawReview;
}

// GET /review-api/properties/{Hotel_ID}/score
export interface BookingComScoreEntry {
  score: number;
  review_count: number;
}

export interface BookingComPropertyScoreResponse {
  errors: BookingComApiError[];
  warnings: unknown[];
  meta: BookingComApiMeta;
  data: {
    scores: {
      review_score: BookingComScoreEntry;
      clean?: BookingComScoreEntry;
      location?: BookingComScoreEntry;
      comfort?: BookingComScoreEntry;
      facilities?: BookingComScoreEntry;
      staff?: BookingComScoreEntry;
      services?: BookingComScoreEntry;
      value?: BookingComScoreEntry;
    };
  };
}

// POST /review-api/properties/{Hotel_ID}/reviews/{Review_ID}
export interface BookingComReplyRequest {
  reply: string;
}

export interface BookingComReplyResponse {
  meta: BookingComApiMeta;
  warnings: unknown[];
  errors: BookingComApiError[];
}

// GET /review-api/properties/{Hotel_ID}/reviews_iframe
export interface BookingComIframeResponse {
  data: {
    iframe_url: string;
  };
  errors: BookingComApiError[];
  warnings: unknown[];
}

export type SyncStatus = "IN_PROGRESS" | "SUCCESS" | "FAILED" | "PARTIAL";
export type ReviewLogEvent =
  | "IMPORTED"
  | "UPDATED"
  | "REPLY_SUBMITTED"
  | "REPLY_FAILED"
  | "SYNCED"
  | "AUTH_FAILED";

export interface SyncResult {
  status: SyncStatus;
  hotelId: string;
  reviewsFetched: number;
  newReviews: number;
  updatedReviews: number;
  failedReviews: number;
  pagesFetched: number;
  duration: number;
  error?: string;
}
