import axios, { AxiosError } from "axios";
import { ResolvedBookingAuth, refreshAuthHeader } from "../auth/bookingAuth";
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

// Booking.com's actual response body (their `errors`/`warnings` array, or raw
// text for non-JSON error pages) is often the only way to tell "wrong password"
// apart from "right password, wrong property, IP not allowlisted, etc." — the
// generic HTTP status alone isn't enough to act on, so it's appended to every
// classified message instead of being swallowed.
function describeResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 500);
  try {
    return JSON.stringify(data).slice(0, 500);
  } catch {
    return String(data).slice(0, 500);
  }
}

function classifyAxiosError(err: unknown): BookingApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new BookingApiError("Booking.com API request timed out.", "TIMEOUT");
    if (!e.response) return new BookingApiError(`Network error contacting Booking.com API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    const body   = describeResponseBody(e.response.data);
    const suffix = body ? ` — Booking.com response: ${body}` : " — Booking.com returned no response body.";

    if (status === 401 || status === 403) return new BookingApiError(`Booking.com authentication failed (HTTP ${status})${suffix}`, "AUTH_FAILED");
    if (status === 404) return new BookingApiError(`Booking Hotel ID or review not found (HTTP 404)${suffix}`, "INVALID_HOTEL_ID");
    if (status === 429) return new BookingApiError(`Booking.com API rate limit exceeded (HTTP 429)${suffix}`, "RATE_LIMITED");
    if (status >= 500) return new BookingApiError(`Booking.com API is currently unavailable (HTTP ${status})${suffix}`, "API_UNAVAILABLE");
    return new BookingApiError(`Booking.com API error (HTTP ${status})${suffix}`, "UNKNOWN");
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

// Runs `run` with the current auth header; if this is token-based (Bearer)
// auth and Booking.com returns a 401, refreshes the JWT once and retries —
// a cached token can go stale early (clock skew, out-of-band revocation)
// even though we refresh proactively before its known expiry.
async function withAuthRetry<T>(auth: ResolvedBookingAuth, run: (authHeader: string) => Promise<T>): Promise<T> {
  try {
    return await run(auth.authHeader);
  } catch (err) {
    if (auth.refreshable && axios.isAxiosError(err) && err.response?.status === 401) {
      logger.info(`[bookingcom] 401 for hotel ${auth.bookingHotelId} with token-based auth — refreshing JWT and retrying once`);
      const freshHeader = await refreshAuthHeader(auth.refreshable);
      return await run(freshHeader);
    }
    throw err;
  }
}

// GET /review-api/properties/{Hotel_ID}/reviews
export async function fetchReviews(
  auth: ResolvedBookingAuth,
  params: { from_date?: string; limit?: number } = {},
): Promise<BookingComReviewsResponse> {
  try {
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.get<BookingComReviewsResponse>(
        `${auth.baseUrl}/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews`,
        { params: { limit: 50, ...params }, timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: authHeader, Accept: "application/json" } },
      ),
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
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.get<BookingComReviewsResponse>(nextPageUrl, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: { Authorization: authHeader, Accept: "application/json" },
      }),
    );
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
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.get<BookingComSingleReviewResponse>(
        `${auth.baseUrl}/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews/${encodeURIComponent(reviewId)}`,
        { timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: authHeader, Accept: "application/json" } },
      ),
    );
    assertNoApiErrors(res.data.errors);
    // This endpoint names the reply field `response`, not `reply` like the list
    // endpoint — normalize so mapper.ts's raw.reply reads work for both.
    if (res.data.data && !res.data.data.reply && res.data.data.response) {
      res.data.data.reply = res.data.data.response;
    }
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
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.get<BookingComPropertyScoreResponse>(
        `${auth.baseUrl}/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/score`,
        { timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: authHeader, Accept: "application/json" } },
      ),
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
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.post<BookingComReplyResponse>(
        `${auth.baseUrl}/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews/${encodeURIComponent(reviewId)}`,
        { reply: replyText },
        { timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: authHeader, "Content-Type": "application/json", Accept: "application/json" } },
      ),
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
    const res = await withAuthRetry(auth, (authHeader) =>
      axios.get<BookingComIframeResponse>(
        `${auth.baseUrl}/review-api/properties/${encodeURIComponent(auth.bookingHotelId)}/reviews_iframe`,
        { timeout: REQUEST_TIMEOUT_MS, headers: { Authorization: authHeader, Accept: "application/json" } },
      ),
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
