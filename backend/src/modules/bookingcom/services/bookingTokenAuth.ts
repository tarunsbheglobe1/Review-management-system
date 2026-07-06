import axios from "axios";
import { logger } from "../../../utils/logger";

const TOKEN_EXCHANGE_URL = "https://connectivity-authentication.booking.com/token-based-authentication/exchange";

// Refresh this long before actual expiry so a request never races an
// about-to-expire token, without needing per-request exchange calls.
const EXPIRY_BUFFER_MS = 2 * 60 * 1000;

// Booking.com allows 30 exchange calls/hour per machine account — under normal
// operation caching until near-expiry means ~1 exchange/hour anyway, but this
// floor protects against a tight 401-retry loop hammering the endpoint.
const MIN_REFRESH_INTERVAL_MS = 60 * 1000;

interface CachedToken {
  jwt: string;
  expiresAt: number;
  lastExchangeAt: number;
}

// Keyed by clientId — a single process may hold tokens for more than one
// machine account (platform default + per-hotel overrides).
const cache = new Map<string, CachedToken>();

async function exchange(clientId: string, clientSecret: string): Promise<CachedToken> {
  const { data } = await axios.post(
    TOKEN_EXCHANGE_URL,
    { grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret },
    { headers: { "Content-Type": "application/json" }, timeout: 15_000 },
  );

  if (!data?.jwt) {
    throw new Error("Booking.com token exchange response was malformed (expected `jwt`).");
  }

  const now = Date.now();
  const entry: CachedToken = {
    jwt: data.jwt as string,
    // Booking.com JWTs expire in 1 hour; we don't parse the token itself,
    // just trust the documented lifetime minus our safety buffer.
    expiresAt: now + 60 * 60 * 1000 - EXPIRY_BUFFER_MS,
    lastExchangeAt: now,
  };
  cache.set(clientId, entry);
  logger.info(`[bookingcom] Exchanged new token-based-auth JWT for client ${clientId.slice(0, 8)}…`);
  return entry;
}

// Returns a cached JWT if still fresh, otherwise exchanges for a new one.
export async function getJwt(clientId: string, clientSecret: string): Promise<string> {
  const cached = cache.get(clientId);
  if (cached && cached.expiresAt > Date.now()) return cached.jwt;
  const entry = await exchange(clientId, clientSecret);
  return entry.jwt;
}

// Used for the "401 → refresh once → retry" path. Guards against refreshing
// more than once per MIN_REFRESH_INTERVAL_MS so a bad retry loop can't blow
// through the 30/hour exchange limit.
export async function forceRefreshJwt(clientId: string, clientSecret: string): Promise<string> {
  const cached = cache.get(clientId);
  if (cached && Date.now() - cached.lastExchangeAt < MIN_REFRESH_INTERVAL_MS) {
    return cached.jwt;
  }
  const entry = await exchange(clientId, clientSecret);
  return entry.jwt;
}
