import { prisma } from "../../../lib/prisma";
import { HotelConfigInput, CreateHotelPropertyInput, UpdateHotelPropertyInput } from "../validators/booking.validators";
import { encryptCredentials } from "../utils/encryption";

// Every method here requires businessId and scopes the query by it —
// this is the tenant-isolation enforcement point for hotel configs.
// All reads exclude soft-deleted rows (deletedAt set) unless noted otherwise.

export async function findByHotel(businessId: string, hotelId: string) {
  return prisma.bookingComHotelConfig.findFirst({ where: { businessId, hotelId, deletedAt: null } });
}

export async function findById(businessId: string, id: string) {
  return prisma.bookingComHotelConfig.findFirst({ where: { businessId, id, deletedAt: null } });
}

export async function listByBusiness(businessId: string) {
  return prisma.bookingComHotelConfig.findMany({ where: { businessId, deletedAt: null }, orderBy: { createdAt: "desc" } });
}

// Platform-wide uniqueness check on Booking.com's own property id — excludeId
// lets an update skip flagging the row's own current value as a duplicate.
// Only active rows count as a conflict; a soft-deleted row with the same
// bookingHotelId is handled separately via findDeletedByBookingHotelId so a
// re-added hotel can revive its old config instead of being blocked forever.
export async function findByBookingHotelId(bookingHotelId: string, excludeId?: string) {
  return prisma.bookingComHotelConfig.findFirst({
    where: { bookingHotelId, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) },
  });
}

// Finds a previously soft-deleted config occupying this bookingHotelId's
// unique slot — the DB constraint doesn't exempt soft-deleted rows, so this
// is what a re-add flow must revive instead of inserting a new row.
export async function findDeletedByBookingHotelId(bookingHotelId: string) {
  return prisma.bookingComHotelConfig.findFirst({
    where: { bookingHotelId, deletedAt: { not: null } },
    orderBy: { deletedAt: "desc" },
  });
}

export async function upsertConfig(businessId: string, hotelId: string, input: HotelConfigInput) {
  const credentialsEncrypted =
    input.username && input.password ? encryptCredentials(input.username, input.password) : undefined;

  const existing = await findByHotel(businessId, hotelId);

  if (!existing) {
    return prisma.bookingComHotelConfig.create({
      data: {
        businessId,
        hotelId,
        bookingHotelId: input.bookingHotelId,
        username: input.username ?? null,
        credentialsEncrypted: credentialsEncrypted ?? null,
        environment: input.environment,
        apiBaseUrl: input.apiBaseUrl || null,
        apiEnabled: input.apiEnabled ?? false,
        autoSyncEnabled: input.autoSyncEnabled ?? false,
        reviewSyncEnabled: input.reviewSyncEnabled ?? true,
        replyEnabled: input.replyEnabled ?? true,
      },
    });
  }

  return prisma.bookingComHotelConfig.update({
    where: { id: existing.id },
    data: {
      bookingHotelId: input.bookingHotelId,
      username: input.username ?? existing.username,
      credentialsEncrypted: credentialsEncrypted ?? existing.credentialsEncrypted,
      environment: input.environment,
      apiBaseUrl: input.apiBaseUrl || existing.apiBaseUrl,
      apiEnabled: input.apiEnabled ?? existing.apiEnabled,
      autoSyncEnabled: input.autoSyncEnabled ?? existing.autoSyncEnabled,
      reviewSyncEnabled: input.reviewSyncEnabled ?? existing.reviewSyncEnabled,
      replyEnabled: input.replyEnabled ?? existing.replyEnabled,
    },
  });
}

export async function recordSyncOutcome(
  id: string,
  outcome: { success: boolean; error?: string; healthStatus: string; syncCursor?: string | null },
) {
  return prisma.bookingComHotelConfig.update({
    where: { id },
    data: {
      lastSyncAt: new Date(),
      lastSuccessfulSyncAt: outcome.success ? new Date() : undefined,
      lastError: outcome.error ?? null,
      healthStatus: outcome.healthStatus,
      ...(outcome.syncCursor !== undefined ? { syncCursor: outcome.syncCursor } : {}),
    },
  });
}

