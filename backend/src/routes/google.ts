import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { authenticate, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { GoogleService } from "../services/GoogleService";
import { logger } from "../utils/logger";

const router = Router();

// Helper: get or create singleton Google auth row
async function getGoogleAuth() {
  let auth = await prisma.googleAuth.findFirst();
  if (!auth) {
    auth = await prisma.googleAuth.create({ data: {} });
  }
  return auth;
}

// ─── GET /api/google/callback (browser redirect) — public, no auth ───────────
// Google redirects here with ?code=... after user grants access.
// Must be registered BEFORE router.use(authenticate) so Google's redirect works.
router.get("/callback", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { code, error } = req.query as Record<string, string>;

  if (error) {
    logger.warn("Google OAuth denied:", error);
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}/integrations?error=${encodeURIComponent(error)}`,
    );
  }

  if (!code) {
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}/integrations?error=no_code`,
    );
  }

  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  try {
    const tokens = await GoogleService.exchangeCode(code, redirectUri);
    const creds  = await GoogleService.getCredentials();

    const auth = await getGoogleAuth();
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

    logger.info("Google OAuth connected successfully");
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}/integrations?connected=true`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("Google OAuth callback failed:", msg);
    return res.redirect(
      `${process.env.FRONTEND_URL || "http://localhost:3000"}/integrations?error=${encodeURIComponent(msg)}`,
    );
  }
}));

// All routes below require authentication
router.use(authenticate);

// ─── GET /api/google/auth-url ──────────────────────────────────────────────────
router.get("/auth-url", asyncHandler(async (req: AuthRequest, res: Response) => {
  const redirectUri =
    (req.query.redirect_uri as string) ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  const authUrl = await GoogleService.buildAuthUrl(redirectUri);
  const creds   = await GoogleService.getCredentials();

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
router.post("/callback", asyncHandler(async (req: AuthRequest, res: Response) => {
  const { code, redirectUri: bodyRedirect } = req.body as { code?: string; redirectUri?: string };
  if (!code) return res.status(400).json({ success: false, error: "Authorization code required" });

  const redirectUri =
    bodyRedirect ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.APP_URL || "http://localhost:4000"}/api/google/callback`;

  try {
    const tokens = await GoogleService.exchangeCode(code, redirectUri);
    const creds  = await GoogleService.getCredentials();

    const auth = await getGoogleAuth();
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

    logger.info("Google OAuth connected via POST callback");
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
router.post("/disconnect", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const auth = await getGoogleAuth();
  await prisma.googleAuth.update({
    where: { id: auth.id },
    data:  { isConnected: false, accessToken: null, refreshToken: null, expiresAt: null },
  });
  return res.json({ success: true, message: "Google account disconnected" });
}));

// ─── GET /api/google/accounts ────────────────────────────────────────────────
router.get("/accounts", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const accessToken = await GoogleService.getValidAccessToken();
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

  const accessToken = await GoogleService.getValidAccessToken();
  if (!accessToken) {
    return res.status(400).json({ success: false, error: "Not authenticated with Google." });
  }
  const locations = await GoogleService.fetchLocations(accountId, accessToken);
  return res.json({ success: true, data: locations });
}));

// ─── POST /api/google/discover ───────────────────────────────────────────────
// Auto-discover and save the first account + location, returns what was found
router.post("/discover", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const accessToken = await GoogleService.getValidAccessToken();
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

  // Get configured placeId to try to match the right location
  const creds = await GoogleService.getCredentials();
  const configuredPlaceId = creds.placeId;

  // Search ALL accounts for a location matching the configured placeId (or first found)
  let foundAccountId   = "";
  let foundAccountName = "";
  let locations: Array<{ name: string; title?: string; locationName?: string; metadata?: { placeId?: string } }> = [];
  let matchedLocation:  { name: string; title?: string; locationName?: string; metadata?: { placeId?: string } } | null = null;

  for (const account of accounts) {
    const locs = await GoogleService.fetchLocations(account.name, accessToken);
    if (locs.length === 0) continue;

    // Check if any location matches the configured placeId
    if (configuredPlaceId) {
      const match = locs.find(l => l.metadata?.placeId === configuredPlaceId);
      if (match) {
        foundAccountId   = account.name;
        foundAccountName = account.accountName ?? account.name;
        locations        = locs;
        matchedLocation  = match;
        break;
      }
    }

    // Remember first account with locations as fallback
    if (!foundAccountId) {
      foundAccountId   = account.name;
      foundAccountName = account.accountName ?? account.name;
      locations        = locs;
    }
  }

  if (locations.length === 0) {
    const accountList = accounts.map(a => a.accountName ?? a.name).join(", ");
    return res.status(404).json({
      success: false,
      error: `No business locations found across ${accounts.length} account(s): ${accountList}. ` +
        "Make sure the Google Business Profile API is enabled in your Google Cloud Console project, " +
        "then try again.",
    });
  }

  // Use matched location (by placeId) or fall back to first location
  const bestLocation = matchedLocation ?? locations[0];
  const accountId    = foundAccountId;
  const parts        = bestLocation.name.split("/");
  const locationId   = parts.slice(-2).join("/");

  // Persist to settings
  const row  = await prisma.settings.findFirst({ where: { businessId: null, section: "google" } });
  const data = row ? (JSON.parse(row.data) as Record<string, string>) : {};
  data.accountId  = accountId;
  data.locationId = locationId;
  if (row) {
    await prisma.settings.update({ where: { id: row.id }, data: { data: JSON.stringify(data) } });
  } else {
    await prisma.settings.create({ data: { businessId: null, section: "google", data: JSON.stringify(data) } });
  }

  logger.info(`Discover endpoint saved accountId=${accountId}, locationId=${locationId}`);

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
router.get("/status", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const auth         = await getGoogleAuth();
  const totalReviews = await prisma.review.count();
  const lastSync     = await prisma.syncLog.findFirst({
    where:   { status: "SUCCESS" },
    orderBy: { completedAt: "desc" },
  });

  // Check whether Business Profile credentials are properly configured (not placeholders)
  const creds = await GoogleService.getCredentials();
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
      placeId:             auth.placeId || "",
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
// Triggers a real sync via GoogleService (Business Profile API → Places API fallback)
router.post("/sync", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const start   = Date.now();
  const syncLog = await prisma.syncLog.create({
    data: { status: "IN_PROGRESS", triggeredBy: "manual" },
  });

  try {
    const result   = await GoogleService.syncReviews();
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
          type:    "SYNC_COMPLETE",
          title:   `Sync complete — ${result.newReviews} new review${result.newReviews > 1 ? "s" : ""}`,
          message: `Synced ${result.totalSynced} reviews via ${result.source === "business_profile" ? "Google Business Profile" : "Google Places API"}.`,
        },
      });
    } else if (result.totalSynced > 0) {
      await prisma.notification.create({
        data: {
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
