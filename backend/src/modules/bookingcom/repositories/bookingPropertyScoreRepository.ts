import { prisma } from "../../../lib/prisma";
import { mapPropertyScoreToUpsertData } from "../utils/mapper";
import { BookingComPropertyScoreResponse } from "../entities/booking.entities";

// Every method requires businessId and scopes the query by it —
// tenant-isolation enforcement point for cached property scores.

export async function findByHotel(businessId: string, hotelId: string) {
  return prisma.bookingComPropertyScore.findFirst({ where: { businessId, hotelId } });
}

export async function upsertScore(
  businessId: string,
  hotelId: string,
  bookingHotelId: string,
  scores: BookingComPropertyScoreResponse["data"]["scores"],
) {
  const data = mapPropertyScoreToUpsertData(scores, businessId, hotelId, bookingHotelId);
  const existing = await findByHotel(businessId, hotelId);

  if (!existing) {
    return prisma.bookingComPropertyScore.create({ data });
  }

  return prisma.bookingComPropertyScore.update({ where: { id: existing.id }, data });
}

export async function listByBusiness(businessId: string) {
  return prisma.bookingComPropertyScore.findMany({ where: { businessId } });
}

export async function listByHotelIds(businessId: string, hotelIds: string[]) {
  if (hotelIds.length === 0) return [];
  return prisma.bookingComPropertyScore.findMany({ where: { businessId, hotelId: { in: hotelIds } } });
}

// Superadmin-only: not tenant-scoped.
export async function listAllForSuperAdmin() {
  return prisma.bookingComPropertyScore.findMany();
}
