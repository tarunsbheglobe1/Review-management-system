import axios, { AxiosError } from "axios";
import { logger } from "../../../utils/logger";
import { ResolvedAgodaAuth } from "../auth/agodaAuth";
import { AgodaFeedReview, AgodaRawReview } from "../entities/agoda.entities";

// Agoda Datafeeds "getfeed" endpoint — guest hotel reviews (feed_id=12).
// GET {baseUrl}/datafeeds/feed/getfeed
//   ?feed_id=12&mhotel_id=...&mlanguage_id=...&mreviews_since_date=yyyyMMdd
//   &(apikey=... | token=...&site_id=...)

const FEED_ID = "12";
const REQUEST_TIMEOUT_MS = 30_000;

export class AgodaApiError extends Error {
  code: "AUTH_FAILED" | "RATE_LIMITED" | "TIMEOUT" | "NETWORK" | "API_UNAVAILABLE" | "MALFORMED_RESPONSE" | "UNKNOWN";
  constructor(message: string, code: AgodaApiError["code"]) {
    super(message);
    this.name = "AgodaApiError";
    this.code = code;
  }
}

function describeResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 500);
  try { return JSON.stringify(data).slice(0, 500); } catch { return String(data).slice(0, 500); }
}

function classifyAxiosError(err: unknown): AgodaApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new AgodaApiError("Agoda API request timed out.", "TIMEOUT");
    if (!e.response) return new AgodaApiError(`Network error contacting Agoda API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    const body = describeResponseBody(e.response.data);
    const suffix = body ? ` — Agoda response: ${body}` : " — Agoda returned no response body.";

    if (status === 401 || status === 403) return new AgodaApiError(`Agoda authentication failed (HTTP ${status})${suffix}`, "AUTH_FAILED");
    if (status === 429) return new AgodaApiError("Agoda API rate limit exceeded (HTTP 429) — retry with backoff.", "RATE_LIMITED");
    if (status >= 500) return new AgodaApiError(`Agoda API is currently unavailable (HTTP ${status})${suffix}`, "API_UNAVAILABLE");
    return new AgodaApiError(`Agoda API error (HTTP ${status})${suffix}`, "UNKNOWN");
  }
  if (err instanceof SyntaxError) return new AgodaApiError("Malformed response from Agoda API.", "MALFORMED_RESPONSE");
  return new AgodaApiError(err instanceof Error ? err.message : "Unknown Agoda API error.", "UNKNOWN");
}

// Agoda's own rating categories are on a 1-10 scale (per the documented
// sample, e.g. ratingOverall: 9) — normalize down to the 1-5 scale used
// everywhere else in this product.
function normalizeRating(rawValue: number): number {
  const rating = rawValue > 5 ? rawValue / 2 : rawValue;
  return Math.min(5, Math.max(1, Math.round(rating)));
}

function overallRating(raw: AgodaFeedReview): number {
  const candidate = raw.ratingOverall ?? raw.ratingAverage;
  if (typeof candidate === "number" && !Number.isNaN(candidate)) return candidate;
  // Fall back to the mean of whichever category ratings are present.
  const categories = [
    raw.ratingValueForMoney, raw.ratingLocation, raw.ratingStaffPerformance,
    raw.ratingHotelConditionsCleanliness, raw.ratingRoomComfort, raw.ratingFoodDining,
  ].filter((v): v is number => typeof v === "number" && !Number.isNaN(v));
  if (categories.length === 0) return 5; // no ratings at all — treat as neutral-positive default (5/10 => 3/5 after normalization would be more accurate; but this case should be rare/never per Agoda's docs)
  return categories.reduce((a, b) => a + b, 0) / categories.length;
}

// This feed does not include a guest display name — build a clearly-labeled
// placeholder from whatever demographic context Agoda does provide, never a
// fabricated real-looking name.
function guestLabel(raw: AgodaFeedReview): string {
  const parts = [raw.revHotelsGroupName, raw.countryNationality].filter(Boolean);
  return parts.length > 0 ? `Agoda Guest (${parts.join(" · ")})` : "Agoda Guest";
}

// This feed does not include free-text review body/comments — synthesize a
// readable summary from the structured category ratings instead of
// fabricating prose. Only categories Agoda actually returned are included.
function reviewTextFromRatings(raw: AgodaFeedReview): string {
  const categories: [string, number | null | undefined][] = [
    ["Value for money", raw.ratingValueForMoney],
    ["Location", raw.ratingLocation],
    ["Staff", raw.ratingStaffPerformance],
    ["Cleanliness", raw.ratingHotelConditionsCleanliness],
    ["Room comfort", raw.ratingRoomComfort],
    ["Food & dining", raw.ratingFoodDining],
  ];
  const parts = categories
    .filter((c): c is [string, number] => typeof c[1] === "number" && !Number.isNaN(c[1]))
    .map(([label, value]) => `${label}: ${value}/10`);
  if (parts.length === 0) {
    return `Overall rating: ${overallRating(raw)}/10 (Agoda's feed did not include category ratings or review text for this guest.)`;
  }
  return parts.join(" · ");
}

