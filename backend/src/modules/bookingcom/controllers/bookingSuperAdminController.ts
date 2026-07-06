import { Response } from "express";
import { AuthRequest } from "../../../middleware/auth";
import { AuditService } from "../../../services/AuditService";
import { prisma } from "../../../lib/prisma";
import { PropertyService } from "../../../services/PropertyService";
import * as configRepo from "../repositories/bookingConfigRepository";
import * as syncLogRepo from "../repositories/bookingSyncLogRepository";
import * as reviewRepo from "../repositories/bookingReviewRepository";
import * as propertyRepo from "../repositories/superAdminPropertyRepository";
import * as scoreRepo from "../repositories/bookingPropertyScoreRepository";
import { bookingSyncQueue } from "../../../lib/queue";
import { resolveAuth, BookingAuthError } from "../auth/bookingAuth";
import { testConnection as apiTestConnection, fetchPropertyScore } from "../services/bookingApiClient";
import { maskUsername } from "../utils/encryption";
import { param, queryParam } from "../utils/requestHelpers";
import { createHotelPropertySchema, updateHotelPropertySchema } from "../validators/booking.validators";

// The encrypted credentials blob has no legitimate reason to leave the
// server — even AES-256-GCM ciphertext shouldn't be handed to the browser.
function omitCredentials<T extends { credentialsEncrypted?: string | null }>(config: T): Omit<T, "credentialsEncrypted"> {
  const { credentialsEncrypted: _drop, ...rest } = config;
  return rest;
}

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
        propertyName: c.propertyName,
        usernameMasked: maskUsername(c.username),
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

  const full = req.body?.full === true;

  // Same reasoning as the tenant-facing trigger: a full history sync can take
  // far longer than an HTTP request should block for, so queue it and let the
  // admin watch progress via the sync logs list instead.
  await bookingSyncQueue.add(
    "sync-hotel",
    { type: "sync-hotel", businessId: config.businessId, hotelId: config.hotelId, triggeredBy: "manual", fullResync: full },
    { attempts: 3, backoff: { type: "exponential", delay: 5000 } },
  );

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_FORCE_SYNC_BOOKING",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `Queued ${full ? "full" : "incremental"} sync for ${config.business.name} / hotel ${config.hotelId}`,
    ...AuditService.fromRequest(req),
  });

  return res.status(202).json({ success: true, data: { queued: true, full }, message: "Sync queued — check Sync Logs for progress." });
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

