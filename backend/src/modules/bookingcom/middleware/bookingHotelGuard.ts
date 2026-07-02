import { Response, NextFunction } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { prisma } from "../../../lib/prisma";
import { param } from "../utils/requestHelpers";
import { resolveHotelScope } from "../services/bookingAccessControl";

interface PropertyRecord { id: string }

// Validates that :hotelId in the route actually belongs to the
// authenticated tenant (req.businessId) — defense against IDOR even
// though every repository call also filters by businessId — and, for
// non-OWNER users, that the hotel is one they've been explicitly granted
// access to.
export async function bookingHotelGuard(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const hotelId = param(req.params.hotelId);
  const businessId = req.businessId;

  if (!hotelId || !businessId) {
    res.status(400).json({ success: false, error: "Missing hotel or tenant context" });
    return;
  }

  const row = await prisma.settings.findFirst({ where: { businessId, section: "properties" } });
  const properties = row ? (JSON.parse(row.data) as PropertyRecord[]) : [];

  if (!properties.some((p) => p.id === hotelId)) {
    res.status(404).json({ success: false, error: "Hotel/property not found for this tenant" });
    return;
  }

  const scope = await resolveHotelScope(req);
  if (!scope.unrestricted && !scope.hotelIds.includes(hotelId)) {
    res.status(403).json({ success: false, error: "You do not have access to this property." });
    return;
  }

  next();
}
