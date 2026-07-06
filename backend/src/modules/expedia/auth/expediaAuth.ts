import { prisma } from "../../../lib/prisma";
import { decrypt } from "../../../utils/encryption";
import * as configRepo from "../repositories/expediaConfigRepository";
import { getAccessToken, forceRefreshToken } from "../services/expediaTokenAuth";
import { EXPEDIA_GRAPHQL_ENDPOINT } from "../entities/expedia.entities";

export { EXPEDIA_GRAPHQL_ENDPOINT };

export class ExpediaAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExpediaAuthError";
  }
}

export interface ResolvedExpediaAuth {
  endpoint: string;
  authHeader: string;
  propertyId: string;
  // Present so callers can force a token refresh once on a 401 without
  // re-reading the DB — mirrors bookingAuth.ts's `refreshable` field.
  refreshable: { username: string; password: string };
}

interface GlobalExpediaSettings {
  // Field names kept from the integration's first (incorrect) build to avoid
  // a data migration — these are really OAuth2 client_credentials username
  // ("apiKey", typically "EQC..." prefixed) and password ("apiSecret"), not
  // an EAN-style apikey/signature pair. The frontend labels them accordingly.
  apiKey?: string;
  apiSecretEncrypted?: string;
}

async function getGlobalExpediaSettings(): Promise<GlobalExpediaSettings> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "expedia" } });
  if (!row) return {};
  return JSON.parse(row.data) as GlobalExpediaSettings;
}

// There is no per-property credential override for Expedia — every property
// authenticates through the platform's Global Settings username/password
// (OAuth2 client_credentials against api.expediagroup.com/identity/oauth2/v3/token).
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedExpediaAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new ExpediaAuthError("No Expedia configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new ExpediaAuthError("Expedia integration is disabled for this property.");
  }

  const globalSettings = await getGlobalExpediaSettings();
  if (!globalSettings.apiKey || !globalSettings.apiSecretEncrypted) {
    throw new ExpediaAuthError(
      "No Expedia API credentials configured — ask your platform admin to set them in Global Settings.",
    );
  }

  const username = globalSettings.apiKey;
  const password = decrypt(globalSettings.apiSecretEncrypted);
  const accessToken = await getAccessToken(username, password);

  return {
    endpoint: EXPEDIA_GRAPHQL_ENDPOINT,
    authHeader: `Bearer ${accessToken}`,
    propertyId: config.propertyId,
    refreshable: { username, password },
  };
}

// Forces a fresh access token and rebuilds the Bearer header — used for the
// "401 → refresh once → retry" path in expediaApiClient.ts.
export async function refreshAuthHeader(refreshable: ResolvedExpediaAuth["refreshable"]): Promise<string> {
  const token = await forceRefreshToken(refreshable.username, refreshable.password);
  return `Bearer ${token}`;
}
