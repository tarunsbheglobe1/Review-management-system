// Expedia Lodging Supply GraphQL API — Reviews capability.
// Single endpoint: https://api.expediagroup.com/supply/lodging/graphql
// Auth: OAuth2 client_credentials (see expediaTokenAuth.ts), Bearer token.
//
// Field shapes below are confirmed via live GraphQL schema introspection
// against the real API (`__type(name: "Review") { fields { ... } }` etc.),
// not the partially-truncated docs excerpt — this is the ground truth.

// Defined here (rather than in expediaAuth.ts) so both expediaAuth.ts and
// expediaConfigRepository.ts can import it without a circular dependency.
export const EXPEDIA_GRAPHQL_ENDPOINT = "https://api.expediagroup.com/supply/lodging/graphql";

export interface ExpediaOAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number; // seconds
}

export interface ExpediaLocalizedString {
  value: string;
  locale: string;
}

export interface ExpediaIdNode {
  id: string;
  idSource: "EXPEDIA" | "SUPPLIER" | "VRBO";
}

export interface ExpediaRating {
  category: string; // e.g. "overall", "cleanliness" — exact enum values confirmed against live review data
  value: string; // numeric, returned as a string by the API
}

export interface ExpediaReviewGuest {
  firstName: string;
  lastName: string;
}

export interface ExpediaReviewReservation {
  checkInDate?: string | null;
  checkOutDate?: string | null;
  primaryGuest?: ExpediaReviewGuest | null;
  reservationIds: ExpediaIdNode[];
  status?: string | null;
}

export interface ExpediaOwnerResponse {
  body: ExpediaLocalizedString;
  createdDateTime: string;
  lastUpdatedDateTime: string;
  status: string;
}

export interface ExpediaRawReview {
  id: string;
  title?: ExpediaLocalizedString | null;
  body: ExpediaLocalizedString;
  createdDateTime: string;
  lastUpdatedDateTime: string;
  isEligibleForResponse: boolean;
  status: string;
  source?: string | null;
  starRatings: ExpediaRating[];
  reservation?: ExpediaReviewReservation | null;
  response?: ExpediaOwnerResponse | null;
}

export interface ExpediaReviewsConnection {
  totalCount: number;
  cursor: string | null;
  reviews: ExpediaRawReview[];
}

export interface ExpediaGraphQLError {
  message: string;
  extensions?: { classification?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface ExpediaGraphQLResponse<T> {
  data?: T;
  errors?: ExpediaGraphQLError[];
}

export interface ExpediaReviewsQueryData {
  property: { reviews: ExpediaReviewsConnection } | null;
}

export interface ExpediaSetReviewResponseData {
  setReviewResponse: ExpediaOwnerResponse;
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
