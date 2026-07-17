import { Router, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { ReviewQrService, ReviewQrCode } from "../services/ReviewQrService";
import { PropertyService } from "../services/PropertyService";
import { param } from "../modules/bookingcom/utils/requestHelpers";

const router = Router();
router.use(authenticate, requireTenant);

const CHANNELS = ["google", "booking", "expedia", "agoda", "tripadvisor", "custom"] as const;

const createSchema = z.object({
  label:   z.string().trim().min(1).max(100),
  channel: z.enum(CHANNELS).default("custom"),
  url:     z.string().trim().url("Must be a valid URL"),
});

const updateSchema = createSchema.partial();

function googleWriteReviewUrl(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${placeId}`;
}

// Generic "auto QR" sync: ensures at most one auto-generated, non-deletable
// entry per channel, created from a Super-Admin-managed source of truth
// (never something the tenant types in) and kept up to date if that source
// changes. Used for Google (Business.placeId) and TripAdvisor
// (TripAdvisorPropertyConfig.reviewUrl) below — every future auto-sourced
// channel should slot in the same way.
async function ensureAutoQr(businessId: string, codes: ReviewQrCode[], channel: string, label: string, url: string | null): Promise<ReviewQrCode[]> {
  const existing = codes.find((c) => c.auto && c.channel === channel);
  if (!url) return codes; // nothing to show yet (e.g. Place ID / review URL not set up)

  if (!existing) {
    const entry = await ReviewQrService.create(businessId, { label, channel, url, auto: true });
    return [...codes, entry];
  }
  if (existing.url !== url) {
    const updated = await ReviewQrService.update(businessId, existing.id, { url });
    return codes.map((c) => (c.id === existing.id && updated ? updated : c));
  }
  return codes;
}

// GET /api/review-qr — list this tenant's saved review-link QR codes
router.get("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  let codes = await ReviewQrService.getAll(businessId);

  const biz = await prisma.business.findUnique({ where: { id: businessId }, select: { placeId: true } });
  codes = await ensureAutoQr(businessId, codes, "google", "Google Review", biz?.placeId ? googleWriteReviewUrl(biz.placeId) : null);

  // Sourced from the tenant's active property's TripAdvisor config —
  // reviewUrl is set once by the Super Admin (see tripadvisorSuperAdminController),
  // since Terra's API has no reliably-enabled endpoint to derive it from and
  // a public review URL should never be guessed/constructed.
  const activeId = await PropertyService.getActiveId(businessId);
  if (activeId) {
    const taConfig = await prisma.tripAdvisorPropertyConfig.findFirst({
      where: { businessId, hotelId: activeId, deletedAt: null },
      select: { reviewUrl: true },
    });
    codes = await ensureAutoQr(businessId, codes, "tripadvisor", "TripAdvisor Review", taConfig?.reviewUrl ?? null);
  }

  return res.json({ success: true, data: codes });
}));

// POST /api/review-qr — save a new review-link QR code
router.post("/", asyncHandler(async (req: AuthRequest, res: Response) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const entry = await ReviewQrService.create(req.businessId!, parsed.data);
  return res.status(201).json({ success: true, data: entry });
}));

// PUT /api/review-qr/:id — edit label/channel/url
router.put("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const id = param(req.params.id);

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }

  const existing = (await ReviewQrService.getAll(businessId)).find((c) => c.id === id);
  if (!existing) return res.status(404).json({ success: false, error: "Not found" });
  if (existing.auto) {
    return res.status(400).json({ success: false, error: "This QR code is generated automatically from your property setup and can't be edited." });
  }

  const updated = await ReviewQrService.update(businessId, id, parsed.data);
  if (!updated) return res.status(404).json({ success: false, error: "Not found" });
  return res.json({ success: true, data: updated });
}));

// DELETE /api/review-qr/:id
router.delete("/:id", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const id = param(req.params.id);

  const codes = await ReviewQrService.getAll(businessId);
  const target = codes.find((c) => c.id === id);
  if (!target) return res.status(404).json({ success: false, error: "Not found" });
  if (target.auto) {
    return res.status(400).json({
      success: false,
      error: "This QR code is generated automatically from your property setup and can't be deleted — it stays in sync automatically.",
    });
  }

  await ReviewQrService.remove(businessId, id);
  return res.json({ success: true, message: "Deleted" });
}));

export default router;
