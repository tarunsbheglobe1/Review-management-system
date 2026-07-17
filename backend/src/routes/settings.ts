import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { logger } from "../utils/logger";
import { AuditService } from "../services/AuditService";

const router = Router();
router.use(authenticate, requireTenant);

// These Operator Profile fields are backed by the Business record itself (the
// same data the Super Admin enters when creating/editing the tenant) rather
// than the per-tenant Settings blob — so the profile starts out pre-filled
// with what the Super Admin already has on file. Tenant admins can still edit
// them; edits are written back to the Business record and audited.
const BUSINESS_BACKED_FIELDS = ["name", "address", "city", "state", "country", "phone", "email", "website"] as const;

const VALID_SECTIONS = ["google", "openai", "business", "notifications"] as const;
type Section = typeof VALID_SECTIONS[number];

const SECTION_DEFAULTS: Record<Section, Record<string, unknown>> = {
  google:        { apiKey: "", placeId: "", accountId: "", locationId: "", isConnected: false, lastSync: null },
  openai:        { apiKey: "", model: "gpt-4o", temperature: 0.7, maxTokens: 500, defaultTone: "professional", autoSuggest: true },
  business:      { name: "", address: "", phone: "", email: "", website: "", industry: "hotel", description: "" },
  notifications: { newReviewAlert: true, negativeReviewAlert: true, slackWebhook: "" },
};

function maskSecrets(section: string, data: Record<string, unknown>) {
  const d = { ...data };
  // Google Places API Key is shown in full so admins can verify/copy it.
  if (section === "openai") { if (d.apiKey) d.apiKey = "sk-***masked***"; }
  return d;
}

// Google API Key is managed platform-wide by the Super Admin — tenant admins
// can view but not change it here.
async function getPlatformGoogleApiKey(): Promise<{ apiKey: string }> {
  const row = await prisma.globalSetting.findUnique({ where: { section: "google" } });
  const data = row ? (JSON.parse(row.data) as Record<string, unknown>) : {};
  return { apiKey: String(data.apiKey ?? "") };
}

// Place ID is per-tenant (each property has its own Google listing) and is
// set by the Super Admin when creating/editing the tenant — read-only here.
async function getTenantPlaceId(businessId: string): Promise<{ placeId: string }> {
  const biz = await prisma.business.findUnique({ where: { id: businessId }, select: { placeId: true } });
  return { placeId: biz?.placeId ?? "" };
}

// Business Profile accountId/locationId are discovered via the OAuth "Discover
// Account" flow (each tenant connects their own Google account) — persisted to
// that tenant's own GoogleAuth row (see GoogleService.getCredentials /
// saveDiscoveredCredentials and google.ts's /discover handler). Read from the
// same place here so the Settings page reflects what Discover Account found.
async function getTenantGoogleOAuthFields(businessId: string): Promise<{ accountId: string; locationId: string }> {
  const auth = await prisma.googleAuth.findFirst({ where: { businessId } });
  return { accountId: auth?.accountId ?? "", locationId: auth?.locationId ?? "" };
}

async function saveTenantGoogleOAuthFields(businessId: string, fields: Partial<{ accountId: string; locationId: string }>) {
  const existing = await prisma.googleAuth.findFirst({ where: { businessId } });
  if (existing) {
    await prisma.googleAuth.update({ where: { id: existing.id }, data: fields });
  } else {
    await prisma.googleAuth.create({ data: { businessId, ...fields } });
  }
}

async function getBusinessBackedFields(businessId: string): Promise<Record<string, string>> {
  const biz = await prisma.business.findUnique({ where: { id: businessId } });
  if (!biz) return {};
  const out: Record<string, string> = {};
  for (const f of BUSINESS_BACKED_FIELDS) out[f] = String((biz as Record<string, unknown>)[f] ?? "");
  return out;
}

async function findSetting(businessId: string, section: string) {
  return prisma.settings.findFirst({ where: { businessId, section } });
}

async function upsertSetting(businessId: string, section: string, data: string) {
  const existing = await prisma.settings.findFirst({ where: { businessId, section } });
  if (existing) {
    return prisma.settings.update({ where: { id: existing.id }, data: { data } });
  }
  return prisma.settings.create({ data: { businessId, section, data } });
}

// GET /api/settings
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const rows = await prisma.settings.findMany({ where: { businessId } });
  const result: Record<string, unknown> = {};
  for (const section of VALID_SECTIONS) {
    const row  = rows.find((r: any) => r.section === section);
    const data = row ? { ...SECTION_DEFAULTS[section], ...JSON.parse(row.data) } : { ...SECTION_DEFAULTS[section] };
    result[section] = maskSecrets(section, data as Record<string, unknown>);
  }
  Object.assign(result.google as Record<string, unknown>, await getPlatformGoogleApiKey(), await getTenantPlaceId(businessId), await getTenantGoogleOAuthFields(businessId));
  Object.assign(result.business as Record<string, unknown>, await getBusinessBackedFields(businessId));
  return res.json({ success: true, data: result });
}));

