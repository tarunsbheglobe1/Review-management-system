import { Router, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { GoogleService } from "../services/GoogleService";
import { logger } from "../utils/logger";

const router = Router();

// The Next.js app may be mounted under a basePath (e.g. /reviewadmin) — server
// redirects back to it need that prefix, unlike next/link which handles it automatically.
const FRONTEND_BASE_PATH = process.env.FRONTEND_BASE_PATH || "";

const JWT_SECRET = process.env.JWT_SECRET || "eglobe_super_secret_key_2025";

// Google's OAuth redirect (GET /callback) is public — it's Google's browser
// redirecting the *user's* browser back to us, with no Authorization header we
// control. The signed `state` param is how we know which tenant kicked off the
// flow, so the resulting connection is attributed to the right business instead
// of being written to a single shared row (which previously meant whichever
// tenant connected first showed as "connected" for every other tenant too).
function signOAuthState(businessId: string): string {
  return jwt.sign({ businessId }, JWT_SECRET, { expiresIn: "15m" });
}

function verifyOAuthState(state: string | undefined): string | null {
  if (!state) return null;
  try {
    const decoded = jwt.verify(state, JWT_SECRET) as { businessId: string };
    return decoded.businessId;
  } catch {
    return null;
  }
}

// Helper: get or create this tenant's Google auth row
async function getGoogleAuth(businessId: string) {
  let auth = await prisma.googleAuth.findFirst({ where: { businessId } });
  if (!auth) {
    auth = await prisma.googleAuth.create({ data: { businessId } });
  }
  return auth;
}

// ─── GET /api/google/callback (browser redirect) — public, no auth ───────────
// Google redirects here with ?code=... after user grants access.
// Must be registered BEFORE router.use(authenticate) so Google's redirect works.
router.get("/callback", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { code, error, state } = req.query as Record<string, string>;

  if (error) {
    logger.warn("Google OAuth denied:", error);
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}${FRONTEND_BASE_PATH}/integrations?error=${encodeURIComponent(error)}`,
    );
  }

  if (!code) {
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}${FRONTEND_BASE_PATH}/integrations?error=no_code`,
    );
  }

  const businessId = verifyOAuthState(state);
  if (!businessId) {
    logger.warn("Google OAuth callback missing/invalid state param — cannot attribute to a tenant");
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}${FRONTEND_BASE_PATH}/integrations?error=${encodeURIComponent("Session expired — please click Connect Google again.")}`,
    );
  }

  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  try {
    const tokens = await GoogleService.exchangeCode(code, redirectUri);
    const creds  = await GoogleService.getCredentials(businessId);

    const auth = await getGoogleAuth(businessId);
    await prisma.googleAuth.update({
      where: { id: auth.id },
      data: {
        accessToken:  tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt:    new Date(Date.now() + tokens.expires_in * 1000),
        isConnected:  true,
        accountId:    creds.accountId  || null,
        locationId:   creds.locationId || null,
      },
    });

    logger.info(`Google OAuth connected successfully for business ${businessId}`);
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}${FRONTEND_BASE_PATH}/integrations?connected=true`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("Google OAuth callback failed:", msg);
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}${FRONTEND_BASE_PATH}/integrations?error=${encodeURIComponent(msg)}`,
    );
  }
}));

// All routes below require authentication + tenant context
router.use(authenticate, requireTenant);

// Google Integration's connection setup is Super-Admin-managed only — tenant
// users (any role) can view connection status/history and trigger a review
// sync, but can no longer initiate, complete, disconnect, or auto-discover
// the Google connection itself. This is the actual enforcement point (the
// Settings UI disabling these buttons is only the visible half of it — this
// is what makes it real).
function blockTenantWrite(_req: AuthRequest, res: Response) {
  return res.status(403).json({
    success: false,
    error: "Google Integration is managed by your Super Admin — contact them to connect, disconnect, or sync your Google Business Profile.",
  });
}

// ─── GET /api/google/auth-url ──────────────────────────────────────────────────
router.get("/auth-url", blockTenantWrite, asyncHandler(async (req: AuthRequest, res: Response) => {
  const redirectUri =
    (req.query.redirect_uri as string) ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  const state   = signOAuthState(req.businessId!);
  const authUrl = await GoogleService.buildAuthUrl(redirectUri, state);
  const creds   = await GoogleService.getCredentials(req.businessId);

  return res.json({
    success: true,
    data: {
      url: authUrl,
      configured: !!(creds.clientId && creds.clientSecret),
    },
  });
}));

// ─── POST /api/google/callback (frontend posts code) ─────────────────────────
// Alternative: frontend can POST the code instead of using the redirect flow
router.post("/callback", blockTenantWrite, asyncHandler(async (req: AuthRequest, res: Response) => {
  const { code, redirectUri: bodyRedirect } = req.body as { code?: string; redirectUri?: string };
  if (!code) return res.status(400).json({ success: false, error: "Authorization code required" });

  const redirectUri =
    bodyRedirect ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  try {
    const businessId = req.businessId!;
    const tokens = await GoogleService.exchangeCode(code, redirectUri);
    const creds  = await GoogleService.getCredentials(businessId);

    const auth = await getGoogleAuth(businessId);
    await prisma.googleAuth.update({
      where: { id: auth.id },
      data: {
        accessToken:  tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt:    new Date(Date.now() + tokens.expires_in * 1000),
        isConnected:  true,
        accountId:    creds.accountId  || null,
        locationId:   creds.locationId || null,
      },
    });

    logger.info(`Google OAuth connected via POST callback for business ${businessId}`);
    return res.json({
      success: true,
      data: { isConnected: true, connectedAt: new Date() },
      message: "Google account connected successfully",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("Google OAuth POST callback failed:", msg);
    return res.status(400).json({ success: false, error: msg });
  }
}));

// ─── POST /api/google/disconnect ─────────────────────────────────────────────
router.post("/disconnect", blockTenantWrite, asyncHandler(async (req: AuthRequest, res: Response) => {
  const auth = await getGoogleAuth(req.businessId!);
  await prisma.googleAuth.update({
    where: { id: auth.id },
    data:  { isConnected: false, accessToken: null, refreshToken: null, expiresAt: null },
  });
  return res.json({ success: true, message: "Google account disconnected" });
}));

// ─── GET /api/google/accounts ────────────────────────────────────────────────
router.get("/accounts", asyncHandler(async (req: AuthRequest, res: Response) => {
  const accessToken = await GoogleService.getValidAccessToken(req.businessId!);
  if (!accessToken) {
    return res.status(400).json({ success: false, error: "Not authenticated with Google. Connect via OAuth first." });
  }
  const accounts = await GoogleService.fetchAccounts(accessToken);
  return res.json({ success: true, data: accounts });
}));

// ─── GET /api/google/locations ────────────────────────────────────────────────
router.get("/locations", asyncHandler(async (req: AuthRequest, res: Response) => {
  const accountId = req.query.accountId as string;
  if (!accountId) return res.status(400).json({ success: false, error: "accountId query param required" });

  const accessToken = await GoogleService.getValidAccessToken(req.businessId!);
  if (!accessToken) {
    return res.status(400).json({ success: false, error: "Not authenticated with Google." });
  }
  const locations = await GoogleService.fetchLocations(accountId, accessToken);
  return res.json({ success: true, data: locations });
}));

// ─── POST /api/google/discover ───────────────────────────────────────────────
// Auto-discover and save the first account + location, returns what was found
router.post("/discover", blockTenantWrite, asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId  = req.businessId!;
  const accessToken = await GoogleService.getValidAccessToken(businessId);
  if (!accessToken) {
    return res.status(400).json({ success: false, error: "Not authenticated with Google. Connect via OAuth first." });
  }

  const accounts = await GoogleService.fetchAccounts(accessToken);
  if (accounts.length === 0) {
    return res.status(404).json({
      success: false,
      error: "No Google Business accounts found. Sign in to business.google.com with the same Google account and create or claim your business listing.",
    });
  }

  // Get this tenant's configured Place ID to try to match the right location
  const creds = await GoogleService.getCredentials(req.businessId);
  const configuredPlaceId = creds.placeId;

  // Search ALL accounts for a location matching the configured placeId (or first found)
  let foundAccountId   = "";
  let foundAccountName = "";
  let locations: Array<{ name: string; title?: string; locationName?: string; metadata?: { placeId?: string } }> = [];
  let matchedLocation:  { name: string; title?: string; locationName?: string; metadata?: { placeId?: string } } | null = null;

  // These agency Google logins manage dozens/hundreds of unrelated hotels
  // across many accounts (one account can list 100+ locations) — falling
  // back to "first account with locations" when no Place ID match is found
  // silently wires a tenant up to a random OTHER hotel's location. That's
  // what happened to eGlobe Solutions and Abhilashi Inn: both got the same
  // wrong fallback location because it ran before matching. Only fall back
  // to "first location" when the tenant has no configured Place ID at all
  // (nothing to match against) — otherwise a miss must be a hard error.
  let anyLocationsFound = false;

  for (const account of accounts) {
    const locs = await GoogleService.fetchLocations(account.name, accessToken);
    if (locs.length === 0) continue;
    anyLocationsFound = true;

    if (configuredPlaceId) {
      const match = locs.find(l => l.metadata?.placeId === configuredPlaceId);
      if (match) {
        foundAccountId   = account.name;
        foundAccountName = account.accountName ?? account.name;
        locations        = locs;
        matchedLocation  = match;
        break;
      }
      continue;
    }

    // No Place ID configured — nothing to match against, so remember the
    // first account with locations purely as a last-resort fallback.
    if (!foundAccountId) {
      foundAccountId   = account.name;
      foundAccountName = account.accountName ?? account.name;
      locations        = locs;
    }
  }

  if (!anyLocationsFound) {
    const accountList = accounts.map(a => a.accountName ?? a.name).join(", ");
    return res.status(404).json({
      success: false,
      error: `No business locations found across ${accounts.length} account(s): ${accountList}. ` +
        "Make sure the Google Business Profile API is enabled in your Google Cloud Console project, " +
        "then try again.",
    });
  }

  if (configuredPlaceId && !matchedLocation) {
    return res.status(404).json({
      success: false,
      error: `None of the ${accounts.length} connected Google account(s)/locations have a listing matching this ` +
        `tenant's configured Place ID (${configuredPlaceId}). This Google login manages many hotels — refusing to ` +
        "auto-pick a random one. Double-check the Place ID in Settings, or confirm the correct listing is shared " +
        "with this Google account.",
    });
  }

  // Use matched location (by placeId), or the single unmatched fallback when
  // no Place ID was configured at all.
  const bestLocation = matchedLocation ?? locations[0];
  const accountId    = foundAccountId;
  const parts        = bestLocation.name.split("/");
  const locationId   = parts.slice(-2).join("/");

  // Persist to this tenant's own GoogleAuth row
  const auth = await getGoogleAuth(businessId);
  await prisma.googleAuth.update({
    where: { id: auth.id },
    data:  { accountId, locationId, accountName: foundAccountName, locationName: bestLocation.title ?? bestLocation.locationName ?? null },
  });

  logger.info(`Discover endpoint saved accountId=${accountId}, locationId=${locationId} for business ${businessId}`);

  return res.json({
    success: true,
    data: {
      accountId,
      locationId,
      accountName:   foundAccountName,
      locationTitle: bestLocation.title ?? bestLocation.locationName ?? locationId,
      matchedByPlaceId: !!matchedLocation,
      allAccounts:   accounts,
      allLocations:  locations,
    },
    message: `Auto-configured: ${foundAccountName} → ${bestLocation.title ?? locationId}${matchedLocation ? " (matched by Place ID)" : ""}`,
  });
}));

