import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { authenticate, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { logger } from "../utils/logger";

const router = Router();
router.use(authenticate);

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
  if (section === "google") { if (d.apiKey) d.apiKey = "sk-***" + String(d.apiKey).slice(-4); }
  if (section === "openai") { if (d.apiKey) d.apiKey = "sk-***masked***"; }
  return d;
}

async function findSetting(section: string) {
  return prisma.settings.findFirst({ where: { businessId: null, section } });
}

async function upsertSetting(section: string, data: string) {
  const existing = await prisma.settings.findFirst({ where: { businessId: null, section } });
  if (existing) {
    return prisma.settings.update({ where: { id: existing.id }, data: { data } });
  }
  return prisma.settings.create({ data: { businessId: null, section, data } });
}

// GET /api/settings
router.get("/", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const rows = await prisma.settings.findMany({ where: { businessId: null } });
  const result: Record<string, unknown> = {};
  for (const section of VALID_SECTIONS) {
    const row  = rows.find((r: any) => r.section === section);
    const data = row ? { ...SECTION_DEFAULTS[section], ...JSON.parse(row.data) } : { ...SECTION_DEFAULTS[section] };
    result[section] = maskSecrets(section, data as Record<string, unknown>);
  }
  return res.json({ success: true, data: result });
}));

// GET /api/settings/:section
router.get("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const section = req.params.section as Section;
  if (!VALID_SECTIONS.includes(section)) return res.status(400).json({ success: false, error: "Invalid section" });
  const row  = await findSetting(section);
  const data = row ? { ...SECTION_DEFAULTS[section], ...JSON.parse(row.data) } : { ...SECTION_DEFAULTS[section] };
  return res.json({ success: true, data: maskSecrets(section, data as Record<string, unknown>) });
}));

// PUT /api/settings/:section
router.put("/:section", asyncHandler(async (req: AuthRequest, res: Response) => {
  const section = req.params.section as Section;
  if (!VALID_SECTIONS.includes(section)) return res.status(400).json({ success: false, error: "Invalid section" });

  const existing     = await findSetting(section);
  const existingData = existing ? (JSON.parse(existing.data) as Record<string, unknown>) : {};

  const incoming  = req.body as Record<string, unknown>;
  const sanitised: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (!String(v).includes("***") && String(v) !== "") sanitised[k] = v;
  }

  const merged = { ...SECTION_DEFAULTS[section], ...existingData, ...sanitised };
  await upsertSetting(section, JSON.stringify(merged));

  logger.info(`Settings updated: ${section}`, { userId: req.user?.id });
  return res.json({ success: true, data: maskSecrets(section, merged), message: `${section} settings saved` });
}));

// POST /api/settings/test/:type
router.post("/test/:type", asyncHandler(async (req: AuthRequest, res: Response) => {
  const type = String(req.params.type);
  const row  = await findSetting(type);
  const data = row ? JSON.parse(row.data) : {};
  await new Promise(r => setTimeout(r, 400));
  const results: Record<string, { success: boolean; message: string }> = {
    google: { success: !!data.apiKey, message: data.apiKey ? "Google API key configured" : "Google API key not set" },
    openai: { success: !!data.apiKey, message: data.apiKey ? "OpenAI API key configured" : "OpenAI API key not set" },
  };
  const result = results[type];
  if (!result) return res.status(400).json({ success: false, error: "Invalid test type" });
  return res.json({ success: true, data: result });
}));

export default router;
