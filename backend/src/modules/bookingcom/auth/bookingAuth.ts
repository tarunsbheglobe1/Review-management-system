import { prisma } from "../../../lib/prisma";
import { decrypt, decryptCredentials } from "../utils/encryption";
import * as configRepo from "../repositories/bookingConfigRepository";
import { getJwt, forceRefreshJwt } from "../services/bookingTokenAuth";

export class BookingAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingAuthError";
  }
}

export interface ResolvedBookingAuth {
  baseUrl: string;
  authHeader: string;
  bookingHotelId: string;
  // Present only for token-based (Bearer) auth — lets callers force a fresh
  // JWT and rebuild the header once on a 401, without re-reading the DB.
  refreshable?: { clientId: string; clientSecret: string };
}

interface GlobalBookingSettings {
  credentialsEncrypted?: string;  // Basic-auth machine account (username+password)
  clientId?: string;               // Token-based machine account (Connectivity Portal)
  clientSecretEncrypted?: string;
}

async function getGlobalBookingSettings(): Promise<GlobalBookingSettings> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "bookingcom" } });
  if (!row) return {};
  return JSON.parse(row.data) as GlobalBookingSettings;
}

async function buildAuthHeader(
  config: NonNullable<Awaited<ReturnType<typeof configRepo.findByHotel>>>,
): Promise<{ authHeader: string; refreshable?: ResolvedBookingAuth["refreshable"] }> {
  // Per-hotel Basic-auth override takes priority over any platform default,
  // token-based or not — a hotel with its own machine account should never
  // silently fall back to the platform's.
  if (config.credentialsEncrypted) {
    const { username, password } = decryptCredentials(config.credentialsEncrypted);
    if (username && password) {
      return { authHeader: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}` };
    }
  }

  const globalSettings = await getGlobalBookingSettings();

  // Prefer token-based auth (Booking.com's newer, recommended scheme) when a
  // platform-wide client_id/client_secret is configured.
  if (globalSettings.clientId && globalSettings.clientSecretEncrypted) {
    const clientId = globalSettings.clientId;
    const clientSecret = decrypt(globalSettings.clientSecretEncrypted);
    const jwt = await getJwt(clientId, clientSecret);
    return { authHeader: `Bearer ${jwt}`, refreshable: { clientId, clientSecret } };
  }

  if (globalSettings.credentialsEncrypted) {
    const { username, password } = decryptCredentials(globalSettings.credentialsEncrypted);
    if (username && password) {
      return { authHeader: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}` };
    }
  }

  throw new BookingAuthError(
    "No Booking.com machine account configured — set one for this property, or ask your platform admin to set the platform default in Global Settings.",
  );
}

// Resolves the effective base URL + auth header (Basic or Bearer, depending on
// which type of machine account is configured) for a hotel's Booking.com
// connection, decrypting stored credentials on demand. Credentials never
// leave this function decrypted.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedBookingAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new BookingAuthError("No Booking.com configuration found for this hotel.");
  }
  if (!config.apiEnabled) {
    throw new BookingAuthError("Booking.com integration is disabled for this hotel.");
  }

  const { authHeader, refreshable } = await buildAuthHeader(config);

  // Booking.com's Guest Review API has a single base URL for all accounts;
  // apiBaseUrl is only an override hook (e.g. for testing against a mock server).
  const baseUrl = config.apiBaseUrl || process.env.BOOKING_API_BASE_URL || "https://supply-xml.booking.com";

  return { baseUrl, authHeader, bookingHotelId: config.bookingHotelId, refreshable };
}

// Forces a fresh JWT (rate-limit-guarded) and rebuilds the Bearer header —
// used for the "401 → refresh once → retry" path. No-op shape for Basic-auth
// callers, since they never receive a `refreshable` in the first place.
export async function refreshAuthHeader(refreshable: NonNullable<ResolvedBookingAuth["refreshable"]>): Promise<string> {
  const jwt = await forceRefreshJwt(refreshable.clientId, refreshable.clientSecret);
  return `Bearer ${jwt}`;
}