// GET /api/settings/:section
router.get("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const section = req.params.section as Section;
  if (!VALID_SECTIONS.includes(section)) return res.status(400).json({ success: false, error: "Invalid section" });
  const row  = await findSetting(businessId, section);
  const data = row ? { ...SECTION_DEFAULTS[section], ...JSON.parse(row.data) } : { ...SECTION_DEFAULTS[section] };
  if (section === "google") Object.assign(data, await getPlatformGoogleApiKey(), await getTenantPlaceId(businessId), await getTenantGoogleOAuthFields(businessId));
  if (section === "business") Object.assign(data, await getBusinessBackedFields(businessId));
  return res.json({ success: true, data: maskSecrets(section, data as Record<string, unknown>) });
}));

// Google API Keys and Operator Profile are Super-Admin-managed only — tenant
// users (any role) can view them here but can no longer save changes. This
// is the real enforcement point; the Settings UI disabling the form is only
// the visible half of it.
const SUPERADMIN_ONLY_SECTIONS: Section[] = ["google", "business"];

// PUT /api/settings/:section
router.put("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const section = req.params.section as Section;
  if (!VALID_SECTIONS.includes(section)) return res.status(400).json({ success: false, error: "Invalid section" });
  if (SUPERADMIN_ONLY_SECTIONS.includes(section)) {
    return res.status(403).json({
      success: false,
      error: `${section === "google" ? "Google API Configuration" : "Operator Profile"} is managed by your Super Admin — contact them to make changes.`,
    });
  }

  const existing     = await findSetting(businessId, section);
  const existingData = existing ? (JSON.parse(existing.data) as Record<string, unknown>) : {};

  const incoming  = req.body as Record<string, unknown>;
  const sanitised: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (!String(v).includes("***") && String(v) !== "") sanitised[k] = v;
  }
  // Google API Key + Place ID are Super-Admin-managed only — tenants can't set them here.
  // Business Account ID / Location ID come from the OAuth "Discover Account" flow and
  // are stored on this tenant's own GoogleAuth row (see getTenantGoogleOAuthFields)
  // rather than the generic per-tenant settings blob — write manual edits there too
  // so they stay in sync with what GoogleService actually uses for API calls.
  let oauthFieldChanges: Partial<{ accountId: string; locationId: string }> | null = null;
  if (section === "google") {
    delete sanitised.apiKey;
    delete sanitised.placeId;
    if ("accountId" in sanitised || "locationId" in sanitised) {
      oauthFieldChanges = {};
      if ("accountId" in sanitised) oauthFieldChanges.accountId = String(sanitised.accountId);
      if ("locationId" in sanitised) oauthFieldChanges.locationId = String(sanitised.locationId);
      delete sanitised.accountId;
      delete sanitised.locationId;
    }
  }

  // Identity/contact fields on the Operator Profile are backed by the Business
  // record (originally entered by the Super Admin) — write edits there instead
  // of the tenant settings blob, and keep an audit trail of who changed what.
  let businessBacked: Record<string, string> = {};
  if (section === "business") {
    const before = await getBusinessBackedFields(businessId);
    const changes: Record<string, string> = {};
    for (const f of BUSINESS_BACKED_FIELDS) {
      if (f in sanitised && String(sanitised[f]) !== before[f]) changes[f] = String(sanitised[f]);
      delete sanitised[f];
    }
    if (Object.keys(changes).length > 0) {
      await prisma.business.update({ where: { id: businessId }, data: changes });
      await AuditService.log({
        userId:      req.user?.id,
        businessId,
        action:      "UPDATE_BUSINESS_PROFILE",
        entityType:  "Business",
        entityId:    businessId,
        description: `Operator profile updated by ${req.user?.name || req.user?.email || "tenant admin"}`,
        oldValues:   Object.fromEntries(Object.keys(changes).map(f => [f, before[f]])),
        newValues:   changes,
        ...AuditService.fromRequest(req),
      });
    }
    businessBacked = { ...before, ...changes };
  }

  const merged = { ...SECTION_DEFAULTS[section], ...existingData, ...sanitised };
  await upsertSetting(businessId, section, JSON.stringify(merged));
  if (oauthFieldChanges) await saveTenantGoogleOAuthFields(businessId, oauthFieldChanges);

  logger.info(`Settings updated: ${section}`, { userId: req.user?.id, businessId });
  const responseData =
    section === "google"   ? { ...merged, ...(await getPlatformGoogleApiKey()), ...(await getTenantPlaceId(businessId)), ...(await getTenantGoogleOAuthFields(businessId)) } :
    section === "business" ? { ...merged, ...businessBacked } :
    merged;
  return res.json({ success: true, data: maskSecrets(section, responseData), message: `${section} settings saved` });
}));

// POST /api/settings/test/:type
router.post("/test/:type", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const type = String(req.params.type);
  const row  = await findSetting(businessId, type);
  const data: Record<string, unknown> = row ? JSON.parse(row.data) : {};
  if (type === "google") Object.assign(data, await getPlatformGoogleApiKey(), await getTenantPlaceId(businessId));
  await new Promise(r => setTimeout(r, 400));
  const results: Record<string, { success: boolean; message: string }> = {
    google: { success: !!data.apiKey, message: data.apiKey ? "Google API key configured" : "Google API key not set — ask your Super Admin to configure it" },
    openai: { success: !!data.apiKey, message: data.apiKey ? "OpenAI API key configured" : "OpenAI API key not set" },
  };
  const result = results[type];
  if (!result) return res.status(400).json({ success: false, error: "Invalid test type" });
  return res.json({ success: true, data: result });
}));

export default router;
