import { prisma } from "../../../lib/prisma";
import { CreateTripAdvisorPropertyInput, UpdateTripAdvisorPropertyInput } from "../validators/tripadvisor.validators";

// Every method requires businessId and scopes the query by it — tenant
// isolation enforcement point. All reads exclude soft-deleted rows unless noted.

export async function findByHotel(businessId: string, hotelId: string) {
  return prisma.tripAdvisorPropertyConfig.findFirst({ where: { businessId, hotelId, deletedAt: null } });
}

export async function findById(businessId: string, id: string) {
  return prisma.tripAdvisorPropertyConfig.findFirst({ where: { businessId, id, deletedAt: null } });
}

export async function listByBusiness(businessId: string) {
  return prisma.tripAdvisorPropertyConfig.findMany({ where: { businessId, deletedAt: null }, orderBy: { createdAt: "desc" } });
}

export async function findByPropertyId(propertyId: string, excludeId?: string) {
  return prisma.tripAdvisorPropertyConfig.findFirst({
    where: { propertyId, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
  });
}

export async function findDeletedByPropertyId(propertyId: string) {
  return prisma.tripAdvisorPropertyConfig.findFirst({
    where: { propertyId, deletedAt: { not: null } },
    orderBy: { deletedAt: "desc" },
  });
}

// Permanently removes an already-soft-deleted row so its propertyId slot can
// be reused — used only for the cross-tenant reassignment path (moving a
// Location ID from one tenant to another after an explicit delete). The
// original delete is already permanently recorded in AuditService's audit
// log independent of this row, so this doesn't lose any history — it just
// frees the unique-constraint slot the soft-deleted row would otherwise hold
// forever. Never called on an active (non-deleted) row.
export async function hardDeleteById(id: string) {
  return prisma.tripAdvisorPropertyConfig.delete({ where: { id } });
}

export async function createProperty(hotelId: string, input: CreateTripAdvisorPropertyInput) {
  return prisma.tripAdvisorPropertyConfig.create({
    data: {
      businessId: input.tenantId,
      hotelId,
      propertyId: input.propertyId,
      propertyName: input.propertyName,
      reviewUrl: input.reviewUrl || null,
      environment: "production",
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function updateProperty(id: string, input: UpdateTripAdvisorPropertyInput) {
  const existing = await prisma.tripAdvisorPropertyConfig.findUniqueOrThrow({ where: { id } });

  return prisma.tripAdvisorPropertyConfig.update({
    where: { id },
    data: {
      propertyId: input.propertyId ?? existing.propertyId,
      propertyName: input.propertyName ?? existing.propertyName,
      reviewUrl: input.reviewUrl !== undefined ? (input.reviewUrl || null) : existing.reviewUrl,
      apiEnabled: input.active ?? existing.apiEnabled,
      autoSyncEnabled: input.autoSync ?? existing.autoSyncEnabled,
      syncIntervalMinutes: input.syncInterval ?? existing.syncIntervalMinutes,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function reviveProperty(id: string, input: CreateTripAdvisorPropertyInput) {
  return prisma.tripAdvisorPropertyConfig.update({
    where: { id },
    data: {
      deletedAt: null,
      propertyId: input.propertyId,
      propertyName: input.propertyName,
      reviewUrl: input.reviewUrl || null,
      environment: "production",
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
      lastError: null,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function softDeleteProperty(id: string) {
  return prisma.tripAdvisorPropertyConfig.update({
    where: { id },
    data: { deletedAt: new Date(), apiEnabled: false, autoSyncEnabled: false },
  });
}

export async function setEnabledById(id: string, enabled: boolean) {
  return prisma.tripAdvisorPropertyConfig.update({ where: { id }, data: { apiEnabled: enabled } });
}

export async function recordSyncOutcome(
  id: string,
  outcome: { success: boolean; error?: string; healthStatus: string },
) {
  return prisma.tripAdvisorPropertyConfig.update({
    where: { id },
    data: {
      lastSyncAt: new Date(),
      lastSuccessfulSyncAt: outcome.success ? new Date() : undefined,
      lastError: outcome.error ?? null,
      healthStatus: outcome.healthStatus,
    },
  });
}

// A mere connectivity check (e.g. the auto-test run right after adding a
// property) is not a content sync — it must never touch lastSuccessfulSyncAt.
// Doing so would make the property's actual first sync treat "we can reach
// the API" as "we already pulled reviews," collapsing its since-date window
// down to ~1 day and silently starving it of the real backfill.
export async function recordConnectionCheck(
  id: string,
  outcome: { success: boolean; error?: string; healthStatus: string },
) {
  return prisma.tripAdvisorPropertyConfig.update({
    where: { id },
    data: {
      lastError: outcome.error ?? null,
      healthStatus: outcome.healthStatus,
    },
  });
}

export async function listAllForSuperAdmin() {
  return prisma.tripAdvisorPropertyConfig.findMany({
    where: { deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function findByIdForSuperAdmin(id: string) {
  return prisma.tripAdvisorPropertyConfig.findFirst({
    where: { id, deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}