// ─── GET /api/google/status ───────────────────────────────────────────────────
router.get("/status", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId   = req.businessId!;
  const auth         = await getGoogleAuth(businessId);
  const totalReviews = await prisma.review.count({ where: { businessId } });
  const lastSync     = await prisma.syncLog.findFirst({
    where:   { businessId, status: "SUCCESS" },
    orderBy: { completedAt: "desc" },
  });

  // Check whether Business Profile credentials are properly configured (not placeholders)
  const creds = await GoogleService.getCredentials(businessId);
  const isPlaceholder = (v: string | null | undefined) =>
    !v || v.includes("your_") || v.includes("your-");
  const businessConfigured = !!(
    creds.accountId  && !isPlaceholder(creds.accountId) &&
    creds.locationId && !isPlaceholder(creds.locationId)
  );

  // Provide a helpful message when OAuth is connected but no business location found
  let setupStatus: string | null = null;
  if (auth.isConnected && !businessConfigured) {
    setupStatus = "OAuth connected but no Business Profile location found. " +
      "Visit business.google.com to claim your business, then click Discover Account.";
  }

  return res.json({
    success: true,
    data: {
      connected:           auth.isConnected,
      businessName:        auth.accountName,
      location:            auth.locationName,
      placeId:             creds.placeId || "",
      accountId:           !isPlaceholder(creds.accountId)  ? creds.accountId  : null,
      locationId:          !isPlaceholder(creds.locationId) ? creds.locationId : null,
      businessConfigured,
      setupStatus,
      totalReviews,
      lastSyncAt:          lastSync?.completedAt ?? null,
      nextSync:            auth.isConnected ? new Date(Date.now() + 60 * 60 * 1000) : null,
    },
  });
}));