// Super Admin "Add Property": creates a brand-new hotel config for a tenant
// property that doesn't have Booking.com wired up yet (hotelId is a fresh
// internal property id — the caller is responsible for creating the
// PropertyService property this points to).
export async function createProperty(hotelId: string, input: CreateHotelPropertyInput) {
  return prisma.bookingComHotelConfig.create({
    data: {
      businessId: input.tenantId,
      hotelId,
      bookingHotelId: input.hotelId,
      propertyName: input.propertyName,
      username: input.username ?? null,
      // No per-property override entered — leave credentials unset so
      // bookingAuth.ts falls back to the platform's Global Settings machine account.
      credentialsEncrypted: input.username && input.password ? encryptCredentials(input.username, input.password) : null,
      environment: input.environment,
      apiBaseUrl: process.env.BOOKING_API_BASE_URL || "https://supply-xml.booking.com",
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function updateProperty(id: string, input: UpdateHotelPropertyInput) {
  const existing = await prisma.bookingComHotelConfig.findUniqueOrThrow({ where: { id } });

  const credentialsEncrypted =
    input.username && input.password
      ? encryptCredentials(input.username, input.password)
      : input.password
        ? encryptCredentials(existing.username ?? "", input.password)
        : undefined;

  // tenantId is intentionally not reassignable here — hotelId points at a
  // PropertyService property record owned by the original tenant's Settings
  // blob, so moving businessId would silently orphan it.
  return prisma.bookingComHotelConfig.update({
    where: { id },
    data: {
      bookingHotelId: input.hotelId ?? existing.bookingHotelId,
      propertyName: input.propertyName ?? existing.propertyName,
      username: input.username ?? existing.username,
      credentialsEncrypted: credentialsEncrypted ?? existing.credentialsEncrypted,
      environment: input.environment ?? existing.environment,
      apiEnabled: input.active ?? existing.apiEnabled,
      autoSyncEnabled: input.autoSync ?? existing.autoSyncEnabled,
      syncIntervalMinutes: input.syncInterval ?? existing.syncIntervalMinutes,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

// Soft delete only — historical reviews/sync logs for this hotel are untouched.
export async function softDeleteProperty(id: string) {
  return prisma.bookingComHotelConfig.update({
    where: { id },
    data: { deletedAt: new Date(), apiEnabled: false, autoSyncEnabled: false },
  });
}

// Un-deletes a previously soft-deleted config in place, reusing its original
// hotelId (and therefore its PropertyService property + historical reviews/
// sync logs, which are keyed by hotelId and were never touched by the delete).
// Per-hotel credentials (if any were set before the delete) are preserved
// unless the re-add explicitly provides new ones — a re-add must never
// silently wipe a previously-configured machine account back to the platform
// default, same as updateProperty's existing-value fallback.
export async function reviveProperty(id: string, input: CreateHotelPropertyInput) {
  const existing = await prisma.bookingComHotelConfig.findUniqueOrThrow({ where: { id } });

  return prisma.bookingComHotelConfig.update({
    where: { id },
    data: {
      deletedAt: null,
      bookingHotelId: input.hotelId,
      propertyName: input.propertyName,
      username: input.username ?? existing.username,
      credentialsEncrypted:
        input.username && input.password
          ? encryptCredentials(input.username, input.password)
          : existing.credentialsEncrypted,
      environment: input.environment,
      apiBaseUrl: process.env.BOOKING_API_BASE_URL || "https://supply-xml.booking.com",
      apiEnabled: input.active,
      autoSyncEnabled: input.autoSync,
      syncIntervalMinutes: input.syncInterval,
      healthStatus: "pending",
      lastError: null,
    },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}

export async function setEnabledByHotel(businessId: string, hotelId: string, enabled: boolean) {
  const config = await findByHotel(businessId, hotelId);
  if (!config) return null;
  return prisma.bookingComHotelConfig.update({ where: { id: config.id }, data: { apiEnabled: enabled } });
}

// Superadmin-only: not tenant-scoped, used exclusively by the superadmin console.
export async function setEnabledById(id: string, enabled: boolean) {
  return prisma.bookingComHotelConfig.update({ where: { id }, data: { apiEnabled: enabled } });
}

export async function resetCredentialsById(id: string) {
  return prisma.bookingComHotelConfig.update({
    where: { id },
    data: { username: null, credentialsEncrypted: null, apiEnabled: false, healthStatus: null, lastError: null },
  });
}

export async function listAllForSuperAdmin() {
  return prisma.bookingComHotelConfig.findMany({
    where: { deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function findByIdForSuperAdmin(id: string) {
  return prisma.bookingComHotelConfig.findFirst({
    where: { id, deletedAt: null },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}
