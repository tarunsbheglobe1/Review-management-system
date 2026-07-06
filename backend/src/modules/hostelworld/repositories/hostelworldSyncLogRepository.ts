import { prisma } from "../../../lib/prisma";

export async function startSyncLog(businessId: string, hotelId: string, triggeredBy: string) {
  return prisma.hostelworldSyncLog.create({
    data: { businessId, hotelId, status: "IN_PROGRESS", triggeredBy },
  });
}

const STALE_MS = 30 * 60 * 1000;
export async function findActiveForHotel(businessId: string, hotelId: string) {
  const active = await prisma.hostelworldSyncLog.findFirst({
    where: { businessId, hotelId, status: "IN_PROGRESS" },
    orderBy: { startedAt: "desc" },
  });
  if (active && Date.now() - active.startedAt.getTime() > STALE_MS) return null;
  return active;
}

export async function completeSyncLog(
  id: string,
  data: {
    status: "SUCCESS" | "FAILED" | "PARTIAL";
    reviewsFetched: number;
    newReviews: number;
    updatedReviews: number;
    failedReviews: number;
    errorMessage?: string | null;
  },
) {
  return prisma.hostelworldSyncLog.update({
    where: { id },
    data: { ...data, completedAt: new Date() },
  });
}

export async function list(businessId: string, hotelId?: string) {
  return prisma.hostelworldSyncLog.findMany({
    where: { businessId, ...(hotelId ? { hotelId } : {}) },
    orderBy: { startedAt: "desc" },
    take: 100,
  });
}
