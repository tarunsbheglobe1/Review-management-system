import axios, { AxiosError } from "axios";
import { ResolvedExpediaAuth, refreshAuthHeader } from "../auth/expediaAuth";
import {
  ExpediaGraphQLResponse, ExpediaReviewsQueryData, ExpediaSetReviewResponseData, ExpediaReviewsConnection,
} from "../entities/expedia.entities";
import { logger } from "../../../utils/logger";

const REQUEST_TIMEOUT_MS = 65_000; // Expedia: "if no response is returned within 65 seconds, the request has timed out"

export class ExpediaApiError extends Error {
  code:
    | "AUTH_FAILED"
    | "GRAPHQL_ERROR"
    | "TIMEOUT"
    | "NETWORK"
    | "RATE_LIMITED"
    | "API_UNAVAILABLE"
    | "MALFORMED_RESPONSE"
    | "UNKNOWN";

  constructor(message: string, code: ExpediaApiError["code"]) {
    super(message);
    this.name = "ExpediaApiError";
    this.code = code;
  }
}

function describeResponseBody(data: unknown): string {
  if (data == null) return "";
  if (typeof data === "string") return data.slice(0, 500);
  try {
    return JSON.stringify(data).slice(0, 500);
  } catch {
    return String(data).slice(0, 500);
  }
}

function classifyAxiosError(err: unknown): ExpediaApiError {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError;
    if (e.code === "ECONNABORTED") return new ExpediaApiError("Expedia API request timed out.", "TIMEOUT");
    if (!e.response) return new ExpediaApiError(`Network error contacting Expedia API: ${e.message}`, "NETWORK");

    const status = e.response.status;
    const body = describeResponseBody(e.response.data);
    const suffix = body ? ` — Expedia response: ${body}` : " — Expedia returned no response body.";

    if (status === 401 || status === 403) return new ExpediaApiError(`Expedia authentication failed (HTTP ${status})${suffix}`, "AUTH_FAILED");
    // 50 TPS request-based rate limit returns 429 with no body per Expedia's docs.
    if (status === 429) return new ExpediaApiError("Expedia API rate limit exceeded (HTTP 429, 50 requests/sec) — retry with backoff.", "RATE_LIMITED");
    if (status >= 500) return new ExpediaApiError(`Expedia API is currently unavailable (HTTP ${status})${suffix}`, "API_UNAVAILABLE");
    return new ExpediaApiError(`Expedia API error (HTTP ${status})${suffix}`, "UNKNOWN");
  }
  if (err instanceof SyntaxError) return new ExpediaApiError("Malformed response from Expedia API.", "MALFORMED_RESPONSE");
  return new ExpediaApiError(err instanceof Error ? err.message : "Unknown Expedia API error.", "UNKNOWN");
}

// GraphQL execution errors come back as HTTP 200 with a populated `errors`
// array (auth failures, validation failures, and operation-based rate limits
// are all reported this way per Expedia's docs) — a 200 status alone doesn't
// mean success.
function assertNoGraphQLErrors(errors: ExpediaGraphQLResponse<unknown>["errors"]): void {
  if (errors && errors.length > 0) {
    const message = errors.map((e) => e.message || JSON.stringify(e)).join("; ");
    const isAuth = errors.some((e) => String(e.extensions?.classification ?? "").toUpperCase().includes("UNAUTHENTICATED"));
    if (isAuth) throw new ExpediaApiError(`Expedia GraphQL authentication error: ${message}`, "AUTH_FAILED");
    throw new ExpediaApiError(`Expedia API reported error(s): ${message}`, "GRAPHQL_ERROR");
  }
}

// Retries once with a refreshed access token on a 401/auth-classified error —
// mirrors bookingApiClient.ts's withAuthRetry for the same reason (a cached
// token can go stale early even though we refresh proactively before expiry).
async function withAuthRetry<T>(auth: ResolvedExpediaAuth, run: (authHeader: string) => Promise<T>): Promise<T> {
  try {
    return await run(auth.authHeader);
  } catch (err) {
    const isAuthErr = (axios.isAxiosError(err) && (err.response?.status === 401 || err.response?.status === 403))
      || (err instanceof ExpediaApiError && err.code === "AUTH_FAILED");
    if (isAuthErr) {
      logger.info(`[expedia] Auth error for property ${auth.propertyId} — refreshing token and retrying once`);
      const freshHeader = await refreshAuthHeader(auth.refreshable);
      return await run(freshHeader);
    }
    throw err;
  }
}

