import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { logger } from "../utils/logger";
import { PropertyService } from "./PropertyService";
import * as bookingConfigRepo from "../modules/bookingcom/repositories/bookingConfigRepository";

export class TenantCreationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantCreationError";
  }
}

export interface CreateTenantInput {
  // Step 1: Company info
  companyName: string;
  ownerName: string;
  email: string;
  password?: string;
  phone?: string;
  gstNumber?: string;
  placeId?: string;
  // Booking.com's own property id (not our internal property id) — optional at
  // creation time; when set, a default Property + hotel config row are created
  // so the tenant is ready to sync immediately, using the platform's default
  // machine account (Global Settings → Booking.com) unless overridden later on
  // the tenant's own configuration screen.
  bookingHotelId?: string;
  country?: string;
  state?: string;
  city?: string;
  address?: string;
  website?: string;
  logoUrl?: string;
  timezone?: string;
  currency?: string;
  language?: string;
  // Step 2: Subscription
  plan?: string;
  trialDays?: number;
  // Step 3: Modules
  modules?: string[];
  // Step 4: Limits
  maxHotels?: number;
  maxUsers?: number;
  maxRooms?: number;
  maxBookings?: number;
  storageLimit?: number;
  apiCallsLimit?: number;
  smsCredits?: number;
  emailLimit?: number;
  whatsappCredits?: number;
  maxAiTokens?: number;
  // Step 5: APIs
  apis?: Array<{ provider: string; isEnabled: boolean; credentials?: Record<string, string> }>;
}

export interface TenantStats {
  totalReviews: number;
  totalUsers: number;
  reviewsThisMonth: number;
  aiTokensUsed: number;
  storageUsedMb: number;
  lastSyncAt: Date | null;
}

const DEFAULT_MODULES = [
  "review_management",
  "ai_replies",
  "analytics",
  "automation",
  "notifications",
];

