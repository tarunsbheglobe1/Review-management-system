import axios, { AxiosError } from "axios";
import { logger } from "../../../utils/logger";
import { ResolvedTripAdvisorAuth, ResolvedTripAdvisorGlobalAuth } from "../auth/tripadvisorAuth";
import {
  TripAdvisorFeedReview, TripAdvisorRawReview, TripAdvisorReviewsResponse,
  TripAdvisorSearchResponse, TripAdvisorSearchResultItem, TripAdvisorTranslation,
} from "../entities/tripadvisor.entities";

// TripAdvisor Terra API — GET /locations/{id}/reviews, GET /locations/search.
// Single, fixed host — auth is a static `X-API-KEY` header (confirmed via
// docs.terra.tripadvisor.com/docs/api-security), not a query param and not
// Bearer. Replaces the legacy Content API v1 this module originally
// targeted — that product is sunsetting 2026-08-31, and this account's key
// was always Terra-only, which is why every v1 call was rejected outright.
const BASE_URL = "https://terra.tripadvisor.com/api";
const REQUEST_TIMEOUT_MS = 20_000;
const PAGE_SIZE = 25; // Terra's Location Reviews endpoint rejects size > 25
const MAX_PAGES = 10; // hard cap so a runaway pagination loop can't hammer the API indefinitely

export class TripAdvisorApiError extends Error {
  code: "AUTH_FAILED" | "RATE_LIMITED" | "TIMEOUT" | "NETWORK" | "API_UNAVAILABLE" | "MALFORMED_RESPONSE" | "UNKNOWN";
  constructor(message: string, code: TripAdvisorApiError["code"]) {
    super(message);
    this.name = "TripAdvisorApiError";
    this.code = code;
  }
}

function describeResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 500);
  try { return JSON.stringify(data).slice(0, 500); } catch { return String(data).slice(0, 500); }
}

