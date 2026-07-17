import { Router, Response } from "express";
import { prisma } from "../../lib/prisma";
import { authenticateSuperAdmin, AuthRequest } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/errorHandler";

const router = Router();
router.use(authenticateSuperAdmin);

// GET /api/superadmin/google — Google connection status for every tenant.
// Google is OAuth-connected per-tenant (GoogleAuth, one row per business),
// not a multi-property adapter like the other OTA channels — there is no
// create/enable/disable action here, this is read-only visibility so
// Google shows up alongside the other channels in the Channel/Property
// Dashboards instead of silently being absent from those lists.
router.get("/", asyncHandler(async (_req: AuthRequest, res: Response) => {
  const businesses = await prisma.business.findMany({
    where: { deletedAt: null },
    select: {
      id: true,
      name: true,
      placeId: true,
      // Not @unique on GoogleAuth.businessId, so this is technically a list —
      // in practice a business has at most one; take the most recently updated.
      legacyGoogleAuth: {
        select: { isConnected: true, accountName: true, locationName: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 1,
      },
    },
  });

  const data = businesses.map((b) => {
    const auth = b.legacyGoogleAuth[0];
    return {
      businessId: b.id,
      businessName: b.name,
      placeId: b.placeId,
      isConnected: auth?.isConnected ?? false,
      accountName: auth?.accountName ?? null,
      locationName: auth?.locationName ?? null,
      updatedAt: auth?.updatedAt ?? null,
    };
  });

  return res.json({ success: true, data });
}));

export default router;
