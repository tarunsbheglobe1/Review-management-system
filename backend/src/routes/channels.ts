import { Router, Response } from "express";
import { authenticate, requireTenant, AuthRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { isChannelEnabled } from "../middleware/channelEnabled";

const router = Router();
router.use(authenticate, requireTenant);

// GET /api/channels/status — which channels the Super Admin has activated
// for this tenant, so the Sidebar (and anything else) can hide the ones
// that aren't. Google isn't included here — it's OAuth-connected per-tenant
// rather than Super-Admin-toggled, so it's always shown.
router.get("/status", asyncHandler(async (req: AuthRequest, res: Response) => {
  const businessId = req.businessId!;
  const [booking, expedia, agoda, tripadvisor, airbnb] = await Promise.all([
    isChannelEnabled(businessId, "booking"),
    isChannelEnabled(businessId, "expedia"),
    isChannelEnabled(businessId, "agoda"),
    isChannelEnabled(businessId, "tripadvisor"),
    isChannelEnabled(businessId, "airbnb"),
  ]);
  return res.json({ success: true, data: { google: true, booking, expedia, agoda, tripadvisor, airbnb } });
}));

export default router;
