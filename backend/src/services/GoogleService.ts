/**
 * GoogleService.ts
 * ─────────────────────────────────────────────────────────────
 * Handles all Google API communication:
 *  • Google Places API  — fetch reviews via API key + Place ID (no OAuth)
 *  • Google Business Profile API — full OAuth, all reviews + reply posting
 *  • Token refresh logic
 *  • Review upsert to SQL Server via Prisma
 */

import axios from "axios";
import { prisma } from "../lib/prisma";
import { logger } from "../utils/logger";
import { AiService } from "./AiService";

// ─── Google API endpoints ─────────────────────────────────────────────────────
const PLACES_DETAILS_URL   = "https://maps.googleapis.com/maps/api/place/details/json";
const BUSINESS_API_BASE    = "https://mybusiness.googleapis.com/v4";
const ACCOUNT_MGMT_BASE    = "https://mybusinessaccountmanagement.googleapis.com/v1";
const BUSINESS_INFO_BASE   = "https://mybusinessbusinessinformation.googleapis.com/v1";
const GOOGLE_TOKEN_URL     = "https://oauth2.googleapis.com/token";
const OAUTH_AUTH_BASE      = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_SCOPES         = "https://www.googleapis.com/auth/business.manage";

// ─── Types ────────────────────────────────────────────────────────────────────

interface GoogleCredentials {
  apiKey:       string;
  clientId:     string;
  clientSecret: string;
  placeId:      string;
  accountId:    string;  // e.g. "accounts/123456789"
  locationId:   string;  // e.g. "locations/987654321"
}

interface BusinessReview {
  name:        string;  // e.g. "accounts/.../locations/.../reviews/abc"
  reviewId:    string;
  reviewer:    { displayName: string; profilePhotoUrl?: string };
  starRating:  "ONE" | "TWO" | "THREE" | "FOUR" | "FIVE";
  comment:     string;
  createTime:  string;
  updateTime:  string;
  reviewReply?: { comment: string; updateTime: string };
}

interface PlacesReview {
  author_name:       string;
  profile_photo_url?: string;
  rating:            number;
  text:              string;
  time:              number; // Unix timestamp
}

interface SyncResult {
  newReviews:     number;
  updatedReviews: number;
  totalSynced:    number;
  source:         "business_profile" | "places_api" | "none";
  error?:         string;
}