// ─── POST /api/google/sync ────────────────────────────────────────────────────
// Triggers a real sync via GoogleService (Business Profile API → Places API fallback).
// Not gated by blockTenantWrite — fetching new reviews is a routine operational
// action (same as the Sync buttons on the other OTA channels), not a change to
// the Google connection/credentials itself.
router.post("/sync", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const start   = Date.now();
  const syncLog = await prisma.syncLog.create({
    data: { businessId, status: "IN_PROGRESS", triggeredBy: "manual" },
  });

  try {
    const result   = await GoogleService.syncReviews(businessId);
    const duration = (Date.now() - start) / 1000;

    const updated = await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status:         result.totalSynced > 0 || !result.error ? "SUCCESS" : "FAILED",
        reviewsSynced:  result.totalSynced,
        newReviews:     result.newReviews,
        updatedReviews: result.updatedReviews,
        completedAt:    new Date(),
        duration,
        errors:         result.error ? JSON.stringify([result.error]) : null,
      },
    });

    // Notify about sync completion
    if (result.newReviews > 0) {
      await prisma.notification.create({
        data: {
          businessId,
          type:    "SYNC_COMPLETE",
          title:   `Sync complete — ${result.newReviews} new review${result.newReviews > 1 ? "s" : ""}`,
          message: `Synced ${result.totalSynced} reviews via ${result.source === "business_profile" ? "Google Business Profile" : "Google Places API"}.`,
        },
      });
    } else if (result.totalSynced > 0) {
      await prisma.notification.create({
        data: {
          businessId,
          type:    "SYNC_COMPLETE",
          title:   "Sync complete — no new reviews",
          message: `All ${result.totalSynced} reviews are already up to date.`,
        },
      });
    }

    logger.info("Sync completed", {
      syncId: syncLog.id,
      source: result.source,
      newReviews: result.newReviews,
      totalSynced: result.totalSynced,
      duration,
    });

    return res.json({
      success: true,
      data: updated,
      message: result.error
        ? result.error
        : `Synced ${result.totalSynced} reviews (${result.newReviews} new) via ${result.source === "business_profile" ? "Google Business Profile" : "Google Places API"}.`,
      syncResult: result,
    });

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await prisma.syncLog.update({
      where: { id: syncLog.id },
      data: {
        status:      "FAILED",
        completedAt: new Date(),
        errors:      JSON.stringify([msg]),
      },
    });
    throw err;
  }
}));

// ─── GET /api/google/sync-logs ────────────────────────────────────────────────
router.get("/sync-logs", asyncHandler(async (req: AuthRequest, res: Response) => {
  const limit = Math.min(50, parseInt(req.query.limit as string || "20"));
  const logs  = await prisma.syncLog.findMany({
    where:   { businessId: req.businessId! },
    orderBy: { startedAt: "desc" },
    take:    limit,
  });
  const normalized = logs.map((log: any) => ({
    ...log,
    status: log.status === "SUCCESS" ? "success" : log.status === "FAILED" ? "failed" : "running",
    error:  log.errors ? (JSON.parse(log.errors)[0] ?? undefined) : undefined,
  }));
  return res.json({ success: true, data: normalized });
}));

export default router;