// POST /superadmin/bookingcom/properties — "Add Booking.com Property".
// Creates a fresh tenant property (PropertyService) plus its Booking.com hotel
// config, then synchronously tests the connection so the UI can reflect the
// real status right away instead of leaving it "Pending" until the next sync.
export async function createProperty(req: AuthRequest, res: Response) {
  const parsed = createHotelPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  const tenant = await prisma.business.findFirst({ where: { id: input.tenantId, deletedAt: null } });
  if (!tenant) return res.status(404).json({ success: false, error: "Tenant not found" });

  const duplicate = await configRepo.findByBookingHotelId(input.hotelId);
  if (duplicate) {
    return res.status(409).json({ success: false, error: "Hotel already exists", message: "A property with this Hotel ID is already connected." });
  }

  // Only Tenant + Hotel ID come from the Super Admin — property name defaults
  // to the tenant's own business name (the common case: one tenant, one hotel).
  const effectiveInput = { ...input, propertyName: input.propertyName?.trim() || tenant.name };

  // A soft-deleted config still occupies the unique bookingHotelId slot in
  // the DB, so re-adding a previously-deleted hotel must revive that row
  // instead of inserting a new one (which would hit the unique constraint).
  // Only revive within the same tenant — a soft-deleted row left behind by a
  // different tenant is a genuine cross-tenant conflict, not a re-add.
  const deleted = await configRepo.findDeletedByBookingHotelId(input.hotelId);

  let config;
  if (deleted && deleted.businessId === tenant.id) {
    config = await configRepo.reviveProperty(deleted.id, effectiveInput);
  } else if (deleted) {
    return res.status(409).json({
      success: false,
      error: "Hotel already exists",
      message: "This Hotel ID was previously connected to a different tenant and deleted. Contact support to free it up.",
    });
  } else {
    const property = await PropertyService.create(tenant.id, { name: effectiveInput.propertyName });
    try {
      config = await configRepo.createProperty(property.id, effectiveInput);
    } catch (err) {
      // Don't leave an orphaned property behind if the hotel-config insert fails
      // (e.g. a race on the unique bookingHotelId index).
      await PropertyService.delete(tenant.id, property.id).catch(() => undefined);
      throw err;
    }
  }

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_CREATE_BOOKING_PROPERTY",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `Added Booking.com property "${effectiveInput.propertyName}" (hotel ${input.hotelId}) for ${tenant.name}`,
    newValues: { ...effectiveInput, password: undefined },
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

    if (result.ok) {
      try {
        const score = await fetchPropertyScore(auth);
        await scoreRepo.upsertScore(tenant.id, config.hotelId, auth.bookingHotelId, score.data.scores);
      } catch {
        // Non-critical — property metadata just won't be pre-populated yet.
      }
    } else {
      message = "Unable to connect to Booking.com. Please verify credentials.";
    }
  } catch (err) {
    const errMessage = err instanceof BookingAuthError ? err.message : err instanceof Error ? err.message : String(err);
    config = await configRepo.recordSyncOutcome(config.id, { success: false, error: errMessage, healthStatus: "error" });
    message = "Unable to connect to Booking.com. Please verify credentials.";
  }

  return res.status(201).json({
    success: true,
    property: { ...omitCredentials(config), reviewCount: 0, failedSyncs: 0 },
    message,
  });
}

// PUT /superadmin/bookingcom/properties/:id
export async function updateProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  const parsed = updateHotelPropertySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Validation failed", details: parsed.error.errors });
  }
  const input = parsed.data;

  if (input.hotelId && input.hotelId !== config.bookingHotelId) {
    const duplicate = await configRepo.findByBookingHotelId(input.hotelId, config.id);
    if (duplicate) {
      return res.status(409).json({ success: false, error: "Hotel already exists", message: "A property with this Hotel ID is already connected." });
    }
  }

  if (input.propertyName && input.propertyName !== config.propertyName) {
    await PropertyService.update(config.businessId, config.hotelId, { name: input.propertyName }).catch(() => undefined);
  }

  const updated = await configRepo.updateProperty(config.id, input);

  const [reviewCount, failedSyncs] = await Promise.all([
    prisma.bookingComReview.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId } }),
    prisma.bookingComSyncLog.count({ where: { businessId: updated.businessId, hotelId: updated.hotelId, status: "FAILED" } }),
  ]);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_UPDATE_BOOKING_PROPERTY",
    entityType: "BookingComHotelConfig",
    entityId: updated.id,
    description: `Updated Booking.com property for ${updated.business.name} / hotel ${updated.bookingHotelId}`,
    newValues: { ...input, password: undefined },
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, property: { ...omitCredentials(updated), reviewCount, failedSyncs } });
}

// DELETE /superadmin/bookingcom/properties/:id — soft delete only; historical
// reviews and sync logs for this hotel are preserved untouched.
export async function deleteProperty(req: AuthRequest, res: Response) {
  const config = await configRepo.findByIdForSuperAdmin(param(req.params.id));
  if (!config) return res.status(404).json({ success: false, error: "Property not found" });

  await configRepo.softDeleteProperty(config.id);

  await AuditService.log({
    superAdminId: req.superAdmin!.id,
    action: "SUPERADMIN_DELETE_BOOKING_PROPERTY",
    entityType: "BookingComHotelConfig",
    entityId: config.id,
    description: `Removed Booking.com property for ${config.business.name} / hotel ${config.bookingHotelId}`,
    ...AuditService.fromRequest(req),
  });

  return res.json({ success: true, message: "Property deleted" });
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
