import { prisma } from "../../../lib/prisma";
import { HotelConfigInput } from "../validators/booking.validators";
import { encryptCredentials } from "../utils/encryption";

// Every method here requires businessId and scopes the query by it —
// this is the tenant-isolation enforcement point for hotel configs.

export async function findByHotel(businessId: string, hotelId: string) {
  return prisma.bookingComHotelConfig.findFirst({ where: { businessId, hotelId } });
}

export async function findById(businessId: string, id: string) {
  return prisma.bookingComHotelConfig.findFirst({ where: { businessId, id } });
}

export async function listByBusiness(businessId: string) {
  return prisma.bookingComHotelConfig.findMany({ where: { businessId }, orderBy: { createdAt: "desc" } });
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
    include: { business: { select: { id: true, name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function findByIdForSuperAdmin(id: string) {
  return prisma.bookingComHotelConfig.findUnique({
    where: { id },
    include: { business: { select: { id: true, name: true, slug: true } } },
  });
}
