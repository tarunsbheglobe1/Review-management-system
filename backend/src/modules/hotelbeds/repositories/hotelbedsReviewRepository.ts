import { Prisma } from "@prisma/client";
import { prisma } from "../../../lib/prisma";
import { ReviewFilterInput } from "../validators/hotelbeds.validators";
import { mapRawReviewToCreateData, mapRawReviewToUpdateData, hasReviewChanged } from "../utils/mapper";
import { HotelbedsRawReview } from "../entities/hotelbeds.entities";

// Every method here requires businessId and scopes the query by it —
// tenant-isolation enforcement point for reviews.

export function buildWhere(businessId: string, filters: ReviewFilterInput): Prisma.HotelbedsReviewWhereInput {
  const where: Prisma.HotelbedsReviewWhereInput = { businessId };

  if (filters.hotelId) where.hotelId = filters.hotelId;
  if (filters.rating && filters.rating !== "all") {
    const rating = parseInt(filters.rating, 10);
    if (!Number.isNaN(rating)) where.rating = rating;
  }
  if (filters.replyStatus === "replied") where.isReplied = true;
  if (filters.replyStatus === "unreplied") where.isReplied = false;
  if (filters.search) {
    where.OR = [
      { guestName: { contains: filters.search } },
      { title: { contains: filters.search } },
      { reviewText: { contains: filters.search } },
    ];
  }

  return where;
}

export async function list(businessId: string, filters: ReviewFilterInput) {
  const page = Math.max(1, parseInt(filters.page ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit ?? "20", 10)));
  const skip = (page - 1) * limit;
  const where = buildWhere(businessId, filters);

  const [reviews, total] = await Promise.all([
    prisma.hotelbedsReview.findMany({ where, orderBy: { submittedAt: "desc" }, skip, take: limit }),
    prisma.hotelbedsReview.count({ where }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function findById(businessId: string, id: string) {
  return prisma.hotelbedsReview.findFirst({ where: { id, businessId } });
}

export async function upsertReview(
  businessId: string,
  hotelId: string,
  propertyId: string,
  raw: HotelbedsRawReview,
): Promise<{ review: Awaited<ReturnType<typeof prisma.hotelbedsReview.upsert>>; outcome: "new" | "updated" | "unchanged" }> {
  const existing = await prisma.hotelbedsReview.findUnique({
    where: { hotelId_reviewId: { hotelId, reviewId: raw.id } },
  });

  if (!existing) {
    const review = await prisma.hotelbedsReview.create({
      data: mapRawReviewToCreateData(raw, businessId, hotelId, propertyId),
    });
    return { review, outcome: "new" };
  }

  if (existing.businessId !== businessId) {
    throw new Error(`Tenant mismatch on Hotelbeds review upsert: review ${existing.id} belongs to another business`);
  }

  if (!hasReviewChanged(existing, raw)) {
    await prisma.hotelbedsReview.update({ where: { id: existing.id }, data: { lastSyncedAt: new Date() } });
    return { review: existing, outcome: "unchanged" };
  }

  const review = await prisma.hotelbedsReview.update({
    where: { id: existing.id },
    data: mapRawReviewToUpdateData(raw),
  });
  return { review, outcome: "updated" };
}

export async function saveReplySuccess(businessId: string, id: string, replyText: string) {
  const review = await prisma.hotelbedsReview.findFirst({ where: { id, businessId } });
  if (!review) return null;

  return prisma.hotelbedsReview.update({
    where: { id: review.id },
    data: { replyText, replyTimestamp: new Date(), isReplied: true },
  });
}

// Superadmin-only: cross-tenant listing, not scoped by businessId.
export async function listForSuperAdmin(filters: { businessId?: string; hotelId?: string; search?: string; page?: string; limit?: string }) {
  const page = Math.max(1, parseInt(filters.page ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit ?? "20", 10)));
  const skip = (page - 1) * limit;

  const where: Prisma.HotelbedsReviewWhereInput = {};
  if (filters.businessId) where.businessId = filters.businessId;
  if (filters.hotelId) where.hotelId = filters.hotelId;
  if (filters.search) {
    where.OR = [
      { guestName: { contains: filters.search } },
      { title: { contains: filters.search } },
      { reviewText: { contains: filters.search } },
    ];
  }

  const [reviews, total] = await Promise.all([
    prisma.hotelbedsReview.findMany({
      where,
      orderBy: { submittedAt: "desc" },
      skip,
      take: limit,
      include: { business: { select: { id: true, name: true, slug: true } } },
    }),
    prisma.hotelbedsReview.count({ where }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
}
