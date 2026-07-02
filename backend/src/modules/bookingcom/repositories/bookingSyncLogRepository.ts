import { prisma } from "../../../lib/prisma";

export async function startSyncLog(businessId: string, hotelId: string, triggeredBy: string) {
  return prisma.bookingComSyncLog.create({
    data: { businessId, hotelId, status: "IN_PROGRESS", triggeredBy },
  });
}

export async function completeSyncLog(
  id: string,
  data: {
    status: "SUCCESS" | "FAILED" | "PARTIAL";
    reviewsFetched: number;
    newReviews: number;
    updatedReviews: number;
    failedReviews: number;
    duration: number;
    errorMessage?: string | null;
  },
) {
  return prisma.bookingComSyncLog.update({
    where: { id },
    data: { ...data, completedAt: new Date() },
  });
}

export async function incrementRetry(id: string) {
  return prisma.bookingComSyncLog.update({ where: { id }, data: { retryCount: { increment: 1 } } });
}

export async function list(businessId: string, hotelId?: string) {
  return prisma.bookingComSyncLog.findMany({
    where: { businessId, ...(hotelId ? { hotelId } : {}) },
    orderBy: { startedAt: "desc" },
    take: 100,
  });
}

// Review-level event log (Sync History / Audit Log / API Response on the detail page).
export async function logReviewEvent(entry: {
  reviewId: string;
  businessId: string;
  hotelId: string;
  event: "IMPORTED" | "UPDATED" | "REPLY_SUBMITTED" | "REPLY_FAILED" | "SYNCED" | "AUTH_FAILED";
  message?: string;
  requestPayload?: unknown;
  responsePayload?: unknown;
  success?: boolean;
  userId?: string;
}) {
  return prisma.bookingComReviewLog.create({
    data: {
      reviewId: entry.reviewId,
      businessId: entry.businessId,
      hotelId: entry.hotelId,
      event: entry.event,
      message: entry.message ?? null,
      requestPayload: entry.requestPayload ? JSON.stringify(entry.requestPayload) : null,
      responsePayload: entry.responsePayload ? JSON.stringify(entry.responsePayload) : null,
      success: entry.success ?? true,
      userId: entry.userId ?? null,
    },
  });
}