async function graphqlRequest<T>(auth: ResolvedExpediaAuth, authHeader: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await axios.post<ExpediaGraphQLResponse<T>>(
    auth.endpoint,
    { query, variables },
    {
      timeout: REQUEST_TIMEOUT_MS,
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
        Accept: "application/graphql-response+json",
      },
    },
  );
  assertNoGraphQLErrors(res.data.errors);
  if (res.data.data === undefined) {
    throw new ExpediaApiError("Expedia GraphQL response had no `data` and no `errors`.", "MALFORMED_RESPONSE");
  }
  return res.data.data;
}

// Field shapes confirmed via live GraphQL schema introspection against the
// real API — the docs excerpt was truncated and didn't show the full list.
const REVIEW_FIELDS = `
  id
  title { value locale }
  body { value locale }
  createdDateTime
  lastUpdatedDateTime
  isEligibleForResponse
  status
  source
  starRatings { category value }
  reservation {
    checkInDate
    checkOutDate
    reservationIds { id idSource }
    primaryGuest { firstName lastName }
  }
  response { createdDateTime status body { value locale } }
`;

// Property.reviews takes `after` (not `cursor`) as its pagination argument —
// the response's own `cursor` field is what gets passed back as `after` on
// the next call.
const REVIEWS_QUERY = `
  query GuestReviews($propertyId: String!, $pageSize: Int!, $after: String) {
    property(id: $propertyId, idSource: EXPEDIA) {
      reviews(pageSize: $pageSize, after: $after) {
        totalCount
        cursor
        reviews { ${REVIEW_FIELDS} }
      }
    }
  }
`;

// Fetches every review for a property, following the connection's `cursor`
// until exhausted (up to 100 reviews/page per Expedia's documented limit).
export async function fetchAllGuestReviews(auth: ResolvedExpediaAuth): Promise<ExpediaReviewsConnection["reviews"]> {
  const all: ExpediaReviewsConnection["reviews"] = [];
  let after: string | null = null;

  try {
    do {
      const data: ExpediaReviewsQueryData = await withAuthRetry(auth, (authHeader) =>
        graphqlRequest<ExpediaReviewsQueryData>(auth, authHeader, REVIEWS_QUERY, { propertyId: auth.propertyId, pageSize: 100, after }),
      );
      const connection = data.property?.reviews;
      if (!connection) {
        throw new ExpediaApiError(`Expedia property ${auth.propertyId} was not found (idSource EXPEDIA).`, "MALFORMED_RESPONSE");
      }
      all.push(...connection.reviews);
      after = connection.cursor;
    } while (after);
    return all;
  } catch (err) {
    const apiErr = err instanceof ExpediaApiError ? err : classifyAxiosError(err);
    logger.warn(`[expedia] fetchAllGuestReviews failed for property ${auth.propertyId}: ${apiErr.message}`);
    throw apiErr;
  }
}

// setReviewResponse takes propertyId/reviewId as ID! and body as
// InputLocalizedString! ({ value, locale }) — confirmed via introspection.
const SET_REVIEW_RESPONSE_MUTATION = `
  mutation SetReviewResponse($propertyId: ID!, $reviewId: ID!, $value: String!, $locale: String!) {
    setReviewResponse(
      propertyId: $propertyId
      propertyIdSource: EXPEDIA
      reviewId: $reviewId
      body: { value: $value, locale: $locale }
    ) {
      createdDateTime
      status
      body { value locale }
    }
  }
`;

export async function submitReply(
  auth: ResolvedExpediaAuth,
  reviewId: string,
  replyText: string,
  locale = "en-US",
): Promise<ExpediaSetReviewResponseData["setReviewResponse"]> {
  try {
    const data = await withAuthRetry(auth, (authHeader) =>
      graphqlRequest<ExpediaSetReviewResponseData>(auth, authHeader, SET_REVIEW_RESPONSE_MUTATION, {
        propertyId: auth.propertyId, reviewId, value: replyText, locale,
      }),
    );
    return data.setReviewResponse;
  } catch (err) {
    const apiErr = err instanceof ExpediaApiError ? err : classifyAxiosError(err);
    logger.warn(`[expedia] submitReply failed for review ${reviewId}: ${apiErr.message}`);
    throw apiErr;
  }
}

export async function testConnection(auth: ResolvedExpediaAuth): Promise<{ ok: boolean; message: string }> {
  try {
    const data = await withAuthRetry(auth, (authHeader) =>
      graphqlRequest<ExpediaReviewsQueryData>(auth, authHeader, REVIEWS_QUERY, { propertyId: auth.propertyId, pageSize: 1, after: null }),
    );
    if (!data.property) {
      return { ok: false, message: `Expedia property ${auth.propertyId} was not found (idSource EXPEDIA) — verify the Property ID.` };
    }
    return { ok: true, message: `Connection successful — ${data.property.reviews.totalCount} review(s) available.` };
  } catch (err) {
    const apiErr = err instanceof ExpediaApiError ? err : classifyAxiosError(err);
    return { ok: false, message: apiErr.message };
  }
}
