import { prisma } from "../../../lib/prisma";
import { decrypt } from "../../../utils/encryption";
import * as configRepo from "../repositories/tripadvisorConfigRepository";

export class TripAdvisorAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TripAdvisorAuthError";
  }
}

export interface ResolvedTripAdvisorAuth {
  propertyId: string; // TripAdvisor's locationId
  hotelId: string;
  apiKey: string;
  language: string;
  // Formatted YYYY-MM-DD — Terra's `published_after_ts` filter gives real
  // incremental sync (unlike the legacy Content API v1 this module
  // originally targeted, which had no since-date filter at all).
  sinceDate: string | null;
}

interface GlobalTripAdvisorSettings {
  apiKey?: string;
  apiKeyEncrypted?: string;
  language?: string;
}

async function getGlobalTripAdvisorSettings(): Promise<GlobalTripAdvisorSettings> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "tripadvisor" } });
  if (!row) return {};
  return JSON.parse(row.data) as GlobalTripAdvisorSettings;
}

// Reviews are only requested from this many days back on a property's very
// first sync (no lastSuccessfulSyncAt yet) — every sync after that uses the
// property's own lastSuccessfulSyncAt instead.
const INITIAL_BACKFILL_DAYS = 730;
// Small overlap so a review right at the edge of the previous sync's window
// isn't silently skipped.
const INCREMENTAL_OVERLAP_DAYS = 1;

function formatYyyyMmDd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function computeSinceDate(lastSuccessfulSyncAt: Date | null): string {
  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const since = lastSuccessfulSyncAt
    ? new Date(lastSuccessfulSyncAt.getTime() - INCREMENTAL_OVERLAP_DAYS * DAY_MS)
    : new Date(now - INITIAL_BACKFILL_DAYS * DAY_MS);
  return formatYyyyMmDd(since);
}

// There is no per-property credential override — every property authenticates
// through the platform's Global Settings Partner API key, same platform-wide
// pattern as Expedia/Agoda.
//
// `fullResync: true` ignores the property's own lastSuccessfulSyncAt and
// re-applies the full INITIAL_BACKFILL_DAYS window instead — the legitimate,
// app-layer way to re-pull a location's older review history on demand
// (e.g. after an initial sync only picked up its most recent handful),
// rather than reaching around the service layer to hand-edit the sync
// cursor in the database.
export async function resolveAuth(businessId: string, hotelId: string, options?: { fullResync?: boolean }): Promise<ResolvedTripAdvisorAuth> {
  const config = await configRepo.findByHotel(businessId, hotelId);
  if (!config) {
    throw new TripAdvisorAuthError("No TripAdvisor configuration found for this property.");
  }
  if (!config.apiEnabled) {
    throw new TripAdvisorAuthError("TripAdvisor integration is disabled for this property.");
  }

  const settings = await getGlobalTripAdvisorSettings();
  if (!settings.apiKeyEncrypted) {
    throw new TripAdvisorAuthError("No TripAdvisor API key configured — ask your platform admin to set it in Global Settings.");
  }

  return {
    propertyId: config.propertyId,
    hotelId,
    apiKey: decrypt(settings.apiKeyEncrypted),
    language: settings.language || "en",
    sinceDate: computeSinceDate(options?.fullResync ? null : config.lastSuccessfulSyncAt),
  };
}

export interface ResolvedTripAdvisorGlobalAuth {
  apiKey: string;
  language: string;
}

// Location Search has no per-property scope (it's how you find a locationId
// before any property config exists) — just the platform-wide key.
export async function resolveGlobalAuth(): Promise<ResolvedTripAdvisorGlobalAuth> {
  const settings = await getGlobalTripAdvisorSettings();
  if (!settings.apiKeyEncrypted) {
    throw new TripAdvisorAuthError("No TripAdvisor API key configured — ask your platform admin to set it in Global Settings.");
  }
  return { apiKey: decrypt(settings.apiKeyEncrypted), language: settings.language || "en" };
}
