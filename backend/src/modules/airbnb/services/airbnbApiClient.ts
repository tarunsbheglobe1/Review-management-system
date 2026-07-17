import axios, { AxiosError } from "axios";
import { logger } from "../../../utils/logger";
import { ResolvedAirbnbAuth } from "../auth/airbnbAuth";
import { AirbnbListingReviewsResponse, AirbnbRatingStatsResponse, AirbnbRawApiReview, AirbnbRawReview } from "../entities/airbnb.entities";

// Airbnb Partner Reviews API:
//   GET  {baseUrl}/listing_reviews?listing_id=...&reviewer_role=guest&_limit=&_cursor=
//   GET  {baseUrl}/listing_reviews/{review_id}
//   PUT  {baseUrl}/listing_reviews/{review_id}
// Auth: header X-Airbnb-OAuth-Token (the listing owner's own token — see auth/airbnbAuth.ts).

const REQUEST_TIMEOUT_MS = 30_000;
const PAGE_LIMIT = 50;

export class AirbnbApiError extends Error {
  code: "AUTH_FAILED" | "RATE_LIMITED" | "TIMEOUT" | "NETWORK" | "API_UNAVAILABLE" | "MALFORMED_RESPONSE" | "UNKNOWN";
  constructor(message: string, code: AirbnbApiError["code"]) {
    super(message);
    this.name = "AirbnbApiError";
    this.code = code;
  }
}

function describeResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 500);
  try { return JSON.stringify(data).slice(0, 500); } catch { return String(data).slice(0, 500); }
}

function classifyAxiosError(err: unknown): AirbnbApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new AirbnbApiError("Airbnb API request timed out.", "TIMEOUT");
    if (!e.response) return new AirbnbApiError(`Network error contacting Airbnb API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    const body = describeResponseBody(e.response.data);
    const suffix = body ? ` — Airbnb response: ${body}` : " — Airbnb returned no response body.";

    if (status === 401 || status === 403) return new AirbnbApiError(`Airbnb authentication failed (HTTP ${status}) — check the listing owner's OAuth token${suffix}`, "AUTH_FAILED");
    if (status === 429) return new AirbnbApiError("Airbnb API rate limit exceeded (HTTP 429) — retry with backoff.", "RATE_LIMITED");
    if (status >= 500) return new AirbnbApiError(`Airbnb API is currently unavailable (HTTP ${status})${suffix}`, "API_UNAVAILABLE");
    return new AirbnbApiError(`Airbnb API error (HTTP ${status})${suffix}`, "UNKNOWN");
  }
  if (err instanceof SyntaxError) return new AirbnbApiError("Malformed response from Airbnb API.", "MALFORMED_RESPONSE");
  return new AirbnbApiError(err instanceof Error ? err.message : "Unknown Airbnb API error.", "UNKNOWN");
}

function headers(auth: ResolvedAirbnbAuth) {
  return { "X-Airbnb-OAuth-Token": auth.oauthToken, "Content-Type": "application/json" };
}

// Rating is only documented per-category (1-5 each, e.g. accuracy,
// cleanliness, checkin, communication, location, value for guest-to-Host
// reviews) — no single top-level "rating" field is documented on the review
// resource itself, so an overall 1-5 is derived by averaging whatever
// category_ratings are present. Native 1-5 scale already — no conversion.
function overallRating(raw: AirbnbRawApiReview): number {
  const ratings = (raw.category_ratings ?? [])
    .map((c) => c.rating)
    .filter((r): r is number => typeof r === "number" && !Number.isNaN(r));
  if (ratings.length === 0) return 5; // no category ratings present — treat as neutral-positive default
  const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  return Math.min(5, Math.max(1, Math.round(avg)));
}

// Reviewer identity field name is unconfirmed from the docs excerpt (see
// entities/airbnb.entities.ts) — try the plausible shapes defensively
// instead of committing to one that may not match the real payload.
function guestName(raw: AirbnbRawApiReview): string {
  return raw.reviewer?.name || raw.reviewer?.first_name || raw.reviewer_name || "Airbnb Guest";
}

