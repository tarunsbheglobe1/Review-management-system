import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import { PropertyService } from "../../../services/PropertyService";
import * as configRepo from "../repositories/airbnbConfigRepository";
import * as syncLogRepo from "../repositories/airbnbSyncLogRepository";
import * as reviewRepo from "../repositories/airbnbReviewRepository";
import { airbnbSyncQueue } from "../../../lib/queue";
import { resolveAuth, AirbnbAuthError } from "../auth/airbnbAuth";
import { testConnection as apiTestConnection, runCertificationCheck } from "../services/airbnbApiClient";
import { param, queryParam } from "../../bookingcom/utils/requestHelpers";
import { createAirbnbPropertySchema, updateAirbnbPropertySchema } from "../validators/airbnb.validators";

// oauthTokenEncrypted is an AES-256-GCM blob, never plaintext — but there's
// no reason to ever let it leave the server in a JSON response (same
// credential-leak class of bug fixed on the Booking.com module).
function omitCredentials<T extends { oauthTokenEncrypted?: string | null }>(config: T): Omit<T, "oauthTokenEncrypted"> & { hasOauthToken: boolean } {
  const { oauthTokenEncrypted, ...rest } = config;
  return { ...rest, hasOauthToken: !!oauthTokenEncrypted };
}

export async function listConnections(_req: AuthRequest, res: Response) {
  const configs = await configRepo.listAllForSuperAdmin();

  const withCounts = await Promise.all(
    configs.map(async (c) => {
      const [reviewCount, failedSyncs] = await Promise.all([
        prisma.airbnbReview.count({ where: { businessId: c.businessId, hotelId: c.hotelId } }),
        prisma.airbnbSyncLog.count({ where: { businessId: c.businessId, hotelId: c.hotelId, status: "FAILED" } }),
      ]);
      return {
        ...omitCredentials(c),
        businessName: c.business.name,
        businessSlug: c.business.slug,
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
  return res.json({ success: true, data: { config: omitCredentials(config), logs } });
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
    action: enabled ? "SUPERADMIN_ENABLE_AIRBNB" : "SUPERADMIN_DISABLE_AIRBNB",
    entityType: "AirbnbPropertyConfig",
    entityId: config.id,
    description: `${enabled ? "Enabled" : "Disabled"} Airbnb integration for ${config.business.name} / listing ${config.propertyId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, data: omitCredentials(updated) });
}

export async function testConnectionHandler(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  try {
    const auth = await resolveAuth(config.businessId, config.hotelId);
    const result = await apiTestConnection(auth);

    await AuditService.log({
      superAdminId: req.superAdmin!.id,
      action: "SUPERADMIN_TEST_AIRBNB_CONNECTION",
      entityType: "AirbnbPropertyConfig",
      entityId: config.id,
      description: result.message,
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: result.ok, message: result.message });
  } catch (err) {
    const message = err instanceof AirbnbAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

// Runs Airbnb's two "Get Reviews" feature certification test cases
// (GET listing_reviews?reviewer_role=host&include_hidden=true, and
// GET rating_stats?listing_id=...) against this property's real credentials
// so the result can be checked against Airbnb's own pass criteria before/while
// their team reviews certification for app 1213 "Direct Hotels".
export async function certificationCheckHandler(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  try {
    const auth = await resolveAuth(config.businessId, config.hotelId);
    const result = await runCertificationCheck(auth);

    await AuditService.log({
      superAdminId: req.superAdmin!.id,
      action: "SUPERADMIN_AIRBNB_CERTIFICATION_CHECK",
      entityType: "AirbnbPropertyConfig",
      entityId: config.id,
      description: `GET_REVIEWS cert check for ${config.business.name} / listing ${config.propertyId}: reviews=${result.getReviews.ok ? "pass" : "fail"}, rating_stats=${result.ratingStats.ok ? "pass" : "fail"}`,
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof AirbnbAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function forceSync(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  await airbnbSyncQueue.add(
    "sync-property",
    { type: "sync-property", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "manual" },
    { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
  );

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_FORCE_SYNC_AIRBNB",
    entityType: "AirbnbPropertyConfig",
    entityId: config.id,
    description: `Queued sync for ${config.business.name} / listing ${config.propertyId}`,
    ...AuditService.fromRequest(req),
  });

  return res.status(202).json({ success: true, data: { queued: true }, message: "Sync queued — check Sync Logs for progress." });
}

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

export async function createProperty(req: AuthRequest, res: Response) {
  const parsed = createAirbnbPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  const tenant = await prisma.business.findFirst({ where: { id: input.tenantId, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const duplicate = await configRepo.findByPropertyId(input.propertyId);
  if (duplicate) {
    return res.status(409).json({ success: false, error: "Property already exists", message: "A listing with this Listing ID is already connected." });
  }

  const effectiveInput = { ...input, propertyName: input.propertyName?.trim() || tenant.name };

  // A soft-deleted config still occupies the unique propertyId slot in the
  // DB, so re-adding a previously-deleted property must revive that row
  // instead of inserting a new one (which would hit the unique constraint).
  const deleted = await configRepo.findDeletedByPropertyId(input.propertyId);

  let config;
  if (deleted && deleted.businessId === tenant.id) {
    config = await configRepo.reviveProperty(deleted.id, effectiveInput);
  } else if (deleted) {
    return res.status(409).json({
      success: false,
      error: "Property already exists",
      message: "This Listing ID was previously connected to a different tenant and deleted. Contact support to free it up.",
    });
  } else {
    const property = await PropertyService.create(tenant.id, { name: effectiveInput.propertyName });
    try {
      config = await configRepo.createProperty(property.id, effectiveInput);
    } catch (err) {
      await PropertyService.delete(tenant.id, property.id).catch(() => undefined);
      throw err;
    }
  }

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_CREATE_AIRBNB_PROPERTY",
    entityType: "AirbnbPropertyConfig",
    entityId: config.id,
    description: `Added Airbnb listing "${effectiveInput.propertyName}" (listing ${input.propertyId}) for ${tenant.name}`,
    newValues: { ...effectiveInput, oauthToken: "[redacted]" },
    ...AuditService.fromRequest(req),
  });

  let message = "Property added successfully.";
  try {
    const auth = await resolveAuth(tenant.id, config.hotelId);
    const result = await apiTestConnection(auth);
    config = await configRepo.recordSyncOutcome(config.id, {
      success: result.ok,
      error: result.ok ? undefined : result.message,
      healthStatus: result.ok ? "healthy" : "error",
    });
    if (!result.ok) message = "Unable to connect to Airbnb. Please verify the Listing ID and OAuth token.";
  } catch (err) {
    const errMessage = err instanceof AirbnbAuthError ? err.message : err instanceof Error ? err.message : String(err);
    config = await configRepo.recordSyncOutcome(config.id, { success: false, error: errMessage, healthStatus: "error" });
    message = "Unable to connect to Airbnb. Please verify the Listing ID and OAuth token.";
  }

  return res.status(201).json({
    success: true,
    property: { ...omitCredentials(config), reviewCount: 0, failedSyncs: 0 },
    message,
  });
}

export async function updateProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  const parsed = updateAirbnbPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  if (input.propertyId && input.propertyId !== config.propertyId) {
    const duplicate = await configRepo.findByPropertyId(input.propertyId, config.id);
    if (duplicate) {
      return res.status(409).json({ success: false, error: "Property already exists", message: "A listing with this Listing ID is already connected." });
    }
  }

  if (input.propertyName && input.propertyName !== config.propertyName) {
    await PropertyService.update(config.businessId, config.hotelId, { name: input.propertyName }).catch(() => undefined);
  }

  const updated = await configRepo.updateProperty(config.id, input);

  const [reviewCount, failedSyncs] = await Promise.all([
    prisma.airbnbReview.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId } }),
    prisma.airbnbSyncLog.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId, status: "FAILED" } }),
  ]);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_UPDATE_AIRBNB_PROPERTY",
    entityType: "AirbnbPropertyConfig",
    entityId: updated.id,
    description: `Updated Airbnb listing for ${updated.business.name} / listing ${updated.propertyId}`,
    newValues: { ...input, oauthToken: input.oauthToken ? "[redacted]" : undefined },
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, property: { ...omitCredentials(updated), reviewCount, failedSyncs } });
}

export async function deleteProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  await configRepo.softDeleteProperty(config.id);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_DELETE_AIRBNB_PROPERTY",
    entityType: "AirbnbPropertyConfig",
    entityId: config.id,
    description: `Removed Airbnb listing for ${config.business.name} / listing ${config.propertyId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Property deleted" });
}
