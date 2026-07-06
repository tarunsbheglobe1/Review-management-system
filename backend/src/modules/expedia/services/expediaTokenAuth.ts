import axios from "axios";
import { logger } from "../../../utils/logger";
import { ExpediaOAuthTokenResponse } from "../entities/expedia.entities";

const TOKEN_URL = "https://api.expediagroup.com/identity/oauth2/v3/token";

// Refresh proactively before actual expiry — "retrieve a new token several
// seconds before it expires to avoid any service disruption" per Expedia's
// own guidance.
const EXPIRY_BUFFER_MS = 30 * 1000;

// Expedia: "we support up to 100 token requests every five minutes; do not
// fetch new tokens for each request unless the requests are always more than
// 30 minutes apart." This floor protects against a tight retry loop.
const MIN_REFRESH_INTERVAL_MS = 60 * 1000;

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  lastFetchAt: number;
}

// Keyed by username (client id) — a single process may hold tokens for more
// than one Expedia machine account if multiple are ever configured.
const cache = new Map<string, CachedToken>();

async function fetchToken(username: string, password: string): Promise<CachedToken> {
  const basic = Buffer.from(`${username}:${password}`).toString("base64");
  const { data } = await axios.post<ExpediaOAuthTokenResponse>(
    TOKEN_URL,
    "grant_type=client_credentials",
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${basic}`,
      },
      timeout: 15_000,
    },
  );

  if (!data?.access_token) {
    throw new Error("Expedia OAuth2 token response was malformed (expected `access_token`).");
  }

  const now = Date.now();
  const entry: CachedToken = {
    accessToken: data.access_token,
    expiresAt: now + data.expires_in * 1000 - EXPIRY_BUFFER_MS,
    lastFetchAt: now,
  };
  cache.set(username, entry);
  logger.info(`[expedia] Fetched new OAuth2 access token for client ${username.slice(0, 6)}…`);
  return entry;
}

// Returns a cached access token if still fresh, otherwise requests a new one.
export async function getAccessToken(username: string, password: string): Promise<string> {
  const cached = cache.get(username);
  if (cached && cached.expiresAt > Date.now()) return cached.accessToken;
  const entry = await fetchToken(username, password);
  return entry.accessToken;
}

// Used for the "401 → refresh once → retry" path. Guards against refreshing
// more than once per MIN_REFRESH_INTERVAL_MS so a bad retry loop can't blow
// through the 100-requests/5-minutes limit.
export async function forceRefreshToken(username: string, password: string): Promise<string> {
  const cached = cache.get(username);
  if (cached && Date.now() - cached.lastFetchAt < MIN_REFRESH_INTERVAL_MS) {
    return cached.accessToken;
  }
  const entry = await fetchToken(username, password);
  return entry.accessToken;
}