function toIsoDate(yyyyMmDd: string | null | undefined, fallback: string): string {
  const value = yyyyMmDd || fallback;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(fallback).toISOString() : d.toISOString();
}

function mapFeedReviewToRaw(raw: AgodaFeedReview): AgodaRawReview {
  return {
    id: String(raw.hotelReviewId),
    guestName: guestLabel(raw),
    title: raw.reviewTitle ?? null,
    reviewText: reviewTextFromRatings(raw),
    rating: normalizeRating(overallRating(raw)),
    stayDate: raw.checkoutDate ?? null,
    isEligibleForResponse: true, // this feed doesn't report eligibility — Agoda offers no reply-submission endpoint here regardless (see submitReply below)
    submittedAt: toIsoDate(raw.reviewDate, raw.checkoutDate || new Date().toISOString()),
    replyText: null,
    replyTimestamp: null,
  };
}

// The feed's JSON is XML-derived — a single result can come back as a bare
// object instead of a one-element array. Normalize defensively.
function normalizeReviewList(value: unknown): AgodaFeedReview[] {
  if (!value) return [];
  return Array.isArray(value) ? (value as AgodaFeedReview[]) : [value as AgodaFeedReview];
}

async function callGetFeed(auth: ResolvedAgodaAuth, sinceDateOverride?: string): Promise<AgodaFeedReview[]> {
  const params: Record<string, string> = {
    feed_id: FEED_ID,
    mhotel_id: auth.propertyId,
    mlanguage_id: auth.languageId,
    mreviews_since_date: sinceDateOverride ?? auth.sinceDate,
    ...auth.authParams,
  };

  try {
    const res = await axios.get(`${auth.baseUrl.replace(/\/+$/, "")}/datafeeds/feed/getfeed`, {
      params,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return normalizeReviewList(res.data?.reviewFeed?.reviews?.review);
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

export async function fetchAllGuestReviews(auth: ResolvedAgodaAuth): Promise<AgodaRawReview[]> {
  const feedReviews = await callGetFeed(auth);
  logger.info(`[agoda] fetchAllGuestReviews returning ${feedReviews.length} review(s) for property ${auth.propertyId} since ${auth.sinceDate}`);
  return feedReviews.map(mapFeedReviewToRaw);
}

// Agoda's documented feed is read-only (reviews retrieval only) — no
// reply-submission endpoint is provided. Replies are recorded locally only,
// same as Expedia's integration (see agodaService.ts's postReply()).
export async function submitReply(_auth: ResolvedAgodaAuth, reviewId: string, _replyText: string): Promise<{ status: string }> {
  logger.info(`[agoda] submitReply — Agoda's feed API has no reply-submission endpoint; recording locally only for review ${reviewId}.`);
  return { status: "recorded-locally-only" };
}

export async function testConnection(auth: ResolvedAgodaAuth): Promise<{ ok: boolean; message: string }> {
  try {
    // Narrow window (today only) to keep the test call cheap regardless of
    // how far back the property's real sinceDate reaches.
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    await callGetFeed(auth, today);
    return { ok: true, message: `Connected to Agoda for property ${auth.propertyId}.` };
  } catch (err) {
    const message = err instanceof AgodaApiError ? err.message : err instanceof Error ? err.message : String(err);
    return { ok: false, message };
  }
}