function classifyAxiosError(err: unknown): TripAdvisorApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new TripAdvisorApiError("TripAdvisor API request timed out.", "TIMEOUT");
    if (!e.response) return new TripAdvisorApiError(`Network error contacting TripAdvisor API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    const body = describeResponseBody(e.response.data);
    const suffix = body ? ` — TripAdvisor response: ${body}` : " — TripAdvisor returned no response body.";

    if (status === 401 || status === 403) return new TripAdvisorApiError(`TripAdvisor authentication failed (HTTP ${status})${suffix}`, "AUTH_FAILED");
    if (status === 429) return new TripAdvisorApiError("TripAdvisor API rate limit exceeded (HTTP 429) — retry with backoff.", "RATE_LIMITED");
    if (status >= 500) return new TripAdvisorApiError(`TripAdvisor API is currently unavailable (HTTP ${status})${suffix}`, "API_UNAVAILABLE");
    return new TripAdvisorApiError(`TripAdvisor API error (HTTP ${status})${suffix}`, "UNKNOWN");
  }
  if (err instanceof SyntaxError) return new TripAdvisorApiError("Malformed response from TripAdvisor API.", "MALFORMED_RESPONSE");
  return new TripAdvisorApiError(err instanceof Error ? err.message : "Unknown TripAdvisor API error.", "UNKNOWN");
}

function authHeaders(apiKey: string) {
  return { accept: "application/json", "X-API-KEY": apiKey };
}

// title/text/owner_response.text are all arrays of {language, value, primary}
// — pick the primary entry, falling back to the requested language, then
// the first entry present.
function pickTranslation(items: TripAdvisorTranslation[] | undefined, language: string): string | null {
  if (!items || items.length === 0) return null;
  return items.find((t) => t.primary)?.value
    ?? items.find((t) => t.language === language)?.value
    ?? items[0].value
    ?? null;
}

function mapFeedReviewToRaw(raw: TripAdvisorFeedReview, language: string): TripAdvisorRawReview {
  const ownerText = pickTranslation(raw.owner_response?.text, language);
  return {
    id: String(raw.id),
    guestName: raw.user?.username?.trim() || "TripAdvisor Guest",
    title: pickTranslation(raw.title, language),
    reviewText: pickTranslation(raw.text, language) ?? "",
    rating: Math.min(5, Math.max(1, Math.round(raw.rating))),
    stayDate: raw.travel_date ?? null,
    isEligibleForResponse: true, // not reported by this API; owner_response presence is what actually tracks reply state
    submittedAt: raw.publish_ts,
    replyText: ownerText,
    replyTimestamp: raw.owner_response?.publish_date ?? null,
  };
}

async function callGetLocationReviews(auth: ResolvedTripAdvisorAuth): Promise<TripAdvisorFeedReview[]> {
  const all: TripAdvisorFeedReview[] = [];
  let page = 1;

  try {
    for (;;) {
      const res = await axios.get<TripAdvisorReviewsResponse>(
        `${BASE_URL}/locations/${encodeURIComponent(auth.propertyId)}/reviews`,
        {
          params: {
            language: auth.language,
            sort_by: "MOST_RECENT",
            ...(auth.sinceDate ? { published_after_ts: auth.sinceDate } : {}),
            page,
            size: PAGE_SIZE,
          },
          headers: authHeaders(auth.apiKey),
          timeout: REQUEST_TIMEOUT_MS,
        },
      );
      const batch = res.data?.data ?? [];
      all.push(...batch);

      const pagination = res.data?.pagination;
      if (!pagination || page >= pagination.total_pages || page >= MAX_PAGES || batch.length === 0) break;
      page += 1;
    }
    return all;
  } catch (err) {
    throw classifyAxiosError(err);
  }
}

export async function fetchAllGuestReviews(auth: ResolvedTripAdvisorAuth): Promise<TripAdvisorRawReview[]> {
  const feedReviews = await callGetLocationReviews(auth);
  logger.info(`[tripadvisor] fetchAllGuestReviews returning ${feedReviews.length} review(s) for location ${auth.propertyId}${auth.sinceDate ? ` since ${auth.sinceDate}` : ""}`);
  return feedReviews.map((r) => mapFeedReviewToRaw(r, auth.language));
}

// TripAdvisor's Terra API has no reply-submission endpoint — replies are
// recorded locally only, same pattern as Agoda/Expedia's read-only integrations.
export async function submitReply(_auth: ResolvedTripAdvisorAuth, reviewId: string, _replyText: string): Promise<{ status: string }> {
  logger.info(`[tripadvisor] submitReply — TripAdvisor's Terra API has no reply-submission endpoint; recording locally only for review ${reviewId}.`);
  return { status: "recorded-locally-only" };
}

export async function testConnection(auth: ResolvedTripAdvisorAuth): Promise<{ ok: boolean; message: string }> {
  try {
    const reviews = await callGetLocationReviews(auth);
    return { ok: true, message: `Connected to TripAdvisor for location ${auth.propertyId} (${reviews.length} review(s) available).` };
  } catch (err) {
    const message = err instanceof TripAdvisorApiError ? err.message : err instanceof Error ? err.message : String(err);
    return { ok: false, message };
  }
}

// GET /locations/search — how an admin finds a location's numeric id before
// adding a property, rather than needing to already know it.
export async function searchLocations(
  auth: ResolvedTripAdvisorGlobalAuth,
  query: string,
  category?: string,
): Promise<TripAdvisorSearchResultItem[]> {
  try {
    // `locale` (optional) requires a full factual-locale code like "en-US",
    // not the short UGC-style codes ("en") this module's Global Settings
    // language field uses elsewhere — simplest to just omit it and let
    // Terra use its own default rather than mapping between the two formats.
    const res = await axios.get<TripAdvisorSearchResponse>(`${BASE_URL}/locations/search`, {
      params: { query, size: 10, ...(category ? { category } : {}) },
      headers: authHeaders(auth.apiKey),
      timeout: REQUEST_TIMEOUT_MS,
    });
    return res.data?.data ?? [];
  } catch (err) {
    throw classifyAxiosError(err);
  }
}
