import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { AuditService } from "../../services/AuditService";
import { encrypt, encryptCredentials, maskUsername } from "../../modules/bookingcom/utils/encryption";

const router = Router();
router.use(authenticateSuperAdmin);

const SECTIONS = ["general", "security", "google", "bookingcom", "expedia", "agoda", "tripadvisor", "ai", "branding", "billing", "maintenance"] as const;

const DEFAULTS: Record<string, Record<string, unknown>> = {
  general:     { platformName: "eGlobe Reviews", platformUrl: "http://localhost", defaultTheme: "dark", systemVersion: "2.0.0", defaultTimezone: "Asia/Kolkata", defaultCurrency: "INR", defaultLanguage: "en", supportEmail: "", supportPhone: "" },
  security:    { maxLoginAttempts: 5, lockoutMinutes: 30, sessionTimeoutHours: 24, requireMfa: false, ipWhitelistEnabled: false },
  google:      { clientId: "", clientSecret: "", callbackUrl: "", apiKey: "" },
  // Machine account is the platform default for all tenants (per-hotel credentials
  // in bookingcom_hotel_configs, if set, override this for that one property).
  // Two auth schemes, both supported: legacy Basic-auth (username/password →
  // credentialsEncrypted) and the newer token-based scheme (clientId +
  // clientSecret → clientSecretEncrypted), preferred when both are configured
  // — see bookingAuth.ts. Plaintext `password`/`clientSecret` are never
  // persisted, only their encrypted forms.
  bookingcom:  { username: "", password: "", credentialsEncrypted: "", clientId: "", clientSecret: "", clientSecretEncrypted: "" },
  // Expedia Lodging Supply GraphQL API — OAuth2 client_credentials username
  // ("apiKey", typically "EQC..." prefixed) + password ("apiSecret"), used
  // platform-wide for every tenant property (see modules/expedia/auth/expediaAuth.ts);
  // there is no per-property override, unlike Booking.com.
  expedia:     { apiKey: "", apiSecret: "", apiSecretEncrypted: "" },
  // Agoda Datafeeds "getfeed" (feed_id=12) — platform-wide, no per-property
  // override (a per-property apiBaseUrl override does still exist on
  // agoda_property_configs for hitting a different environment). Auth is
  // either apikey OR token+siteId, chosen by authMode — see
  // modules/agoda/auth/agodaAuth.ts.
  agoda:       { authMode: "apikey", apiKey: "", apiKeyEncrypted: "", token: "", tokenEncrypted: "", siteId: "", baseUrl: "", languageId: "1" },
  // TripAdvisor Terra API — GET /locations/{id}/reviews, sent as an
  // X-API-KEY header. Single Partner API key, platform-wide, no
  // per-property override, no sandbox/production host split — see
  // modules/tripadvisor/auth/tripadvisorAuth.ts.
  tripadvisor: { apiKey: "", apiKeyEncrypted: "", language: "en" },
  ai:          { provider: "openai", model: "gpt-4o-mini", apiKey: "", maxTokens: 500, temperature: 0.7, globalRateLimit: 100 },
  branding:    { logoUrl: "", primaryColor: "#7C3AED", faviconUrl: "", appName: "eGlobe Reviews" },
  billing:     { currency: "USD", taxRate: 18, trialDays: 14, gatewayKey: "" },
  maintenance: { enabled: false, message: "System maintenance in progress. Back shortly.", allowedIps: "" },
};

// GET /api/superadmin/settings
router.get("/", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const rows = await prisma.globalSetting.findMany();
  const result: Record<string, unknown> = {};

  for (const section of SECTIONS) {
    const row  = rows.find(r => r.section === section);
    const data = row ? { ...DEFAULTS[section], ...JSON.parse(row.data) } : { ...DEFAULTS[section] };
    // Mask sensitive fields — Google OAuth Client Secret and Google Places API Key
    // (section "google") are shown in full so admins can verify/copy them;
    // other secrets (AI key, payment gateway key, etc.) stay masked.
    const masked = { ...data } as Record<string, unknown>;
    const secretKeys = ["clientSecret", "apiKey", "gatewayKey", "apiSecret", "apiSecretEncrypted", "password", "credentialsEncrypted", "clientSecretEncrypted", "stripePk", "stripeWebhookSecret", "apiKeyEncrypted", "token", "tokenEncrypted"];
    if (section === "bookingcom" && typeof masked.username === "string") {
      masked.username = maskUsername(masked.username);
    }
    if (section !== "google") {
      for (const k of secretKeys) {
        if (k in masked && masked[k]) masked[k] = "***masked***";
      }
    }
    result[section] = masked;
  }

  return res.json({ success: true, data: { settings: result } });
}));

