import axios, { AxiosError, AxiosInstance } from "axios";
import { ResolvedBookingAuth } from "../auth/bookingAuth";
import {
  BookingComReviewsResponse,
  BookingComSingleReviewResponse,
  BookingComPropertyScoreResponse,
  BookingComReplyResponse,
  BookingComIframeResponse,
} from "../entities/booking.entities";
import { logger } from "../../../utils/logger";

const REQUEST_TIMEOUT_MS = 20_000;

export class BookingApiError extends Error {
  code:
    | "AUTH_FAILED"
    | "INVALID_HOTEL_ID"
    | "TIMEOUT"
    | "NETWORK"
    | "RATE_LIMITED"
    | "API_UNAVAILABLE"
    | "MALFORMED_RESPONSE"
    | "API_REPORTED_ERROR"
    | "UNKNOWN";

  constructor(message: string, code: BookingApiError["code"]) {
    super(message);
    this.name = "BookingApiError";
    this.code = code;
  }
}

function classifyAxiosError(err: unknown): BookingApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new BookingApiError("Booking.com API request timed out.", "TIMEOUT");
    if (!e.response) return new BookingApiError(`Network error contacting Booking.com API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    if (status === 401 || status === 403) return new BookingApiError("Booking.com authentication failed — check machine account credentials.", "AUTH_FAILED");
    if (status === 404) return new BookingApiError("Booking Hotel ID or review not found.", "INVALID_HOTEL_ID");
    if (status === 429) return new BookingApiError("Booking.com API rate limit exceeded.", "RATE_LIMITED");
    if (status >= 500) return new BookingApiError("Booking.com API is currently unavailable.", "API_UNAVAILABLE");
    return new BookingApiError(`Booking.com API error (HTTP ${status}).`, "UNKNOWN");
  }
  if (err instanceof SyntaxError) return new BookingApiError("Malformed response from Booking.com API.", "MALFORMED_RESPONSE");
  return new BookingApiError(err instanceof Error ? err.message : "Unknown Booking.com API error.", "UNKNOWN");
}

// The API returns HTTP 200 with a populated `errors` array for some failure
// modes (e.g. invalid hotel id, malformed reply) — treat that as a failure too.
function assertNoApiErrors(errors: { code?: string; message?: string }[] | undefined): void {
  if (errors && errors.length > 0) {
    const message = errors.map((e) => e.message || e.code || JSON.stringify(e)).join("; ");
    throw new BookingApiError(`Booking.com API reported error(s): ${message}`, "API_REPORTED_ERROR");
  }
}

function client(auth: ResolvedBookingAuth): AxiosInstance {
  return axios.create({
    baseURL: auth.baseUrl,
    timeout: REQUEST_TIMEOUT_MS,
    headers: { Authorization: auth.authHeader, "Content-Type": "application/json", Accept: "application/json" },
  });
}

// GET /review-api/properties/{Hotel_ID}/reviews
export async function fetchReviews(
  auth: ResolvedBookingAuth,
  params: { from_date?: string; limit?: number } = {},
): Promise<BookingComReviewsResponse> {
  try {
    const res = await client(auth).get<BookingComReviewsResponse>(
      `/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews`,
      { params: { limit: 50, ...params } },
    );
    if (!res.data?.data || !Array.isArray(res.data.data.reviews)) {
      throw new BookingApiError("Booking.com reviews response was malformed (expected `data.reviews` array).", "MALFORMED_RESPONSE");
    }
    assertNoApiErrors(res.data.errors);
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] fetchReviews failed for hotel ${auth.bookingHotelId}: ${apiErr.message}`);
    throw apiErr;
  }
}

// Follows a `meta.next_page` URL verbatim (full URL returned by Booking.com).
export async function fetchNextPage(auth: ResolvedBookingAuth, nextPageUrl: string): Promise<BookingComReviewsResponse> {
  try {
    const res = await axios.get<BookingComReviewsResponse>(nextPageUrl, {
      timeout: REQUEST_TIMEOUT_MS,
      headers: { Authorization: auth.authHeader, Accept: "application/json" },
    });
    if (!res.data?.data || !Array.isArray(res.data.data.reviews)) {
      throw new BookingApiError("Booking.com paginated reviews response was malformed.", "MALFORMED_RESPONSE");
    }
    assertNoApiErrors(res.data.errors);
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] fetchNextPage failed for hotel ${auth.bookingHotelId}: ${apiErr.message}`);
    throw apiErr;
  }
}

// GET /review-api/properties/{Hotel_ID}/reviews/{Review_ID}
// (per official docs, single-review retrieval is nested under the property, not a flat /reviews/{id} route)
export async function fetchReview(auth: ResolvedBookingAuth, reviewId: string): Promise<BookingComSingleReviewResponse> {
  try {
    const res = await client(auth).get<BookingComSingleReviewResponse>(
      `/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews/${encodeURIComponent(reviewId)}`,
    );
    assertNoApiErrors(res.data.errors);
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] fetchReview(${reviewId}) failed: ${apiErr.message}`);
    throw apiErr;
  }
}

// GET /review-api/properties/{Hotel_ID}/score
export async function fetchPropertyScore(auth: ResolvedBookingAuth): Promise<BookingComPropertyScoreResponse> {
  try {
    const res = await client(auth).get<BookingComPropertyScoreResponse>(
      `/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/score`,
    );
    assertNoApiErrors(res.data.errors);
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] fetchPropertyScore failed for hotel ${auth.bookingHotelId}: ${apiErr.message}`);
    throw apiErr;
  }
}

// POST /review-api/properties/{Hotel_ID}/reviews/{Review_ID}
export async function submitReply(
  auth: ResolvedBookingAuth,
  reviewId: string,
  replyText: string,
): Promise<BookingComReplyResponse> {
  try {
    const res = await client(auth).post<BookingComReplyResponse>(
      `/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews/${encodeURIComponent(reviewId)}`,
      { reply: replyText },
    );
    assertNoApiErrors(res.data.errors);
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] submitReply failed for review ${reviewId}: ${apiErr.message}`);
    throw apiErr;
  }
}

// GET /review-api/properties/{Hotel_ID}/reviews_iframe
export async function fetchReviewIframe(auth: ResolvedBookingAuth): Promise<BookingComIframeResponse> {
  try {
    const res = await client(auth).get<BookingComIframeResponse>(
      `/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews_iframe`,
    );
    assertNoApiErrors(res.data.errors);
    if (!res.data?.data?.iframe_url) {
      throw new BookingApiError("Booking.com iframe response was malformed (missing `data.iframe_url`).", "MALFORMED_RESPONSE");
    }
    return res.data;
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    logger.warn(`[bookingcom] fetchReviewIframe failed for hotel ${auth.bookingHotelId}: ${apiErr.message}`);
    throw apiErr;
  }
}

export async function testConnection(auth: ResolvedBookingAuth): Promise<{ ok: boolean; message: string }> {
  try {
    await fetchPropertyScore(auth);
    return { ok: true, message: "Connection successful." };
  } catch (err) {
    const apiErr = err instanceof BookingApiError ? err : classifyAxiosError(err);
    return { ok: false, message: apiErr.message };
  }
}
