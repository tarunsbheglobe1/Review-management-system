import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import * as accessRepo from "../repositories/userPropertyAccessRepository";
import { param } from "../utils/requestHelpers";
import { z } from "zod";

interface PropertyRecord { id: string; name: string }

// GET /booking/property-access — every non-OWNER tenant user + their assigned properties,
// plus the full property list (for the assignment UI's checkboxes).
export async function listAccess(req: AuthRequest, res: Response) {
  const businessId = req.businessId!;

  const [assignments, propertiesRow] = await Promise.all([
    accessRepo.listAssignmentsForBusiness(businessId),
    prisma.settings.findFirst({ where: { businessId, section: "properties" } }),
  ]);

  const properties: PropertyRecord[] = propertiesRow ? JSON.parse(propertiesRow.data) : [];

  return res.json({ success: true, data: { users: assignments, properties } });
}

const assignSchema = z.object({ hotelIds: z.array(z.string()).default([]) });

// PUT /booking/property-access/:userId — replace a user's assigned properties (OWNER-only).
export async function setAccess(req: AuthRequest, res: Response) {
  const businessId = req.businessId!;
  const userId = param(req.params.userId);

  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Invalid request", details: parsed.error.errors });
  }

  const targetUser = await prisma.user.findFirst({ where: { id: userId, businessId } });
  if (!targetUser) return res.status(404).json({ success: false, error: "User not found in this tenant" });
  if (targetUser.role === "OWNER") {
    return res.status(400).json({ success: false, error: "OWNER users always have access to every property — nothing to assign." });
  }

  const hotelIds = await accessRepo.setAssignedHotels(userId, businessId, parsed.data.hotelIds);

  await AuditService.log({
    userId: req.user?.id,
    businessId,
    action: "SET_BOOKING_PROPERTY_ACCESS",
    entityType: "UserPropertyAccess",
    entityId: userId,
    newValues: { hotelIds },
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: { userId, assignedHotelIds: hotelIds } });
}
