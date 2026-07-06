import { prisma } from "../../../lib/prisma";

interface PropertyRecord {
  id: string;
  name: string;
  propertyType?: string;
  city?: string;
  country?: string;
}

export interface SuperAdminProperty {
  hotelId: string;
  name: string;
  propertyType: string | null;
  city: string | null;
  country: string | null;
  businessId: string;
  businessName: string;
  businessSlug: string;
  bookingConfigured: boolean;
  bookingHotelId: string | null;
  apiEnabled: boolean;
  healthStatus: string | null;
  reviewCount: number;
  expediaConfigured: boolean;
  expediaPropertyId: string | null;
  expediaApiEnabled: boolean;
  expediaHealthStatus: string | null;
  expediaReviewCount: number;
}

// Superadmin-only: enumerates every property across every tenant by reading
// each business's "properties" Settings blob (properties aren't a
// relational table in this system), annotated with connection status and
// review counts for every channel (Booking.com, Expedia — more OTAs slot in
// here the same way).
export async function listAllProperties(): Promise<SuperAdminProperty[]> {
  const businesses = await prisma.business.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, slug: true },
  });
  if (businesses.length === 0) return [];

  const businessIds = businesses.map((b) => b.id);
  const businessById = new Map(businesses.map((b) => [b.id, b]));

  const [settingsRows, configs, reviewCounts, expediaConfigs, expediaReviewCounts] = await Promise.all([
    prisma.settings.findMany({ where: { section: "properties", businessId: { in: businessIds } } }),
    prisma.bookingComHotelConfig.findMany({
      where: { businessId: { in: businessIds }, deletedAt: null },
      select: { businessId: true, hotelId: true, bookingHotelId: true, apiEnabled: true, healthStatus: true },
    }),
    prisma.bookingComReview.groupBy({
      by: ["businessId", "hotelId"],
      where: { businessId: { in: businessIds } },
      _count: { _all: true },
    }),
    prisma.expediaPropertyConfig.findMany({
      where: { businessId: { in: businessIds }, deletedAt: null },
      select: { businessId: true, hotelId: true, propertyId: true, apiEnabled: true, healthStatus: true },
    }),
    prisma.expediaReview.groupBy({
      by: ["businessId", "hotelId"],
      where: { businessId: { in: businessIds } },
      _count: { _all: true },
    }),
  ]);

  const configByKey = new Map(configs.map((c) => [`${c.businessId}:${c.hotelId}`, c]));
  const countByKey = new Map(reviewCounts.map((r) => [`${r.businessId}:${r.hotelId}`, r._count._all]));
  const expediaConfigByKey = new Map(expediaConfigs.map((c) => [`${c.businessId}:${c.hotelId}`, c]));
  const expediaCountByKey = new Map(expediaReviewCounts.map((r) => [`${r.businessId}:${r.hotelId}`, r._count._all]));

  const result: SuperAdminProperty[] = [];
  for (const row of settingsRows) {
    const business = row.businessId ? businessById.get(row.businessId) : undefined;
    if (!business) continue;

    let properties: PropertyRecord[] = [];
    try {
      properties = JSON.parse(row.data);
    } catch {
      properties = [];
    }

    for (const p of properties) {
      const key = `${business.id}:${p.id}`;
      const config = configByKey.get(key);
      const expediaConfig = expediaConfigByKey.get(key);
      result.push({
        hotelId: p.id,
        name: p.name,
        propertyType: p.propertyType ?? null,
        city: p.city ?? null,
        country: p.country ?? null,
        businessId: business.id,
        businessName: business.name,
        businessSlug: business.slug,
        bookingConfigured: !!config,
        bookingHotelId: config?.bookingHotelId ?? null,
        apiEnabled: config?.apiEnabled ?? false,
        healthStatus: config?.healthStatus ?? null,
        reviewCount: countByKey.get(key) ?? 0,
        expediaConfigured: !!expediaConfig,
        expediaPropertyId: expediaConfig?.propertyId ?? null,
        expediaApiEnabled: expediaConfig?.apiEnabled ?? false,
        expediaHealthStatus: expediaConfig?.healthStatus ?? null,
        expediaReviewCount: expediaCountByKey.get(key) ?? 0,
      });
    }
  }

  return result;
}
