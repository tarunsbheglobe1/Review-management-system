import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import { PropertyService } from "../../../services/PropertyService";
import * as configRepo from "../repositories/tripadvisorConfigRepository";
import * as syncLogRepo from "../repositories/tripadvisorSyncLogRepository";
import * as reviewRepo from "../repositories/tripadvisorReviewRepository";
import { tripadvisorSyncQueue } from "../../../lib/queue";
import { resolveAuth, resolveGlobalAuth, TripAdvisorAuthError } from "../auth/tripadvisorAuth";
import { testConnection as apiTestConnection, searchLocations as apiSearchLocations } from "../services/tripadvisorApiClient";
import { param, queryParam } from "../../bookingcom/utils/requestHelpers";
import { createTripAdvisorPropertySchema, updateTripAdvisorPropertySchema } from "../validators/tripadvisor.validators";

// How an admin finds a location's numeric TripAdvisor id before adding a
// property, rather than needing to already know it.
export async function searchLocations(req: AuthRequest, res: Response) {
  const query = queryParam(req.query.query);
  if (!query) return res.status(400).json({ success: false, error: "query is required" });

  try {
    const auth = await resolveGlobalAuth();
    const results = await apiSearchLocations(auth, query, queryParam(req.query.category));
    return res.json({ success: true, data: results });
  } catch (err) {
    const message = err instanceof TripAdvisorAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function listConnections(_req: AuthRequest, res: Response) {
  const configs = await configRepo.listAllForSuperAdmin();

  const withCounts = await Promise.all(
    configs.map(async (c) => {
      const [reviewCount, failedSyncs] = await Promise.all([
        prisma.tripAdvisorReview.count({ where: { businessId: c.businessId, hotelId: c.hotelId } }),
        prisma.tripAdvisorSyncLog.count({ where: { businessId: c.businessId, hotelId: c.hotelId, status: "FAILED" } }),
      ]);
      return {
        id: c.id,
        businessId: c.businessId,
        businessName: c.business.name,
        businessSlug: c.business.slug,
        hotelId: c.hotelId,
        propertyId: c.propertyId,
        propertyName: c.propertyName,
        reviewUrl: c.reviewUrl,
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
    action: enabled ? "SUPERADMIN_ENABLE_TRIPADVISOR" : "SUPERADMIN_DISABLE_TRIPADVISOR",
    entityType: "TripAdvisorPropertyConfig",
    entityId: config.id,
    description: `${enabled ? "Enabled" : "Disabled"} TripAdvisor integration for ${config.business.name} / location ${config.propertyId}`,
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
      action: "SUPERADMIN_TEST_TRIPADVISOR_CONNECTION",
      entityType: "TripAdvisorPropertyConfig",
      entityId: config.id,
      description: result.message,
      ...AuditService.fromRequest(req),
    });

    return res.json({ success: result.ok, message: result.message });
  } catch (err) {
    const message = err instanceof TripAdvisorAuthError ? err.message : err instanceof Error ? err.message : String(err);
    return res.status(400).json({ success: false, error: message });
  }
}

export async function forceSync(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Connection not found" });

  // fullResync re-applies the full backfill window instead of only pulling
  // reviews since this property's last successful sync — how to re-pull
  // older review history on demand (e.g. a location whose first sync only
  // picked up its most recent handful of reviews).
  const fullResync = req.body?.fullResync === true;

  await tripadvisorSyncQueue.add(
    "sync-property",
    { type: "sync-property", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "manual", fullResync },
    { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
  );

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_FORCE_SYNC_TRIPADVISOR",
    entityType: "TripAdvisorPropertyConfig",
    entityId: config.id,
    description: `Queued ${fullResync ? "full resync" : "sync"} for ${config.business.name} / location ${config.propertyId}`,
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
  const parsed = createTripAdvisorPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  const tenant = await prisma.business.findFirst({ where: { id: input.tenantId, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const duplicate = await configRepo.findByPropertyId(input.propertyId);
  if (duplicate) {
    return res.status(409).json({ success: false, error: "Property already exists", message: "A property with this Location ID is already connected." });
  }

  const effectiveInput = { ...input, propertyName: input.propertyName?.trim() || tenant.name };

  const deleted = await configRepo.findDeletedByPropertyId(input.propertyId);

  let config;
  if (deleted && deleted.businessId === tenant.id) {
    config = await configRepo.reviveProperty(deleted.id, effectiveInput);
  } else {
    if (deleted) {
      // Cross-tenant reassignment: the old soft-deleted row belongs to a
      // different tenant. Its deletion is already permanently recorded in
      // the audit log independent of the row itself, so hard-deleting it
      // here to free the propertyId slot doesn't lose that history — it
      // just lets a Super Admin explicitly move a Location ID to a new
      // tenant, logged as its own distinct audit event (not silent).
      const previousTenant = await prisma.business.findUnique({ where: { id: deleted.businessId }, select: { name: true } });
      await configRepo.hardDeleteById(deleted.id);
      await AuditService.log({
        superAdminId: req.superAdmin!.id,
        action: "SUPERADMIN_REASSIGN_TRIPADVISOR_PROPERTY",
        entityType: "TripAdvisorPropertyConfig",
        entityId: deleted.id,
        description: `Freed TripAdvisor location ${input.propertyId} from previously-deleted tenant "${previousTenant?.name ?? deleted.businessId}" to reassign it to ${tenant.name}`,
        ...AuditService.fromRequest(req),
      });
    }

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
    action: "SUPERADMIN_CREATE_TRIPADVISOR_PROPERTY",
    entityType: "TripAdvisorPropertyConfig",
    entityId: config.id,
    description: `Added TripAdvisor property "${effectiveInput.propertyName}" (location ${input.propertyId}) for ${tenant.name}`,
    newValues: effectiveInput,
    ...AuditService.fromRequest(req),
  });

  // This is a connectivity check only, not a content sync — recordConnectionCheck
  // (unlike recordSyncOutcome) never touches lastSuccessfulSyncAt, so the
  // property's real first sync still gets the full backfill window instead
  // of a falsely-narrowed incremental one.
  let message = "Property added successfully.";
  try {
    const auth = await resolveAuth(tenant.id, config.hotelId);
    const result = await apiTestConnection(auth);
    config = await configRepo.recordConnectionCheck(config.id, {
      success: result.ok,
      error: result.ok ? undefined : result.message,
      healthStatus: result.ok ? "healthy" : "error",
    });
    if (!result.ok) message = "Unable to connect to TripAdvisor. Please verify the Location ID.";
  } catch (err) {
    const errMessage = err instanceof TripAdvisorAuthError ? err.message : err instanceof Error ? err.message : String(err);
    config = await configRepo.recordConnectionCheck(config.id, { success: false, error: errMessage, healthStatus: "error" });
    message = "Unable to connect to TripAdvisor. Please verify the Location ID.";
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

  const parsed = updateTripAdvisorPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  if (input.propertyId && input.propertyId !== config.propertyId) {
    const duplicate = await configRepo.findByPropertyId(input.propertyId, config.id);
    if (duplicate) {
      return res.status(409).json({ success: false, error: "Property already exists", message: "A property with this Location ID is already connected." });
    }
  }

  if (input.propertyName && input.propertyName !== config.propertyName) {
    await PropertyService.update(config.businessId, config.hotelId, { name: input.propertyName }).catch(() => undefined);
  }

  const updated = await configRepo.updateProperty(config.id, input);

  const [reviewCount, failedSyncs] = await Promise.all([
    prisma.tripAdvisorReview.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId } }),
    prisma.tripAdvisorSyncLog.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId, status: "FAILED" } }),
  ]);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_UPDATE_TRIPADVISOR_PROPERTY",
    entityType: "TripAdvisorPropertyConfig",
    entityId: updated.id,
    description: `Updated TripAdvisor property for ${updated.business.name} / location ${updated.propertyId}`,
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
    action: "SUPERADMIN_DELETE_TRIPADVISOR_PROPERTY",
    entityType: "TripAdvisorPropertyConfig",
    entityId: config.id,
    description: `Removed TripAdvisor property for ${config.business.name} / location ${config.propertyId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Property deleted" });
}
