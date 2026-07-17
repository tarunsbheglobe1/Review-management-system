import { prisma } from "../../../lib/prisma";
import { decrypt } from "../../../utils/encryption";
import * as configRepo from "../repositories/agodaConfigRepository";

export class AgodaAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgodaAuthError";
  }
}

export type AgodaAuthParams = { apikey: string } | { token: string; site_id: string };

export interface ResolvedAgodaAuth {
  propertyId: string;
  hotelId: string;
  baseUrl: string;
  languageId: string;
  // Formatted yyyyMMdd — reviews are only requested from this date forward,
  // giving incremental sync "for free" on every call to the same feed
  // endpoint without needing Agoda's separate changed-reviews API.
  sinceDate: string;
  authParams: AgodaAuthParams;
}

interface GlobalAgodaSettings {
  authMode?: "apikey" | "token";
  apiKey?: string;
  apiKeyEncrypted?: string;
  token?: string;
  tokenEncrypted?: string;
  siteId?: string;
  baseUrl?: string;
  languageId?: string;
}

async function getGlobalAgodaSettings(): Promise<GlobalAgodaSettings> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "agoda" } });
  if (!row) return {};
  return JSON.parse(row.data) as GlobalAgodaSettings;
}

// Reviews are only requested from this many days back on a property's very
// first sync (no lastSuccessfulSyncAt yet) — an arbitrary but generous
// backfill window; every sync after that uses the property's own
// lastSuccessfulSyncAt instead.
const INITIAL_BACKFILL_DAYS = 730;
// Small overlap so a review that lands right at the edge of the previous
// sync's window (clock skew, feed latency) isn't silently skipped.
const INCREMENTAL_OVERLAP_DAYS = 1;

function formatYyyyMMdd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function computeSinceDate(lastSuccessfulSyncAt: Date | null): string {
  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const since = lastSuccessfulSyncAt
    ? new Date(lastSuccessfulSyncAt.getTime() - INCREMENTAL_OVERLAP_DAYS * DAY_MS)
    : new Date(now - INITIAL_BACKFILL_DAYS * DAY_MS);
  return formatYyyyMMdd(since);
}

// There is no per-property credential override for Agoda — every property
// authenticates through the platform's Global Settings (apikey, or
// token+site_id), same platform-wide pattern as Expedia. A per-property
// apiBaseUrl override is supported (agoda_property_configs.apiBaseUrl) in
// case a specific property needs to hit a different Agoda environment.
export async function resolveAuth(businessId: string, hotelId: string): Promise<ResolvedAgodaAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new AgodaAuthError("No Agoda configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new AgodaAuthError("Agoda integration is disabled for this property.");
  }

  const settings = await getGlobalAgodaSettings();
  const baseUrl = config.apiBaseUrl || settings.baseUrl;
  if (!baseUrl) {
    throw new AgodaAuthError("No Agoda API base URL configured — ask your platform admin to set it in Global Settings.");
  }

  let authParams: AgodaAuthParams;
  if (settings.authMode === "token") {
    if (!settings.tokenEncrypted || !settings.siteId) {
      throw new AgodaAuthError("No Agoda token/site ID configured — ask your platform admin to set them in Global Settings.");
    }
    authParams = { token: decrypt(settings.tokenEncrypted), site_id: settings.siteId };
  } else {
    if (!settings.apiKeyEncrypted) {
      throw new AgodaAuthError("No Agoda API key configured — ask your platform admin to set it in Global Settings.");
    }
    authParams = { apikey: decrypt(settings.apiKeyEncrypted) };
  }

  return {
    propertyId: config.propertyId,
    hotelId,
    baseUrl,
    languageId: settings.languageId || "1",
    sinceDate: computeSinceDate(config.lastSuccessfulSyncAt),
    authParams,
  };
}