// GET /api/superadmin/settings/:section
router.get("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const section = req.params.section;
  if (!SECTIONS.includes(section as any)) return res.status(400).json({ success: false, error: "Invalid section" });

  const row  = await prisma.globalSetting.findUnique({ where: { section } });
  const data = row ? { ...DEFAULTS[section], ...JSON.parse(row.data) } : { ...DEFAULTS[section] };
  return res.json({ success: true, data });
}));

// PUT /api/superadmin/settings/:section
router.put("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const section = req.params.section;
  if (!SECTIONS.includes(section as any)) return res.status(400).json({ success: false, error: "Invalid section" });

  const existing = await prisma.globalSetting.findUnique({ where: { section } });
  const existingData = existing ? (JSON.parse(existing.data) as Record<string, unknown>) : {};

  const incoming = req.body as Record<string, unknown>;
  const sanitised: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (!String(v).includes("***")) sanitised[k] = v;
  }

  // Booking.com machine account: encrypt username+password together (AES-256-GCM,
  // same scheme as per-hotel credential overrides) — the plaintext password is
  // never persisted. Submitting username without a password leaves the existing
  // encrypted credential untouched (mirrors the per-hotel config screen's
  // "leave blank to keep" behavior), since re-encrypting needs both values at once.
  if (section === "bookingcom") {
    const username = (sanitised.username as string) ?? (existingData.username as string) ?? "";
    const password = sanitised.password as string | undefined;
    if (username && password) {
      sanitised.credentialsEncrypted = encryptCredentials(username, password);
    }
    delete sanitised.password;

    // Token-based auth's client_secret only needs encrypting on its own —
    // unlike username+password, client_id isn't paired into the ciphertext,
    // so submitting a new client_id alone (secret unchanged) doesn't require
    // re-submitting the secret.
    const clientSecret = sanitised.clientSecret as string | undefined;
    if (clientSecret) {
      sanitised.clientSecretEncrypted = encrypt(clientSecret);
    }
    delete sanitised.clientSecret;
  }

  // Expedia's apiSecret is encrypted on its own — apiKey isn't paired into
  // the ciphertext, so submitting a new apiKey alone (secret unchanged)
  // doesn't require re-submitting the secret.
  if (section === "expedia") {
    const apiSecret = sanitised.apiSecret as string | undefined;
    if (apiSecret) {
      sanitised.apiSecretEncrypted = encrypt(apiSecret);
    }
    delete sanitised.apiSecret;
  }

  // Agoda's apiKey and token are each encrypted on their own — submitting a
  // new baseUrl/siteId/languageId/authMode alone doesn't require
  // re-submitting either secret.
  if (section === "agoda") {
    const apiKey = sanitised.apiKey as string | undefined;
    if (apiKey) {
      sanitised.apiKeyEncrypted = encrypt(apiKey);
    }
    delete sanitised.apiKey;

    const token = sanitised.token as string | undefined;
    if (token) {
      sanitised.tokenEncrypted = encrypt(token);
    }
    delete sanitised.token;
  }

  // TripAdvisor's apiKey is encrypted on its own — submitting a new
  // language alone doesn't require re-submitting the key.
  if (section === "tripadvisor") {
    const apiKey = sanitised.apiKey as string | undefined;
    if (apiKey) {
      sanitised.apiKeyEncrypted = encrypt(apiKey);
    }
    delete sanitised.apiKey;
  }

  const merged = { ...DEFAULTS[section], ...existingData, ...sanitised };

  await prisma.globalSetting.upsert({
    where:  { section },
    create: { section, data: JSON.stringify(merged), updatedById: req.superAdmin!.id },
    update: { data: JSON.stringify(merged), updatedById: req.superAdmin!.id },
  });

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action:       "UPDATE_GLOBAL_SETTING",
    entityType:   "GlobalSetting",
    description:  `Updated global setting: ${section}`,
    newValues:    sanitised,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: merged, message: `${section} settings saved` });
}));

export default router;