export class TenantService {
  static generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .substring(0, 50);
  }

  static async makeSlugUnique(base: string): Promise<string> {
    let slug = base;
    let i = 1;
    while (await prisma.business.findUnique({ where: { slug } })) {
      slug = `${base}-${i++}`;
    }
    return slug;
  }

  static async createTenant(input: CreateTenantInput): Promise<{ business: any; owner: any; password: string }> {
    // Validate the optional Booking Hotel ID *before* creating anything else.
    // bookingHotelId is globally unique (active or soft-deleted) — a brand
    // new tenant can never legitimately revive someone else's row, so any
    // match here is a hard conflict. Checking this first avoids the previous
    // failure mode: a raw Prisma unique-constraint crash after the user,
    // business, and modules had already been created, leaving an orphaned
    // half-provisioned tenant with no tenantSettings/subscription.
    if (input.bookingHotelId?.trim()) {
      const hotelId = input.bookingHotelId.trim();
      const activeDuplicate = await bookingConfigRepo.findByBookingHotelId(hotelId);
      const deletedDuplicate = activeDuplicate ? null : await bookingConfigRepo.findDeletedByBookingHotelId(hotelId);
      if (activeDuplicate || deletedDuplicate) {
        throw new TenantCreationError(`Booking.com Hotel ID "${hotelId}" is already connected to another tenant.`);
      }
    }

    const plainPassword = input.password || TenantService.generateSecurePassword();
    const hashedPassword = await bcrypt.hash(plainPassword, 12);
    const slug = await TenantService.makeSlugUnique(TenantService.generateSlug(input.companyName));

    const trialDays = input.trialDays ?? 14;
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

    // Create owner user first
    const owner = await prisma.user.create({
      data: {
        email:    input.email,
        name:     input.ownerName,
        password: hashedPassword,
        role:     "OWNER",
        phone:    input.phone,
        isActive: true,
      },
    });

    // Create the business (tenant)
    const business = await prisma.business.create({
      data: {
        name:           input.companyName,
        slug,
        ownerId:        owner.id,
        phone:          input.phone,
        email:          input.email,
        website:        input.website,
        address:        input.address,
        country:        input.country,
        state:          input.state,
        city:           input.city,
        gstNumber:      input.gstNumber,
        placeId:        input.placeId,
        logoUrl:        input.logoUrl,
        timezone:       input.timezone || "UTC",
        currency:       input.currency || "USD",
        language:       input.language || "en",
        plan:           input.plan || "trial",
        status:         "trial",
        trialEndsAt,
        isActive:       true,
        // Limits
        maxHotels:       input.maxHotels      ?? 1,
        maxUsers:        input.maxUsers       ?? 5,
        maxRooms:        input.maxRooms       ?? 50,
        maxBookings:     input.maxBookings    ?? 1000,
        storageLimit:    input.storageLimit   ?? 1024,
        apiCallsLimit:   input.apiCallsLimit  ?? 10000,
        smsCredits:      input.smsCredits     ?? 0,
        emailLimit:      input.emailLimit     ?? 1000,
        whatsappCredits: input.whatsappCredits ?? 0,
        maxAiTokens:     input.maxAiTokens    ?? 100000,
      },
    });

    // Link owner to the business
    await prisma.user.update({
      where: { id: owner.id },
      data:  { businessId: business.id },
    });

    // Enable default modules
    const modulesToEnable = [...new Set(input.modules?.length ? input.modules : DEFAULT_MODULES)];
    if (modulesToEnable.length > 0) {
      await prisma.tenantModule.createMany({
        data: modulesToEnable.map((module) => ({
          businessId: business.id,
          module,
          isEnabled:  true,
        })),
      });
    }

    // Create API configs if provided
    if (input.apis?.length) {
      const seenProviders = new Set<string>();
      const uniqueApis = input.apis.filter((api) => {
        if (seenProviders.has(api.provider)) return false;
        seenProviders.add(api.provider);
        return true;
      });
      await prisma.tenantApiConfig.createMany({
        data: uniqueApis.map((api) => ({
          businessId:  business.id,
          provider:    api.provider,
          isEnabled:   api.isEnabled,
          credentials: api.credentials ? JSON.stringify(api.credentials) : null,
        })),
      });
    }

    // Booking.com Hotel ID provided at creation — create a default property to
    // hang the hotel config off of (BookingComHotelConfig keys on our internal
    // property id, not businessId, since a tenant can have several properties).
    // apiEnabled stays false, matching the config screen's own default, until
    // the connection is confirmed via "Test Connection".
    if (input.bookingHotelId?.trim()) {
      const property = await PropertyService.create(business.id, { name: business.name });
      await bookingConfigRepo.upsertConfig(business.id, property.id, {
        bookingHotelId: input.bookingHotelId.trim(),
        environment: "production",
      });
    }

    // Default tenant settings
    await prisma.tenantSettings.createMany({
      data: [
        { businessId: business.id, section: "notifications", data: JSON.stringify({ emailNotifications: true, newReviewAlert: true, negativeReviewAlert: true }) },
        { businessId: business.id, section: "ai", data: JSON.stringify({ provider: "openai", defaultTone: "professional", autoReply: false }) },
      ],
    });

    // Create trial subscription
    const freePlan = await prisma.plan.findFirst({ where: { slug: "free", isActive: true } });
    if (freePlan) {
      await prisma.subscription.create({
        data: {
          businessId:          business.id,
          planId:              freePlan.id,
          status:              "trial",
          trialEndsAt,
          currentPeriodStart:  new Date(),
          currentPeriodEnd:    trialEndsAt,
        },
      });
    }

    logger.info(`Tenant created: ${business.name} (${business.id}), owner: ${owner.email}`);

    return { business, owner, password: plainPassword };
  }

  static async suspendTenant(id: string, reason?: string): Promise<void> {
    await prisma.business.update({
      where: { id },
      data: {
        status:       "suspended",
        isActive:     false,
        suspendedAt:  new Date(),
        suspendReason: reason || "Suspended by administrator",
      },
    });
  }

  static async activateTenant(id: string): Promise<void> {
    await prisma.business.update({
      where: { id },
      data: {
        status:       "active",
        isActive:     true,
        suspendedAt:  null,
        suspendReason: null,
      },
    });
  }

  static async getTenantStats(id: string): Promise<TenantStats> {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalReviews, reviewsThisMonth, totalUsers, aiTokensResult, lastSync] = await Promise.all([
      prisma.review.count({ where: { businessId: id } }),
      prisma.review.count({ where: { businessId: id, createdAt: { gte: monthStart } } }),
      prisma.user.count({ where: { businessId: id, isActive: true } }),
      prisma.aiReplyHistory.aggregate({ where: { businessId: id }, _sum: { tokensUsed: true } }),
      prisma.syncLog.findFirst({ where: { businessId: id }, orderBy: { startedAt: "desc" } }),
    ]);

    return {
      totalReviews,
      totalUsers,
      reviewsThisMonth,
      aiTokensUsed:   aiTokensResult._sum.tokensUsed ?? 0,
      storageUsedMb:  0,
      lastSyncAt:     lastSync?.completedAt ?? null,
    };
  }

  static generateSecurePassword(length = 16): string {
    const charset = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let password = "";
    for (let i = 0; i < length; i++) {
      password += charset.charAt(Math.floor(Math.random() * charset.length));
    }
    return password;
  }

  static async updateModules(businessId: string, modules: Array<{ module: string; isEnabled: boolean }>): Promise<void> {
    for (const m of modules) {
      await prisma.tenantModule.upsert({
        where:  { businessId_module: { businessId, module: m.module } },
        create: { businessId, module: m.module, isEnabled: m.isEnabled },
        update: { isEnabled: m.isEnabled },
      });
    }
  }

  static async updateLimits(businessId: string, limits: Partial<{
    maxHotels: number; maxUsers: number; maxRooms: number; maxBookings: number;
    storageLimit: number; apiCallsLimit: number; smsCredits: number;
    emailLimit: number; whatsappCredits: number; maxAiTokens: number;
  }>): Promise<void> {
    await prisma.business.update({ where: { id: businessId }, data: limits });
  }
}