const STAR_TO_INT: Record<string, number> = {
  ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5,
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ratingToSentiment(rating: number): "POSITIVE" | "NEGATIVE" | "NEUTRAL" {
  if (rating >= 4) return "POSITIVE";
  if (rating <= 2) return "NEGATIVE";
  return "NEUTRAL";
}

// ─── GoogleService ────────────────────────────────────────────────────────────

export class GoogleService {

  // ── Credentials ─────────────────────────────────────────────────────────────

  /**
   * Read Google credentials, falling back to env vars.
   * - apiKey/clientId/clientSecret are platform-wide, set once by the Super Admin
   *   (GlobalSetting "google" section) — one Google Cloud OAuth app for the platform.
   * - placeId is per-tenant (each property has its own Google listing) — read
   *   from the Business record when a businessId is given.
   * - accountId/locationId (OAuth Business Profile connection) are per-tenant too,
   *   read from that tenant's own GoogleAuth row (see getValidAccessToken /
   *   saveDiscoveredCredentials) — each hotel connects its own Google account.
   */
  static async getCredentials(businessId?: string): Promise<GoogleCredentials> {
    const globalRow  = await prisma.globalSetting.findUnique({ where: { section: "google" } });
    const globalData = globalRow ? (JSON.parse(globalRow.data) as Record<string, string>) : {};

    let placeId    = "";
    let accountId  = "";
    let locationId = "";
    if (businessId) {
      const biz = await prisma.business.findUnique({ where: { id: businessId }, select: { placeId: true } });
      placeId = biz?.placeId ?? "";

      const auth = await prisma.googleAuth.findFirst({ where: { businessId } });
      accountId  = auth?.accountId  ?? "";
      locationId = auth?.locationId ?? "";
    }

    return {
      apiKey:       globalData.apiKey       || process.env.GOOGLE_API_KEY                || "",
      clientId:     globalData.clientId     || process.env.GOOGLE_CLIENT_ID              || "",
      clientSecret: globalData.clientSecret || process.env.GOOGLE_CLIENT_SECRET          || "",
      placeId:      placeId                 || process.env.GOOGLE_PLACE_ID               || "",
      accountId:    accountId               || process.env.GOOGLE_BUSINESS_ACCOUNT_ID    || "",
      locationId:   locationId              || process.env.GOOGLE_LOCATION_ID            || "",
    };
  }

  // ── OAuth ────────────────────────────────────────────────────────────────────

  /**
   * Generate the Google OAuth consent screen URL.
   * `state` should be a signed token carrying the initiating tenant's businessId
   * (see google.ts signOAuthState/verifyOAuthState) so the public /callback route
   * — which Google redirects to with no auth context — knows which tenant to
   * attribute the resulting connection to.
   */
  static async buildAuthUrl(redirectUri: string, state?: string): Promise<string | null> {
    const creds = await this.getCredentials();
    if (!creds.clientId) return null;

    const params = new URLSearchParams({
      client_id:     creds.clientId,
      redirect_uri:  redirectUri,
      response_type: "code",
      scope:         OAUTH_SCOPES,
      access_type:   "offline",
      prompt:        "consent",
      ...(state ? { state } : {}),
    });

    return `${OAUTH_AUTH_BASE}?${params.toString()}`;
  }

  /** Exchange an authorization code for access + refresh tokens */
  static async exchangeCode(code: string, redirectUri: string) {
    const creds = await this.getCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      throw new Error("Google OAuth credentials not configured. Add Client ID and Client Secret in Settings.");
    }

    const response = await axios.post(GOOGLE_TOKEN_URL, new URLSearchParams({
      code,
      client_id:     creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri:  redirectUri,
      grant_type:    "authorization_code",
    }).toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });

    return response.data as {
      access_token:  string;
      refresh_token: string;
      expires_in:    number;
      token_type:    string;
    };
  }

  /** Refresh an expired access token */
  static async refreshToken(refreshToken: string): Promise<{ access_token: string; expires_in: number }> {
    const creds = await this.getCredentials();
    if (!creds.clientId || !creds.clientSecret) {
      throw new Error("Google OAuth credentials not configured.");
    }

    const response = await axios.post(GOOGLE_TOKEN_URL, new URLSearchParams({
      grant_type:    "refresh_token",
      refresh_token: refreshToken,
      client_id:     creds.clientId,
      client_secret: creds.clientSecret,
    }).toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });

    return response.data;
  }

  /** Get a valid access token for this tenant's connected Google account, refreshing if expired */
  static async getValidAccessToken(businessId: string): Promise<string | null> {
    const auth = await prisma.googleAuth.findFirst({ where: { businessId } });
    if (!auth?.refreshToken) return null;

    const FIVE_MINUTES = 5 * 60 * 1000;
    const isExpired = !auth.expiresAt || auth.expiresAt.getTime() < Date.now() + FIVE_MINUTES;

    if (!isExpired && auth.accessToken) return auth.accessToken;

    try {
      const tokens    = await this.refreshToken(auth.refreshToken);
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);

      await prisma.googleAuth.update({
        where: { id: auth.id },
        data:  { accessToken: tokens.access_token, expiresAt },
      });

      return tokens.access_token;
    } catch (err) {
      logger.error("Token refresh failed:", err);
      return null;
    }
  }

  /** Enable mybusiness.googleapis.com via the Service Usage API using the user's OAuth token */
  // ── Account & Location Discovery ─────────────────────────────────────────────

  /** List all Google Business accounts for the authenticated user */
  static async fetchAccounts(accessToken: string): Promise<Array<{ name: string; accountName: string; type: string }>> {
    const { data } = await axios.get(`${ACCOUNT_MGMT_BASE}/accounts`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return (data.accounts ?? []) as Array<{ name: string; accountName: string; type: string }>;
  }

  /** List locations for a given account — tries new Info API first, falls back to legacy */
  static async fetchLocations(
    accountName: string,
    accessToken: string,
  ): Promise<Array<{ name: string; title?: string; locationName?: string; metadata?: { placeId?: string } }>> {
    // Try mybusinessbusinessinformation.googleapis.com (newer, requires GBP API approval)
    // Agency accounts can list hundreds of locations — must follow nextPageToken,
    // otherwise anything past the first 100 is silently invisible to discovery
    // (this is how a tenant's real listing got missed and a wrong fallback
    // location got saved instead).
    try {
      const all: Array<{ name: string; title?: string; locationName?: string; metadata?: { placeId?: string } }> = [];
      let pageToken: string | undefined;
      do {
        const { data } = await axios.get(`${BUSINESS_INFO_BASE}/${accountName}/locations`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          params: { pageSize: 100, readMask: "name,title,metadata", ...(pageToken ? { pageToken } : {}) },
        });
        if (data.locations?.length) all.push(...data.locations);
        pageToken = data.nextPageToken;
      } while (pageToken);
      if (all.length) {
        logger.info(`Fetched ${all.length} location(s) via Business Information API`);
        return all;
      }
    } catch (infoErr: unknown) {
      const msg = (infoErr as any)?.response?.data?.error?.message ?? String(infoErr);
      logger.warn(`Business Information API locations failed: ${msg} — trying legacy API`);
    }
    // Fallback to legacy mybusiness.googleapis.com/v4
    try {
      const all: Array<{ name: string; title?: string; locationName?: string }> = [];
      let pageToken: string | undefined;
      do {
        const { data } = await axios.get(`${BUSINESS_API_BASE}/${accountName}/locations`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          params: { pageSize: 100, ...(pageToken ? { pageToken } : {}) },
        });
        if (data.locations?.length) all.push(...data.locations);
        pageToken = data.nextPageToken;
      } while (pageToken);
      return all;
    } catch (legacyErr: unknown) {
      const msg = (legacyErr as any)?.response?.data?.error?.message ?? String(legacyErr);
      logger.warn(`Legacy Business API locations also failed: ${msg}`);
      return [];
    }
  }

  /** Fetch reviews via mybusinessinformation.googleapis.com (newer API, already enabled) */
  static async fetchReviewsViaInfoApi(
    locationName: string,
    accessToken: string,
  ): Promise<BusinessReview[]> {
    const allReviews: BusinessReview[] = [];
    let pageToken: string | undefined;
    do {
      const params: Record<string, string> = { pageSize: "50" };
      if (pageToken) params.pageToken = pageToken;
      const { data } = await axios.get(`${BUSINESS_INFO_BASE}/${locationName}/reviews`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        params,
      });
      allReviews.push(...(data.reviews || []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return allReviews;
  }

  /** Persist auto-discovered accountId and locationId to this tenant's GoogleAuth row */
  private static async saveDiscoveredCredentials(businessId: string, accountId: string, locationId: string): Promise<void> {
    const existing = await prisma.googleAuth.findFirst({ where: { businessId } });
    if (existing) {
      await prisma.googleAuth.update({ where: { id: existing.id }, data: { accountId, locationId } });
    } else {
      await prisma.googleAuth.create({ data: { businessId, accountId, locationId } });
    }
    logger.info(`Saved discovered credentials for business ${businessId} — accountId: ${accountId}, locationId: ${locationId}`);
  }

  // ── Business Profile API ──────────────────────────────────────────────────────

  /** Fetch ALL reviews from Google Business Profile API (paginated) */
  static async fetchBusinessReviews(
    accountId:   string,
    locationId:  string,
    accessToken: string,
  ): Promise<BusinessReview[]> {
    // Normalise: strip leading slash, ensure correct format
    const normAccount  = accountId.replace(/^\//, "");
    const normLocation = locationId.replace(/^\//, "");
    const name         = `${normAccount}/${normLocation}`;

    const allReviews: BusinessReview[] = [];
    let pageToken: string | undefined;

    do {
      const params: Record<string, string> = { pageSize: "50" };
      if (pageToken) params.pageToken = pageToken;

      const { data } = await axios.get(`${BUSINESS_API_BASE}/${name}/reviews`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        params,
      });

      allReviews.push(...(data.reviews || []));
      pageToken = data.nextPageToken;
    } while (pageToken);

    return allReviews;
  }

  /** Post a reply to Google Business Profile */
  static async postReplyToGoogle(businessId: string, reviewName: string, replyText: string): Promise<void> {
    const accessToken = await this.getValidAccessToken(businessId);
    if (!accessToken) throw new Error("Not authenticated with Google. Reconnect in Integrations.");

    await axios.put(
      `${BUSINESS_API_BASE}/${reviewName}/reply`,
      { comment: replyText },
      { headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" } },
    );
  }

  // ── Places API (fallback) ─────────────────────────────────────────────────────

  /**
   * Fetch reviews from Google Places API.
   * Calls twice (newest + most_relevant) and deduplicates to get up to 10 reviews.
   * Returns up to 5 per call — no OAuth required.
   */
  static async fetchPlacesReviews(placeId: string, apiKey: string): Promise<PlacesReview[]> {
    const fetchSort = async (sort: "newest" | "most_relevant"): Promise<PlacesReview[]> => {
      const { data } = await axios.get(PLACES_DETAILS_URL, {
        params: {
          place_id:     placeId,
          fields:       "name,rating,user_ratings_total,reviews",
          key:          apiKey,
          reviews_sort: sort,
        },
      });
      if (data.status !== "OK") {
        throw new Error(
          `Google Places API error: ${data.status}${data.error_message ? " — " + data.error_message : ""}`,
        );
      }
      return (data.result?.reviews ?? []) as PlacesReview[];
    };

    // Fetch both sort orders and deduplicate by author+time
    const [newest, relevant] = await Promise.all([
      fetchSort("newest"),
      fetchSort("most_relevant").catch(() => [] as PlacesReview[]),
    ]);

    const seen = new Set<string>();
    const merged: PlacesReview[] = [];
    for (const r of [...newest, ...relevant]) {
      const key = `${r.time}_${r.author_name}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(r);
      }
    }
    return merged;
  }

  // ── Upsert helpers ────────────────────────────────────────────────────────────

  private static async upsertBusinessReview(review: BusinessReview, businessId: string): Promise<"new" | "updated" | "unchanged"> {
    const rating        = STAR_TO_INT[review.starRating] ?? 3;
    const googleReviewId = review.name?.split("/").pop() || review.reviewId;
    const publishedAt   = new Date(review.createTime);
    const updatedAt     = new Date(review.updateTime);

    const existing = await prisma.review.findUnique({ where: { googleReviewId } });

    if (!existing) {
      const created = await prisma.review.create({
        data: {
          businessId,
          googleReviewId,
          reviewerName:     review.reviewer.displayName,
          reviewerPhotoUrl: review.reviewer.profilePhotoUrl ?? null,
          rating,
          text:             review.comment ?? "",
          sentiment:        ratingToSentiment(rating),
          sentimentScore:   rating / 5,
          publishedAt,
          isNew:            true,
          isSynced:         true,
          googleReviewUrl:  `https://search.google.com/local/reviews?placeid=${googleReviewId}`,
        },
      });

      // Notification for negative reviews
      if (rating <= 2) {
        await prisma.notification.create({
          data: {
            businessId,
            type:    "NEGATIVE_REVIEW",
            title:   `⚠️ New ${rating}-star review`,
            message: `${review.reviewer.displayName} left a ${rating}-star review that needs attention.`,
          },
        });
      }

      // Auto-generate AI reply suggestion in background (fire-and-forget)
      AiService.autoGenerateForReview(
        businessId,
        created.id,
        review.comment ?? "",
        rating,
        review.reviewer.displayName,
      ).catch(() => { /* swallowed — non-critical */ });

      return "new";
    }

    // Update only if review text changed or was updated
    if (existing.text !== (review.comment ?? "") || existing.updatedAt < updatedAt) {
      await prisma.review.update({
        where: { id: existing.id },
        data:  { text: review.comment ?? "", updatedAt: new Date() },
      });
      return "updated";
    }

    return "unchanged";
  }

  private static async upsertPlacesReview(review: PlacesReview, placeId: string, businessId: string): Promise<"new" | "unchanged"> {
    // Build a stable ID from place + author + time
    const googleReviewId = `places_${placeId}_${review.time}_${review.author_name.replace(/\W/g, "_").substring(0, 30)}`;
    const publishedAt    = new Date(review.time * 1000);

    const existing = await prisma.review.findUnique({ where: { googleReviewId } });
    if (existing) return "unchanged";

    await prisma.review.create({
      data: {
        businessId,
        googleReviewId,
        reviewerName:     review.author_name,
        reviewerPhotoUrl: review.profile_photo_url ?? null,
        rating:           review.rating,
        text:             review.text ?? "",
        sentiment:        ratingToSentiment(review.rating),
        sentimentScore:   review.rating / 5,
        publishedAt,
        isNew:            true,
        isSynced:         true,
      },
    });

    if (review.rating <= 2) {
      await prisma.notification.create({
        data: {
          businessId,
          type:    "NEGATIVE_REVIEW",
          title:   `⚠️ New ${review.rating}-star review`,
          message: `${review.author_name} left a ${review.rating}-star review that needs attention.`,
        },
      });
    }

    return "new";
  }

  // ── Main sync ──────────────────────────────────────────────────────────────────

  /**
   * Primary sync entry point — scoped to one tenant.
   * 1. Try Business Profile API (OAuth) — all reviews + reply data
   * 2. Fall back to Places API (API key + this tenant's Place ID) — up to ~10 reviews (dual sort)
   */
  static async syncReviews(businessId: string): Promise<SyncResult> {
    const creds = await this.getCredentials(businessId);

    // Validate we have at minimum an API key and Place ID
    if (!creds.apiKey && !creds.placeId) {
      return {
        newReviews: 0, updatedReviews: 0, totalSynced: 0,
        source: "none",
        error: "Google API Key and Place ID are required. Configure them in Settings first.",
      };
    }

    let newReviews     = 0;
    let updatedReviews = 0;
    let totalSynced    = 0;

    // ── Try Business Profile API ────────────────────────────────────────────────
    const accessToken = await this.getValidAccessToken(businessId);

    // Treat placeholder env-var values as "not configured"
    const isPlaceholder = (v: string) => !v || v.includes("your_") || v.includes("your-");
    if (isPlaceholder(creds.accountId))  creds.accountId  = "";
    if (isPlaceholder(creds.locationId)) creds.locationId = "";

    if (accessToken) {
      // Auto-discover accountId/locationId — but ONLY accept a location whose
      // Google metadata.placeId matches this tenant's configured Place ID. The
      // connected Google account may manage several (or unrelated) locations —
      // silently taking "the first one found" previously caused reviews to be
      // pulled from a completely different property than the tenant configured
      // (e.g. two unrelated tenants both got matched to the same random location
      // because that's what the connecting Google account happened to manage).
      if (!creds.accountId || !creds.locationId) {
        try {
          logger.info("accountId/locationId not configured — scanning accounts for a location matching this tenant's Place ID...");
          const accounts = await this.fetchAccounts(accessToken);

          let matched: { accountId: string; locationId: string } | null = null;
          for (const account of accounts) {
            const locations = await this.fetchLocations(account.name, accessToken);
            const match = creds.placeId ? locations.find(l => l.metadata?.placeId === creds.placeId) : undefined;
            if (match) {
              const parts = match.name.split("/");
              matched = { accountId: account.name, locationId: parts.slice(-2).join("/") };
              break;
            }
          }

          if (matched) {
            creds.accountId  = matched.accountId;
            creds.locationId = matched.locationId;
            await this.saveDiscoveredCredentials(businessId, creds.accountId, creds.locationId);
            logger.info(`Auto-discovered matching location: accountId=${creds.accountId}, locationId=${creds.locationId}`);
          } else {
            logger.warn(`Connected Google account has no location matching this tenant's Place ID (${creds.placeId || "not set"}) — falling back to Places API. Use Settings → Discover Account for details, or reconnect with the Google account that manages this property's listing.`);
          }
        } catch (discoverErr) {
          logger.warn("Auto-discovery of account/location failed:", String(discoverErr));
        }
      }
    }

    if (accessToken && creds.accountId && creds.locationId) {
      try {
        logger.info("Syncing via Google Business Profile API...");
        const reviews = await this.fetchBusinessReviews(creds.accountId, creds.locationId, accessToken);

        for (const review of reviews) {
          const result = await this.upsertBusinessReview(review, businessId);
          if (result === "new")      newReviews++;
          if (result === "updated")  updatedReviews++;
          totalSynced++;
        }

        logger.info(`Business Profile sync done: ${newReviews} new, ${updatedReviews} updated, ${totalSynced} total`);

        // Google's legacy Business Profile reviews endpoint has been known to return
        // HTTP 200 with an empty review list for accounts it silently restricts,
        // rather than an error — treating that as a final, successful sync would
        // permanently starve this tenant of the Places API fallback below. Only
        // trust Business Profile as authoritative when it actually returned something.
        if (totalSynced > 0) {
          return { newReviews, updatedReviews, totalSynced, source: "business_profile" };
        }
        logger.warn("Business Profile API returned 0 reviews — falling back to Places API in case this location's review access is restricted");
      } catch (err: unknown) {
        const axiosErr = (err as any)?.response;
        const errData  = axiosErr?.data?.error;
        const isServiceDisabled =
          axiosErr?.status === 403 &&
          (errData?.details ?? []).some((d: any) => d.reason === "SERVICE_DISABLED");

        if (isServiceDisabled && creds.locationId) {
          // Legacy mybusiness.googleapis.com is restricted — try newer Info API for reviews
          logger.info("mybusiness.googleapis.com disabled — trying Business Information API for reviews...");
          try {
            const reviews = await this.fetchReviewsViaInfoApi(creds.locationId, accessToken);
            for (const review of reviews) {
              const result = await this.upsertBusinessReview(review, businessId);
              if (result === "new")     newReviews++;
              if (result === "updated") updatedReviews++;
              totalSynced++;
            }
            if (totalSynced > 0) {
              logger.info(`Info API review sync done: ${newReviews} new, ${updatedReviews} updated, ${totalSynced} total`);
              return { newReviews, updatedReviews, totalSynced, source: "business_profile" };
            }
          } catch (infoErr: unknown) {
            const infoMsg = (infoErr as any)?.response?.data?.error?.message ?? String(infoErr);
            logger.warn(`Business Information API reviews also failed: ${infoMsg}`);
          }
        }

        const msg = axiosErr
          ? `HTTP ${axiosErr.status}: ${JSON.stringify(axiosErr.data)}`
          : err instanceof Error ? err.message : String(err);
        logger.warn(`Business Profile API failed, falling back to Places API: ${msg}`);
      }
    }

    // ── Fallback: Google Places API ─────────────────────────────────────────────
    if (creds.placeId && creds.apiKey) {
      try {
        logger.info("Syncing via Google Places API (fallback)...");
        const reviews = await this.fetchPlacesReviews(creds.placeId, creds.apiKey);

        for (const review of reviews) {
          const result = await this.upsertPlacesReview(review, creds.placeId, businessId);
          if (result === "new") newReviews++;
          totalSynced++;
        }

        logger.info(`Places API sync done: ${newReviews} new, ${totalSynced} total`);

        return {
          newReviews, updatedReviews, totalSynced, source: "places_api",
          error: totalSynced > 0
            ? `Synced ${totalSynced} reviews via Google Places API (max ~10 per sync). ` +
              "To access ALL reviews, request Business Profile API access at developers.google.com/my-business/content/prereqs"
            : undefined,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error("Places API sync failed:", msg);
        return { newReviews: 0, updatedReviews: 0, totalSynced: 0, source: "none", error: msg };
      }
    }

    return {
      newReviews: 0, updatedReviews: 0, totalSynced: 0, source: "none",
      error: "No valid Google credentials found. Add your API Key and Place ID in Settings.",
    };
  }
}
