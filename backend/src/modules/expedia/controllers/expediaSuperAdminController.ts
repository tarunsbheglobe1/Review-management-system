import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import { PropertyService } from "../../../services/PropertyService";
import * as configRepo from "../repositories/expediaConfigRepository";
import * as syncLogRepo from "../repositories/expediaSyncLogRepository";
import * as reviewRepo from "../repositories/expediaReviewRepository";
import * as propertyRepo from "../../bookingcom/repositories/superAdminPropertyRepository";
import { expediaSyncQueue } from "../../../lib/queue";
import { resolveAuth, ExpediaAuthError } from "../auth/expediaAuth";
import { testConnection as apiTestConnection } from "../services/expediaApiClient";
import { param, queryParam } from "../../bookingcom/utils/requestHelpers";
import { createExpediaPropertySchema, updateExpediaPropertySchema } from "../validators/expedia.validators";

export async function listConnections(_req: AuthRequest, res: Response) {
  const configs = await configRepo.listAllForSuperAdmin();

  const withCounts = await Promise.all(
    configs.map(async (c) => {
      const [reviewCount, failedSyncs] = await Promise.all([
        prisma.expediaReview.count({ where: { businessId: c.businessId, hotelId: c.hotelId } }),
        prisma.expediaSyncLog.count({ where: { businessId: c.businessId, hotelId: c.hotelId, status: "FAILED" } }),
      ]);
      return {
        id: c.id,
        businessId: c.businessId,
        businessName: c.business.name,
        businessSlug: c.business.slug,
        hotelId: c.hotelId,
        propertyId: c.propertyId,
        propertyName: c.propertyName,
        environment: c.environment,
        apiEnabled: c.apiEnabled,
        autoSyncEnabled: c.autoSyncEnabled,
        syncIntervalMinutes: c.syncIntervalMinutes,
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
    action: enabled ? "SUPERADMIN_ENABLE_EXPEDIA" : "SUPERADMIN_DISABLE_EXPEDIA",
    entityType: "ExpediaPropertyConfig",
    entityId: config.id,
    description: `${enabled ? "Enabled" : "Disabled"} Expedia integration for ${config.business.name} / property ${config.propertyId}`,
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
      action: "SUPERADMIN_TEST_EXPEDIA_CONNECTION",
      entityType: "ExpediaPropertyConfig",
      entityId: config.id,
      description: result.message,
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: result.ok, message: result.message });
  } catch (err) {
    const message = err instanceof ExpediaAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function forceSync(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  await expediaSyncQueue.add(
    "sync-property",
    { type: "sync-property", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "manual" },
    { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
  );

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_FORCE_SYNC_EXPEDIA",
    entityType: "ExpediaPropertyConfig",
    entityId: config.id,
    description: `Queued sync for ${config.business.name} / property ${config.propertyId}`,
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

// GET /superadmin/expedia/properties — reuses the same cross-channel property
// repository the Booking.com console uses, since it already annotates every
// tenant property with both Booking.com and Expedia connection status.
export async function listAllProperties(_req: AuthRequest, res: Response) {
  const properties = await propertyRepo.listAllProperties();
  return res.json({ success: true, data: properties });
}

export async function createProperty(req: AuthRequest, res: Response) {
  const parsed = createExpediaPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  const tenant = await prisma.business.findFirst({ where: { id: input.tenantId, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const duplicate = await configRepo.findByPropertyId(input.propertyId);
  if (duplicate) {
    return res.status(409).json({ success: false, error: "Property already exists", message: "A property with this Property ID is already connected." });
  }

  const effectiveInput = { ...input, propertyName: input.propertyName?.trim() || tenant.name };

  // A soft-deleted config still occupies the unique propertyId slot in the
  // DB, so re-adding a previously-deleted property must revive that row
  // instead of inserting a new one (which would hit the unique constraint).
  // Only revive within the same tenant — a soft-deleted row left behind by a
  // different tenant is a genuine cross-tenant conflict, not a re-add.
  const deleted = await configRepo.findDeletedByPropertyId(input.propertyId);

  let config;
  if (deleted && deleted.businessId === tenant.id) {
    config = await configRepo.reviveProperty(deleted.id, effectiveInput);
  } else if (deleted) {
    return res.status(409).json({
      success: false,
      error: "Property already exists",
      message: "This Property ID was previously connected to a different tenant and deleted. Contact support to free it up.",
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
    action: "SUPERADMIN_CREATE_EXPEDIA_PROPERTY",
    entityType: "ExpediaPropertyConfig",
    entityId: config.id,
    description: `Added Expedia property "${effectiveInput.propertyName}" (property ${input.propertyId}) for ${tenant.name}`,
    newValues: effectiveInput,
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
    if (!result.ok) message = "Unable to connect to Expedia. Please verify the Property ID and platform API credentials.";
  } catch (err) {
    const errMessage = err instanceof ExpediaAuthError ? err.message : err instanceof Error ? err.message : String(err);
    config = await configRepo.recordSyncOutcome(config.id, { success: false, error: errMessage, healthStatus: "error" });
    message = "Unable to connect to Expedia. Please verify the Property ID and platform API credentials.";
  }

  return res.status(201).json({
    success: true,
    property: { ...config, reviewCount: 0, failedSyncs: 0 },
    message,
  });
}

export async function updateProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  const parsed = updateExpediaPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  if (input.propertyId && input.propertyId !== config.propertyId) {
    const duplicate = await configRepo.findByPropertyId(input.propertyId, config.id);
    if (duplicate) {
      return res.status(409).json({ success: false, error: "Property already exists", message: "A property with this Property ID is already connected." });
    }
  }

  if (input.propertyName && input.propertyName !== config.propertyName) {
    await PropertyService.update(config.businessId, config.hotelId, { name: input.propertyName }).catch(() => undefined);
  }

  const updated = await configRepo.updateProperty(config.id, input);

  const [reviewCount, failedSyncs] = await Promise.all([
    prisma.expediaReview.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId } }),
    prisma.expediaSyncLog.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId, status: "FAILED" } }),
  ]);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_UPDATE_EXPEDIA_PROPERTY",
    entityType: "ExpediaPropertyConfig",
    entityId: updated.id,
    description: `Updated Expedia property for ${updated.business.name} / property ${updated.propertyId}`,
    newValues: input,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, property: { ...updated, reviewCount, failedSyncs } });
}

export async function deleteProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  await configRepo.softDeleteProperty(config.id);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_DELETE_EXPEDIA_PROPERTY",
    entityType: "ExpediaPropertyConfig",
    entityId: config.id,
    description: `Removed Expedia property for ${config.business.name} / property ${config.propertyId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Property deleted" });
}