function submittedAtIso(raw: AirbnbRawApiReview): string {
  const value = raw.submitted_at || raw.created_at;
  if (!value) return new Date().toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function mapApiReviewToRaw(raw: AirbnbRawApiReview): AirbnbRawReview {
  return {
    id: raw.id,
    guestName: guestName(raw),
    reviewText: raw.public_review ?? "",
    privateFeedback: raw.private_feedback ?? null,
    rating: overallRating(raw),
    isRecommended: raw.is_reviewee_recommended ?? null,
    // Airbnb only allows a response while the guest's review is public and
    // no response has been posted yet ("only one response is allowed per
    // review, and the guest's review must be public") — a missing
    // public_review is the one signal available here to withhold eligibility;
    // "already replied" is separately tracked via isReplied downstream.
    isEligibleForResponse: !!raw.public_review,
    submittedAt: submittedAtIso(raw),
    replyText: raw.reviewee_response ?? null,
    replyTimestamp: raw.reviewee_response ? submittedAtIso(raw) : null,
  };
}

async function callListingReviews(auth: ResolvedAirbnbAuth, cursor?: string): Promise<AirbnbListingReviewsResponse> {
  try {
    const res = await axios.get<AirbnbListingReviewsResponse>(`${auth.baseUrl}/listing_reviews`, {
      headers: headers(auth),
      params: {
        listing_id: auth.propertyId,
        reviewer_role: "guest",
        _limit: PAGE_LIMIT,
        ...(cursor ? { _cursor: cursor } : {}),
      },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return res.data ?? {};
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

export async function fetchAllGuestReviews(auth: ResolvedAirbnbAuth): Promise<AirbnbRawReview[]> {
  const all: AirbnbRawApiReview[] = [];
  let cursor: string | undefined;

  do {
    const page = await callListingReviews(auth, cursor);
    all.push(...(page.listing_reviews ?? []));
    cursor = page.metadata?.cursors?.next ?? undefined;
  } while (cursor);

  logger.info(`[airbnb] fetchAllGuestReviews returning ${all.length} review(s) for listing ${auth.propertyId}`);
  return all.map(mapApiReviewToRaw);
}

// Responding to a guest review — Airbnb's docs describe this as a distinct
// capability from writing a new Host-to-guest review ("Hosts can also
// respond to a guest review... only one response is allowed per review, and
// the guest's review must be public"). The documented response field is
// reviewee_response; sent alone here since a *response* to an existing
// guest review shouldn't require re-submitting category_ratings about the
// guest (those apply to the Host's own outgoing review of the guest, a
// separate, unsupported-by-this-app flow). If Airbnb's API actually
// requires the full write payload for this call, it will reject with a real
// 400 that surfaces honestly via AirbnbApiError rather than being masked.
export async function submitReply(auth: ResolvedAirbnbAuth, reviewId: string, replyText: string): Promise<{ status: string }> {
  try {
    await axios.put(
      `${auth.baseUrl}/listing_reviews/${encodeURIComponent(reviewId)}`,
      { reviewee_response: replyText },
      { headers: headers(auth), timeout: REQUEST_TIMEOUT_MS },
    );
    return { status: "posted" };
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

export async function testConnection(auth: ResolvedAirbnbAuth): Promise<{ ok: boolean; message: string }> {
  try {
    await callListingReviews(auth);
    return { ok: true, message: `Connected to Airbnb for listing ${auth.propertyId}.` };
  } catch (err) {
    const message = err instanceof AirbnbApiError ? err.message : err instanceof Error ? err.message : String(err);
    return { ok: false, message };
  }
}

// Airbnb's "Get Reviews" feature certification, test case 1: GET
// listing_reviews with reviewer_role=host&include_hidden=true — the Host's
// own reviews (of guests), distinct from the reviewer_role=guest calls this
// module normally makes to display/reply to guest reviews. Raw response
// returned as-is (not mapped into AirbnbRawReview) since this call exists
// only to demonstrate/verify the cert requirement, not to feed the app.
export async function fetchHostReviewsRaw(auth: ResolvedAirbnbAuth): Promise<AirbnbListingReviewsResponse> {
  try {
    const res = await axios.get<AirbnbListingReviewsResponse>(`${auth.baseUrl}/listing_reviews`, {
      headers: headers(auth),
      params: { reviewer_role: "host", include_hidden: true },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return res.data ?? {};
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

// Certification test case 2: GET rating_stats?listing_id=...
export async function fetchRatingStatsRaw(auth: ResolvedAirbnbAuth): Promise<AirbnbRatingStatsResponse> {
  try {
    const res = await axios.get<AirbnbRatingStatsResponse>(`${auth.baseUrl}/rating_stats`, {
      headers: headers(auth),
      params: { listing_id: auth.propertyId },
      timeout: REQUEST_TIMEOUT_MS,
    });
    return res.data ?? {};
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

export interface CertificationCheckResult {
  getReviews: { ok: boolean; message: string; sample?: unknown };
  ratingStats: { ok: boolean; message: string; sample?: unknown };
}

// Runs both Reviews API certification test cases back-to-back and reports
// pass/fail per Airbnb's stated verification criteria ("verify that the API
// response contains the review object" / "...the rating stats object").
export async function runCertificationCheck(auth: ResolvedAirbnbAuth): Promise<CertificationCheckResult> {
  const getReviews = await (async () => {
    try {
      const res = await fetchHostReviewsRaw(auth);
      const reviews = res.listing_reviews ?? [];
      return reviews.length > 0
        ? { ok: true, message: `Response contained ${reviews.length} host review object(s).`, sample: reviews[0] }
        : { ok: false, message: "Call succeeded (HTTP 200) but the response contained no review objects — Airbnb's test case requires at least one to verify against.", sample: res };
    } catch (err) {
      const message = err instanceof AirbnbApiError ? err.message : err instanceof Error ? err.message : String(err);
      return { ok: false, message };
    }
  })();

  const ratingStats = await (async () => {
    try {
      const res = await fetchRatingStatsRaw(auth);
      const stats = res.rating_stats ?? [];
      return stats.length > 0
        ? { ok: true, message: `Response contained a rating_stats object.`, sample: stats[0] }
        : { ok: false, message: "Call succeeded (HTTP 200) but the response contained no rating_stats objects.", sample: res };
    } catch (err) {
      const message = err instanceof AirbnbApiError ? err.message : err instanceof Error ? err.message : String(err);
      return { ok: false, message };
    }
  })();

  return { getReviews, ratingStats };
}
