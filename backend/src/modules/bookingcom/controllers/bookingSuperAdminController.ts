import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import * as configRepo from "../repositories/bookingConfigRepository";
import * as syncLogRepo from "../repositories/bookingSyncLogRepository";
import * as reviewRepo from "../repositories/bookingReviewRepository";
import * as propertyRepo from "../repositories/superAdminPropertyRepository";
import * as bookingComService from "../services/bookingComService";
import { resolveAuth, BookingAuthError } from "../auth/bookingAuth";
import { testConnection as apiTestConnection } from "../services/bookingApiClient";
import { maskUsername } from "../utils/encryption";
import { param, queryParam } from "../utils/requestHelpers";

export async function listConnections(_req: AuthRequest, res: Response) {
  const configs = await configRepo.listAllForSuperAdmin();

  const withCounts = await Promise.all(
    configs.map(async (c) => {
      const [reviewCount, failedSyncs] = await Promise.all([
        prisma.bookingComReview.count({ where: { businessId: c.businessId, hotelId: c.hotelId } }),
        prisma.bookingComSyncLog.count({ where: { businessId: c.businessId, hotelId: c.hotelId, status: "FAILED" } }),
      ]);
      return {
        id: c.id,
        businessId: c.businessId,
        businessName: c.business.name,
        businessSlug: c.business.slug,
        hotelId: c.hotelId,
        bookingHotelId: c.bookingHotelId,
        usernameMasked: maskUsername(c.username),
        environment: c.environment,
        apiEnabled: c.apiEnabled,
        autoSyncEnabled: c.autoSyncEnabled,
        healthStatus: c.healthStatus,
        lastSyncAt: c.lastSyncAt,
        lastSuccessfulSyncAt: c.lastSuccessfulSyncAt,
        lastError: c.lastError,
        reviewCount,
        failedSyncs,
      };
    }),
  );

  return res.json({ success: true, data: withCounts });
}

export async function getConnection(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  const logs = await syncLogRepo.list(config.businessId, config.hotelId);
  return res.json({ success: true, data: { config, logs } });
}

export async function getLogs(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  const logs = await syncLogRepo.list(config.businessId, config.hotelId);
  return res.json({ success: true, data: logs });
}

export async function setEnabled(req: AuthRequest, res: Response, enabled: boolean) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  const updated = await configRepo.setEnabledById(config.id, enabled);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: enabled ? "SUPERADMIN_ENABLE_BOOKING" : "SUPERADMIN_DISABLE_BOOKING",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `${enabled ? "Enabled" : "Disabled"} Booking.com integration for ${config.business.name} / hotel ${config.hotelId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: updated });
}

export async function testConnectionHandler(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  try {
    const auth = await resolveAuth(config.businessId, config.hotelId);
    const result = await apiTestConnection(auth);

    await AuditService.log({
      superAdminId: req.superAdmin!.id,
      action: "SUPERADMIN_TEST_BOOKING_CONNECTION",
      entityType: "BookingComHotelConfig",
      entityId: config.id,
      description: result.message,
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: result.ok, message: result.message });
  } catch (err) {
    const message = err instanceof BookingAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function forceSync(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  const result = await bookingComService.syncHotel(config.businessId, config.hotelId, "manual");

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_FORCE_SYNC_BOOKING",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `Forced sync for ${config.business.name} / hotel ${config.hotelId}: ${result.status}`,
    newValues: result,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: result });
}

// GET /superadmin/bookingcom/reviews — every review across every tenant.
export async function listAllReviews(req: AuthRequest, res: Response) {
  const result = await reviewRepo.listForSuperAdmin({
    businessId: queryParam(req.query.businessId),
    hotelId: queryParam(req.query.hotelId),
    search: queryParam(req.query.search),
    page: queryParam(req.query.page),
    limit: queryParam(req.query.limit),
  });
  return res.json({ success: true, data: result });
}

// GET /superadmin/bookingcom/reviews/:id — a single review, any tenant.
export async function getAnyReview(req: AuthRequest, res: Response) {
  const review = await reviewRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!review) return res.status(404).json({ success: false, error: "Review not found" });
  return res.json({ success: true, data: review });
}

// GET /superadmin/bookingcom/properties — every property across every tenant
// (whether or not Booking.com has been configured for it yet).
export async function listAllProperties(_req: AuthRequest, res: Response) {
  const properties = await propertyRepo.listAllProperties();
  return res.json({ success: true, data: properties });
}

export async function resetCredentials(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  const updated = await configRepo.resetCredentialsById(config.id);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_RESET_BOOKING_CREDENTIALS",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `Reset Booking.com credentials for ${config.business.name} / hotel ${config.hotelId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: updated, message: "Credentials reset. The tenant must reconnect." });
}
