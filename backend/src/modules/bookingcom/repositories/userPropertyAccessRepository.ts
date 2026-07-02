import { prisma } from "../../../lib/prisma";

// OWNER users are never scoped by this table — they always see every
// property in their tenant. This table only restricts non-OWNER roles.

export async function getAssignedHotelIds(userId: string, businessId: string): Promise<string[]> {
  const rows = await prisma.userPropertyAccess.findMany({
    where: { userId, businessId },
    select: { hotelId: true },
  });
  return rows.map((r) => r.hotelId);
}

export async function setAssignedHotels(userId: string, businessId: string, hotelIds: string[]): Promise<string[]> {
  const unique = Array.from(new Set(hotelIds.filter(Boolean)));

  await prisma.$transaction([
    prisma.userPropertyAccess.deleteMany({ where: { userId, businessId } }),
    ...(unique.length
      ? [
          prisma.userPropertyAccess.createMany({
            data: unique.map((hotelId) => ({ userId, businessId, hotelId })),
          }),
        ]
      : []),
  ]);

  return unique;
}

// For the "Property Access" settings screen: every active tenant user
// (excluding OWNER, who is always unrestricted) with their assigned hotelIds.
export async function listAssignmentsForBusiness(businessId: string) {
  const [users, accessRows] = await Promise.all([
    prisma.user.findMany({
      where: { businessId, isActive: true, role: { not: "OWNER" } },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
    prisma.userPropertyAccess.findMany({ where: { businessId }, select: { userId: true, hotelId: true } }),
  ]);

  const byUser = new Map<string, string[]>();
  for (const row of accessRows) {
    const list = byUser.get(row.userId) ?? [];
    list.push(row.hotelId);
    byUser.set(row.userId, list);
  }

  return users.map((u) => ({ ...u, assignedHotelIds: byUser.get(u.id) ?? [] }));
}
