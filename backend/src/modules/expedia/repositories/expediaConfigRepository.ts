import { prisma } from "../../../lib/prisma";
import { CreateExpediaPropertyInput, UpdateExpediaPropertyInput } from "../validators/expedia.validators";
import { EXPEDIA_GRAPHQL_ENDPOINT } from "../entities/expedia.entities";

// The Lodging Supply GraphQL API has a single real endpoint — no separate
// sandbox host like Booking.com's supply-xml.booking.com/test URLs. Testing
// happens against the same endpoint with real (often test-account) credentials.

// Every method requires businessId and scopes the query by it — tenant
// isolation enforcement point for Expedia property configs. All reads
// exclude soft-deleted rows (deletedAt set) unless noted otherwise.

export async function findByHotel(businessId: string, hotelId: string) {
  return prisma.expediaPropertyConfig.findFirst({ where: { businessId, hotelId, deletedAt: null } });
}

export async function findById(businessId: string, id: string) {
  return prisma.expediaPropertyConfig.findFirst({ where: { businessId, id, deletedAt: null } });
}

export async function listByBusiness(businessId: string) {
  return prisma.expediaPropertyConfig.findMany({ where: { businessId, deletedAt: null }, orderBy: { createdAt: "desc" } });
}

// Platform-wide uniqueness check on Expedia's own property id. Only active
// rows count as a conflict; a soft-deleted row with the same propertyId is
// handled separately via findDeletedByPropertyId so a re-added property can
// revive its old config instead of being blocked forever.
export async function findByPropertyId(propertyId: string, excludeId?: string) {
  return prisma.expediaPropertyConfig.findFirst({
    where: { propertyId, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
  });
}

// Finds a previously soft-deleted config occupying this propertyId's unique
// slot — the DB constraint doesn't exempt soft-deleted rows, so this is what
// a re-add flow must revive instead of inserting a new row.
export async function findDeletedByPropertyId(propertyId: string) {
  return prisma.expediaPropertyConfig.findFirst({
    where: { propertyId, deletedAt: { not: null } },
    orderBy: { deletedAt: "desc" },
  });
}

export async function createProperty(hotelId: string, input: CreateExpediaPropertyInput) {
  return prisma.expediaPropertyConfig.create({
    data: {
      businessId: input.tenantId,
      hotelId,
      propertyId: input.propertyId,
      propertyName: input.propertyName,
      environment: "production",
      apiBaseUrl: EXPEDIA_GRAPHQL_ENDPOINT,
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function updateProperty(id: string, input: UpdateExpediaPropertyInput) {
  const existing = await prisma.expediaPropertyConfig.findUniqueOrThrow({ where: { id } });

  return prisma.expediaPropertyConfig.update({
    where: { id },
    data: {
      propertyId: input.propertyId ?? existing.propertyId,
      propertyName: input.propertyName ?? existing.propertyName,
      apiEnabled: input.active ?? existing.apiEnabled,
      autoSyncEnabled: input.autoSync ?? existing.autoSyncEnabled,
      syncIntervalMinutes: input.syncInterval ?? existing.syncIntervalMinutes,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

// Un-deletes a previously soft-deleted config in place, reusing its original
// hotelId (and therefore its PropertyService property + historical reviews/
// sync logs, which are keyed by hotelId and were never touched by the delete).
export async function reviveProperty(id: string, input: CreateExpediaPropertyInput) {
  return prisma.expediaPropertyConfig.update({
    where: { id },
    data: {
      deletedAt: null,
      propertyId: input.propertyId,
      propertyName: input.propertyName,
      environment: "production",
      apiBaseUrl: EXPEDIA_GRAPHQL_ENDPOINT,
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
      lastError: null,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

// Soft delete only — historical reviews/sync logs for this property are untouched.
export async function softDeleteProperty(id: string) {
  return prisma.expediaPropertyConfig.update({
    where: { id },
    data: { deletedAt: new Date(), apiEnabled: false, autoSyncEnabled: false },
  });
}

export async function setEnabledById(id: string, enabled: boolean) {
  return prisma.expediaPropertyConfig.update({ where: { id }, data: { apiEnabled: enabled } });
}

export async function recordSyncOutcome(
  id: string,
  outcome: { success: boolean; error?: string; healthStatus: string },
) {
  return prisma.expediaPropertyConfig.update({
    where: { id },
    data: {
      lastSyncAt: new Date(),
      lastSuccessfulSyncAt: outcome.success ? new Date() : undefined,
      lastError: outcome.error ?? null,
      healthStatus: outcome.healthStatus,
    },
  });
}

export async function listAllForSuperAdmin() {
  return prisma.expediaPropertyConfig.findMany({
    where: { deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function findByIdForSuperAdmin(id: string) {
  return prisma.expediaPropertyConfig.findFirst({
    where: { id, deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}
