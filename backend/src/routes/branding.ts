import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../middleware/errorHandler";

const router = Router();

const DEFAULTS = {
  appName:      "eGlobe Reviews",
  logoUrl:      "",
  faviconUrl:   "",
  primaryColor: "#7C3AED",
};

// GET /api/branding — public, no auth. Platform-wide white-label settings
// (name/logo/favicon/color) set by the Super Admin, consumed by the tenant app.
router.get("/", asyncHandler(async (_req, res: Response) => {
  const row  = await prisma.globalSetting.findUnique({ where: { section: "branding" } });
  const data = row ? { ...DEFAULTS, ...JSON.parse(row.data) } : { ...DEFAULTS };
  return res.json({ success: true, data });
}));

export default router;
