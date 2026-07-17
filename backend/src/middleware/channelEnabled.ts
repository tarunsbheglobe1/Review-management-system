import { Response, NextFunction } from "express";
import { prisma } from "../lib/prisma";
import { AuthRequest } from "./auth";

// Channels the Super Admin can fully activate/deactivate per tenant — these
// have no tenant-side credential/config path of their own (unlike
// Booking.com, which still has its own per-hotel "API Enabled" toggle on
// the tenant's own Settings page, so it's deliberately left out here rather
// than fighting that existing self-service control).
export type GatedChannel = "expedia" | "agoda" | "tripadvisor" | "airbnb";

export async function isChannelEnabled(businessId: string, channel: GatedChannel | "booking"): Promise<boolean> {
  switch (channel) {
    case "booking":
      return !!(await prisma.bookingComHotelConfig.findFirst({ where: { businessId, apiEnabled: true, deletedAt: null }, select: { id: true } }));
    case "expedia":
      return !!(await prisma.expediaPropertyConfig.findFirst({ where: { businessId, apiEnabled: true, deletedAt: null }, select: { id: true } }));
    case "agoda":
      return !!(await prisma.agodaPropertyConfig.findFirst({ where: { businessId, apiEnabled: true, deletedAt: null }, select: { id: true } }));
    case "tripadvisor":
      return !!(await prisma.tripAdvisorPropertyConfig.findFirst({ where: { businessId, apiEnabled: true, deletedAt: null }, select: { id: true } }));
    case "airbnb":
      return !!(await prisma.airbnbPropertyConfig.findFirst({ where: { businessId, apiEnabled: true, deletedAt: null }, select: { id: true } }));
  }
}

// Blocks every route below it for a tenant whose Super Admin hasn't
// activated this channel (or has since deactivated it) — pairs with the
// Sidebar hiding the nav entry, so a disabled channel is both invisible and
// inaccessible, not just cosmetically hidden.
export function requireChannelEnabled(channel: GatedChannel) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const enabled = await isChannelEnabled(req.businessId!, channel);
    if (!enabled) {
      return res.status(403).json({
        success: false,
        error: "This channel isn't enabled for your account — contact your Super Admin.",
        channelDisabled: true,
      });
    }
    next();
  };
}
