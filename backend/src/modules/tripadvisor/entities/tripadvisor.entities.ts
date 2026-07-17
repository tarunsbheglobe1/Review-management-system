// TripAdvisor Terra API — GET https://terra.tripadvisor.com/api/locations/{id}/reviews.
// Replaces the legacy Content API v1 this module originally targeted (that
// API is sunsetting 2026-08-31; this account only ever had a Terra key, which
// is why every v1 call was rejected with a broad "explicit deny" — the key
// simply isn't valid for that product). Auth is a single `X-API-KEY` header
// (confirmed via docs.terra.tripadvisor.com/docs/api-security), not a query
// param and not Bearer. Read-only: no reply-submission endpoint exists;
// `owner_response` reflects a reply already made via TripAdvisor's own
// Management Center. Unlike v1, this API has real pagination and a
// `published_after_ts` filter — genuine incremental sync, no 5-review cap.

export interface TripAdvisorTranslation {
  language: string;
  value: string;
  primary?: boolean;
}

export interface TripAdvisorImageUrl {
  key?: string;
  url: string;
}

export interface TripAdvisorOwnerResponse {
  id?: number;
  username?: string | null;
  author_connection?: string | null;
  publish_date: string;
  geo_id?: number;
  text: TripAdvisorTranslation[];
  avatar_url?: TripAdvisorImageUrl;
}

export interface TripAdvisorReviewUser {
  username?: string | null;
  geo?: string | null;
  geo_id?: number;
  avatar_url?: TripAdvisorImageUrl;
}

export interface TripAdvisorSubrating {
  type: string;
  type_name: string;
  rating: number;
  icon_url?: TripAdvisorImageUrl;
}

// One entry in the `data` array of a Location Reviews response.
export interface TripAdvisorFeedReview {
  id: number;
  publish_ts: string; // ISO date-time
  rating: number; // 1-5, native scale
  title: TripAdvisorTranslation[];
  text: TripAdvisorTranslation[];
  travel_date?: string | null;
  trip_type?: "BUSINESS" | "COUPLES" | "FAMILY" | "FRIENDS" | "SOLO" | "NONE" | null;
  url?: string;
  rating_icon_url?: TripAdvisorImageUrl;
  subratings?: TripAdvisorSubrating[];
  user?: TripAdvisorReviewUser | null;
  owner_response?: TripAdvisorOwnerResponse | null;
}

export interface TripAdvisorPageMetadata {
  page: number;
  size: number;
  total_elements: number;
  total_pages: number;
}

export interface TripAdvisorReviewsResponse {
  data?: TripAdvisorFeedReview[];
  pagination?: TripAdvisorPageMetadata;
}

// GET /locations/search response — location.id + location.names[]/addresses[]
// per Terra's confirmed real schema. Display-only picker data, never
// persisted, so extra/unused fields are just ignored rather than typed here.
export interface TripAdvisorSearchLocation {
  id: number | string;
  names?: TripAdvisorTranslation[];
  addresses?: { city?: string; country_name?: string; formatted?: string; [key: string]: unknown }[];
  [key: string]: unknown;
}

export interface TripAdvisorSearchResultItem {
  location: TripAdvisorSearchLocation;
  matched_value?: { language: string; value: string };
}

export interface TripAdvisorSearchResponse {
  data?: TripAdvisorSearchResultItem[];
  pagination?: TripAdvisorPageMetadata;
}

export interface TripAdvisorApiError {
  message: string;
  type?: string;
  code?: number;
}

// Internal normalized shape consumed by the mapper/repository.
export interface TripAdvisorRawReview {
  id: string;
  guestName: string;
  title?: string | null;
  reviewText: string;
  rating: number; // 1-5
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
