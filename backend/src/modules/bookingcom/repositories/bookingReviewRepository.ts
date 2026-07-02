import { Prisma } from "@prisma/client";
import { prisma } from "../../../lib/prisma";
import { ReviewFilterInput } from "../validators/booking.validators";
import { mapRawReviewToCreateData, mapRawReviewToUpdateData, hasReviewChanged } from "../utils/mapper";
import { BookingComRawReview } from "../entities/booking.entities";

// Every method here requires businessId and scopes the query by it —
// this is the tenant-isolation enforcement point for reviews.

// `restrictHotelIds`, when provided, scopes the query to that set of hotels
// (used for non-OWNER users who are only granted access to specific
// properties — see bookingAccessControl.ts). An empty array correctly
// yields zero results (no assigned properties).
export function buildWhere(businessId: string, filters: ReviewFilterInput, restrictHotelIds?: string[]): Prisma.BookingComReviewWhereInput {
  const where: Prisma.BookingComReviewWhereInput = { businessId };

  if (filters.hotelId) where.hotelId = filters.hotelId;
  else if (restrictHotelIds) where.hotelId = { in: restrictHotelIds };

  if (filters.score && filters.score !== "all") {
    const scoreNum = parseFloat(filters.score);
    if (!Number.isNaN(scoreNum)) where.overallScore = { gte: scoreNum, lt: scoreNum + 1 };
  }
  if (filters.dateFrom || filters.dateTo) {
    where.createdTimestamp = {
      ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
      ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
    };
  }
  if (filters.country && filters.country !== "all") where.countryCode = filters.country;
  if (filters.language && filters.language !== "all") where.languageCode = filters.language;
  if (filters.replyStatus === "replied") where.isReplied = true;
  if (filters.replyStatus === "unreplied") where.isReplied = false;
  if (filters.search) {
    where.OR = [
      { guestName: { contains: filters.search } },
      { headline: { contains: filters.search } },
      { positiveReview: { contains: filters.search } },
      { negativeReview: { contains: filters.search } },
    ];
  }

  return where;
}

export async function list(businessId: string, filters: ReviewFilterInput, restrictHotelIds?: string[]) {
  const page = Math.max(1, parseInt(filters.page ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit ?? "20", 10)));
  const skip = (page - 1) * limit;

  const allowedSort: Record<string, Prisma.BookingComReviewOrderByWithRelationInput> = {
    reviewDate: { createdTimestamp: filters.sortOrder === "asc" ? "asc" : "desc" },
    score: { overallScore: filters.sortOrder === "asc" ? "asc" : "desc" },
    createdAt: { createdAt: filters.sortOrder === "asc" ? "asc" : "desc" },
  };
  const orderBy = allowedSort[filters.sortBy ?? "reviewDate"] ?? { createdTimestamp: "desc" };

  const where = buildWhere(businessId, filters, restrictHotelIds);

  const [reviews, total] = await Promise.all([
    prisma.bookingComReview.findMany({ where, orderBy, skip, take: limit }),
    prisma.bookingComReview.count({ where }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function findById(businessId: string, id: string) {
  return prisma.bookingComReview.findFirst({
    where: { id, businessId },
    include: { logs: { orderBy: { createdAt: "desc" }, take: 50 } },
  });
}

export async function findByReviewId(businessId: string, hotelId: string, reviewId: string) {
  return prisma.bookingComReview.findFirst({ where: { businessId, hotelId, reviewId } });
}

export async function findAllForExport(businessId: string, filters: ReviewFilterInput, restrictHotelIds?: string[]) {
  const where = buildWhere(businessId, filters, restrictHotelIds);
  return prisma.bookingComReview.findMany({ where, orderBy: { createdTimestamp: "desc" } });
}

export async function upsertReview(
  businessId: string,
  hotelId: string,
  bookingHotelId: string,
  raw: BookingComRawReview,
): Promise<{ review: Awaited<ReturnType<typeof prisma.bookingComReview.upsert>>; outcome: "new" | "updated" | "unchanged" }> {
  const existing = await prisma.bookingComReview.findUnique({
    where: { hotelId_reviewId: { hotelId, reviewId: raw.review_id } },
  });

  if (!existing) {
    const review = await prisma.bookingComReview.create({
      data: mapRawReviewToCreateData(raw, businessId, hotelId, bookingHotelId),
    });
    return { review, outcome: "new" };
  }

  // Defense in depth: never let a review from another tenant be touched
  // even if a hotelId/reviewId collision were somehow possible.
  if (existing.businessId !== businessId) {
    throw new Error(`Tenant mismatch on review upsert: review ${existing.id} belongs to another business`);
  }

  if (!hasReviewChanged(existing, raw)) {
    await prisma.bookingComReview.update({ where: { id: existing.id }, data: { lastSyncedAt: new Date() } });
    return { review: existing, outcome: "unchanged" };
  }

  const review = await prisma.bookingComReview.update({
    where: { id: existing.id },
    data: mapRawReviewToUpdateData(raw),
  });
  return { review, outcome: "updated" };
}

export async function saveReplySuccess(businessId: string, id: string, replyText: string) {
  const review = await prisma.bookingComReview.findFirst({ where: { id, businessId } });
  if (!review) return null;

  return prisma.bookingComReview.update({
    where: { id: review.id },
    data: { replyText, replyTimestamp: new Date(), isReplied: true },
  });
}

// Superadmin-only: cross-tenant listing, not scoped by businessId.
export async function listForSuperAdmin(filters: { businessId?: string; hotelId?: string; search?: string; page?: string; limit?: string }) {
  const page = Math.max(1, parseInt(filters.page ?? "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit ?? "20", 10)));
  const skip = (page - 1) * limit;

  const where: Prisma.BookingComReviewWhereInput = {};
  if (filters.businessId) where.businessId = filters.businessId;
  if (filters.hotelId) where.hotelId = filters.hotelId;
  if (filters.search) {
    where.OR = [
      { guestName: { contains: filters.search } },
      { headline: { contains: filters.search } },
      { positiveReview: { contains: filters.search } },
      { negativeReview: { contains: filters.search } },
    ];
  }

  const [reviews, total] = await Promise.all([
    prisma.bookingComReview.findMany({
      where,
      orderBy: { createdTimestamp: "desc" },
      skip,
      take: limit,
      include: { business: { select: { id: true, name: true, slug: true } } },
    }),
    prisma.bookingComReview.count({ where }),
  ]);

  return { reviews, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function findByIdForSuperAdmin(id: string) {
  return prisma.bookingComReview.findUnique({
    where: { id },
    include: {
      logs: { orderBy: { createdAt: "desc" }, take: 50 },
      business: { select: { id: true, name: true, slug: true } },
    },
  });
}

export async function distinctFilterValues(businessId: string, restrictHotelIds?: string[]) {
  const where: Prisma.BookingComReviewWhereInput = { businessId, ...(restrictHotelIds ? { hotelId: { in: restrictHotelIds } } : {}) };
  const [countries, languages] = await Promise.all([
    prisma.bookingComReview.findMany({ where, select: { countryCode: true }, distinct: ["countryCode"] }),
    prisma.bookingComReview.findMany({ where, select: { languageCode: true }, distinct: ["languageCode"] }),
  ]);

  return {
    countries: countries.map((c) => c.countryCode).filter(Boolean) as string[],
    languages: languages.map((l) => l.languageCode).filter(Boolean) as string[],
  };
}
