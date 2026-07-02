import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";
import { AuditService } from "../../services/AuditService";

const router = Router();
router.use(authenticateSuperAdmin);

const SECTIONS = ["general", "security", "google", "ai", "branding", "billing", "maintenance"] as const;

const DEFAULTS: Record<string, Record<string, unknown>> = {
  general:     { platformName: "eGlobe Reviews", platformUrl: "http://localhost", defaultTheme: "dark", systemVersion: "2.0.0", defaultTimezone: "Asia/Kolkata", defaultCurrency: "INR", defaultLanguage: "en", supportEmail: "", supportPhone: "" },
  security:    { maxLoginAttempts: 5, lockoutMinutes: 30, sessionTimeoutHours: 24, requireMfa: false, ipWhitelistEnabled: false },
  google:      { clientId: "", clientSecret: "", callbackUrl: "", apiKey: "" },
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
    // Mask sensitive fields
    const masked = { ...data } as Record<string, unknown>;
    const secretKeys = ["clientSecret", "apiKey", "gatewayKey", "apiSecret", "password", "stripePk", "stripeWebhookSecret"];
    for (const k of secretKeys) {
      if (k in masked && masked[k]) masked[k] = "***masked***";
    }
    result[section] = masked;
  }

  return res.json({ success: true, data: result });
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
